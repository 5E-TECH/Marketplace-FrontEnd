import { CircleMinus, CircleX } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { buildCsv, csvFileName } from '../../../shared/lib/csv';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { useWarehouseStockQuery } from '../../../features/inbound/api/inboundQueries';
import { usePlatformMetricsQuery, useProductNamesQuery } from '../../../features/adminMetrics/api/metricsQueries';
import { DASH, num, pct } from '../../../features/adminMetrics/lib/format';
import { rangeText, type Period } from '../../../features/adminMetrics/lib/period';
import type { MetricsRow } from '../../../features/adminMetrics/model/metricsTypes';
import { byIncome, finishedOf, offerRows, topEpc, type OfferRowView } from '../../../features/adminMetrics/model/rowsView';
import { KpiCard, MetricsError, RatioCell, SectionCard, TermText } from '../../../features/adminMetrics/ui/MetricsParts';
import { KpiRow, ReportEmpty, ReportLoading, type ToolbarInfo } from '../../../features/adminMetrics/ui/ReportParts';
import shared from '../../../features/adminMetrics/ui/metrics.module.css';
import reports from '../../../features/adminMetrics/ui/reports.module.css';
import { lowApprove, lowValid } from '../lib/sellerQuality';
import { RefusalsCard, RegionsCard, VariantCard } from './OfferDetails';

/**
 * Offerlar hisoboti (admin-hisobot-offerlar): BE-46 `groupBy=OFFER` — KPI va jadval; qoldiq — ombor qoldig'i
 * (`/admin/inventory/stock`, hozirgi holat). Offer tanlansa pastda rad sabablari va viloyatlar (taklif) hamda
 * S1/S3 sinovi (BE-39). Statistikasiz katalog offeri ham ko'rinadi («Statistika hali yo‘q»).
 */
export function OffersReport({ period, periodShort, toolbar }: { period: Period; periodShort: string; toolbar: (info: ToolbarInfo) => ReactNode }) {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const query = usePlatformMetricsQuery({ from: period.from, to: period.to, groupBy: 'OFFER' });
  const products = useProductNamesQuery(true);
  const stock = useWarehouseStockQuery();
  const [picked, setPicked] = useState<string | null>(null);

  const data = query.data;
  const range = rangeText(period.from, period.to);
  const rows = useMemo(() => offerRows(data?.rows ?? [], products.data).sort(byIncome), [data, products.data]);
  // Qoldiq offer (mahsulot) bo'yicha: variantlar «sotuvga mavjud» soni (ombor holati, davrga bog'liq emas).
  const available = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of stock.data ?? []) if (row.productId) map.set(row.productId, (map.get(row.productId) ?? 0) + row.available);
    return map;
  }, [stock.data]);
  const best = topEpc(rows);
  const selected = rows.find((item) => item.id === picked) ?? best ?? rows[0] ?? null;
  const withStats = rows.filter((item) => item.row && ((item.row.leads ?? 0) > 0 || (item.row.clicks ?? 0) > 0));
  const stockTotal = stock.data ? stock.data.reduce((sum, row) => sum + row.available, 0) : null;
  const sum = (amount: string) => t('dsh.unit.sum', { amount });

  const exporter = data ? {
    name: t('rep.tab.offers'),
    count: rows.length,
    fileName: csvFileName('offerlar', period.from, period.to),
    build: () => buildCsv([
      { header: t('rep.f.col.offer'), value: (item: OfferRowView) => item.name },
      { header: t('rep.csv.price'), value: (item: OfferRowView) => item.price },
      { header: t('rep.col.clicks'), value: (item: OfferRowView) => item.row?.clicks },
      { header: t('rep.col.leads'), value: (item: OfferRowView) => item.row?.leads },
      { header: t('rep.csv.valid'), value: (item: OfferRowView) => item.row?.validLeads },
      { header: t('rep.csv.confirmed'), value: (item: OfferRowView) => item.row?.confirmed },
      { header: t('rep.csv.approvePct'), value: (item: OfferRowView) => item.row?.approveRate },
      { header: t('rep.csv.delivered'), value: (item: OfferRowView) => item.row?.delivered },
      { header: t('rep.csv.refused'), value: (item: OfferRowView) => item.row?.refused },
      { header: t('rep.csv.salePct'), value: (item: OfferRowView) => item.row?.saleRate },
      { header: t('rep.col.income'), value: (item: OfferRowView) => item.row?.affiliateIncome },
      { header: t('rep.csv.epc'), value: (item: OfferRowView) => item.row?.epc },
      { header: t('rep.f.col.stock'), value: (item: OfferRowView) => available.get(item.id) },
    ], [...rows, { id: 'TOTAL', name: t('rep.csv.total'), price: null, row: data.totals }]),
  } : null;

  const stockCell = (id: string) => {
    if (!stock.data) return DASH;
    const value = available.get(id) ?? 0;
    return (
      <span className={reports.stockCell}>
        {t('dsh.unit.pcsCount', { count: num(value) })}
        {value <= 0 ? <Badge tone="danger" icon={CircleX}>{t('rep.f.stockOut')}</Badge> : null}
      </span>
    );
  };

  const cells = (row: MetricsRow | null) => {
    if (!row) return Array.from({ length: 8 }, (_, index) => <td key={index} data-num>{DASH}</td>);
    const finished = finishedOf(row);
    return (
      <>
        <td data-num>{num(row.clicks)}</td>
        <td data-num>{num(row.leads)}</td>
        <td data-num><RatioCell rate={row.validLeadRate} part={row.validLeads} whole={row.leads} danger={lowValid(row)} /></td>
        <td data-num><RatioCell rate={row.approveRate} part={row.confirmed} whole={row.validLeads} danger={lowApprove(row)} /></td>
        <td data-num>{finished ? <RatioCell rate={row.saleRate} part={row.delivered} whole={finished} /> : DASH}</td>
        <td data-num>{num(row.inTransit)}</td>
        <td data-num>{num(row.affiliateIncome)}</td>
        <td data-num>{row.epc === null ? DASH : sum(num(row.epc))}</td>
      </>
    );
  };

  const nameCell = (item: OfferRowView) => (
    <span className={shared.nameCell}>
      <button type="button" className={shared.nameButton} aria-pressed={selected?.id === item.id} aria-label={t('rep.f.select', { name: item.name })} onClick={() => setPicked(item.id)}>{item.name}</button>
      {/* Narx 0 — katalogda narx hali qo'yilmagan, «0 so'm» yozilmaydi. */}
      {item.price ? <span className={shared.nameSub}>{sum(num(item.price))}</span> : null}
      {item.row ? null : <span className={shared.nameChip}><Badge tone="neutral" icon={CircleMinus}>{t('rep.f.noStats')}</Badge></span>}
    </span>
  );

  const table = data ? (
    <div className={shared.tableWrap}>
      <table className={`${shared.table} ${reports.sticky}`} data-testid="offers-table">
        <caption>{t('rep.f.caption', { range })}</caption>
        <thead>
          <tr>
            <th scope="col">{t('rep.f.col.offer')}</th>
            <th scope="col" data-num>{t('rep.col.clicks')}</th>
            <th scope="col" data-num>{t('rep.col.leads')}</th>
            <th scope="col" data-num>{t('rep.col.valid')}</th>
            <th scope="col" data-num>{t('rep.col.approve')}</th>
            <th scope="col" data-num>{t('rep.col.sale')}</th>
            <th scope="col" data-num>{t('rep.col.transit')}</th>
            <th scope="col" data-num>{t('rep.col.income')}</th>
            <th scope="col" data-num>{t('rep.col.epc')}</th>
            <th scope="col" data-num>{t('rep.f.col.stock')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((item) => (
            <tr key={item.id} data-selected={selected?.id === item.id || undefined} data-testid="offer-report-row">
              <td>{nameCell(item)}</td>
              {cells(item.row)}
              <td data-num>{stockCell(item.id)}</td>
            </tr>
          ))}
          <tr data-total data-testid="offers-total">
            <td>{t('rep.f.total', { count: withStats.length })}</td>
            {cells(data.totals)}
            <td data-num>{stockTotal === null ? DASH : t('dsh.unit.pcsCount', { count: num(stockTotal) })}</td>
          </tr>
        </tbody>
      </table>
    </div>
  ) : null;

  const cards = data ? (
    <>
      <ul className={reports.cards} data-testid="offers-cards">
        {rows.map((item) => (
          <li key={item.id} data-selected={selected?.id === item.id || undefined}>
            <div className={reports.cardHead}>
              {nameCell(item)}
              {/* O'ngda — EPC (admin-hisobot-offerlar.mobil). */}
              <span className={reports.cardAmount}>{item.row?.epc != null ? sum(num(item.row.epc)) : DASH}</span>
            </div>
            {item.row ? (
              <dl className={reports.facts}>
                <div><dt>{t('rep.col.leads')}</dt><dd>{num(item.row.leads)}</dd></div>
                <div><dt>{t('rep.col.valid')}</dt><dd data-danger={lowValid(item.row) || undefined}>{pct(item.row.validLeadRate)}</dd></div>
                <div><dt>{t('rep.col.approve')}</dt><dd data-danger={lowApprove(item.row) || undefined}>{pct(item.row.approveRate)}</dd></div>
                <div><dt>{t('rep.col.sale')}</dt><dd>{finishedOf(item.row) ? `${pct(item.row.saleRate)} · ${num(item.row.delivered)} / ${num(finishedOf(item.row))}` : DASH}</dd></div>
                <div><dt>{t('rep.s.totalIncome')}</dt><dd>{num(item.row.affiliateIncome)}</dd></div>
                <div><dt>{t('rep.f.col.stock')}</dt><dd>{stockCell(item.id)}</dd></div>
              </dl>
            ) : (
              <dl className={reports.facts}>
                <div><dt>{t('rep.f.col.stock')}</dt><dd>{stockCell(item.id)}</dd></div>
              </dl>
            )}
          </li>
        ))}
      </ul>
      <dl className={reports.totals} data-testid="offers-total">
        <div><dt>{t('rep.f.total', { count: withStats.length })}</dt><dd>{t('rep.s.leadsCount', { count: num(data.totals.leads) })}</dd></div>
        <div><dt>{t('rep.s.totalIncome')}</dt><dd>{sum(num(data.totals.affiliateIncome))}</dd></div>
        <div><dt>{t('rep.col.epc')}</dt><dd>{data.totals.epc === null ? DASH : sum(num(data.totals.epc))}</dd></div>
      </dl>
    </>
  ) : null;

  const labels = [t('rep.kpi.clicks'), t('rep.kpi.leads'), t('rep.kpi.approve'), t('rep.kpi.sale'), t('rep.kpi.upsell'), t('rep.kpi.income')];
  const totals = data?.totals;
  const failed = query.isError && !data;

  return (
    <>
      {toolbar({ updatedAt: query.dataUpdatedAt, stale: query.isError && Boolean(data), exporter })}
      {failed ? (
        <MetricsError error={query.error} onRetry={() => void query.refetch()} title={t('rep.error.title')} text={t('rep.error.text')} />
      ) : !data || !totals ? (
        <ReportLoading labels={labels} wideLast />
      ) : (
        <>
          <KpiRow wideLast testId="offers-kpi">
            <KpiCard testId="kpi-clicks" label={labels[0]} value={num(totals.clicks)} sub={t('rep.f.clicksSub', { count: withStats.length })} />
            <KpiCard testId="kpi-leads" label={labels[1]} value={num(totals.leads)} sub={t('rep.f.leadsSub', { count: withStats.length })} />
            <KpiCard testId="kpi-approve" label={labels[2]} value={pct(totals.approveRate)} sub={t('rep.f.approveSub', { confirmed: num(totals.confirmed), valid: num(totals.validLeads) })} />
            <KpiCard testId="kpi-sale" label={labels[3]} value={pct(totals.saleRate)} sub={t('rep.f.saleSub', { delivered: num(totals.delivered), finished: num(finishedOf(totals)) })} />
            <KpiCard testId="kpi-upsell" label={labels[4]} value={DASH} sub={t('dsh.status.stage2')} />
            <KpiCard testId="kpi-income" label={labels[5]} value={num(totals.affiliateIncome)} unit={t('rep.unit.sum')} sub={t('rep.kpi.epc', { amount: num(totals.epc) })} />
          </KpiRow>
          <SectionCard
            id="offers-title"
            testId="offers-report"
            title={phone ? t('rep.f.titlePhone') : best?.row?.epc ? t('rep.f.title', { name: best.name }) : t('rep.f.titlePlain')}
            sub={phone ? t('rep.f.subPhone', { range }) : selected ? t('rep.f.subSelected', { range, name: selected.name }) : t('rep.f.sub', { range })}
            className={phone ? reports.flat : undefined}
          >
            {!rows.length ? <ReportEmpty /> : phone ? cards : table}
            <ul className={reports.footList}>
              <li><TermText text={t('rep.f.foot1')} /></li>
              <li>{t('rep.f.foot2')}</li>
            </ul>
          </SectionCard>
          {selected ? (
            <>
              <div className={reports.grid2}>
                <RefusalsCard productId={selected.id} name={selected.name} period={period} periodShort={periodShort} />
                <RegionsCard productId={selected.id} name={selected.name} period={period} periodShort={periodShort} />
              </div>
              <VariantCard productId={selected.id} name={selected.name} period={period} />
            </>
          ) : null}
        </>
      )}
    </>
  );
}
