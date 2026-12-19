import { message } from 'antd';
import { ChevronRight, CircleAlert, FileText, PackageCheck, RotateCw, Undo2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useCabinetDashboardQuery, useCabinetProductsQuery } from '../../features/wholesalerCabinet/api/cabinetQueries';
import { useProductReturnsQueries, useStockReturnActsQuery } from '../../features/wholesalerCabinet/api/ordersQueries';
import { downloadStockAct } from '../../features/wholesalerCabinet/api/stockApi';
import { useStockDefectsQuery, useStockInProgressQuery } from '../../features/wholesalerCabinet/api/stockQueries';
import { httpStatus } from '../../features/wholesalerCabinet/lib/httpStatus';
import { matchesReturn, RETURN_TAB_KINDS, RETURN_TABS, returnCounts, returnRows, type ReturnRow, type ReturnRowKind, type ReturnTab } from '../../features/wholesalerCabinet/lib/ordersView';
import type { CabinetProduct } from '../../features/wholesalerCabinet/model/cabinetTypes';
import type { StockReturnActRow } from '../../features/wholesalerCabinet/model/orderTypes';
import cabinet from '../../features/wholesalerCabinet/ui/cabinet.module.css';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { loadingCountText } from '../../shared/lib/countText';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { tashkentClock, tashkentDay } from '../../shared/lib/tashkentTime';
import { Badge } from '../../shared/ui/Badge/Badge';
import { formatMoney } from '../../shared/ui/MoneyText/formatMoney';
import { PillSelect } from '../../shared/ui/PillSelect/PillSelect';
import { SearchInput } from '../../shared/ui/SearchInput/SearchInput';
import orders from '../WholesalerOrdersPage/WholesalerOrdersPage.module.css';
import { ReturnDrawer } from './components/ReturnDrawer';
import { defectAct, KIND_BADGE, pickupText, resultText, whenText } from './model/returnsView';
import styles from './WholesalerReturnsPage.module.css';

/** Sotuvga chiqqan mahsulotlar — qaytishi bo'lishi mumkin bo'lganlari (`/products/:id/returns`). */
const SOLD_STATUSES = new Set<CabinetProduct['status']>(['ACTIVE', 'OUT_OF_STOCK', 'ARCHIVED']);

/**
 * «Qaytgan tovar va brak» (FE-41, optovik-qaytganlar №246 — chizilmagan; optovik-buyurtmalar va optovik-qoldiq
 * taxtalari naqshidan): mijoz olmagan posilkalar, saralash natijasi, mijoz qaytargani, brak (akt PDF bilan) va
 * olib ketilgan brak. Sonlar — BE-25 (`/products/:id/returns`, `stock/defects`, `stock/in-progress`) va panel.
 */
export default function WholesalerReturnsPage() {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const compact = useMediaQuery('(max-width: 1023.98px)') && !phone;
  const [params, setParams] = useSearchParams();
  const tabParam = params.get('tab');
  const tab: ReturnTab = (RETURN_TABS as readonly string[]).includes(tabParam ?? '') ? (tabParam as ReturnTab) : 'ALL';
  const productId = params.get('product') ?? '';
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
    if (search !== (params.get('q') ?? '')) setParam({ q: search });
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps

  const productsQuery = useCabinetProductsQuery();
  const sold = useMemo(() => (productsQuery.data ?? []).filter((item) => SOLD_STATUSES.has(item.status)), [productsQuery.data]);
  const soldIds = useMemo(() => sold.map((item) => item.id), [sold]);
  const names = useMemo(() => new Map((productsQuery.data ?? []).map((item) => [item.id, item.name])), [productsQuery.data]);
  const returns = useProductReturnsQueries(soldIds, Boolean(productsQuery.data));
  const defects = useStockDefectsQuery();
  const inProgress = useStockInProgressQuery();
  const dashboard = useCabinetDashboardQuery();
  const acts = useStockReturnActsQuery();

  const allRows = useMemo(() => (returns.data && defects.data ? returnRows(returns.data, names, defects.data.items) : null), [returns.data, defects.data, names]);
  const filtered = useMemo(() => (allRows ?? []).filter((row) => matchesReturn(row, search, productId)), [allRows, search, productId]);
  const counts = allRows ? returnCounts(filtered) : null;
  const signed = acts.data ? acts.data.filter((act) => act.status === 'SIGNED') : null;
  const ready = acts.data?.find((act) => act.status === 'READY') ?? null;
  const actsUnsupported = acts.isError && httpStatus(acts.error) === 404;
  const rows = tab === 'ALL' || tab === 'PICKED_UP' ? filtered : filtered.filter((row) => RETURN_TAB_KINDS[tab].includes(row.kind));

  const loading = productsQuery.isPending || (Boolean(productsQuery.data) && returns.pending) || defects.isPending;
  const failed = !loading && !allRows && Boolean(productsQuery.error || returns.error || defects.error);
  const retry = () => {
    if (productsQuery.isError) void productsQuery.refetch();
    if (returns.error) void returns.refetch();
    if (defects.isError) void defects.refetch();
  };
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
        onChange={(value) => setParam({ product: value })}
        onClear={productId ? () => setParam({ product: '' }) : undefined}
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

  const tabs = (
    <div className={orders.tabs} role="tablist" aria-label={t('wr.tabs')}>
      {RETURN_TABS.map((key) => (
        <button key={key} type="button" role="tab" className={orders.tab} data-count aria-selected={tab === key} onClick={() => setParam({ tab: key === 'ALL' ? '' : key })} data-testid={`returns-tab-${key}`}>
          {t(`wr.tab.${key}`)}
          <span className={orders.count}>{key === 'PICKED_UP' ? loadingCountText(signed ? signed.length : null, acts.isError) : loadingCountText(counts ? counts[key] : null, failed)}</span>
        </button>
      ))}
    </div>
  );

  const kindBadge = (kind: ReturnRowKind) => <Badge tone={KIND_BADGE[kind].tone} icon={KIND_BADGE[kind].icon}>{t(`wr.kind.${kind}`)}</Badge>;
  const atLine = (row: ReturnRow) => t(row.kind === 'AT_COURIER' || row.kind === 'SORTING' ? `wr.at.${row.kind}` : 'wr.at.other', { when: whenText(row.at, t) });
  const parcel = (row: ReturnRow) => {
    if (row.orders.length) return row.orders.length > 1 ? t('wr.parcelMore', { first: row.orders[0] ?? '', count: row.orders.length - 1 }) : row.orders[0];
    return row.defect?.shipmentNumber ?? t('wo.dash');
  };
  const parcelSub = (row: ReturnRow) => (row.defect?.origin === 'RECEIVING' ? t('wr.receiving', { shipment: row.defect.shipmentNumber ?? '' }) : whenText(row.at, t));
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
      <span data-tone={row.kind === 'DEFECT' ? 'danger' : row.kind === 'RESTOCKED' ? 'success' : undefined} className={styles.result}>{resultText(row, t)}</span>
      {row.kind === 'DEFECT' ? <span className={orders.sub}>{pickupText(defects.data?.returnAct ?? null, t)}</span> : null}
    </span>
  );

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
          ) : rows.map((row) => (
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
                  {kindBadge(row.kind)}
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
      {loading ? <li className={orders.loadingRow} role="status"><span className={orders.spinner} aria-hidden />{t('wr.loading')}</li> : rows.map((row) => (
        <li key={row.id} data-testid={`return-row-${row.id}`}>
          <button type="button" className={`${orders.phoneItem} ${styles.phoneButton}`} onClick={() => setOpened(row)} aria-label={t('wr.open', { product: `${parcel(row)} · ${row.productName}` })}>
            <span className={orders.phoneTop}><span className={orders.phoneNumber}>{parcel(row)}</span>{kindBadge(row.kind)}</span>
            <span className={orders.phoneName}>{row.productName} × {formatMoney(row.quantity)}</span>
            <span className={orders.phoneBottom}>
              <span>{atLine(row)}</span>
              <span className={styles.phoneResult} data-tone={row.kind === 'DEFECT' ? 'danger' : row.kind === 'RESTOCKED' ? 'success' : undefined}>{resultText(row, t)}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );

  const pickedUp = () => {
    if (actsUnsupported) {
      return (
        <div className={cabinet.banner} data-tone="info" role="status" data-testid="returns-picked-unsupported">
          <div className={cabinet.bannerBody}>
            <PackageCheck aria-hidden />
            <div>
              <p className={cabinet.bannerTitle}>{t('wr.picked.unsupported')}</p>
              <p className={cabinet.bannerText}>{t('wr.picked.unsupportedText')}</p>
            </div>
          </div>
        </div>
      );
    }
    if (acts.isError) {
      return (
        <div className={orders.empty} role="alert">
          <span className={orders.emptyIcon} data-tone="danger" aria-hidden><CircleAlert /></span>
          <h3>{t('wr.error')}</h3>
          <p>{t('wr.errorText')}</p>
          <button type="button" className={cabinet.smallButton} onClick={() => void acts.refetch()}><RotateCw aria-hidden />{t('common.retry')}</button>
        </div>
      );
    }
    if (!signed) return <p className={orders.loadingRow} role="status"><span className={orders.spinner} aria-hidden />{t('wr.loading')}</p>;
    if (!signed.length) {
      return (
        <div className={orders.empty} data-testid="returns-picked-empty">
          <span className={orders.emptyIcon} aria-hidden><PackageCheck /></span>
          <h3>{t('wr.picked.empty')}</h3>
          <p>{ready ? t('wr.picked.ready', { act: ready.number, count: formatMoney(ready.quantity) }) : t('wr.picked.emptyText')}</p>
        </div>
      );
    }
    return <SignedActs acts={signed} />;
  };

  const listBody = () => {
    if (tab === 'PICKED_UP') return pickedUp();
    if (failed) {
      return (
        <div className={orders.empty} role="alert" data-testid="returns-error">
          <span className={orders.emptyIcon} data-tone="danger" aria-hidden><CircleAlert /></span>
          <h3>{t('wr.error')}</h3>
          <p>{t('wr.errorText')}</p>
          <button type="button" className={cabinet.smallButton} onClick={retry}><RotateCw aria-hidden />{t('common.retry')}</button>
        </div>
      );
    }
    if (!loading && rows.length === 0) {
      const empty = !filtering && (allRows?.length ?? 0) === 0;
      return (
        <div className={orders.empty} data-testid={empty ? 'returns-empty' : 'returns-empty-filter'}>
          <span className={orders.emptyIcon} aria-hidden><Undo2 /></span>
          <h3>{empty ? t('wr.empty') : filtering ? t('wr.emptyFilter') : t('wr.emptyTab', { tab: t(`wr.tab.${tab}`) })}</h3>
          <p>{empty ? t('wr.emptyText') : ''}</p>
          {filtering ? <button type="button" className={cabinet.smallButton} onClick={clearAll}>{t('wo.clearAll')}</button> : null}
        </div>
      );
    }
    return phone ? phoneList : table;
  };

  return (
    <div className={cabinet.page}>
      {toolbar}
      {kpis}
      {tabs}
      <div className={orders.tableCard} data-testid="returns-card">{listBody()}</div>
      <p className={orders.note}>{t('wr.note')}</p>
      <ReturnDrawer row={opened} returnAct={defects.data?.returnAct ?? null} onClose={() => setOpened(null)} />
    </div>
  );
}

/** «Olib ketildi»: imzolangan topshirish aktlari (taklif §3), PDF — `stock/acts/OT-….pdf`. */
function SignedActs({ acts }: { acts: StockReturnActRow[] }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState<string | null>(null);
  const open = (act: StockReturnActRow) => {
    setBusy(act.id);
    downloadStockAct(act.number, `${act.number}.pdf`)
      .catch((error: unknown) => void message.error(`${t('wr.dialog.pdfFailed')}: ${getApiErrorMessage(error)}`))
      .finally(() => setBusy(null));
  };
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
            <tr key={act.id}>
              <td>
                <button type="button" className={cabinet.pdf} onClick={() => open(act)} disabled={busy === act.id} aria-label={t('wr.doc.open', { number: act.number })}>
                  <FileText aria-hidden />{act.number}
                </button>
              </td>
              <td className={styles.wrap}>{act.lines.map((line) => `${line.productName} × ${formatMoney(line.quantity)}`).join(', ')}</td>
              <td data-end>{t('wr.qty', { count: formatMoney(act.quantity) })}</td>
              <td>{act.signedAt ? `${tashkentDay(act.signedAt)}, ${tashkentClock(Date.parse(act.signedAt))}` : t('wo.dash')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
