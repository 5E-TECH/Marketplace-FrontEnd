import { CircleCheck, CircleMinus, CircleX, Clock } from 'lucide-react';
import type { MeasureView } from '../../../features/sellerQuality/lib/sellerQualityLogic';
import type { SellerMeasure } from '../../../features/sellerQuality/model/sellerQualityTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { actionBadge, actionLabel, measureTarget, reasonText, statusBadge, termText } from '../model/qualityText';
import styles from '../AffiliateQualityPage.module.css';
import { CardError, CardMissing, CardSkeleton } from './CardStates';

const STATUS_ICON = { clock: Clock, x: CircleX, minus: CircleMinus, check: CircleCheck } as const;

export function MeasureBadge({ measure }: { measure: SellerMeasure }) {
  const { t } = useTranslation();
  const { tone, icon } = actionBadge(measure.action);
  return <Badge tone={tone} icon={icon}>{actionLabel(t, measure.action)}</Badge>;
}

function StatusBadge({ measure }: { measure: MeasureView }) {
  const { t } = useTranslation();
  const { tone, icon } = statusBadge(measure.status, measure.action);
  return <Badge tone={tone} icon={STATUS_ICON[icon]} testId="sq-measure-status">{t(`sq.status.${measure.status}`)}</Badge>;
}

interface MeasuresCardProps {
  phone: boolean;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  /** Server ro'yxatni bermaydi (404). */
  missing: boolean;
  items: readonly MeasureView[];
  /** Server `total` — hamma choralar soni (ro'yxatda eng ko'pi 100 tasi). */
  total: number;
  holdDays: number;
  onOpen: (measure: MeasureView) => void;
}

/**
 * «Choralar — N ta» (sotuvchi-sifat-choralar): sana, chora, sahifa yoki lid, sabab (admin qarori matni o'zgarishsiz),
 * muddat, holat va «Tafsilot». Planshetda — Sana (kod bilan), Chora, Sabab; telefonda — kartalar.
 * Chora yo'q bo'lsa karta ko'rsatilmaydi («Choralar yo‘q» holati).
 */
export function MeasuresCard({ phone, loading, error, onRetry, missing, items, total, holdDays, onOpen }: MeasuresCardProps) {
  const { t } = useTranslation();
  if (!loading && !error && !missing && items.length === 0) return null;
  const title = missing || loading || error ? t('sq.measures.titlePlain') : t('sq.measures.title', { count: Math.max(total, items.length) });
  // Ro'yxat bitta sahifa (100 ta) — undan ko'p bo'lsa, nechtasi ko'rsatilgani yoziladi.
  const more = !(loading || error || missing) && total > items.length ? <p className={styles.muted} data-testid="sq-measures-shown">{t('sq.measures.shown', { shown: items.length })}</p> : null;
  let body = null;
  if (error) body = <CardError onRetry={onRetry} testId="sq-measures-error" />;
  else if (loading) body = <CardSkeleton widths={[88, 64, 76]} />;
  else if (missing) body = <CardMissing text={t('sq.measures.missing')} testId="sq-measures-missing" />;

  if (phone) {
    return (
      <section aria-labelledby="sq-measures" data-testid="sq-measures" className={styles.main}>
        <div className={styles.phoneHead}>
          <h2 id="sq-measures">{title}</h2>
          <span>{t('sq.measures.subPhone')}</span>
        </div>
        {body ? <div className={styles.card}>{body}</div> : (
          <div className={styles.phoneList}>
            <ul aria-label={t('sq.measures.titlePlain')}>
              {items.map((measure) => {
                const date = tashkentDateTime(measure.createdAt);
                const label = actionLabel(t, measure.action);
                return (
                  <li key={measure.id} data-testid={`sq-measure-${measure.id}`}>
                    <button type="button" className={styles.phoneItem} aria-label={t('sq.measures.open', { action: label, date })} onClick={() => onOpen(measure)}>
                      <span className={styles.itemHead}>
                        <span className={styles.itemTitle}>{label}</span>
                        <StatusBadge measure={measure} />
                      </span>
                      <span className={styles.phoneItemLine}>{measureTarget(t, measure)} · {date}</span>
                      <span className={styles.sub} data-testid="sq-measure-reason">{reasonText(measure)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {more}
          </div>
        )}
      </section>
    );
  }

  return (
    <section className={styles.card} aria-labelledby="sq-measures" data-testid="sq-measures">
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}>
          <h2 id="sq-measures">{title}</h2>
          <span><span className={styles.long}>{t('sq.measures.sub')}</span><span className={styles.short}>{t('sq.measures.subShort')}</span></span>
        </div>
      </div>
      {body ?? (
        <div className={styles.tableWrap}>
          <table className={styles.table} data-testid="sq-measures-table">
            <caption>{t('sq.measures.caption')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('sq.col.date')}</th>
                <th scope="col">{t('sq.col.measure')}</th>
                <th scope="col" className={styles.colTarget}>{t('sq.col.target')}</th>
                <th scope="col"><span className={styles.long}>{t('sq.col.reason')}</span><span className={styles.short}>{t('sq.col.reasonShort')}</span></th>
                <th scope="col" className={styles.colState}>{t('sq.col.state')}</th>
                <th scope="col"><span className={styles.hidden}>{t('sq.col.actions')}</span></th>
              </tr>
            </thead>
            <tbody>
              {items.map((measure) => (
                <tr key={measure.id} data-testid={`sq-measure-${measure.id}`}>
                  <td className={styles.dateCell}>
                    {tashkentDateTime(measure.createdAt)}
                    <span className={styles.dateCode}>{measureTarget(t, measure)}</span>
                  </td>
                  <td><MeasureBadge measure={measure} /></td>
                  <td className={styles.colTarget}>{measureTarget(t, measure)}</td>
                  <td>
                    <span className={styles.reason} data-testid="sq-measure-reason">{reasonText(measure)}</span>
                    <span className={styles.term}>{t('sq.term', { value: termText(t, measure, holdDays) })}</span>
                  </td>
                  <td className={styles.colState}><StatusBadge measure={measure} /></td>
                  <td data-num>
                    <button type="button" className={styles.linkButton} onClick={() => onOpen(measure)} aria-label={t('sq.measures.open', { action: actionLabel(t, measure.action), date: tashkentDateTime(measure.createdAt) })}>
                      {t('sq.details')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {more}
    </section>
  );
}
