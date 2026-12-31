import React, { useEffect, useRef, useState } from 'react';
import { Mic, Send, Square, Trash2 } from 'lucide-react';
import { formatAudioDuration } from '../utils/shiftReminders';

interface VoiceRecorderButtonProps {
  disabled?: boolean;
  onSendVoiceNote: (dataUrl: string, durationSec: number, mimeType: string) => void;
  onToast: (message: string, type?: 'info' | 'success' | 'error') => void;
}

const MAX_RECORD_SECONDS = 60;

function pickSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported?.(c)) return c;
  }
  return '';
}

export const VoiceRecorderButton: React.FC<VoiceRecorderButtonProps> = ({
  disabled,
  onSendVoiceNote,
  onToast,
}) => {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);
  const startedAtRef = useRef<number>(0);

  const cleanupMedia = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
    chunksRef.current = [];
  };

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      cleanupMedia();
    };
  }, []);

  const stopRecording = (cancel: boolean) => {
    cancelledRef.current = cancel;
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    } else {
      cleanupMedia();
      setRecording(false);
      setSeconds(0);
    }
  };

  const startRecording = async () => {
    if (disabled || recording) return;
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      onToast('Perekaman pesan suara tidak didukung di browser ini.', 'error');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = pickSupportedMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      cancelledRef.current = false;
      streamRef.current = stream;
      recorderRef.current = recorder;
      startedAtRef.current = Date.now();
      setSeconds(0);
      setRecording(true);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const durationSec = Math.max(
          1,
          Math.round((Date.now() - startedAtRef.current) / 1000)
        );
        const blob = new Blob(chunksRef.current, { type: finalMime });
        const wasCancelled = cancelledRef.current;
        cleanupMedia();
        setRecording(false);
        setSeconds(0);

        if (wasCancelled || blob.size === 0) return;

        if (blob.size > 1_200_000) {
          onToast('Rekaman suara terlalu besar (maks ~1,2 MB).', 'error');
          return;
        }

        const reader = new FileReader();
        reader.onload = () => {
          const result = typeof reader.result === 'string' ? reader.result : '';
          if (result) {
            onSendVoiceNote(result, durationSec, finalMime);
          } else {
            onToast('Gagal membaca hasil rekaman suara.', 'error');
          }
        };
        reader.onerror = () => {
          onToast('Gagal memproses rekaman suara.', 'error');
        };
        reader.readAsDataURL(blob);
      };

      recorder.start();
      timerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAtRef.current) / 1000);
        setSeconds(elapsed);
        if (elapsed >= MAX_RECORD_SECONDS) {
          stopRecording(false);
        }
      }, 250);
    } catch {
      cleanupMedia();
      setRecording(false);
      setSeconds(0);
      onToast(
        'Izin mikrofon ditolak atau tidak tersedia pada perangkat ini.',
        'error'
      );
    }
  };

  if (recording) {
    return (
      <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-2xl glass-subtle border border-red-500/40 shrink-0 animate-popup-bounce">
        <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
        <span className="text-xs font-bold tabular-nums min-w-[34px]">
          {formatAudioDuration(seconds)}
        </span>
        <button
          type="button"
          onClick={() => stopRecording(true)}
          aria-label="Batalkan rekaman suara"
          title="Batalkan rekaman"
          className="p-1.5 rounded-xl hover:bg-red-500/20 text-slate-700 dark:text-slate-200 transition cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => stopRecording(false)}
          aria-label="Kirim pesan suara"
          title="Selesai & kirim"
          className="px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-red-500 to-rose-600 text-white text-[11px] font-bold flex items-center gap-1 shadow hover:opacity-95 transition cursor-pointer"
        >
          {seconds < 1 ? <Square className="w-3 h-3" /> : <Send className="w-3 h-3" />}
          <span>Kirim</span>
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={startRecording}
      title="Rekam Pesan Suara (maks 60 detik)"
      aria-label="Rekam Pesan Suara"
      className="p-2.5 rounded-2xl glass-subtle hover:scale-105 transition shrink-0 disabled:opacity-50 cursor-pointer"
    >
      <Mic className="w-4 h-4" />
    </button>
  );
};
