import { Dropdown } from 'antd';
import { Calendar, ChevronRight, Ellipsis, ExternalLink, FileText, Inbox, PackageX, RefreshCw, Search, Send, SlidersHorizontal, TriangleAlert, Webhook, CircleCheck, CircleX, Clock3 } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAdminProductsQuery } from '../../../features/adminProducts/api/adminProductsQueries';
import { useRegionTree } from '../../../features/address/api/regionsQueries';
import { useOrderParcels, useShipmentPages, useShipmentsQuery } from '../../../features/adminIntegrations/api/integrationQueries';
import { canRefresh, canResend, collectNote, errorParts, PAGE_SIZE, queueRow, tabQuery, type QueueRowState } from '../../../features/adminIntegrations/lib/integrationView';
import type { AdminShipment, HandoverActRow, OrderParcelInfo, ParcelTab, ShipmentPage } from '../../../features/adminIntegrations/model/integrationTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { countText } from '../../../shared/lib/countText';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { shortTime } from '../../../shared/lib/dayTime';
import { addDays, tashkentDate, tashkentDay } from '../../../shared/lib/tashkentTime';
import { useDebouncedValue } from '../../../shared/lib/useDebouncedValue';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { Pager } from '../../../shared/ui/Pager/Pager';
import { PillSelect, type PillOption } from '../../../shared/ui/PillSelect/PillSelect';
import rowMenu from '../../../shared/ui/RowMenu/RowMenu.module.css';
import styles from '../AdminIntegrationsPage.module.css';
import { money } from './labels';
import { CardHead, ElchiChip, EmptyBlock, OrderBadge, OrderLink, RowsSkeleton, type T } from './parts';

export type ParcelAction = 'refresh' | 'webhooks' | 'order' | 'act' | 'resend';

export interface ParcelFilters {
  tab: ParcelTab;
  q: string;
  product: string;
  region: string;
  act: string;
  period: string;
  page: number;
}

interface ParcelsSectionProps {
  phone: boolean;
  now: number;
  filters: ParcelFilters;
  onFilters: (patch: Partial<ParcelFilters>) => void;
  queueTotal: number | undefined;
  acts: HandoverActRow[] | null | undefined;
  onAction: (action: ParcelAction, row: AdminShipment, info: OrderParcelInfo | null) => void;
}

const TABS: readonly ParcelTab[] = ['elchi', 'delivered', 'problem', 'queue', 'all'];
const PERIODS = ['', 'today', 'yesterday', 'week', 'month'] as const;

function periodRange(period: string, today: string): { handedFrom?: string; handedTo?: string } {
  switch (period) {
    case 'today':
      return { handedFrom: today, handedTo: today };
    case 'yesterday':
      return { handedFrom: addDays(today, -1), handedTo: addDays(today, -1) };
    case 'week':
      return { handedFrom: addDays(today, -6), handedTo: today };
    case 'month':
      return { handedFrom: addDays(today, -29), handedTo: today };
    default:
      return {};
  }
}

const tabCount = (tab: ParcelTab, page: ShipmentPage | undefined, queueTotal: number | undefined): number | null => {
  const counts = page?.counts;
  if (counts) return { elchi: counts.atElchi, delivered: counts.delivered, problem: counts.problem, queue: counts.queue, all: counts.all }[tab];
  return tab === 'queue' ? queueTotal ?? null : null;
};

/** Navbat qatori holati belgisi: «Navbatda» / «Xato» / «Yaratildi». */
function QueueBadge({ state, t }: { state: QueueRowState; t: T }) {
  if (state === 'failed') return <Badge tone="danger" icon={CircleX}>{t('itg.queueState.failed')}</Badge>;
  if (state === 'created') return <Badge tone="success" icon={CircleCheck}>{t('itg.queueState.created')}</Badge>;
  return <Badge tone="warning" icon={Clock3}>{t('itg.queueState.queued')}</Badge>;
}

/** «vaqt tugadi (15 s)» · «503» · «400 Manzil topilmadi»; backend matni o'zgarmasdan (sirsiz). */
function lastAnswer(view: ReturnType<typeof queueRow>, t: T): string | null {
  const parts = errorParts(view.error);
  if (view.code === 'TIMEOUT') return parts?.text ?? t('itg.queue.timeout');
  if (view.code && parts) return `${view.code} · ${parts.text}`;
  if (view.code) return view.code;
  if (!parts) return null;
  if (!parts.code) return parts.text;
  // Backend sababi (ELCHI_REJECTED, INVALID_EVENT) — o'qiladigan nom; noma'lum kod o'zgarmasdan.
  const reason = t(`itg.reason.${parts.code}` as TranslationKey);
  return `${reason || parts.code}: ${parts.text}`;
}

function RowMenu({ row, view, t, onAction }: { row: AdminShipment; view: ReturnType<typeof queueRow>; t: T; onAction: (action: ParcelAction) => void }) {
  const [open, setOpen] = useState(false);
  const label = t('itg.row.actions', { order: leadNumber(row.salesOrderId) });
  const resendable = canResend(view.state, row.orderStatus);
  const items = [
    { key: 'refresh', icon: <RefreshCw aria-hidden />, label: t('itg.action.refresh'), disabled: !canRefresh(row) },
    { key: 'webhooks', icon: <Webhook aria-hidden />, label: t('itg.action.webhooks') },
    { key: 'order', icon: <Inbox aria-hidden />, label: t('itg.action.order') },
    ...(row.act ? [{ key: 'act', icon: <FileText aria-hidden />, label: t('itg.action.act', { code: row.act.code }) }] : []),
    { type: 'divider' as const },
    { key: 'resend', icon: <Send aria-hidden />, label: row.shipmentId ? t('itg.action.resendHasParcel') : t('itg.action.resend'), disabled: !resendable },
  ];
  return (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      rootClassName={rowMenu.root}
      open={open}
      onOpenChange={setOpen}
      menu={{ items, onClick: ({ key, domEvent }) => { domEvent.stopPropagation(); setOpen(false); window.setTimeout(() => onAction(key as ParcelAction)); } }}
    >
      <button type="button" className={styles.iconButton} aria-label={label} title={label} aria-expanded={open}><Ellipsis aria-hidden /></button>
    </Dropdown>
  );
}

function placeLine(row: AdminShipment, info: OrderParcelInfo | null): string {
  const region = row.regionName ?? info?.regionName ?? null;
  const district = row.districtName ?? info?.districtName ?? null;
  return region ? [region, district].filter(Boolean).join(', ') : row.deliveryAddress ?? '—';
}

const productOf = (row: AdminShipment, info: OrderParcelInfo | null) => row.productName ?? info?.productName ?? null;

/** Filtr varag'i (telefon, R4): 4 filtr, «Tozalash» va «Ko‘rsatish · N ta». */
function FiltersSheet({ pills, total, onClear, onClose }: { pills: ReactNode; total: number | null; onClear: () => void; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog
      open
      title={t('itg.filters')}
      icon={<SlidersHorizontal />}
      onClose={onClose}
      testId="parcel-filters"
      footer={<><DialogCancel onClick={onClear}>{t('itg.filters.clear')}</DialogCancel><DialogPrimary onClick={onClose} shortcut={false}>{total === null ? t('itg.filters.show') : t('itg.filters.showCount', { count: total })}</DialogPrimary></>}
    >
      <div className={styles.dialogBody}>{pills}</div>
    </Dialog>
  );
}

/** Telefon: posilka kartasi bosilsa — amallar varag'i (R9). */
function ActionsSheet({ row, info, now, t, onAction, onClose }: { row: AdminShipment; info: OrderParcelInfo | null; now: number; t: T; onAction: (action: ParcelAction) => void; onClose: () => void }) {
  const view = queueRow(row, info);
  const resendable = canResend(view.state, row.orderStatus);
  const item = (action: ParcelAction, icon: ReactNode, label: string, options: { disabled?: boolean; sub?: string } = {}) => (
    <li role="none">
      <button type="button" role="menuitem" className={styles.sheetItem} disabled={options.disabled} onClick={() => { onClose(); window.setTimeout(() => onAction(action)); }}>
        {icon}
        <span><span>{label}</span>{options.sub ? <small>{options.sub}</small> : null}</span>
      </button>
    </li>
  );
  const product = productOf(row, info);
  return (
    <Dialog open title={`${leadNumber(row.salesOrderId)} · ${row.buyerName ?? '—'}`} description={[product, money(t, row.codAmount), row.shipmentId ? t('itg.par.track', { track: row.shipmentId }) : null].filter(Boolean).join(' · ')} icon={<Ellipsis />} onClose={onClose} testId="parcel-actions">
      <div className={styles.sheetHead}>
        <div className={styles.compare}>
          <div className={styles.compareBox}><p>{t('itg.col.ours')}</p><div className={styles.compareLine}><OrderBadge status={row.orderStatus} />{row.mismatch ? <Badge tone="danger" icon={TriangleAlert}>{t('itg.par.mismatch')}</Badge> : null}</div></div>
          {'elchiStatus' in row ? <div className={styles.compareBox}><p>{t('itg.col.elchi')}</p><div className={styles.compareLine}><ElchiChip status={row.elchiStatus} />{row.elchiStatusAt ? <span>{shortTime(row.elchiStatusAt, now)}</span> : null}</div></div> : null}
        </div>
      </div>
      <ul className={styles.sheetList} role="menu">
        {item('refresh', <RefreshCw aria-hidden />, t('itg.action.refresh'), { disabled: !canRefresh(row) })}
        {item('webhooks', <Webhook aria-hidden />, t('itg.action.webhooks'))}
        {item('order', <Inbox aria-hidden />, t('itg.action.order'))}
        {row.act ? item('act', <FileText aria-hidden />, t('itg.action.act', { code: row.act.code })) : null}
        {item('resend', <Send aria-hidden />, t('itg.action.resend'), { disabled: !resendable, sub: row.shipmentId ? t('itg.action.resendHasParcelSub') : resendable ? undefined : t('itg.action.resendNotFailed') })}
      </ul>
    </Dialog>
  );
}

/**
 * «Posilkalar» (№161): tablar (Elchi’da, Yetkazildi, Muammoli, Yaratish navbati, Hammasi), qidiruv va filtrlar, jadval
 * (planshetda birlashgan ustunlar, telefonda kartalar), qator menyusi. «Yaratish navbati» — `shipmentState=missing`:
 * navbatda qolgan posilka xatosi bilan (qabul mezoni).
 */
export function ParcelsSection({ phone, now, filters, onFilters, queueTotal, acts, onAction }: ParcelsSectionProps) {
  const { t } = useTranslation();
  const [sheet, setSheet] = useState<'filters' | AdminShipment | null>(null);
  const search = useDebouncedValue(filters.q, 300);
  const today = tashkentDate(now);
  const base = {
    ...tabQuery(filters.tab),
    search: search.trim() || undefined,
    productId: filters.product || undefined,
    regionSoato: filters.region || undefined,
    actId: filters.act || undefined,
    ...periodRange(filters.period, today),
  };
  const query = useShipmentsQuery({ ...base, page: filters.page, limit: PAGE_SIZE }, !phone);
  const pages = useShipmentPages(base, phone);
  const products = useAdminProductsQuery({ tab: 'ALL', search: '', page: 1, limit: 100 });
  const regions = useRegionTree();

  const result = phone ? pages.data?.pages[pages.data.pages.length - 1] : query.data;
  const rows = useMemo(() => (phone ? pages.data?.pages.flatMap((item) => item.page.items) ?? [] : query.data?.page.items ?? []), [phone, pages.data, query.data]);
  const page = result?.page;
  const total = page?.total ?? null;
  const dropped = result?.dropped ?? [];
  const failedLoad = phone ? pages.isError && !pages.data : query.isError && !query.data;
  const loading = phone ? pages.isPending : query.isPending;
  const queueTab = filters.tab === 'queue';

  // Navbat qatorlari: xato matni ro'yxatda bo'lmasa (backend hozirgi shakli) — buyurtma kartasidan.
  const needInfo = rows.filter((row) => !row.shipmentId && !('elchiState' in row)).map((row) => row.salesOrderId);
  const infoQueries = useOrderParcels(needInfo, needInfo.length > 0);
  const infoMap = new Map<string, OrderParcelInfo>();
  infoQueries.forEach((item, index) => { if (item.data) infoMap.set(needInfo[index], item.data); });
  const infoOf = (row: AdminShipment) => infoMap.get(row.salesOrderId) ?? null;

  const hasElchi = rows.some((row) => 'elchiStatus' in row);
  const hasAttempts = rows.some((row) => row.queue);
  // Qidiruv backendda yo'q bo'lsa — trek yoki oxirgi posilkalar ichida izlandi (halol izoh); boshqa filtrlar — alohida izoh.
  const searchNote = result?.searchedTrack ? t('itg.par.searchTrackOnly') : result?.searchedLocal ? t('itg.par.searchLocal', { count: result.searchedLocal }) : null;
  const filterDropped = dropped.some((key) => key !== 'view' && (key !== 'search' || !searchNote));
  const filterCount = [filters.product, filters.region, filters.act, filters.period].filter(Boolean).length;
  const anyFilter = Boolean(filters.q.trim() || filterCount);

  const productOptions: PillOption[] = [{ value: '', label: t('itg.filter.all') }, ...(products.data?.items ?? []).map((item) => ({ value: item.id, label: item.name }))];
  const regionOptions: PillOption[] = [{ value: '', label: t('itg.filter.all') }, ...(regions.data ?? []).map((item) => ({ value: item.satoCode, label: item.name }))];
  const actOptions: PillOption[] = [{ value: '', label: t('itg.filter.all') }, ...(acts ?? []).map((act) => ({ value: act.id, label: `T-${act.id.padStart(4, '0')} · ${tashkentDay(act.createdAt).slice(0, 5)}` }))];
  const periodOptions: PillOption[] = PERIODS.map((value) => ({ value, label: t(`itg.period.${value || 'all'}` as TranslationKey) }));
  const pills = (
    <>
      <PillSelect label={t('itg.filter.product')} value={filters.product} onChange={(value) => onFilters({ product: value, page: 1 })} options={productOptions} />
      <PillSelect label={t('itg.filter.region')} value={filters.region} onChange={(value) => onFilters({ region: value, page: 1 })} options={regionOptions} />
      <PillSelect label={t('itg.filter.act')} value={filters.act} onChange={(value) => onFilters({ act: value, page: 1 })} options={actOptions} />
      <PillSelect label={t('itg.filter.handed')} value={filters.period} onChange={(value) => onFilters({ period: value, page: 1 })} options={periodOptions} icon={Calendar} />
    </>
  );
  const clear = () => onFilters({ q: '', product: '', region: '', act: '', period: '', page: 1 });
  const searchBox = (
    <label className={styles.search}>
      <Search aria-hidden />
      <input type="search" aria-label={t('itg.par.search')} placeholder={phone ? t('itg.par.searchShort') : t('itg.par.searchPlaceholder')} value={filters.q} onChange={(event) => onFilters({ q: event.target.value, page: 1 })} />
    </label>
  );

  const notes = (
    <>
      {dropped.includes('view') && filters.tab !== 'all' && !queueTab ? <p className={styles.filterNote} role="status" data-testid="view-dropped"><TriangleAlert aria-hidden /><span>{t('itg.par.viewDropped')}</span></p> : null}
      {searchNote ? <p className={styles.filterNote} role="status" data-testid="search-note"><TriangleAlert aria-hidden /><span>{searchNote}</span></p> : null}
      {filterDropped ? <p className={styles.filterNote} role="status" data-testid="filter-dropped"><TriangleAlert aria-hidden /><span>{t('itg.par.filterDropped')}</span></p> : null}
    </>
  );

  const collect = (row: AdminShipment) => {
    const note = collectNote(row);
    return note ? t(`itg.collect.${note}`) : null;
  };

  let content: ReactNode;
  if (failedLoad) {
    content = <LoadError variant="row" error={phone ? pages.error : query.error} onRetry={() => void (phone ? pages.refetch() : query.refetch())} />;
  } else if (loading) {
    content = <RowsSkeleton rows={5} />;
  } else if (!rows.length) {
    content = anyFilter
      ? <EmptyBlock icon={<Search />} title={t('itg.par.filterEmpty')} text={t('itg.par.filterEmptyText')} action={<button type="button" className={styles.button} onClick={clear}>{t('itg.filters.clear')}</button>} testId="parcels-empty" />
      : queueTab
        ? <EmptyBlock icon={<CircleCheck />} title={t('itg.par.queueEmpty')} text={t('itg.par.queueEmptyText')} testId="parcels-empty" />
        : <EmptyBlock icon={<PackageX />} title={t('itg.par.empty')} text={t('itg.par.emptyText')} action={<Link className={styles.link} to="/admin/settings">{t('itg.par.emptyLink')}<ExternalLink aria-hidden /></Link>} testId="parcels-empty" />;
  } else if (phone) {
    content = (
      <ul className={styles.list} aria-label={t('itg.par.title')}>
        {rows.map((row) => {
          const info = infoOf(row);
          const view = queueRow(row, info);
          const product = productOf(row, info);
          // Navbatdagi, xatosiz so'rov: Elchi javobi hali yo'q (backend so'rov xatosini bermaydi — taklif §1.4).
          const answer = queueTab ? lastAnswer(view, t) ?? (view.state === 'queued' ? t('itg.queue.noAnswerYet') : null) : null;
          return (
            <li key={row.id} className={styles.listItem} data-tone={row.mismatch || view.state === 'failed' ? 'attention' : undefined}>
              <button type="button" className={styles.listButton} aria-haspopup="dialog" aria-label={t('itg.row.card', { order: leadNumber(row.salesOrderId), name: row.buyerName ?? '—' })} onClick={() => setSheet(row)}>
                <span className={styles.listBody}>
                  <span className={styles.listTop}>
                    <strong>{leadNumber(row.salesOrderId)}</strong>
                    <span className={styles.listBadges}>
                      {queueTab ? <QueueBadge state={view.state} t={t} /> : <OrderBadge status={row.orderStatus} />}
                      {row.mismatch ? <Badge tone="danger" icon={TriangleAlert}>{t('itg.par.mismatch')}</Badge> : null}
                    </span>
                  </span>
                  <span className={styles.listName}>{row.buyerName ?? '—'}<span> · {placeLine(row, info)}</span></span>
                  {queueTab ? (
                    <span className={styles.listLine}>{[product, view.attempts !== null ? t('itg.queue.attempt', { count: view.attempts }) : null, answer].filter(Boolean).join(' · ')}</span>
                  ) : hasElchi ? (
                    <span className={styles.listLine}>{t('itg.col.elchiShort')} <ElchiChip status={row.elchiStatus} />{row.elchiStatusAt ? <span>{shortTime(row.elchiStatusAt, now)}</span> : null}</span>
                  ) : null}
                  <span className={styles.listBottom}>
                    <span>{[product, row.act ? `${row.act.code}, ${tashkentDay(row.act.at).slice(0, 5)}` : null, row.shipmentId ? t('itg.par.track', { track: row.shipmentId }) : null].filter(Boolean).join(' · ') || '—'}</span>
                    <span className={styles.listMoney}><strong>{money(t, row.codAmount)}</strong>{collect(row) ? <span>{collect(row)}</span> : null}</span>
                  </span>
                </span>
                <ChevronRight aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
    );
  } else if (queueTab) {
    content = (
      <div className={styles.tableScroll}>
        <table className={styles.table} data-testid="queue-table">
          <caption className={styles.visuallyHidden}>{t('itg.queue.caption')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('itg.col.order')}</th>
              <th scope="col">{t('itg.col.productPlace')}</th>
              <th scope="col" className={styles.right}>{t('itg.col.cod')}</th>
              {hasAttempts ? <th scope="col" className={styles.wideOnly}>{t('itg.col.attempts')}</th> : null}
              <th scope="col">{t('itg.col.lastAnswer')}</th>
              <th scope="col">{t('itg.col.state')}</th>
              <th scope="col" className={styles.menuCell}><span className={styles.visuallyHidden}>{t('itg.col.actions')}</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const info = infoOf(row);
              const view = queueRow(row, info);
              const answer = lastAnswer(view, t);
              const product = productOf(row, info);
              return (
                <tr key={row.id} data-tone={view.state === 'failed' ? 'danger' : undefined} data-order={row.salesOrderId}>
                  <td><span className={styles.stack}><OrderLink orderId={row.salesOrderId} /><span className={styles.cellSub}>{row.buyerName ?? '—'}</span></span></td>
                  <td><span className={styles.stack}>{product ? <span className={styles.cellMain}>{product}</span> : null}<span className={styles.cellSub}>{placeLine(row, info)}{collect(row) && collectNote(row) !== 'notCollected' ? ` · ${collect(row)}` : ''}</span></span></td>
                  <td className={styles.right}><span className={styles.cellStrong}>{money(t, row.codAmount)}</span></td>
                  {hasAttempts ? <td className={styles.wideOnly}><span className={styles.cellStrong}>{view.attempts ?? '—'}</span></td> : null}
                  <td>
                    <span className={styles.stack}>
                      {answer ? <span className={view.state === 'failed' ? styles.errorText : styles.cellMain} data-testid="queue-error">{answer}</span> : <span className={styles.cellSub}>{view.state === 'queued' ? t('itg.queue.noAnswerYet') : '—'}</span>}
                      {view.at ? <span className={styles.cellSub}>{shortTime(view.at, now)}</span> : null}
                    </span>
                  </td>
                  <td>
                    <span className={styles.stack}>
                      <QueueBadge state={view.state} t={t} />
                      <span className={styles.cellSub}>{view.state === 'failed' ? t('itg.queue.manual') : view.state === 'created' ? t('itg.queue.createdSub') : t('itg.queue.auto')}</span>
                    </span>
                  </td>
                  <td className={styles.menuCell}>
                    {canResend(view.state, row.orderStatus)
                      ? <button type="button" className={styles.button} aria-haspopup="dialog" onClick={() => onAction('resend', row, info)}><Send aria-hidden />{t('itg.action.resend')}</button>
                      : <RowMenu row={row} view={view} t={t} onAction={(action) => onAction(action, row, info)} />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  } else {
    content = (
      <div className={styles.tableScroll}>
        <table className={styles.table} data-testid="parcels-table">
          <caption className={styles.visuallyHidden}>{t('itg.par.caption')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('itg.col.order')}</th>
              <th scope="col"><span className={styles.wideOnly}>{t('itg.col.productPlace')}</span><span className={styles.tabletOnly}>{t('itg.col.productRegion')}</span></th>
              <th scope="col" className={styles.wideOnly}>{t('itg.col.trackAct')}</th>
              <th scope="col" className={styles.right}>{t('itg.col.cod')}</th>
              <th scope="col"><span className={styles.wideOnly}>{t('itg.col.ours')}</span><span className={styles.tabletOnly}>{hasElchi ? t('itg.col.oursElchi') : t('itg.col.ours')}</span></th>
              {hasElchi ? <th scope="col" className={styles.wideOnly}>{t('itg.col.elchi')}</th> : null}
              <th scope="col" className={styles.menuCell}><span className={styles.visuallyHidden}>{t('itg.col.actions')}</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const info = infoOf(row);
              const view = queueRow(row, info);
              const product = productOf(row, info);
              const elchi = hasElchi ? (
                <span className={styles.stack}>
                  <ElchiChip status={row.elchiStatus} />
                  {row.elchiStatusAt ? <span className={styles.cellSub}>{shortTime(row.elchiStatusAt, now)}</span> : null}
                </span>
              ) : null;
              return (
                <tr key={row.id} data-tone={row.mismatch ? 'attention' : undefined} data-order={row.salesOrderId}>
                  <td><span className={styles.stack}><OrderLink orderId={row.salesOrderId} /><span className={styles.cellSub}>{row.buyerName ?? '—'}</span></span></td>
                  <td>
                    <span className={styles.stack}>
                      {product ? <span className={styles.cellMain}>{product}</span> : null}
                      <span className={styles.cellSub}>{placeLine(row, info)}</span>
                    </span>
                  </td>
                  <td className={styles.wideOnly}>
                    <span className={styles.stack}>
                      {row.shipmentId ? (row.trackingUrl ? <a className={styles.orderLink} href={row.trackingUrl} target="_blank" rel="noreferrer">{row.shipmentId}</a> : <span className={styles.cellMain}>{row.shipmentId}</span>) : <span className={styles.cellSub}>{t('itg.par.noTrack')}</span>}
                      {row.act ? <span className={styles.cellSub}>{row.act.code} · {tashkentDay(row.act.at).slice(0, 5)}</span> : null}
                    </span>
                  </td>
                  <td className={styles.right}>
                    <span className={`${styles.stack} ${styles.stackEnd}`}>
                      <span className={styles.cellStrong}>{money(t, row.codAmount)}</span>
                      {collect(row) ? <span className={styles.cellSub}>{collect(row)}</span> : null}
                    </span>
                  </td>
                  <td>
                    <span className={styles.badges}>
                      <OrderBadge status={row.orderStatus} />
                      {row.mismatch ? <Badge tone="danger" icon={TriangleAlert}>{t('itg.par.mismatch')}</Badge> : null}
                      {view.state === 'failed' ? <Badge tone="danger" icon={CircleX}>{t('itg.queueState.failed')}</Badge> : null}
                      {elchi ? <span className={styles.tabletOnly}>{elchi}</span> : null}
                    </span>
                  </td>
                  {hasElchi ? <td className={styles.wideOnly}>{elchi}</td> : null}
                  <td className={styles.menuCell}><RowMenu row={row} view={view} t={t} onAction={(action) => onAction(action, row, info)} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  const shown = rows.length;
  return (
    <section className={`${styles.card} ${styles.flushCard}`} aria-labelledby="itg-p-h" id="itg-parcels" tabIndex={-1}>
      <div className={styles.cardPad} style={phone ? undefined : { display: 'contents' }}>
        <CardHead id="itg-p-h" title={t('itg.par.title')} sub={t(phone ? 'itg.par.subShort' : 'itg.par.sub')} />
        <div className={styles.tabs} role="tablist" aria-label={t('itg.par.tabs')}>
          {TABS.map((tab) => {
            const count = tabCount(tab, page, queueTotal);
            return (
              <button key={tab} type="button" role="tab" aria-selected={filters.tab === tab} className={styles.pill} onClick={() => onFilters({ tab, page: 1 })}>
                {t(`itg.tab.${tab}`)}
                {tab !== 'all' && count !== null ? <span className={styles.count}>{countText(count)}</span> : null}
              </button>
            );
          })}
        </div>
        {phone ? (
          <div className={styles.phoneFilters} role="search" aria-label={t('itg.par.filterAria')}>
            {searchBox}
            <button type="button" className={styles.filterButton} aria-haspopup="dialog" onClick={() => setSheet('filters')}>
              <SlidersHorizontal aria-hidden />{t('itg.filters')}{filterCount ? <span className={styles.count}>{filterCount}</span> : null}
            </button>
          </div>
        ) : (
          <div className={styles.filters} role="search" aria-label={t('itg.par.filterAria')}>
            {searchBox}
            {pills}
          </div>
        )}
        {notes}
      </div>
      {content}
      {phone ? (
        rows.length && total !== null ? (
          <div className={styles.more}>
            {pages.hasNextPage ? (
              <button type="button" className={`${styles.button} ${styles.large} ${styles.wide}`} disabled={pages.isFetchingNextPage} onClick={() => void pages.fetchNextPage()}>
                {t('itg.par.more', { count: Math.min(PAGE_SIZE, total - shown) })}
              </button>
            ) : null}
            <p role="status">{t('itg.par.shown', { shown, total })}</p>
          </div>
        ) : null
      ) : page && rows.length ? (
        <Pager page={filters.page} pageSize={PAGE_SIZE} total={page.total} onPage={(next) => onFilters({ page: next })} totalLabel={t('itg.par.totalLabel', { total: page.total })} />
      ) : null}
      <p className={styles.foot}>{queueTab ? t('itg.queue.foot') : t('itg.par.foot')}</p>
      {sheet === 'filters' ? <FiltersSheet pills={pills} total={total} onClear={clear} onClose={() => setSheet(null)} /> : null}
      {sheet && sheet !== 'filters' ? <ActionsSheet row={sheet} info={infoOf(sheet)} now={now} t={t} onAction={(action) => onAction(action, sheet, infoOf(sheet))} onClose={() => setSheet(null)} /> : null}
    </section>
  );
}

