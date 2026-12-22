import { Ban, CircleMinus, Ellipsis, Package, Printer, ScanBarcode } from 'lucide-react';
import { useCodeLookup } from '../../../features/skuCells/api/skuCellsQueries';
import type { CellSku, WarehouseCell } from '../../../features/skuCells/model/skuCellsTypes';
import { isCellOccupied } from '../../../features/skuCells/lib/skuView';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import styles from '../WarehouseSkuPage.module.css';
import { dayOf, useCellDescription } from './hooks';

interface CellCardProps {
  cell: WarehouseCell;
  /** `stock` — ma'lumotnoma yo'q (404): yacheyka qoldiqdan topildi. */
  fromStock: boolean;
  /** Server yorliq belgisini beradimi (taklif §5); bermasa yorliq holati «—». */
  labels: boolean;
  phone: boolean;
  onOpenSku: (variantId: string) => void;
  onPrint: (code: string) => void;
  onActions: (cell: WarehouseCell) => void;
}

/** «partiya P-0097» — shu yacheykadagi partiya (BE-59 yacheyka skani; bir nechta bo'lsa soni); bilinmasa hech narsa. */
function BatchNote({ sku }: { sku: CellSku }) {
  const { t } = useTranslation();
  if (!sku.batches.length) return null;
  return <span className={styles.small}>{sku.batches.length === 1 ? t('skc.cell.batchOne', { batch: sku.batches[0] }) : t('skc.cell.batchMany', { count: sku.batches.length })}</span>;
}

/**
 * Yacheyka skani (ombor-sku 1-bo'lim): undagi tovar (yoki bo'sh), yorliq, joylashgan SKU; SKU ni ochish va yorliq.
 * Ma'lumotnomadan tanlanganda — BE-59 yacheyka skani (`?type=cell`): har tovarning shu yacheykadagi donasi va partiyasi.
 */
export function CellCard({ cell: base, fromStock, labels, phone, onOpenSku, onPrint, onActions }: CellCardProps) {
  const { t } = useTranslation();
  const describe = useCellDescription();
  const lookup = useCodeLookup(base.code, 'cell', base.id !== null);
  const server = lookup.data?.kind === 'cell' ? lookup.data.cell : null;
  const cell: WarehouseCell = server
    ? { ...server, labelPrintedAt: server.labelPrintedAt ?? base.labelPrintedAt, skus: server.skus.map((sku) => ({ ...sku, barcode: sku.barcode ?? base.skus.find((item) => item.variantId === sku.variantId)?.barcode ?? null })) }
    : base;
  const occupied = isCellOccupied(cell);
  const label = fromStock || !labels ? t('skc.cell.labelUnknown') : cell.labelPrintedAt ? t('skc.cell.labelPrinted', { date: dayOf(cell.labelPrintedAt) }) : t('skc.cell.labelMissing');
  const first = cell.skus[0];
  return (
    <section className={styles.card} aria-labelledby="skc-cell-title" data-testid="cell-card" data-cell={cell.code}>
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}>
          <h2 id="skc-cell-title">{t('skc.cell.title', { code: cell.code })}</h2>
          {describe(cell.code) ? <span className={styles.sub}>{describe(cell.code)}</span> : null}
        </div>
        <div className={styles.headActions}>
          {cell.isActive ? null : <span className={styles.badge} data-tone="warning" data-testid="cell-inactive"><Ban aria-hidden />{t('skc.cell.inactive')}</span>}
          <span className={styles.badge} data-tone={occupied ? 'info' : undefined}>
            {occupied ? <Package aria-hidden /> : <CircleMinus aria-hidden />}{t(occupied ? 'skc.cell.occupied' : 'skc.cell.free')}
          </span>
          {phone ? (
            <button type="button" className={styles.iconButton} aria-label={t('skc.cell.actions', { code: cell.code })} onClick={() => onActions(cell)}>
              <Ellipsis aria-hidden />
            </button>
          ) : null}
        </div>
      </div>
      {occupied ? (
        <div>
          {cell.skus.map((sku) => (
            <div key={sku.variantId} className={styles.productRow}>
              <button type="button" className={`${styles.rowButton} ${styles.stack}`} onClick={() => onOpenSku(sku.variantId)}>
                <span className={styles.strong}>{sku.productName}</span>
                <span className={styles.small}>{sku.barcode ?? sku.sku ?? '—'}</span>
              </button>
              <span className={styles.qty}>
                <strong>{sku.onHand}<span>{'\u00a0'}{t('skc.unit')}</span></strong>
                <BatchNote sku={sku} />
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className={styles.emptyCell}>
          <span aria-hidden><Package /></span>
          <div>
            <strong>{t('skc.cell.emptyTitle')}</strong>
            <p>{t('skc.cell.emptyText')}</p>
          </div>
        </div>
      )}
      <div className={styles.factRows}>
        <div><span>{t('skc.cell.label')}</span><strong className={!fromStock && labels && !cell.labelPrintedAt ? styles.warn : undefined}>{label}</strong></div>
        {occupied
          ? <div><span>{t('skc.cell.skus')}</span><strong>{t('skc.cell.skusCount', { count: Math.max(cell.skuCount, cell.skus.length) })}</strong></div>
          : <div><span>{t('skc.cell.created')}</span><strong>{dayOf(cell.createdAt)}</strong></div>}
      </div>
      {fromStock ? <p className={styles.footnote}>{t('skc.cell.fromStock')}</p> : null}
      <div className={styles.actions}>
        {first ? <button type="button" className={styles.secondary} onClick={() => onOpenSku(first.variantId)}><ScanBarcode aria-hidden />{t('skc.cell.openSku')}</button> : null}
        <button type="button" className={styles.secondary} onClick={() => onPrint(cell.code)}>
          <Printer aria-hidden />{t(cell.labelPrintedAt ? 'skc.cell.reprint' : 'skc.cell.print')}
        </button>
      </div>
    </section>
  );
}
