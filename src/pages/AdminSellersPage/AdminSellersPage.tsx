import { App } from 'antd';
import { CalendarDays, ChevronDown, Download, Info, ListFilter, RefreshCw, Search, TriangleAlert, Users, X } from 'lucide-react';
import { useId, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useProductNamesQuery } from '../../features/adminMetrics/api/metricsQueries';
import { presetRange, rangeText } from '../../features/adminMetrics/lib/period';
import { usePeriod, usePeriodLabel } from '../../features/adminMetrics/lib/usePeriod';
import { PeriodPicker } from '../../features/adminMetrics/ui/PeriodPicker';
import { SELLERS_PERIOD_DAYS, getAllSellers } from '../../features/adminSellers/api/sellersApi';
import { useSellersCache, useSellersQuery } from '../../features/adminSellers/api/sellersQueries';
import { maskSellerPhone } from '../../features/adminSellers/lib/sellerRules';
import { SELLER_SORTS, type SelfEmployedFilter, type SellerRow, type SellerSort, type SellerStatus } from '../../features/adminSellers/model/sellerTypes';
import { STATUS_VIEW } from '../../features/adminSellers/ui/SellerBadges';
import { SellerDialogs, type SellerDialogState, type SellerSubject } from '../../features/adminSellers/ui/SellerDialogs';
import { SellersSectionTabs } from '../../features/adminSellers/ui/SellersSectionTabs';
import { FraudErrorBlock } from '../../features/adminFraud/ui/FraudStates';
import { useSelfEmployedPageQuery } from '../../features/selfEmployedReview/api/selfEmployedQueries';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { saveCsv } from '../../shared/api/download';
import { rich } from '../../shared/i18n/richText';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { buildCsv, csvFileName } from '../../shared/lib/csv';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { shortPersonName } from '../../shared/lib/personName';
import { tashkentClock } from '../../shared/lib/tashkentTime';
import { Dialog, DialogCancel } from '../../shared/ui/Dialog/Dialog';
import { Pager } from '../../shared/ui/Pager/Pager';
import { PillSelect, type PillOption } from '../../shared/ui/PillSelect/PillSelect';
import { FilterEmpty, SellersCards, SellersTable, sellerPath, type SellerRowAction } from './components/SellersList';
import styles from './AdminSellersPage.module.css';

const PAGE_SIZE = 10;
const STATUSES: readonly SellerStatus[] = ['ACTIVE', 'WARNING', 'HOLD', 'BLOCKED'];
const SE_FILTERS: readonly SelfEmployedFilter[] = ['VERIFIED', 'NOT_VERIFIED'];
const pick = <T extends string>(values: readonly T[], value: string | null): T | undefined => ((values as readonly string[]).includes(value ?? '') ? value as T : undefined);
const HOUR = 3_600_000;

export function toSubject(row: SellerRow, range: string): SellerSubject {
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    streams: row.streams,
    balance: row.balance,
    stats: row.stats,
    sanction: row.status === 'WARNING' || row.status === 'HOLD' ? { kind: row.status, since: row.statusSince ?? '', until: null, by: null, reason: null } : null,
    block: row.status === 'BLOCKED' ? { at: row.statusSince, by: null, reason: null } : null,
    range,
  };
}

/** JShShIR navbati (admin-sotuvchilar banneri): eng uzoq kutgan so'rov va «Navbatni ochish». */
function QueueBanner() {
  const { t } = useTranslation();
  // Render toza bo'lishi uchun vaqt bir marta olinadi (sahifa ochilgan payt).
  const [now] = useState(() => Date.now());
  const queue = useSelfEmployedPageQuery({ status: 'PENDING', page: 1, limit: 100 });
  const pending = queue.data?.counts.PENDING ?? 0;
  const oldest = useMemo(() => [...(queue.data?.items ?? [])].sort((a, b) => Date.parse(a.submittedAt) - Date.parse(b.submittedAt))[0] ?? null, [queue.data]);
  if (!pending) return null;
  const hours = oldest ? Math.max(0, Math.floor((now - Date.parse(oldest.submittedAt)) / HOUR)) : null;
  return (
    <div className={styles.banner} role="note" data-testid="sellers-queue-banner">
      <TriangleAlert aria-hidden />
      <div>
        <p className={styles.bannerTitle}>{t('sel.queue.title', { count: pending })}</p>
        <p className={styles.bannerText}>
          {oldest && hours !== null ? `${t(hours >= 1 ? 'sel.queue.oldest' : 'sel.queue.oldestNew', { name: shortPersonName(oldest.fullName), hours })} ` : ''}
          {t('sel.queue.text')}
        </p>
        <Link to="/admin/sellers/self-employed" className={styles.bannerLink}>{t('sel.queue.open')}</Link>
      </div>
    </div>
  );
}

/**
 * Admin «Sotuvchilar» (FE-35; admin-sotuvchilar №150): holat kartalari (jazo zinasi), qidiruv, JShShIR, mahsulot va
 * davr filtrlari, jadval (planshetda ixcham, telefonda kartalar) va qator menyusidagi choralar. Ma'lumot — taklif
 * `GET /admin/sellers` yoki mavjud endpointlardan yig'ilgan (`sellersApi`). Telefon raqami doim niqoblangan.
 */
export default function AdminSellersPage() {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const navigate = useNavigate();
  const phone = useMediaQuery('(max-width: 767.98px)');
  // 9 ustunli jadval 1400 px dan boshlab sig'adi; undan torda — planshet jadvali (admin-sotuvchilar.planshet).
  const tablet = useMediaQuery('(max-width: 1399.98px)');
  const [params, setParams] = useSearchParams();
  const { period, today, setPeriod } = usePeriod('last7', SELLERS_PERIOD_DAYS);
  const [openedAt] = useState(() => Date.now());
  const periodLabel = usePeriodLabel(period);
  const searchId = useId();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [phoneLimit, setPhoneLimit] = useState(PAGE_SIZE);
  const [dialog, setDialog] = useState<SellerDialogState | null>(null);
  const [exporting, setExporting] = useState(false);
  const cache = useSellersCache();

  const search = params.get('q') ?? '';
  const debounced = useDebouncedValue(search.trim(), 300);
  const status = pick(STATUSES, params.get('holat'));
  const se = pick(SE_FILTERS, params.get('jshshir'));
  const product = params.get('mahsulot') ?? '';
  const sort: SellerSort = pick(SELLER_SORTS, params.get('saralash')) ?? 'leads';
  const pageSize = Number(params.get('qatorlar')) === 25 ? 25 : PAGE_SIZE;
  const page = Math.max(1, Number(params.get('sahifa')) || 1);
  const range = rangeText(period.from, period.to);

  const base = { from: period.from, to: period.to, status, selfEmployed: se, productId: product || undefined, search: debounced || undefined, sort };
  const query = useSellersQuery({ ...base, page: phone ? 1 : page, limit: phone ? phoneLimit : pageSize });
  const products = useProductNamesQuery(true);
  const data = query.data;
  const rows = data?.items ?? [];
  const total = data?.total ?? 0;
  const counts = data?.counts ?? null;

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!('sahifa' in patch)) {
      next.delete('sahifa');
      setPhoneLimit(PAGE_SIZE);
    }
    setParams(next, { replace: true });
  };
  const clearFilters = () => update({ q: null, jshshir: null, mahsulot: null });

  const productOptions: PillOption[] = [{ value: '', label: t('sel.filter.all') }, ...[...(products.data ?? new Map<string, { name: string }>())].map(([id, item]) => ({ value: id, label: item.name }))];
  const seOptions: PillOption[] = [{ value: '', label: t('sel.filter.all') }, ...SE_FILTERS.map((value) => ({ value, label: t(`sel.filter.se.${value}`) }))];
  const sortOptions: PillOption[] = SELLER_SORTS.map((value) => ({ value, label: t(`sel.sort.${value}`) }));

  const onAction = (row: SellerRow, action: SellerRowAction) => {
    if (action === 'card') void navigate(sellerPath(row.id));
    else if (action === 'pause') void navigate(`${sellerPath(row.id)}#sahifalar`);
    else setDialog({ kind: action, seller: toSubject(row, range) });
  };

  const exportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const all = await getAllSellers(base, undefined, cache);
      const csv = buildCsv<SellerRow>([
        { header: t('sel.csv.id'), value: (row) => row.id },
        { header: t('sel.csv.name'), value: (row) => row.name },
        { header: t('sel.csv.phone'), value: (row) => maskSellerPhone(row.phone) },
        { header: t('sel.csv.status'), value: (row) => t(STATUS_VIEW[row.status].key) },
        { header: t('sel.csv.se'), value: (row) => (row.selfEmployed ? t(`sel.csv.se.${row.selfEmployed.status}`) : '') },
        { header: t('sel.csv.leads'), value: (row) => row.stats?.leads ?? 0 },
        { header: t('sel.csv.valid'), value: (row) => row.stats?.validLeadRate ?? null },
        { header: t('sel.csv.approve'), value: (row) => row.stats?.approveRate ?? null },
        { header: t('sel.csv.sale'), value: (row) => row.stats?.saleRate ?? null },
        { header: t('sel.csv.available'), value: (row) => row.balance?.available ?? null },
        { header: t('sel.csv.hold'), value: (row) => row.balance?.hold ?? null },
      ], all);
      saveCsv(csv, csvFileName('sotuvchilar', period.from, period.to));
    } catch (error) {
      notification.error({ title: t('sel.csv.failed'), description: getApiErrorMessage(error), placement: phone ? 'top' : 'bottomRight' });
    } finally {
      setExporting(false);
    }
  };

  const filtered = Boolean(debounced || se || product);
  const noSellers = counts?.ALL === 0 && !filtered;

  const refresh = (
    <span className={styles.refresh}>
      <RefreshCw aria-hidden />
      <span>{rich(t('sel.refresh'), { time: <strong>{tashkentClock(query.dataUpdatedAt || openedAt)}</strong> })}</span>
    </span>
  );
  const exportButton = (
    <button type="button" className={styles.outlineButton} onClick={() => void exportCsv()} disabled={exporting || !total} data-testid="sellers-export">
      <Download aria-hidden />
      {t('sel.export')}
    </button>
  );

  const countCards = (
    <div className={styles.counts} role="group" aria-label={t('sel.count.aria')} data-testid="sellers-counts">
      <button type="button" className={styles.countCard} aria-pressed={!status} onClick={() => update({ holat: null })} data-testid="sellers-count-ALL">
        <span className={styles.countLabel}>{t('sel.count.all')}</span>
        <span className={styles.countValue}>{counts ? counts.ALL : '—'}</span>
        <span className={styles.countSub}>{t('sel.count.allSub')}</span>
      </button>
      {STATUSES.map((value) => (
        <button key={value} type="button" className={styles.countCard} aria-pressed={status === value} onClick={() => update({ holat: status === value ? null : value })} data-testid={`sellers-count-${value}`}>
          <span className={styles.countLabel}><span className={styles.dot} data-tone={STATUS_VIEW[value].dot} aria-hidden />{t(STATUS_VIEW[value].key)}</span>
          <span className={styles.countValue}>{counts ? counts[value] : '—'}</span>
          <span className={styles.countSub}>{t(STATUS_VIEW[value].step)}</span>
        </button>
      ))}
    </div>
  );

  const searchBox = (
    <span className={styles.search}>
      <Search aria-hidden />
      <label htmlFor={searchId} className={styles.visuallyHidden}>{t('sel.search.aria')}</label>
      <input id={searchId} type="search" value={search} placeholder={t(phone ? 'sel.search.phone' : 'sel.search')} onChange={(event) => update({ q: event.target.value || null })} data-testid="sellers-search" />
    </span>
  );

  const periodPill = <PeriodPicker period={period} today={today} maxDays={SELLERS_PERIOD_DAYS} onChange={(next) => { setPeriod(next); setPhoneLimit(PAGE_SIZE); }} icon={CalendarDays} />;
  const title = status ? t('sel.table.titleStatus', { status: t(STATUS_VIEW[status].key), count: total }) : t('sel.table.title', { count: total });
  const sub = [
    phone ? range : null,
    filtered ? [debounced ? t('sel.table.subSearch', { query: debounced }) : null, se ? t('sel.table.subSe', { value: t(`sel.filter.se.${se}`) }) : null].filter(Boolean).join(' · ') : null,
    t(`sel.table.sub.${sort}`),
    phone ? null : t(tablet ? 'sel.table.subOpenRow' : 'sel.table.subOpen'),
  ].filter(Boolean).join(' · ');
  const notVerified = se === 'NOT_VERIFIED' && data?.notVerified ? t('sel.table.notVerified', data.notVerified) : null;

  const emptyNode = <FilterEmpty search={debounced} onClear={clearFilters} />;
  const noSellersNode = (
    <div className={styles.emptyState} data-testid="sellers-empty">
      <span className={styles.emptyStateIcon} aria-hidden><Users /></span>
      <h3>{t('sel.empty.title')}</h3>
      <p>{t('sel.empty.text')}</p>
      <button
        type="button"
        className={styles.outlineButton}
        onClick={() => {
          void navigator.clipboard?.writeText(`${window.location.origin}/register`).then(
            () => notification.success({ title: t('sel.empty.copied'), placement: phone ? 'top' : 'bottomRight', duration: 3 }),
            () => notification.error({ title: t('sel.empty.copyFailed'), placement: phone ? 'top' : 'bottomRight' }),
          );
        }}
      >
        {t('sel.empty.copy')}
      </button>
    </div>
  );

  const body = (): ReactNode => {
    if (query.isError && !data) {
      return <FraudErrorBlock title={t('sel.error.title')} text={t('sel.error.text')} error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} testId="sellers-error" />;
    }
    if (!data) return <div className={styles.loading} role="status" aria-label={t('sel.loading')}><span /><span /><span /></div>;
    if (noSellers) return noSellersNode;
    if (phone) {
      return (
        <>
          <SellersCards rows={rows} empty={emptyNode} />
          {rows.length && total > rows.length ? (
            <div className={styles.more}>
              <button type="button" className={styles.moreButton} onClick={() => setPhoneLimit((limit) => Math.min(100, limit + PAGE_SIZE))} disabled={query.isFetching}>
                <ChevronDown aria-hidden />
                {t('sel.more', { count: Math.min(PAGE_SIZE, total - rows.length) })}
              </button>
              <p>{t('sel.shown', { shown: rows.length, total })}</p>
            </div>
          ) : null}
        </>
      );
    }
    return (
      <>
        <SellersTable rows={rows} sort={sort} tablet={tablet} empty={emptyNode} onSort={(next) => update({ saralash: next === 'leads' ? null : next })} onAction={onAction} onOpen={(row) => void navigate(sellerPath(row.id))} />
        {total ? (
          <Pager
            page={page}
            pageSize={pageSize}
            total={total}
            sizes={[10, 25]}
            onPage={(next) => update({ sahifa: next > 1 ? String(next) : null })}
            onPageSize={tablet ? undefined : (size) => update({ qatorlar: size === PAGE_SIZE ? null : String(size) })}
            totalLabel={t('sel.pager', { total })}
          />
        ) : null}
      </>
    );
  };

  const footnote = (
    <p className={styles.footnote}>
      {t('sel.foot', { range })}{' '}
      {data?.source === 'composed' ? t('sel.foot.noBalance') : t('sel.foot.balance', { time: tashkentClock(query.dataUpdatedAt || openedAt) })}
      {data?.dropped.includes('productId') ? ` ${t('sel.foot.noProduct')}` : product && data?.source === 'server' ? ` ${t('sel.foot.product')}` : ''}
      {data?.unapplied.length ? ` ${t(data.unapplied.includes('selfEmployed') ? 'sel.foot.unappliedSe' : 'sel.foot.unappliedSort')}` : ''}
      {phone ? ` ${t('sel.foot.phone')}` : ''}
    </p>
  );

  const filterCount = [se, product].filter(Boolean).length + (period.kind === 'last7' ? 0 : 1) + (sort === 'leads' ? 0 : 1);

  return (
    <div className={styles.page} data-layout={phone ? 'phone' : tablet ? 'tablet' : 'desktop'}>
      <div className={styles.top}>
        <SellersSectionTabs current="sellers" sellers={counts?.ALL ?? null} />
        {phone ? null : exportButton}
      </div>
      {phone ? <div className={styles.phoneTop}>{refresh}{exportButton}</div> : null}
      <QueueBanner />
      {countCards}
      {phone ? (
        <>
          <div className={styles.phoneFilters} role="search" aria-label={t('sel.filters')}>
            {searchBox}
            <button type="button" className={styles.filtersButton} aria-expanded={filtersOpen} onClick={() => setFiltersOpen(true)} data-testid="sellers-filters">
              <ListFilter aria-hidden />
              {t('sel.filters')}
              {filterCount ? <span className={styles.filtersCount}>{filterCount}</span> : null}
            </button>
          </div>
          {se ? (
            <div className={styles.chips}>
              <span className={styles.chip}>
                {t('sel.chip.se', { value: t(`sel.filter.se.${se}`) })}
                <button type="button" aria-label={t('sel.filter.seClear')} title={t('sel.filter.seClear')} onClick={() => update({ jshshir: null })}><X aria-hidden /></button>
              </span>
            </div>
          ) : null}
        </>
      ) : null}
      <section className={styles.panel} aria-labelledby="sellers-title" data-testid="sellers-panel">
        <div className={styles.panelHead}>
          <div className={styles.panelTitle}>
            <h2 id="sellers-title">{title}</h2>
            <p>{sub}</p>
            {notVerified ? <p className={styles.panelNote}>{notVerified}</p> : null}
          </div>
          {phone ? null : refresh}
        </div>
        {phone ? null : (
          <div className={styles.filters} role="search" aria-label={t('sel.filters')}>
            {searchBox}
            <PillSelect label={t('sel.filter.se')} value={se ?? ''} onChange={(value) => update({ jshshir: value || null })} options={seOptions} onClear={se ? () => update({ jshshir: null }) : undefined} clearLabel={t('sel.filter.seClear')} />
            <PillSelect label={t('sel.filter.product')} value={product} onChange={(value) => update({ mahsulot: value || null })} options={productOptions} onClear={product ? () => update({ mahsulot: null }) : undefined} clearLabel={t('sel.filter.productClear')} />
            {periodPill}
            {tablet ? <PillSelect label={t('sel.filter.sort')} value={sort} onChange={(value) => update({ saralash: value === 'leads' ? null : value })} options={sortOptions} /> : null}
            {filtered ? <button type="button" className={styles.ghostButton} onClick={clearFilters}>{t('sel.filter.clear')}</button> : null}
          </div>
        )}
        {data?.source === 'composed' ? (
          <p className={styles.sourceNote} data-testid="sellers-source-note"><Info aria-hidden /><span>{t('sel.source.composed')}</span></p>
        ) : null}
        {body()}
        {phone ? null : footnote}
      </section>
      {phone ? footnote : null}
      <Dialog
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title={t('sel.filters')}
        description={t('sel.filters.sub')}
        icon={<ListFilter />}
        footer={(
          <>
            <DialogCancel onClick={() => { update({ jshshir: null, mahsulot: null, saralash: null }); setPeriod({ kind: 'last7', ...presetRange('last7', today) }); }}>{t('sel.filter.clearShort')}</DialogCancel>
            <button type="button" className={styles.sheetPrimary} onClick={() => setFiltersOpen(false)}>{t('sel.filters.show', { count: total })}</button>
          </>
        )}
      >
        <SheetSelect label={t('sel.filter.se')} value={se ?? ''} options={seOptions} onChange={(value) => update({ jshshir: value || null })} />
        <SheetSelect label={t('sel.filter.product')} value={product} options={productOptions} onChange={(value) => update({ mahsulot: value || null })} />
        <div className={styles.sheetField}>
          <span className={styles.sheetLabel}>{t('sel.filter.period')}</span>
          <span className={styles.sheetPeriod}>{periodPill}</span>
          <span className={styles.visuallyHidden}>{periodLabel}</span>
        </div>
        <SheetSelect label={t('sel.filter.sort')} value={sort} options={sortOptions} onChange={(value) => update({ saralash: value === 'leads' ? null : value })} />
      </Dialog>
      <SellerDialogs state={dialog} onClose={() => setDialog(null)} returnTo="/admin/sellers" />
    </div>
  );
}

function SheetSelect({ label, value, options, onChange }: { label: string; value: string; options: readonly PillOption[]; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className={styles.sheetField}>
      <label htmlFor={id} className={styles.sheetLabel}>{label}</label>
      <span className={styles.sheetSelect}>
        <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <ChevronDown aria-hidden />
      </span>
    </div>
  );
}
