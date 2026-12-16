import { useMemo } from 'react';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { formatMinutes, isLongMinutes } from '../../shared/lib/duration';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { usePlatformMetricsQuery, useProductNamesQuery } from '../../features/adminMetrics/api/metricsQueries';
import { num, pct } from '../../features/adminMetrics/lib/format';
import { dailySalesValue, indicatorStatus } from '../../features/adminMetrics/lib/indicators';
import { isSingleDay, periodLength, periodSearch } from '../../features/adminMetrics/lib/period';
import { usePeriod, usePeriodLabel } from '../../features/adminMetrics/lib/usePeriod';
import type { MetricsRow } from '../../features/adminMetrics/model/metricsTypes';
import { byIncome, finishedOf, offerRows } from '../../features/adminMetrics/model/rowsView';
import { useWarehouseSnapshot } from '../../features/adminMetrics/model/warehouseSnapshot';
import { FlowBlock } from '../../features/adminMetrics/ui/FlowBlock';
import { indicatorRows } from '../../features/adminMetrics/model/indicatorRows';
import { IndicatorsBlock } from '../../features/adminMetrics/ui/IndicatorsBlock';
import { KpiCard, KpiSkeleton, LiveStatus, LoadingLine, MetricsError, SectionCard, StaleBanner } from '../../features/adminMetrics/ui/MetricsParts';
import { useNowView } from '../../features/adminMetrics/model/useNowView';
import { NowList } from '../../features/adminMetrics/ui/NowBlock';
import { PeriodPicker } from '../../features/adminMetrics/ui/PeriodPicker';
import { StockBlock } from '../../features/adminMetrics/ui/StockBlock';
import shared from '../../features/adminMetrics/ui/metrics.module.css';
import { MoneyBlock } from './components/MoneyBlock';
import { OffersBlock } from './components/OffersBlock';
import { ZeroBlock } from './components/ZeroBlock';
import styles from './AdminDashboardPage.module.css';

const isZero = (row: MetricsRow) => !row.leads && !row.confirmed && !row.delivered && !row.refused && !row.clicks;

/**
 * «Boshqaruv paneli» (FE-22, admin-panel; TZ 6.10 ADM-5, 9-bo'lim): KPI, «Hozir», lidlar oqimi, 12 ko'rsatkich, offerlar,
 * ombor va sotuvchilardagi pul. Hamma son serverda hisoblanadi — BE-46 `GET /admin/metrics` (kun va offer kesimi);
 * brauzer buyurtma yoki lid ro'yxatini sahifalab yig'maydi (TC3). «Hozir» va ombor — davrga bog'liq emas, real vaqtda.
 */
export default function AdminDashboardPage() {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const { period, today, setPeriod } = usePeriod('today');
  const periodLabel = usePeriodLabel(period);
  const metrics = usePlatformMetricsQuery({ from: period.from, to: period.to, groupBy: 'DAY' });
  const offers = usePlatformMetricsQuery({ from: period.from, to: period.to, groupBy: 'OFFER' });
  const products = useProductNamesQuery(true);
  const now = useNowView();
  const warehouse = useWarehouseSnapshot(today);

  const data = metrics.data;
  const stale = metrics.isError && Boolean(data);
  const search = periodSearch(period);
  const days = periodLength(period.from, period.to);
  const isToday = isSingleDay(period) && period.to === today;
  const zero = Boolean(data && isToday && isZero(data.totals));
  const offerList = useMemo(() => offerRows(offers.data?.rows ?? [], products.data).sort(byIncome), [offers.data, products.data]);

  const kpis = data ? (() => {
    const totals = data.totals;
    const finished = finishedOf(totals);
    const daily = dailySalesValue(totals, period.from, period.to);
    return (
      <div className={shared.kpiGrid} data-testid="kpi-row">
        <KpiCard
          testId="kpi-dailySales"
          label={t('dsh.kpi.dailySales')}
          value={num(totals.delivered)}
          unit={t('dsh.unit.orders')}
          sub={!totals.delivered ? t('dsh.kpi.dailySales.zero') : days > 1 ? t('dsh.kpi.dailySales.range', { days, avg: num(daily) }) : t('dsh.kpi.dailySales.day')}
          targets={[{ label: t('dsh.target.12'), value: t(days > 1 ? 'dsh.target.dailySalesPerDay' : 'dsh.target.dailySales') }]}
          status={!totals.delivered ? 'none' : indicatorStatus('dailySales', daily)}
          link={{ to: `/admin/reports/sellers${search}`, label: t(phone ? 'dsh.link.short' : 'dsh.link.sellers') }}
        />
        <KpiCard
          testId="kpi-approveRate"
          label={t('dsh.kpi.approveRate')}
          value={pct(totals.approveRate)}
          sub={totals.approveRate === null ? t('dsh.kpi.approveRate.zero') : t('dsh.kpi.approveRate.sub', { confirmed: num(totals.confirmed), valid: num(totals.validLeads) })}
          targets={[{ label: t('dsh.target.12'), value: t('dsh.target.approveRate') }]}
          status={indicatorStatus('approveRate', totals.approveRate)}
          link={{ to: `/admin/reports/operators${search}`, label: t(phone ? 'dsh.link.short' : 'dsh.link.operators') }}
        />
        <KpiCard
          testId="kpi-saleRate"
          label={t('dsh.kpi.saleRate')}
          value={pct(totals.saleRate)}
          sub={totals.saleRate === null ? t('dsh.kpi.saleRate.zero') : t('dsh.kpi.saleRate.sub', { delivered: num(totals.delivered), finished: num(finished) })}
          targets={[{ label: t('dsh.target.12'), value: t('dsh.target.saleRate') }]}
          status={indicatorStatus('saleRate', totals.saleRate)}
          link={{ to: `/admin/reports/offers${search}`, label: t(phone ? 'dsh.link.short' : 'dsh.link.offers') }}
        />
        <KpiCard
          testId="kpi-firstCall"
          label={t('dsh.kpi.firstCall')}
          value={totals.firstCallMedianMinutes === null ? '—' : isLongMinutes(totals.firstCallMedianMinutes) ? formatMinutes(t, totals.firstCallMedianMinutes) : num(totals.firstCallMedianMinutes)}
          unit={totals.firstCallMedianMinutes === null || isLongMinutes(totals.firstCallMedianMinutes) ? undefined : t('dsh.unit.min')}
          sub={totals.firstCallMedianMinutes === null ? t('dsh.kpi.firstCall.zero') : days > 1 ? t('dsh.kpi.firstCall.range', { days }) : t('dsh.kpi.firstCall.day')}
          targets={[{ label: t('dsh.target.12'), value: t('dsh.target.firstCall') }]}
          status={indicatorStatus('firstCall', totals.firstCallMedianMinutes)}
          link={{ to: `/admin/reports/operators${search}`, label: t(phone ? 'dsh.link.short' : 'dsh.link.operators') }}
        />
      </div>
    );
  })() : null;

  const kpiNames = ['dsh.kpi.dailySales', 'dsh.kpi.approveRate', 'dsh.kpi.saleRate', 'dsh.kpi.firstCall'] as const;
  const failed = metrics.isError && !data;
  const nowView = now.view;

  return (
    <div className={styles.page} data-testid="admin-dashboard">
      <div className={styles.topRow}>
        <div className={styles.topLeft}>
          <PeriodPicker period={period} today={today} onChange={setPeriod} />
          <LiveStatus updatedAt={metrics.dataUpdatedAt} stale={stale} />
        </div>
        {phone ? null : (
          <span className={styles.basisNote}>{t('dsh.note.basis')}</span>
        )}
      </div>
      {stale ? <StaleBanner updatedAt={metrics.dataUpdatedAt} /> : null}

      {failed ? (
        <MetricsError error={metrics.error} onRetry={() => void metrics.refetch()} />
      ) : kpis ?? (
        <>
          <div className={shared.kpiGrid} aria-busy="true">
            {kpiNames.map((key) => <KpiSkeleton key={key} label={t(key)} />)}
          </div>
          <LoadingLine />
        </>
      )}

      <div className={styles.row}>
        <NowList now={now} redLink="/admin/leads" />
        {failed ? null : zero ? <ZeroBlock /> : data ? (
          <FlowBlock id="flow-title" totals={data.totals} period={period} today={today} waiting={nowView ? { queue: nowView.queue, booked: nowView.booked } : null} />
        ) : (
          <SectionCard id="flow-title" title={t('dsh.skeleton.flow')} className={styles.flowSlot}><span className={shared.skeletonLine} aria-hidden /></SectionCard>
        )}
      </div>

      {failed || zero ? null : data ? (
        <IndicatorsBlock rows={indicatorRows(t, data.totals, data.finance?.totals ?? null, period, today, metrics.dataUpdatedAt)} period={period} periodLabel={periodLabel} cards={phone} />
      ) : (
        <SectionCard id="ind-title" title={t('dsh.skeleton.indicators')}><span className={shared.skeletonLine} aria-hidden /></SectionCard>
      )}

      {!failed && !zero && offers.data ? (
        <OffersBlock rows={offerList} totals={offers.data.totals} period={period} today={today} periodLabel={periodLabel} reportLink={`/admin/reports/offers${search}`} cards={phone} />
      ) : null}

      <div className={styles.row}>
        <StockBlock snapshot={warehouse.snapshot} pending={warehouse.isPending} reportLink={`/admin/reports/warehouse${search}`} className={styles.stockSlot} />
        <MoneyBlock />
      </div>
    </div>
  );
}
