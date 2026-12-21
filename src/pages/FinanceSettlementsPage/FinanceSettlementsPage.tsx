import { CalendarClock, CalendarDays, FileSpreadsheet, Hourglass, Inbox, Search, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { FraudErrorBlock, FraudSpinner } from '../../features/adminFraud/ui/FraudStates';
import ui from '../../features/adminFraud/ui/fraudUi.module.css';
import { useMinuteNow } from '../../features/adminFraud/ui/useMinuteNow';
import { useCurrentUserQuery } from '../../features/auth/api/useCurrentUserQuery';
import { fetchFinanceActPdf } from '../../features/financeSettlements/api/financeSettlementsApi';
import {
  useFinanceActsQueries,
  useFinanceDisputesQuery,
  useFinanceSettlementsQuery,
  useSettlementSettingsQuery,
  useSettlementStatusQuery,
} from '../../features/financeSettlements/api/financeSettlementsQueries';
import { nextRunAt, payoutSum, periodChoices } from '../../features/financeSettlements/lib/financeSettlementView';
import type { FinanceAct, FinanceDispute, FinanceSettlement, SettlementStatus } from '../../features/financeSettlements/model/financeSettlementTypes';
import { AnswerDisputeDialog, BankFileDialog, MarkPaidDialog, RunSettlementsDialog, SettlementSettingsDialog } from '../../features/financeSettlements/ui/SettlementDialogs';
import { useWholesalerLabel } from '../../features/financeSettlements/ui/useWholesalerLabel';
import { periodLabel } from '../../features/wholesalerCabinet/lib/panelStats';
import { payoutOf } from '../../features/wholesalerCabinet/lib/settlementView';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { UNKNOWN_COUNT } from '../../shared/lib/countText';
import { tashkentDateTime } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { formatMoney, formatMoneyNbsp } from '../../shared/ui/MoneyText/formatMoney';
import { usePageBack } from '../../shared/ui/PageHeader/pageTitle';
import { Pager } from '../../shared/ui/Pager/Pager';
import { PillSelect } from '../../shared/ui/PillSelect/PillSelect';
import { PrintDialog } from '../../shared/ui/PrintDialog/PrintDialog';
import { SettlementCards, SettlementTable } from './components/SettlementList';
import { DisputesCard, ExportedRegistry, SettingsCard } from './components/SidePanels';
import { SETTLEMENT_TABS, useSettlementParams, type SettlementTab } from './model/settlementParams';
import styles from './FinanceSettlementsPage.module.css';

const PAGE_SIZE = 20;

type OpenDialog =
  | { kind: 'bank'; period: string | null }
  | { kind: 'run' }
  | { kind: 'settings' }
  | { kind: 'paid'; item: FinanceSettlement }
  | { kind: 'answer'; dispute: FinanceDispute }
  | { kind: 'pdf'; item: FinanceSettlement }
  | null;

/** Holat tabining soni: «Hammasi», «Tayyor», «Bank faylida» — 100 talik ro'yxatlardan, qolgani — `limit=1` ning `total`i. */
function useTabCounts() {
  const all = useSettlementStatusQuery();
  const ready = useSettlementStatusQuery('READY');
  const exported = useSettlementStatusQuery('EXPORTED');
  const paid = useFinanceSettlementsQuery({ status: 'PAID', page: 1, limit: 1 });
  const netted = useFinanceSettlementsQuery({ status: 'NETTED', page: 1, limit: 1 });
  const voided = useFinanceSettlementsQuery({ status: 'VOID', page: 1, limit: 1 });
  const counts: Record<SettlementTab, number | undefined> = {
    ALL: all.data?.total,
    READY: ready.data?.total,
    EXPORTED: exported.data?.total,
    PAID: paid.data?.total,
    NETTED: netted.data?.total,
    VOID: voided.data?.total,
  };
  const failed: Record<SettlementTab, boolean> = { ALL: all.isError, READY: ready.isError, EXPORTED: exported.isError, PAID: paid.isError, NETTED: netted.isError, VOID: voided.isError };
  return { all, ready, exported, counts, failed };
}

/**
 * «Optoviklar bilan hisob-kitob» (FE-51, MOL-7; moliya-optovik-hisob №224 — chizilmagan, moliya-yechish uslubida):
 * dushanba aktlari (summa, holat, optovik javobi), bank fayli va «To'landi», optovik e'tirozlari va javob, sozlamalar.
 * Summa va holat optovik kabinetidagi bilan bir xil (`payoutOf`, `wp.act.state`). Telefonda — kartalar.
 */
export default function FinanceSettlementsPage() {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  // To'liq jadval ~1000 px: yon menyu (260) va chetlar bilan 1340 px dan tor ekranda — ixcham jadval (3 ustun)
  const compact = useMediaQuery('(max-width: 1339.98px)') && !phone;
  const now = useMinuteNow();
  const role = useCurrentUserQuery().data?.role;
  const canAct = role === 'FINANCE' || role === 'SUPERADMIN';
  const { tab, period, page, update } = useSettlementParams();
  const [dialog, setDialog] = useState<OpenDialog>(null);
  usePageBack('none');

  const status: SettlementStatus | undefined = tab === 'ALL' ? undefined : tab;
  const list = useFinanceSettlementsQuery({ status, periodEnd: period || undefined, page, limit: PAGE_SIZE });
  const { all, ready, exported, counts, failed } = useTabCounts();
  const disputes = useFinanceDisputesQuery();
  const settings = useSettlementSettingsQuery();
  const label = useWholesalerLabel();
  const wholesaler = (item: Pick<FinanceSettlement, 'wholesalerId' | 'wholesalerName'>) => label(item.wholesalerId, item.wholesalerName);

  const items = list.data?.items ?? [];
  const actQueries = useFinanceActsQueries(items.map((item) => item.id));
  const acts = useMemo(() => {
    const map = new Map<string, FinanceAct>();
    for (const query of actQueries) if (query.data) map.set(query.data.settlement.id, query.data);
    return map;
  }, [actQueries]);

  const periods = useMemo(() => periodChoices(all.data?.items ?? []), [all.data]);
  const payable = useMemo(() => [...(ready.data?.items ?? []), ...(exported.data?.items ?? [])], [ready.data, exported.data]);
  const bankPeriods = useMemo(() => periodChoices(payable), [payable]);
  const exportedItems = exported.data?.items ?? [];
  const readyItems = ready.data?.items ?? [];

  const go = (patch: Parameters<typeof update>[0]) => update(patch);
  const nextRun = tashkentDateTime(nextRunAt(now));
  const windowDays = settings.data?.returnWindowDays;

  const head = (
    <div className={styles.headRow}>
      <div className={styles.head}>
        <h2 data-testid="fws-head">
          {ready.data
            ? ready.data.total > 0 ? t('fws.head.ready', { count: ready.data.total, amount: formatMoneyNbsp(payoutSum(readyItems)) }) : t('fws.head.readyNone')
            : t('fws.title')}
        </h2>
        <div className={styles.meta}>
          <span><CalendarClock aria-hidden /><span>{t('fws.head.schedule', { when: nextRun })}</span></span>
          <span data-testid="fws-head-window">
            <Hourglass aria-hidden />
            <span>{windowDays === null ? t('fws.head.windowUnknown') : windowDays === undefined ? '…' : t('fws.head.window', { days: windowDays })}</span>
          </span>
        </div>
      </div>
      {canAct ? (
        <div className={styles.headActions}>
          <button type="button" className={styles.bigButton} onClick={() => setDialog({ kind: 'run' })} data-testid="fws-run">
            <CalendarClock aria-hidden />{t('fws.action.run')}
          </button>
          <button type="button" className={`${styles.bigButton} ${styles.primaryButton}`} onClick={() => setDialog({ kind: 'bank', period: null })} data-testid="fws-bank">
            <FileSpreadsheet aria-hidden />{t('fws.action.bankFile')}
          </button>
        </div>
      ) : null}
    </div>
  );

  const tabs = (
    <div className={styles.tabs} role="tablist" aria-label={t('fws.tabs')}>
      {SETTLEMENT_TABS.map((value) => (
        <button
          key={value}
          type="button"
          role="tab"
          aria-selected={tab === value}
          className={styles.tab}
          onClick={() => go({ tab: value, page: null })}
          data-testid={`fws-tab-${value}`}
        >
          {t(`fws.tab.${value}`)}
          <span className={styles.tabCount}>{counts[value] ?? (failed[value] ? UNKNOWN_COUNT : '…')}</span>
        </button>
      ))}
    </div>
  );

  const periodOptions = [{ value: '', label: t('fws.period.all') }, ...periods.map((item) => ({ value: item.periodEnd, label: periodLabel(item.periodStart, item.periodEnd) }))];
  const toolbar = (
    <div className={styles.toolbar}>
      <PillSelect
        label={t('fws.period')}
        value={period}
        icon={CalendarDays}
        onChange={(value) => go({ period: value || null, page: null })}
        options={periodOptions}
        onClear={period ? () => go({ period: null, page: null }) : undefined}
        clearLabel={t('fws.period.clear')}
      />
    </div>
  );

  const caption = tab === 'ALL' ? t('fws.table') : `${t('fws.table')} — ${t(`fws.tab.${tab}`)}`;
  let body;
  if (list.isError && !list.data) {
    body = <FraudErrorBlock title={t('fws.error.title')} text={t('fws.error.text')} error={list.error} onRetry={() => void list.refetch()} retrying={list.isFetching} testId="fws-error" />;
  } else if (!list.data) {
    body = (
      <div className={styles.skeleton} aria-busy>
        {[78, 64, 82, 58].map((width, index) => <span key={index} className={ui.bar} style={{ width: `${width}%` }} />)}
        <FraudSpinner>{t('fws.loading')}</FraudSpinner>
      </div>
    );
  } else if (!items.length) {
    body = all.data?.total === 0 ? (
      <div className={ui.empty} data-testid="fws-empty">
        <span className={ui.emptyIcon} aria-hidden><Inbox /></span>
        <h3>{t('fws.empty.none')}</h3>
        <p>{t('fws.empty.noneText', { when: nextRun })}</p>
      </div>
    ) : (
      <div className={ui.empty} data-testid="fws-empty">
        <span className={ui.emptyIcon} aria-hidden><Search /></span>
        <h3>{t('fws.empty.tab')}</h3>
        <p>{t('fws.empty.tabText')}</p>
        <button type="button" className={ui.btn} onClick={() => go({ tab: null, period: null, page: null })}>{t('fws.empty.all')}</button>
      </div>
    );
  } else {
    body = (
      <>
        {phone
          ? <SettlementCards items={items} acts={acts} wholesaler={wholesaler} caption={caption} />
          : <SettlementTable items={items} acts={acts} wholesaler={wholesaler} caption={caption} compact={compact} onPdf={(item) => setDialog({ kind: 'pdf', item })} />}
        <div className={styles.pagerRow}>
          <Pager page={page} pageSize={PAGE_SIZE} total={list.data.total} onPage={(value) => go({ page: String(value) })} totalLabel={t('fws.pager', { total: list.data.total })} compact />
        </div>
      </>
    );
  }

  const answerDispute = dialog?.kind === 'answer' ? dialog.dispute : null;
  const paidItem = dialog?.kind === 'paid' ? dialog.item : null;
  const pdfItem = dialog?.kind === 'pdf' ? dialog.item : null;

  return (
    <div className={styles.page} data-layout={phone ? 'phone' : undefined}>
      {settings.data && settings.data.returnWindowDays === null ? (
        <div className={ui.warnNote} role="alert" data-testid="fws-window-alert">
          <TriangleAlert aria-hidden />
          <div><p>{t('fws.alert.window')}</p><p>{t('fws.alert.windowText')}</p></div>
        </div>
      ) : null}
      {head}
      {tabs}
      <div className={styles.board}>
        <section className={`${styles.card} ${styles.listCard}`} aria-label={t('fws.list')} data-phone={phone || undefined} data-testid="fws-list">
          {toolbar}
          {body}
        </section>
        <div className={styles.side}>
          <DisputesCard
            disputes={disputes.data?.items ?? []}
            loading={disputes.isPending}
            error={disputes.isError}
            wholesaler={(id) => label(id)}
            canAnswer={canAct}
            onAnswer={(dispute) => setDialog({ kind: 'answer', dispute })}
          />
          <SettingsCard settings={settings.data} error={settings.isError} canEdit={role === 'SUPERADMIN'} onEdit={() => setDialog({ kind: 'settings' })} />
        </div>
      </div>
      <ExportedRegistry
        items={exportedItems}
        wholesaler={wholesaler}
        canAct={canAct}
        phone={phone}
        compact={compact}
        onPaid={(item) => setDialog({ kind: 'paid', item })}
        onBankFile={(value) => setDialog({ kind: 'bank', period: value })}
      />

      {dialog?.kind === 'bank' ? (
        <BankFileDialog
          open
          periods={bankPeriods}
          initialPeriod={dialog.period}
          items={payable}
          settings={settings.data}
          exportedCount={(periodEnd) => (exported.isFetching ? null : exportedItems.filter((item) => item.periodEnd === periodEnd).length)}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === 'run' ? <RunSettlementsDialog open onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === 'settings' ? <SettlementSettingsDialog open settings={settings.data} onClose={() => setDialog(null)} /> : null}
      <MarkPaidDialog settlement={paidItem} wholesaler={paidItem ? wholesaler(paidItem) : ''} onClose={() => setDialog(null)} />
      <AnswerDisputeDialog dispute={answerDispute} wholesaler={answerDispute ? label(answerDispute.wholesalerId) : ''} onClose={() => setDialog(null)} />
      {pdfItem ? (
        <PrintDialog
          open
          title={t('fws.act.pdfTitle', { number: pdfItem.number })}
          description={t('fws.act.pdfSub', { period: periodLabel(pdfItem.periodStart, pdfItem.periodEnd), wholesaler: wholesaler(pdfItem) })}
          load={() => fetchFinanceActPdf(pdfItem)}
          facts={[
            [t('fws.act.pdfFacts.period'), periodLabel(pdfItem.periodStart, pdfItem.periodEnd)],
            [t('fws.act.pdfFacts.payout'), t('fws.sum', { amount: formatMoney(payoutOf(pdfItem)) })],
            [t('fws.act.pdfFacts.state'), t(`wp.act.state.${pdfItem.status}`)],
          ]}
          previewCaption={t('fws.act.pdfCaption')}
          onClose={() => setDialog(null)}
          testId="fws-pdf-dialog"
        />
      ) : null}
    </div>
  );
}
