import React, { useEffect, useRef, useState } from 'react';
import { Download, Pause, Play } from 'lucide-react';
import { formatAudioDuration } from '../utils/shiftReminders';

interface AudioMessagePlayerProps {
  src: string;
  fileName?: string;
  durationSec?: number;
  isMe?: boolean;
}

export const AudioMessagePlayer: React.FC<AudioMessagePlayerProps> = ({
  src,
  fileName,
  durationSec,
  isMe,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalTime, setTotalTime] = useState(durationSec || 0);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onEnded = () => {
      setPlaying(false);
      setCurrentTime(0);
    };
    const onTimeUpdate = () => setCurrentTime(audio.currentTime || 0);
    const onLoaded = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setTotalTime(audio.duration);
      }
    };

    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoaded);

    return () => {
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoaded);
    };
  }, [src]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
    } else {
      try {
        await audio.play();
      } catch {
        setPlaying(false);
      }
    }
  };

  const progress =
    totalTime > 0 ? Math.min(100, Math.max(0, (currentTime / totalTime) * 100)) : 0;

  return (
    <div className="flex items-center gap-2.5 min-w-[200px] max-w-[280px] py-0.5">
      <audio ref={audioRef} src={src} preload="metadata" className="hidden" />
      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'Jeda pesan suara' : 'Putar pesan suara'}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition cursor-pointer ${
          isMe
            ? 'bg-white/25 hover:bg-white/35 text-white'
            : 'bg-red-500/20 hover:bg-red-500/30 text-red-600 dark:text-red-300'
        }`}
      >
        {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
      </button>
      <div className="flex-1 min-w-0 space-y-1">
        <div
          className={`h-1.5 rounded-full overflow-hidden ${
            isMe ? 'bg-white/25' : 'bg-slate-400/30 dark:bg-white/15'
          }`}
        >
          <div
            className={`h-full rounded-full transition-[width] duration-150 ${
              isMe ? 'bg-white' : 'bg-red-500 dark:bg-red-400'
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[10px] font-semibold opacity-90 tabular-nums">
          <span>
            🎤 {formatAudioDuration(playing ? currentTime : totalTime || durationSec || 0)}
          </span>
          <a
            href={src}
            download={fileName || 'pesan-suara.webm'}
            aria-label="Unduh pesan suara"
            className="hover:underline inline-flex items-center gap-0.5"
          >
            <Download className="w-3 h-3" />
          </a>
        </div>
      </div>
    </div>
  );
};
