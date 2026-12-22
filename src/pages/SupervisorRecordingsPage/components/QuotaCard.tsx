import { ChevronLeft, ChevronRight, Info } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { rangeText } from '../../../features/adminMetrics/lib/period';
import { useEvaluationQuotaQuery } from '../../../features/callEvaluation/api/evaluationQueries';
import { currentWeek, quotaState, sortQuotaRows, weekEndOf } from '../../../features/callEvaluation/lib/evaluationRules';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { addDays } from '../../../shared/lib/tashkentTime';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import page from '../SupervisorRecordingsPage.module.css';
import styles from './Evaluation.module.css';

/** Ro'yxat qisqa ko'rinishda — yetmaganlar tepada, qolgani «Hammasi» bilan. */
const SHORT_ROWS = 6;

interface QuotaCardProps {
  now: number;
  /** Tanlangan operator (ro'yxat filtri) — qatori belgilanadi. */
  operatorId: string | null;
  /** Qatorni bosish — shu operator qo'ng'iroqlari (yana bosilsa — filtr olinadi). */
  onOperator: (operatorId: string | null) => void;
  scorecardHref: string;
}

/**
 * «Haftalik kvota» (TEL-12, sahifalar-royxati №129 «kvota»): har operatordan haftasiga kamida 5 ta qo'ng'iroq
 * baholanadi. Hafta — dushanba–yakshanba (Toshkent); kvota yetmagan operatorlar tepada va rangli (TC4).
 */
export function QuotaCard({ now, operatorId, onOperator, scorecardHref }: QuotaCardProps) {
  const { t } = useTranslation();
  const thisWeek = currentWeek(now);
  const [week, setWeek] = useState(thisWeek);
  const [all, setAll] = useState(false);
  const quota = useEvaluationQuotaQuery(week);
  const data = quota.data?.available ? quota.data.data : null;
  const shownWeek = data?.week ?? week;
  const range = rangeText(shownWeek, data?.weekEnd ?? weekEndOf(shownWeek));
  const rows = data ? sortQuotaRows(data.operators, data.target) : [];
  const met = data ? data.operators.filter((row) => row.evaluated >= data.target).length : 0;
  // Qisqa ko'rinishda ham tanlangan operator (ro'yxat filtri) qatori ko'rinadi.
  const visible = all ? rows : rows.filter((row, index) => index < SHORT_ROWS || row.operatorId === operatorId);

  return (
    <section className={page.card} aria-labelledby="eval-quota-title" data-testid="evaluation-quota-card">
      <div className={page.cardHead}>
        <div className={styles.headText}>
          <h2 id="eval-quota-title" className={page.cardTitle}>{t('cev.quota.title')}</h2>
          <p className={styles.summary}>{t('cev.quota.sub', { target: data?.target ?? 5 })}</p>
        </div>
        <Link to={scorecardHref} className={page.headLink}>{t('cev.card.scorecard')}<ChevronRight aria-hidden /></Link>
      </div>
      <div className={styles.weekBar}>
        <button type="button" className={styles.iconButton} aria-label={t('cev.quota.prev')} onClick={() => setWeek(addDays(week, -7))} data-testid="quota-prev">
          <ChevronLeft aria-hidden />
        </button>
        <span className={styles.weekLabel} data-testid="quota-week">{week === thisWeek ? t('cev.quota.thisWeek', { range }) : range}</span>
        <button type="button" className={styles.iconButton} aria-label={t('cev.quota.next')} disabled={week >= thisWeek} onClick={() => setWeek(addDays(week, 7))} data-testid="quota-next">
          <ChevronRight aria-hidden />
        </button>
      </div>
      {quota.data?.available === false ? (
        <p className={page.note} role="status" data-testid="quota-missing"><Info aria-hidden /><span>{t('cev.quota.missing')}</span></p>
      ) : quota.isPending ? (
        <div aria-hidden><span className={page.bone} /><span className={page.bone} style={{ marginTop: 10 }} /><span className={page.bone} style={{ marginTop: 10 }} /></div>
      ) : !data ? (
        <LoadError variant="row" error={quota.error} onRetry={() => void quota.refetch()} title={t('cev.quota.error')} />
      ) : rows.length === 0 ? (
        <p className={page.muted}>{t('cev.quota.empty')}</p>
      ) : (
        <>
          <p className={styles.summary} data-testid="quota-summary">{t('cev.quota.summary', { total: rows.length, met })}</p>
          <ul className={styles.rows} aria-label={t('cev.quota.list')}>
            {visible.map((row) => {
              const state = quotaState(row.evaluated, data.target, data.week, now);
              const active = row.operatorId === operatorId;
              return (
                <li key={row.operatorId}>
                  <button
                    type="button"
                    className={styles.row}
                    data-state={state}
                    aria-pressed={active}
                    title={t('cev.quota.pick', { name: row.operatorName })}
                    onClick={() => onOperator(active ? null : row.operatorId)}
                    data-testid="quota-row"
                    data-operator={row.operatorId}
                  >
                    <span className={styles.rowName}>
                      {row.operatorName}
                      {row.averagePercent !== null ? <small>{t('cev.quota.average', { value: row.averagePercent })}</small> : null}
                    </span>
                    <span className={styles.progress} aria-hidden><span style={{ width: `${Math.min(100, Math.round((row.evaluated / Math.max(1, data.target)) * 100)).toString()}%` }} /></span>
                    <span className={styles.rowCount} data-testid="quota-count">{row.evaluated} / {data.target}</span>
                    <span className={styles.chip} data-state={state}>
                      {state === 'met' ? t('cev.quota.met') : state === 'missed' ? t('cev.quota.missed') : t('cev.quota.behind', { count: data.target - row.evaluated })}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {rows.length > SHORT_ROWS ? (
            <button type="button" className={styles.more} aria-expanded={all} onClick={() => setAll(!all)} data-testid="quota-more">
              {all ? t('cev.quota.less') : t('cev.quota.all', { count: rows.length })}
            </button>
          ) : null}
        </>
      )}
      <Link to={scorecardHref} className={page.footLink}>{t('cev.card.scorecard')}<ChevronRight aria-hidden /></Link>
    </section>
  );
}
