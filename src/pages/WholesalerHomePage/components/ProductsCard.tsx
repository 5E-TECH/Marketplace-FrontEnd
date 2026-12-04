import { ChevronRight, PackagePlus, Plus } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import type { CabinetProduct, StockTotals } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import { productPath } from '../../../features/wholesalerCabinet/lib/cabinetPaths';
import { STOCK_FIELDS, sumTotals } from '../../../features/wholesalerCabinet/lib/panelStats';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import styles from '../WholesalerHomePage.module.css';

/** Jadval qatori: mahsulot (ro'yxatdan) + qoldiq (paneldan, variantlar yig'ilgan). */
export interface ProductStockRow {
  id: string;
  name: string;
  product: CabinetProduct | null;
  stock: StockTotals;
}

interface ProductsCardProps {
  rows: readonly ProductStockRow[] | null;
  /** Sotuvda emas: ko'rib chiqilmoqda, rad etildi, qoralama… */
  others: readonly CabinetProduct[];
  categories: ReadonlyMap<string, string>;
  asOf: string | null;
  phone: boolean;
  canRequest: boolean;
}

const COLUMNS: { field: (typeof STOCK_FIELDS)[number]; label: TranslationKey }[] = [
  { field: 'onHand', label: 'wc.home.products.colOnHand' },
  { field: 'reserved', label: 'wc.home.products.colReserved' },
  { field: 'available', label: 'wc.home.products.colAvailable' },
  { field: 'inTransit', label: 'wc.home.products.colInTransit' },
  { field: 'sold', label: 'wc.home.products.colSold' },
  { field: 'returned', label: 'wc.home.products.colReturned' },
  { field: 'defective', label: 'wc.home.products.colDefective' },
];

/**
 * «Mahsulotlar bo'yicha» (optovik-bosh): sotuvdagi mahsulotlar qoldig'i, dona. «Tayyor» = omborda − bandda; 0 bo'lsa
 * «Qoldiq tugagan». Sotuvda bo'lmaganlar pastda bir qatorda. Telefonda — karta ro'yxati.
 */
export function ProductsCard({ rows, others, categories, asOf, phone, canRequest }: ProductsCardProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const total = rows ? sumTotals(rows.map((row) => row.stock)) : null;
  const category = (product: CabinetProduct | null) => (product?.categoryId ? categories.get(product.categoryId) : null) ?? t('wc.home.products.noCategory');
  const meta = (row: ProductStockRow, withBase: boolean) => {
    const price = row.product?.approvedPrice;
    if (!price) return t('wc.home.products.metaNoPrice', { category: category(row.product) });
    return withBase && row.product?.basePrice
      ? t('wc.home.products.metaPhone', { category: category(row.product), base: formatMoney(row.product.basePrice), price: formatMoney(price) })
      : t('wc.home.products.meta', { category: category(row.product), price: formatMoney(price) });
  };
  const badge = (row: ProductStockRow) => {
    const status = row.product?.status;
    if (status && status !== 'ACTIVE') return <StatusBadge family="product" code={status} />;
    return row.stock.available <= 0 ? <StatusBadge family="product" code="OUT_OF_STOCK" /> : null;
  };
  const notOnSale = others.map((product) => `${product.name} — ${t(`wc.home.products.state.${product.status}` as TranslationKey)}`).join(', ');

  return (
    <section className={cabinet.card} aria-labelledby="wc-home-products">
      <div className={cabinet.cardHead}>
        <div className={cabinet.cardTitle}>
          <h2 id="wc-home-products">{t('wc.home.products.title')}</h2>
          <span className={cabinet.cardSub}>{asOf ? t('wc.home.products.sub', { time: asOf }) : t('wc.panel.pcs')}</span>
        </div>
        <div className={cabinet.cardActions}>
          <Link to="/wholesaler/products/new" className={phone ? cabinet.button : cabinet.smallButton}>
            <Plus aria-hidden />
            {t('wc.home.products.propose')}
          </Link>
          {phone || !canRequest ? null : (
            <Link to="/wholesaler/shipments/new" className={cabinet.smallPrimary}>
              <PackagePlus aria-hidden />
              {t('wc.home.products.request')}
            </Link>
          )}
        </div>
      </div>

      {rows && rows.length === 0 ? (
        <div className={styles.emptyShip}>
          <strong>{t('wc.home.products.empty')}</strong>
          <p>{t('wc.home.products.emptyText')}</p>
        </div>
      ) : phone ? (
        <ul className={cabinet.phoneList}>
          {rows === null
            ? [0, 1, 2].map((index) => <li key={index} className={cabinet.phoneItem}><span className={styles.bone} data-size="row" /><span className={styles.bone} data-size="line" /></li>)
            : rows.map((row) => (
                <li key={row.id}>
                  <Link to={productPath(row.id)} className={cabinet.phoneItem}>
                    <span className={cabinet.phoneTop}>
                      <span className={cabinet.phoneName}>{row.name}</span>
                      {badge(row)}
                    </span>
                    <span className={cabinet.phoneMeta}>{meta(row, true)}</span>
                    <dl className={cabinet.phoneGrid}>
                      {COLUMNS.map((column) => (
                        <div key={column.field}>
                          <dt>{t(column.label)}</dt>
                          <dd>{formatMoney(row.stock[column.field])}</dd>
                        </div>
                      ))}
                    </dl>
                  </Link>
                </li>
              ))}
          {total && rows && rows.length ? (
            <li className={cabinet.phoneItem}>
              <span className={cabinet.phoneName}>{t('wc.home.products.totalPhone', { count: rows.length })}</span>
              <dl className={cabinet.phoneGrid} data-total>
                {COLUMNS.map((column) => (
                  <div key={column.field}>
                    <dt>{t(column.label)}</dt>
                    <dd>{formatMoney(total[column.field])}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ) : null}
        </ul>
      ) : (
        <div className={cabinet.tableWrap}>
          <table className={cabinet.table}>
            <caption className={cabinet.visuallyHidden}>{t('wc.home.products.caption')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('wc.home.products.colProduct')}</th>
                <th scope="col" data-end>{t('wc.home.products.colBase')}</th>
                {COLUMNS.map((column) => <th key={column.field} scope="col" data-end>{t(column.label)}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows === null
                ? [0, 1, 2].map((index) => (
                    <tr key={index}>
                      <td data-tall><span className={styles.bone} data-size="line" /></td>
                      {[...Array(COLUMNS.length + 1).keys()].map((cell) => <td key={cell} data-end><span className={styles.bone} data-size="small" /></td>)}
                    </tr>
                  ))
                : rows.map((row) => (
                    <tr key={row.id} className={cabinet.clickRow} onClick={() => void navigate(productPath(row.id))}>
                      <td data-tall>
                        <span className={cabinet.cellStack}>
                          <span className={cabinet.cellName}>
                            <Link to={productPath(row.id)} className={cabinet.rowLink} onClick={(event) => event.stopPropagation()}>{row.name}</Link>
                            {badge(row)}
                          </span>
                          <span className={cabinet.cellSub}>{meta(row, false)}</span>
                        </span>
                      </td>
                      <td data-end>{row.product?.basePrice ? t('wc.panel.sum', { amount: formatMoney(row.product.basePrice) }) : t('wc.panel.dash')}</td>
                      {COLUMNS.map((column) => (
                        <td key={column.field} data-end>
                          {column.field === 'onHand' ? <strong>{formatMoney(row.stock.onHand)}</strong> : formatMoney(row.stock[column.field])}
                        </td>
                      ))}
                    </tr>
                  ))}
            </tbody>
            {total && rows && rows.length ? (
              <tfoot>
                <tr>
                  <td><strong>{t('wc.home.products.total')}</strong></td>
                  <td />
                  {COLUMNS.map((column) => <td key={column.field} data-end><strong>{formatMoney(total[column.field])}</strong></td>)}
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      )}

      {others.length || rows?.length ? (
        <div className={cabinet.footRow}>
          <p>{others.length ? t('wc.home.products.notOnSale', { count: others.length, list: notOnSale }) : null}</p>
          <Link to="/wholesaler/products" className={cabinet.link}>
            {t('wc.home.products.allLink')}
            <ChevronRight aria-hidden />
          </Link>
        </div>
      ) : null}
      <p className={cabinet.note}>{t('wc.home.products.note')}</p>
    </section>
  );
}
