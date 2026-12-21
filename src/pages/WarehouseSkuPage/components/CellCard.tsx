import { CircleMinus, Ellipsis, Package, Printer, ScanBarcode } from 'lucide-react';
import { useSkuBatches } from '../../../features/skuCells/api/skuCellsQueries';
import type { WarehouseCell } from '../../../features/skuCells/model/skuCellsTypes';
import { isCellOccupied } from '../../../features/skuCells/lib/skuView';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import styles from '../WarehouseSkuPage.module.css';
import { dayOf, useCellDescription } from './hooks';

interface CellCardProps {
  cell: WarehouseCell;
  /** `stock` — ma'lumotnoma yo'q (404): yacheyka qoldiqdan topildi. */
  fromStock: boolean;
  phone: boolean;
  onOpenSku: (variantId: string) => void;
  onPrint: (code: string) => void;
  onActions: (cell: WarehouseCell) => void;
}

/** «partiya P-0097» — yacheykadagi tovarning qoldiqdagi partiyasi (bir nechta bo'lsa soni); bilinmasa hech narsa. */
function BatchNote({ variantId }: { variantId: string }) {
  const { t } = useTranslation();
  const batches = useSkuBatches(variantId);
  const inStock = (batches.data?.items ?? []).filter((batch) => batch.state === 'IN_STOCK' && batch.quantity > 0 && batch.batch);
  if (!inStock.length) return null;
  return <span className={styles.small}>{inStock.length === 1 ? t('skc.cell.batchOne', { batch: inStock[0].batch }) : t('skc.cell.batchMany', { count: inStock.length })}</span>;
}

/** Yacheyka skani (ombor-sku 1-bo'lim): undagi tovar (yoki bo'sh), yorliq, joylashgan SKU; SKU ni ochish va yorliq. */
export function CellCard({ cell, fromStock, phone, onOpenSku, onPrint, onActions }: CellCardProps) {
  const { t } = useTranslation();
  const describe = useCellDescription();
  const occupied = isCellOccupied(cell);
  const label = fromStock ? t('skc.cell.labelUnknown') : cell.labelPrintedAt ? t('skc.cell.labelPrinted', { date: dayOf(cell.labelPrintedAt) }) : t('skc.cell.labelMissing');
  const first = cell.skus[0];
  return (
    <section className={styles.card} aria-labelledby="skc-cell-title" data-testid="cell-card" data-cell={cell.code}>
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}>
          <h2 id="skc-cell-title">{t('skc.cell.title', { code: cell.code })}</h2>
          {describe(cell.code) ? <span className={styles.sub}>{describe(cell.code)}</span> : null}
        </div>
        <div className={styles.headActions}>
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
                <BatchNote variantId={sku.variantId} />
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
        <div><span>{t('skc.cell.label')}</span><strong className={!fromStock && !cell.labelPrintedAt ? styles.warn : undefined}>{label}</strong></div>
        {occupied
          ? <div><span>{t('skc.cell.skus')}</span><strong>{t('skc.cell.skusCount', { count: cell.skus.length })}</strong></div>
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
