import { shortDay } from '../../../features/adminFraud/lib/fraudTime';
import type { FeeHoldCounts } from '../../../features/adminFraud/model/fraudTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { userCode } from '../../AdminFraudPage/model/incidentText';
import styles from '../AdminFeeHoldsPage.module.css';

/** 3 KPI: «Ushlab turilgan N lid», «Qo‘yib yuborilgan N · 7 kunda», «Bekor qilingan summa · kim, qachon». */
export function FeeKpis({ counts, phone }: { counts: FeeHoldCounts | null; phone: boolean }) {
  const { t } = useTranslation();
  const value = (number: number | null | undefined) => (counts && number !== null && number !== undefined ? number : '—');
  const last = counts?.lastCancelled;
  const cancelledSub = last
    ? t('fh.kpi.lastCancelled', { name: last.affiliateName ?? userCode(last.affiliateId), via: last.decidedVia ? t(`fh.via.${last.decidedVia}`) : '—', day: last.decidedAt ? shortDay(last.decidedAt) : '—' })
    : t('fh.kpi.none');
  const heldSub = !counts || counts.heldAmount === null
    ? (phone ? t('fh.kpi.heldNoSumShort') : t('fh.kpi.heldNoSum'))
    : t('fh.kpi.heldSum', { amount: formatMoney(counts.heldAmount) });
  return (
    <div className={styles.kpis} data-testid="fee-kpis">
      <section className={styles.kpi} aria-label={t('fh.kpi.held')}>
        <h2>{t('fh.kpi.held')}</h2>
        <p className={styles.kpiValue}><strong data-testid="fee-kpi-held">{value(counts?.held)}</strong><span>{t('fh.kpi.heldUnit')}</span></p>
        <p className={styles.kpiSub}>{counts && counts.held === 0 ? t('fh.kpi.none') : heldSub}</p>
      </section>
      <section className={styles.kpi} aria-label={t('fh.kpi.released')}>
        <h2>{t('fh.kpi.released')}</h2>
        <p className={styles.kpiValue}><strong data-testid="fee-kpi-released">{value(counts?.releasedWeek)}</strong></p>
        <p className={styles.kpiSub}>{t('fh.kpi.week')}</p>
      </section>
      <section className={styles.kpi} aria-label={t('fh.kpi.cancelled')}>
        <h2>{t('fh.kpi.cancelled')}</h2>
        {counts && counts.cancelled > 0 && counts.cancelledAmount !== null ? (
          <p className={styles.kpiValue}><strong data-testid="fee-kpi-cancelled">{formatMoney(counts.cancelledAmount)}</strong><span>{t('fh.kpi.sumUnit')}</span></p>
        ) : counts && counts.cancelled > 0 ? (
          <p className={styles.kpiValue} data-muted><strong data-testid="fee-kpi-cancelled">{t('fh.amount.none')}</strong></p>
        ) : (
          <p className={styles.kpiValue}><strong data-testid="fee-kpi-cancelled">{value(counts?.cancelled)}</strong></p>
        )}
        <p className={styles.kpiSub}>{cancelledSub}</p>
      </section>
    </div>
  );
}
