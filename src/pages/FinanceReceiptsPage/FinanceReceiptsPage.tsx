import { App, Dropdown } from 'antd';
import {
  Calendar, ChevronDown, CircleAlert, CircleX, Download, EllipsisVertical, FileSpreadsheet, FileText, Info, ReceiptText,
  RefreshCw, Search, SlidersHorizontal, Stamp, Truck, X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { FraudErrorBlock, FraudSpinner } from '../../features/adminFraud/ui/FraudStates';
import ui from '../../features/adminFraud/ui/fraudUi.module.css';
import { useMinuteNow } from '../../features/adminFraud/ui/useMinuteNow';
import { useReceiptSummaryQuery, useReceiptsPdfMutation, useReceiptsQuery } from '../../features/financeReceipts/api/receiptQueries';
import { getAllReceipts } from '../../features/financeReceipts/api/receiptsApi';
import { receiptsCsv } from '../../features/financeReceipts/lib/receiptRules';
import { RECEIPT_ISSUERS, RECEIPT_STATUSES, type FiscalReceipt, type ReceiptFilters, type ReceiptTab } from '../../features/financeReceipts/model/receiptTypes';
import { httpStatus } from '../../features/wholesalerCabinet/lib/httpStatus';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { saveCsv } from '../../shared/api/download';
import { rich } from '../../shared/i18n/richText';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { formatCsvDate } from '../../shared/lib/csv';
import { addDays, tashkentClock, tashkentDate, tashkentDateTime } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import rowMenu from '../../shared/ui/RowMenu/RowMenu.module.css';
import { usePageBack } from '../../shared/ui/PageHeader/pageTitle';
import { Pager } from '../../shared/ui/Pager/Pager';
import { PillSelect } from '../../shared/ui/PillSelect/PillSelect';
import { Dialog } from '../../shared/ui/Dialog/Dialog';
import { SverkaBanner } from '../FinanceWithdrawalsPage/components/SverkaBanner';
import { MismatchDialog, ReceiptViewDialog } from './components/ReceiptDialogs';
import { ReceiptCards, ReceiptTable, type ReceiptAction } from './components/ReceiptList';
import { money, problemText, statusNote, type Translate } from './components/receiptText';
import { ALL_DAYS, useReceiptParams } from './model/receiptParams';
import styles from './FinanceReceiptsPage.module.css';
// Sverka banneri (FE-20 komponenti) telefon qoidalari shu modulning `.page` sinfiga bog'langan.
import withdrawalStyles from '../FinanceWithdrawalsPage/FinanceWithdrawalsPage.module.css';

const PAGE_SIZE = 20;
const TABS: readonly ReceiptTab[] = ['ALL', ...RECEIPT_STATUSES];
/** Davr tanlovi: bugun va oldingi 13 kun, hamma kun. */
const DAY_OPTIONS = 14;

function dayLabel(day: string | null, today: string, t: Translate): string {
  if (!day) return t('fck.day.all');
  if (day === today) return t('fck.day.today', { date: formatCsvDate(day) });
  if (day === addDays(today, -1)) return t('fck.day.yesterday', { date: formatCsvDate(day) });
  return formatCsvDate(day);
}

/** Qidiruv: 300 ms dan keyin URL ga (`q`). */
function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    if (draft.trim() === value) return undefined;
    const timer = window.setTimeout(() => onChange(draft.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [draft, value, onChange]);
  return (
    <label className={styles.search}>
      <Search aria-hidden />
      <input type="search" value={draft} placeholder={t('fck.search.placeholder')} aria-label={t('fck.search')} onChange={(event) => setDraft(event.target.value)} />
    </label>
  );
}

/** Ogohlantirish: xato (qayta yuborish — yopiq, sababi yonida), summa farqi va chek ma'lumoti yetmagan buyurtma. */
function AttentionAlert({ item, onOpen }: { item: FiscalReceipt; onOpen: (action: ReceiptAction, item: FiscalReceipt) => void }) {
  const { t } = useTranslation();
  const product = item.items[0]?.name ?? '';
  let text: string;
  if (item.status === 'ERROR') {
    text = t('fck.alert.ERROR.text', { reason: item.errorMessage ?? '—', time: tashkentClock(Date.parse(item.deliveredAt)) });
  } else if (item.status === 'AMOUNT_MISMATCH') {
    text = t('fck.alert.AMOUNT_MISMATCH.text', {
      receipt: money(item.receiptAmount ?? 0), order: money(item.orderAmount), delivery: item.deliveryType ? t(`fck.delivery.${item.deliveryType}`) : '',
      diff: money((item.receiptAmount ?? 0) - item.orderAmount),
    });
  } else {
    text = t('fck.alert.NO_RECEIPT.text', { what: problemText(item, t) || product });
  }
  const hintId = `fck-resend-why-${item.id}`;
  return (
    <div className={styles.alert} role={item.status === 'ERROR' ? 'alert' : 'status'} data-testid={`fck-alert-${item.orderNumber}`}>
      <CircleX aria-hidden />
      <div className={styles.alertText}>
        <p className={styles.alertTitle}>{t(`fck.alert.${item.status as 'ERROR' | 'AMOUNT_MISMATCH' | 'NO_RECEIPT'}.title`, { order: item.orderNumber })}</p>
        <p>{text}</p>
      </div>
      <div className={styles.alertSide}>
        {item.status === 'ERROR' ? (
          <>
            <button type="button" className={styles.smallButton} disabled aria-describedby={hintId} data-testid="fck-resend">
              <RefreshCw aria-hidden />
              {t('fck.resend')}
            </button>
            <span id={hintId} className={styles.alertHint}>{t('fck.resend.why')}</span>
          </>
        ) : (
          <button type="button" className={styles.smallButton} onClick={() => onOpen(item.status === 'AMOUNT_MISMATCH' ? 'mismatch' : 'view', item)}>
            {t('fck.alert.open')}
          </button>
        )}
      </div>
    </div>
  );
}

/** «Chek qoidalari» (moliya-cheklar pastki kartasi) — EQ-09 varianti: chekni Elchi kuryeri chiqaradi. */
function RulesCard() {
  const { t } = useTranslation();
  const rules = [
    { icon: <Truck aria-hidden />, title: t('fck.rules.when'), text: t('fck.rules.whenText') },
    { icon: <Stamp aria-hidden />, title: t('fck.rules.what'), text: t('fck.rules.whatText') },
    { icon: <ReceiptText aria-hidden />, title: t('fck.rules.sum'), text: t('fck.rules.sumText') },
  ];
  return (
    <section className={styles.card} aria-labelledby="fck-rules-title" data-testid="fck-rules">
      <h2 id="fck-rules-title" className={styles.cardTitle}>{t('fck.rules.title')}</h2>
      <ul className={styles.rules}>
        {rules.map((rule) => (
          <li key={rule.title}>
            <span className={styles.ruleIcon}>{rule.icon}</span>
            <span><strong>{rule.title}</strong><span>{rule.text}</span></span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * «Cheklar» (FE-44, moliya-cheklar + .planshet / .mobil / .holatlar; EQ-09 — chekni Elchi kuryeri chiqaradi): sverka
 * banneri, kunlik xulosa, muammoli cheklar (xato — «Qayta yuborish» yopiq va sababi; summa farqi; chek ma'lumoti yetmagan),
 * holat tablari (+ «Chek yo‘q»), eksport, qidiruv, davr va chiqaruvchi, jadval (telefonda kartalar), chek ko'rish va summa
 * farqi oynalari, «Chek qoidalari». Faqat o'qish (qabul mezoni 4). Ro'yxat endpointi hali yo'q (404/403) — soxta chek yo'q.
 */
export default function FinanceReceiptsPage() {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const now = useMinuteNow();
  const today = tashkentDate(now);
  const { tab, day, issuer, search, page, update } = useReceiptParams(today);
  const [phoneLimit, setPhoneLimit] = useState(PAGE_SIZE);
  const [viewing, setViewing] = useState<FiscalReceipt | null>(null);
  const [mismatch, setMismatch] = useState<FiscalReceipt | null>(null);
  const [sheet, setSheet] = useState<'filters' | 'more' | null>(null);
  const [exporting, setExporting] = useState(false);
  usePageBack('none');

  const filters = useMemo<ReceiptFilters>(() => ({ date: day, status: tab === 'ALL' ? null : tab, issuer, search }), [day, tab, issuer, search]);
  const list = useReceiptsQuery(filters, phone ? 1 : page, phone ? phoneLimit : PAGE_SIZE);
  const summary = useReceiptSummaryQuery(day);
  const pdf = useReceiptsPdfMutation();
  const placement = phone ? 'top' as const : 'bottomRight' as const;

  const listData = list.data?.available ? list.data.data : null;
  const summaryData = summary.data?.available ? summary.data.data : null;
  const unavailable = list.data?.available === false || summary.data?.available === false;
  const counts = listData?.counts ?? null;
  const items = listData?.items ?? [];
  const total = listData?.total ?? 0;

  const go = (patch: Parameters<typeof update>[0]) => {
    setPhoneLimit(PAGE_SIZE);
    update(patch);
  };
  const onAction = (action: ReceiptAction, item: FiscalReceipt) => {
    if (action === 'mismatch') setMismatch(item);
    else setViewing(item);
  };

  const exportCsv = async () => {
    setSheet(null);
    setExporting(true);
    try {
      const all = await getAllReceipts(filters);
      const csv = receiptsCsv(all, {
        receipt: t('fck.col.receipt'), order: t('fck.col.order'), delivered: t('fck.csv.delivered'), issuer: t('fck.csv.issuer'),
        goods: t('fck.csv.goods'), delivery: t('fck.csv.delivery'), orderAmount: t('fck.csv.orderAmount'), receiptAmount: t('fck.csv.receiptAmount'),
        wholesaler: t('fck.csv.wholesaler'), tin: t('fck.csv.tin'), status: t('fck.col.status'), note: t('fck.csv.note'),
        statusText: (status) => t(`fck.status.${status}`), issuerText: (item) => (item.issuer ? t(`fck.issuer.${item.issuer}`) : ''),
        noteText: (item) => statusNote(item, t), dateTime: (value) => tashkentDateTime(value),
      });
      const name = `cheklar_${day ? formatCsvDate(day) : t('fck.csv.allDays')}.csv`;
      saveCsv(csv, name);
      notification.success({ title: t('fck.toast.export'), description: t('fck.toast.exportText', { name, count: all.length }), placement, duration: 5 });
    } catch (error) {
      notification.error({ title: t('fck.toast.exportError'), description: getApiErrorMessage(error), placement, duration: 6 });
    } finally {
      setExporting(false);
    }
  };

  const exportPdf = () => {
    setSheet(null);
    pdf.mutate(filters, {
      onSuccess: (result) => {
        if (result.saved) notification.success({ title: t('fck.toast.export'), description: result.fileName, placement, duration: 5 });
        else notification.warning({ title: t('fck.toast.pdfMissing'), description: t('fck.toast.pdfMissingText'), placement, duration: 8 });
      },
      onError: (error) => notification.error({ title: t('fck.toast.exportError'), description: httpStatus(error) === null ? t('fck.toast.network') : getApiErrorMessage(error), placement, duration: 6 }),
    });
  };

  const dayOptions = [
    ...Array.from({ length: DAY_OPTIONS }, (_, index) => addDays(today, -index)),
    ...(day && day < addDays(today, -(DAY_OPTIONS - 1)) ? [day] : []),
  ].map((value) => ({ value, label: dayLabel(value, today, t) }));
  const dayPill = (
    <PillSelect
      label={t('fck.day')}
      value={day ?? ALL_DAYS}
      icon={Calendar}
      onChange={(value) => go({ kun: value, sahifa: null })}
      options={[...dayOptions, { value: ALL_DAYS, label: t('fck.day.all') }]}
      onClear={day ? () => go({ kun: ALL_DAYS, sahifa: null }) : undefined}
      clearLabel={t('fck.day.clear')}
      className={styles.pill}
    />
  );
  const issuerPill = (
    <PillSelect
      label={t('fck.issuer')}
      value={issuer ?? ''}
      onChange={(value) => go({ chiqaruvchi: value || null, sahifa: null })}
      options={[{ value: '', label: t('fck.issuer.all') }, ...RECEIPT_ISSUERS.map((value) => ({ value, label: t(`fck.issuer.${value}`) }))]}
      className={styles.pill}
    />
  );

  const dayWord = day === today ? t('fck.head.today') : day ? t('fck.head.dayOn', { date: formatCsvDate(day) }) : t('fck.head.allDays');
  const head = (
    <div className={styles.head}>
      <div className={styles.headRow}>
        <h2 data-testid="fck-summary">
          {unavailable ? t('fck.head.unavailable') : summaryData
            ? summaryData.total
              ? summaryData.problems
                ? t('fck.head.problems', { day: dayWord, total: summaryData.total, issued: summaryData.issued, problems: summaryData.problems })
                : t('fck.head.ok', { day: dayWord, total: summaryData.total, issued: summaryData.issued })
              : t('fck.head.none', { day: dayWord })
            : t('fck.title')}
        </h2>
        {phone && !unavailable ? (
          <button type="button" className={styles.iconButton} aria-label={t('fck.more')} title={t('fck.more')} onClick={() => setSheet('more')}>
            <EllipsisVertical aria-hidden />
          </button>
        ) : null}
      </div>
      <div className={styles.meta}>
        {unavailable ? (
          <span><Info aria-hidden /><span>{t('fck.head.unavailableMeta')}</span></span>
        ) : (
          <>
            <span>
              <RefreshCw aria-hidden />
              <span>{rich(t('fck.head.live'), { time: <strong>{summaryData?.lastIssuedAt ? tashkentClock(Date.parse(summaryData.lastIssuedAt)) : '—'}</strong> })}</span>
            </span>
            {summaryData ? (
              <span><span>{rich(t('fck.head.orders', { day: dayWord, count: summaryData.deliveredOrders }), { amount: <strong>{t('fck.sum', { amount: money(summaryData.ordersAmount) })}</strong> })}</span></span>
            ) : null}
          </>
        )}
      </div>
    </div>
  );

  const exportMenu = (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      rootClassName={rowMenu.root}
      disabled={exporting || pdf.isPending}
      menu={{
        items: [
          { key: 'csv', icon: <FileSpreadsheet aria-hidden />, label: t('fck.export.csv') },
          { key: 'pdf', icon: <FileText aria-hidden />, label: t('fck.export.pdf') },
        ],
        onClick: ({ key }) => (key === 'csv' ? void exportCsv() : exportPdf()),
      }}
    >
      <button type="button" className={styles.exportButton} aria-busy={exporting || pdf.isPending || undefined} data-testid="fck-export">
        <Download aria-hidden />
        {t('fck.export')}
        <ChevronDown aria-hidden />
      </button>
    </Dropdown>
  );

  const tabs = (
    <div className={styles.tabsRow}>
      <div className={styles.tabs} role="tablist" aria-label={t('fck.tabs')}>
        {TABS.map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            className={styles.tab}
            data-alert={value !== 'ALL' && value !== 'ISSUED' && value !== 'PENDING' && (counts?.[value] ?? 0) > 0 ? true : undefined}
            onClick={() => go({ holat: value, sahifa: null })}
            data-testid={`fck-tab-${value}`}
          >
            {t(`fck.tab.${value}`)}
            <span className={styles.tabCount}>{counts ? counts[value] : list.isError ? '—' : '…'}</span>
          </button>
        ))}
      </div>
      {phone ? null : exportMenu}
    </div>
  );

  // «Filtrlar 1» (moliya-cheklar.mobil): davr ham hisoblanadi — u chip bo'lib yonida turadi.
  const activeFilters = (day ? 1 : 0) + (issuer ? 1 : 0);
  const toolbar = phone ? (
    <div className={styles.toolbar}>
      <SearchBox value={search} onChange={(value) => go({ q: value || null, sahifa: null })} />
      <div className={styles.phoneFilters}>
        <button type="button" className={styles.filterButton} data-active={activeFilters ? true : undefined} onClick={() => setSheet('filters')}>
          <SlidersHorizontal aria-hidden />
          {t('fck.filters')}
          {activeFilters ? <span className={styles.filterCount}>{activeFilters}</span> : null}
        </button>
        {day ? (
          <span className={styles.chip}>
            {dayLabel(day, today, t)}
            <button type="button" aria-label={t('fck.day.clear')} onClick={() => go({ kun: ALL_DAYS, sahifa: null })}><X aria-hidden /></button>
          </span>
        ) : null}
      </div>
    </div>
  ) : (
    <div className={styles.toolbar}>
      <SearchBox value={search} onChange={(value) => go({ q: value || null, sahifa: null })} />
      {dayPill}
      {issuerPill}
    </div>
  );

  const filtered = Boolean(search) || Boolean(issuer);
  let body;
  if (list.isError && !list.data) {
    body = <FraudErrorBlock title={t('fck.error.title')} text={t('fck.error.text')} error={list.error} onRetry={() => void list.refetch()} retrying={list.isFetching} testId="fck-error" />;
  } else if (!list.data) {
    body = (
      <div className={styles.skeleton} aria-busy>
        {[78, 64, 82, 58].map((width, index) => <span key={index} className={ui.bar} style={{ width: `${width}%` }} />)}
        <FraudSpinner>{t('fck.loading')}</FraudSpinner>
      </div>
    );
  } else if (!items.length) {
    const tabEmpty = tab !== 'ALL';
    body = (
      <div className={styles.empty} data-testid="fck-empty">
        <span className={ui.emptyIcon} aria-hidden>{tabEmpty ? <CircleAlert /> : <ReceiptText />}</span>
        <h3>{tabEmpty ? t(`fck.empty.${tab}`) : filtered ? t('fck.empty.filtered') : t('fck.empty.day')}</h3>
        <p>{tabEmpty ? t('fck.empty.tabText') : filtered ? t('fck.empty.filteredText') : t('fck.empty.dayText', { day: dayWord })}</p>
        {tabEmpty ? <button type="button" className={ui.btn} onClick={() => go({ holat: null, sahifa: null })}>{t('fck.empty.all')}</button> : null}
        {!tabEmpty && !filtered && day !== today ? <button type="button" className={ui.btn} onClick={() => go({ kun: today, sahifa: null })}>{t('fck.empty.today')}</button> : null}
      </div>
    );
  } else if (phone) {
    body = (
      <>
        <p className={styles.phoneCount}>{t('fck.phone.count', { count: total })}</p>
        <ReceiptCards items={items} withDay={!day} onAction={onAction} />
        <p className={styles.phoneMore}>{t('fck.phone.shown', { shown: items.length, total })}{items.length >= total ? <> · {t('fck.phone.all')}</> : null}</p>
        {items.length < total && phoneLimit < 100 ? (
          <button type="button" className={`${ui.btn} ${styles.phoneMoreButton}`} onClick={() => setPhoneLimit((value) => Math.min(100, value + PAGE_SIZE))}>{t('fck.phone.more')}</button>
        ) : null}
      </>
    );
  } else {
    body = (
      <>
        <ReceiptTable items={items} withDay={!day} onAction={onAction} caption={t('fck.caption')} />
        <Pager page={page} pageSize={PAGE_SIZE} total={total} onPage={(value) => go({ sahifa: String(value) })} totalLabel={t('fck.pager', { total })} compact />
      </>
    );
  }

  if (unavailable) {
    return (
      <div className={`${styles.page} ${withdrawalStyles.page}`} data-layout={phone ? 'phone' : undefined}>
        <SverkaBanner now={now} canOpen />
        {head}
        <section className={styles.card} aria-label={t('fck.list')} data-testid="fck-list">
          <div className={styles.empty} data-testid="fck-unavailable">
            <span className={ui.emptyIcon} aria-hidden><CircleAlert /></span>
            <h3>{t('fck.unavailable.title')}</h3>
            <p>{t('fck.unavailable.text')}</p>
          </div>
        </section>
        <RulesCard />
      </div>
    );
  }

  return (
    <div className={`${styles.page} ${withdrawalStyles.page}`} data-layout={phone ? 'phone' : undefined}>
      <SverkaBanner now={now} canOpen />
      {head}
      {summaryData?.attention.length ? (
        <div className={styles.alerts}>
          {summaryData.attention.map((item) => <AttentionAlert key={item.id} item={item} onOpen={onAction} />)}
        </div>
      ) : null}
      {tabs}
      <section className={styles.card} aria-label={t('fck.list')} data-phone={phone || undefined} data-testid="fck-list">
        {toolbar}
        {body}
      </section>
      <RulesCard />
      <ReceiptViewDialog item={viewing} onClose={() => setViewing(null)} />
      <MismatchDialog item={mismatch} onClose={() => setMismatch(null)} />
      <Dialog open={sheet === 'filters'} title={t('fck.filters')} description={t('fck.filters.sub')} icon={<SlidersHorizontal />} onClose={() => setSheet(null)} testId="fck-filters">
        <div className={styles.sheet}>
          {dayPill}
          {issuerPill}
          <p className={styles.sheetHint}>{t('fck.filters.hint')}</p>
        </div>
      </Dialog>
      <Dialog open={sheet === 'more'} title={t('fck.more')} description={t('fck.more.sub', { day: dayLabel(day, today, t), count: total })} icon={<Download />} onClose={() => setSheet(null)} testId="fck-more">
        <div className={styles.sheetActions}>
          <button type="button" className={styles.sheetAction} onClick={() => void exportCsv()} disabled={exporting}><FileSpreadsheet aria-hidden />{t('fck.export.csv')}</button>
          <button type="button" className={styles.sheetAction} onClick={exportPdf} disabled={pdf.isPending}><FileText aria-hidden />{t('fck.export.pdf')}</button>
        </div>
      </Dialog>
    </div>
  );
}

