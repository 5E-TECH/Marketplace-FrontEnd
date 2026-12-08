import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatAudioTime } from '../../../shared/ui/AudioPlayer/audioTime';
import { WAVE_BARS } from '../model/waveform';
import styles from './CallPlayer.module.css';

const VIEW_WIDTH = WAVE_BARS * 5;
const VIEW_HEIGHT = 40;
const STEP_SECONDS = 5;

interface StereoWaveProps {
  operator: readonly number[] | null;
  customer: readonly number[] | null;
  current: number;
  duration: number;
  /** «Ogohlantirish bor · 00:00–00:03» oralig'i (yashil fon). */
  notice: { from: number; to: number } | null;
  onSeek: ((seconds: number) => void) | null;
}

/** Shkala: 00:00, har daqiqa va oxiri; oxiriga juda yaqin daqiqa yozilmaydi. */
function ticks(duration: number): Array<{ at: number; label: string }> {
  if (!duration) return [];
  const items = [{ at: 0, label: formatAudioTime(0) }];
  for (let minute = 60; minute < duration; minute += 60) {
    if ((duration - minute) / duration > 0.15) items.push({ at: minute / duration, label: formatAudioTime(minute) });
  }
  items.push({ at: 1, label: formatAudioTime(duration) });
  return items;
}

function Bars({ peaks, progress }: { peaks: readonly number[]; progress: number }) {
  return (
    <svg className={styles.wave} viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`} preserveAspectRatio="none" aria-hidden focusable="false">
      {peaks.map((peak, index) => {
        const height = Math.max(2, Math.round(peak * 34));
        return (
          <rect
            key={index}
            x={index * 5}
            y={(VIEW_HEIGHT - height) / 2}
            width={3}
            height={height}
            rx={1.5}
            data-played={(index + 0.5) / peaks.length <= progress || undefined}
          />
        );
      })}
    </svg>
  );
}

/**
 * Stereo to'lqin (nazoratchi-yozuvlar pleyeri): «Operator» va «Mijoz» qatorlari, ijro chizig'i va tugmasi, ogohlantirish
 * oralig'i, pastda vaqt shkalasi. Joy — `role="slider"`: bosib yoki sudrab, ← / → (5 s), Home / End.
 * To'lqin hali yo'q (yuklanmoqda yoki tinglash boshlanmagan) — qatorlar o'rnida kulrang yo'lak.
 */
export function StereoWave({ operator, customer, current, duration, notice, onSeek }: StereoWaveProps) {
  const { t } = useTranslation();
  const area = useRef<HTMLDivElement>(null);
  const progress = duration ? Math.min(1, Math.max(0, current / duration)) : 0;
  const ready = Boolean(operator && customer && onSeek);
  const seekTo = (clientX: number) => {
    const box = area.current?.getBoundingClientRect();
    if (!box || !box.width || !onSeek) return;
    onSeek(Math.min(1, Math.max(0, (clientX - box.left) / box.width)) * duration);
  };
  const onPointer = (event: PointerEvent<HTMLDivElement>) => {
    if (!ready || (event.type === 'pointermove' && !event.currentTarget.hasPointerCapture(event.pointerId))) return;
    if (event.type === 'pointerdown') event.currentTarget.setPointerCapture?.(event.pointerId);
    seekTo(event.clientX);
  };
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!onSeek) return;
    const next = { ArrowLeft: current - STEP_SECONDS, ArrowRight: current + STEP_SECONDS, Home: 0, End: duration }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    onSeek(Math.min(duration, Math.max(0, next)));
  };
  const row = (label: string, peaks: readonly number[] | null) => (
    <div className={styles.waveRow}>
      <span className={styles.waveLabel}>{label}</span>
      {peaks && ready ? <Bars peaks={peaks} progress={progress} /> : <span className={styles.rail} aria-hidden />}
    </div>
  );
  const valueText = t('nrec.p.of', { now: formatAudioTime(current), total: formatAudioTime(duration) });

  return (
    <div className={styles.waveBlock}>
      {notice && ready ? (
        <p className={styles.notice}>
          <svg viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="12" r="10" /><path d="m9 12 2 2 4-4" /></svg>
          <span>{t('nrec.p.notice', { from: formatAudioTime(notice.from), to: formatAudioTime(notice.to) })}</span>
        </p>
      ) : null}
      <div
        className={styles.slider}
        role="slider"
        tabIndex={ready ? 0 : -1}
        aria-label={t('nrec.p.slider')}
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(current)}
        aria-valuetext={valueText}
        aria-disabled={!ready || undefined}
        data-ready={ready || undefined}
        onPointerDown={onPointer}
        onPointerMove={onPointer}
        onKeyDown={onKey}
      >
        {row(t('nrec.p.operator'), operator)}
        {row(t('nrec.p.customer'), customer)}
        <div ref={area} className={styles.overlay} aria-hidden>
          {ready && notice && duration ? (
            <span className={styles.noticeZone} style={{ left: `${(notice.from / duration) * 100}%`, width: `${((notice.to - notice.from) / duration) * 100}%` }} />
          ) : null}
          {ready ? (
            <>
              <span className={styles.playhead} style={{ left: `${progress * 100}%` }} />
              <span className={styles.knob} style={{ left: `${progress * 100}%` }} />
            </>
          ) : null}
        </div>
      </div>
      <div className={styles.ticks} aria-hidden>
        {ticks(duration).map((tick) => (
          <span key={tick.at} style={{ left: `${tick.at * 100}%` }} data-edge={tick.at === 0 ? 'start' : tick.at === 1 ? 'end' : undefined}>{tick.label}</span>
        ))}
      </div>
    </div>
  );
}
