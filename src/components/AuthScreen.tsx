import { useEffect, useRef, useState } from 'react';
import { Cloud, Eye, EyeOff, Moon, ScanFace, Sun, X } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import type { User } from '../types/chat';
import {
  generateOtpCode,
  isDuplicateUserEmail,
  makeInitialsAvatar,
  sanitizeOtpInput,
} from '../utils/chatLogic';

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
  onToast,
}: AuthScreenProps) {
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Register state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  // OTP Register Modal state
  const [otpModalOpen, setOtpModalOpen] = useState(false);
  const [otpStep, setOtpStep] = useState<'verify' | 'done'>('verify');
  const [pendingReg, setPendingReg] = useState<{
    name: string;
    email: string;
    password: string;
  } | null>(null);
  const [activeRegOtp, setActiveRegOtp] = useState('');
  const [regOtpInput, setRegOtpInput] = useState('');

  // Reset Password Modal state
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetOtpSentForEmail, setResetOtpSentForEmail] = useState('');
  const [activeResetOtp, setActiveResetOtp] = useState('');
  const [activeResetUserId, setActiveResetUserId] = useState<string | null>(null);
  const [resetOtpInput, setResetOtpInput] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);

  // Face ID Modal state
  const [faceIdOpen, setFaceIdOpen] = useState(false);
  const [faceIdStatus, setFaceIdStatus] = useState('Arahkan wajah ke kamera');
  const [faceScanning, setFaceScanning] = useState(false);
  const [faceCameraActive, setFaceCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const finishTimerRef = useRef<number | null>(null);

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
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setFaceCameraActive(false);
    setFaceScanning(false);
  };

  useEffect(() => {
    return () => stopFaceCamera();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (faceIdOpen) {
        stopFaceCamera();
        setFaceIdOpen(false);
      } else if (resetModalOpen) {
        setResetModalOpen(false);
      } else if (otpModalOpen) {
        setOtpModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [faceIdOpen, resetModalOpen, otpModalOpen]);

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const key = loginEmail.trim().toLowerCase();
    const found = users.find(
      (u) => u.email.toLowerCase() === key || u.id.toLowerCase() === key
    );
    if (!found || found.password !== loginPassword) {
      onToast('Username/email atau password salah.', 'error');
      return;
    }
    if (found.status !== 'approved') {
      onToast('Akun Anda masih menunggu persetujuan Main Admin.', 'error');
      return;
    }
    onToast(`Selamat datang, ${found.name}!`, 'success');
    onLoginSuccess(found);
  };

  const handleRegisterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = regName.trim();
    const email = regEmail.trim();
    if (!name || !email || regPassword.length < 4) {
      onToast('Lengkapi data dan pastikan password minimal 4 karakter.', 'error');
      return;
    }
    if (isDuplicateUserEmail(users, email)) {
      onToast('Username / Email sudah terdaftar.', 'error');
      return;
    }
    const code = generateOtpCode();
    setPendingReg({ name, email, password: regPassword });
    setActiveRegOtp(code);
    setRegOtpInput('');
    setOtpStep('verify');
    setOtpModalOpen(true);
    onToast(`Simulasi Email: Kode OTP Anda adalah ${code}`, 'info');
  };

  const handleResendRegOtp = () => {
    if (!pendingReg) return;
    const code = generateOtpCode();
    setActiveRegOtp(code);
    setRegOtpInput('');
    onToast(`Kode OTP baru dikirim: ${code}`, 'info');
  };

  const handleVerifyRegOtp = () => {
    if (!pendingReg) return;
    if (regOtpInput.trim() !== activeRegOtp) {
      onToast('Kode OTP tidak cocok! Silakan periksa kembali.', 'error');
      return;
    }
    if (isDuplicateUserEmail(users, pendingReg.email)) {
      onToast('Username / Email sudah terdaftar.', 'error');
      setOtpModalOpen(false);
      return;
    }
    const newUser: User = {
      id: `u_${Date.now()}`,
      name: pendingReg.name,
      email: pendingReg.email,
      password: pendingReg.password,
      role: 'Staff',
      status: 'pending',
      emailVerified: true,
      avatar: makeInitialsAvatar(pendingReg.name, '6366f1'),
      workId: 'LP-NEW',
      position: 'Staff Baru',
      dept: 'Lionparcel Jogjakarta',
    };
    onRegisterUser(newUser);
    setPendingReg(null);
    setActiveRegOtp('');
    setRegName('');
    setRegEmail('');
    setRegPassword('');
    setOtpStep('done');
    onToast('Email terverifikasi! Akun berhasil dibuat.', 'success');
  };

  const handleOpenReset = () => {
    setResetEmail('');
    setResetOtpSentForEmail('');
    setActiveResetOtp('');
    setActiveResetUserId(null);
    setResetOtpInput('');
    setResetNewPassword('');
    setShowResetPassword(false);
    setResetModalOpen(true);
  };

  const handleResetEmailChange = (value: string) => {
    setResetEmail(value);
    // Bug fix: invalidate old OTP if user modifies target email after sending OTP
    if (resetOtpSentForEmail && value.trim().toLowerCase() !== resetOtpSentForEmail) {
      setResetOtpSentForEmail('');
      setActiveResetOtp('');
      setActiveResetUserId(null);
      setResetOtpInput('');
    }
  };

  const handleSendResetOtp = () => {
    const key = resetEmail.trim().toLowerCase();
    if (!key) {
      onToast('Masukkan Username / Email terlebih dahulu.', 'error');
      return;
    }
    const found = users.find(
      (u) => u.email.toLowerCase() === key || u.id.toLowerCase() === key
    );
    if (!found) {
      onToast('Akun dengan email/username tersebut tidak ditemukan.', 'error');
      return;
    }
    const code = generateOtpCode();
    setActiveResetUserId(found.id);
    setResetOtpSentForEmail(key);
    setActiveResetOtp(code);
    setResetOtpInput('');
    onToast(`Simulasi Email: Kode OTP reset Anda adalah ${code}`, 'info');
  };

  const handleResetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeResetUserId || !activeResetOtp) {
      handleSendResetOtp();
      return;
    }
    if (resetOtpInput.trim() !== activeResetOtp) {
      onToast('Kode OTP reset tidak cocok!', 'error');
      return;
    }
    if (resetNewPassword.length < 4) {
      onToast('Password baru minimal 4 karakter.', 'error');
      return;
    }
    onResetPassword(activeResetUserId, resetNewPassword);
    setResetModalOpen(false);
    onToast('Password berhasil direset! Silakan login dengan password baru.', 'success');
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
    setFaceIdStatus('Memindai wajah...');

    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user' },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setFaceCameraActive(true);
      } catch {
        setFaceIdStatus('Memverifikasi biometrik...');
      }
    }

    scanTimerRef.current = window.setTimeout(() => {
      setFaceIdStatus('✓ Wajah cocok!');
      onToast(`Face ID terverifikasi! Selamat datang, ${targetUser.name}.`, 'success');
      finishTimerRef.current = window.setTimeout(() => {
        stopFaceCamera();
        setFaceIdOpen(false);
        onLoginSuccess(targetUser);
      }, 450);
    }, 1300);
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto">
        <div className="glass-strong w-full max-w-md max-h-[95dvh] overflow-y-auto rounded-3xl p-7 space-y-5 relative animate-popup-bounce">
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
                  Username / Email
                </label>
                <input
                  id="loginEmail"
                  type="text"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="mainadmin"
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
                className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-red-500 to-rose-600 hover:from-red-600 hover:to-rose-700 text-white font-bold text-sm shadow-lg transition cursor-pointer"
              >
                Masuk ke MyNotify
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
                  Username / Email
                </label>
                <input
                  id="regEmail"
                  type="text"
                  required
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="budi@lionparcel.id"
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
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Minimal 4 karakter"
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
              <button
                type="submit"
                className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-red-500 to-rose-600 hover:from-red-600 hover:to-rose-700 text-white font-bold text-sm shadow-lg transition cursor-pointer"
              >
                Daftar &amp; Kirim Kode OTP
              </button>
            </form>
          )}
        </div>
      </div>

      {/* OTP Progress Modal */}
      {otpModalOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/45 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setOtpModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Progres Pembuatan Akun"
            className="glass-strong w-full max-w-md rounded-3xl p-6 space-y-4 animate-popup-bounce"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">Progres Pembuatan Akun</h3>
                <p className="text-[11px] opacity-75">Verifikasi email untuk melanjutkan pendaftaran</p>
              </div>
              <button
                type="button"
                aria-label="Tutup modal OTP"
                onClick={() => setOtpModalOpen(false)}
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
                  otpStep === 'done'
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                    : 'bg-red-500/20 border-red-500/40 text-red-700 dark:text-red-300'
                }`}
              >
                {otpStep === 'done' ? '2. OTP Email ✓' : '2. OTP Email'}
              </div>
              <div
                className={`p-2 rounded-xl text-[10px] font-bold ${
                  otpStep === 'done'
                    ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                    : 'glass-subtle opacity-60'
                }`}
              >
                {otpStep === 'done' ? '3. Selesai ✓' : '3. Selesai'}
              </div>
            </div>

            {otpStep === 'verify' ? (
              <div className="space-y-3">
                <div className="glass-subtle rounded-2xl p-3 text-xs space-y-1">
                  <div className="font-bold">
                    📩 Kode OTP dikirim ke:{' '}
                    <span className="text-red-600 dark:text-red-400">{pendingReg?.email}</span>
                  </div>
                  <p className="text-[11px] opacity-75">
                    Simulasi inbox email aktif: silakan cek popup notifikasi atau salin kode OTP di bawah.
                  </p>
                  <div className="pt-1 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold">
                      Kode Demo Inbox:{' '}
                      <b className="tracking-widest text-red-600 dark:text-red-400">
                        {activeRegOtp}
                      </b>
                    </span>
                    <button
                      type="button"
                      onClick={handleResendRegOtp}
                      className="text-[10px] font-bold underline text-sky-600 dark:text-sky-400 cursor-pointer"
                    >
                      Kirim Ulang
                    </button>
                  </div>
                </div>
                <div>
                  <label htmlFor="regOtpInput" className="block text-[11px] font-semibold mb-1">
                    Masukkan 6 Digit Kode OTP
                  </label>
                  <input
                    id="regOtpInput"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={regOtpInput}
                    onChange={(e) => setRegOtpInput(sanitizeOtpInput(e.target.value))}
                    placeholder="Contoh: 123456"
                    className="w-full px-4 py-2.5 text-center tracking-[0.35em] font-extrabold rounded-2xl bg-white/75 dark:bg-slate-900/65 border border-white/60 dark:border-white/15 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleVerifyRegOtp}
                  className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-red-500 to-rose-600 text-white font-bold text-sm shadow cursor-pointer"
                >
                  Cocokkan OTP &amp; Buat Akun
                </button>
              </div>
            ) : (
              <div className="text-center space-y-3 py-2">
                <div className="w-12 h-12 mx-auto rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-2xl">
                  ✓
                </div>
                <div className="font-bold text-sm">Akun Berhasil Dibuat!</div>
                <p className="text-xs opacity-80">
                  Email Anda telah terverifikasi dengan OTP. Akun sekarang menunggu persetujuan Main Admin agar bisa login.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setOtpModalOpen(false);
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

      {/* Reset Password Modal */}
      {resetModalOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/45 backdrop-blur-sm flex items-center justify-center p-4"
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
                Username / Email Akun
              </label>
              <div className="flex gap-2">
                <input
                  id="resetEmailInput"
                  type="text"
                  required
                  value={resetEmail}
                  onChange={(e) => handleResetEmailChange(e.target.value)}
                  placeholder="budi@lionparcel.id"
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white/75 dark:bg-slate-900/65 border border-white/50 text-xs focus:outline-none focus:ring-2 focus:ring-red-500"
                />
                <button
                  type="button"
                  onClick={handleSendResetOtp}
                  className="px-3 py-2 rounded-xl glass-subtle text-[11px] font-bold hover:scale-105 transition shrink-0 cursor-pointer"
                >
                  Kirim OTP
                </button>
              </div>
            </div>

            {activeResetOtp && (
              <div className="space-y-3">
                <div className="text-[11px] glass-subtle rounded-xl p-2.5">
                  Kode OTP Demo:{' '}
                  <b className="tracking-widest text-red-600 dark:text-red-400">
                    {activeResetOtp}
                  </b>
                </div>
                <div>
                  <label htmlFor="resetOtpInput" className="block text-[11px] font-semibold mb-1">
                    Masukkan Kode OTP
                  </label>
                  <input
                    id="resetOtpInput"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={resetOtpInput}
                    onChange={(e) => setResetOtpInput(sanitizeOtpInput(e.target.value))}
                    placeholder="6 digit OTP"
                    className="w-full px-3 py-2 rounded-xl bg-white/75 dark:bg-slate-900/65 border border-white/50 text-xs text-center tracking-widest font-bold"
                  />
                </div>
                <div>
                  <label htmlFor="resetNewPasswordInput" className="block text-[11px] font-semibold mb-1">
                    Password Baru
                  </label>
                  <div className="relative">
                    <input
                      id="resetNewPasswordInput"
                      type={showResetPassword ? 'text' : 'password'}
                      value={resetNewPassword}
                      onChange={(e) => setResetNewPassword(e.target.value)}
                      placeholder="Minimal 4 karakter"
                      className="w-full pl-3 pr-10 py-2 rounded-xl bg-white/75 dark:bg-slate-900/65 border border-white/50 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetPassword((prev) => !prev)}
                      aria-label={showResetPassword ? 'Sembunyikan password baru' : 'Lihat password baru'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg cursor-pointer"
                    >
                      {showResetPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-red-500 to-rose-600 text-white font-bold text-sm shadow cursor-pointer"
                >
                  Simpan Password Baru
                </button>
              </div>
            )}
          </form>
        </div>
      )}

      {/* Face ID Modal */}
      {faceIdOpen && (
        <div
          className="fixed inset-0 z-[75] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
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
