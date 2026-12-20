import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { formulaOf } from '../model/orderText';
import type { SalesState } from '../model/sales';
import styles from '../WholesalerOrdersPage.module.css';

interface Props {
  sales: SalesState;
  /** Viloyat filtri — server sotuvni viloyat kesimida bermaydi: sonlar «—». */
  regionActive: boolean;
}

/**
 * Uch KPI (optovik-buyurtmalar): «Sizga yozildi» (davrda yetkazilgan × bazaviy narx, keyin qaytarilganlarsiz),
 * «Yetkazilgan» (sotilish foizi bilan), «Mijoz olmadi». Manba — BE-25 `/sales` (mahsulot va davr bo'yicha).
 */
export function OrderKpis({ sales, regionActive }: Props) {
  const { t } = useTranslation();
  const summary = regionActive ? null : sales.total;
  const failed = !summary && !regionActive && Boolean(sales.error);
  const value = (count: number | undefined, unit: string) => (
    <span className={styles.kpiValue}>
      {count === undefined ? (sales.pending && !regionActive ? '…' : t('wo.dash')) : formatMoney(count)}
      <span>&nbsp;{unit}</span>
    </span>
  );
  const fallback = regionActive ? t('wo.kpi.region') : failed ? t('wo.kpi.error') : '';
  const creditedSub = summary
    ? summary.credited.units
      ? [formulaOf(summary), summary.credited.reversedOrders.length ? t('wo.kpi.reversed', { count: summary.credited.reversedOrders.length }) : ''].filter(Boolean).join(' · ')
      : t('wo.kpi.creditedNone')
    : fallback;

  return (
    <section className={styles.kpis} aria-label={t('wo.kpi.label')} data-testid="orders-kpis">
      <div className={styles.kpi} data-testid="kpi-credited">
        <span className={styles.kpiLabel}>{t('wo.kpi.credited')}</span>
        {value(summary?.credited.amount, t('wo.currency'))}
        <span className={styles.kpiSub}>{creditedSub}</span>
        {failed ? <button type="button" className={styles.kpiRetry} onClick={sales.refetch}>{t('wo.kpi.retry')}</button> : null}
      </div>
      <div className={styles.kpi} data-testid="kpi-delivered">
        <span className={styles.kpiLabel}>{t('wo.kpi.delivered')}</span>
        {value(summary?.delivered, t('wo.pcs'))}
        <span className={styles.kpiSub}>{summary ? (summary.saleRate === null ? t('wo.kpi.deliveredSubNone') : t('wo.kpi.deliveredSub', { rate: `${summary.saleRate}%` })) : fallback}</span>
      </div>
      <div className={styles.kpi} data-testid="kpi-refused">
        <span className={styles.kpiLabel}>{t('wo.kpi.refused')}</span>
        {value(summary?.refused, t('wo.pcs'))}
        <span className={styles.kpiSub}>{summary ? t('wo.kpi.refusedSub') : fallback}</span>
      </div>
    </section>
  );
}
