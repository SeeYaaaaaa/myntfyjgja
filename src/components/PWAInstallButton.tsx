import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Capacitor } from '@capacitor/core';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'row' | 'compact';
  onInstalled?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
  onInstalled,
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled || Capacitor.isNativePlatform()) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) onInstalled?.();
      return;
    }
    setShowGuide(true);
  };

  if (variant === 'compact' && !isInstallable && !isIOS) {
    return null;
  }

  const subtitle = isInstallable
    ? 'Pasang langsung di layar utama perangkat'
    : isIOS
      ? 'Tambah ke Layar Utama lewat Safari'
      : 'Panduan instal di Android / iOS / Desktop';

  return (
    <>
      {variant === 'row' ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full text-left glass-subtle rounded-2xl p-2.5 hover:bg-white/60 dark:hover:bg-slate-800/65 transition flex items-center justify-between gap-3 cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <Smartphone className="w-5 h-5 text-red-600 dark:text-red-400" />
            <div>
              <div className="text-xs font-bold">Instal Aplikasi (PWA)</div>
              <div className="text-[10px] opacity-75">{subtitle}</div>
            </div>
          </div>
          <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-red-500/15 text-red-600 dark:text-red-300 border border-red-500/25 shrink-0">
            {isInstallable ? 'Instal' : 'Panduan'}
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="w-full py-2.5 px-3 rounded-2xl glass-subtle hover:bg-white/65 dark:hover:bg-slate-800/65 text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer"
        >
          <Download className="w-4 h-4 text-red-600 dark:text-red-400" />
          <span>{isInstallable ? 'Instal Aplikasi MyNotify' : 'Instal di iPhone / iPad'}</span>
        </button>
      )}

      {showGuide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setShowGuide(false)}
          >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Panduan Instalasi MyNotify"
            className="glass-strong w-full max-w-sm rounded-3xl p-6 space-y-4 animate-popup-bounce text-slate-900 dark:text-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <img
                  src="/pwa-192x192.png"
                  alt="MyNotify"
                  className="w-10 h-10 rounded-xl shadow-md"
                />
                <div>
                  <h3 className="font-bold text-sm">Instal MyNotify</h3>
                  <p className="text-[11px] opacity-75">
                    {isIOS
                      ? 'Panduan iOS (Safari)'
                      : isAndroid
                        ? 'Panduan Android (Chrome)'
                        : 'Panduan Perangkat Anda'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Tutup panduan instalasi"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-xl glass-subtle cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-xs leading-relaxed">
                <li className="glass-subtle rounded-2xl p-3 flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Buka aplikasi ini di <strong>Safari</strong>, lalu ketuk
                    ikon <strong>Bagikan</strong>{' '}
                    <Share className="inline w-3.5 h-3.5 -mt-0.5" /> di bagian
                    bawah layar.
                  </span>
                </li>
                <li className="glass-subtle rounded-2xl p-3 flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Gulir ke bawah dan pilih{' '}
                    <strong>Tambah ke Layar Utama</strong>.
                  </span>
                </li>
                <li className="glass-subtle rounded-2xl p-3 flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    Ketuk <strong>Tambah</strong>. Ikon MyNotify akan muncul di
                    layar utama iPhone/iPad Anda.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-xs leading-relaxed">
                <li className="glass-subtle rounded-2xl p-3 flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    <strong>Android (Chrome):</strong> ketuk menu{' '}
                    <strong>⋮</strong> lalu pilih{' '}
                    <strong>Instal aplikasi</strong> atau{' '}
                    <strong>Tambahkan ke layar utama</strong>.
                  </span>
                </li>
                <li className="glass-subtle rounded-2xl p-3 flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    <strong>iOS (Safari):</strong> ketuk ikon{' '}
                    <strong>Bagikan</strong> lalu pilih{' '}
                    <strong>Tambah ke Layar Utama</strong>.
                  </span>
                </li>
                <li className="glass-subtle rounded-2xl p-3 flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    <strong>Desktop (Chrome/Edge):</strong> klik ikon instal di
                    sisi kanan bilah alamat browser.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-red-500 to-rose-600 text-white text-xs font-bold shadow-md hover:opacity-95 transition cursor-pointer"
            >
              Mengerti
            </button>
          </div>
        </div>,
          document.body
        )}
    </>
  );
};
