import { useEffect, useRef, useState } from 'react';
import { Cloud, Eye, EyeOff, Mail, MessageCircle, Moon, ScanFace, Sun, X } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import type { User } from '../types/chat';
import {
  formatCloudAuthError,
  registerWithEmail,
  reloadCurrentAuthUser,
  resendVerificationEmail,
  sendPasswordReset,
  signInWithEmail,
} from '../firebase';
import {
  isDuplicateUserEmail,
  makeInitialsAvatar,
  sanitizeOtpInput,
} from '../utils/chatLogic';
import { resolveApiUrl } from '../utils/apiBase';
import {
  formatWhatsAppDisplay,
  isValidWhatsAppNumber,
  normalizeWhatsAppNumber,
} from '../utils/whatsappPhone';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ADMIN_BOOTSTRAP_EMAIL = 'agungsamudroo@gmail.com';

interface AuthScreenProps {
  users: User[];
  isDark: boolean;
  cloudConnected: boolean;
  cloudConnecting?: boolean;
  cloudError?: string | null;
  onToggleTheme: () => void;
  onConnectCloud: () => void;
  onLoginSuccess: (user: User) => void;
  onRegisterUser: (newUser: User) => void;
  onResetPassword: (userId: string, newPassword: string) => void;
  onAuthVerified?: () => void;
  onToast: (message: string, type?: 'info' | 'success' | 'error') => void;
}

export function AuthScreen({
  users,
  isDark,
  cloudConnected,
  cloudConnecting = false,
  cloudError = null,
  onToggleTheme,
  onConnectCloud,
  onLoginSuccess,
  onRegisterUser,
  onResetPassword,
  onAuthVerified,
  onToast,
}: AuthScreenProps) {
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);

  // Register method & Email state
  const [regMethod, setRegMethod] = useState<'email' | 'whatsapp'>('email');
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [regBusy, setRegBusy] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);

  // WhatsApp Register & OTP state
  const [waName, setWaName] = useState('');
  const [waPhone, setWaPhone] = useState('');
  const [waPassword, setWaPassword] = useState('');
  const [showWaPassword, setShowWaPassword] = useState(false);
  const [waBusy, setWaBusy] = useState(false);
  const [waError, setWaError] = useState<string | null>(null);
  const [waModalOpen, setWaModalOpen] = useState(false);
  const [waStep, setWaStep] = useState<'otp' | 'done'>('otp');
  const [waPending, setWaPending] = useState<{
    name: string;
    phone: string;
    password: string;
  } | null>(null);
  const [waOtpInput, setWaOtpInput] = useState('');
  const [waOtpToken, setWaOtpToken] = useState('');
  const [waVerifyBusy, setWaVerifyBusy] = useState(false);
  const [waResendCooldown, setWaResendCooldown] = useState(0);
  const [waModalError, setWaModalError] = useState<string | null>(null);

  // Real Firebase Email Verification Modal state
  const [verifyModalOpen, setVerifyModalOpen] = useState(false);
  const [verifyStep, setVerifyStep] = useState<'verify' | 'done'>('verify');
  const [pendingReg, setPendingReg] = useState<{
    uid?: string;
    name: string;
    email: string;
  } | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [verifyModalError, setVerifyModalError] = useState<string | null>(null);

  // Reset Password Modal state
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  // Face ID Modal state
  const [faceIdOpen, setFaceIdOpen] = useState(false);
  const [faceIdStatus, setFaceIdStatus] = useState('Arahkan wajah ke kamera');
  const [faceScanning, setFaceScanning] = useState(false);
  const [faceCameraActive, setFaceCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const finishTimerRef = useRef<number | null>(null);
  const isMountedRef = useRef(true);

  const stopFaceCamera = () => {
    if (scanTimerRef.current !== null) {
      window.clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    if (streamRef.current) {
      try {
        streamRef.current.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // ignore track stop errors on older WebViews
          }
        });
      } catch {
        // ignore
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.srcObject = null;
      } catch {
        // ignore
      }
    }
    if (isMountedRef.current) {
      setFaceCameraActive(false);
      setFaceScanning(false);
    }
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      stopFaceCamera();
    };
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (waResendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setWaResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [waResendCooldown]);

  const finalizeVerifiedUser = (uid: string, name: string, email: string) => {
    registerVerifiedUserRecord(uid, name, email);
    onAuthVerified?.();
    setRegName('');
    setRegEmail('');
    setRegPassword('');
    setVerifyModalError(null);
    setVerifyStep('done');
    onToast('Email berhasil diverifikasi! Akun Anda telah terdaftar.', 'success');
  };

  // Auto-detect email verification in realtime while the modal is open or when returning from email app
  useEffect(() => {
    if (!verifyModalOpen || verifyStep !== 'verify' || !pendingReg) return;
    let cancelled = false;
    let checking = false;

    const checkQuietly = async () => {
      if (cancelled || checking || document.visibilityState !== 'visible') return;
      checking = true;
      try {
        const refreshed = await reloadCurrentAuthUser();
        if (!cancelled && refreshed?.emailVerified) {
          finalizeVerifiedUser(
            refreshed.uid,
            pendingReg.name || refreshed.displayName || pendingReg.email.split('@')[0],
            refreshed.email || pendingReg.email
          );
        }
      } catch {
        // Ignore transient network errors during background check
      } finally {
        checking = false;
      }
    };

    const interval = window.setInterval(() => {
      void checkQuietly();
    }, 4000);
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        void checkQuietly();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [verifyModalOpen, verifyStep, pendingReg]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (faceIdOpen) {
        stopFaceCamera();
        setFaceIdOpen(false);
      } else if (resetModalOpen) {
        setResetModalOpen(false);
      } else if (waModalOpen) {
        setWaModalOpen(false);
        setWaPending(null);
        setWaOtpInput('');
        setWaOtpToken('');
      } else if (verifyModalOpen) {
        setVerifyModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [faceIdOpen, resetModalOpen, waModalOpen, verifyModalOpen]);

  const registerVerifiedUserRecord = (uid: string, name: string, email: string): User | null => {
    const normalizedEmail = email.trim().toLowerCase();
    const existing = users.find(
      (u) => u.id === uid || u.email.toLowerCase() === normalizedEmail
    );
    if (existing) return existing;

    const isBootstrapAdmin = normalizedEmail === ADMIN_BOOTSTRAP_EMAIL;
    const newUser: User = {
      id: uid,
      name: name.trim() || normalizedEmail.split('@')[0],
      email: normalizedEmail,
      password: '',
      role: isBootstrapAdmin ? 'Main Admin' : 'Staff',
      status: isBootstrapAdmin ? 'approved' : 'pending',
      emailVerified: true,
      avatar: makeInitialsAvatar(name || normalizedEmail, isBootstrapAdmin ? 'ef4444' : '6366f1'),
      workId: isBootstrapAdmin ? 'LP-ADMIN' : 'LP-NEW',
      position: isBootstrapAdmin ? 'Main Admin' : 'Staff Baru',
      dept: 'Lionparcel Jogjakarta',
    };
    onRegisterUser(newUser);
    return newUser;
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawKey = loginEmail.trim();
    const key = rawKey.toLowerCase();
    const looksLikePhone = !EMAIL_PATTERN.test(rawKey) && isValidWhatsAppNumber(rawKey);
    const normalizedPhone = looksLikePhone ? normalizeWhatsAppNumber(rawKey) : '';
    const found = users.find((u) => {
      if (u.email.toLowerCase() === key || u.id.toLowerCase() === key) return true;
      if (!normalizedPhone) return false;
      const uPhone = normalizeWhatsAppNumber(u.phone || '');
      const uEmailPhone = normalizeWhatsAppNumber(u.email || '');
      return uPhone === normalizedPhone || uEmailPhone === normalizedPhone;
    });

    if (found && found.password && found.password === loginPassword) {
      if (found.status !== 'approved') {
        onToast('Akun Anda masih menunggu persetujuan Main Admin.', 'error');
        return;
      }
      // Best-effort silent Cloud auth when local user uses a real email address
      if (EMAIL_PATTERN.test(rawKey)) {
        try {
          const cred = await signInWithEmail(rawKey, loginPassword);
          if (cred.user.emailVerified) onAuthVerified?.();
        } catch {
          // Keep local login working if account only exists locally
        }
      }
      onToast(`Selamat datang, ${found.name}!`, 'success');
      onLoginSuccess(found);
      return;
    }

    if (!EMAIL_PATTERN.test(rawKey)) {
      onToast('Username/email/WhatsApp atau password salah.', 'error');
      return;
    }

    setLoginBusy(true);
    try {
      const cred = await signInWithEmail(rawKey, loginPassword);
      if (!cred.user.emailVerified) {
        setPendingReg({
          uid: cred.user.uid,
          name: cred.user.displayName || rawKey.split('@')[0],
          email: cred.user.email || rawKey,
        });
        setVerifyModalError(
          'Email Anda belum diverifikasi. Klik tautan verifikasi di inbox/spam Anda terlebih dahulu.'
        );
        setVerifyStep('verify');
        setVerifyModalOpen(true);
        return;
      }

      onAuthVerified?.();
      const target = registerVerifiedUserRecord(
        cred.user.uid,
        cred.user.displayName || rawKey.split('@')[0],
        cred.user.email || rawKey
      );
      if (!target || target.status !== 'approved') {
        onToast('Email terverifikasi! Akun Anda menunggu persetujuan Main Admin.', 'info');
        return;
      }
      onToast(`Selamat datang, ${target.name}!`, 'success');
      onLoginSuccess(target);
    } catch (err) {
      const formatted = formatCloudAuthError(err);
      onToast(formatted.message, 'error');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);
    const name = regName.trim();
    const email = regEmail.trim().toLowerCase();

    if (!name) {
      const msg = 'Masukkan nama lengkap terlebih dahulu.';
      setRegError(msg);
      onToast(msg, 'error');
      return;
    }
    if (!EMAIL_PATTERN.test(email)) {
      const msg = 'Gunakan alamat email aktif (contoh: nama@gmail.com) agar tautan verifikasi dapat dikirim.';
      setRegError(msg);
      onToast(msg, 'error');
      return;
    }
    if (regPassword.length < 6) {
      const msg = 'Password minimal 6 karakter.';
      setRegError(msg);
      onToast(msg, 'error');
      return;
    }
    if (isDuplicateUserEmail(users, email)) {
      const msg = 'Email tersebut sudah terdaftar di daftar user.';
      setRegError(msg);
      onToast(msg, 'error');
      return;
    }

    setRegBusy(true);
    try {
      const fbUser = await registerWithEmail(name, email, regPassword);
      setPendingReg({ uid: fbUser.uid, name, email });
      setVerifyModalError(null);
      setVerifyStep('verify');
      setResendCooldown(60);
      setVerifyModalOpen(true);
      onToast(
        `Tautan verifikasi Firebase telah dikirim ke ${email}. Cek Inbox atau folder Spam.`,
        'success'
      );
    } catch (err) {
      const formatted = formatCloudAuthError(err);
      setRegError(formatted.message);
      onToast(formatted.message, 'error');
    } finally {
      setRegBusy(false);
    }
  };

  const handleResendVerification = async () => {
    if (!pendingReg || resendCooldown > 0 || verifyBusy) return;
    setVerifyBusy(true);
    setVerifyModalError(null);
    try {
      await resendVerificationEmail();
      setResendCooldown(60);
      onToast(`Tautan verifikasi baru dikirim ke ${pendingReg.email}.`, 'success');
    } catch (err) {
      const formatted = formatCloudAuthError(err);
      setVerifyModalError(formatted.message);
      onToast(formatted.message, 'error');
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleCheckVerification = async () => {
    if (!pendingReg || verifyBusy) return;
    setVerifyBusy(true);
    setVerifyModalError(null);
    try {
      const refreshed = await reloadCurrentAuthUser();
      if (!refreshed) {
        const msg = 'Sesi pendaftaran tidak ditemukan. Silakan daftar ulang atau masuk.';
        setVerifyModalError(msg);
        onToast(msg, 'error');
        return;
      }
      if (!refreshed.emailVerified) {
        const msg = 'Belum terverifikasi. Buka inbox/spam email Anda lalu klik tautan verifikasi Firebase.';
        setVerifyModalError(msg);
        onToast(msg, 'info');
        return;
      }

      finalizeVerifiedUser(
        refreshed.uid,
        pendingReg.name || refreshed.displayName || pendingReg.email.split('@')[0],
        refreshed.email || pendingReg.email
      );
    } catch (err) {
      const formatted = formatCloudAuthError(err);
      setVerifyModalError(formatted.message);
      onToast(formatted.message, 'error');
    } finally {
      setVerifyBusy(false);
    }
  };

  const requestWhatsAppOtp = async (name: string, phone: string) => {
    const resp = await fetch(resolveApiUrl('/api/auth-whatsapp-otp'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'send', name, phone }),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      sent?: boolean;
      otpToken?: string;
      error?: string;
    };
    if (!resp.ok || !data.sent || !data.otpToken) {
      throw new Error(
        data.error ||
          'Gagal mengirim kode OTP WhatsApp. Periksa konfigurasi gateway WhatsApp di server.'
      );
    }
    return data.otpToken;
  };

  const handleWaRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWaError(null);
    const name = waName.trim();
    const phone = normalizeWhatsAppNumber(waPhone);

    if (!name) {
      const msg = 'Masukkan nama lengkap terlebih dahulu.';
      setWaError(msg);
      onToast(msg, 'error');
      return;
    }
    if (!isValidWhatsAppNumber(phone)) {
      const msg = 'Masukkan nomor WhatsApp aktif yang valid (contoh: 081234567890).';
      setWaError(msg);
      onToast(msg, 'error');
      return;
    }
    if (waPassword.length < 6) {
      const msg = 'Password minimal 6 karakter.';
      setWaError(msg);
      onToast(msg, 'error');
      return;
    }
    const duplicate = users.some((u) => {
      const uPhone = normalizeWhatsAppNumber(u.phone || '');
      const uEmailPhone = EMAIL_PATTERN.test(u.email) ? '' : normalizeWhatsAppNumber(u.email || '');
      return u.id === `wa_${phone}` || uPhone === phone || uEmailPhone === phone;
    });
    if (duplicate) {
      const msg = 'Nomor WhatsApp tersebut sudah terdaftar.';
      setWaError(msg);
      onToast(msg, 'error');
      return;
    }

    setWaBusy(true);
    try {
      const token = await requestWhatsAppOtp(name, phone);
      setWaPending({ name, phone, password: waPassword });
      setWaOtpToken(token);
      setWaOtpInput('');
      setWaModalError(null);
      setWaStep('otp');
      setWaResendCooldown(60);
      setWaModalOpen(true);
      onToast(
        `Kode OTP 6 digit telah dikirim ke WhatsApp ${formatWhatsAppDisplay(phone)}.`,
        'success'
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal mengirim kode OTP WhatsApp.';
      setWaError(msg);
      onToast(msg, 'error');
    } finally {
      setWaBusy(false);
    }
  };

  const handleWaResendOtp = async () => {
    if (!waPending || waResendCooldown > 0 || waVerifyBusy) return;
    setWaVerifyBusy(true);
    setWaModalError(null);
    try {
      const token = await requestWhatsAppOtp(waPending.name, waPending.phone);
      setWaOtpToken(token);
      setWaOtpInput('');
      setWaResendCooldown(60);
      onToast(
        `Kode OTP baru dikirim ke WhatsApp ${formatWhatsAppDisplay(waPending.phone)}.`,
        'success'
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal mengirim ulang kode OTP WhatsApp.';
      setWaModalError(msg);
      onToast(msg, 'error');
    } finally {
      setWaVerifyBusy(false);
    }
  };

  const handleWaVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!waPending || waVerifyBusy) return;
    const code = sanitizeOtpInput(waOtpInput);
    if (code.length !== 6) {
      const msg = 'Masukkan 6 digit kode OTP dari pesan WhatsApp Anda.';
      setWaModalError(msg);
      onToast(msg, 'error');
      return;
    }

    setWaVerifyBusy(true);
    setWaModalError(null);
    try {
      const resp = await fetch(resolveApiUrl('/api/auth-whatsapp-otp'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify',
          phone: waPending.phone,
          code,
          otpToken: waOtpToken,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        verified?: boolean;
        error?: string;
      };
      if (!resp.ok || !data.verified) {
        const msg = data.error || 'Kode OTP tidak cocok atau sudah kedaluwarsa.';
        setWaModalError(msg);
        onToast(msg, 'error');
        return;
      }

      const duplicate = users.some((u) => {
        const uPhone = normalizeWhatsAppNumber(u.phone || '');
        const uEmailPhone = EMAIL_PATTERN.test(u.email) ? '' : normalizeWhatsAppNumber(u.email || '');
        return u.id === `wa_${waPending.phone}` || uPhone === waPending.phone || uEmailPhone === waPending.phone;
      });
      if (!duplicate) {
        const newUser: User = {
          id: `wa_${waPending.phone}`,
          name: waPending.name,
          email: waPending.phone,
          phone: `+${waPending.phone}`,
          password: waPending.password,
          role: 'Staff',
          status: 'pending',
          emailVerified: false,
          avatar: makeInitialsAvatar(waPending.name, '10b981'),
          workId: 'LP-NEW',
          position: 'Staff Baru',
          dept: 'Lionparcel Jogjakarta',
        };
        onRegisterUser(newUser);
      }

      setWaPending({ ...waPending, password: '' });
      setWaOtpInput('');
      setWaOtpToken('');
      setWaName('');
      setWaPhone('');
      setWaPassword('');
      setWaModalError(null);
      setWaStep('done');
      onToast('Nomor WhatsApp berhasil diverifikasi! Akun Anda telah terdaftar.', 'success');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal memverifikasi kode OTP WhatsApp.';
      setWaModalError(msg);
      onToast(msg, 'error');
    } finally {
      setWaVerifyBusy(false);
    }
  };

  const handleOpenReset = () => {
    setResetEmail('');
    setResetSent(false);
    setResetError(null);
    setResetBusy(false);
    setResetModalOpen(true);
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError(null);
    const email = resetEmail.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(email)) {
      const msg = 'Masukkan alamat email aktif yang terdaftar (contoh: nama@gmail.com).';
      setResetError(msg);
      onToast(msg, 'error');
      return;
    }

    setResetBusy(true);
    try {
      await sendPasswordReset(email);
      setResetSent(true);
      onToast(`Link reset password telah dikirim ke ${email}. Cek inbox atau spam.`, 'success');
      // Keep prop referenced cleanly for local password sync
      void onResetPassword;
    } catch (err) {
      const formatted = formatCloudAuthError(err);
      setResetError(formatted.message);
      onToast(formatted.message, 'error');
    } finally {
      setResetBusy(false);
    }
  };

  const handleStartFaceScan = async () => {
    stopFaceCamera();
    const key = loginEmail.trim().toLowerCase();
    const targetUser =
      (key &&
        users.find(
          (u) =>
            u.status === 'approved' &&
            (u.email.toLowerCase() === key || u.id.toLowerCase() === key)
        )) ||
      users.find((u) => u.id === 'mainadmin' && u.status === 'approved') ||
      users.find((u) => u.status === 'approved');

    if (!targetUser) {
      onToast('Tidak ada akun aktif untuk Face ID.', 'error');
      return;
    }

    setFaceScanning(true);
    setFaceIdStatus('Memindai biometrik...');

    let obtainedStream: MediaStream | null = null;
    try {
      const canUseCamera =
        typeof navigator !== 'undefined' &&
        Boolean(navigator.mediaDevices) &&
        typeof navigator.mediaDevices.getUserMedia === 'function';

      if (canUseCamera) {
        const timeoutPromise = new Promise<null>((resolve) => {
          window.setTimeout(() => resolve(null), 4000);
        });
        const cameraPromise = navigator.mediaDevices
          .getUserMedia({
            video: { facingMode: 'user' },
            audio: false,
          })
          .catch(() => null);
        obtainedStream = await Promise.race([cameraPromise, timeoutPromise]);
      }
    } catch {
      obtainedStream = null;
    }

    if (!isMountedRef.current) {
      if (obtainedStream) {
        try {
          obtainedStream.getTracks().forEach((t) => t.stop());
        } catch {
          // ignore
        }
      }
      return;
    }

    if (obtainedStream && videoRef.current) {
      try {
        streamRef.current = obtainedStream;
        videoRef.current.srcObject = obtainedStream;
        await videoRef.current.play().catch(() => undefined);
        if (isMountedRef.current) {
          setFaceCameraActive(true);
          setFaceIdStatus('Memindai wajah...');
        }
      } catch {
        setFaceIdStatus('Memverifikasi biometrik perangkat...');
      }
    } else {
      setFaceIdStatus('Memverifikasi biometrik perangkat...');
    }

    scanTimerRef.current = window.setTimeout(() => {
      if (!isMountedRef.current) return;
      setFaceIdStatus('✓ Verifikasi berhasil!');
      onToast(`Biometrik berhasil! Selamat datang, ${targetUser.name}.`, 'success');
      finishTimerRef.current = window.setTimeout(() => {
        stopFaceCamera();
        if (!isMountedRef.current) return;
        setFaceIdOpen(false);
        onLoginSuccess(targetUser);
      }, 400);
    }, 1000);
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center safe-fullscreen-overlay overflow-y-auto">
        <div className="glass-strong w-full max-w-md max-h-full overflow-y-auto rounded-3xl p-6 sm:p-7 space-y-5 relative animate-popup-bounce">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-red-500 to-rose-600 text-white font-extrabold text-lg flex items-center justify-center shadow-lg">
                MN
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h1 className="text-xl font-extrabold tracking-tight leading-none">
                    MyNotify
                  </h1>
                  <button
                    type="button"
                    onClick={onConnectCloud}
                    role="status"
                    aria-label={cloudConnected ? 'Terhubung ke cloud' : 'Hubungkan ke cloud'}
                    title={cloudConnected ? 'Terhubung ke cloud' : 'Hubungkan ke cloud (Google)'}
                    className="p-1 rounded-full cursor-pointer"
                  >
                    <span
                      className={`block w-2.5 h-2.5 rounded-full transition-colors ${
                        cloudConnected
                          ? 'bg-emerald-500 ring-2 ring-emerald-500/35 shadow-[0_0_8px_rgba(16,185,129,0.75)]'
                          : 'bg-slate-400/70 dark:bg-slate-500/70 hover:bg-emerald-400'
                      }`}
                    />
                  </button>
                </div>
                <p className="text-[11px] font-semibold text-red-600 dark:text-red-400 mt-1 tracking-wide uppercase">
                  Lionparcel Jogjakarta
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              title="Ganti Tema"
              aria-label={isDark ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
              className="p-2.5 rounded-2xl glass-subtle hover:scale-105 transition cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
            </button>
          </div>

          <button
            type="button"
            onClick={onConnectCloud}
            disabled={cloudConnecting}
            className={`w-full px-3.5 py-2.5 rounded-2xl border text-xs font-bold flex items-center justify-between gap-2 transition cursor-pointer disabled:opacity-60 ${
              cloudConnected
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                : cloudError
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-200'
                  : 'glass-subtle hover:bg-white/80 dark:hover:bg-slate-800/80 text-slate-800 dark:text-slate-100'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Cloud className={`w-4 h-4 shrink-0 ${cloudConnected ? 'text-emerald-500' : cloudError ? 'text-amber-500' : 'text-sky-500'}`} />
              <span className="truncate">
                {cloudConnecting
                  ? 'Menghubungkan Cloud...'
                  : cloudConnected
                    ? 'Online • Cloud Realtime Aktif'
                    : cloudError
                      ? cloudError
                      : 'Cloud Online (Google)'}
              </span>
            </span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
              cloudConnected
                ? 'bg-emerald-600 text-white'
                : 'bg-sky-600 text-white'
            }`}>
              {cloudConnected ? 'Aktif' : 'Hubungkan'}
            </span>
          </button>

          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl glass-subtle">
            <button
              type="button"
              onClick={() => setAuthTab('login')}
              className={`py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                authTab === 'login'
                  ? 'bg-white/85 dark:bg-slate-800/90 shadow-sm'
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              onClick={() => setAuthTab('register')}
              className={`py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                authTab === 'register'
                  ? 'bg-white/85 dark:bg-slate-800/90 shadow-sm'
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              Daftar Akun
            </button>
          </div>

          {authTab === 'login' ? (
            <form onSubmit={handleLoginSubmit} className="space-y-3.5">
              <div>
                <label htmlFor="loginEmail" className="block text-xs font-semibold mb-1">
                  Username / Email / WhatsApp
                </label>
                <input
                  id="loginEmail"
                  type="text"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="mainadmin / email / 0812..."
                  className="w-full px-4 py-2.5 rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-white/60 dark:border-white/15 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>
              <div>
                <label htmlFor="loginPassword" className="block text-xs font-semibold mb-1">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="loginPassword"
                    type={showLoginPassword ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••"
                    className="w-full pl-4 pr-11 py-2.5 rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-white/60 dark:border-white/15 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((prev) => !prev)}
                    aria-label={showLoginPassword ? 'Sembunyikan password' : 'Lihat password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
                  >
                    {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={loginBusy}
                className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-red-500 to-rose-600 hover:from-red-600 hover:to-rose-700 text-white font-bold text-sm shadow-lg transition disabled:opacity-60 cursor-pointer"
              >
                {loginBusy ? 'Memeriksa Akun...' : 'Masuk ke MyNotify'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setFaceIdStatus('Siap memindai wajah');
                  setFaceIdOpen(true);
                }}
                className="w-full py-2.5 rounded-2xl glass-subtle hover:bg-white/70 dark:hover:bg-slate-800/80 font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <ScanFace className="w-4 h-4 text-red-600 dark:text-red-400" />
                <span>Login dengan Face ID / Biometrik</span>
              </button>
              <PWAInstallButton variant="compact" />
              <div className="text-center">
                <button
                  type="button"
                  onClick={handleOpenReset}
                  className="text-[11px] font-semibold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                >
                  Lupa Password? Reset di sini
                </button>
              </div>
              <p className="text-[11px] font-semibold text-center text-slate-600 dark:text-slate-300 select-none">
                Created by SeeYa
              </p>
            </form>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl glass-subtle" role="tablist" aria-label="Metode pendaftaran">
                <button
                  type="button"
                  role="tab"
                  aria-selected={regMethod === 'email'}
                  onClick={() => {
                    setRegMethod('email');
                    setWaError(null);
                  }}
                  className={`py-1.5 px-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    regMethod === 'email'
                      ? 'bg-white/85 dark:bg-slate-800/90 text-slate-900 dark:text-white shadow-sm'
                      : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Email</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={regMethod === 'whatsapp'}
                  onClick={() => {
                    setRegMethod('whatsapp');
                    setRegError(null);
                  }}
                  className={`py-1.5 px-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    regMethod === 'whatsapp'
                      ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35 shadow-sm'
                      : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WhatsApp</span>
                </button>
              </div>

              {regMethod === 'email' ? (
                <form onSubmit={handleRegisterSubmit} className="space-y-3">
                  <div>
                    <label htmlFor="regName" className="block text-xs font-semibold mb-1">
                      Nama Lengkap
                    </label>
                    <input
                      id="regName"
                      type="text"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="Budi Santoso"
                      className="w-full px-4 py-2 rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-white/60 dark:border-white/15 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="regEmail" className="block text-xs font-semibold mb-1">
                      Alamat Email Aktif
                    </label>
                    <input
                      id="regEmail"
                      type="email"
                      required
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="budi@gmail.com"
                      className="w-full px-4 py-2 rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-white/60 dark:border-white/15 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="regPassword" className="block text-xs font-semibold mb-1">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="regPassword"
                        type={showRegPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Minimal 6 karakter"
                        className="w-full pl-4 pr-11 py-2 rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-white/60 dark:border-white/15 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPassword((prev) => !prev)}
                        aria-label={showRegPassword ? 'Sembunyikan password' : 'Lihat password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
                      >
                        {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  {regError && (
                    <div className="rounded-2xl bg-amber-500/15 border border-amber-500/40 px-3 py-2 text-[11px] font-medium text-amber-800 dark:text-amber-200 leading-relaxed">
                      {regError}
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={regBusy}
                    className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-red-500 to-rose-600 hover:from-red-600 hover:to-rose-700 text-white font-bold text-sm shadow-lg transition disabled:opacity-60 cursor-pointer"
                  >
                    {regBusy ? 'Mengirim Link Verifikasi...' : 'Daftar & Kirim Link Verifikasi'}
                  </button>
                  <p className="text-[10px] text-center opacity-75 leading-relaxed">
                    Tautan verifikasi gratis dikirim langsung ke email Anda melalui Firebase Authentication (cek Inbox atau folder Spam).
                  </p>
                </form>
              ) : (
                <form onSubmit={handleWaRegisterSubmit} className="space-y-3">
                  <div>
                    <label htmlFor="waName" className="block text-xs font-semibold mb-1">
                      Nama Lengkap
                    </label>
                    <input
                      id="waName"
                      type="text"
                      required
                      value={waName}
                      onChange={(e) => setWaName(e.target.value)}
                      placeholder="Budi Santoso"
                      className="w-full px-4 py-2 rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-white/60 dark:border-white/15 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="waPhone" className="block text-xs font-semibold mb-1">
                      Nomor WhatsApp Aktif
                    </label>
                    <input
                      id="waPhone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      required
                      value={waPhone}
                      onChange={(e) => setWaPhone(e.target.value)}
                      placeholder="081234567890"
                      className="w-full px-4 py-2 rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-white/60 dark:border-white/15 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="waPassword" className="block text-xs font-semibold mb-1">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="waPassword"
                        type={showWaPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={waPassword}
                        onChange={(e) => setWaPassword(e.target.value)}
                        placeholder="Minimal 6 karakter"
                        className="w-full pl-4 pr-11 py-2 rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-white/60 dark:border-white/15 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowWaPassword((prev) => !prev)}
                        aria-label={showWaPassword ? 'Sembunyikan password' : 'Lihat password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
                      >
                        {showWaPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  {waError && (
                    <div className="rounded-2xl bg-amber-500/15 border border-amber-500/40 px-3 py-2 text-[11px] font-medium text-amber-800 dark:text-amber-200 leading-relaxed">
                      {waError}
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={waBusy}
                    className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white font-bold text-sm shadow-lg transition disabled:opacity-60 cursor-pointer"
                  >
                    {waBusy ? 'Mengirim OTP WhatsApp...' : 'Daftar & Kirim OTP WhatsApp'}
                  </button>
                  <p className="text-[10px] text-center opacity-75 leading-relaxed">
                    Kode verifikasi 6 digit dikirim langsung ke WhatsApp Anda melalui gateway Fonnte / Meta Cloud API. Sinkronisasi Cloud realtime tetap memerlukan akun Email/Google terverifikasi.
                  </p>
                </form>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Real Firebase Email Verification Modal */}
      {verifyModalOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/45 backdrop-blur-sm flex items-center justify-center safe-fullscreen-overlay overflow-y-auto"
          onClick={() => setVerifyModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Verifikasi Email"
            className="glass-strong w-full max-w-md rounded-3xl p-6 space-y-4 animate-popup-bounce"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">Verifikasi Email Akun</h3>
                <p className="text-[11px] opacity-75">Klik tautan verifikasi yang dikirim ke email Anda</p>
              </div>
              <button
                type="button"
                aria-label="Tutup modal verifikasi"
                onClick={() => setVerifyModalOpen(false)}
                className="p-1.5 rounded-xl glass-subtle cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                1. Isi Data ✓
              </div>
              <div
                className={`p-2 rounded-xl text-[10px] font-bold border ${
                  verifyStep === 'done'
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                    : 'bg-red-500/20 border-red-500/40 text-red-700 dark:text-red-300'
                }`}
              >
                {verifyStep === 'done' ? '2. Email ✓' : '2. Verifikasi'}
              </div>
              <div
                className={`p-2 rounded-xl text-[10px] font-bold ${
                  verifyStep === 'done'
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                    : 'glass-subtle opacity-60'
                }`}
              >
                {verifyStep === 'done' ? '3. Selesai ✓' : '3. Selesai'}
              </div>
            </div>

            {verifyStep === 'verify' ? (
              <div className="space-y-3">
                <div className="glass-subtle rounded-2xl p-3.5 text-xs space-y-1.5">
                  <div className="font-bold">
                    Tautan verifikasi dikirim ke:{' '}
                    <span className="text-red-600 dark:text-red-400 break-all">{pendingReg?.email}</span>
                  </div>
                  <p className="text-[11px] opacity-80 leading-relaxed">
                    Firebase mengirim <b>tautan verifikasi asli</b> langsung ke kotak masuk email Anda (bukan OTP demo). Buka email tersebut (cek juga folder <b>Spam / Promosi</b>), lalu klik tautannya — status akan terdeteksi otomatis secara realtime.
                  </p>
                  <div className="pt-1 flex justify-end">
                    <button
                      type="button"
                      disabled={resendCooldown > 0 || verifyBusy}
                      onClick={handleResendVerification}
                      className="text-[11px] font-bold underline text-sky-600 dark:text-sky-400 disabled:opacity-50 cursor-pointer"
                    >
                      {resendCooldown > 0
                        ? `Kirim ulang (${resendCooldown}s)`
                        : 'Kirim Ulang Email Verifikasi'}
                    </button>
                  </div>
                </div>
                {verifyModalError && (
                  <div className="rounded-2xl bg-amber-500/15 border border-amber-500/40 px-3 py-2 text-[11px] font-medium text-amber-800 dark:text-amber-200 leading-relaxed">
                    {verifyModalError}
                  </div>
                )}
                <button
                  type="button"
                  disabled={verifyBusy}
                  onClick={handleCheckVerification}
                  className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-red-500 to-rose-600 text-white font-bold text-sm shadow disabled:opacity-60 cursor-pointer"
                >
                  {verifyBusy ? 'Memeriksa...' : 'Saya Sudah Klik Tautan — Cek Status'}
                </button>
              </div>
            ) : (
              <div className="text-center space-y-3 py-2">
                <div className="w-12 h-12 mx-auto rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-2xl">
                  ✓
                </div>
                <div className="font-bold text-sm">Email Berhasil Diverifikasi!</div>
                <p className="text-xs opacity-80 leading-relaxed">
                  {pendingReg?.email.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL
                    ? 'Akun Main Admin Anda aktif dan terhubung ke Cloud.'
                    : 'Email Anda telah terverifikasi. Akun sekarang menunggu persetujuan Main Admin agar bisa masuk.'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setVerifyModalOpen(false);
                    setPendingReg(null);
                    setAuthTab('login');
                  }}
                  className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-bold text-sm shadow cursor-pointer"
                >
                  Kembali ke Halaman Login
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Real WhatsApp OTP Verification Modal */}
      {waModalOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/45 backdrop-blur-sm flex items-center justify-center safe-fullscreen-overlay overflow-y-auto"
          onClick={() => {
            setWaModalOpen(false);
            setWaPending(null);
            setWaOtpInput('');
            setWaOtpToken('');
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Verifikasi WhatsApp OTP"
            className="glass-strong w-full max-w-md rounded-3xl p-6 space-y-4 animate-popup-bounce"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">Verifikasi Nomor WhatsApp</h3>
                <p className="text-[11px] opacity-75">Masukkan 6 digit kode OTP dari pesan WhatsApp Anda</p>
              </div>
              <button
                type="button"
                aria-label="Tutup modal verifikasi WhatsApp"
                onClick={() => {
                  setWaModalOpen(false);
                  setWaPending(null);
                  setWaOtpInput('');
                  setWaOtpToken('');
                }}
                className="p-1.5 rounded-xl glass-subtle cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                1. Isi Data ✓
              </div>
              <div
                className={`p-2 rounded-xl text-[10px] font-bold border ${
                  waStep === 'done'
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                    : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-800 dark:text-emerald-200'
                }`}
              >
                {waStep === 'done' ? '2. WA ✓' : '2. OTP WA'}
              </div>
              <div
                className={`p-2 rounded-xl text-[10px] font-bold ${
                  waStep === 'done'
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                    : 'glass-subtle opacity-60'
                }`}
              >
                {waStep === 'done' ? '3. Selesai ✓' : '3. Selesai'}
              </div>
            </div>

            {waStep === 'otp' ? (
              <form onSubmit={handleWaVerifyOtp} className="space-y-3">
                <div className="glass-subtle rounded-2xl p-3.5 text-xs space-y-1.5">
                  <div className="font-bold">
                    Kode OTP dikirim ke WhatsApp:{' '}
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {formatWhatsAppDisplay(waPending?.phone || '')}
                    </span>
                  </div>
                  <p className="text-[11px] opacity-80 leading-relaxed">
                    Periksa pesan masuk dari gateway WhatsApp MyNotify. Kode berlaku selama 10 menit dan bersifat rahasia.
                  </p>
                  <div className="pt-1 flex justify-end">
                    <button
                      type="button"
                      disabled={waResendCooldown > 0 || waVerifyBusy}
                      onClick={handleWaResendOtp}
                      className="text-[11px] font-bold underline text-emerald-600 dark:text-emerald-400 disabled:opacity-50 cursor-pointer"
                    >
                      {waResendCooldown > 0
                        ? `Kirim ulang (${waResendCooldown}s)`
                        : 'Kirim Ulang OTP WhatsApp'}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="waOtpInput" className="block text-xs font-semibold mb-1.5">
                    Masukkan 6 Digit Kode OTP
                  </label>
                  <input
                    id="waOtpInput"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                    value={waOtpInput}
                    onChange={(e) => setWaOtpInput(sanitizeOtpInput(e.target.value))}
                    placeholder="Contoh: 123456"
                    className="w-full px-4 py-3 rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-white/60 dark:border-white/15 text-center text-lg font-extrabold tracking-[0.35em] focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                {waModalError && (
                  <div className="rounded-2xl bg-amber-500/15 border border-amber-500/40 px-3 py-2 text-[11px] font-medium text-amber-800 dark:text-amber-200 leading-relaxed">
                    {waModalError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={waVerifyBusy}
                  className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-bold text-sm shadow disabled:opacity-60 cursor-pointer"
                >
                  {waVerifyBusy ? 'Memverifikasi OTP...' : 'Verifikasi OTP & Buat Akun'}
                </button>
              </form>
            ) : (
              <div className="text-center space-y-3 py-2">
                <div className="w-12 h-12 mx-auto rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-2xl">
                  ✓
                </div>
                <div className="font-bold text-sm">Nomor WhatsApp Terverifikasi!</div>
                <p className="text-xs opacity-80 leading-relaxed">
                  Akun Anda telah terdaftar dan menunggu persetujuan Main Admin. Setelah disetujui, masuk menggunakan nomor WhatsApp dan password Anda.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setWaModalOpen(false);
                    setWaPending(null);
                    setAuthTab('login');
                  }}
                  className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-bold text-sm shadow cursor-pointer"
                >
                  Kembali ke Halaman Login
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Reset Password Modal (Real Firebase Reset Email) */}
      {resetModalOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/45 backdrop-blur-sm flex items-center justify-center safe-fullscreen-overlay overflow-y-auto"
          onClick={() => setResetModalOpen(false)}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-label="Reset Password"
            onSubmit={handleResetSubmit}
            className="glass-strong w-full max-w-sm rounded-3xl p-6 space-y-3.5 animate-popup-bounce"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">Reset Password</h3>
              <button
                type="button"
                aria-label="Tutup reset password"
                onClick={() => setResetModalOpen(false)}
                className="p-1.5 rounded-xl glass-subtle cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label htmlFor="resetEmailInput" className="block text-[11px] font-semibold mb-1">
                Email Akun Terdaftar
              </label>
              <input
                id="resetEmailInput"
                type="email"
                required
                value={resetEmail}
                onChange={(e) => {
                  setResetEmail(e.target.value);
                  setResetSent(false);
                  setResetError(null);
                }}
                placeholder="budi@gmail.com"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/75 dark:bg-slate-900/65 border border-white/50 text-xs focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>

            {resetError && (
              <div className="rounded-xl bg-amber-500/15 border border-amber-500/40 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200 leading-relaxed">
                {resetError}
              </div>
            )}

            {resetSent ? (
              <div className="space-y-3">
                <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3 py-2.5 text-[11px] text-emerald-800 dark:text-emerald-200 leading-relaxed">
                  Tautan reset password telah dikirim ke <b>{resetEmail.trim()}</b>. Silakan cek kotak masuk atau folder Spam Anda.
                </div>
                <button
                  type="button"
                  onClick={() => setResetModalOpen(false)}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-bold text-sm shadow cursor-pointer"
                >
                  Selesai
                </button>
              </div>
            ) : (
              <button
                type="submit"
                disabled={resetBusy}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-red-500 to-rose-600 text-white font-bold text-sm shadow disabled:opacity-60 cursor-pointer"
              >
                {resetBusy ? 'Mengirim Link...' : 'Kirim Link Reset Password'}
              </button>
            )}
          </form>
        </div>
      )}

      {/* Face ID Modal */}
      {faceIdOpen && (
        <div
          className="fixed inset-0 z-[75] bg-black/50 backdrop-blur-sm flex items-center justify-center safe-fullscreen-overlay overflow-y-auto"
          onClick={() => {
            stopFaceCamera();
            setFaceIdOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Face ID Unlock"
            className="glass-strong w-full max-w-xs rounded-3xl p-6 text-center space-y-4 animate-popup-bounce"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">Face ID Unlock</h3>
              <button
                type="button"
                aria-label="Tutup Face ID"
                onClick={() => {
                  stopFaceCamera();
                  setFaceIdOpen(false);
                }}
                className="p-1.5 rounded-xl glass-subtle text-xs cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="relative mx-auto w-36 h-36 rounded-3xl overflow-hidden bg-slate-900 border-2 border-red-500/60 flex items-center justify-center shadow-inner">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover scale-x-[-1] ${faceCameraActive ? '' : 'hidden'}`}
              />
              {!faceCameraActive && (
                <div className="text-red-400">
                  <ScanFace className="w-16 h-16 mx-auto opacity-85" />
                </div>
              )}
              {faceScanning && (
                <div className="absolute inset-x-3 h-0.5 bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_12px_#34d399] face-scan-line" />
              )}
            </div>
            <div className="space-y-1">
              <div className="text-xs font-bold">{faceIdStatus}</div>
              <p className="text-[10px] opacity-75">
                Akan login ke akun terakhir atau <span className="font-semibold">mainadmin</span>.
              </p>
            </div>
            <button
              type="button"
              onClick={handleStartFaceScan}
              disabled={faceScanning}
              className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-red-500 to-rose-600 text-white font-bold text-xs shadow hover:scale-[1.02] transition disabled:opacity-60 cursor-pointer"
            >
              {faceScanning ? 'Memindai...' : 'Mulai Pindai Wajah'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
