import type { NotificationItem, ToastItem } from '../types/chat';

interface ToastContainerProps {
  toasts: ToastItem[];
  tagPopups: NotificationItem[];
  onDismissToast: (id: string) => void;
  onDismissTagPopup: (id: string) => void;
  onOpenTagPopup: (notif: NotificationItem) => void;
}

export function ToastContainer({
  toasts,
  tagPopups,
  onDismissToast,
  onDismissTagPopup,
  onOpenTagPopup,
}: ToastContainerProps) {
  return (
    <div
      id="toastContainer"
      aria-live="polite"
      className="fixed safe-toast-anchor z-[90] flex flex-col gap-2.5 w-80 max-w-[calc(100vw-2rem)] pointer-events-none"
    >
      {tagPopups.map((notif) => (
        <div
          key={notif.id}
          className="pointer-events-auto glass-strong border-l-4 border-red-500 rounded-2xl p-3.5 shadow-2xl animate-toast-bounce"
        >
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={() => onOpenTagPopup(notif)}
              className="text-left flex-1 min-w-0 cursor-pointer"
            >
              <div className="text-xs font-extrabold text-red-600 dark:text-red-400">
                🔔 Anda di-tag oleh {notif.fromName}
              </div>
              <div className="text-[11px] font-semibold mt-0.5 text-slate-700 dark:text-slate-200 truncate">
                {notif.chatName}
              </div>
              <div className="text-xs mt-1 text-slate-800 dark:text-slate-100 line-clamp-2">
                {notif.text}
              </div>
            </button>
            <button
              type="button"
              aria-label="Tutup notifikasi"
              onClick={() => onDismissTagPopup(notif.id)}
              className="text-[11px] font-bold opacity-70 hover:opacity-100 px-1 cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      ))}

      {toasts.map((toast) => {
        const color =
          toast.type === 'error'
            ? 'border-red-500 text-red-700 dark:text-red-300'
            : toast.type === 'success'
              ? 'border-emerald-500 text-emerald-700 dark:text-emerald-300'
              : 'border-sky-500 text-slate-800 dark:text-slate-100';
        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto glass-strong border-l-4 ${color} rounded-2xl px-4 py-3 text-xs font-semibold shadow-xl flex items-start justify-between gap-2 animate-toast-bounce`}
          >
            <span className="min-w-0 break-words">{toast.message}</span>
            <button
              type="button"
              aria-label="Tutup pesan"
              onClick={() => onDismissToast(toast.id)}
              className="text-[11px] font-bold opacity-70 hover:opacity-100 shrink-0 cursor-pointer"
            >
              ✕
            </button>
          </div>
        );
      })}
    </div>
  );
}
