import { notification } from 'antd';
import { BarChart3, Calendar, CircleAlert, Download, RotateCw } from 'lucide-react';
import { reportLine, type SalesSummary } from '../../../features/wholesalerCabinet/lib/ordersView';
import { periodLabel } from '../../../features/wholesalerCabinet/lib/panelStats';
import type { CabinetProduct } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { usePublicCategoryNames } from '../../../features/categories/api/categoryQueries';
import { saveCsv } from '../../../shared/api/download';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { buildCsv, csvFileName, type CsvColumn } from '../../../shared/lib/csv';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { PillSelect } from '../../../shared/ui/PillSelect/PillSelect';
import { PERIOD_KEYS, type PeriodKey } from '../model/filters';
import { salesRange, type SalesState } from '../model/sales';
import styles from '../WholesalerOrdersPage.module.css';
import { formulaOf } from '../model/orderText';

interface Props {
  products: readonly CabinetProduct[] | undefined;
  /** Hisobotdagi mahsulotlar (sotuvga chiqqanlari) — tartib: yozilgan summa, keyin id. */
  reportProducts: readonly CabinetProduct[];
  sales: SalesState;
  period: PeriodKey;
  today: string;
  onPeriod: (period: PeriodKey) => void;
  productsFailed: boolean;
  retryProducts: () => void;
}

interface ReportRow {
  id: string;
  name: string;
  category: string;
  price: number | null;
  line: ReturnType<typeof reportLine>;
}

/**
 * «Sotuv hisoboti» (E-Optovik-Tolovlar bo'limi): mahsulot bo'yicha jo'natildi / yetkazildi / rad / yo'lda / sotilish /
 * sizga yozildi, «Jami» qatori va CSV. Hamma son — BE-25 `/sales` javobi (davr bo'yicha), sahifa o'zi sanamaydi.
 */
export function SalesReport({ products, reportProducts, sales, period, today, onPeriod, productsFailed, retryProducts }: Props) {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const categories = usePublicCategoryNames();
  const range = products ? salesRange(period, products, today) : null;
  const periodText = (key: PeriodKey) => {
    if (key === 'all') return t('wo.all');
    const value = salesRange(key, [], today);
    return value.from === value.to ? periodLabel(value.from, value.to).slice(-10) : periodLabel(value.from, value.to);
  };

  const rows: ReportRow[] = sales.byProduct
    ? reportProducts
        .map((product) => ({
          id: product.id,
          name: product.name,
          category: (product.categoryId && categories.get(product.categoryId)) || t('wo.rep.noCategory'),
          price: product.basePrice,
          line: reportLine(sales.byProduct?.get(product.id) as SalesSummary),
        }))
        .sort((a, b) => b.line.credited.amount - a.line.credited.amount || Number(a.id) - Number(b.id) || a.id.localeCompare(b.id))
    : [];
  const total = sales.total ? reportLine(sales.total) : null;
  const loading = !productsFailed && (sales.pending || !products);
  const failed = productsFailed || (!sales.total && Boolean(sales.error));

  const creditedSub = (line: ReturnType<typeof reportLine>) => {
    if (!line.credited.units) return '';
    const summary = { credited: line.credited } as SalesSummary;
    return [formulaOf(summary), line.credited.reversedOrders.length ? t('wo.kpi.reversed', { count: line.credited.reversedOrders.length }) : ''].filter(Boolean).join(' · ');
  };
  const rate = (value: number | null) => (value === null ? t('wo.dash') : `${value}%`);
  const sum = (value: number) => t('wo.sum', { amount: formatMoney(value) });

  const downloadCsv = () => {
    if (!range || !total) return;
    const columns: CsvColumn<ReportRow>[] = [
      { header: t('wo.rep.col.product'), value: (row) => row.name },
      { header: t('wo.rep.col.price'), value: (row) => row.price },
      { header: t('wo.rep.col.sent'), value: (row) => row.line.sent },
      { header: t('wo.rep.col.delivered'), value: (row) => row.line.delivered },
      { header: t('wo.rep.col.refused'), value: (row) => row.line.refused },
      { header: t('wo.rep.col.inProgress'), value: (row) => row.line.inProgress },
      { header: t('wo.rep.col.rate'), value: (row) => row.line.saleRate },
      { header: t('wo.rep.col.credited'), value: (row) => row.line.credited.amount },
    ];
    const csv = buildCsv(columns, [...rows, { id: 'TOTAL', name: t('wo.rep.total'), category: '', price: null, line: total }]);
    const fileName = csvFileName(t('wo.rep.filePrefix'), range.from, range.to);
    saveCsv(csv, fileName);
    notification.success({ title: t('wo.rep.csvDone'), description: t('wo.rep.csvDoneText', { name: fileName, count: rows.length }), placement: phone ? 'top' : 'bottomRight' });
  };

  const head = (
    <div className={styles.reportHead}>
      <div className={styles.reportTitle}>
        <h2 id="wo-report-title">{t('wo.rep.title')}</h2>
        <span className={styles.live}>
          <RotateCw aria-hidden />
          {t('wo.rep.live')} <strong>{sales.updatedAt ? tashkentClock(sales.updatedAt) : t('wo.dash')}</strong>
        </span>
      </div>
      <div className={styles.reportAside}>
        <PillSelect
          label={t('wo.filter.period')}
          icon={Calendar}
          value={period}
          onChange={(value) => onPeriod(value as PeriodKey)}
          options={PERIOD_KEYS.map((key) => ({ value: key, label: periodText(key) }))}
        />
        <button type="button" className={cabinet.pdf} onClick={downloadCsv} disabled={!total || rows.length === 0} data-testid="report-csv">
          <Download aria-hidden />
          {t(phone ? 'wo.rep.csvShort' : 'wo.rep.csv')}
        </button>
      </div>
    </div>
  );

  let body;
  if (failed) {
    body = (
      <div className={styles.empty} role="alert" data-testid="report-error">
        <span className={styles.emptyIcon} data-tone="danger" aria-hidden><CircleAlert /></span>
        <h3>{t('wo.rep.error')}</h3>
        <p>{t('wo.errorText')}</p>
        <button type="button" className={cabinet.smallButton} onClick={() => (productsFailed ? retryProducts() : sales.refetch())}><RotateCw aria-hidden />{t('common.retry')}</button>
      </div>
    );
  } else if (!loading && reportProducts.length === 0) {
    body = (
      <div className={styles.empty} data-testid="report-empty">
        <span className={styles.emptyIcon} aria-hidden><BarChart3 /></span>
        <h3>{t('wo.rep.empty')}</h3>
        <p>{t('wo.rep.emptyText')}</p>
      </div>
    );
  } else if (phone) {
    body = (
      <ul className={cabinet.phoneList} aria-labelledby="wo-report-title" aria-busy={loading || undefined} data-testid="report-table">
        {loading ? <li className={styles.loadingRow} role="status"><span className={styles.spinner} aria-hidden />{t('wo.loading')}</li> : null}
        {[...rows, ...(total ? [{ id: 'TOTAL', name: t('wo.rep.total'), category: '', price: null, line: total }] : [])].map((row) => (
          <li key={row.id} className={styles.reportPhone} data-testid={`report-row-${row.id}`}>
            <div className={cabinet.phoneItem}>
              <div className={cabinet.phoneTop}>
                <span className={styles.stack}>
                  <span className={cabinet.phoneName}>{row.name}</span>
                  {row.id === 'TOTAL' ? null : <span className={cabinet.phoneMeta}>{row.category} · {row.price === null ? t('wo.dash') : sum(row.price)}</span>}
                </span>
                <span className={styles.stackEnd}>
                  <strong>{sum(row.line.credited.amount)}</strong>
                  {creditedSub(row.line) ? <span className={styles.sub}>{creditedSub(row.line)}</span> : null}
                </span>
              </div>
              <dl className={cabinet.phoneGrid}>
                <div><dt>{t('wo.rep.col.sent')}</dt><dd>{formatMoney(row.line.sent)}</dd></div>
                <div><dt>{t('wo.rep.col.delivered')}</dt><dd>{formatMoney(row.line.delivered)}</dd></div>
                <div><dt>{t('wo.rep.col.refused')}</dt><dd>{formatMoney(row.line.refused)}</dd></div>
                <div><dt>{t('wo.rep.col.inProgress')}</dt><dd>{formatMoney(row.line.inProgress)}</dd></div>
                <div><dt>{t('wo.rep.col.rate')}</dt><dd>{rate(row.line.saleRate)}</dd></div>
              </dl>
            </div>
          </li>
        ))}
      </ul>
    );
  } else {
    body = (
      <div className={cabinet.tableWrap}>
        <table className={`${cabinet.table} ${styles.reportTable}`} aria-labelledby="wo-report-title" aria-busy={loading || undefined} data-testid="report-table">
          <caption className={cabinet.visuallyHidden}>{t('wo.rep.caption')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('wo.rep.col.product')}</th>
              <th scope="col" data-end>{t('wo.rep.col.price')}</th>
              <th scope="col" data-end>{t('wo.rep.col.sent')}</th>
              <th scope="col" data-end>{t('wo.rep.col.delivered')}</th>
              <th scope="col" data-end>{t('wo.rep.col.refused')}</th>
              <th scope="col" data-end>{t('wo.rep.col.inProgress')}</th>
              <th scope="col" data-end>{t('wo.rep.col.rate')}</th>
              <th scope="col" data-end>{t('wo.rep.col.credited')}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <>
                <tr><td colSpan={8}><span className={styles.loadingRow} role="status"><span className={styles.spinner} aria-hidden />{t('wo.loading')}</span></td></tr>
                {[0, 1, 2].map((index) => <tr key={index}>{[...Array(8).keys()].map((cell) => <td key={cell}><span className={styles.bone} /></td>)}</tr>)}
              </>
            ) : rows.map((row) => (
              <tr key={row.id} data-testid={`report-row-${row.id}`}>
                <th scope="row" className={styles.reportProduct}>
                  <span className={styles.stack}>
                    <span>{row.name}</span>
                    <span className={styles.sub}>{row.category}</span>
                  </span>
                </th>
                <td data-end>{row.price === null ? t('wo.dash') : sum(row.price)}</td>
                <td data-end>{formatMoney(row.line.sent)}</td>
                <td data-end>{formatMoney(row.line.delivered)}</td>
                <td data-end>{formatMoney(row.line.refused)}</td>
                <td data-end>{formatMoney(row.line.inProgress)}</td>
                <td data-end>{rate(row.line.saleRate)}</td>
                <td data-end>
                  <span className={styles.stackEnd}>
                    <strong>{sum(row.line.credited.amount)}</strong>
                    {creditedSub(row.line) ? <span className={styles.sub}>{creditedSub(row.line)}</span> : null}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
          {!loading && total ? (
            <tfoot>
              <tr data-testid="report-row-TOTAL">
                <th scope="row" className={styles.reportProduct}>{t('wo.rep.total')}</th>
                <td />
                <td data-end>{formatMoney(total.sent)}</td>
                <td data-end>{formatMoney(total.delivered)}</td>
                <td data-end>{formatMoney(total.refused)}</td>
                <td data-end>{formatMoney(total.inProgress)}</td>
                <td data-end>{rate(total.saleRate)}</td>
                <td data-end>{sum(total.credited.amount)}</td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    );
  }

  return (
    <section className={cabinet.card} aria-labelledby="wo-report-title" data-testid="sales-report">
      {head}
      {body}
      <p className={styles.foot}>{t('wo.rep.note')}</p>
    </section>
  );
}
