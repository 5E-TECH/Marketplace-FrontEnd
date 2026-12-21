import { message } from 'antd';
import { ChevronRight, CircleAlert, FileText, Info, PackageCheck, RotateCw, Undo2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useCabinetDashboardQuery, useCabinetProductsQuery } from '../../features/wholesalerCabinet/api/cabinetQueries';
import { useWholesalerReturnsQuery } from '../../features/wholesalerCabinet/api/ordersQueries';
import { downloadStockAct } from '../../features/wholesalerCabinet/api/stockApi';
import { useStockDefectsQuery, useStockInProgressQuery } from '../../features/wholesalerCabinet/api/stockQueries';
import { httpStatus } from '../../features/wholesalerCabinet/lib/httpStatus';
import { defectRowOf, isKindTab, matchesReturn, pickupOf, RETURN_TABS, returnRowOf, type ReturnRow, type ReturnTab } from '../../features/wholesalerCabinet/lib/ordersView';
import type { CabinetProduct } from '../../features/wholesalerCabinet/model/cabinetTypes';
import { ORDERS_MAX_LIMIT, type ReturnCounts, type WholesalerReturnAct } from '../../features/wholesalerCabinet/model/orderTypes';
import cabinet from '../../features/wholesalerCabinet/ui/cabinet.module.css';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { loadingCountText } from '../../shared/lib/countText';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { tashkentClock, tashkentDay } from '../../shared/lib/tashkentTime';
import { Badge } from '../../shared/ui/Badge/Badge';
import { formatMoney } from '../../shared/ui/MoneyText/formatMoney';
import { Pager } from '../../shared/ui/Pager/Pager';
import { PillSelect } from '../../shared/ui/PillSelect/PillSelect';
import { SearchInput } from '../../shared/ui/SearchInput/SearchInput';
import orders from '../WholesalerOrdersPage/WholesalerOrdersPage.module.css';
import { ReturnDrawer } from './components/ReturnDrawer';
import { defectAct, pickupText, resultText, STATE_BADGE, whenText } from './model/returnsView';
import styles from './WholesalerReturnsPage.module.css';

/** Sotuvga chiqqan mahsulotlar — qaytishi bo'lishi mumkin bo'lganlari (mahsulot filtri). */
const SOLD_STATUSES = new Set<CabinetProduct['status']>(['ACTIVE', 'OUT_OF_STOCK', 'ARCHIVED']);
const PAGE_SIZE = 20;

const tally = (rows: readonly ReturnRow[]): ReturnCounts => ({
  ALL: rows.length,
  REFUSED: rows.filter((row) => row.kind === 'REFUSED').length,
  CUSTOMER_RETURN: rows.filter((row) => row.kind === 'CUSTOMER_RETURN').length,
});

/**
 * «Qaytgan tovar va brak» (FE-41, optovik-qaytganlar №246 — chizilmagan; optovik-buyurtmalar va optovik-qoldiq
 * taxtalari naqshidan): mijoz olmagan va mijoz qaytargan posilkalar (`GET /wholesaler/returns` — bosqich, saralash
 * natijasi, brak akti), ombordagi brak (`stock/defects`) va olib ketilgan brak (shu javobdagi OT-aktlar).
 * Qidiruv serverda yo'q: u 100 tagacha qatorda shu yerda qidiradi, ko'p bo'lsa — ochiq izoh.
 */
export default function WholesalerReturnsPage() {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const compact = useMediaQuery('(max-width: 1023.98px)') && !phone;
  const [params, setParams] = useSearchParams();
  const tabParam = params.get('tab');
  const tab: ReturnTab = (RETURN_TABS as readonly string[]).includes(tabParam ?? '') ? (tabParam as ReturnTab) : 'ALL';
  const productId = params.get('product') ?? '';
  const pageNumber = Number(params.get('page') ?? '1');
  const page = Number.isInteger(pageNumber) && pageNumber >= 1 && pageNumber <= 1_000_000 ? pageNumber : 1;
  const [query, setQuery] = useState(params.get('q') ?? '');
  const search = useDebouncedValue(query.trim(), 300);
  const [opened, setOpened] = useState<ReturnRow | null>(null);
  const [busyAct, setBusyAct] = useState<string | null>(null);

  const setParam = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
    setParams(next, { replace: true });
  };
  useEffect(() => {
    if (search !== (params.get('q') ?? '')) setParam({ q: search, page: '' });
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps

  const kindTab = isKindTab(tab);
  const local = Boolean(search);
  const productsQuery = useCabinetProductsQuery();
  const sold = useMemo(() => (productsQuery.data ?? []).filter((item) => SOLD_STATUSES.has(item.status)), [productsQuery.data]);
  // Tur tablarida — server sahifasi; «Brak» va «Olib ketildi»da ham birinchi sahifa: tab sonlari va OT-aktlar shu javobda.
  const serverQuery = useWholesalerReturnsQuery({ kind: kindTab ? tab : 'ALL', productId, page: kindTab ? page : 1, limit: PAGE_SIZE }, !local);
  // Qidiruv: 100 tagacha qator bir so'rovda (backend chegarasi), qidiruv shu yerda.
  const localQuery = useWholesalerReturnsQuery({ kind: 'ALL', productId, page: 1, limit: ORDERS_MAX_LIMIT }, local);
  const active = local ? localQuery : serverQuery;
  const defects = useStockDefectsQuery();
  const inProgress = useStockInProgressQuery();
  const dashboard = useCabinetDashboardQuery();

  const unsupported = active.isError && httpStatus(active.error) === 404;
  const tooMany = local && localQuery.data ? localQuery.data.total > localQuery.data.items.length : false;
  const defectItems = defects.data?.items;
  const localRows = useMemo(
    () => (local && localQuery.data && !tooMany ? localQuery.data.items.map((row) => returnRowOf(row, defectItems ?? [])).filter((row) => matchesReturn(row, search)) : null),
    [local, localQuery.data, tooMany, defectItems, search],
  );
  const serverRows = useMemo(() => (!local && serverQuery.data ? serverQuery.data.items.map((row) => returnRowOf(row, defectItems ?? [])) : null), [local, serverQuery.data, defectItems]);
  const defectRows = useMemo(
    () => (defectItems ? defectItems.filter((item) => !productId || item.productId === productId).map(defectRowOf).filter((row) => matchesReturn(row, search)) : null),
    [defectItems, productId, search],
  );
  const acts = active.data?.acts ?? null;
  const needle = search.toLowerCase();
  const handed = acts ? acts.filter((act) => act.status === 'HANDED' && (!needle || act.number.toLowerCase().includes(needle))) : null;
  const awaiting = acts?.find((act) => act.status === 'AWAITING_SIGNATURE') ?? null;
  const counts: ReturnCounts | null = local ? (localRows ? tally(localRows) : null) : serverQuery.data?.counts ?? null;

  const rows: ReturnRow[] | null = tab === 'DEFECT' ? defectRows
    : tab === 'PICKED_UP' ? []
      : local ? localRows?.filter((row) => tab === 'ALL' || row.kind === tab) ?? null
        : serverRows;
  const total = kindTab && !local ? serverQuery.data?.total ?? 0 : rows?.length ?? 0;
  const loading = tab === 'DEFECT' ? defects.isPending : active.isPending && !unsupported;
  const failed = tab === 'DEFECT' ? defects.isError : active.isError && !unsupported;
  const retry = () => void (tab === 'DEFECT' ? defects.refetch() : active.refetch());
  const filtering = Boolean(search || productId);
  const clearAll = () => {
    setQuery('');
    setParams(new URLSearchParams(), { replace: true });
  };

  const openAct = (row: ReturnRow) => {
    const act = defectAct(row);
    if (!act) return;
    setBusyAct(row.id);
    act.open()
      .catch((error: unknown) => void message.error(`${t('wr.dialog.pdfFailed')}: ${getApiErrorMessage(error)}`))
      .finally(() => setBusyAct(null));
  };
  const oldestReady = defects.data?.returnAct ?? null;
  const pickup = (row: ReturnRow) => pickupOf(row, acts, oldestReady);

  // ── KPI ──
  const returning = inProgress.data ? inProgress.data.returning.reduce((sum, item) => ({ courier: sum.courier + item.atCourier, sorting: sum.sorting + item.sorting }), { courier: 0, sorting: 0 }) : null;
  const totals = dashboard.data?.stockTotals ?? null;
  const defectSplit = defects.data
    ? defects.data.items.reduce((sum, item) => (item.origin === 'RECEIVING' ? { ...sum, receiving: sum.receiving + item.quantity } : { ...sum, returns: sum.returns + item.quantity }), { receiving: 0, returns: 0 })
    : null;
  const kpiValue = (value: number | null | undefined, failedValue: boolean) => (
    <span className={orders.kpiValue}>{value === null || value === undefined ? (failedValue ? t('wo.dash') : '…') : formatMoney(value)}<span>&nbsp;{t('wr.unit')}</span></span>
  );
  const kpis = (
    <section className={orders.kpis} aria-label={t('wr.kpi.label')} data-testid="returns-kpis">
      <div className={orders.kpi} data-testid="kpi-returning">
        <span className={orders.kpiLabel}>{t('wr.kpi.returning')}</span>
        {kpiValue(returning ? returning.courier + returning.sorting : null, inProgress.isError)}
        <span className={orders.kpiSub}>{returning ? t('wr.kpi.returningSub', { courier: formatMoney(returning.courier), sorting: formatMoney(returning.sorting) }) : ''}</span>
      </div>
      <div className={orders.kpi} data-testid="kpi-returned">
        <span className={orders.kpiLabel}>{t('wr.kpi.returned')}</span>
        {kpiValue(totals?.returned, dashboard.isError)}
        <span className={orders.kpiSub}>{totals ? t('wr.kpi.returnedSub') : ''}</span>
      </div>
      <div className={orders.kpi} data-testid="kpi-defective">
        <span className={orders.kpiLabel}>{t('wr.kpi.defective')}</span>
        {kpiValue(totals?.defective, dashboard.isError)}
        <span className={orders.kpiSub}>
          {!totals ? '' : totals.defective === 0 ? t('wr.kpi.defectiveNone')
            : defectSplit && defectSplit.receiving + defectSplit.returns === totals.defective
              ? t('wr.kpi.defectiveSub', { receiving: formatMoney(defectSplit.receiving), returns: formatMoney(defectSplit.returns) })
              : t('wr.kpi.defectiveGeneric')}
        </span>
      </div>
    </section>
  );

  const productOptions = sold.map((item) => ({ value: item.id, label: item.name }));
  const toolbar = (
    <div className={`${orders.toolbar} ${styles.toolbar}`} role="search">
      <SearchInput className={orders.search} placeholder={t('wr.search')} aria-label={t('wo.searchLabel')} value={query} onValueChange={setQuery} allowClear />
      <PillSelect
        label={t('wo.filter.product')}
        value={productId}
        onChange={(value) => setParam({ product: value, page: '' })}
        onClear={productId ? () => setParam({ product: '', page: '' }) : undefined}
        clearLabel={t('wo.clearFilter', { name: t('wo.filter.product') })}
        options={[{ value: '', label: t('wo.all') }, ...productOptions]}
      />
      {phone ? null : (
        <button type="button" className={orders.clearAll} onClick={clearAll} disabled={!filtering && tab === 'ALL'}>
          <RotateCw aria-hidden />
          <span className={orders.clearFull}>{t('wo.clearAll')}</span>
          <span className={orders.clearShort}>{t('wo.clearShort')}</span>
        </button>
      )}
    </div>
  );

  const tabCount = (key: ReturnTab) => {
    if (key === 'DEFECT') return loadingCountText(defectRows ? defectRows.length : null, defects.isError);
    if (key === 'PICKED_UP') return loadingCountText(handed ? handed.length : null, active.isError || tooMany);
    return loadingCountText(counts ? counts[key] : null, active.isError || tooMany);
  };
  const tabs = (
    <div className={orders.tabs} role="tablist" aria-label={t('wr.tabs')}>
      {RETURN_TABS.map((key) => (
        <button key={key} type="button" role="tab" className={orders.tab} data-count aria-selected={tab === key} onClick={() => setParam({ tab: key === 'ALL' ? '' : key, page: '' })} data-testid={`returns-tab-${key}`}>
          {t(`wr.tab.${key}`)}
          <span className={orders.count}>{tabCount(key)}</span>
        </button>
      ))}
    </div>
  );

  const stateBadge = (row: ReturnRow) => <Badge tone={STATE_BADGE[row.state].tone} icon={STATE_BADGE[row.state].icon}>{t(`wr.state.${row.state}`)}</Badge>;
  const atLine = (row: ReturnRow) => (row.kind ? t('wr.at', { kind: t(`wr.kind.${row.kind}`), when: whenText(row.at, t) }) : whenText(row.at, t));
  const parcel = (row: ReturnRow) => row.orderNumber ?? row.defect?.shipmentNumber ?? t('wo.dash');
  const parcelSub = (row: ReturnRow) => {
    if (row.defect?.origin === 'RECEIVING') return t('wr.receiving', { shipment: row.defect.shipmentNumber ?? '' });
    return row.regionName ? `${row.regionName} · ${whenText(row.at, t)}` : whenText(row.at, t);
  };
  const resultTone = (row: ReturnRow) => (row.state === 'DEFECT' ? 'danger' : row.state === 'RESTOCKED' ? 'success' : undefined);
  const actButton = (row: ReturnRow) => {
    const act = defectAct(row);
    if (!act) return <span className={orders.sub}>{t('wo.dash')}</span>;
    return (
      <button
        type="button"
        className={cabinet.pdf}
        onClick={(event) => {
          event.stopPropagation();
          openAct(row);
        }}
        disabled={busyAct === row.id}
        aria-label={t('wr.doc.open', { number: act.label })}
        data-testid={`return-act-${act.label}`}
      >
        <FileText aria-hidden />{act.label}
      </button>
    );
  };
  const resultCell = (row: ReturnRow) => (
    <span className={orders.stack}>
      <span data-tone={resultTone(row)} className={styles.result}>{resultText(row, t)}</span>
      {row.state === 'DEFECT' ? <span className={orders.sub}>{pickupText(pickup(row), t)}</span> : null}
      {row.amount !== null ? <span className={orders.sub}>{t('wr.reversed', { amount: formatMoney(Math.abs(row.amount)) })}</span> : null}
    </span>
  );
  const shown = rows ?? [];

  const table = (
    <div className={cabinet.tableWrap}>
      <table className={`${cabinet.table} ${orders.table}`} aria-busy={loading || undefined} data-testid="returns-table">
        <caption className={cabinet.visuallyHidden}>{t('wr.caption')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('wr.col.parcel')}</th>
            <th scope="col">{t('wr.col.product')}</th>
            <th scope="col">{t('wr.col.state')}</th>
            {compact ? null : <th scope="col">{t('wr.col.result')}</th>}
            <th scope="col">{t('wr.col.doc')}</th>
            <th scope="col" data-end><span className={cabinet.visuallyHidden}>{t('wr.col.open')}</span></th>
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <>
              <tr><td colSpan={compact ? 5 : 6}><span className={orders.loadingRow} role="status"><span className={orders.spinner} aria-hidden />{t('wr.loading')}</span></td></tr>
              {[0, 1, 2].map((index) => <tr key={index}>{[...Array(compact ? 5 : 6).keys()].map((cell) => <td key={cell}><span className={orders.bone} /></td>)}</tr>)}
            </>
          ) : shown.map((row) => (
            <tr key={row.id} className={cabinet.clickRow} onClick={() => setOpened(row)} data-testid={`return-row-${row.id}`}>
              <td>
                <span className={orders.stack}>
                  <span className={orders.number}>{parcel(row)}</span>
                  <span className={orders.sub}>{parcelSub(row)}</span>
                </span>
              </td>
              <td>
                <span className={orders.stack}>
                  <span>{row.productName || t('wo.dash')}</span>
                  <span className={orders.sub}>{t('wr.qty', { count: formatMoney(row.quantity) })}</span>
                </span>
              </td>
              <td>
                <div className={orders.statusCell}>
                  {stateBadge(row)}
                  <p>{compact ? resultText(row, t) : atLine(row)}</p>
                </div>
              </td>
              {compact ? null : <td>{resultCell(row)}</td>}
              <td>{actButton(row)}</td>
              <td data-end data-fit>
                <button
                  type="button"
                  className={orders.chevron}
                  aria-label={t('wr.open', { product: `${parcel(row)} · ${row.productName}` })}
                  onClick={(event) => {
                    event.stopPropagation();
                    setOpened(row);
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

  const phoneList = (
    <ul className={orders.phoneList} aria-label={t('wr.caption')} aria-busy={loading || undefined} data-testid="returns-table">
      {loading ? <li className={orders.loadingRow} role="status"><span className={orders.spinner} aria-hidden />{t('wr.loading')}</li> : shown.map((row) => (
        <li key={row.id} data-testid={`return-row-${row.id}`}>
          <button type="button" className={`${orders.phoneItem} ${styles.phoneButton}`} onClick={() => setOpened(row)} aria-label={t('wr.open', { product: `${parcel(row)} · ${row.productName}` })}>
            <span className={orders.phoneTop}><span className={orders.phoneNumber}>{parcel(row)}</span>{stateBadge(row)}</span>
            <span className={orders.phoneName}>{row.productName} × {formatMoney(row.quantity)}</span>
            <span className={orders.phoneBottom}>
              <span>{atLine(row)}</span>
              <span className={styles.phoneResult} data-tone={resultTone(row)}>{resultText(row, t)}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );

  const errorState = (onRetry: () => void) => (
    <div className={orders.empty} role="alert" data-testid="returns-error">
      <span className={orders.emptyIcon} data-tone="danger" aria-hidden><CircleAlert /></span>
      <h3>{t('wr.error')}</h3>
      <p>{t('wr.errorText')}</p>
      <button type="button" className={cabinet.smallButton} onClick={onRetry}><RotateCw aria-hidden />{t('common.retry')}</button>
    </div>
  );
  const banner = (testId: string, title: string, text: string) => (
    <div className={cabinet.banner} data-tone="info" role="status" data-testid={testId}>
      <div className={cabinet.bannerBody}>
        <Info aria-hidden />
        <div>
          <p className={cabinet.bannerTitle}>{title}</p>
          <p className={cabinet.bannerText}>{text}</p>
        </div>
      </div>
    </div>
  );

  const pickedUp = () => {
    if (unsupported) return banner('returns-picked-unsupported', t('wr.picked.unsupported'), t('wr.picked.unsupportedText'));
    if (tooMany) return banner('returns-local-limit', t('wr.local.title'), t('wr.local.text', { total: formatMoney(localQuery.data?.total ?? 0), limit: ORDERS_MAX_LIMIT }));
    if (active.isError) return errorState(() => void active.refetch());
    if (!handed) return <p className={orders.loadingRow} role="status"><span className={orders.spinner} aria-hidden />{t('wr.loading')}</p>;
    const readyLine = awaiting ? t('wr.picked.ready', { act: awaiting.number, count: formatMoney(awaiting.quantity) }) : null;
    if (!handed.length) {
      return (
        <div className={orders.empty} data-testid="returns-picked-empty">
          <span className={orders.emptyIcon} aria-hidden><PackageCheck /></span>
          <h3>{search ? t('wr.emptyFilter') : t('wr.picked.empty')}</h3>
          <p data-testid="returns-picked-ready">{readyLine ?? t('wr.picked.emptyText')}</p>
        </div>
      );
    }
    return (
      <>
        <HandedActs acts={handed} />
        {readyLine ? <p className={orders.foot} data-testid="returns-picked-ready">{readyLine}</p> : null}
      </>
    );
  };

  const listBody = () => {
    if (tab === 'PICKED_UP') return pickedUp();
    if (kindTab && unsupported) return banner('returns-unsupported', t('wr.unsupported'), t('wr.unsupportedText'));
    if (kindTab && tooMany) return banner('returns-local-limit', t('wr.local.title'), t('wr.local.text', { total: formatMoney(localQuery.data?.total ?? 0), limit: ORDERS_MAX_LIMIT }));
    if (failed) return errorState(retry);
    if (!loading && shown.length === 0) {
      const empty = !filtering && tab === 'ALL';
      return (
        <div className={orders.empty} data-testid={empty ? 'returns-empty' : 'returns-empty-filter'}>
          <span className={orders.emptyIcon} aria-hidden><Undo2 /></span>
          <h3>{empty ? t('wr.empty') : filtering ? t('wr.emptyFilter') : t('wr.emptyTab', { tab: t(`wr.tab.${tab}`) })}</h3>
          <p>{empty ? t('wr.emptyText') : ''}</p>
          {filtering ? <button type="button" className={cabinet.smallButton} onClick={clearAll}>{t('wo.clearAll')}</button> : null}
        </div>
      );
    }
    const paged = kindTab && !local && total > PAGE_SIZE;
    return (
      <>
        {phone ? phoneList : table}
        {!loading && paged ? (
          <div className={orders.pager}>
            <Pager page={page} pageSize={PAGE_SIZE} total={total} onPage={(next) => setParam({ page: next > 1 ? String(next) : '' })} totalLabel={t('wr.pagerTotal', { total: formatMoney(total) })} />
          </div>
        ) : null}
        {!loading && !paged && shown.length > 0 ? <p className={orders.foot}><strong>{`1–${shown.length}`}</strong> {t('wr.pagerTotal', { total: formatMoney(total) })}</p> : null}
      </>
    );
  };

  return (
    <div className={cabinet.page}>
      {toolbar}
      {kpis}
      {tabs}
      <div className={orders.tableCard} data-testid="returns-card">{listBody()}</div>
      <p className={orders.note}>{t('wr.note')}</p>
      <ReturnDrawer row={opened} pickup={opened ? pickup(opened) : null} onClose={() => setOpened(null)} />
    </div>
  );
}

/** «Olib ketildi»: vakil imzolagan topshirish aktlari (`/wholesaler/returns` → `acts`, `HANDED`), PDF — `stock/acts/OT-….pdf`. */
function HandedActs({ acts }: { acts: WholesalerReturnAct[] }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState<string | null>(null);
  const open = (act: WholesalerReturnAct) => {
    setBusy(act.id);
    downloadStockAct(act.number, `${act.number}.pdf`)
      .catch((error: unknown) => void message.error(`${t('wr.dialog.pdfFailed')}: ${getApiErrorMessage(error)}`))
      .finally(() => setBusy(null));
  };
  const parts = (act: WholesalerReturnAct) => [
    act.defective > 0 ? t('wr.act.defective', { count: formatMoney(act.defective) }) : null,
    act.lotReturn > 0 ? t('wr.act.lotReturn', { count: formatMoney(act.lotReturn) }) : null,
  ].filter(Boolean).join(' · ');
  return (
    <div className={cabinet.tableWrap}>
      <table className={`${cabinet.table} ${orders.table}`} data-testid="returns-acts">
        <caption className={cabinet.visuallyHidden}>{t('wr.tab.PICKED_UP')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('wr.act.col.number')}</th>
            <th scope="col">{t('wr.act.col.lines')}</th>
            <th scope="col" data-end>{t('wr.act.col.qty')}</th>
            <th scope="col">{t('wr.act.col.signed')}</th>
          </tr>
        </thead>
        <tbody>
          {acts.map((act) => (
            <tr key={act.id} data-testid={`returns-act-${act.number}`}>
              <td>
                <button type="button" className={cabinet.pdf} onClick={() => open(act)} disabled={busy === act.id} aria-label={t('wr.doc.open', { number: act.number })}>
                  <FileText aria-hidden />{act.number}
                </button>
              </td>
              <td className={styles.wrap}>
                <span className={orders.stack}>
                  <span>{t('wr.act.lines', { count: formatMoney(act.lines) })}</span>
                  {parts(act) ? <span className={orders.sub}>{parts(act)}</span> : null}
                </span>
              </td>
              <td data-end>{t('wr.qty', { count: formatMoney(act.quantity) })}</td>
              <td>{act.handedAt ? `${tashkentDay(act.handedAt)}, ${tashkentClock(Date.parse(act.handedAt))}` : t('wo.dash')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
