import { Maximize, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { useTranslation } from '../../i18n/useTranslation';
import styles from './VideoPlayer.module.css';

const clock = (seconds: number) =>
  Number.isFinite(seconds) ? `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}` : '--:--';

interface VideoPlayerProps {
  src: string;
  /** Video nomi (ekran o'quvchi uchun). */
  label: string;
  /** Video ochilmasa ekranda chiqadigan matn. */
  failedText: string;
  /** Oxirigacha ko'rildi (akademiya: «dars ko'rildi»). */
  onEnded?: () => void;
  /** Video yuklanmadi yoki ijro etilmadi. */
  onFailed?: () => void;
  testId?: string;
}

/**
 * Video pleyer (sotuvchi-offer «Video · asosiy», FE-03; akademiya darsi — FE-60): ijro, vaqt, surish, ovoz, to'liq
 * ekran. Boshqaruv yozuvlari — `offer.*` kalitlari (FE-03 dan). Yangi video uchun ota komponent `key` beradi.
 */
export function VideoPlayer({ src, label, failedText, onEnded, onFailed, testId }: VideoPlayerProps) {
  const { t } = useTranslation();
  const video = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(Number.NaN);
  const [failed, setFailed] = useState(false);
  const fail = () => {
    setFailed(true);
    onFailed?.();
  };
  const attach = useCallback((node: HTMLVideoElement | null) => {
    video.current = node;
    if (node && node.readyState >= HTMLMediaElement.HAVE_METADATA) setDuration(node.duration);
  }, []);
  const toggle = () => {
    const node = video.current;
    if (!node) return;
    if (node.paused) void node.play().catch(fail);
    else node.pause();
  };

  return (
    <div className={styles.player} data-testid={testId} data-state={failed ? 'failed' : playing ? 'playing' : 'paused'}>
      <div className={styles.screen}>
        <video
          ref={attach}
          src={src}
          preload="metadata"
          playsInline
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            onEnded?.();
          }}
          onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
          onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
          onError={fail}
          aria-label={label}
        />
        {!playing ? (
          <button type="button" className={styles.bigPlay} onClick={toggle} aria-label={t('offer.play')}>
            <Play aria-hidden />
          </button>
        ) : null}
        {failed ? <span className={styles.screenNote}>{failedText}</span> : null}
      </div>
      <div className={styles.controls}>
        <button type="button" className={styles.controlButton} onClick={toggle} aria-label={playing ? t('offer.pause') : t('offer.play')}>
          {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
        </button>
        <span className={styles.time}>{clock(time)} / {clock(duration)}</span>
        <input
          type="range"
          className={styles.seek}
          min={0}
          max={Number.isFinite(duration) ? duration : 0}
          step={0.1}
          value={time}
          aria-label={t('offer.seek')}
          onChange={(event) => {
            if (video.current) video.current.currentTime = Number(event.target.value);
          }}
        />
        <button
          type="button"
          className={styles.controlButton}
          aria-label={muted ? t('offer.unmute') : t('offer.mute')}
          onClick={() => {
            if (!video.current) return;
            video.current.muted = !muted;
            setMuted(!muted);
          }}
        >
          {muted ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
        </button>
        <button type="button" className={styles.controlButton} aria-label={t('offer.fullscreen')} onClick={() => void video.current?.requestFullscreen?.()}>
          <Maximize aria-hidden />
        </button>
      </div>
    </div>
  );
}
