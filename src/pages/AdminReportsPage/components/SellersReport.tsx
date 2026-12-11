import { CornerDownRight, ListFilter, Lock, Search, TriangleAlert } from 'lucide-react';
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { buildCsv, csvFileName } from '../../../shared/lib/csv';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { PillSelect } from '../../../shared/ui/PillSelect/PillSelect';
import { useAffiliateMetricsQuery, useAffiliateNamesQuery, useProductNamesQuery, useStreamMetricsQuery } from '../../../features/adminMetrics/api/metricsQueries';
import { DASH, num, pct } from '../../../features/adminMetrics/lib/format';
import { ddmmyyyy, rangeText, type Period } from '../../../features/adminMetrics/lib/period';
import { isMissing, type MetricsRow, type StreamMetricsRow } from '../../../features/adminMetrics/model/metricsTypes';
import { finishedOf } from '../../../features/adminMetrics/model/rowsView';
import { KpiCard, MetricsError, PendingNote, RatioCell, SectionCard, TermText } from '../../../features/adminMetrics/ui/MetricsParts';
import { KpiRow, ReportEmpty, ReportLoading, type ToolbarInfo } from '../../../features/adminMetrics/ui/ReportParts';
import shared from '../../../features/adminMetrics/ui/metrics.module.css';
import styles from '../../../features/adminMetrics/ui/reports.module.css';
import { lowApprove, lowValid, sellersWithLeads } from '../lib/sellerQuality';

type SortKey = 'leads' | 'income' | 'epc' | 'approve';
type StatusKey = '' | 'ACTIVE' | 'WARNING' | 'HOLD';
const SORTS: readonly SortKey[] = ['leads', 'income', 'epc', 'approve'];


const SORTERS: Record<SortKey, (a: MetricsRow, b: MetricsRow) => number> = {
  leads: (a, b) => (b.leads ?? 0) - (a.leads ?? 0),
  income: (a, b) => (b.affiliateIncome ?? 0) - (a.affiliateIncome ?? 0),
  epc: (a, b) => (b.epc ?? -1) - (a.epc ?? -1),
  approve: (a, b) => (a.approveRate ?? 101) - (b.approveRate ?? 101),
};

const epcText = (value: number | null | undefined, sum: (amount: string) => string) => (typeof value === 'number' ? sum(num(value)) : DASH);

/**
 * Sotuvchilar hisoboti (admin-hisobot-sotuvchi): BE-46 `groupBy=AFFILIATE` — KPI va jadval serverdan; ism, chora
 * («Ogohlantirilgan», «Haqi ushlangan») — sotuvchilar ro'yxatidan. Sotuvchi bosilsa — uning sahifalari (taklif
 * `GET /admin/metrics/streams`). Brauzer faqat qatorlarni qidiradi va saralaydi — sonlarni qayta hisoblamaydi.
 */
export function SellersReport({ period, toolbar }: { period: Period; toolbar: (info: ToolbarInfo) => ReactNode }) {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const [search, setSearch] = useState('');
  const [product, setProduct] = useState('');
  const [status, setStatus] = useState<StatusKey>('');
  const [sort, setSort] = useState<SortKey>('leads');
  const [openId, setOpenId] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const query = useAffiliateMetricsQuery({ from: period.from, to: period.to, productId: product || undefined, affiliateStatus: status || undefined });
  const people = useAffiliateNamesQuery(true);
  const products = useProductNamesQuery(true);
  const streams = useStreamMetricsQuery(openId ? { from: period.from, to: period.to, affiliateId: openId } : null);

  const data = query.data?.metrics;
  const dropped = query.data?.dropped ?? [];
  const range = rangeText(period.from, period.to);
  const sum = (amount: string) => t('dsh.unit.sum', { amount });
  const nameOf = (row: MetricsRow) => row.name ?? people.data?.names.get(row.key) ?? `#${row.key}`;
  const sanctionOf = (id: string) => people.data?.sanctions.get(id) ?? null;

  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const list = (data?.rows ?? []).filter((row) => {
      if (!needle) return true;
      const name = row.name ?? people.data?.names.get(row.key) ?? '';
      return name.toLowerCase().includes(needle) || row.key.toLowerCase().includes(needle);
    });
    return [...list].sort(SORTERS[sort]);
  }, [data, people.data, search, sort]);

  const exporter = data ? {
    name: t('rep.tab.sellers'),
    count: rows.length,
    fileName: csvFileName('sotuvchilar', period.from, period.to),
    streams: true,
    build: () => buildCsv([
      { header: t('rep.s.col.seller'), value: (row: MetricsRow) => (row.key === 'TOTAL' ? t('rep.csv.total') : nameOf(row)) },
      { header: t('rep.col.clicks'), value: (row: MetricsRow) => row.clicks },
      { header: t('rep.col.leads'), value: (row: MetricsRow) => row.leads },
      { header: t('rep.csv.valid'), value: (row: MetricsRow) => row.validLeads },
      { header: t('rep.csv.validPct'), value: (row: MetricsRow) => row.validLeadRate },
      { header: t('rep.csv.confirmed'), value: (row: MetricsRow) => row.confirmed },
      { header: t('rep.csv.approvePct'), value: (row: MetricsRow) => row.approveRate },
      { header: t('rep.csv.delivered'), value: (row: MetricsRow) => row.delivered },
      { header: t('rep.csv.refused'), value: (row: MetricsRow) => row.refused },
      { header: t('rep.csv.salePct'), value: (row: MetricsRow) => row.saleRate },
      { header: t('rep.col.transit'), value: (row: MetricsRow) => row.inTransit },
      { header: t('rep.col.income'), value: (row: MetricsRow) => row.affiliateIncome },
      { header: t('rep.csv.epc'), value: (row: MetricsRow) => row.epc },
    ], [...rows, data.totals]),
  } : null;

  const failed = query.isError && !data;
  const stale = query.isError && Boolean(data);
  const streamRows = streams.data && !isMissing(streams.data) ? streams.data : null;
  const openName = openId ? nameOf(data?.rows.find((row) => row.key === openId) ?? ({ key: openId } as MetricsRow)) : '';

  const filters = (
    <div role="search" aria-label={t('rep.filter')} className={styles.filters} data-collapsed={filtersOpen ? undefined : true}>
      <div className={styles.search}>
        <Search aria-hidden />
        <input type="search" aria-label={t('rep.search')} placeholder={t('rep.search.sellers')} value={search} onChange={(event) => setSearch(event.target.value)} data-testid="sellers-search" />
      </div>
      <button type="button" className={styles.filterToggle} aria-expanded={filtersOpen} onClick={() => setFiltersOpen((open) => !open)}>
        <ListFilter aria-hidden />
        {t('rep.filter.toggle')}
      </button>
      <span data-pill>
        <PillSelect
          label={t('rep.filter.product')}
          value={product}
          onChange={setProduct}
          options={[{ value: '', label: t('rep.filter.all') }, ...[...(products.data ?? new Map<string, { name: string }>())].map(([id, item]) => ({ value: id, label: item.name }))]}
        />
      </span>
      <span data-pill>
        <PillSelect
          label={t('rep.filter.status')}
          value={status}
          onChange={(value) => setStatus(value as StatusKey)}
          options={[
            { value: '', label: t('rep.filter.all') },
            { value: 'ACTIVE', label: t('rep.status.active') },
            { value: 'WARNING', label: t('rep.status.warned') },
            { value: 'HOLD', label: t('rep.status.held') },
          ]}
        />
      </span>
      <span data-pill>
        <PillSelect label={t('rep.filter.sort')} value={sort} onChange={(value) => setSort(value as SortKey)} options={SORTS.map((key) => ({ value: key, label: t(`rep.sort.${key}` as TranslationKey) }))} />
      </span>
      {dropped.length ? (
        <span className={styles.filterNote} data-tone="warning" data-testid="filter-dropped">{t('rep.filter.dropped')}</span>
      ) : (
        <span className={styles.filterNote}>{t('rep.filter.taklif')}</span>
      )}
    </div>
  );

  const chip = (id: string) => {
    const sanction = sanctionOf(id);
    if (sanction === 'WARNING') return <span className={shared.nameChip}><Badge tone="warning" icon={TriangleAlert}>{t('rep.status.warned')}</Badge></span>;
    if (sanction === 'HOLD') return <span className={shared.nameChip}><Badge tone="warning" icon={Lock}>{t('rep.status.held')}</Badge></span>;
    return null;
  };

  const rowSub = (row: MetricsRow) => (row.productName ? t('rep.s.rowSub', { product: row.productName, count: row.streams ?? 1 }) : null);

  const cells = (row: MetricsRow) => (
    <>
      <td data-num>{num(row.clicks)}</td>
      <td data-num>
        {num(row.leads)}
        {row.inReview ? <span className={styles.inReview}>{t('rep.s.inReview', { count: row.inReview })}</span> : null}
      </td>
      <td data-num><RatioCell rate={row.validLeadRate} part={row.validLeads} whole={row.leads} danger={lowValid(row)} /></td>
      <td data-num><RatioCell rate={row.approveRate} part={row.confirmed} whole={row.validLeads} danger={lowApprove(row)} /></td>
      <td data-num>{finishedOf(row) ? <RatioCell rate={row.saleRate} part={row.delivered} whole={finishedOf(row)} /> : DASH}</td>
      <td data-num>{num(row.inTransit)}</td>
      <td data-num>{num(row.affiliateIncome)}</td>
      <td data-num>{epcText(row.epc, sum)}</td>
    </>
  );

  const streamSubRows = (row: MetricsRow) => {
    if (openId !== row.key) return null;
    if (streams.isPending) return <tr data-sub><td colSpan={9}><span className={styles.streamCell}><CornerDownRight aria-hidden />{t('rep.s.streamsLoading')}</span></td></tr>;
    if (streams.data && isMissing(streams.data)) return <tr data-sub><td colSpan={9} data-wrap><PendingNote testId="streams-missing">{t('rep.s.streamsMissing')}</PendingNote></td></tr>;
    if (!streamRows?.length) return <tr data-sub><td colSpan={9}><span className={styles.streamCell}><CornerDownRight aria-hidden />{t('rep.s.streamsEmpty')}</span></td></tr>;
    return streamRows.map((stream: StreamMetricsRow) => (
      <tr key={stream.code} data-sub data-testid="stream-row">
        <td>
          <span className={styles.streamCell}>
            <CornerDownRight aria-hidden />
            <span className={shared.nameCell}>
              <span className={styles.streamCode}>{stream.code}</span>
              <span className={shared.nameSub}>{t('rep.s.streamSub', { price: num(stream.price), date: stream.createdAt ? ddmmyyyy(stream.createdAt.slice(0, 10)) : DASH })}</span>
            </span>
          </span>
        </td>
        {cells(stream)}
      </tr>
    ));
  };

  const table = data ? (
    <div className={shared.tableWrap}>
      <table className={`${shared.table} ${styles.sticky}`} data-testid="sellers-table">
        <caption>{t('rep.s.caption', { range })}</caption>
        <thead>
          <tr>
            <th scope="col">{t('rep.s.col.seller')}</th>
            <th scope="col" data-num>{t('rep.col.clicks')}</th>
            <th scope="col" data-num>{t('rep.col.leads')}</th>
            <th scope="col" data-num>{t('rep.col.valid')}</th>
            <th scope="col" data-num>{t('rep.col.approve')}</th>
            <th scope="col" data-num>{t('rep.col.sale')}</th>
            <th scope="col" data-num>{t('rep.col.transit')}</th>
            <th scope="col" data-num>{t('rep.col.income')}</th>
            <th scope="col" data-num>{t('rep.col.epc')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const name = nameOf(row);
            const open = openId === row.key;
            const sub = rowSub(row);
            return (
              <Fragment key={row.key}>
                <tr data-selected={open || undefined} data-testid="seller-row">
                  <td>
                    <span className={shared.nameCell}>
                      <button type="button" className={shared.nameButton} aria-expanded={open} aria-label={t(open ? 'rep.s.collapse' : 'rep.s.expand', { name })} onClick={() => setOpenId(open ? null : row.key)}>
                        {name}
                      </button>
                      {sub ? <span className={shared.nameSub}>{sub}</span> : null}
                      {chip(row.key)}
                    </span>
                  </td>
                  {cells(row)}
                </tr>
                {streamSubRows(row)}
              </Fragment>
            );
          })}
          <tr data-total data-testid="sellers-total">
            <td>{t('rep.s.total', { count: sellersWithLeads(data.rows) })}</td>
            {cells(data.totals)}
          </tr>
        </tbody>
      </table>
    </div>
  ) : null;

  const cards = data ? (
    <>
      <ul className={styles.cards} data-testid="sellers-cards">
        {rows.map((row) => {
          const name = nameOf(row);
          const open = openId === row.key;
          const sub = rowSub(row);
          const finished = finishedOf(row);
          return (
            <li key={row.key} data-selected={open || undefined}>
              <div className={styles.cardHead}>
                <span className={styles.cardName}>
                  <button type="button" className={shared.nameButton} aria-expanded={open} aria-label={t(open ? 'rep.s.collapse' : 'rep.s.expand', { name })} onClick={() => setOpenId(open ? null : row.key)}>{name}</button>
                  {sub ? <span className={shared.nameSub}>{sub}</span> : null}
                  {chip(row.key)}
                </span>
                <span className={styles.cardAmount}>{sum(num(row.affiliateIncome))}</span>
              </div>
              <dl className={styles.facts}>
                <div><dt>{t('rep.col.leads')}</dt><dd>{num(row.leads)}</dd></div>
                <div><dt>{t('rep.col.valid')}</dt><dd data-danger={lowValid(row) || undefined}>{pct(row.validLeadRate)}</dd></div>
                <div><dt>{t('rep.col.approve')}</dt><dd data-danger={lowApprove(row) || undefined}>{pct(row.approveRate)}</dd></div>
                <div><dt>{t('rep.col.sale')}</dt><dd>{finished ? `${pct(row.saleRate)} · ${num(row.delivered)} / ${num(finished)}` : DASH}</dd></div>
                <div><dt>{t('rep.col.clicks')}</dt><dd>{num(row.clicks)}</dd></div>
                <div><dt>{t('rep.col.epc')}</dt><dd>{epcText(row.epc, sum)}</dd></div>
              </dl>
              {open ? (
                streams.data && isMissing(streams.data) ? <PendingNote testId="streams-missing">{t('rep.s.streamsMissing')}</PendingNote> : (
                  <ul className={styles.cards}>
                    {(streamRows ?? []).map((stream) => (
                      <li key={stream.code}>
                        <span className={styles.cardHead}>
                          <span className={styles.cardName}>
                            <span className={styles.streamCode}>{stream.code}</span>
                            <span className={shared.nameSub}>{t('rep.s.streamSub', { price: num(stream.price), date: stream.createdAt ? ddmmyyyy(stream.createdAt.slice(0, 10)) : DASH })}</span>
                          </span>
                          <span className={styles.cardAmount}>{sum(num(stream.affiliateIncome))}</span>
                        </span>
                        <span className={shared.nameSub}>{t('rep.s.streamFacts', { leads: num(stream.leads), valid: pct(stream.validLeadRate), approve: pct(stream.approveRate) })}</span>
                      </li>
                    ))}
                  </ul>
                )
              ) : null}
            </li>
          );
        })}
      </ul>
      <dl className={styles.totals} data-testid="sellers-total">
        <div><dt>{t('rep.s.total', { count: sellersWithLeads(data.rows) })}</dt><dd>{t('rep.s.leadsCount', { count: num(data.totals.leads) })}</dd></div>
        <div><dt>{t('rep.s.totalRates')}</dt><dd>{`${pct(data.totals.validLeadRate)} · ${pct(data.totals.approveRate)} · ${pct(data.totals.saleRate)}`}</dd></div>
        <div><dt>{t('rep.s.totalIncome')}</dt><dd>{sum(num(data.totals.affiliateIncome))}</dd></div>
        <div><dt>{t('rep.col.epc')}</dt><dd>{epcText(data.totals.epc, sum)}</dd></div>
      </dl>
    </>
  ) : null;

  const labels = [t('rep.kpi.clicks'), t('rep.kpi.leads'), t('rep.kpi.valid'), t('rep.kpi.approve'), t('rep.kpi.sale'), t('rep.kpi.income')];
  const totals = data?.totals;
  const active = data ? sellersWithLeads(data.rows) : 0;
  const totalSellers = people.data?.total;

  return (
    <>
      {toolbar({ updatedAt: query.dataUpdatedAt, stale, exporter })}
      {filters}
      {failed ? (
        <MetricsError error={query.error} onRetry={() => void query.refetch()} title={t('rep.error.title')} text={t('rep.error.text')} />
      ) : !data || !totals ? (
        <ReportLoading labels={labels} wideLast />
      ) : (
        <>
          <KpiRow wideLast testId="sellers-kpi">
            <KpiCard testId="kpi-clicks" label={labels[0]} value={num(totals.clicks)} sub={t('rep.s.clicksSub')} />
            <KpiCard
              testId="kpi-leads"
              label={labels[1]}
              value={num(totals.leads)}
              sub={<>{t('rep.s.leadsSub', { count: active })}{totals.inReview ? t('rep.s.leadsReview', { count: totals.inReview }) : null} <span className={shared.taklif}>{t('rep.taklifShort')}</span></>}
            />
            <KpiCard testId="kpi-valid" label={labels[2]} value={pct(totals.validLeadRate)} sub={`${num(totals.validLeads)} / ${num(totals.leads)}`} />
            <KpiCard testId="kpi-approve" label={labels[3]} value={pct(totals.approveRate)} sub={`${num(totals.confirmed)} / ${num(totals.validLeads)}`} />
            <KpiCard testId="kpi-sale" label={labels[4]} value={pct(totals.saleRate)} sub={t('rep.kpi.saleSub', { delivered: num(totals.delivered), finished: num(finishedOf(totals)) })} />
            <KpiCard testId="kpi-income" label={labels[5]} value={num(totals.affiliateIncome)} unit={t('rep.unit.sum')} sub={t('rep.kpi.epc', { amount: num(totals.epc) })} />
          </KpiRow>
          <SectionCard
            id="sellers-title"
            testId="sellers-report"
            className={phone ? styles.flat : undefined}
            title={typeof totalSellers === 'number' ? t('rep.s.title', { active, total: totalSellers }) : t('rep.s.titleShort', { active })}
            sub={<>{openId ? t('rep.s.subOpen', { range, name: openName, count: streamRows?.length ?? DASH }) : t('rep.s.sub', { range })} <span className={shared.taklif}>{t('rep.s.streamsTaklif')}</span></>}
          >
            {!data.rows.length ? <ReportEmpty /> : !rows.length ? <ReportEmpty title={t('rep.s.empty')} text={t('rep.s.emptyText')} /> : phone ? cards : table}
            <div>
              <p className={shared.foot}><TermText text={t('rep.s.foot1')} /></p>
              <p className={shared.foot}>{t('rep.s.foot2')}</p>
              <p className={shared.foot}>{t('rep.s.foot3')}</p>
            </div>
          </SectionCard>
        </>
      )}
    </>
  );
}
