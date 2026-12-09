import { AudioLines, ChevronUp, Pause, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatAudioTime } from '../../../shared/ui/AudioPlayer/audioTime';
import { usePlayback } from '../model/playback';
import styles from './MiniPlayer.module.css';

/**
 * Telefondagi pastki mini-pleyer (nazoratchi-yozuvlar.mobil): ro'yxatga qaytganda ochilgan yozuv ijrosi davom etadi —
 * progress, lid · mijoz, operator va vaqt; bosilsa pleyer sahifasi ochiladi, o'ngda ijro / pauza.
 */
export function MiniPlayer({ href }: { href: string }) {
  const { t } = useTranslation();
  const playback = usePlayback();
  if (!playback?.requested) return null;
  const { view, current, duration, playing } = playback;
  const progress = duration > 0 ? Math.min(100, (current / duration) * 100) : 0;
  const PlayIcon = playing ? Pause : Play;
  const playLabel = `${playing ? t('audio.pause') : t('audio.play')}: ${view.lead}`;
  return (
    <div className={styles.mini} role="region" aria-label={t('nrec.m.playing')} data-testid="mini-player">
      <div className={styles.progress} aria-hidden><span style={{ width: `${progress}%` }} /></div>
      <div className={styles.body}>
        <Link to={href} className={styles.open} aria-label={`${view.title} — ${t('nrec.m.open')}`}>
          <span className={styles.icon} aria-hidden><AudioLines /></span>
          <span className={styles.text}>
            <span className={styles.title}>{view.title}</span>
            <span className={styles.sub}>{`${view.call.operatorName} · ${formatAudioTime(current)} / ${formatAudioTime(duration)}`}</span>
          </span>
          <ChevronUp className={styles.chevron} aria-hidden />
        </Link>
        <button type="button" className={styles.play} aria-label={playLabel} title={playLabel} onClick={playback.toggle} disabled={playback.loading}>
          <PlayIcon aria-hidden />
        </button>
      </div>
    </div>
  );
}
