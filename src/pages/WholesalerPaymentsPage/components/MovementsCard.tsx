import { App } from 'antd';
import { Calendar, ChevronDown, Download, Landmark, ListFilter, Wallet, X } from 'lucide-react';
import { useState } from 'react';
import { downloadMoneyMovementsCsv } from '../../../features/wholesalerCabinet/api/paymentsApi';
import { useMoneyMovementsQuery } from '../../../features/wholesalerCabinet/api/paymentsQueries';
import { httpStatus } from '../../../features/wholesalerCabinet/lib/httpStatus';
import { PERIOD_PRESETS, periodRange, presetOf, signedCount, signedMoney, type PeriodPreset } from '../../../features/wholesalerCabinet/lib/moneyView';
import { dayLabel, periodLabel } from '../../../features/wholesalerCabinet/lib/panelStats';
import { MONEY_TABS, type MoneyMovement, type MoneyMovementPage, type MoneyMovementParams, type MoneyTab } from '../../../features/wholesalerCabinet/model/paymentTypes';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { MoneyStateBadge } from '../../../features/wholesalerCabinet/ui/settlement/MoneyStateBadge';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { loadingCountText } from '../../../shared/lib/countText';
import { useDebouncedValue } from '../../../shared/lib/useDebouncedValue';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { tashkentClock, tashkentDate, tashkentDay } from '../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { Pager } from '../../../shared/ui/Pager/Pager';
import { PillSelect } from '../../../shared/ui/PillSelect/PillSelect';
import { SearchInput } from '../../../shared/ui/SearchInput/SearchInput';
import styles from '../WholesalerPaymentsPage.module.css';
import { MovementDialog } from './MovementDialog';

const PAGE_SIZE = 10;

interface Filters {
  from: string;
  to: string;
  productId: string;
}

const NO_FILTERS: Filters = { from: '', to: '', productId: '' };
const filterCount = (filters: Filters) => (filters.from || filters.to ? 1 : 0) + (filters.productId ? 1 : 0);

interface Props {
  products: readonly { value: string; label: string }[];
  /** Keyingi akt kuni (`YYYY-MM-DD`) — «To'langan» bo'sh holatida. */
  nextAct: string;
}

/**
 * «Pul harakatlari» (optovik-tolovlar, taklif §1): kun × mahsulot × holat qatorlari, holat tablari (yozuvlar soni),
 * buyurtma raqami bo'yicha qidiruv, Davr va Mahsulot, sahifalash (telefonda — «Yana 10 ta»), CSV. Qator — yozuv oynasi.
 * Backend yo'lni bilmasa (404) — sahifaning qolgani ishlaydi, karta izoh bilan.
 */
export function MovementsCard({ products, nextAct }: Props) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const compact = useMediaQuery('(max-width: 1023.98px)') && !phone;
  const [tab, setTab] = useState<MoneyTab>('ALL');
  const [query, setQuery] = useState('');
  const search = useDebouncedValue(query.trim(), 300);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [page, setPage] = useState(1);
  const [phoneRows, setPhoneRows] = useState(PAGE_SIZE);
  const [sheet, setSheet] = useState<Filters | null>(null);
  const [opened, setOpened] = useState<MoneyMovement | null>(null);
  const [csvBusy, setCsvBusy] = useState(false);
  const today = tashkentDate();

  const params: MoneyMovementParams = { state: tab, search, ...filters, page: phone ? 1 : page, limit: phone ? phoneRows : PAGE_SIZE };
  const movements = useMoneyMovementsQuery(params);
  const data = movements.data;
  const unsupported = movements.isError && !data && httpStatus(movements.error) === 404;
  const failed = movements.isError && !data && !unsupported;
  const loading = movements.isPending;
  const active = filterCount(filters);
  const filtering = active > 0 || Boolean(search);
  const preset = presetOf(filters, today);

  const restart = () => {
    setPage(1);
    setPhoneRows(PAGE_SIZE);
  };
  const changeTab = (next: MoneyTab) => {
    setTab(next);
    restart();
  };
  const changeFilters = (next: Filters) => {
    setFilters(next);
    restart();
  };
  const setPreset = (value: string) => {
    if (value === 'custom') return;
    changeFilters({ ...filters, ...(value ? periodRange(value as PeriodPreset, today) : { from: '', to: '' }) });
  };
  const periodText = (range: Filters) => {
    const value = presetOf(range, today);
    if (!value) return t('wp.mov.period.all');
    return value === 'custom' ? periodLabel(range.from || range.to, range.to || range.from) : t(`wp.mov.period.${value}`);
  };
  const productName = (id: string) => products.find((item) => item.value === id)?.label ?? id;
  const tabLabel = (key: MoneyTab) => (key === 'ALL' ? t('wp.mov.tab.ALL') : t(`wp.mov.state.${key}`));

  const downloadCsv = () => {
    setCsvBusy(true);
    downloadMoneyMovementsCsv({ state: tab, search, ...filters }, `tolovlar-${today}.csv`)
      .then((file) => notification.success({
        title: t('wp.mov.csvDone'),
        description: t('wp.mov.csvDoneText', { name: file.fileName, count: formatMoney(data?.entries ?? 0) }),
        placement: phone ? 'top' : 'bottomRight',
        duration: 4,
      }))
      .catch((error: unknown) => notification.error({ title: t('wp.mov.csvFailed'), description: getApiErrorMessage(error), placement: phone ? 'top' : 'bottomRight' }))
      .finally(() => setCsvBusy(false));
  };

  const elchiCell = (row: MoneyMovement) => {
    if (row.state === 'REVERSED') return <span className={styles.sub}>{t('wp.dash')}</span>;
    return row.elchiPaidAt ? tashkentDay(row.elchiPaidAt) : <span className={styles.sub}>{t('wp.mov.waiting')}</span>;
  };
  const productCell = (row: MoneyMovement) => {
    if (row.reversal) {
      return (
        <span className={styles.stack}>
          <span className={styles.name}>{row.productName}</span>
          <span className={styles.sub}>{t('wp.mov.reversedSub', { order: row.reversal.orderNumber, time: tashkentClock(Date.parse(row.reversal.reversedAt)) })}</span>
        </span>
      );
    }
    if (compact) {
      return (
        <span className={styles.stack}>
          <span className={styles.name}>{row.productName}</span>
          <span className={styles.sub}>{t('wp.mov.compactSub', { qty: signedCount(row.quantity), elchi: row.elchiPaidAt ? tashkentDay(row.elchiPaidAt) : t('wp.mov.waiting') })}</span>
        </span>
      );
    }
    return row.productName;
  };
  const amount = (row: MoneyMovement) => t('wp.sum', { amount: signedMoney(row.amount) });

  const tabs = (
    <div className={styles.tabs} role="tablist" aria-label={t('wp.mov.tabs')}>
      {MONEY_TABS.map((key) => (
        <button key={key} type="button" role="tab" className={styles.tab} data-count aria-selected={tab === key} onClick={() => changeTab(key)} data-testid={`money-tab-${key}`}>
          {tabLabel(key)}
          <span className={styles.count}>{data ? formatMoney(data.counts[key]) : loadingCountText(null, movements.isError)}</span>
        </button>
      ))}
    </div>
  );

  const toolbar = (
    <div className={styles.toolbar} role="search">
      <SearchInput
        className={styles.search}
        placeholder={t(phone || compact ? 'wp.mov.searchShort' : 'wp.mov.search')}
        aria-label={t('wp.mov.searchShort')}
        value={query}
        onValueChange={(value) => {
          setQuery(value);
          restart();
        }}
        allowClear
      />
      {phone ? (
        <button type="button" className={styles.filterButton} data-active={active ? true : undefined} onClick={() => setSheet(filters)}>
          <ListFilter aria-hidden />
          {t('wp.mov.filters')}
          {active ? <span className={styles.filterCount}>{active}</span> : null}
        </button>
      ) : (
        <>
          <PillSelect
            label={t('wp.mov.period')}
            icon={Calendar}
            value={preset}
            onChange={setPreset}
            onClear={preset ? () => changeFilters({ ...filters, from: '', to: '' }) : undefined}
            clearLabel={t('wp.mov.clearFilter', { name: t('wp.mov.period') })}
            options={[
              { value: '', label: t('wp.mov.period.all') },
              ...PERIOD_PRESETS.map((key) => ({ value: key, label: t(`wp.mov.period.${key}`) })),
              ...(preset === 'custom' ? [{ value: 'custom', label: periodText(filters) }] : []),
            ]}
          />
          <PillSelect
            label={t('wp.mov.product')}
            value={filters.productId}
            onChange={(productId) => changeFilters({ ...filters, productId })}
            onClear={filters.productId ? () => changeFilters({ ...filters, productId: '' }) : undefined}
            clearLabel={t('wp.mov.clearFilter', { name: t('wp.mov.product') })}
            options={[{ value: '', label: t('wp.mov.all') }, ...products]}
          />
          {active ? <button type="button" className={styles.clear} onClick={() => changeFilters(NO_FILTERS)}>{t('wp.mov.clear')}</button> : null}
        </>
      )}
    </div>
  );

  const chips = phone && active ? (
    <div className={styles.chips}>
      {filters.from || filters.to ? (
        <span className={styles.chip}>
          {periodText(filters)}
          <button type="button" aria-label={t('wp.mov.clearFilter', { name: t('wp.mov.period') })} onClick={() => changeFilters({ ...filters, from: '', to: '' })}><X aria-hidden /></button>
        </span>
      ) : null}
      {filters.productId ? (
        <span className={styles.chip}>
          {productName(filters.productId)}
          <button type="button" aria-label={t('wp.mov.clearFilter', { name: t('wp.mov.product') })} onClick={() => changeFilters({ ...filters, productId: '' })}><X aria-hidden /></button>
        </span>
      ) : null}
    </div>
  ) : null;

  const emptyState = () => {
    if (data && data.counts.ALL === 0 && !filtering) {
      return (
        <div className={styles.empty}>
          <span className={styles.emptyIcon} aria-hidden><Wallet /></span>
          <h3>{t('wp.mov.empty')}</h3>
          <p>{t('wp.mov.emptyText')}</p>
        </div>
      );
    }
    if (tab === 'PAID' && !filtering) {
      return (
        <div className={styles.empty}>
          <span className={styles.emptyIcon} aria-hidden><Landmark /></span>
          <h3>{t('wp.mov.emptyPaid')}</h3>
          <p>{t('wp.mov.emptyPaidText', { date: dayLabel(nextAct) })}</p>
        </div>
      );
    }
    if (filtering) {
      return (
        <div className={styles.empty} aria-live="polite">
          <h3>{t('wp.mov.emptyFilter')}</h3>
          <p>{t('wp.mov.emptyFilterText')}</p>
          <button type="button" className={cabinet.smallButton} onClick={() => { setQuery(''); changeFilters(NO_FILTERS); }}>{t('wp.mov.clear')}</button>
        </div>
      );
    }
    return <div className={styles.empty}><h3>{t('wp.mov.emptyTab', { tab: tabLabel(tab) })}</h3></div>;
  };

  const rows = data?.items ?? [];
  const columns = compact ? 4 : 6;
  const table = (
    <div className={cabinet.tableWrap}>
      <table className={`${cabinet.table} ${styles.table}`} aria-busy={loading || undefined} data-testid="money-movements">
        <caption className={cabinet.visuallyHidden}>{t('wp.mov.caption')}</caption>
        <thead>
          <tr>
            <th scope="col">{t(compact ? 'wp.mov.col.dayShort' : 'wp.mov.col.day')}</th>
            <th scope="col">{t('wp.mov.col.product')}</th>
            {compact ? null : <th scope="col" data-end>{t('wp.mov.col.qty')}</th>}
            <th scope="col" data-end>{t('wp.mov.col.amount')}</th>
            <th scope="col">{t('wp.mov.col.state')}</th>
            {compact ? null : <th scope="col">{t('wp.mov.col.elchi')}</th>}
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <>
              <tr><td colSpan={columns}><span className={styles.loadingRow}><span className={styles.spinner} aria-hidden />{t('wp.mov.loading')}</span></td></tr>
              {[0, 1, 2].map((index) => <tr key={index}>{[...Array(columns).keys()].map((cell) => <td key={cell}><span className={styles.bone} data-size="line" /></td>)}</tr>)}
            </>
          ) : rows.map((row) => (
            <tr key={row.id} className={cabinet.clickRow} onClick={() => setOpened(row)} data-testid={`money-row-${row.id}`}>
              <td>
                <a
                  href={`#${row.id}`}
                  className={styles.dayLink}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setOpened(row);
                  }}
                >
                  {dayLabel(row.day)}
                </a>
              </td>
              <td>{productCell(row)}</td>
              {compact ? null : <td data-end>{signedCount(row.quantity)}</td>}
              <td data-end>
                <span className={styles.stackEnd}>
                  <span className={styles.strong}>{amount(row)}</span>
                  <span className={styles.sub}>{t('wp.mov.formula', { qty: formatMoney(Math.abs(row.quantity)), price: formatMoney(row.unitPrice) })}</span>
                </span>
              </td>
              <td><MoneyStateBadge state={row.state} /></td>
              {compact ? null : <td>{elchiCell(row)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const phoneSub = (row: MoneyMovement) => {
    if (row.reversal) return t('wp.mov.reversedSub', { order: row.reversal.orderNumber, time: tashkentClock(Date.parse(row.reversal.reversedAt)) });
    return row.elchiPaidAt ? t('wp.mov.phonePaid', { qty: formatMoney(row.quantity), date: tashkentDay(row.elchiPaidAt) }) : t('wp.mov.phoneWaiting', { qty: formatMoney(row.quantity) });
  };
  const phoneList = (
    <div className={styles.phoneCard}>
      <ul className={styles.phoneList} aria-busy={loading || undefined} data-testid="money-movements">
        {loading ? (
          <li className={styles.loadingRow}><span className={styles.spinner} aria-hidden />{t('wp.mov.loading')}</li>
        ) : rows.map((row) => (
          <li key={row.id}>
            <button type="button" className={styles.phoneItem} onClick={() => setOpened(row)} data-testid={`money-row-${row.id}`}>
              <span className={styles.phoneTop}><span className={styles.phoneDay}>{dayLabel(row.day)}</span><MoneyStateBadge state={row.state} /></span>
              <span className={styles.phoneName}>{row.productName}</span>
              <span className={styles.phoneBottom}><span>{phoneSub(row)}</span><span>{amount(row)}</span></span>
            </button>
          </li>
        ))}
      </ul>
      {loading || !data ? null : (
        <div className={styles.phoneFoot}>
          <span>{data.total > rows.length ? t('wp.mov.footerPhone', { shown: rows.length, rows: data.total, entries: formatMoney(data.entries) }) : t('wp.mov.footerPhoneAll', { rows: data.total })}</span>
          {data.total > rows.length ? (
            <button type="button" className={cabinet.button} onClick={() => setPhoneRows((count) => count + PAGE_SIZE)} disabled={movements.isFetching}>
              <ChevronDown aria-hidden />{t('wp.mov.more', { count: Math.min(PAGE_SIZE, data.total - rows.length) })}
            </button>
          ) : null}
        </div>
      )}
    </div>
  );

  const footerFiltered = (value: MoneyMovementPage) => t('wp.mov.footerFiltered', { rows: value.total, entries: formatMoney(value.entries), amount: signedMoney(value.amount) });
  const reversed = rows.find((row) => row.reversal);
  const sub = filtering ? t('wp.mov.subFiltered', { count: active + (search ? 1 : 0) }) : t(phone ? 'wp.mov.subPhone' : compact ? 'wp.mov.subCompact' : 'wp.mov.sub');

  return (
    <section className={`${cabinet.card} ${styles.movements}`} aria-labelledby="wp-mov-title" data-testid="payments-movements">
      <div className={styles.head}>
        <div className={styles.headTitle}>
          <h2 id="wp-mov-title">{t('wp.mov.title')}</h2>
          <span>{sub}</span>
        </div>
        {/* Telefonda CSV yo'q (optovik-tolovlar.mobil) — fayl ofisda olinadi. */}
        {unsupported || failed || phone ? null : (
          <div className={styles.headAside}>
            <button type="button" className={cabinet.smallButton} onClick={downloadCsv} disabled={csvBusy || loading} aria-busy={csvBusy || undefined}>
              {csvBusy ? <span className={styles.spinner} aria-hidden /> : <Download aria-hidden />}
              {csvBusy ? t('wp.mov.csvBusy') : t(compact ? 'wp.mov.csvShort' : 'wp.mov.csv')}
            </button>
          </div>
        )}
      </div>
      {unsupported ? (
        <div className={cabinet.banner} data-tone="info" role="status" data-testid="money-movements-unsupported">
          <div className={cabinet.bannerBody}>
            <Wallet aria-hidden />
            <div>
              <p className={cabinet.bannerTitle}>{t('wp.mov.unsupported')}</p>
              <p className={cabinet.bannerText}>{t('wp.mov.unsupportedText')}</p>
            </div>
          </div>
        </div>
      ) : failed ? (
        <LoadError error={movements.error} onRetry={() => void movements.refetch()} heading={t('wp.mov.errorTitle')} body={t('wp.mov.errorText')} />
      ) : (
        <>
          {tabs}
          {toolbar}
          {chips}
          {!loading && rows.length === 0 ? emptyState() : phone ? phoneList : table}
          {!phone && !loading && data && rows.length > 0 ? (
            filtering && data.total <= PAGE_SIZE ? (
              <span className={styles.foot}>{footerFiltered(data)}</span>
            ) : (
              <Pager
                page={page}
                pageSize={PAGE_SIZE}
                total={data.total}
                onPage={setPage}
                totalLabel={filtering ? `/ ${footerFiltered(data)}` : t('wp.mov.footer', { rows: data.total, entries: formatMoney(data.entries) })}
              />
            )
          ) : null}
          {/* Izoh — faqat desktopda (planshet va telefon dizaynida yo'q). */}
          {phone || compact ? null : reversed?.reversal ? (
            <p className={styles.note}>
              {t('wp.mov.noteReversal', {
                order: reversed.reversal.orderNumber,
                amount: formatMoney(Math.abs(reversed.amount)),
                day: dayLabel(tashkentDate(Date.parse(reversed.reversal.deliveredAt))).slice(0, 5),
              })}
            </p>
          ) : !loading && rows.length ? <p className={styles.note}>{t('wp.mov.note')}</p> : null}
        </>
      )}

      <MovementDialog movement={opened} onClose={() => setOpened(null)} />

      <Dialog
        open={sheet !== null}
        title={t('wp.mov.filters')}
        icon={<ListFilter size={20} />}
        width={440}
        onClose={() => setSheet(null)}
        testId="money-filters"
        footer={
          <>
            <DialogCancel onClick={() => setSheet(NO_FILTERS)}>{t('wp.mov.clear')}</DialogCancel>
            <DialogPrimary shortcut={false} onClick={() => { if (sheet) changeFilters(sheet); setSheet(null); }}>{t('wp.mov.filterApplyAny')}</DialogPrimary>
          </>
        }
      >
        {sheet ? (
          <div className={styles.sheet}>
            <div className={styles.sheetField}>
              <label htmlFor="money-filter-period">{t('wp.mov.period')}</label>
              <div className={styles.sheetControl}>
                <select
                  id="money-filter-period"
                  value={presetOf(sheet, today)}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (value === 'custom') return;
                    setSheet({ ...sheet, ...(value ? periodRange(value as PeriodPreset, today) : { from: '', to: '' }) });
                  }}
                >
                  <option value="">{t('wp.mov.period.all')}</option>
                  {PERIOD_PRESETS.map((key) => <option key={key} value={key}>{t(`wp.mov.period.${key}`)}</option>)}
                  {presetOf(sheet, today) === 'custom' ? <option value="custom">{periodText(sheet)}</option> : null}
                </select>
                <ChevronDown aria-hidden />
              </div>
            </div>
            <div className={styles.sheetField}>
              <label htmlFor="money-filter-product">{t('wp.mov.product')}</label>
              <div className={styles.sheetControl}>
                <select id="money-filter-product" value={sheet.productId} onChange={(event) => setSheet({ ...sheet, productId: event.target.value })}>
                  <option value="">{t('wp.mov.all')}</option>
                  {products.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
                <ChevronDown aria-hidden />
              </div>
            </div>
            <p className={styles.sheetHint}>{t('wp.mov.filterStateHint')}</p>
          </div>
        ) : null}
      </Dialog>
    </section>
  );
}
