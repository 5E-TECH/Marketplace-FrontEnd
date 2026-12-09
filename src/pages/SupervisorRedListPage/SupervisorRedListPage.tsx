import { ArrowRightLeft, ListChecks } from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { useQueueOperatorsQuery, useRedListQuery, useTransfersQuery } from '../../features/supervisor/api/supervisorQueries';
import { inRedTab, parseRedTab, RED_TABS, redProducts, sortRedItems, type RedTab } from '../../features/supervisor/lib/redList';
import { RED_LIST_STALE_MS, type QueueOperator } from '../../features/supervisor/model/supervisorTypes';
import { fromRedItem } from '../../features/supervisor/model/transferView';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDate } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { useNow } from '../../shared/lib/useNow';
import { usePageHeaderSlot } from '../../shared/ui/PageHeader/pageTitle';
import { PillSelect, type PillOption } from '../../shared/ui/PillSelect/PillSelect';
import { BulkDialogs } from './components/BulkDialogs';
import { RedCards } from './components/RedCards';
import { ChangeRow, RedEmpty, RedFilteredEmpty, RedLoadError, StaleNote, StatusLine } from './components/RedStates';
import { RedTable, RedTableSkeleton } from './components/RedTable';
import { TransferPanel } from './components/TransferPanel';
import { TransfersToday } from './components/TransfersToday';
import { ownerName } from './model/redFormat';
import { useBulkTransfer } from './model/useBulkTransfer';
import { useRedChanges } from './model/useRedChanges';
import styles from './SupervisorRedListPage.module.css';

/**
 * «Qizil ro‘yxat va qayta taqsimlash» (FE-21, nazoratchi-qizil): 10 daqiqadan ortiq kutgan yangi lidlar va vaqti
 * o'tgan rejalashtirilgan qo'ng'iroqlar (BE-35 `GET /supervisor/red-list`, har 5 s — OPR-8 «har daqiqada»), ularni
 * onlayn operatorga o'tkazish (bitta yoki bir nechta, birin-ketin) va bugun o'tkazilganlar. Desktopda o'ngda panel,
 * planshetda ro'yxat ostida, telefonda kartalar va pastki varaq.
 */
export default function SupervisorRedListPage() {
  const { t } = useTranslation();
  const now = useNow();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const tablet = useMediaQuery('(max-width: 1023.98px)') && !phone;
  const headerSlot = usePageHeaderSlot();
  const [params, setParams] = useSearchParams();
  const redQuery = useRedListQuery();
  const operatorsQuery = useQueueOperatorsQuery();
  const transfersQuery = useTransfersQuery(tashkentDate(now));

  const data = redQuery.data;
  const items = useMemo(() => (data ? sortRedItems(data.items) : []), [data]);
  const operators = useMemo(() => operatorsQuery.data ?? [], [operatorsQuery.data]);
  const operatorMap = useMemo(() => new Map<string, QueueOperator>(operators.map((item) => [item.operatorId, item])), [operators]);

  // ── Filtrlar: mahsulot uchala tab soniga ta'sir qiladi ──
  const tab = parseRedTab(params.get('tab'));
  const productId = params.get('product') ?? '';
  const update = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  };
  const products = redProducts(data?.items);
  const productName = products.find((item) => item.id === productId)?.name ?? productId;
  const all = t('nq.filter.all');
  const productPills: PillOption[] = [{ value: '', label: all }, ...products.map((item) => ({ value: item.id, label: item.name }))];
  if (productId && !products.some((item) => item.id === productId)) productPills.push({ value: productId, label: productName });
  const byProduct = productId ? items.filter((item) => item.productId === productId) : items;
  const rows = byProduct.filter((item) => inRedTab(item, tab));
  const counts: Record<RedTab, number> = {
    all: byProduct.length,
    new: byProduct.filter((item) => inRedTab(item, 'new')).length,
    overdue: byProduct.filter((item) => inRedTab(item, 'overdue')).length,
  };

  // ── Tanlov: null — avtomatik (desktop/planshetda eng uzoq kutgan lid) ──
  const [selection, setSelection] = useState<string[] | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [sheetIds, setSheetIds] = useState<string[] | null>(null);
  const selectedIds = selection ?? (!phone && rows[0] ? [rows[0].leadId] : []);
  const selectedSet = new Set(selectedIds);
  const visibleSelected = rows.filter((item) => selectedSet.has(item.leadId));
  const viewsOf = (ids: readonly string[]) => {
    const wanted = new Set(ids);
    return items.filter((item) => wanted.has(item.leadId)).map((item) => fromRedItem(item, ownerName(item, operatorMap)));
  };
  const toggle = (leadId: string) => setSelection(selectedSet.has(leadId) ? selectedIds.filter((id) => id !== leadId) : [...selectedIds, leadId]);
  /** Qator bosilsa: avtomatik tanlangan lid o'rniga shu lid (bilmasdan ikkita lid o'tkazilmasin); keyin — qo'shish/olib tashlash. */
  const pick = (leadId: string) => (selection === null ? setSelection([leadId]) : toggle(leadId));
  const toggleAll = () => setSelection(visibleSelected.length === rows.length ? [] : rows.map((item) => item.leadId));

  // O'zi o'tkazgan lidlar o'zgarish qatorida aytilmaydi (toast chiqqan).
  const moved = useRef(new Set<string>());
  const markMoved = (leadId: string) => moved.current.add(leadId);
  const change = useRedChanges(data, moved, now);
  const bulk = useBulkTransfer({
    queueSize: data?.queueSize ?? null,
    onMoved: markMoved,
    onFinished: (failed) => setSelection(failed.length ? failed : null),
  });
  const onSingleDone = () => {
    setSelection(null);
    setSheetIds(null);
  };
  const startBulk: Parameters<typeof TransferPanel>[0]['onBulk'] = (leads, operator, reason) => {
    setSheetIds(null);
    setSelecting(false);
    void bulk.start(leads, operator, reason);
  };
  const retryFailed = (ids: string[]) => {
    bulk.close();
    setSelection(ids);
    if (phone) setSheetIds(ids);
  };

  // ── Holat: «har daqiqada yangilanadi»; 60 s muvaffaqiyatli javob bo'lmasa — «Yangilanmayapti» ──
  const stale = Boolean(data) && redQuery.dataUpdatedAt > 0 && now - redQuery.dataUpdatedAt > RED_LIST_STALE_MS;
  const time = data ? tashkentClock(Date.parse(data.generatedAt) || redQuery.dataUpdatedAt) : null;
  const statusLine = time ? <StatusLine time={time} stale={stale} /> : null;
  const refresh = () => void redQuery.refetch();

  const loading = redQuery.isPending;
  const failed = redQuery.isError && !data;
  const empty = Boolean(data) && items.length === 0;
  const showPanel = Boolean(data) && !empty;

  const tabs = (
    <div className={styles.tabs} role="tablist" aria-label={t('rl.tabs')}>
      {RED_TABS.map((key) => (
        <button key={key} type="button" role="tab" className={styles.tab} aria-selected={tab === key} onClick={() => update({ tab: key === 'all' ? undefined : key })}>
          {t(`rl.tab.${key}`)}
          {data ? <span className={styles.count}>{counts[key]}</span> : null}
        </button>
      ))}
    </div>
  );
  const pill = (
    <PillSelect
      className={styles.pill}
      label={t('nq.filter.product')}
      value={productId}
      options={productPills}
      onChange={(value) => update({ product: value || undefined })}
      onClear={() => update({ product: undefined })}
      clearLabel={t('nq.filter.clear', { name: t('nq.filter.product') })}
    />
  );
  const resetFilters = () => update({ tab: undefined, product: undefined });

  let listBody: ReactNode;
  if (loading) {
    listBody = (
      <>
        <RedTableSkeleton />
        <p className={styles.loading} role="status"><span aria-hidden />{t('rl.loading')}</p>
      </>
    );
  } else if (failed) {
    listBody = <RedLoadError onRetry={refresh} />;
  } else if (empty) {
    listBody = <RedEmpty phone={phone} />;
  } else if (!rows.length) {
    listBody = <RedFilteredEmpty onReset={resetFilters} />;
  } else if (phone) {
    listBody = (
      <RedCards
        rows={rows}
        total={rows.length}
        operators={operatorMap}
        selecting={selecting}
        selected={selectedSet}
        onToggle={toggle}
        onOpen={(id) => setSheetIds([id])}
      />
    );
  } else {
    listBody = <RedTable rows={rows} operators={operatorMap} selected={selectedSet} onToggle={toggle} onPick={pick} onToggleAll={toggleAll} compact={tablet} />;
  }

  const changeRow = change ? <ChangeRow change={change} operators={operators} /> : null;
  const staleNote = stale && time ? <StaleNote time={time} onRefresh={refresh} /> : null;
  const transfers = <TransfersToday items={transfersQuery.data} failed={transfersQuery.isError && !transfersQuery.data} operators={operatorMap} phone={phone} />;
  const bulkDialogs = bulk.run ? <BulkDialogs run={bulk.run} onClose={bulk.close} onRetryFailed={retryFailed} /> : null;
  const panelProps = {
    operators,
    operatorsLoading: operatorsQuery.isPending,
    queueSize: data?.queueSize ?? null,
    now,
    bulkBusy: bulk.busy,
    onMoved: markMoved,
    onDone: onSingleDone,
    onBulk: startBulk,
    onPin: (ids: string[]) => setSelection((current) => current ?? ids),
  };

  // ── Telefon (nazoratchi-qizil.mobil) ──
  if (phone) {
    const sheetLeads = sheetIds ? viewsOf(sheetIds) : [];
    return (
      <div className={styles.page} data-phone="">
        <div className={styles.topRow}>
          {statusLine}
          {!selecting && rows.length ? (
            <button type="button" className={styles.secondary} onClick={() => { setSelecting(true); setSelection([]); }}>
              <ListChecks size={18} aria-hidden="true" />{t('rl.sel.mode')}
            </button>
          ) : null}
        </div>
        {staleNote}
        {selecting ? (
          <div className={styles.phoneSelection} role="status">
            <strong>{t('rl.sel.count', { count: visibleSelected.length })}</strong>
            <button type="button" className={styles.textButton} onClick={() => setSelection(rows.map((item) => item.leadId))}>{t('rl.sel.allShort')}</button>
          </div>
        ) : (
          <>
            {data && !empty ? (
              <section className={`${styles.card} ${styles.phoneSummary}`} aria-label={t('rl.sum.aria')}>
                <span className={styles.phoneTotal}><span data-testid="red-total">{items.length}</span><span>{t('rl.sum.unit')}</span></span>
                <div className={styles.phoneStats}>
                  <span><strong>{data.newWaiting}</strong> {t('rl.sum.new')}<br /><span className={styles.muted}>{t('rl.sum.newSubShort')}</span></span>
                  <span><strong>{data.callbackOverdue}</strong> {t('rl.sum.overdueShort')}<br /><span className={styles.muted}>{t('rl.sum.overdueSubShort')}</span></span>
                </div>
              </section>
            ) : null}
            {/* Bo'sh ro'yxatda (nazoratchi-qizil.holatlar, telefon) bo'limlar va filtr yo'q. */}
            {empty ? null : (
              <div className={styles.phoneTools}>
                {tabs}
                {data ? <div className={styles.filters}>{pill}</div> : null}
              </div>
            )}
          </>
        )}
        {changeRow}
        {loading || failed || empty || !rows.length ? <section className={`${styles.card} ${styles.phoneState}`} aria-label={t('rl.title')}>{listBody}</section> : listBody}
        {data && !empty ? <p className={styles.footnote}>{t('rl.foot')}</p> : null}
        {transfers}
        {selecting ? (
          <div className={styles.bottomBar}>
            <button type="button" className={styles.secondary} onClick={() => { setSelecting(false); setSelection(null); }}>{t('rl.sel.cancel')}</button>
            <button type="button" className={styles.primary} disabled={!visibleSelected.length} onClick={() => setSheetIds(visibleSelected.map((item) => item.leadId))}>
              <ArrowRightLeft aria-hidden />{t('rl.sel.submit', { count: visibleSelected.length })}
            </button>
          </div>
        ) : null}
        {sheetIds ? (
          <TransferPanel key={sheetIds.join(',')} {...panelProps} leads={sheetLeads} variant="sheet" onClose={() => setSheetIds(null)} />
        ) : null}
        {bulkDialogs}
      </div>
    );
  }

  const panelLeads = viewsOf(visibleSelected.map((item) => item.leadId));
  return (
    <div className={styles.page}>
      {headerSlot && statusLine ? createPortal(statusLine, headerSlot) : statusLine}
      {staleNote}
      <div className={styles.layout} data-nopanel={showPanel ? undefined : true}>
        <section className={`${styles.card} ${styles.listCard} ${styles.listArea}`} aria-label={t('rl.title')}>
          {data && !empty ? (
            <div className={styles.summary}>
              <div className={styles.summaryMain}>
                <span className={styles.summaryLabel}>{t('rl.sum.label')}</span>
                <span className={styles.summaryTotal}><span data-testid="red-total">{items.length}</span><span>{t('rl.sum.unit')}</span></span>
                <p className={styles.summaryText}>{t('rl.sum.text')}</p>
              </div>
              <div className={styles.stats}>
                <div className={styles.stat}>
                  <span className={styles.statHead}><span className={styles.swatch} aria-hidden /><span className={styles.statNumber}>{data.newWaiting}</span></span>
                  <span className={styles.statLabel}>{t('rl.sum.new')}</span>
                  <span className={styles.statSub}>{t('rl.sum.newSub')}</span>
                </div>
                <div className={styles.stat}>
                  <span className={styles.statHead}><span className={styles.swatch} data-tone="warning" aria-hidden /><span className={styles.statNumber}>{data.callbackOverdue}</span></span>
                  <span className={styles.statLabel}>{t('rl.sum.overdue')}</span>
                  <span className={styles.statSub}>{t('rl.sum.overdueSub')}</span>
                </div>
              </div>
            </div>
          ) : loading ? (
            <div className={styles.loadingHead} aria-hidden>
              <span className={styles.bone} style={{ width: 180 }} />
              <span className={styles.bone} style={{ width: 260 }} />
            </div>
          ) : null}
          {!loading ? (
            <div className={styles.toolbar}>
              {tabs}
              {data ? <div className={styles.filters}>{pill}</div> : null}
            </div>
          ) : null}
          {visibleSelected.length > 1 ? (
            <div className={styles.selection} role="status">
              <strong>{t('rl.sel.count', { count: visibleSelected.length })}</strong>
              <span>{t('rl.sel.hint')}</span>
              <button type="button" className={styles.textButton} onClick={() => setSelection(null)}>{t('rl.sel.clear')}</button>
            </div>
          ) : null}
          {changeRow}
          {listBody}
          {data && !empty ? <p className={styles.footnote}>{t('rl.foot')}</p> : null}
        </section>
        {showPanel ? (
          <div className={styles.panelArea}>
            <TransferPanel key={selectedIds.join(',')} {...panelProps} leads={panelLeads} variant="panel" grid={tablet} />
          </div>
        ) : null}
        <div className={styles.transfersArea}>{transfers}</div>
      </div>
      {bulkDialogs}
    </div>
  );
}
