import { Calendar, ChevronDown, ChevronRight, CircleAlert, Info, ListFilter, RotateCw, ShoppingBag, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useRegionTree } from '../../../features/address/api/regionsQueries';
import { useWholesalerOrderPages, useWholesalerOrdersQuery } from '../../../features/wholesalerCabinet/api/ordersQueries';
import { orderPath } from '../../../features/wholesalerCabinet/lib/cabinetPaths';
import { httpStatus } from '../../../features/wholesalerCabinet/lib/httpStatus';
import { signedMoney } from '../../../features/wholesalerCabinet/lib/moneyView';
import { clockOrDay, inTab, localOrders, moneyCell, statusBreakdown, statusHint } from '../../../features/wholesalerCabinet/lib/ordersView';
import { periodLabel } from '../../../features/wholesalerCabinet/lib/panelStats';
import { ORDER_TABS, ORDERS_MAX_LIMIT, type OrderCounts, type OrderTab, type WholesalerOrderRow } from '../../../features/wholesalerCabinet/model/orderTypes';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { loadingCountText } from '../../../shared/lib/countText';
import { useDebouncedValue } from '../../../shared/lib/useDebouncedValue';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { Pager } from '../../../shared/ui/Pager/Pager';
import { PillSelect } from '../../../shared/ui/PillSelect/PillSelect';
import { SearchInput } from '../../../shared/ui/SearchInput/SearchInput';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import { listRange, PERIOD_KEYS, useOrderFilters, type OrderFilters, type PeriodKey } from '../model/filters';
import type { SalesState } from '../model/sales';
import styles from '../WholesalerOrdersPage.module.css';
import { OrderDrawer } from './OrderDetails';
import { OrderKpis } from './OrderKpis';

const PAGE_SIZE = 10;

interface Props {
  products: readonly { value: string; label: string }[];
  sales: SalesState;
  /** Ro'yxat javobi (bo'lim tabidagi son uchun ham). */
  onTotal: (total: number | null, failed: boolean) => void;
}

/** Ko'rsatiladigan ro'yxat: qatorlar, tanlangan yorliqdagi jami, yorliqlar soni; `complete` — yorliqdagi hamma qator qo'lda. */
interface ListView {
  rows: WholesalerOrderRow[];
  total: number;
  counts: OrderCounts;
  complete: boolean;
}

/** «bugun, 13:55» yoki «13.01, 18:40». */
function createdText(value: string, t: ReturnType<typeof useTranslation>['t']) {
  const at = Date.parse(value);
  if (Number.isNaN(at)) return t('wo.dash');
  return tashkentDate(at) === tashkentDate() ? t('wo.todayAt', { time: tashkentClock(at) }) : clockOrDay(value);
}

const rowKey = (row: WholesalerOrderRow) => `${row.orderId}:${row.productId}`;

/**
 * «Buyurtmalar» (optovik-buyurtmalar): qidiruv, Mahsulot / Viloyat / Davr, uch KPI (BE-25 sotuvidan), holat tablari,
 * jadval (planshetda «Mahsulot»siz, telefonda kartochkalar va «Yana 10 ta»), sahifalash, izoh. Qator — buyurtma ×
 * mahsulot (BE-61); bosilsa — o'ng panel (telefonda alohida sahifa). Backend qidiruv va viloyat filtrini bermaydi: ular
 * davr va mahsulot bo'yicha hamma qatorlar bitta sahifaga (100 ta) sig'sa — shu qatorlar ustida, sig'masa — izoh.
 */
export function OrdersSection({ products, sales, onTotal }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  // Telefonda buyurtma sahifasi «‹ Buyurtmalar» bilan shu filtrlarga qaytadi; qator holati — server tafsilotsiz ham.
  const linkState = (row: WholesalerOrderRow) => ({ row, from: `${location.pathname}${location.search}` });
  const phone = useMediaQuery('(max-width: 767.98px)');
  const compact = useMediaQuery('(max-width: 1023.98px)') && !phone;
  const { filters, update } = useOrderFilters();
  const [query, setQuery] = useState(filters.search);
  const search = useDebouncedValue(query.trim(), 300);
  const [phoneRows, setPhoneRows] = useState(PAGE_SIZE);
  const [sheet, setSheet] = useState<OrderFilters | null>(null);
  const [opened, setOpened] = useState<WholesalerOrderRow | null>(null);
  const regions = useRegionTree();
  const today = tashkentDate();

  useEffect(() => {
    if (search !== filters.search) update({ search });
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps

  const regionOptions = useMemo(() => (regions.data ?? []).map((region) => ({ value: region.satoCode, label: region.name })), [regions.data]);
  const regionNameOf = (code: string) => (code ? regionOptions.find((item) => item.value === code)?.label ?? null : null);
  const range = listRange(filters.period, today);
  const base = { productId: filters.productId, ...range };
  // Qidiruv yoki viloyat — backendda yo'q: davr va mahsulot bo'yicha hamma qatorlar (bitta sahifa, ≤ 100) shu yerda saralanadi.
  const local = Boolean(filters.search || filters.regionCode);
  const pageQuery = useWholesalerOrdersQuery({ ...base, status: filters.tab, page: filters.page, limit: PAGE_SIZE }, !local && !phone);
  const phoneQuery = useWholesalerOrderPages({ ...base, status: filters.tab, limit: PAGE_SIZE }, !local && phone);
  const localQuery = useWholesalerOrdersQuery({ ...base, status: 'ALL', page: 1, limit: ORDERS_MAX_LIMIT }, local);
  const active = local ? localQuery : phone ? phoneQuery : pageQuery;
  const regionName = regionNameOf(filters.regionCode);
  // Viloyat kodi ro'yxatda topilmadi (viloyatlar yuklanmadi yoki eski havola) — filtrlab bo'lmaydi.
  const regionMissing = Boolean(filters.regionCode) && !regionName && !regions.isPending;

  const filtered = useMemo(
    () => (local && localQuery.data && !(filters.regionCode && !regionName) ? localOrders(localQuery.data, { search: filters.search, regionName }) : null),
    [local, localQuery.data, filters.regionCode, filters.search, regionName],
  );
  // Davr va mahsulot bo'yicha qatorlar bitta sahifaga sig'madi yoki viloyat nomi yo'q — soxta son o'rniga izoh.
  const tooMany = local && Boolean(localQuery.data) && (regionMissing || (!filtered && !(filters.regionCode && regions.isPending)));

  const view: ListView | null = (() => {
    if (local) {
      if (!filtered) return null;
      const tabRows = filtered.rows.filter((row) => inTab(row, filters.tab));
      const rows = phone ? tabRows.slice(0, phoneRows) : tabRows.slice((filters.page - 1) * PAGE_SIZE, filters.page * PAGE_SIZE);
      return { rows, total: tabRows.length, counts: filtered.counts, complete: true };
    }
    if (phone) {
      const pages = phoneQuery.data?.pages;
      if (!pages?.length) return null;
      const rows = pages.flatMap((page) => page.items);
      const last = pages[pages.length - 1];
      return { rows, total: last.total, counts: last.counts, complete: rows.length >= last.total };
    }
    const data = pageQuery.data;
    return data ? { rows: data.items, total: data.total, counts: data.counts, complete: filters.page === 1 && data.total <= data.items.length } : null;
  })();

  const unsupported = active.isError && !view && httpStatus(active.error) === 404;
  const failed = active.isError && !view && !unsupported;
  const loading = active.isPending || (local && Boolean(filters.regionCode) && regions.isPending);
  const defaults = !filters.productId && !filters.regionCode && !filters.search;
  // Yangi optovik (holatlar 1.3): standart filtrlar bilan bo'sh — pilot boshidan ham bormi, bitta so'rov bilan.
  const everQuery = useWholesalerOrdersQuery(
    { status: 'ALL', productId: '', from: '', to: '', page: 1, limit: 1 },
    Boolean(view && view.counts.ALL === 0 && defaults),
  );
  const neverOrdered = Boolean(view && view.counts.ALL === 0 && defaults && everQuery.data?.total === 0);

  // Filtr varag'i (3.2): «102 ta buyurtmani ko'rsatish» — tanlangan filtrdagi son (viloyat yoki qidiruv — to'liq ro'yxatdan).
  const sheetRange = listRange(sheet?.period ?? filters.period, today);
  const sheetRegion = regionNameOf(sheet?.regionCode ?? '');
  const sheetLocal = Boolean(sheet && (sheet.regionCode || filters.search));
  const sheetServer = useWholesalerOrdersQuery({ status: filters.tab, productId: sheet?.productId ?? '', ...sheetRange, page: 1, limit: 1 }, sheet !== null && !sheetLocal);
  const sheetAll = useWholesalerOrdersQuery({ status: 'ALL', productId: sheet?.productId ?? '', ...sheetRange, page: 1, limit: ORDERS_MAX_LIMIT }, sheet !== null && sheetLocal);
  const sheetCount = (() => {
    if (!sheet) return null;
    if (!sheetLocal) return sheetServer.data && !sheetServer.isPlaceholderData ? sheetServer.data.total : null;
    if (!sheetAll.data || sheetAll.isPlaceholderData || (sheet.regionCode && !sheetRegion)) return null;
    const counted = localOrders(sheetAll.data, { search: filters.search, regionName: sheetRegion });
    return counted ? counted.rows.filter((row) => inTab(row, filters.tab)).length : null;
  })();

  const total = view ? view.counts.ALL : null;
  const totalFailed = (active.isError && !view) || tooMany;
  useEffect(() => {
    onTotal(total, totalFailed);
  }, [total, totalFailed, onTotal]);

  const productName = (id: string) => products.find((item) => item.value === id)?.label ?? id;
  const regionLabel = (code: string) => regionNameOf(code) ?? code;
  const periodText = (key: PeriodKey) => {
    if (key === 'all') return t('wo.all');
    const value = listRange(key, today);
    return value.from === value.to ? periodLabel(value.from, value.to).slice(-10) : periodLabel(value.from, value.to);
  };
  const tabLabel = (key: OrderTab) => t(`wo.tab.${key}`);
  const activeCount = (value: OrderFilters) => (value.productId ? 1 : 0) + (value.regionCode ? 1 : 0) + (value.period !== 'all' ? 1 : 0);
  const filtering = Boolean(filters.productId || filters.regionCode || filters.search || filters.period !== 'all');
  const clearAll = () => {
    setQuery('');
    setPhoneRows(PAGE_SIZE);
    update({ tab: 'ALL', productId: '', regionCode: '', period: 'all', search: '' });
  };
  const changeTab = (tab: OrderTab) => {
    setPhoneRows(PAGE_SIZE);
    update({ tab });
  };
  const open = (row: WholesalerOrderRow) => {
    if (phone) void navigate(orderPath(row.orderId), { state: linkState(row) });
    else setOpened(row);
  };

  const caption = [filters.productId ? productName(filters.productId) : '', filters.regionCode ? regionLabel(filters.regionCode) : '', filters.period !== 'all' ? periodText(filters.period) : ''].filter(Boolean).join(', ');

  const toolbar = (
    <div className={styles.toolbar} role="search">
      <SearchInput
        className={styles.search}
        placeholder={t(phone ? 'wo.searchShort' : 'wo.search')}
        aria-label={t('wo.searchLabel')}
        value={query}
        onValueChange={setQuery}
        allowClear
      />
      {phone ? (
        <button type="button" className={styles.filterButton} aria-haspopup="dialog" onClick={() => setSheet(filters)} data-testid="orders-filters">
          <ListFilter aria-hidden />
          {t('wo.filters')}
          {activeCount(filters) ? <span className={styles.filterCount}>{activeCount(filters)}</span> : null}
        </button>
      ) : (
        <>
          {/* Planshetda (holatlar: «Mahsulot» ustuni yo'q) ham mahsulot filtri qoladi. */}
          <PillSelect
            label={t('wo.filter.product')}
            value={filters.productId}
            onChange={(productId) => update({ productId })}
            onClear={filters.productId ? () => update({ productId: '' }) : undefined}
            clearLabel={t('wo.clearFilter', { name: t('wo.filter.product') })}
            options={[{ value: '', label: t('wo.all') }, ...products]}
          />
          <PillSelect
            label={t('wo.filter.region')}
            value={filters.regionCode}
            onChange={(regionCode) => update({ regionCode })}
            onClear={filters.regionCode ? () => update({ regionCode: '' }) : undefined}
            clearLabel={t('wo.clearFilter', { name: t('wo.filter.region') })}
            options={[{ value: '', label: t('wo.all') }, ...regionOptions]}
          />
          <PillSelect
            label={t('wo.filter.period')}
            icon={Calendar}
            value={filters.period === 'all' ? '' : filters.period}
            onChange={(value) => update({ period: (value || 'all') as PeriodKey })}
            onClear={filters.period !== 'all' ? () => update({ period: 'all' }) : undefined}
            clearLabel={t('wo.clearFilter', { name: t('wo.filter.period') })}
            options={PERIOD_KEYS.map((key) => ({ value: key === 'all' ? '' : key, label: periodText(key) }))}
          />
          <button type="button" className={styles.clearAll} onClick={clearAll} disabled={!filtering && filters.tab === 'ALL'}>
            <RotateCw aria-hidden />
            <span className={styles.clearFull}>{t('wo.clearAll')}</span>
            <span className={styles.clearShort}>{t('wo.clearShort')}</span>
          </button>
        </>
      )}
    </div>
  );

  const chips = phone && activeCount(filters) ? (
    <div className={styles.chips}>
      {filters.productId ? (
        <span className={styles.chip}>{productName(filters.productId)}<button type="button" aria-label={t('wo.removeFilter', { name: t('wo.filter.product') })} onClick={() => update({ productId: '' })}><X aria-hidden /></button></span>
      ) : null}
      {filters.regionCode ? (
        <span className={styles.chip}>{regionLabel(filters.regionCode)}<button type="button" aria-label={t('wo.removeFilter', { name: t('wo.filter.region') })} onClick={() => update({ regionCode: '' })}><X aria-hidden /></button></span>
      ) : null}
      {filters.period !== 'all' ? (
        <span className={styles.chip}>{periodText(filters.period)}<button type="button" aria-label={t('wo.removeFilter', { name: t('wo.filter.period') })} onClick={() => update({ period: 'all' })}><X aria-hidden /></button></span>
      ) : null}
    </div>
  ) : null;

  const tabs = (
    <div className={styles.tabs} role="tablist" aria-label={t('wo.tabs')}>
      {ORDER_TABS.map((key) => (
        <button key={key} type="button" role="tab" className={styles.tab} data-count aria-selected={filters.tab === key} onClick={() => changeTab(key)} data-testid={`orders-tab-${key}`}>
          {tabLabel(key)}
          <span className={styles.count}>{view ? formatMoney(view.counts[key]) : loadingCountText(null, totalFailed)}</span>
        </button>
      ))}
    </div>
  );

  const moneyView = (row: WholesalerOrderRow, phoneView = false) => {
    const cell = moneyCell(row);
    const amount = cell.amount === null ? t('wo.dash') : t('wo.sum', { amount: signedMoney(cell.amount) });
    return (
      <span className={phoneView ? styles.phoneMoney : styles.stackEnd}>
        <span className={phoneView ? undefined : styles.amount} data-empty={cell.amount === null || undefined} data-tone={cell.tone === 'danger' ? 'danger' : undefined}>{amount}</span>
        <span className={styles.money} data-tone={cell.tone}>{t(`wo.money.${cell.note}`)}</span>
      </span>
    );
  };
  const hintText = (row: WholesalerOrderRow) => {
    const hint = statusHint(row);
    return hint ? t(`wo.hint.${hint}`) : '';
  };
  const metaText = (row: WholesalerOrderRow) => t('wo.phoneMeta', { product: row.productName, count: formatMoney(row.quantity) });

  const rows = view?.rows ?? [];
  const columns = compact ? 5 : 6;
  const table = (
    <div className={cabinet.tableWrap}>
      <table className={`${cabinet.table} ${styles.table}`} aria-busy={loading || undefined} data-testid="orders-table">
        <caption className={cabinet.visuallyHidden}>{caption ? t('wo.caption', { filter: caption }) : t('wo.captionAll')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('wo.col.order')}</th>
            {compact ? null : <th scope="col">{t('wo.col.product')}</th>}
            <th scope="col">{t('wo.col.region')}</th>
            <th scope="col">{t('wo.col.status')}</th>
            <th scope="col" data-end>{t('wo.col.money')}</th>
            <th scope="col" data-end><span className={cabinet.visuallyHidden}>{t('wo.col.open')}</span></th>
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <>
              <tr><td colSpan={columns}><span className={styles.loadingRow} role="status"><span className={styles.spinner} aria-hidden />{t('wo.loading')}</span></td></tr>
              {[0, 1, 2, 3].map((index) => <tr key={index}>{[...Array(columns).keys()].map((cell) => <td key={cell}><span className={styles.bone} /></td>)}</tr>)}
            </>
          ) : rows.map((row) => (
            <tr key={rowKey(row)} className={cabinet.clickRow} onClick={() => open(row)} data-testid={`order-row-${row.orderNumber}-${row.productId}`}>
              <td>
                <Link
                  to={orderPath(row.orderId)}
                  className={styles.orderLink}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    open(row);
                  }}
                >
                  <span className={styles.number}>{row.orderNumber}</span>
                  <span className={styles.sub}>{createdText(row.createdAt, t)}</span>
                </Link>
              </td>
              {compact ? null : (
                <td>
                  <span className={styles.stack}>
                    <span>{row.productName || t('wo.dash')}</span>
                    <span className={styles.sub}>{t('wo.qty', { count: formatMoney(row.quantity) })}</span>
                  </span>
                </td>
              )}
              <td>{compact ? <span className={styles.stack}><span>{row.regionName ?? t('wo.dash')}</span><span className={styles.sub}>{metaText(row)}</span></span> : row.regionName ?? t('wo.dash')}</td>
              <td>
                <div className={styles.statusCell}>
                  <StatusBadge family="order" code={row.orderStatus} />
                  {hintText(row) ? <p>{hintText(row)}</p> : null}
                </div>
              </td>
              <td data-end>{moneyView(row)}</td>
              <td data-end data-fit>
                <button
                  type="button"
                  className={styles.chevron}
                  aria-label={t('wo.open', { number: row.orderNumber })}
                  title={t('wo.open', { number: row.orderNumber })}
                  onClick={(event) => {
                    event.stopPropagation();
                    open(row);
                  }}
                >
                  <ChevronRight aria-hidden />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const moreRows = () => {
    if (local) setPhoneRows((count) => count + PAGE_SIZE);
    else void phoneQuery.fetchNextPage();
  };
  const phoneList = (
    <div className={styles.listStack}>
      <div className={styles.phoneCard}>
        <ul className={styles.phoneList} aria-label={t('wo.captionAll')} aria-busy={loading || undefined} data-testid="orders-table">
          {loading ? (
            <li className={styles.loadingRow} role="status"><span className={styles.spinner} aria-hidden />{t('wo.loading')}</li>
          ) : rows.map((row) => (
            <li key={rowKey(row)} data-testid={`order-row-${row.orderNumber}-${row.productId}`}>
              <Link to={orderPath(row.orderId)} state={linkState(row)} className={styles.phoneItem} aria-label={t('wo.phoneOpen', { number: row.orderNumber, status: t(`status.order.${row.orderStatus}`) })}>
                <span className={styles.phoneTop}><span className={styles.phoneNumber}>{row.orderNumber}</span><StatusBadge family="order" code={row.orderStatus} /></span>
                <span className={styles.phoneName}>
                  {metaText(row)}{' '}
                  <span>· {row.regionName ?? t('wo.dash')}</span>
                </span>
                <span className={styles.phoneBottom}>
                  <span>{hintText(row) ? t('wo.phoneWhen', { created: createdText(row.createdAt, t), hint: hintText(row) }) : createdText(row.createdAt, t)}</span>
                  {moneyView(row, true)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      {loading || !view || view.total <= rows.length ? null : (
        <div className={styles.phoneMore}>
          <button type="button" className={cabinet.button} onClick={moreRows} disabled={active.isFetching}>
            <ChevronDown aria-hidden />{t('wo.more', { count: Math.min(PAGE_SIZE, view.total - rows.length) })}
          </button>
          <p role="status">{t('wo.shown', { shown: rows.length, total: view.total })}</p>
        </div>
      )}
    </div>
  );

  const emptyState = (value: ListView) => {
    if (neverOrdered) {
      return (
        <div className={styles.empty} data-testid="orders-empty">
          <span className={styles.emptyIcon} aria-hidden><ShoppingBag /></span>
          <h3>{t('wo.empty')}</h3>
          <p>{t('wo.emptyText')}</p>
          <Link to="/wholesaler/products" className={cabinet.button}>{t('wo.emptyAction')}</Link>
        </div>
      );
    }
    const described = [filters.productId ? productName(filters.productId) : '', filters.regionCode ? regionLabel(filters.regionCode) : '', filters.tab !== 'ALL' ? tabLabel(filters.tab) : ''].filter(Boolean).join(' · ');
    const other = filters.tab !== 'ALL' && value.counts.ALL > 0
      ? ORDER_TABS.filter((key) => key !== 'ALL' && key !== filters.tab).sort((a, b) => value.counts[b] - value.counts[a])[0]
      : null;
    return (
      <div className={styles.empty} aria-live="polite" data-testid="orders-empty-filter">
        <h3>{t('wo.emptyFilter')}</h3>
        <p>
          {described ? t('wo.emptyFilterText', { filter: described }) : null}
          {other && value.counts[other] > 0 ? ` ${t('wo.emptyFilterOther', { count: value.counts[other], tab: tabLabel(other) })}` : null}
        </p>
        <button type="button" className={cabinet.smallButton} onClick={clearAll}>{t('wo.clearAll')}</button>
      </div>
    );
  };

  // «Mijoz olmadi» / «Mijoz qaytardi» izohi (holatlar 1.5): jami va aniq holatlar — tarkib faqat hamma qator qo'lda bo'lsa.
  const statusName = (code: WholesalerOrderRow['orderStatus']) => {
    const label = t(`status.order.${code}`);
    return label.charAt(0).toLocaleLowerCase('uz') + label.slice(1);
  };
  const returnFoot = view && (filters.tab === 'REFUSED' || filters.tab === 'RETURNED') && rows.length > 0 ? (
    <p className={styles.foot} data-testid="orders-return-foot">
      {t('wo.returnFoot', { tab: tabLabel(filters.tab), total: formatMoney(view.total) })}
      {view.complete && view.total === rows.length ? `: ${statusBreakdown(rows).map(([code, count]) => `${statusName(code)} ${formatMoney(count)}`).join(' · ')}.` : '.'}
      {view.total > rows.length && filters.page === 1 ? ` ${t('wo.returnFootLast', { count: rows.length })}` : ''}
    </p>
  ) : null;

  const listBody = () => {
    if (unsupported) {
      return (
        <div className={cabinet.banner} data-tone="info" role="status" data-testid="orders-unsupported">
          <div className={cabinet.bannerBody}>
            <ShoppingBag aria-hidden />
            <div>
              <p className={cabinet.bannerTitle}>{t('wo.unsupported')}</p>
              <p className={cabinet.bannerText}>{t('wo.unsupportedText')}</p>
            </div>
          </div>
        </div>
      );
    }
    if (tooMany) {
      return (
        <div className={cabinet.banner} data-tone="info" role="status" data-testid="orders-local-limit">
          <div className={cabinet.bannerBody}>
            <Info aria-hidden />
            <div>
              <p className={cabinet.bannerTitle}>{regionMissing ? t('wo.local.regions') : t('wo.local.title')}</p>
              <p className={cabinet.bannerText}>{regionMissing ? t('wo.local.regionsText') : t('wo.local.text', { total: formatMoney(localQuery.data?.total ?? 0), limit: ORDERS_MAX_LIMIT })}</p>
            </div>
          </div>
        </div>
      );
    }
    if (failed) {
      return (
        <div className={styles.empty} role="alert" data-testid="orders-error">
          <span className={styles.emptyIcon} data-tone="danger" aria-hidden><CircleAlert /></span>
          <h3>{t('wo.error')}</h3>
          <p>{t('wo.errorText')}</p>
          <button type="button" className={cabinet.smallButton} onClick={() => void active.refetch()}><RotateCw aria-hidden />{t('common.retry')}</button>
        </div>
      );
    }
    if (view && !loading && rows.length === 0) return emptyState(view);
    return (
      <>
        {phone ? phoneList : table}
        {returnFoot}
        {!phone && !loading && view && rows.length > 0 && view.total > PAGE_SIZE ? (
          <div className={styles.pager}>
            <Pager page={filters.page} pageSize={PAGE_SIZE} total={view.total} onPage={(page) => update({ page })} totalLabel={t('wo.pagerTotal', { total: formatMoney(view.total) })} />
          </div>
        ) : null}
        {!phone && !loading && view && rows.length > 0 && view.total <= PAGE_SIZE ? (
          <p className={styles.foot}><strong>{`1–${rows.length}`}</strong> {t('wo.pagerTotal', { total: formatMoney(view.total) })}</p>
        ) : null}
      </>
    );
  };

  return (
    <>
      {toolbar}
      {chips}
      <OrderKpis sales={sales} regionActive={Boolean(filters.regionCode)} />
      {tabs}
      {phone && !unsupported && !failed && !tooMany && !(view && rows.length === 0) ? listBody() : <div className={styles.tableCard} data-testid="orders-card">{listBody()}</div>}
      <p className={styles.note}>{t('wo.note')}</p>

      <OrderDrawer row={opened} onClose={() => setOpened(null)} />

      <Dialog
        open={sheet !== null}
        title={t('wo.filters')}
        icon={<ListFilter size={20} />}
        width={440}
        onClose={() => setSheet(null)}
        testId="orders-filter-sheet"
        footer={
          <>
            <DialogCancel onClick={() => setSheet({ ...filters, productId: '', regionCode: '', period: 'all' })}>{t('wo.clearShort')}</DialogCancel>
            <DialogPrimary
              shortcut={false}
              onClick={() => {
                if (sheet) {
                  setPhoneRows(PAGE_SIZE);
                  update({ productId: sheet.productId, regionCode: sheet.regionCode, period: sheet.period });
                }
                setSheet(null);
              }}
            >
              {sheetCount === null ? t('wo.sheet.applyAny') : t('wo.sheet.apply', { count: formatMoney(sheetCount) })}
            </DialogPrimary>
          </>
        }
      >
        {sheet ? (
          <div className={styles.sheet}>
            <div className={styles.sheetField}>
              <label htmlFor="orders-filter-product">{t('wo.filter.product')}</label>
              <div className={styles.sheetControl}>
                <select id="orders-filter-product" value={sheet.productId} onChange={(event) => setSheet({ ...sheet, productId: event.target.value })}>
                  <option value="">{t('wo.all')}</option>
                  {products.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
                <ChevronDown aria-hidden />
              </div>
            </div>
            <div className={styles.sheetField}>
              <label htmlFor="orders-filter-region">{t('wo.filter.region')}</label>
              <div className={styles.sheetControl}>
                <select id="orders-filter-region" value={sheet.regionCode} onChange={(event) => setSheet({ ...sheet, regionCode: event.target.value })}>
                  <option value="">{t('wo.all')}</option>
                  {regionOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
                <ChevronDown aria-hidden />
              </div>
            </div>
            <div className={styles.sheetField}>
              <label htmlFor="orders-filter-period">{t('wo.filter.period')}</label>
              <div className={styles.sheetControl}>
                <select id="orders-filter-period" value={sheet.period} onChange={(event) => setSheet({ ...sheet, period: event.target.value as PeriodKey })}>
                  {PERIOD_KEYS.map((key) => <option key={key} value={key}>{periodText(key)}</option>)}
                </select>
                <ChevronDown aria-hidden />
              </div>
            </div>
          </div>
        ) : null}
      </Dialog>
    </>
  );
}
