import { Archive, CircleX, Headphones, LoaderCircle, Pause, Play, RefreshCw, RotateCcw, RotateCw, ShieldCheck } from 'lucide-react';
import type { KeyboardEvent, ReactNode } from 'react';
import { getApiErrorMessage, getApiErrorStatus } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatAudioTime } from '../../../shared/ui/AudioPlayer/audioTime';
import { PillSelect } from '../../../shared/ui/PillSelect/PillSelect';
import { failedBeforeLink, type Playback } from '../../SupervisorRecordingsPage/model/playback';
import audio from '../../../shared/ui/AudioPlayer/AudioPlayer.module.css';
import styles from '../OperatorCallsPage.module.css';

const SPEEDS = ['0.75', '1', '1.25', '1.5', '2'] as const;
const SKIP_SECONDS = 10;

interface InlinePlayerProps {
  playback: Playback;
  title: string;
  subtitle: string;
  /** «14.04.2027 gacha saqlanadi (90 kun)» — sana qalin. */
  kept: ReactNode;
}

/**
 * Qator ostidagi pleyer (operator-qongiroqlarim; komponentlar-E §22 aynan): sarlavha, tezlik, joy chizig'i, −10 s ·
 * ijro · +10 s, vaqt; pastda «Tinglash audit jurnaliga yoziladi» va saqlash muddati. Probel — pauza, ← / → — 10 s.
 * Holatlar: yuklanmoqda (ijro o'chiq, spinner), ochib bo'lmadi («Qayta urinish»). Havola rad etilsa — server sababi:
 * 403 (boshqa operator yozuvi — qayta urinish foydasiz, tugma yo'q), 404 (yozuv hali tayyor emas).
 */
export function InlinePlayer({ playback, title, subtitle, kept }: InlinePlayerProps) {
  const { t } = useTranslation();
  const { current, duration, ready, playing, loading } = playback;

  if (playback.failed) {
    const status = failedBeforeLink(playback.error) ? getApiErrorStatus(playback.error) : null;
    const reason = status === 403 || status === 404 ? getApiErrorMessage(playback.error) : null;
    return (
      <div className={audio.player} role="group" aria-label={t('oqc.player.label', { title })} data-testid="call-inline-player" data-state="failed">
        <div className={audio.problem} data-tone="danger" role="alert">
          <span className={audio.problemIcon} aria-hidden><CircleX /></span>
          <span className={audio.problemText}>
            {t('audio.failed')}
            {reason ? <span className={styles.failReason} data-testid="call-player-reason">{reason}</span> : null}
          </span>
          {status === 403 ? null : <button type="button" className={audio.retry} onClick={playback.retry}><RefreshCw aria-hidden />{t('audio.retry')}</button>}
        </div>
        {playback.failedAfterLink ? (
          <ul className={audio.notes}>
            <li data-testid="call-audit-note"><ShieldCheck aria-hidden /><span>{t('nrec.p.failedAudited')}</span></li>
          </ul>
        ) : null}
      </div>
    );
  }

  const seek = (seconds: number) => playback.seek(seconds);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const tag = (event.target as HTMLElement).tagName;
    if (tag === 'SELECT') return;
    if (event.key === ' ' && tag !== 'BUTTON') {
      event.preventDefault();
      playback.toggle();
    } else if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && tag !== 'INPUT') {
      event.preventDefault();
      seek(current + (event.key === 'ArrowRight' ? SKIP_SECONDS : -SKIP_SECONDS));
    }
  };
  const percent = duration ? Math.min(100, (current / duration) * 100) : 0;
  const timeText = `${formatAudioTime(current)} / ${formatAudioTime(duration)}`;
  const PlayIcon = loading ? LoaderCircle : playing ? Pause : Play;
  const playLabel = playing ? t('audio.pause') : t('audio.play');

  return (
    <div className={audio.player} role="group" aria-label={t('oqc.player.label', { title })} onKeyDown={onKeyDown} data-testid="call-inline-player" data-state={loading ? 'loading' : ready ? 'ready' : 'idle'}>
      <div className={audio.head}>
        <span className={audio.headIcon} aria-hidden><Headphones /></span>
        <span className={audio.headText}>
          <span className={audio.title}>{title}</span>
          <span className={audio.subtitle}>{subtitle}</span>
        </span>
        <PillSelect className={styles.speed} label={t('audio.speed')} value={playback.speed} onChange={playback.setSpeed} options={SPEEDS.map((value) => ({ value, label: `${value}×` }))} />
      </div>
      <div className={audio.track}>
        <span className={audio.rail} aria-hidden />
        <span className={audio.fill} style={{ width: `${percent}%` }} aria-hidden />
        <span className={audio.thumb} style={{ left: `${percent}%` }} aria-hidden />
        <input
          className={audio.range}
          type="range"
          min={0}
          max={Math.max(1, Math.floor(duration))}
          step={1}
          value={Math.floor(current)}
          disabled={!ready}
          aria-label={t('nrec.p.slider')}
          aria-valuetext={timeText}
          onChange={(event) => seek(Number(event.target.value))}
        />
      </div>
      <div className={audio.controls}>
        <div className={audio.buttons}>
          <button type="button" className={audio.skip} aria-label={t('audio.back')} title={t('audio.back')} disabled={!ready} onClick={() => seek(current - SKIP_SECONDS)}><RotateCcw aria-hidden /></button>
          <button type="button" className={audio.play} aria-label={playLabel} title={`${playLabel} (${t('oqc.player.space')})`} aria-keyshortcuts="Space" disabled={loading} onClick={playback.toggle} data-testid="call-inline-play">
            <PlayIcon className={loading ? audio.spin : undefined} aria-hidden />
          </button>
          <button type="button" className={audio.skip} aria-label={t('audio.forward')} title={t('audio.forward')} disabled={!ready} onClick={() => seek(current + SKIP_SECONDS)}><RotateCw aria-hidden /></button>
        </div>
        <span className={audio.timer} role="timer" aria-label={t('nrec.p.of', { now: formatAudioTime(current), total: formatAudioTime(duration) })}>
          <span className={audio.timerNow}>{formatAudioTime(current)}</span>
          <span className={audio.timerTotal}>/ {formatAudioTime(duration)}</span>
        </span>
      </div>
      {loading ? <span className={audio.status} role="status">{t('audio.loading')}</span> : null}
      <ul className={audio.notes}>
        <li data-testid="call-audit-note"><ShieldCheck aria-hidden /><span>{t('nrec.p.auditOnPlay')}</span></li>
        {kept ? <li data-testid="call-kept-note"><Archive aria-hidden /><span>{kept}</span></li> : null}
      </ul>
    </div>
  );
}
