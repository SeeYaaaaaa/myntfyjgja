import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed top-0 inset-x-0 sm:top-auto sm:bottom-4 sm:right-4 sm:left-auto z-[60] flex justify-center sm:justify-end sm:px-4 pointer-events-none safe-offline-bar bg-amber-600/95 sm:bg-transparent">
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-auto w-full sm:w-auto flex items-center justify-center gap-1.5 sm:gap-2 rounded-none sm:rounded-full bg-amber-600/95 backdrop-blur-md sm:border sm:border-amber-200/60 px-3 py-1 sm:px-3.5 sm:py-1.5 text-[10px] sm:text-[11px] font-semibold text-white shadow-md sm:shadow-lg whitespace-nowrap"
      >
        <WifiOff className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
        <span>Mode Offline — Menampilkan data tersimpan</span>
      </div>
    </div>
  );
};
