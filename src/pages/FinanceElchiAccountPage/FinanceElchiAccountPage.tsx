import { App } from 'antd';
import { Download } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMinuteNow } from '../../features/adminFraud/ui/useMinuteNow';
import { isRouteMissing, type ExportFormat } from '../../features/financeAccounts/api/accountsApi';
import { useElchiAccountQuery, useElchiActMutation, useElchiExportMutation, useElchiParcelsQuery } from '../../features/financeAccounts/api/accountsQueries';
import { derivedAtElchi, lastTransfer, lateFromItem, lateFromParcel, monthOf } from '../../features/financeAccounts/lib/elchiView';
import { ageFromAwaiting, money } from '../../features/financeAccounts/lib/ledgerView';
import { EntriesPanel } from '../../features/financeAccounts/ui/EntriesPanel';
import { isMissing, accountStyles as styles, useDelayed } from '../../features/financeAccounts/ui/helpers';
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

/**
 * «Elchi bilan hisob-kitob» (moliya-elchi-hisobi №220, Elchi sverkasi → «Hisob-kitob»): Elchi'da turgan pul, bugungi
 * o'tkazma, kechikkan, sverka farqi; yoshi bo'yicha jadval va tarif; ELCHI hisobi (yashirilgan yetkazish); Elchi'dagi
 * posilkalar; o'tkazmalar tarixi. O'tkazmalar, kutilayotgan kunlar, kechikkan, farq va tarif — haqiqiy FE-19 / BE-25
 * API; Elchi hisobi, yoshi bo'yicha (bugungi qator bilan) va posilkalar ro'yxati — taklif (`docs/api-taklif/fe-42`).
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
  const late = useLateSummaryQuery();
  const tariff = useTariffNoteQuery();
  const elchi = useElchiAccountQuery();
  const exporter = useElchiExportMutation();
  const act = useElchiActMutation();
  const [dialog, setDialog] = useState(false);
  const [panel, setPanel] = useState(false);

  const days = useMemo(() => daysQuery.data ?? [], [daysQuery.data]);
  const awaiting = useMemo(() => awaitingQuery.data ?? [], [awaitingQuery.data]);
  const served = elchi.data && !isMissing(elchi.data) ? elchi.data : null;
  const elchiMissing = isMissing(elchi.data);
  const realReady = daysQuery.isSuccess && !awaitingQuery.isPending;
  const derivedAt = elchiMissing && realReady ? derivedAtElchi(awaiting, days) : null;
  const atElchi = served?.atElchi ?? derivedAt;
  const ageRows = served ? served.byAge : elchiMissing && realReady ? ageFromAwaiting(awaiting, today) : null;
  const entries = useMemo(() => dayEntries(days, awaiting), [days, awaiting]);
  const last = lastTransfer(days);
  const empty = daysQuery.isSuccess && !days.length && !awaiting.length && (!served || served.atElchi.parcels === 0);
  const loading = useDelayed(daysQuery.isPending);
  const finishedDays = useMemo(() => {
    const set = new Set<string>([today, ...(served?.byAge ?? []).filter((row) => row.bucket < 2).map((row) => row.finishedOn), ...awaiting.map((day) => day.finishedOn)]);
    return [...set].sort().reverse();
  }, [today, served, awaiting]);

  // Kechikkan ogohlantirishi: buyurtmalar taklif ro'yxatidan («Kechikkan» tabi), bo'lmasa — FE-19 kun qatorlaridan.
  const lateCount = late.data?.count ?? 0;
  const lateParcels = useElchiParcelsQuery({ tab: 'LATE', page: 1, limit: 10 }, lateCount > 0);
  const lateMissing = isMissing(lateParcels.data);
  const lateDay = days.find((day) => (day.lateCount ?? 0) > 0)?.day ?? '';
  const lateItems = useDayProblemsQuery(lateDay, 'LATE', lateCount > 0 && lateMissing && Boolean(lateDay));
  const lateRows = lateParcels.data && !isMissing(lateParcels.data)
    ? lateParcels.data.items.map(lateFromParcel)
    : (lateItems.data?.items ?? []).map(lateFromItem);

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
      {late.data && lateCount > 0 ? <LateBanner late={late.data} parcels={lateRows} /> : null}
      <StatCards
        today={today}
        atElchi={atElchi}
        derived={Boolean(derivedAt)}
        atElchiMissing={elchiMissing}
        days={days}
        awaiting={awaiting}
        late={late.data}
        loading={loading && !daysQuery.data}
      />
      {empty ? null : (
        <div className={styles.split}>
          <div className={styles.splitMain}>
            <AgeCard rows={ageRows} todayMissing={!served && elchiMissing} today={today} asOf={served?.asOf ?? null} tariff={tariff.data} example={last} phone={phone} />
          </div>
          <div className={styles.splitSide} style={{ flexBasis: 340 }}>
            <ElchiAccountCard
              account={served?.account ?? null}
              missing={elchiMissing}
              loading={elchi.isPending}
              lastFee={last && last.elchiFee != null ? { day: last.day, amount: last.elchiFee } : null}
              onEntries={() => setPanel(true)}
            />
          </div>
        </div>
      )}
      <ParcelsCard today={today} awaiting={awaiting} finishedDays={finishedDays} phone={phone} empty={empty} />
      <HistoryCard
        entries={entries}
        phone={phone}
        remitted={served?.remitted ?? null}
        derivedRemitted={served ? null : remittedWindow}
        loading={loading && !daysQuery.data}
        error={daysQuery.isError ? daysQuery.error : null}
        onRetry={() => void daysQuery.refetch()}
        actBusy={act.isPending}
        onAct={downloadAct}
      />
      {dialog ? (
        <ElchiExportDialog
          parcels={atElchi ? atElchi.parcels : null}
          busy={exporter.isPending}
          onClose={() => setDialog(false)}
          onDownload={download}
        />
      ) : null}
      {panel && served ? (
        <EntriesPanel
          open
          accountId={served.account.id}
          accountType="ELCHI"
          title={t('fac.elchi.entries.title')}
          subtitle={served.account.perOrder != null ? t('fac.elchi.entries.sub', { amount: money(served.account.perOrder) }) : t('fac.elchi.account.sub')}
          onClose={() => setPanel(false)}
        />
      ) : null}
    </div>
  );
}
