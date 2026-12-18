import { ChevronDown, CircleCheck, Clock, ListFilter, PackageX, Plus, RotateCcw, Search, X } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useLeadFilterOptionsQuery } from '../../features/adminLeads/api/adminLeadsQueries';
import { LEAD_PERIODS, leadPeriodRange, leadPeriodText, parseLeadPeriod, type LeadPeriod } from '../../features/adminLeads/lib/leadRows';
import { useOrdersQuery } from '../../features/orders/api/ordersQueries';
import { orderNumber } from '../../features/orders/lib/orderView';
import type { OrderListItem, OrderListQuery, OrderStatus } from '../../features/orders/model/orderTypes';
import { OrderRowMenu } from '../../features/orders/ui/OrderRowMenu';
import { useReturnParcelsQuery } from '../../features/returns/api/returnsQueries';
import type { ReturnParcel } from '../../features/returns/model/returnTypes';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { countText, UNKNOWN_COUNT } from '../../shared/lib/countText';
import { dayTime, shortTime } from '../../shared/lib/dayTime';
import { tashkentClock } from '../../shared/lib/tashkentTime';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { useNow } from '../../shared/lib/useNow';
import { Badge } from '../../shared/ui/Badge/Badge';
import { Dialog, DialogCancel } from '../../shared/ui/Dialog/Dialog';
import { LoadError } from '../../shared/ui/LoadError/LoadError';
import { PageActionBar } from '../../shared/ui/PageActionBar/PageActionBar';
import { Pager } from '../../shared/ui/Pager/Pager';
import { PAGE_SIZES } from '../../shared/ui/Pager/pagerItems';
import { PillSelect, type PillOption } from '../../shared/ui/PillSelect/PillSelect';
import { StatusBadge } from '../../shared/ui/StatusBadge/StatusBadge';
import ordersStyles from '../AdminOrdersPage/AdminOrdersPage.module.css';
import list from '../../features/orders/ui/OrderList.module.css';
import shared from '../WarehousePickingPage/WarehousePickingPage.module.css';
import { RecordReturnDialog } from './RecordReturnDialog';
import styles from './AdminReturnsPage.module.css';

/** Ombor ro'yxati va admin ro'yxati bir buyurtmani prefiksli yoki prefikssiz ID bilan berishi mumkin («O-1044» / «1044»). */
const orderKey = (id: string) => id.replace(/^[A-Z]+-/i, '');
const STATUSES = ['REFUSED', 'RETURNING', 'RETURNED_GRADED', 'RETURN_REQUESTED'] as const satisfies readonly OrderStatus[];
type ReturnStatus = (typeof STATUSES)[number];
type Tab = 'ALL' | ReturnStatus;
/** Har holatdan 100 tagacha (backend ro'yxatida bitta `status` filtri): «Hammasi» — to'rttasi birlashtiriladi. */
const LIMIT = 100;
const FILTER_KEYS = ['q', 'product', 'affiliate', 'period'] as const;

const parseTab = (value: string | null): Tab => ((STATUSES as readonly string[]).includes(value ?? '') ? (value as ReturnStatus) : 'ALL');
const PHONE_STEP = 10;
const timeOf = (order: OrderListItem) => Date.parse(order.statusAt ?? order.createdAt) || 0;

/**
 * «Rad va qaytarishlar» (FE-18, admin-qaytarishlar): rad etilgan, qaytayotgan, qaytib kelgan va qaytarish so'ralgan
 * buyurtmalar. Real BE-18 `GET /admin/orders?status=…` (har holat alohida) + BE-17 `GET /warehouse/returns` (omborga
 * kelgan, saralanmagan). «So'rovni qayd etish» — faqat «Yetkazildi» buyurtma, karta oynasi (BE-44).
 */
export default function AdminReturnsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const now = useNow();
  const searchId = useId();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const term = useDebouncedValue(search.trim(), 300);
  const [recordOpen, setRecordOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Telefon: «Yana 10 ta buyurtma» (admin-qaytarishlar.mobil).
  const [phoneLimit, setPhoneLimit] = useState(PHONE_STEP);
  const tab = parseTab(params.get('status'));
  const productId = params.get('product') ?? '';
  const affiliateId = params.get('affiliate') ?? '';
  const period = parseLeadPeriod(params.get('period'));
  const page = Math.max(1, Number(params.get('page')) || 1);
  const size = (PAGE_SIZES as readonly number[]).includes(Number(params.get('size'))) ? Number(params.get('size')) : PAGE_SIZES[0];

  const range = period ? leadPeriodRange(period) : null;
  const base: OrderListQuery = {
    ...(term ? { search: term } : {}),
    ...(productId ? { productId } : {}),
    ...(affiliateId ? { affiliateId } : {}),
    ...(range ? { from: range.from, to: range.to } : {}),
    sort: '-statusAt',
    page: 1,
    limit: LIMIT,
  };
  const refused = useOrdersQuery('ADMIN', { ...base, status: 'REFUSED' });
  const returning = useOrdersQuery('ADMIN', { ...base, status: 'RETURNING' });
  const graded = useOrdersQuery('ADMIN', { ...base, status: 'RETURNED_GRADED' });
  const requested = useOrdersQuery('ADMIN', { ...base, status: 'RETURN_REQUESTED' });
  const totalsQuery = useOrdersQuery('ADMIN', { page: 1, limit: 1 });
  const parcelsQuery = useReturnParcelsQuery();
  const options = useLeadFilterOptionsQuery(true);
  const queries = { REFUSED: refused, RETURNING: returning, RETURNED_GRADED: graded, RETURN_REQUESTED: requested };

  const all = useMemo(
    () => [refused.data, returning.data, graded.data, requested.data].flatMap((data) => data?.items ?? []).sort((a, b) => timeOf(b) - timeOf(a)),
    [refused.data, returning.data, graded.data, requested.data],
  );
  const parcels = useMemo(() => new Map((parcelsQuery.data ?? []).map((parcel) => [orderKey(parcel.orderId), parcel])), [parcelsQuery.data]);
  // So'rovi kelmagan tab soni noma'lum (`null` → «—»), «0» emas; «Hammasi» — hamma tab soni ma'lum bo'lsa.
  const counts: Record<Tab, number | null> = {
    REFUSED: refused.data?.total ?? null,
    RETURNING: returning.data?.total ?? null,
    RETURNED_GRADED: graded.data?.total ?? null,
    RETURN_REQUESTED: requested.data?.total ?? null,
    ALL: null,
  };
  counts.ALL = STATUSES.reduce<number | null>((sum, status) => {
    const value = counts[status];
    return sum === null || value === null ? null : sum + value;
  }, 0);
  const rows = tab === 'ALL' ? all : all.filter((order) => order.status === tab);
  const shown = phone ? rows.slice(0, phoneLimit) : rows.slice((page - 1) * size, page * size);
  const loading = STATUSES.some((status) => queries[status].isPending);
  const failed = STATUSES.find((status) => queries[status].isError && !queries[status].data);
  const updatedAt = Math.max(...STATUSES.map((status) => queries[status].dataUpdatedAt));

  const update = (patch: Record<string, string | undefined>, keepPage = false) => {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!keepPage) {
      next.delete('page');
      setPhoneLimit(PHONE_STEP);
    }
    setParams(next, { replace: true });
  };
  const resetFilters = () => {
    setSearch('');
    update(Object.fromEntries(FILTER_KEYS.map((key) => [key, undefined])));
  };
  const hrefOf = (order: Pick<OrderListItem, 'id'>) => `/admin/orders/${encodeURIComponent(order.id)}`;

  // ── Filtrlar ──
  const allLabel = t('al.filter.all');
  const optionsOf = (items: Array<{ id: string; name: string }> | undefined): PillOption[] => [{ value: '', label: allLabel }, ...(items ?? []).map((item) => ({ value: item.id, label: item.name }))];
  const periodLabel = (value: LeadPeriod) => t(`al.period.${value}`, { range: leadPeriodText(value, now) });
  const filters = [
    { key: 'product', label: t('ord.filter.product'), value: productId, options: optionsOf(options.data?.products) },
    { key: 'affiliate', label: t('arq.filter.affiliate'), value: affiliateId, options: optionsOf(options.data?.affiliates) },
    { key: 'period', label: t('ord.filter.period'), value: period ?? '', options: [{ value: '', label: t('al.period.all') }, ...LEAD_PERIODS.map((value) => ({ value, label: periodLabel(value) }))] },
  ];
  const active = filters.filter((item) => item.value);
  const chipOf = (item: (typeof filters)[number]) => (item.key === 'period' && period ? leadPeriodText(period, now) : item.options.find((option) => option.value === item.value)?.label ?? item.value);
  const filtered = Boolean(term) || active.length > 0;

  // ── Qator matnlari ──
  const what = (order: OrderListItem, parcel: ReturnParcel | undefined) => {
    const at = order.statusAt ?? order.createdAt;
    if (order.status === 'RETURN_REQUESTED') return { title: t('arq.what.after'), sub: t('arq.what.afterSub', { time: shortTime(at, now) }) };
    const sub = order.status === 'REFUSED' ? dayTime(at, t, now, true)
      : order.status === 'RETURNING' ? (parcel?.arrived && parcel.arrivedAt ? t('arq.what.brought', { time: tashkentClock(Date.parse(parcel.arrivedAt)) }) : t('arq.what.bringing'))
        : t('arq.what.returned');
    return { title: t('arq.what.refused'), sub };
  };
  const goods = (order: OrderListItem, parcel: ReturnParcel | undefined) => {
    if (order.status === 'RETURN_REQUESTED') return <span className={shared.muted}>{t('arq.goods.customer')}</span>;
    if (order.status === 'RETURNED_GRADED') return <span className={list.statusStack}><Badge tone="success" icon={CircleCheck}>{t('arq.goods.graded')}</Badge><span>{order.statusDetail ?? t('arq.goods.gradedSub')}</span></span>;
    if (order.status === 'RETURNING' && parcel?.arrived) {
      return <span className={list.statusStack}><Badge tone="warning" icon={Clock}>{t('arq.goods.unsorted')}</Badge><span>{[t('arq.goods.inWarehouse'), parcel.receiptId].filter(Boolean).join(' · ')}</span></span>;
    }
    return <span className={shared.muted}>{t('arq.goods.elchi')}</span>;
  };
  const statusSub = (order: OrderListItem) => [order.statusAt ? shortTime(order.statusAt, now) : null, order.statusDetail].filter(Boolean).join(' · ');

  // ── Ko'rsatkichlar ──
  const arrived = (parcelsQuery.data ?? []).filter((parcel) => parcel.arrived);
  const atCourier = (parcelsQuery.data ?? []).filter((parcel) => !parcel.arrived);
  // Posilkalar ro'yxati kelmagan bo'lsa plitkadagi son noma'lum.
  const parcelsKnown = parcelsQuery.data !== undefined;
  const caption = t('arq.caption', { count: rows.length });

  const tabs = (
    <div className={`${shared.pills} ${styles.tabs}`} role="tablist" aria-label={t('arq.tabs')}>
      {(['ALL', ...STATUSES] as const).map((key) => (
        <button key={key} type="button" role="tab" className={shared.pill} aria-selected={tab === key} onClick={() => update({ status: key === 'ALL' ? undefined : key })} data-testid={`returns-tab-${key}`}>
          {t(`arq.tab.${key}`)}
          <span className={shared.pillCount}>{loading ? '…' : countText(counts[key])}</span>
        </button>
      ))}
    </div>
  );

  const emptyText = filtered ? { title: t('ord.empty.filteredTitle'), text: t('ord.empty.filteredText') } : { title: t('arq.empty.title'), text: t('arq.empty.text') };
  const empty = (
    <div className={ordersStyles.message} data-testid="returns-admin-empty">
      <span className={ordersStyles.messageIcon} aria-hidden>{filtered ? <Search /> : <PackageX />}</span>
      <span className={ordersStyles.messageText}><span>{emptyText.title}</span><span>{emptyText.text}</span></span>
      {filtered ? <button type="button" className={ordersStyles.secondarySmall} onClick={resetFilters}><RotateCcw aria-hidden />{t('al.filtersReset')}</button> : <Link to="/admin/orders" className={ordersStyles.secondarySmall}>{t('arq.empty.toOrders')}</Link>}
    </div>
  );
  const recordButton = (
    <button type="button" className={`${shared.primary} ${phone ? styles.grow : ''}`} onClick={() => setRecordOpen(true)} data-testid="returns-record">
      <Plus aria-hidden />{t('arq.record')}
    </button>
  );

  return (
    <div className={ordersStyles.page} data-testid="admin-returns-page">
      <div className={ordersStyles.toolbar}>
        <div className={ordersStyles.sections} role="tablist" aria-label={t('ord.sections')}>
          <button type="button" role="tab" className={ordersStyles.sectionTab} aria-selected={false} onClick={() => void navigate('/admin/orders')}>
            {t('ord.section.orders')}
            {totalsQuery.data ? <span className={ordersStyles.count}>{totalsQuery.data.counts?.ALL ?? totalsQuery.data.total}</span> : null}
          </button>
          <button type="button" role="tab" className={ordersStyles.sectionTab} aria-selected>
            {t('ord.section.returns')}
            {loading ? null : <span className={ordersStyles.count}>{countText(counts.ALL)}</span>}
          </button>
        </div>
        {phone || tab !== 'RETURN_REQUESTED' ? null : recordButton}
      </div>

      <div className={styles.tiles}>
        <div className={styles.tile} data-testid="returns-tile-unsorted">
          <span>{t('arq.tile.unsorted')}</span>
          <span>{parcelsKnown ? arrived.length : UNKNOWN_COUNT}<span>{t('arq.tile.parcels')}</span></span>
          <span>{!parcelsKnown ? UNKNOWN_COUNT : arrived.length ? t('arq.tile.unsortedSub', { time: arrived.map((parcel) => tashkentClock(Date.parse(parcel.arrivedAt ?? parcel.updatedAt))).sort().slice(-1)[0] ?? '—' }) : t('arq.tile.unsortedNone')}</span>
        </div>
        <div className={styles.tile} data-testid="returns-tile-courier">
          <span>{t('arq.tile.courier')}</span>
          <span>{parcelsKnown ? atCourier.length : UNKNOWN_COUNT}<span>{t('arq.tile.parcels')}</span></span>
          <span>{t('arq.tile.courierSub')}</span>
        </div>
        <div className={styles.tile} data-testid="returns-tile-requests">
          <span>{t('arq.tile.requests')}</span>
          <span>{countText(counts.RETURN_REQUESTED)}</span>
          <span>{t('arq.tile.requestsSub')}</span>
        </div>
      </div>

      <section className={ordersStyles.card} aria-label={caption}>
        {tabs}
        <div className={ordersStyles.filters} role="search" aria-label={t('ord.filters')}>
          <span className={ordersStyles.search}>
            <Search aria-hidden />
            <label htmlFor={searchId} className={ordersStyles.visuallyHidden}>{t('ord.search')}</label>
            <input id={searchId} type="search" value={search} placeholder={t('arq.search')} onChange={(event) => { setSearch(event.target.value); update({ q: event.target.value.trim() || undefined }); }} />
          </span>
          {phone ? null : filters.map((item) => (
            <PillSelect
              key={item.key}
              className={ordersStyles.pill}
              label={item.label}
              value={item.value}
              options={item.options}
              onChange={(value) => update({ [item.key]: value || undefined })}
              onClear={() => update({ [item.key]: undefined })}
              clearLabel={t('al.filter.clear', { name: item.label })}
            />
          ))}
          {phone ? (
            <div className={ordersStyles.chips}>
              <button type="button" className={ordersStyles.filtersButton} aria-expanded={filtersOpen} onClick={() => setFiltersOpen(true)}>
                <ListFilter aria-hidden />
                {t('al.filtersButton')}
                {active.length ? <span className={ordersStyles.badge}>{active.length}</span> : null}
              </button>
              {active.map((item) => (
                <span key={item.key} className={ordersStyles.chip}>
                  {chipOf(item)}
                  <button type="button" aria-label={t('al.filter.remove', { name: item.label })} onClick={() => update({ [item.key]: undefined })}><X aria-hidden /></button>
                </span>
              ))}
            </div>
          ) : (
            <span className={ordersStyles.filtersEnd}>
              <button type="button" className={ordersStyles.ghost} onClick={resetFilters} disabled={!filtered}><RotateCcw aria-hidden />{t('al.filtersReset')}</button>
            </span>
          )}
        </div>

        {failed ? <LoadError variant="row" error={queries[failed].error} onRetry={() => STATUSES.forEach((status) => void queries[status].refetch())} title={t('al.loadError')} /> : loading ? (
          <p className={ordersStyles.loading} role="status"><span aria-hidden />{t('al.loading')}</p>
        ) : !rows.length ? empty : phone ? (
          <div>
            <ul className={styles.cards} aria-label={caption}>
              {shown.map((order) => {
                const parcel = parcels.get(orderKey(order.id));
                const info = what(order, parcel);
                return (
                  <li key={order.id} data-testid="returns-admin-row">
                    <Link to={hrefOf(order)} className={styles.cardLink}>
                      <span className={styles.cardTop}><span>{orderNumber(order)}</span><StatusBadge family="order" code={order.status} /></span>
                      <span className={styles.cardName}>{[order.buyerName, order.regionName].filter(Boolean).join(' · ')}</span>
                      <span className={styles.cardMeta}>{info.title} · {info.sub}</span>
                      <span className={styles.cardGoods}>{goods(order, parcel)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className={styles.more}>
              {shown.length < rows.length ? (
                <button type="button" className={list.secondary} onClick={() => setPhoneLimit((limit) => limit + PHONE_STEP)}>
                  <ChevronDown aria-hidden />{t('ord.more', { count: Math.min(PHONE_STEP, rows.length - shown.length) })}
                </button>
              ) : null}
              <p role="status">{t(shown.length < rows.length ? 'ord.shown' : 'ord.shownAll', { shown: shown.length, total: rows.length })}</p>
            </div>
          </div>
        ) : (
          <div className={list.tableScroll}>
            <table className={`${list.table} ${styles.table}`}>
              <caption className={list.visuallyHidden}>{caption}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('arq.col.order')}</th>
                  <th scope="col" data-wide>{t('arq.col.stream')}</th>
                  <th scope="col">{t('arq.col.what')}</th>
                  <th scope="col">{t('arq.col.status')}</th>
                  <th scope="col">{t('arq.col.goods')}</th>
                  <th scope="col" className={list.actions}><span className={list.visuallyHidden}>{t('ord.col.actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((order) => {
                  const parcel = parcels.get(orderKey(order.id));
                  const info = what(order, parcel);
                  return (
                    <tr key={order.id} data-testid="returns-admin-row" data-status={order.status}>
                      <td className={list.orderCell}>
                        <Link to={hrefOf(order)} className={list.orderLink}>{orderNumber(order)}</Link>
                        <span className={list.cellNote}>{order.buyerName}{order.regionName ? <span data-wide> · {order.regionName}</span> : null}</span>
                      </td>
                      <td data-wide>
                        <span className={list.stream}>
                          {order.streamCode ? <span className={list.code}>{order.streamCode}</span> : null}
                          <span>{order.affiliateName ?? '—'}</span>
                        </span>
                      </td>
                      <td><span className={styles.stack}><span>{info.title}</span><span>{info.sub}</span></span></td>
                      <td className={list.statusCell}>
                        <span className={list.statusStack}><StatusBadge family="order" code={order.status} /><span>{statusSub(order)}</span></span>
                      </td>
                      <td className={list.statusCell}>{goods(order, parcel)}</td>
                      <td className={list.actions}>
                        <OrderRowMenu order={order} actions={['open', 'lead']} onAction={(action) => (action === 'lead' && order.leadId ? void navigate(`/admin/leads/${encodeURIComponent(order.leadId)}`) : void navigate(hrefOf(order)))} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!phone && rows.length ? (
          <Pager page={page} pageSize={size} total={rows.length} totalLabel={t('arq.pagerTotal', { total: rows.length })} onPage={(next) => update({ page: next > 1 ? String(next) : undefined }, true)} onPageSize={(next) => update({ size: next === PAGE_SIZES[0] ? undefined : String(next) })} />
        ) : null}
        <p className={styles.updated}>{t('arq.updated', { time: updatedAt > 0 ? tashkentClock(updatedAt) : '—' })}{(counts.ALL ?? 0) >= LIMIT ? ` ${t('arq.limit', { count: LIMIT })}` : ''}</p>
      </section>

      <div className={styles.flows}>
        <Flow title={t('arq.flow.refused')} sub={t('arq.flow.refusedSub')} steps={[1, 2, 3, 4].map((step) => ({ title: t(`arq.flow.refused${step}` as 'arq.flow.refused1'), text: t(`arq.flow.refused${step}Text` as 'arq.flow.refused1Text') }))} />
        <Flow title={t('arq.flow.after')} sub={t('arq.flow.afterSub')} steps={[1, 2, 3, 4].map((step) => ({ title: t(`arq.flow.after${step}` as 'arq.flow.after1'), text: t(`arq.flow.after${step}Text` as 'arq.flow.after1Text') }))} />
      </div>

      {phone && tab === 'RETURN_REQUESTED' ? <PageActionBar>{recordButton}</PageActionBar> : null}
      {filtersOpen ? (
        <Dialog
          open
          title={t('al.filtersButton')}
          icon={<ListFilter />}
          onClose={() => setFiltersOpen(false)}
          footer={(
            <>
              <DialogCancel onClick={() => update(Object.fromEntries(filters.map((item) => [item.key, undefined])))}>{t('al.reset')}</DialogCancel>
              <button type="button" className={ordersStyles.barPrimary} onClick={() => setFiltersOpen(false)}>{t('ord.filtersApply', { count: rows.length })}</button>
            </>
          )}
        >
          {filters.map((item) => (
            <SheetSelect key={item.key} label={item.label} value={item.value} options={item.options} onChange={(value) => update({ [item.key]: value || undefined })} />
          ))}
        </Dialog>
      ) : null}
      {recordOpen ? <RecordReturnDialog onClose={() => setRecordOpen(false)} onPick={(order) => { setRecordOpen(false); void navigate(`${hrefOf(order)}?return=1`); }} /> : null}
    </div>
  );
}

function Flow({ title, sub, steps }: { title: string; sub: string; steps: Array<{ title: string; text: string }> }) {
  return (
    <section className={styles.flow}>
      <div>
        <h2>{title}</h2>
        <span>{sub}</span>
      </div>
      <ol>
        {steps.map((step, index) => (
          <li key={step.title}>
            <span aria-hidden>{index + 1}</span>
            <span><strong>{step.title}</strong><span>{step.text}</span></span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Telefondagi filtr oynasi maydoni (admin-buyurtmalar.mobil naqshi). */
function SheetSelect({ label, value, options, onChange }: { label: string; value: string; options: readonly PillOption[]; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className={ordersStyles.sheetField}>
      <label htmlFor={id}>{label}</label>
      <span className={ordersStyles.sheetSelect}>
        <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <ChevronDown aria-hidden />
      </span>
    </div>
  );
}
