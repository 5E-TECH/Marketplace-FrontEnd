import { ArrowUpRight, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { bookedOperators, isOverdueCallback, isRedLead, isRedNew, operatorCounts, waitingMinutes, type QueueView } from '../../../features/supervisor/lib/queueView';
import type { QueueLead, QueueOperator } from '../../../features/supervisor/model/supervisorTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMinutes } from '../../../shared/lib/duration';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import styles from '../SupervisorQueuePage.module.css';

interface QueueSummaryProps {
  /** Filtrsiz kesimlar; yuklanmagan — null. */
  view: QueueView | null;
  operators: readonly QueueOperator[] | null;
  now: number;
  failed: boolean;
  /** Navbat oshdi (TC1): «+1 · 14:39». */
  delta: { count: number; at: number } | null;
  /** Yangi kelgan lidlar — chiziqda ajralib turadi. */
  isFresh: (id: string) => boolean;
  phone: boolean;
}

/**
 * «Navbatda 14 ta lid» kartasi (nazoratchi-navbat): navbat chizig'i (qayta qo'ng'iroqlar → yangi lidlar, qizil
 * pastki chiziq), ikki ustunli izoh va bronda / rejalashtirilgan / operatorlar / bo'sh operator qatorlari.
 */
export function QueueSummary({ view, operators, now, failed, delta, isFresh, phone }: QueueSummaryProps) {
  const { t } = useTranslation();
  const queue = view?.queue ?? [];
  const callbacks = queue.filter((lead) => lead.status === 'CALLBACK');
  const fresh = queue.filter((lead) => lead.status === 'NEW');
  const overdue = callbacks.filter((lead) => isOverdueCallback(lead, now)).length;
  const redNew = fresh.filter((lead) => isRedNew(lead, now)).length;
  const wait = (lead: QueueLead) => {
    const minutes = waitingMinutes(lead, now);
    return minutes ? formatMinutes(t, minutes) : t('nq.justNow');
  };

  return (
    <section className={`${styles.card} ${styles.summary}`} aria-labelledby="nq-summary">
      <div className={styles.bigRow}>
        <div className={styles.big}>
          <h2 id="nq-summary" className={styles.cardLabel}>{t('nq.summary.title')}</h2>
          <p className={styles.bigNumber} data-testid="queue-total">
            {view ? queue.length : '—'}
            {view ? <span>&nbsp;{t('nq.leadsUnit')}</span> : null}
          </p>
          {failed && !view ? <p className={styles.cardText}>{t('nq.summary.failed')}</p> : null}
          {view && !queue.length ? <p className={styles.cardText}>{t('nq.summary.empty')}</p> : null}
        </div>
        {delta ? <span className={styles.delta} data-testid="queue-delta"><ArrowUpRight aria-hidden />{t('nq.fresh', { count: delta.count, time: tashkentClock(delta.at) })}</span> : null}
      </div>

      {view && queue.length ? (
        <>
          <div className={styles.barBlock}>
            <div
              className={styles.bar}
              role="img"
              aria-label={t('nq.bar.label', { callbacks: callbacks.length, fresh: fresh.length, overdue, red: redNew })}
            >
              {queue.map((lead, index) => {
                const position = lead.queuePosition ?? index + 1;
                const red = isRedLead(lead, now);
                const title = [
                  t('nq.bar.segment', { position, id: leadNumber(lead.id), wait: wait(lead) }),
                  isOverdueCallback(lead, now) ? t('nq.bar.overdue') : null,
                ].filter(Boolean).join(' · ');
                return <span key={lead.id} title={title} data-kind={lead.status === 'CALLBACK' ? 'callback' : 'new'} data-red={red || undefined} data-fresh={isFresh(lead.id) || undefined} />;
              })}
            </div>
            <div className={styles.barCaptions}>
              <span>{t('nq.bar.first')}</span>
              <span>{t('nq.bar.last', { position: queue.length })}</span>
            </div>
          </div>
          <div className={styles.legend}>
            <LegendColumn kind="callback" count={callbacks.length} title={t('nq.legend.callbacks')} text={t('nq.legend.callbacksText')} red={overdue ? t('nq.legend.callbacksRed', { count: overdue }) : null} />
            <LegendColumn kind="new" count={fresh.length} title={t('nq.legend.fresh')} text={t('nq.legend.freshText')} red={redNew ? t('nq.legend.freshRed', { count: redNew }) : null} />
          </div>
        </>
      ) : null}

      <SummaryList view={view} operators={operators} phone={phone} />
      {phone ? (
        <Link to="/supervisor/operators" className={styles.cardLink}>
          {t('nq.m.seeOperators')}
          <ChevronRight aria-hidden />
        </Link>
      ) : null}
    </section>
  );
}

function LegendColumn({ kind, count, title, text, red }: { kind: 'callback' | 'new'; count: number; title: string; text: string; red: string | null }) {
  return (
    <div className={styles.legendColumn}>
      <span className={styles.legendCount}>
        <span className={styles.swatch} data-kind={kind} aria-hidden />
        <span>{count}</span>
      </span>
      <span className={styles.legendTitle}>{title}</span>
      <span className={styles.legendText}>{text}</span>
      {red ? (
        <span className={styles.legendRed}>
          <span aria-hidden />
          {red}
        </span>
      ) : null}
    </div>
  );
}

/** Pastki qatorlar: Bronda, Rejalashtirilgan bugun, Operatorlar, Bo'sh operator (+ «Ko‘rish ›»). */
function SummaryList({ view, operators, phone }: { view: QueueView | null; operators: readonly QueueOperator[] | null; phone: boolean }) {
  const { t } = useTranslation();
  const counts = operators ? operatorCounts(operators) : null;
  const dash = <span className={styles.muted}>—</span>;
  // Desktopda izoh shu qatorda «· 7 operatorda», telefonda — ostida.
  const note = (text: string) => <span className={styles.ddNote}><span className={styles.sep}> · </span>{text}</span>;
  const emptyQueue = Boolean(view && !view.queue.length);
  const see = phone ? null : (
    <Link to="/supervisor/operators" className={styles.seeLink}>
      {t('nq.dl.see')}
      <ChevronRight aria-hidden />
    </Link>
  );
  return (
    <dl className={styles.summaryList}>
      <div>
        <dt>{t('nq.dl.booked')}</dt>
        <dd>
          {view ? (
            <>
              {t('nq.dl.bookedValue', { count: view.booked.length })}
              {view.booked.length ? note(t('nq.dl.bookedOps', { count: bookedOperators(view.booked) })) : null}
            </>
          ) : dash}
        </dd>
      </div>
      <div>
        <dt>{t('nq.dl.scheduled')}</dt>
        <dd>
          {view ? (
            <>
              {t('nq.dl.scheduledValue', { count: view.scheduled.length })}
              {note(t('nq.dl.scheduledNote'))}
            </>
          ) : dash}
        </dd>
      </div>
      <div>
        <dt>{t('nq.dl.operators')}</dt>
        <dd>
          {counts ? (
            <>
              {t('nq.dl.online', { count: counts.online })}
              {/* Navbat bo'sh: nechta operator lid kutmoqda (nazoratchi-navbat «Bo‘sh navbat»). */}
              {emptyQueue && counts.free ? note(t('nq.dl.waitingForLead', { count: counts.free })) : counts.onBreak ? note(t('nq.dl.onBreak', { count: counts.onBreak })) : null}
            </>
          ) : dash}
          {emptyQueue ? see : null}
        </dd>
      </div>
      {emptyQueue ? null : (
        <div>
          <dt>{t('nq.dl.free')}</dt>
          <dd>
            {counts ? (
              counts.free ? (
                <>
                  {t('nq.dl.freeCount', { count: counts.free })}
                  {note(t('nq.dl.freeNote'))}
                </>
              ) : (
                <>
                  <span className={styles.warningText}>{t('nq.dl.freeNone')}</span>
                  {note(t(counts.online ? 'nq.dl.allBusy' : 'nq.dl.noneOnline'))}
                </>
              )
            ) : dash}
            {see}
          </dd>
        </div>
      )}
    </dl>
  );
}
