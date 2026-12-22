import { useQueryClient } from '@tanstack/react-query';
import { Plus, RefreshCw, Search, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAwaitingShipments } from '../../features/inbound/api/inboundQueries';
import { useCellsDirectory, useCodeLookup, useSkuRowsQuery } from '../../features/skuCells/api/skuCellsQueries';
import { findCell, incomingFor, mergeScan, nextIncomingByVariant, resolveScan } from '../../features/skuCells/lib/skuView';
import type { SkuRow, WarehouseCell } from '../../features/skuCells/model/skuCellsTypes';
import { ScanField } from '../../features/warehouse/ui/ScanField';
import { ScannerStatus } from '../../features/warehouse/ui/WarehouseTopStatus';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDate } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { PageActionBar } from '../../shared/ui/PageActionBar/PageActionBar';
import { CellCard } from './components/CellCard';
import { AddCellDialog, CellActionsSheet, CellActiveDialog, CellLabelsDialog, EditCellDialog } from './components/CellDialogs';
import { CellsTab } from './components/CellsTab';
import type { CellAction } from './components/hooks';
import { MovementsCard } from './components/MovementsCard';
import { SkuCard } from './components/SkuCard';
import { AdjustDialog, MoveDialog, SkuLabelDialog, SkuThermalLabelDialog } from './components/SkuDialogs';
import { SkuList } from './components/SkuList';
import { Skeleton } from './components/common';
import styles from './WarehouseSkuPage.module.css';

type Tab = 'sku' | 'cells';

type DialogState =
  | { kind: 'move' | 'label' | 'adjust'; row: SkuRow }
  | { kind: 'thermalLabel'; row: SkuRow; copies: number }
  | { kind: 'addCell' }
  | { kind: 'editCell' | 'deactivateCell' | 'activateCell' | 'cellActions'; cell: WarehouseCell }
  | { kind: 'cellLabels'; codes: string[] };

interface LastScan {
  at: number;
  code: string;
}

const LAST_SCAN_KEY = 'elchi.skuCells.lastScan';

function readLastScan(): LastScan | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(LAST_SCAN_KEY) ?? 'null') as LastScan | null;
    return value && typeof value.at === 'number' && typeof value.code === 'string' ? value : null;
  } catch {
    return null;
  }
}

/** «Oxirgi skan» shu sessiya ichida saqlanadi (sahifaga qaytilganda ko'rinadi). */
function saveLastScan(code: string): LastScan {
  const entry = { at: Date.now(), code };
  try {
    sessionStorage.setItem(LAST_SCAN_KEY, JSON.stringify(entry));
  } catch {
    // Saqlab bo'lmasa — faqat shu sahifada ko'rinadi.
  }
  return entry;
}

/**
 * «SKU va yacheykalar» (omborchi; ombor-sku №210 + ombor-yacheykalar №211). Bitta sahifa, ikki tab: SKU
 * (skan, SKU kartasi, partiyalar, harakatlar, Hamma SKU) va Yacheykalar (xarita, ma'lumotnoma, yorliqlar). Skan
 * qoldiq va ma'lumotnomadan darhol topiladi (TC1: karta 1 s ichida), BE-59 kod skani (`GET /warehouse/sku/{code}`)
 * uni tasdiqlaydi yoki aniqlaydi (noma'lum kod, katalogdagi qoldiqsiz SKU, bir nechta tovardagi shtrix-kod); hamma son
 * serverdan. Tanlov URL da: `?code=` — oxirgi skan, `?sku=` / `?cell=` — ro'yxat yoki xaritadan tanlangan.
 */
export default function WarehouseSkuPage() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'cells' ? 'cells' : 'sku';
  const code = params.get('code');
  const skuId = params.get('sku');
  const cellParam = params.get('cell');
  const movesOpen = params.get('moves') === '1';
  const today = tashkentDate();
  const skus = useSkuRowsQuery();
  const cells = useCellsDirectory(skus.data);
  const awaiting = useAwaitingShipments();
  const [last, setLast] = useState<LastScan | null>(readLastScan);
  const [dialog, setDialog] = useState<DialogState | null>(null);

  const update = (next: Record<string, string | null>) => {
    setParams((current) => {
      const result = new URLSearchParams(current);
      Object.entries(next).forEach(([key, value]) => (value === null ? result.delete(key) : result.set(key, value)));
      return result;
    }, { replace: true });
  };

  // Yacheykalar ma'lumotnomasi xato bersa ham SKU skani ishlaydi (yacheyka kodi tanilmaydi, xato blokda ko'rinadi).
  const ready = Boolean(skus.data) && (cells.data !== undefined || cells.isError);
  const resolveCode = (value: string) => resolveScan(value, skus.data ?? [], cells.data);
  const lookup = useCodeLookup(code);
  // Server javobi kelguncha — mahalliy natija; server xatosi (tarmoq) bo'lsa ham mahalliy natija qoladi.
  const server = lookup.isError ? null : lookup.data;
  const scan = code && ready ? mergeScan(resolveCode(code), server, skus.data ?? [], cells.data) : null;
  const unknown = scan?.kind === 'unknown' || scan?.kind === 'ambiguous' ? scan.code : null;
  const ambiguous = scan?.kind === 'ambiguous' ? scan.message : null;

  const onScan = (value: string) => {
    setLast(saveLastScan(value));
    const kind = ready ? resolveCode(value).kind : null;
    update({ code: value, sku: null, cell: null, moves: null, ...(kind === 'sku' ? { tab: null } : {}) });
  };
  const selectSku = (variantId: string) => update({ sku: variantId, code: null, cell: null, moves: null, tab: null });
  const selectCell = (value: string) => update({ cell: value, code: null, sku: null, moves: null });
  const switchTab = (next: Tab) => update({ tab: next === 'sku' ? null : next, ...(scan?.kind === 'sku' && next === 'cells' ? { code: null } : {}) });

  let lastLabel: string | null = null;
  if (last && ready) {
    const found = last.code === code && scan ? scan : resolveCode(last.code);
    lastLabel = found.kind === 'sku' ? found.row.name : t(found.kind === 'cell' ? 'skc.scan.lastCell' : 'skc.scan.lastUnknown');
  }

  const row = scan?.kind === 'sku' ? scan.row : (!code && skuId ? skus.data?.find((item) => item.variantId === skuId) ?? null : null);
  const cell = scan?.kind === 'cell' ? scan.cell : (!code && cellParam ? findCell(cells.data, cellParam) : null);
  const incoming = useMemo(() => (row ? incomingFor(row.variantId, awaiting.items) : []), [row, awaiting.items]);
  const nextIncoming = useMemo(() => nextIncomingByVariant(awaiting.items), [awaiting.items]);
  const fromStock = cells.data?.source === 'stock';
  const updatedAt = Math.max(skus.dataUpdatedAt, cells.dataUpdatedAt);

  const refresh = () => void Promise.all([
    client.invalidateQueries({ queryKey: ['admin-inventory'] }),
    client.invalidateQueries({ queryKey: ['warehouse-cells'] }),
    awaiting.refetch(),
  ]);

  const onCellAction = (action: CellAction, target: WarehouseCell) => {
    if (action === 'print') setDialog({ kind: 'cellLabels', codes: [target.code] });
    else if (action === 'openSku' && target.skus[0]) selectSku(target.skus[0].variantId);
    else if (action === 'edit') setDialog({ kind: 'editCell', cell: target });
    else if (action === 'deactivate') setDialog({ kind: 'deactivateCell', cell: target });
    else if (action === 'activate') setDialog({ kind: 'activateCell', cell: target });
  };

  const tabs = (
    <div className={styles.tabs} role="tablist" aria-label={t('skc.tabsAria')}>
      {([['sku', 'skc.tab.sku', skus.data?.length], ['cells', 'skc.tab.cells', cells.data?.items.length]] as const).map(([key, label, count]) => (
        <button key={key} type="button" role="tab" className={styles.tab} aria-selected={tab === key} onClick={() => switchTab(key)}>
          {t(label)}<span className={styles.count}>{count ?? '—'}</span>
        </button>
      ))}
    </div>
  );
  const updated = (
    <div className={styles.updated}>
      <span>{t('skc.updated')} <strong>{updatedAt ? tashkentClock(updatedAt) : '—'}</strong></span>
      <button type="button" className={styles.refresh} onClick={refresh}><RefreshCw aria-hidden />{t('skc.refresh')}</button>
    </div>
  );
  const scanCard = (
    <section className={`${styles.card} ${styles.scanCard}`} aria-label={t('skc.scan.aria')} data-testid="sku-scan-card">
      <ScanField
        label={t('skc.scan.label')}
        labelExtra={phone ? <ScannerStatus /> : undefined}
        placeholder={t(phone ? 'skc.scan.placeholderPhone' : 'skc.scan.placeholder')}
        onScan={onScan}
        invalidCode={unknown}
        onInvalidClear={() => update({ code: null })}
        describedBy={unknown ? 'skc-unknown' : undefined}
        disabled={dialog !== null}
        testId="sku-scan"
      />
      {unknown ? <UnknownCode code={unknown} ambiguous={ambiguous} rows={skus.data ?? []} fromStock={fromStock} phone={phone} onSelect={selectSku} /> : null}
      <p className={styles.scanFoot}>
        <span>{t('skc.scan.hint')}</span>
        {last ? <span data-testid="sku-last-scan">{t('skc.scan.last', { time: tashkentClock(last.at) })} <strong>{last.code}</strong>{lastLabel ? ` → ${lastLabel}` : ''}</span> : null}
      </p>
    </section>
  );

  let result = null;
  if (!unknown) {
    if (cell) {
      result = <CellCard cell={cell} fromStock={fromStock} labels={cells.data?.labels ?? false} phone={phone} onOpenSku={selectSku} onPrint={(code) => setDialog({ kind: 'cellLabels', codes: [code] })} onActions={(target) => setDialog({ kind: 'cellActions', cell: target })} />;
    } else if (row && (tab === 'sku' || scan?.kind === 'sku')) {
      result = (
        <>
          <SkuCard
            row={row}
            today={today}
            incoming={incoming}
            phone={phone}
            movesOpen={movesOpen}
            onMove={() => setDialog({ kind: 'move', row })}
            onPrint={() => setDialog({ kind: 'label', row })}
            onAdjust={() => setDialog({ kind: 'adjust', row })}
            onToggleMoves={() => update({ moves: movesOpen ? null : '1' })}
          />
          {movesOpen ? <MovementsCard key={row.variantId} row={row} today={today} phone={phone} /> : null}
        </>
      );
    } else if (tab === 'sku' && !skus.data && skus.isPending) {
      result = (
        <section className={styles.card} aria-labelledby="skc-sku-loading">
          <div className={styles.cardTitle}><h2 id="skc-sku-loading">{t('skc.sku.loadingTitle')}</h2><span className={styles.sub}>{t('skc.loading')}</span></div>
          <div className={styles.skeletonPanels} role="status" aria-label={t('skc.sku.loadingAria')}><span /><span /><span /></div>
          <Skeleton rows={3} label={t('skc.loading')} />
        </section>
      );
    }
  }

  return (
    <div className={styles.page} data-testid="sku-page" data-tab={tab}>
      {phone ? scanCard : null}
      <div className={styles.head}>
        {tabs}
        {phone ? null : updated}
      </div>
      {phone ? updated : scanCard}
      {result}
      {tab === 'sku' ? (
        <SkuList
          rows={skus.data}
          isPending={skus.isPending}
          error={skus.error}
          lastSuccessAt={skus.dataUpdatedAt}
          onRetry={() => void skus.refetch()}
          selectedId={row?.variantId ?? null}
          incoming={nextIncoming}
          today={today}
          phone={phone}
          onSelect={selectSku}
        />
      ) : (
        <CellsTab
          directory={cells.data}
          isPending={cells.isPending || skus.isPending}
          error={cells.error ?? skus.error}
          lastSuccessAt={cells.dataUpdatedAt}
          onRetry={() => void Promise.all([cells.refetch(), skus.refetch()])}
          phone={phone}
          selected={cell?.code ?? null}
          onSelect={selectCell}
          onAction={onCellAction}
          onAdd={() => setDialog({ kind: 'addCell' })}
          onPrintLabels={(codes) => setDialog({ kind: 'cellLabels', codes })}
        />
      )}
      {tab === 'cells' && phone ? (
        <PageActionBar>
          <button type="button" className={`${styles.primary} ${styles.barPrimary}`} onClick={() => setDialog({ kind: 'addCell' })}><Plus aria-hidden />{t('skc.cells.add')}</button>
        </PageActionBar>
      ) : null}

      {dialog?.kind === 'move' ? <MoveDialog row={dialog.row} directory={cells.data} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === 'label' ? <SkuLabelDialog row={dialog.row} onClose={() => setDialog(null)} onThermal={(copies) => setDialog({ kind: 'thermalLabel', row: dialog.row, copies })} /> : null}
      {dialog?.kind === 'thermalLabel' ? <SkuThermalLabelDialog row={dialog.row} copies={dialog.copies} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === 'adjust' ? <AdjustDialog row={dialog.row} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === 'addCell' ? <AddCellDialog directory={cells.data} onClose={() => setDialog(null)} onPrint={(codes) => setDialog({ kind: 'cellLabels', codes })} /> : null}
      {dialog?.kind === 'editCell' ? <EditCellDialog cell={dialog.cell} directory={cells.data} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === 'deactivateCell' || dialog?.kind === 'activateCell' ? <CellActiveDialog cell={dialog.cell} active={dialog.kind === 'activateCell'} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === 'cellLabels' ? <CellLabelsDialog codes={dialog.codes} directory={cells.data} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === 'cellActions' ? <CellActionsSheet cell={dialog.cell} fromStock={fromStock} onAction={(action) => onCellAction(action, dialog.cell)} onClose={() => setDialog(null)} /> : null}
    </div>
  );
}

/**
 * Noma'lum kod (ombor-sku 1-bo'lim): ogohlantirish va nom bo'yicha qidiruv (kod o'qilmasa). `ambiguous` — shtrix-kod
 * bir nechta tovarda (BE-59 409 `AMBIGUOUS_CODE`): server xabari, SKU ni skanerlash yoki nom bo'yicha tanlash.
 */
function UnknownCode({ code, ambiguous, rows, fromStock, phone, onSelect }: { code: string; ambiguous: string | null; rows: SkuRow[]; fromStock: boolean; phone: boolean; onSelect: (variantId: string) => void }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const found = needle ? rows.filter((row) => [row.name, row.barcode, row.sku].some((value) => value?.toLowerCase().includes(needle))).slice(0, 6) : [];
  return (
    <>
      <div className={styles.alert} id="skc-unknown" role="alert" data-testid="sku-unknown">
        <TriangleAlert aria-hidden />
        <div className={styles.alertBody}>
          <p className={styles.alertTitle}>{t(ambiguous ? 'skc.unknown.ambiguousTitle' : 'skc.unknown.title')}</p>
          <p>{ambiguous ?? t('skc.unknown.text', { code })}</p>
          {fromStock ? <p>{t('skc.unknown.cellsMissing')}</p> : null}
        </div>
      </div>
      <div className={styles.searchBlock}>
        <label className={styles.searchLabel} htmlFor="skc-unknown-search">{t('skc.unknown.searchLabel')}</label>
        <span className={styles.search}>
          <Search aria-hidden />
          <input id="skc-unknown-search" type="search" aria-label={t('skc.search.aria')} placeholder={t(phone ? 'skc.unknown.searchPlaceholderPhone' : 'skc.unknown.searchPlaceholder')} value={query} onChange={(event) => setQuery(event.target.value)} />
        </span>
        {needle ? (
          found.length ? (
            <ul className={styles.found}>
              {found.map((row) => (
                <li key={row.variantId}>
                  <button type="button" onClick={() => onSelect(row.variantId)}>
                    <span className={styles.stack}><span className={styles.strong}>{row.name}</span><span className={styles.small}>{row.barcode ?? row.sku ?? '—'}</span></span>
                    {row.cell ? <span className={styles.cellChip}>{row.cell}</span> : null}
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className={styles.columnNote}>{t('skc.unknown.noMatch')}</p>
        ) : null}
      </div>
    </>
  );
}
