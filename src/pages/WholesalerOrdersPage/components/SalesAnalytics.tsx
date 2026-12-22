import { notification } from 'antd';
import { CircleAlert, Calendar, CloudOff, Download, Package, RotateCw, TrendingUp } from 'lucide-react';
import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useWholesalerAnalyticsQuery } from '../../../features/wholesalerCabinet/api/analyticsQueries';
import {
  ANALYTICS_WEEKS, analyticsCsvRows, analyticsState, closedOf, DEFAULT_WEEKS, isAnalyticsWeeks, LOW_DATA_CLOSED, weeksRange,
  type AnalyticsCsvRow, type AnalyticsWeeks,
} from '../../../features/wholesalerCabinet/lib/analyticsView';
import { httpStatus } from '../../../features/wholesalerCabinet/lib/httpStatus';
import { periodLabel } from '../../../features/wholesalerCabinet/lib/panelStats';
import type { AnalyticsRegion, RejectReasonKey, WholesalerAnalytics } from '../../../features/wholesalerCabinet/model/analyticsTypes';
import type { CabinetProduct } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { saveCsv } from '../../../shared/api/download';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { buildCsv, csvFileName, type CsvColumn } from '../../../shared/lib/csv';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { BarChart, type ChartPoint, type ChartSeries } from '../../../shared/ui/Chart/BarChart';
import { ChartLoading } from '../../../shared/ui/Chart/ChartState';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { PillSelect } from '../../../shared/ui/PillSelect/PillSelect';
import styles from '../analytics.module.css';

interface Props {
  /** Sotuvga chiqqan mahsulotlar (filtr ro'yxati); `undefined` — hali yuklanmoqda. */
  products: readonly CabinetProduct[] | undefined;
  productsFailed: boolean;
  today: string;
}

/** Eski server (yo'l yo'q) — blok o'rnida «server hali bermaydi», sahifaning qolgani ishlaydi. */
const MISSING = new Set([404, 405, 501]);
const OPERATOR_REASONS: readonly RejectReasonKey[] = ['TOO_EXPENSIVE', 'NOT_NEEDED', 'BOUGHT_ELSEWHERE', 'OTHER'];
const PHONE = '(max-width: 767.98px)';
const dayMonth = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;

/**
 * «Tahlil» (optovik-sotuv-tahlili №252, OPT-5; taxtasi chizilmagan — «Sotuv hisoboti» va «Buyurtmalar» uslubida):
 * viloyatlar jadvali, rad sabablari, haftalik sotilish dinamikasi, mahsulot va davr filtri, CSV. Hamma son — BE-99
 * `GET /wholesaler/analytics` javobi (sahifa o'zi sanamaydi); 10 tadan kam yakunlangan buyurtma — «Ma’lumot kam».
 */
export function SalesAnalytics({ products, productsFailed, today }: Props) {
  const { t } = useTranslation();
  const phone = useMediaQuery(PHONE);
  const [params, setParams] = useSearchParams();
  const weeksValue = Number(params.get('weeks'));
  const weeks: AnalyticsWeeks = isAnalyticsWeeks(weeksValue) ? weeksValue : DEFAULT_WEEKS;
  const wanted = params.get('product') ?? '';
  // Faqat o'z ro'yxatidagi mahsulot (manzilda begona ID bo'lsa — hammasi): server 403/404 bermasin.
  const productId = products?.some((item) => item.id === wanted) ? wanted : '';
  const range = weeksRange(weeks, today);
  const ready = Boolean(products) || productsFailed;
  const query = useWholesalerAnalyticsQuery({ ...range, productId: productId || undefined }, ready);
  const data = query.data;
  const missing = query.isError && MISSING.has(httpStatus(query.error) ?? 0);

  const update = (patch: { weeks?: AnalyticsWeeks; product?: string }) => {
    const next = new URLSearchParams(params);
    const nextWeeks = patch.weeks ?? weeks;
    const nextProduct = patch.product ?? productId;
    if (nextWeeks === DEFAULT_WEEKS) next.delete('weeks');
    else next.set('weeks', String(nextWeeks));
    if (nextProduct) next.set('product', nextProduct);
    else next.delete('product');
    setParams(next, { replace: true });
  };

  const rate = (value: number | null) => (value === null ? t('wa.dash') : `${value}%`);
  const regionLabel = (row: AnalyticsRegion) => row.regionName ?? (row.regionSoato ? t('wa.reg.unknown', { code: row.regionSoato }) : t('wa.reg.none'));
  const reasonLabel = (key: RejectReasonKey) => t(`wa.rej.${key}` as TranslationKey);

  const downloadCsv = () => {
    if (!data) return;
    const columns: CsvColumn<AnalyticsCsvRow>[] = [
      { header: t('wa.csv.col.section'), value: (row) => row.section },
      { header: t('wa.csv.col.name'), value: (row) => row.name },
      { header: t('wa.csv.col.orders'), value: (row) => row.orders },
      { header: t('wa.csv.col.delivered'), value: (row) => row.delivered },
      { header: t('wa.csv.col.refused'), value: (row) => row.refused },
      { header: t('wa.csv.col.rate'), value: (row) => row.saleRate },
      { header: t('wa.csv.col.rejects'), value: (row) => row.rejects },
      { header: t('wa.csv.col.share'), value: (row) => row.share },
    ];
    const rows = analyticsCsvRows(data, {
      sections: { total: t('wa.csv.section.total'), region: t('wa.csv.section.region'), week: t('wa.csv.section.week'), reason: t('wa.csv.section.reason') },
      total: t('wa.reg.total'),
      region: regionLabel,
      week: (row) => periodLabel(row.from, row.to),
      reason: reasonLabel,
    });
    const fileName = csvFileName(t('wa.csv.filePrefix'), data.from, data.to);
    saveCsv(buildCsv(columns, rows), fileName);
    notification.success({ title: t('wa.csvDone'), description: t('wa.csvDoneText', { name: fileName }), placement: phone ? 'top' : 'bottomRight' });
  };

  const productOptions = [{ value: '', label: t('wa.filter.all') }, ...(products ?? []).map((item) => ({ value: item.id, label: item.name }))];
  const head = (
    <section className={cabinet.card} aria-labelledby="wa-title" data-testid="sales-analytics">
      <div className={styles.head}>
        <div className={styles.title}>
          <h2 id="wa-title">{t('wa.title')}</h2>
          <span className={styles.sub} data-testid="analytics-period">{t('wa.sub', { period: periodLabel(range.from, range.to) })}</span>
        </div>
        <div className={styles.filters}>
          <PillSelect
            label={t('wa.filter.product')}
            icon={Package}
            value={productId}
            onChange={(value) => update({ product: value })}
            options={productOptions}
            onClear={() => update({ product: '' })}
            clearLabel={t('wa.filter.clearProduct')}
            disabled={!products}
          />
          <PillSelect
            label={t('wa.filter.period')}
            icon={Calendar}
            value={String(weeks)}
            onChange={(value) => update({ weeks: Number(value) as AnalyticsWeeks })}
            options={ANALYTICS_WEEKS.map((count) => ({ value: String(count), label: t('wa.weeksOption', { count }) }))}
          />
          <button type="button" className={cabinet.pdf} onClick={downloadCsv} disabled={!data} data-testid="analytics-csv">
            <Download aria-hidden />
            {t(phone ? 'wa.csvShort' : 'wa.csv')}
          </button>
        </div>
      </div>
      {data ? (
        <p className={styles.fresh} data-testid="analytics-fresh">
          <RotateCw aria-hidden />
          {t('wa.fresh', { at: tashkentDateTime(data.generatedAt), next: tashkentDateTime(data.refreshAt) })}
        </p>
      ) : null}
    </section>
  );

  if (!ready || query.isPending) {
    return (
      <>
        {head}
        <div className={styles.kpis} aria-hidden data-testid="analytics-loading">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className={styles.kpi}>
              <span className={styles.bone} style={{ width: 96 }} />
              <span className={styles.bone} data-tall style={{ width: 80 }} />
              <span className={styles.bone} style={{ width: 140 }} />
            </div>
          ))}
        </div>
        <section className={cabinet.card}><ChartLoading /></section>
      </>
    );
  }

  if (missing) {
    return (
      <>
        {head}
        <section className={cabinet.card} data-testid="analytics-missing">
          <div className={styles.state}>
            <span className={styles.stateIcon} aria-hidden><CloudOff /></span>
            <h3>{t('wa.missing.title')}</h3>
            <p>{t('wa.missing.text')}</p>
          </div>
        </section>
      </>
    );
  }

  if (!data) {
    return (
      <>
        {head}
        <section className={cabinet.card} data-testid="analytics-error">
          <LoadError error={query.error} onRetry={() => void query.refetch()} heading={t('wa.error.title')} body={t('wa.error.text')} />
        </section>
      </>
    );
  }

  const state = analyticsState(data.total);
  return (
    <>
      {head}
      <Kpis data={data} sparse={state === 'sparse'} />
      {state === 'sparse' ? (
        <div className={cabinet.banner} data-tone="warning" role="status" data-testid="analytics-sparse">
          <div className={cabinet.bannerBody}>
            <CircleAlert aria-hidden />
            <div>
              <p className={cabinet.bannerTitle}>{t('wa.sparse.title')}</p>
              <p className={cabinet.bannerText}>{t('wa.sparse.text', { count: closedOf(data.total), min: LOW_DATA_CLOSED })}</p>
            </div>
          </div>
        </div>
      ) : null}
      {state === 'empty' ? (
        <section className={cabinet.card} data-testid="analytics-empty">
          <div className={styles.state}>
            <span className={styles.stateIcon} aria-hidden><TrendingUp /></span>
            <h3>{t('wa.empty.title')}</h3>
            <p>{t('wa.empty.text')}</p>
          </div>
        </section>
      ) : (
        <>
          <Weeks data={data} rate={rate} />
          <div className={styles.grid}>
            <Regions data={data} phone={phone} rate={rate} label={regionLabel} />
            <Reasons data={data} label={reasonLabel} />
          </div>
        </>
      )}
      <p className={styles.foot}>{t('wa.foot')}</p>
    </>
  );
}

/** To'rt KPI: buyurtmalar (jarayonda, bekor), yetkazildi, mijoz olmadi, sotilish foizi («Ma’lumot kam» bilan). */
function Kpis({ data, sparse }: { data: WholesalerAnalytics; sparse: boolean }) {
  const { t } = useTranslation();
  const { total } = data;
  const value = (count: number, unit = t('wa.pcs')) => <span className={styles.kpiValue}>{formatMoney(count)}<span>&nbsp;{unit}</span></span>;
  const rateSub = total.saleRate === null ? t('wa.kpi.rateNone') : sparse ? t('wa.kpi.rateLow', { count: closedOf(total) }) : t('wa.kpi.rateSub');
  return (
    <section className={styles.kpis} aria-label={t('wa.kpi.label')} data-testid="analytics-kpis">
      <div className={styles.kpi} data-testid="analytics-kpi-orders">
        <span className={styles.kpiLabel}>{t('wa.kpi.orders')}</span>
        {value(total.orders)}
        <span className={styles.kpiSub}>{t('wa.kpi.ordersSub', { progress: total.inProgress.warehouse + total.inProgress.transit, cancelled: total.cancelled })}</span>
      </div>
      <div className={styles.kpi} data-testid="analytics-kpi-delivered">
        <span className={styles.kpiLabel}>{t('wa.kpi.delivered')}</span>
        {value(total.delivered)}
        <span className={styles.kpiSub}>{t('wa.kpi.deliveredSub')}</span>
      </div>
      <div className={styles.kpi} data-testid="analytics-kpi-refused">
        <span className={styles.kpiLabel}>{t('wa.kpi.refused')}</span>
        {value(total.refused)}
        <span className={styles.kpiSub}>{t('wa.kpi.refusedSub')}</span>
      </div>
      <div className={styles.kpi} data-testid="analytics-kpi-rate">
        <span className={styles.kpiLabel}>{t('wa.kpi.rate')}</span>
        <span className={styles.kpiValue}>{total.saleRate === null ? t('wa.dash') : `${total.saleRate}%`}</span>
        <span className={styles.kpiSub} data-tone={sparse ? 'warning' : undefined}>{rateSub}</span>
      </div>
    </section>
  );
}

/**
 * Hafta ustuniga eng kam joy, px: «26.10» va «100%» qo'shni hafta yozuviga tegmasin. Sig'masa grafik yonga suriladi
 * (telefon, 26–52 hafta); 14 haftadan ko'pida ustun ostida foiz yozilmaydi — joy kamroq. O'q: 28 + oraliq 8.
 */
const WEEK_AXIS = 36;
const WEEK_SLOT = 42;
const WEEK_SLOT_DENSE = 38;
const DENSE_WEEKS = 14;

/** Haftalik dinamika: yetkazildi va mijoz olmadi ustunlari, ostida — haftaning sotilish foizi (ko'p haftada — maslahatda). */
function Weeks({ data, rate }: { data: WholesalerAnalytics; rate: (value: number | null) => string }) {
  const { t } = useTranslation();
  const byKey = useMemo(() => new Map(data.weeks.map((week) => [week.week, week])), [data.weeks]);
  const series: ChartSeries[] = [
    { key: 'delivered', label: t('wa.weeks.delivered'), tone: 'dark', total: data.total.delivered },
    { key: 'refused', label: t('wa.weeks.refused'), tone: 'light', total: data.total.refused },
  ];
  const points: ChartPoint[] = data.weeks.map((week) => ({
    key: week.week,
    label: dayMonth(week.from),
    sub: rate(week.saleRate),
    values: { delivered: week.delivered, refused: week.refused },
  }));
  const weekText = (key: string) => {
    const week = byKey.get(key);
    return week ? t('wa.weeks.tooltip', { week: periodLabel(week.from, week.to), orders: week.orders, delivered: week.delivered, refused: week.refused, rate: rate(week.saleRate) }) : '';
  };
  const aria = t('wa.weeks.aria', {
    list: data.weeks.map((week) => t('wa.weeks.ariaItem', { week: periodLabel(week.from, week.to), delivered: week.delivered, refused: week.refused, rate: rate(week.saleRate) })).join('; '),
  });
  return (
    <section className={cabinet.card} aria-labelledby="wa-weeks-title" data-testid="analytics-weeks">
      <div className={cabinet.cardHead}>
        <div className={cabinet.cardTitle}>
          <h2 id="wa-weeks-title">{t('wa.weeks.title')}</h2>
          <span className={cabinet.cardSub}>{t('wa.weeks.sub')}</span>
        </div>
      </div>
      <BarChart
        series={series}
        points={points}
        ariaLabel={aria}
        formatValue={formatMoney}
        minWidth={WEEK_AXIS + points.length * (points.length > DENSE_WEEKS ? WEEK_SLOT_DENSE : WEEK_SLOT)}
        note={t('wa.weeks.note')}
        totalsTitle={t('wa.weeks.total', { count: points.length })}
        startAtEnd
        tooltip={(point) => weekText(point.key)}
        slotTestId="analytics-week"
      />
    </section>
  );
}

interface RegionsProps {
  data: WholesalerAnalytics;
  phone: boolean;
  rate: (value: number | null) => string;
  label: (row: AnalyticsRegion) => string;
}

/** Viloyatlar jadvali (telefonda — kartochkalar): buyurtmalar, yetkazildi, mijoz olmadi, sotilish; pastda «Jami». */
function Regions({ data, phone, rate, label }: RegionsProps) {
  const { t } = useTranslation();
  const rateCell = (value: number | null) => (
    <span className={styles.rate}>
      {value === null ? null : <span className={styles.rateTrack} aria-hidden><span style={{ width: `${value}%` }} /></span>}
      <span>{rate(value)}</span>
    </span>
  );
  const rowId = (row: AnalyticsRegion) => row.regionSoato ?? 'none';
  return (
    <section className={cabinet.card} aria-labelledby="wa-reg-title" data-testid="analytics-regions">
      <div className={cabinet.cardHead}>
        <div className={cabinet.cardTitle}>
          <h2 id="wa-reg-title">{t('wa.reg.title')}</h2>
          <span className={cabinet.cardSub}>{t('wa.reg.sub')}</span>
        </div>
      </div>
      {phone ? (
        <ul className={cabinet.phoneList} aria-labelledby="wa-reg-title">
          {[...data.regions.map((row) => ({ id: rowId(row), name: label(row), row })), { id: 'TOTAL', name: t('wa.reg.total'), row: data.total }].map(({ id, name, row }) => (
            <li key={id} data-testid={`analytics-region-${id}`}>
              <div className={cabinet.phoneItem}>
                <div className={cabinet.phoneTop}>
                  <span className={cabinet.phoneName}>{name}</span>
                  <strong className={cabinet.tabular}>{rate(row.saleRate)}</strong>
                </div>
                <dl className={cabinet.phoneGrid} data-total={id === 'TOTAL' || undefined}>
                  <div><dt>{t('wa.reg.col.orders')}</dt><dd>{formatMoney(row.orders)}</dd></div>
                  <div><dt>{t('wa.reg.col.delivered')}</dt><dd>{formatMoney(row.delivered)}</dd></div>
                  <div><dt>{t('wa.reg.col.refused')}</dt><dd>{formatMoney(row.refused)}</dd></div>
                </dl>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className={cabinet.tableWrap}>
          <table className={`${cabinet.table} ${styles.table}`} data-testid="analytics-regions-table">
            <caption className={cabinet.visuallyHidden}>{t('wa.reg.caption')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('wa.reg.col.region')}</th>
                <th scope="col" data-end>{t('wa.reg.col.orders')}</th>
                <th scope="col" data-end>{t('wa.reg.col.delivered')}</th>
                <th scope="col" data-end>{t('wa.reg.col.refused')}</th>
                <th scope="col" data-end>{t('wa.reg.col.rate')}</th>
              </tr>
            </thead>
            <tbody>
              {data.regions.map((row) => (
                <tr key={rowId(row)} data-testid={`analytics-region-${rowId(row)}`}>
                  <td className={styles.regionName}>{label(row)}</td>
                  <td data-end>{formatMoney(row.orders)}</td>
                  <td data-end>{formatMoney(row.delivered)}</td>
                  <td data-end>{formatMoney(row.refused)}</td>
                  <td data-end>{rateCell(row.saleRate)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr data-testid="analytics-region-TOTAL">
                <th scope="row">{t('wa.reg.total')}</th>
                <td data-end>{formatMoney(data.total.orders)}</td>
                <td data-end>{formatMoney(data.total.delivered)}</td>
                <td data-end>{formatMoney(data.total.refused)}</td>
                <td data-end>{rateCell(data.total.saleRate)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}

/** Rad sabablari: operator qo'ng'irog'idagi to'rt sabab va «mijoz posilkani olmadi» — son va ulush (jami 100%). */
function Reasons({ data, label }: { data: WholesalerAnalytics; label: (key: RejectReasonKey) => string }) {
  const { t } = useTranslation();
  const { rejectReasons } = data;
  const row = (key: RejectReasonKey) => {
    const item = rejectReasons.items.find((entry) => entry.reason === key);
    const count = item?.count ?? 0;
    const share = item?.share ?? null;
    return (
      <li key={key} data-testid={`analytics-reason-${key}`}>
        <span className={styles.reasonName}>{label(key)}</span>
        <span className={styles.track} role="img" aria-label={`${label(key)}: ${count}`}>
          <span data-tone={key === 'ELCHI_REFUSED' ? 'parcel' : undefined} style={{ width: `${share ?? 0}%` }} />
        </span>
        <span className={styles.reasonCount}>{formatMoney(count)}</span>
        <span className={styles.reasonShare}>{share === null ? t('wa.dash') : `${share}%`}</span>
      </li>
    );
  };
  return (
    <section className={cabinet.card} aria-labelledby="wa-rej-title" data-testid="analytics-reasons">
      <div className={cabinet.cardHead}>
        <div className={cabinet.cardTitle}>
          <h2 id="wa-rej-title">{t('wa.rej.title')}</h2>
          <span className={cabinet.cardSub}>{t('wa.rej.sub', { operator: formatMoney(rejectReasons.operator), elchi: formatMoney(rejectReasons.elchi) })}</span>
        </div>
      </div>
      {rejectReasons.total === 0 ? (
        <div className={cabinet.empty} data-testid="analytics-reasons-none">
          <strong>{t('wa.rej.none')}</strong>
          <p>{t('wa.rej.noneText')}</p>
        </div>
      ) : (
        <>
          <div className={styles.reasonGroup}>
            <p className={styles.subhead}>{t('wa.rej.operator')}</p>
            <ul className={styles.reasons}>{OPERATOR_REASONS.map(row)}</ul>
          </div>
          <div className={styles.reasonGroup}>
            <p className={styles.subhead}>{t('wa.rej.parcel')}</p>
            <ul className={styles.reasons}>{row('ELCHI_REFUSED')}</ul>
          </div>
        </>
      )}
      <p className={cabinet.note}>{t('wa.rej.note')}</p>
    </section>
  );
}
