import { useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import { ArrowLeftRight } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useCurrentUserQuery } from '../../features/auth/api/useCurrentUserQuery';
import {
  reconKeys,
  useAwaitingDaysQuery,
  useCodDailyCheckQuery,
  useDayProblemsQuery,
  useElchiCheckItemsQuery,
  useElchiCheckRunQuery,
  useLateSummaryQuery,
  useReconciliationDaysQuery,
  useStartCheckMutation,
  useTariffNoteQuery,
} from '../../features/financeReconciliation/api/reconciliationQueries';
import { dayEntries, defaultDay, panelKind, transferTime } from '../../features/financeReconciliation/lib/reconView';
import type { ItemFilter, RemittanceItem } from '../../features/financeReconciliation/model/reconciliationTypes';
import { httpStatus } from '../../features/wholesalerCabinet/lib/httpStatus';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { addDays, tashkentDate, tashkentDateTime } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { LoadError } from '../../shared/ui/LoadError/LoadError';
import { CheckCard } from './components/CheckCard';
import { CheckDiffs } from './components/CheckDiffs';
import { DayActionsSheet, DayExportDialog } from './components/DayExport';
import { DayPanel } from './components/DayPanel';
import { DaysColumn } from './components/DaysColumn';
import { ParcelsSection } from './components/ParcelsSection';
import styles from './FinanceReconciliationPage.module.css';

const WINDOW_DAYS = 31;
const MAX_WINDOW_DAYS = 366;
const VISIBLE_DAYS = 4;
const DAYS_STEP = 7;
const ACCOUNT_PATH = '/finance/elchi-account';

/** Skelet 400 ms dan keyin (komponentlar-E §14): tez javobda miltillamaydi. */
function useDelayed(active: boolean, delay = 400) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!active) return undefined;
    const timer = window.setTimeout(() => setLate(true), delay);
    return () => window.clearTimeout(timer);
  }, [active, delay]);
  return active && late;
}

/**
 * «Elchi sverkasi» → «Kunlik sverka» (FE-19, moliya-sverka; BE-46): Elchi bilan tekshiruv qatori, kunlar
 * (o'tkazma kelgan va kutilayotgan), tanlangan kun — farq sababi, «Kun jami» (TC3), posilkalar (farq qatori qizil —
 * TC1) va farqni izoh bilan yopish (TC2), oxirgi tekshiruv farqlari. Tanlangan kun URL da (`?kun=`).
 */
export default function FinanceReconciliationPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { notification } = App.useApp();
  const queryClient = useQueryClient();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const user = useCurrentUserQuery().data;
  const canAct = user?.role === 'FINANCE' || user?.role === 'SUPERADMIN';
  const me = useMemo(() => (user ? { id: user.id, name: user.name } : undefined), [user]);
  const [params, setParams] = useSearchParams();
  const [windowDays, setWindowDays] = useState(WINDOW_DAYS);
  const [visible, setVisible] = useState(VISIBLE_DAYS);
  const [dialog, setDialog] = useState<'export' | 'sheet' | null>(null);
  const [pageItems, setPageItems] = useState<RemittanceItem[]>([]);
  const today = tashkentDate();
  const range = useMemo(() => ({ from: addDays(today, -(windowDays - 1)), to: today }), [today, windowDays]);

  const days = useReconciliationDaysQuery(range);
  const awaiting = useAwaitingDaysQuery(range);
  const late = useLateSummaryQuery();
  const check = useElchiCheckRunQuery();
  const checkItems = useElchiCheckItemsQuery({ state: undefined, search: undefined, page: 1, limit: 10 });
  const tariff = useTariffNoteQuery();
  const startCheck = useStartCheckMutation();

  // Tekshiruv tugagach: farqlar ro'yxati, kunlar va kun holati yangilanadi.
  const wasRunning = useRef(false);
  const running = Boolean(check.data && !check.data.finishedAt);
  useEffect(() => {
    if (wasRunning.current && !running) void queryClient.invalidateQueries({ queryKey: reconKeys.all });
    wasRunning.current = running;
  }, [running, queryClient]);

  const entries = useMemo(() => dayEntries(days.data ?? [], awaiting.data), [days.data, awaiting.data]);
  const fallback = defaultDay(entries);
  const selected = entries.find((entry) => entry.day === params.get('kun')) ?? entries.find((entry) => entry.day === fallback) ?? null;
  const selectedIndex = selected ? entries.indexOf(selected) : -1;
  const shownEntries = entries.slice(0, Math.max(visible, selectedIndex + 1));
  const canShowOlder = entries.length > shownEntries.length || windowDays < MAX_WINDOW_DAYS;

  // Panel holati: aralash kunda (kechikkan + farq yoki kechikmagan posilka) — kunning o'z holati, ogohlantirish alohida.
  const kind = selected ? panelKind(selected) : null;
  const remittance = selected?.kind === 'remittance';
  const lateCount = selected?.kind === 'remittance' ? selected.data.lateCount ?? 0 : 0;
  const firstState: ItemFilter = kind === 'resolved' ? 'RESOLVED' : kind === 'partial' ? 'PARTIAL' : kind === 'pending' ? 'PENDING' : kind === 'late' ? 'LATE' : 'DIFF';
  const firstProblems = useDayProblemsQuery(selected?.day ?? '', firstState, remittance && kind !== 'matched' && kind !== 'late');
  const secondProblems = useDayProblemsQuery(selected?.day ?? '', 'PENDING', remittance && kind === 'partial');
  // Kechikkanlarning eng katta kuni — ogohlantirish matni uchun (faqat kechikkan bo'lsa ham, aralash kunda ham).
  const lateProblems = useDayProblemsQuery(selected?.day ?? '', 'LATE', remittance && lateCount > 0);
  const lateDays = (lateProblems.data?.items ?? []).reduce((max, item) => Math.max(max, item.lateDays ?? 0), 0) || null;
  const problems = [...(firstProblems.data?.items ?? []), ...(kind === 'partial' ? secondProblems.data?.items ?? [] : [])];
  const cod = useCodDailyCheckQuery(selected?.day ?? '', remittance);
  const showSkeleton = useDelayed(days.isPending);

  const select = (day: string) => {
    setPageItems([]);
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.set('kun', day);
      return next;
    }, { replace: true });
  };
  const older = () => {
    setVisible((value) => value + DAYS_STEP);
    if (entries.length <= shownEntries.length) setWindowDays((value) => Math.min(MAX_WINDOW_DAYS, value + 60));
  };
  const onItems = useCallback((items: RemittanceItem[]) => setPageItems(items), []);

  const runCheck = () => {
    setDialog(null);
    startCheck.mutate(undefined, {
      onSuccess: () => notification.success({ title: t('frc.toast.checkStarted'), description: t('frc.toast.checkStartedText'), placement: phone ? 'top' : 'bottomRight', duration: 5 }),
      onError: (error) => {
        if (httpStatus(error) === 409) notification.warning({ title: t('frc.toast.checkBusy'), description: t('frc.toast.checkBusyText'), placement: phone ? 'top' : 'bottomRight' });
        else notification.error({ title: t('frc.toast.failed'), description: getApiErrorMessage(error), placement: phone ? 'top' : 'bottomRight' });
      },
    });
  };
  const viewDiffs = () => {
    const section = document.getElementById('frc-diffs');
    section?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    section?.focus({ preventScroll: true });
  };

  const completed = checkItems.data?.run ?? null;
  // «Farq yo'q» (farq, hal qilingan va o'qilmagan 0) — farqlar bo'limi va «Farqlarni ko'rish» yo'q (holatlar №2).
  const hasDiffs = Boolean(completed && completed.diffCount + completed.resolvedCount + completed.failed > 0);
  const transferAt = selected?.kind === 'remittance' ? transferTime(selected.data, pageItems) : null;

  let board;
  if (days.isError && !days.data) {
    board = (
      <section className={styles.card} aria-labelledby="frc-board-h">
        <div className={styles.diffsTitle}><h2 id="frc-board-h">{t('frc.tab.daily')}</h2></div>
        <LoadError variant="row" error={days.error} onRetry={() => void days.refetch()} />
      </section>
    );
  } else if (days.data && entries.length === 0) {
    board = (
      <section className={styles.card} aria-labelledby="frc-board-h">
        <div className={styles.diffsTitle}><h2 id="frc-board-h">{t('frc.tab.daily')}</h2></div>
        <div className={styles.emptyState}>
          <span className={styles.emptyIcon} aria-hidden><ArrowLeftRight /></span>
          <p className={styles.emptyTitle}>{t('frc.empty.title')}</p>
          <p className={styles.emptyText}>{t('frc.empty.text')}</p>
        </div>
      </section>
    );
  } else if (!days.data && !showSkeleton) {
    board = null;
  } else {
    board = (
      <div className={styles.board}>
        <DaysColumn
          entries={shownEntries}
          selected={selected?.day ?? null}
          late={late.data}
          canShowOlder={Boolean(days.data) && canShowOlder}
          loading={!days.data}
          onSelect={select}
          onOlder={older}
          onAccount={() => void navigate(ACCOUNT_PATH)}
        />
        <div className={styles.panel}>
          {selected ? (
            <>
              <DayPanel
                entry={selected}
                phone={phone}
                tariff={tariff.data}
                cod={cod.data}
                problems={problems}
                pageItems={pageItems}
                lateDays={lateDays}
                onExport={() => setDialog('export')}
                onActions={() => setDialog('sheet')}
              />
              <ParcelsSection key={selected.day} entry={selected} phone={phone} canAct={canAct} me={me} tariff={tariff.data} onItems={onItems} />
            </>
          ) : (
            <div className={styles.daySection} role="status" aria-label={t('frc.items.loading')}>
              <span className={styles.skeleton} style={{ width: '55%', height: 24 }} />
              <span className={styles.skeleton} style={{ width: '35%' }} />
              <span className={styles.skeleton} style={{ width: '100%', height: 120 }} />
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page} data-layout={phone ? 'phone' : 'wide'}>
      <div className={styles.sections} role="tablist" aria-label={t('frc.sections')}>
        <button type="button" role="tab" aria-selected className={styles.pill}>{t('frc.tab.daily')}</button>
        <button type="button" role="tab" aria-selected={false} className={styles.pill} onClick={() => void navigate(ACCOUNT_PATH)}>{t('frc.tab.account')}</button>
      </div>
      <CheckCard
        run={check.isPending ? undefined : check.isError ? undefined : check.data}
        completed={completed}
        failedToLoad={check.isError}
        canRun={canAct}
        starting={startCheck.isPending}
        phone={phone}
        onRun={runCheck}
        onView={hasDiffs ? viewDiffs : null}
      />
      {board}
      {hasDiffs || checkItems.isError ? <CheckDiffs phone={phone} canAct={canAct} me={me} /> : null}
      {dialog === 'export' && selected ? (
        <DayExportDialog
          day={selected.day}
          days={entries.map((entry) => ({ day: entry.day, orders: entry.data.orders }))}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog === 'sheet' && selected ? (
        <DayActionsSheet
          day={selected.day}
          transferAt={transferAt ? t('frc.meta.transfer', { time: tashkentDateTime(transferAt) }) : null}
          canRun={canAct}
          running={running || startCheck.isPending}
          onRun={runCheck}
          onExport={() => setDialog('export')}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </div>
  );
}
