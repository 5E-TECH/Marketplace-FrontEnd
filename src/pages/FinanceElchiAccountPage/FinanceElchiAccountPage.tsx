import { App } from 'antd';
import { Download } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMinuteNow } from '../../features/adminFraud/ui/useMinuteNow';
import { isRouteMissing, type ExportFormat } from '../../features/financeAccounts/api/accountsApi';
import { useElchiAccountQuery, useElchiActMutation, useElchiExportMutation, useElchiParcelsQuery } from '../../features/financeAccounts/api/accountsQueries';
import { elchiAccountLines, lastTransfer, lateFromItem, lateFromParcel, monthOf } from '../../features/financeAccounts/lib/elchiView';
import { money } from '../../features/financeAccounts/lib/ledgerView';
import { EntriesPanel } from '../../features/financeAccounts/ui/EntriesPanel';
import { accountStyles as styles, useDelayed } from '../../features/financeAccounts/ui/helpers';
import {
  useAwaitingDaysQuery,
  useDayProblemsQuery,
  useLateSummaryQuery,
  useReconciliationDaysQuery,
  useTariffNoteQuery,
} from '../../features/financeReconciliation/api/reconciliationQueries';
import { dayEntries } from '../../features/financeReconciliation/lib/reconView';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { addDays, tashkentDate } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { usePageBack } from '../../shared/ui/PageHeader/pageTitle';
import { SverkaBanner } from '../FinanceWithdrawalsPage/components/SverkaBanner';
import { ElchiExportDialog } from './components/ElchiExportDialog';
import { HistoryCard, ParcelsCard } from './components/ElchiLists';
import { AgeCard, ElchiAccountCard, LateBanner, StatCards } from './components/ElchiSummary';

/** Sverka oynasi — FE-19 bilan bir xil: oxirgi 31 kun. */
const WINDOW_DAYS = 31;
const ELCHI = { type: 'ELCHI', ownerId: null } as const;

/**
 * «Elchi bilan hisob-kitob» (moliya-elchi-hisobi №220, Elchi sverkasi → «Hisob-kitob»): Elchi'da turgan pul, bugungi
 * o'tkazma, kechikkan, sverka farqi; yoshi bo'yicha jadval va tarif; ELCHI hisobi (yashirilgan yetkazish); Elchi'dagi
 * posilkalar; o'tkazmalar tarixi. Elchi'dagi pul, yosh guruhlari, ELCHI hisobi va posilkalar — backend
 * `GET /admin/finance/elchi-account(/parcels)`; o'tkazmalar, kutilayotgan kunlar, farq va tarif — FE-19 / BE-25 API.
 * Eksport va oylik akt — taklif (`docs/api-taklif/fe-42`).
 */
export default function FinanceElchiAccountPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  // «Kunlik sverka» yonidagi tab: sarlavha «Elchi sverkasi», orqaga havola yo'q (dizayn №220).
  usePageBack('none');
  const now = useMinuteNow();
  const today = tashkentDate(now);
  const range = useMemo(() => ({ from: addDays(today, -(WINDOW_DAYS - 1)), to: today }), [today]);
  const daysQuery = useReconciliationDaysQuery(range);
  const awaitingQuery = useAwaitingDaysQuery(range);
  const lateSummary = useLateSummaryQuery();
  const tariff = useTariffNoteQuery();
  const elchi = useElchiAccountQuery();
  const exporter = useElchiExportMutation();
  const act = useElchiActMutation();
  const [dialog, setDialog] = useState(false);
  const [panel, setPanel] = useState(false);

  const days = useMemo(() => daysQuery.data ?? [], [daysQuery.data]);
  const awaitingDays = useMemo(() => awaitingQuery.data ?? [], [awaitingQuery.data]);
  const account = elchi.data ?? null;
  const awaiting = account?.awaiting ?? null;
  const entries = useMemo(() => dayEntries(days, awaitingDays), [days, awaitingDays]);
  const last = lastTransfer(days);
  const empty = daysQuery.isSuccess && !days.length && !awaitingDays.length && (!account || account.awaiting.count === 0);
  const loading = useDelayed(daysQuery.isPending || elchi.isPending);

  // Kechikkan: backend `awaiting.late` (bo'lmasa FE-19 xulosasi); ro'yxat — eng eski posilkalardan kechikkanlari.
  const late = awaiting?.late ?? (elchi.isError ? lateSummary.data : undefined);
  const lateCount = late?.count ?? 0;
  const lateParcels = useElchiParcelsQuery({ page: 1, limit: 10 }, Boolean(awaiting && awaiting.late.count > 0));
  const lateDay = days.find((day) => (day.lateCount ?? 0) > 0)?.day ?? '';
  const lateItems = useDayProblemsQuery(lateDay, 'LATE', lateCount > 0 && !awaiting && Boolean(lateDay));
  const lateRows = awaiting
    ? (lateParcels.data?.items ?? []).filter((row) => row.lateDays !== null).map(lateFromParcel)
    : (lateItems.data?.items ?? []).map(lateFromItem);
  const lines = account ? elchiAccountLines(account.balance) : null;

  const toastPlace = phone ? 'top' : 'bottomRight';
  const download = (format: ExportFormat) => {
    exporter.mutate({ format, day: today }, {
      onSuccess: (file) => {
        setDialog(false);
        notification.success({ title: t('fac.toast.exported'), description: file.fileName, placement: toastPlace, duration: 5 });
      },
      onError: (error) => notification.error({ title: t('fac.toast.exportFailed'), description: isRouteMissing(error) ? t('fac.notServed.export') : getApiErrorMessage(error), placement: toastPlace }),
    });
  };
  const downloadAct = () => {
    act.mutate(monthOf(today), {
      onSuccess: (file) => notification.success({ title: t('fac.toast.exported'), description: file.fileName, placement: toastPlace, duration: 5 }),
      onError: (error) => notification.error({ title: t('fac.toast.exportFailed'), description: isRouteMissing(error) ? t('fac.notServed.act') : getApiErrorMessage(error), placement: toastPlace }),
    });
  };

  const remittedWindow = days.length
    ? { since: [...days].sort((a, b) => a.day.localeCompare(b.day))[0].day, orders: days.reduce((total, day) => total + day.orders, 0) }
    : null;

  return (
    <div className={styles.page} data-layout={phone ? 'phone' : 'wide'}>
      <SverkaBanner now={now} canOpen />
      <div className={styles.toolbar}>
        <div className={styles.tabs} role="tablist" aria-label={t('frc.sections')}>
          <button type="button" role="tab" aria-selected={false} className={styles.pill} onClick={() => void navigate('/finance')}>{t('frc.tab.daily')}</button>
          <button type="button" role="tab" aria-selected className={styles.pill}>{t('frc.tab.account')}</button>
        </div>
        {phone ? (
          <button type="button" className={`${styles.button} ${styles.iconButton}`} aria-haspopup="dialog" aria-label={t('fac.elchi.export.aria')} title={t('fac.elchi.export.aria')} onClick={() => setDialog(true)} data-testid="fac-elchi-export-open">
            <Download aria-hidden />
          </button>
        ) : (
          <button type="button" className={styles.button} aria-haspopup="dialog" onClick={() => setDialog(true)} data-testid="fac-elchi-export-open">
            <Download aria-hidden />
            {t('fac.export.button')}
          </button>
        )}
      </div>
      {late && lateCount > 0 ? <LateBanner late={late} parcels={lateRows} /> : null}
      <StatCards
        today={today}
        awaiting={awaiting}
        error={elchi.isError}
        days={days}
        awaitingDays={awaitingDays}
        late={late}
        loading={loading && !daysQuery.data && !account}
      />
      {empty ? null : (
        <div className={styles.split}>
          <div className={styles.splitMain}>
            <AgeCard awaiting={awaiting} ledger={account?.ledger ?? null} asOf={account?.generatedAt ?? null} tariff={tariff.data} example={last} phone={phone} />
          </div>
          <div className={styles.splitSide} style={{ flexBasis: 340 }}>
            <ElchiAccountCard
              balance={account?.balance ?? null}
              error={elchi.isError ? elchi.error : null}
              onRetry={() => void elchi.refetch()}
              loading={elchi.isPending}
              lastFee={last && last.elchiFee != null ? { day: last.day, amount: last.elchiFee } : null}
              onEntries={() => setPanel(true)}
            />
          </div>
        </div>
      )}
      <ParcelsCard awaiting={awaiting} phone={phone} empty={empty} />
      <HistoryCard
        entries={entries}
        phone={phone}
        remitted={null}
        derivedRemitted={remittedWindow}
        loading={loading && !daysQuery.data}
        error={daysQuery.isError ? daysQuery.error : null}
        onRetry={() => void daysQuery.refetch()}
        actBusy={act.isPending}
        onAct={downloadAct}
      />
      {dialog ? (
        <ElchiExportDialog
          parcels={awaiting ? awaiting.count : null}
          busy={exporter.isPending}
          onClose={() => setDialog(false)}
          onDownload={download}
        />
      ) : null}
      {panel ? (
        <EntriesPanel
          open
          account={ELCHI}
          title={t('fac.elchi.entries.title')}
          subtitle={lines?.perOrder != null ? t('fac.elchi.entries.sub', { amount: money(lines.perOrder) }) : t('fac.elchi.account.sub')}
          onClose={() => setPanel(false)}
        />
      ) : null}
    </div>
  );
}
