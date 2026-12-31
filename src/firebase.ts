import { initializeApp, getApps } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut,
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
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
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
    return true;
  }
}

export async function signInWithGoogle() {
  googleProvider.setCustomParameters({ prompt: 'select_account' });
  return signInWithPopup(auth, googleProvider);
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
      message: 'Login Google belum diaktifkan di Firebase Console → Authentication.',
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
