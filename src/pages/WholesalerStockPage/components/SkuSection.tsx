import { CalendarX, CircleCheck, Clock4, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { productPath } from '../../../features/wholesalerCabinet/lib/cabinetPaths';
import type { StockLotView } from '../../../features/wholesalerCabinet/model/stockTypes';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDate, tashkentDay } from '../../../shared/lib/tashkentTime';
import { Badge, type BadgeTone } from '../../../shared/ui/Badge/Badge';
import { PillSelect } from '../../../shared/ui/PillSelect/PillSelect';
import { chipCounts, filterSkuRows, skuTotals, trackedLots, type SkuChip, type SkuRow } from '../model/stockView';
import styles from '../WholesalerStockPage.module.css';
import { SectionHead, Tag, Thumb } from './StockParts';

const CHIPS: readonly SkuChip[] = ['soldOut', 'expiry', 'defect'];
const day = (iso: string) => tashkentDay(`${iso}T12:00:00+05:00`);

interface SkuSectionProps {
  rows: readonly SkuRow[];
  lots: readonly StockLotView[];
  images: ReadonlyMap<string, string | null>;
  asOf: string;
  phone: boolean;
  productId: string;
  chip: SkuChip | null;
  onProduct: (id: string) => void;
  onChip: (chip: SkuChip | null) => void;
}

/**
 * «SKU bo‘yicha qoldiq» (optovik-qoldiq): mahsulot tanlovi, «Sotuvda 0 / Muddat < 60 kun / Brak bor» chiplari,
 * jadval (planshetda siljiydi, birinchi ustun qotgan) yoki telefon ro'yxati, jami va izoh. «Muddat < 60 kun» —
 * muddati kuzatiladigan partiyalar jadvali (holatlar 1.3 / 1.4).
 */
export function SkuSection({ rows, lots, images, asOf, phone, productId, chip, onProduct, onChip }: SkuSectionProps) {
  const { t } = useTranslation();
  const counts = chipCounts(rows, lots);
  const visible = filterSkuRows(rows, productId, chip);
  const filtered = Boolean(productId || chip);
  const totals = skuTotals(rows);
  const dash = t('wc.stock.dash');
  const clear = () => { onProduct(''); onChip(null); };

  return (
    <section className={cabinet.card} aria-labelledby="stock-sku" data-testid="stock-sku">
      <SectionHead id="stock-sku" title={t('wc.stock.sku.title')} sub={t('wc.stock.sku.sub', { time: asOf })} />
      <div className={styles.body}>
        <div className={styles.filters}>
          <PillSelect
            className={styles.pill}
            label={t('wc.stock.sku.product')}
            value={productId}
            onChange={onProduct}
            onClear={() => onProduct('')}
            clearLabel={t('wc.stock.sku.clear')}
            options={[{ value: '', label: t('wc.stock.sku.all') }, ...rows.map((row) => ({ value: row.productId, label: row.name }))]}
          />
          <span className={styles.divider} aria-hidden />
          {CHIPS.map((key) => (
            <button key={key} type="button" className={styles.chip} aria-pressed={chip === key} onClick={() => onChip(chip === key ? null : key)} data-testid={`stock-chip-${key}`}>
              {t(`wc.stock.chip.${key}`)}<span>{counts[key]}</span>
            </button>
          ))}
        </div>

        {chip === 'expiry' ? <ExpiryTable lots={trackedLots(lots).filter((lot) => !productId || lot.productId === productId)} />
          : !visible.length ? (
            <p className={styles.empty}>
              {t('wc.stock.sku.empty')}{' '}
              <button type="button" className={styles.linkButton} onClick={clear}>{t('wc.stock.sku.clear')}</button>
            </p>
          ) : phone ? (
            <ul className={styles.list}>
              {visible.map((row) => (
                <li key={row.productId}>
                  <Link className={styles.listItem} to={productPath(row.productId)}>
                    <span className={styles.listTop}>
                      <span className={styles.listTitle}>{row.name}</span>
                      <span className={styles.listValue}>
                        {row.soldOut ? <Tag tone="neutral">{t('wc.stock.sku.out')}</Tag> : null}
                        <span className={styles.listTitle}>{row.available}</span>
                        <span data-unit>{t('wc.stock.sku.onSale')}</span>
                      </span>
                    </span>
                    <dl className={styles.listGrid}>
                      <div><dt>{t('wc.stock.col.onHand')}</dt><dd>{row.onHand}</dd></div>
                      <div><dt>{t('wc.stock.col.reserved')}</dt><dd>{row.reserved}</dd></div>
                      <div><dt>{t('wc.stock.sku.incomingShort')}</dt><dd>{row.inTransit}</dd></div>
                      <div><dt>{t('wc.stock.col.returning')}</dt><dd>{row.returning ?? dash}</dd></div>
                      <div><dt>{t('wc.stock.col.defect')}</dt><dd>{row.defective}</dd></div>
                      <div><dt>{t('wc.stock.sku.barcode')}</dt><dd>{row.barcode ? row.barcode.slice(-4) : dash}</dd></div>
                    </dl>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className={cabinet.tableWrap}>
              <table className={`${cabinet.table} ${styles.grid}`} data-wide>
                <caption className={cabinet.visuallyHidden}>{t('wc.stock.sku.title')}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t('wc.stock.col.product')}</th>
                    <th scope="col" data-end>{t('wc.stock.col.onHand')}</th>
                    <th scope="col" data-end>{t('wc.stock.col.reserved')}</th>
                    <th scope="col" data-end>{t('wc.stock.col.available')}</th>
                    <th scope="col" data-end>{t('wc.stock.col.incoming')}</th>
                    <th scope="col" data-end>{t('wc.stock.col.returning')}</th>
                    <th scope="col" data-end>{t('wc.stock.col.defect')}</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row) => (
                    <tr key={row.productId} data-testid="stock-sku-row">
                      <td data-wrap>
                        <Link className={styles.product} to={productPath(row.productId)}>
                          <Thumb src={images.get(row.productId) ?? null} />
                          <span className={styles.stack} data-strong>
                            <span className={styles.productName}>{row.name}</span>
                            <span>{row.barcode ?? dash}</span>
                          </span>
                        </Link>
                      </td>
                      <td data-end>{row.onHand}</td>
                      <td data-end>{row.reserved}</td>
                      <td data-end>
                        {row.soldOut ? (
                          <span className={styles.soldOut}><Tag tone="neutral">{t('wc.stock.sku.out')}</Tag><strong>{row.available}</strong></span>
                        ) : <strong className={styles.strong}>{row.available}</strong>}
                      </td>
                      <td data-end><Stack value={row.inTransit} sub={row.incoming.join(', ')} /></td>
                      <td data-end>{row.returning ?? dash}</td>
                      <td data-end><Stack value={row.defective} sub={row.defective > 0 ? row.defectRefs.join(', ') : ''} /></td>
                    </tr>
                  ))}
                  {filtered ? null : (
                    <tr className={styles.totalRow}>
                      <td>{t('wc.stock.sku.total', { count: totals.count })}</td>
                      <td data-end>{totals.onHand}</td>
                      <td data-end>{totals.reserved}</td>
                      <td data-end>{totals.available}</td>
                      <td data-end>{totals.inTransit}</td>
                      <td data-end>{totals.returning ?? dash}</td>
                      <td data-end>{totals.defective}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        {chip === 'expiry' ? null : <p className={styles.legend}>{t('wc.stock.sku.legend')}</p>}
      </div>
    </section>
  );
}

/** Qiymat va ostida raqamlar («100 / P-0112»); raqam bo'lmasa — faqat qiymat. */
function Stack({ value, sub }: { value: number; sub: string }) {
  if (!sub) return <>{value}</>;
  return (
    <span className={styles.stack}>
      <span>{value}</span>
      <span>{sub}</span>
    </span>
  );
}

const EXPIRY_BADGE: Record<'WITHDRAWN' | 'ON_SALE' | 'WARNING', { tone: BadgeTone; icon: LucideIcon; key: 'wc.lot.WITHDRAWN' | 'wc.lot.ON_SALE' | 'wc.stock.expiry.warningBadge' }> = {
  WITHDRAWN: { tone: 'danger', icon: CalendarX, key: 'wc.lot.WITHDRAWN' },
  ON_SALE: { tone: 'success', icon: CircleCheck, key: 'wc.lot.ON_SALE' },
  WARNING: { tone: 'warning', icon: Clock4, key: 'wc.stock.expiry.warningBadge' },
};

/** Muddati kuzatiladigan partiyalar (holatlar 1.3 / 1.4): holat belgisi, muddat va sotuvdan chiqish kuni. */
function ExpiryTable({ lots }: { lots: readonly StockLotView[] }) {
  const { t } = useTranslation();
  const today = tashkentDate();
  if (!lots.length) return <p className={styles.empty}>{t('wc.stock.expiry.none')}</p>;
  return (
    <div className={cabinet.tableWrap} data-testid="stock-expiry-table">
      <table className={`${cabinet.table} ${styles.grid}`}>
        <caption className={cabinet.visuallyHidden}>{t('wc.stock.expiry.caption')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('wc.stock.expiry.lot')}</th>
            <th scope="col">{t('wc.stock.expiry.status')}</th>
            <th scope="col">{t('wc.stock.expiry.date')}</th>
            <th scope="col" data-end>{t('wc.stock.expiry.onHand')}</th>
          </tr>
        </thead>
        <tbody>
          {lots.map((lot) => {
            const kind = lot.status === 'WITHDRAWN' ? 'WITHDRAWN' : lot.expiryWarning ? 'WARNING' : 'ON_SALE';
            const badge = EXPIRY_BADGE[kind];
            const saleUntil = lot.saleUntil ? day(lot.saleUntil) : t('wc.stock.dash');
            const days = lot.daysLeft ?? 0;
            const sub = kind === 'WITHDRAWN'
              ? `${t('wc.stock.expiry.daysLeft', { days })} · ${t(lot.saleUntil && lot.saleUntil < today ? 'wc.stock.expiry.saleUntilPast' : 'wc.stock.expiry.saleUntil', { date: saleUntil })}`
              : kind === 'WARNING'
                ? t('wc.stock.expiry.saleUntilSoon', { days: lot.saleUntil ? Math.max(0, Math.round((Date.parse(lot.saleUntil) - Date.parse(today)) / 86_400_000)) : 0, date: saleUntil })
                : `${t('wc.stock.expiry.days', { days })} · ${t('wc.stock.expiry.saleUntil', { date: saleUntil })}`;
            return (
              <tr key={lot.id}>
                <td>
                  <span className={styles.stack} data-strong>
                    <span>{lot.number}</span>
                    <span>{lot.productName}</span>
                  </span>
                </td>
                <td><Badge tone={badge.tone} icon={badge.icon}>{t(badge.key)}</Badge></td>
                <td data-wrap>
                  <span className={styles.stack} data-strong>
                    <span>{lot.expiryDate ? day(lot.expiryDate) : t('wc.stock.dash')}</span>
                    <span>{sub}</span>
                  </span>
                </td>
                <td data-end><strong className={styles.strong}>{lot.onHand}</strong></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
