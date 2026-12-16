import { ClockAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { isRedNew, oldestNewLead, waitingMinutes } from '../../../features/supervisor/lib/queueView';
import type { QueueLead } from '../../../features/supervisor/model/supervisorTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMinutes, isLongMinutes } from '../../../shared/lib/duration';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { shortTime } from '../../../shared/lib/dayTime';
import { waitChart } from '../model/queueFormat';
import { LeadLink } from './LeadLink';
import styles from '../SupervisorQueuePage.module.css';

const RED_IDS_SHOWN = 3;

interface OldestLeadProps {
  /** Filtrsiz navbat; yuklanmagan — null. */
  queue: readonly QueueLead[] | null;
  /** Qizil ro'yxatdagi jami lid (vaqti o'tgan qo'ng'iroqlar bilan); kelmagan — null. */
  redTotal: number | null;
  now: number;
  onOpenLead: (id: string) => void;
}

/**
 * «Eng eski yangi lid» kartasi (nazoratchi-navbat): necha daqiqa kutmoqda, navbatdagi o'rni, qizil izoh
 * («3 ta yangi lid 10 daqiqadan oshdi») va yangi lidlar kutish vaqti nuqtali chizig'i.
 */
export function OldestLead({ queue, redTotal, now, onOpenLead }: OldestLeadProps) {
  const { t } = useTranslation();
  const fresh = (queue ?? []).filter((lead) => lead.status === 'NEW');
  const oldest = queue ? oldestNewLead(queue) : null;
  const red = fresh.filter((lead) => isRedNew(lead, now)).sort((a, b) => waitingMinutes(b, now) - waitingMinutes(a, now));
  const ids = red.slice(0, RED_IDS_SHOWN).map((lead) => leadNumber(lead.id)).join(', ');
  const idsText = red.length > RED_IDS_SHOWN ? t('nq.red.more', { ids, count: red.length - RED_IDS_SHOWN }) : ids;
  const position = oldest?.queuePosition ?? null;
  const last = queue && position !== null && position === Math.max(...queue.map((lead) => lead.queuePosition ?? 0));

  return (
    <section className={`${styles.card} ${styles.oldest}`} aria-labelledby="nq-oldest">
      <div className={styles.oldestTop}>
        <div className={styles.oldestLead}>
          <h2 id="nq-oldest" className={styles.cardLabel}>{t('nq.oldest.title')}</h2>
          {oldest ? (
            <>
              <p className={styles.bigNumber}>
                {isLongMinutes(waitingMinutes(oldest, now)) ? formatMinutes(t, waitingMinutes(oldest, now)) : waitingMinutes(oldest, now)}
                <span>&nbsp;{t(isLongMinutes(waitingMinutes(oldest, now)) ? 'nq.oldest.waitingLong' : 'nq.oldest.waiting')}</span>
              </p>
              <p className={styles.oldestWho}>
                <LeadLink id={oldest.id} onOpen={onOpenLead} /> · <strong>{oldest.customerName}</strong>{' '}
                <span className={styles.muted}>{t('nq.oldest.applied', { time: shortTime(oldest.createdAt) })}</span>
              </p>
              {position !== null ? <p className={styles.oldestPosition}>{t(last ? 'nq.oldest.positionLast' : 'nq.oldest.position', { position })}</p> : null}
            </>
          ) : queue ? (
            <>
              <p className={styles.noneTitle}>{t('nq.oldest.none')}</p>
              <p className={styles.cardText}>{t('nq.oldest.noneText')}</p>
            </>
          ) : (
            <p className={styles.bigNumber}>—</p>
          )}
        </div>
        {red.length ? (
          <div className={styles.redNote} role="note">
            <ClockAlert aria-hidden />
            <div>
              <p className={styles.redTitle}>{t('nq.red.title', { count: red.length })}</p>
              <p className={styles.redText}>{t('nq.red.text', { ids: idsText, total: Math.max(redTotal ?? 0, red.length) })}</p>
              <Link to="/supervisor/red-list" className={styles.redLink}>{t('nq.red.open')}</Link>
            </div>
          </div>
        ) : null}
      </div>

      {fresh.length ? <WaitDots leads={fresh} now={now} /> : null}

      <p className={styles.cardFoot}>{t('nq.oldest.note')}</p>
    </section>
  );
}

const DOT_BASE = 22;
const DOT_STEP = 14;

/** Nuqtali chiziq: o'q 0…40 daq (uzoq kutilsa kengayadi), 10 daqiqadan keyingi qism qizil, uzuq chiziq — chegara. */
function WaitDots({ leads, now }: { leads: readonly QueueLead[]; now: number }) {
  const { t } = useTranslation();
  const chart = waitChart(leads.map((lead) => ({ id: leadNumber(lead.id), minutes: waitingMinutes(lead, now) })));
  const percent = (minutes: number) => `${(Math.min(minutes, chart.max) / chart.max) * 100}%`;
  const red = chart.dots.filter((dot) => dot.red);
  const list = red.length ? ` — ${red.map((dot) => formatMinutes(t, dot.minutes)).join(', ')}` : '';
  const height = Math.max(92, DOT_BASE + DOT_STEP * chart.height + 28);
  const wait = (minutes: number) => (minutes ? formatMinutes(t, minutes) : t('nq.justNow'));
  return (
    <div className={styles.chart}>
      <p className={styles.cardLabel}>{t('nq.chart.title')}</p>
      <div className={styles.dots} role="img" aria-label={t('nq.chart.label', { count: leads.length, red: red.length, list })} style={{ height }}>
        <span className={styles.track} aria-hidden />
        <span className={styles.trackRed} aria-hidden style={{ left: percent(10) }} />
        <span className={styles.limit} aria-hidden style={{ left: percent(10), height: height - 22 }} />
        {chart.dots.map((dot) => (
          <span
            key={dot.id}
            className={styles.dot}
            data-red={dot.red || undefined}
            title={`${dot.id} · ${wait(dot.minutes)}`}
            style={{ left: percent(dot.minutes), bottom: DOT_BASE + DOT_STEP * dot.stack }}
          />
        ))}
        {chart.ticks.map((tick, index) => (
          <span
            key={tick}
            className={styles.tick}
            data-edge={index === 0 ? 'start' : index === chart.ticks.length - 1 ? 'end' : undefined}
            data-red={tick === 10 || undefined}
            style={{ left: percent(tick) }}
          >
            {index === chart.ticks.length - 1 ? t('nq.chart.axisEnd', { count: tick }) : tick}
          </span>
        ))}
      </div>
      <ul className={styles.chartLegend}>
        <li><span aria-hidden />{t('nq.chart.under')}</li>
        <li><span aria-hidden data-red />{t('nq.chart.over')}</li>
      </ul>
    </div>
  );
}
