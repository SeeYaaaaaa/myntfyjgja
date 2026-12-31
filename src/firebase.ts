import { initializeApp, getApps } from 'firebase/app';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);

// CRITICAL: Pass firestoreDatabaseId explicitly so Enterprise database resolves properly
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
if (typeof window !== 'undefined') {
  void setPersistence(auth, browserLocalPersistence).catch(() => {
    // Fallback to Firebase default persistence if storage is unavailable
  });
}
export const googleProvider = new GoogleAuthProvider();
export const firebaseProjectId = firebaseConfig.projectId;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;

export async function testConnection(): Promise<boolean> {
  if (connectionTested) return true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    connectionTested = true;
    return true;
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      if (typeof navigator === 'undefined' || navigator.onLine) {
        console.error('Please check your Firebase configuration.');
      }
      return false;
    }
    // permission-denied or not-found confirms the Firestore backend responded
    connectionTested = true;
    return true;
  }
}

export async function signInWithGoogle() {
  googleProvider.setCustomParameters({ prompt: 'select_account' });
  return signInWithPopup(auth, googleProvider);
}

export async function registerWithEmail(
  name: string,
  email: string,
  password: string
) {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (name.trim()) {
    await updateProfile(cred.user, { displayName: name.trim() });
  }
  // Omit custom continueUrl so Firebase uses its valid default hosted action handler
  await sendEmailVerification(cred.user);
  return cred.user;
}

export async function resendVerificationEmail() {
  const user = auth.currentUser;
  if (!user) {
    throw Object.assign(new Error('Sesi pendaftaran tidak ditemukan. Silakan daftar ulang.'), {
      code: 'auth/no-current-user',
    });
  }
  await sendEmailVerification(user);
}

export async function reloadCurrentAuthUser() {
  const user = auth.currentUser;
  if (!user) return null;
  await user.reload();
  return auth.currentUser;
}

export async function signInWithEmail(email: string, password: string) {
  return signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function sendPasswordReset(email: string) {
  return sendPasswordResetEmail(auth, email.trim());
}

export function formatCloudAuthError(error: unknown): {
  cancelled: boolean;
  code: string;
  message: string;
} {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const rawMessage = error instanceof Error ? error.message : String(error || '');
  const host = typeof window !== 'undefined' ? window.location.hostname : '';

  if (code === 'auth/popup-closed-by-user' || rawMessage.includes('popup-closed-by-user')) {
    return { cancelled: true, code: code || 'auth/popup-closed-by-user', message: '' };
  }
  if (code === 'auth/cancelled-popup-request') {
    return { cancelled: true, code, message: '' };
  }
  if (code === 'auth/unauthorized-domain' || rawMessage.includes('unauthorized-domain')) {
    return {
      cancelled: false,
      code: 'auth/unauthorized-domain',
      message: host
        ? `Domain "${host}" belum diizinkan di Firebase Auth → Authorized domains.`
        : 'Domain aplikasi belum diizinkan di Firebase Auth → Authorized domains.',
    };
  }
  if (code === 'auth/popup-blocked' || rawMessage.includes('popup-blocked')) {
    return {
      cancelled: false,
      code: 'auth/popup-blocked',
      message: 'Popup login Google diblokir browser. Izinkan popup lalu coba lagi.',
    };
  }
  if (code === 'auth/operation-not-allowed') {
    return {
      cancelled: false,
      code,
      message:
        'Provider Email/Password belum ditambahkan. Di Firebase Console → Authentication → Sign-in method, klik tombol biru "Add new provider" → pilih "Email/Password" → Enable → Save.',
    };
  }
  if (code === 'auth/email-already-in-use') {
    return {
      cancelled: false,
      code,
      message: 'Email ini sudah terdaftar. Silakan masuk atau gunakan Lupa Password.',
    };
  }
  if (code === 'auth/invalid-email') {
    return {
      cancelled: false,
      code,
      message: 'Format alamat email tidak valid.',
    };
  }
  if (code === 'auth/weak-password') {
    return {
      cancelled: false,
      code,
      message: 'Password terlalu lemah. Gunakan minimal 6 karakter.',
    };
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return {
      cancelled: false,
      code,
      message: 'Email atau password salah.',
    };
  }
  if (code === 'auth/too-many-requests') {
    return {
      cancelled: false,
      code,
      message: 'Terlalu banyak percobaan. Tunggu beberapa menit lalu coba lagi.',
    };
  }
  if (code === 'auth/invalid-action-code' || code === 'auth/expired-action-code') {
    return {
      cancelled: false,
      code,
      message:
        'Tautan verifikasi email tidak valid atau sudah kedaluwarsa. Kirim ulang email verifikasi.',
    };
  }
  if (code === 'auth/unauthorized-continue-uri' || code === 'auth/missing-continue-uri') {
    return {
      cancelled: false,
      code,
      message:
        'Domain tautan verifikasi belum diizinkan di Firebase Auth → Authorized domains.',
    };
  }
  if (code === 'auth/no-current-user') {
    return {
      cancelled: false,
      code,
      message: 'Sesi pendaftaran tidak ditemukan. Silakan daftar ulang atau masuk.',
    };
  }
  if (code === 'auth/network-request-failed') {
    return {
      cancelled: false,
      code,
      message: 'Koneksi internet ke server Google/Firebase gagal. Periksa jaringan Anda.',
    };
  }
  return {
    cancelled: false,
    code,
    message: code
      ? `Gagal terhubung ke Cloud (${code}).`
      : 'Gagal menghubungkan akun Cloud Google.',
  };
}

export async function signOutCloud() {
  return signOut(auth);
}

void testConnection();
