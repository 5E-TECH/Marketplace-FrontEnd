import { Archive, CircleX, Pause, Play } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { callAnswerOf, resultDetailOf, systemDetected, type ResultDetail } from '../../../features/operator/lib/operatorCallRows';
import { outcomeLabel, rejectLabel } from '../../../features/operator/lib/leadFormat';
import type { OperatorCallRow } from '../../../features/operator/model/operatorCallsTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDate, tashkentDay } from '../../../shared/lib/tashkentTime';
import { formatAudioTime } from '../../../shared/ui/AudioPlayer/audioTime';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import { callViewOf, type CallView } from '../../SupervisorRecordingsPage/model/callView';
import { usePlayback } from '../../SupervisorRecordingsPage/model/playback';
import styles from '../OperatorCallsPage.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];

interface CallsTableProps {
  rows: readonly OperatorCallRow[];
  now: number;
  /** Ochiq yozuv (URL dagi `call`). */
  selectedId: string | null;
  /** Davr bir necha kunlik — vaqt ostida sana. */
  showDate: boolean;
  /** Bo'sh, yuklanish yoki xato — `tbody` o'rniga. */
  body: ReactNode;
  loading: boolean;
  onPlay: (view: CallView) => void;
  /** Tanlangan qator ostidagi pleyer. */
  player: (view: CallView) => ReactNode;
}

/** «Mening qo‘ng‘iroqlarim» jadvali: Vaqt, Mijoz, Mahsulot, Javob, Davomiylik, Natija, Yozuv; tanlangan qator ostida pleyer. */
export function CallsTable({ rows, now, selectedId, showDate, body, loading, onPlay, player }: CallsTableProps) {
  const { t } = useTranslation();
  const items = rows.map((row) => ({ row, view: callViewOf(row, now) }));
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table} aria-busy={loading || undefined}>
        <caption className={styles.visuallyHidden}>{t('nav.myCalls')}</caption>
        <thead>
          <tr>
            <th scope="col" className={styles.colTime}>{t('oqc.col.time')}</th>
            <th scope="col" className={styles.colCustomer}>{t('oqc.col.customer')}</th>
            <th scope="col" className={styles.colProduct}>{t('oqc.col.product')}</th>
            <th scope="col" className={styles.colAnswer}>{t('oqc.col.answer')}</th>
            <th scope="col" className={styles.colDuration}>{t('oqc.col.duration')}</th>
            <th scope="col">{t('oqc.col.result')}</th>
            <th scope="col" className={styles.colRecording}>{t('oqc.col.recording')}</th>
          </tr>
        </thead>
        {body ?? (
          <tbody data-testid="operator-calls-rows">
            {items.map(({ row, view }) => {
              const selected = view.id === selectedId;
              return (
                <Fragment key={view.id}>
                  <CallRow view={view} row={row} selected={selected} showDate={showDate} now={now} onPlay={onPlay} />
                  {selected && view.state === 'READY' ? (
                    <tr className={styles.playerRow} data-selected>
                      <td colSpan={7}>{player(view)}</td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        )}
      </table>
    </div>
  );
}

function CallRow({ view, row, selected, showDate, now, onPlay }: { view: CallView; row: OperatorCallRow; selected: boolean; showDate: boolean; now: number; onPlay: (view: CallView) => void }) {
  const { t } = useTranslation();
  const answer = callAnswerOf(row);
  const system = systemDetected(row);
  const detail = resultDetailOf(row, view.keptUntil);
  const detailText = detail ? resultDetailText(t, detail, now) : null;
  const duration = view.seconds === null ? '—' : formatAudioTime(view.seconds);
  const sub = [view.lead, row.attemptNumber ? t('nrec.p.attempt', { number: row.attemptNumber }) : null].filter(Boolean).join(' · ');
  const answerText = t(`oqc.answer.${answer}` as TranslationKey);
  return (
    <tr className={styles.row} data-selected={selected || undefined} data-testid="operator-call-row" data-call={row.id} data-state={view.state}>
      <td>
        <span className={styles.stack}>
          <span className={styles.time}>{tashkentClock(view.at)}</span>
          {showDate ? <span className={styles.sub}>{tashkentDay(view.at).slice(0, 5)}</span> : null}
          {/* Planshet: «Davomiylik» ustuni yashirin — vaqt ostida. */}
          <span className={styles.tabletOnly} title={t('oqc.col.duration')}><span className={styles.visuallyHidden}>{t('oqc.durationSr')} </span>{duration}</span>
        </span>
      </td>
      <td>
        <span className={styles.stack}>
          <span className={styles.name}>{row.customerName || '—'}</span>
          <span className={styles.sub}>{sub}</span>
        </span>
      </td>
      <td>{row.productName || '—'}</td>
      <td className={styles.colAnswer}>
        {answer === 'ANSWERED' ? answerText : (
          <span className={styles.stack}>
            <span className={styles.answerMissed}>{answerText}</span>
            {system ? <span className={styles.sub}>{t('oqc.answer.system')}</span> : null}
          </span>
        )}
      </td>
      <td className={styles.colDuration}><span className={styles.tabular}>{duration}</span></td>
      <td>
        <span className={styles.result}>
          {view.result ? <StatusBadge family="lead" code={view.result} titlePrefix={t('opw.statusTitle')} /> : <span className={styles.sub}>{t('oqc.result.none')}</span>}
          {/* Planshet: «Javob» ustuni yashirin — «Javob bermadi — tizim aniqladi» natija ostida (TEL-4). */}
          {answer !== 'ANSWERED' ? <span className={`${styles.sub} ${styles.tabletOnly}`}>{system ? t('oqc.answer.systemLine', { answer: answerText }) : answerText}</span> : null}
          {detailText ? <span className={styles.sub}>{detailText}</span> : null}
        </span>
      </td>
      <td className={styles.colRecording}><RecordingCell view={view} selected={selected} onPlay={onPlay} /></td>
    </tr>
  );
}

/** Yozuv ustuni: ▶ / ⏸ (tanlangan yozuv ijrosi), tayyorlanmoqda, topilmadi, o'chirilgan; suhbat bo'lmagan — «—». */
function RecordingCell({ view, selected, onPlay }: { view: CallView; selected: boolean; onPlay: (view: CallView) => void }) {
  const { t } = useTranslation();
  const playback = usePlayback();
  if (view.state === 'PENDING') {
    return <span className={styles.recState} role="status" title={t('oqc.rec.pendingTitle')}><span className={styles.ring} aria-hidden />{t('oqc.rec.pending')}</span>;
  }
  if (view.state === 'MISSING') return <span className={styles.recState} data-tone="danger" role="alert" title={t('oqc.rec.missingTitle')}><CircleX aria-hidden />{t('oqc.rec.missing')}</span>;
  if (view.state === 'EXPIRED') return <span className={styles.recState} title={t('oqc.rec.expiredTitle')}><Archive aria-hidden />{t('oqc.rec.expired')}</span>;
  if (view.state !== 'READY') return <span className={styles.recNone} title={t('oqc.rec.noneTitle')}>—</span>;
  const active = selected && playback?.view.id === view.id;
  const playing = Boolean(active && playback?.playing);
  const label = `${playing ? t('audio.pause') : t('oqc.rec.listen')}: ${view.title}, ${tashkentClock(view.at)}`;
  const Icon = playing ? Pause : Play;
  return (
    <button
      type="button"
      className={styles.playButton}
      aria-pressed={playing}
      aria-label={label}
      title={label}
      onClick={() => (active && playback ? playback.toggle() : onPlay(view))}
      data-testid="operator-call-play"
    >
      <Icon aria-hidden />
    </button>
  );
}

/** «Natija» ostidagi izoh matni. */
function resultDetailText(t: Translate, detail: ResultDetail, now: number): string {
  switch (detail.kind) {
    case 'ORDER': return t('oqc.result.order');
    case 'DISPUTED': return t('oqc.result.disputed', { date: tashkentDay(detail.until) });
    case 'REJECTED': return detail.reason ? `${outcomeLabel('REJECTED', t)} · «${rejectLabel(detail.reason, t)}»` : outcomeLabel('REJECTED', t);
    // «O‘ylab ko‘radi» vaqtsiz — tizim ertasi kunga qo'yadi (BE-13): faqat kun.
    case 'LATER': return detail.at === null ? outcomeLabel(detail.outcome, t) : `${outcomeLabel(detail.outcome, t)} · ${whenText(t, detail.at, now, detail.outcome === 'THINKING')}`;
    case 'NEXT': return t('oqc.result.next', { time: whenText(t, detail.at, now) });
    case 'OUTCOME': return outcomeLabel(detail.outcome, t);
    default: return '';
  }
}

/** «14:31», «ertaga 14:00», «16.01, 10:00»; `dayOnly` — «ertaga», «16.01». */
function whenText(t: Translate, at: number, now: number, dayOnly = false): string {
  const day = tashkentDate(at);
  const today = tashkentDate(now);
  if (day === today) return tashkentClock(at);
  const tomorrow = tashkentDate(now + 86_400_000);
  if (day === tomorrow) return dayOnly ? t('opw.tomorrowLower') : `${t('opw.tomorrowLower')} ${tashkentClock(at)}`;
  return dayOnly ? tashkentDay(at).slice(0, 5) : `${tashkentDay(at).slice(0, 5)}, ${tashkentClock(at)}`;
}
