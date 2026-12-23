import { useMemo } from 'react';
import { useMinuteNow } from '../../features/adminFraud/ui/useMinuteNow';
import { usePeriod } from '../../features/adminMetrics/lib/usePeriod';
import { LiveStatus, StaleBanner } from '../../features/adminMetrics/ui/MetricsParts';
import { PeriodPicker } from '../../features/adminMetrics/ui/PeriodPicker';
import { MISSING } from '../../features/financeAccounts/model/accountTypes';
import {
  useFinancePanelQuery,
  usePanelAccountsQuery,
  usePanelElchiQuery,
  usePanelOpenWithdrawalsQuery,
} from '../../features/financePanel/api/panelQueries';
import { cashFlowView } from '../../features/financePanel/lib/panelView';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { BalancesBlock } from './components/BalancesBlock';
import { CashFlowBlock } from './components/CashFlowBlock';
import { ElchiBlock } from './components/ElchiBlock';
import { PanelKpis } from './components/PanelKpis';
import styles from './FinancePanelPage.module.css';

/**
 * «Moliya paneli» (FE-82; sahifalar ro'yxati №230 `moliya-panel`, TZ 6.8 MOL-9). Dizayn taxtasi chizilmagan — admin
 * «Boshqaruv paneli» (FE-22, E-Admin-Dashboard: KPI, davr, «real vaqtda» belgisi, pul bloki) va moliya «Elchi bilan
 * hisob-kitob» (FE-42) naqshida. Davr URL da (`?davr=…`), sukut — oxirgi 7 kun.
 *
 * Manbalar: qoldiqlar — `GET /admin/finance/accounts`, Elchi bloki va Elchi o'tkazmalari — `GET /admin/finance/
 * elchi-account?from&to`, ochiq so'rovlar — `GET /admin/finance/withdrawals` (hammasi real); kunlik oqimning chiqimi va
 * yechish muddati — taklif `GET /admin/finance/panel?from&to` (404 — «server hali bermaydi», qolgan bloklar ishlaydi).
 * «Real vaqtda»: har 30 soniyada va oynaga qaytilganda yangilanadi, tepada «Real vaqtda yangilanadi · HH:MM».
 */
export default function FinancePanelPage() {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const now = useMinuteNow();
  const { period, today, setPeriod } = usePeriod('last7');
  const range = useMemo(() => ({ from: period.from, to: period.to }), [period.from, period.to]);

  const panel = useFinancePanelQuery(range);
  const elchi = usePanelElchiQuery(range);
  const accounts = usePanelAccountsQuery();
  const open = usePanelOpenWithdrawalsQuery();

  const queries = [panel, elchi, accounts, open];
  const updatedAt = Math.max(0, ...queries.map((query) => query.dataUpdatedAt));
  const failing = queries.filter((query) => query.isError && query.data !== undefined);
  const staleAt = failing.length ? Math.min(...failing.map((query) => query.dataUpdatedAt)) : 0;

  const panelData = panel.data;
  const missing = panelData === MISSING;
  const ready = panelData && panelData !== MISSING ? panelData : null;
  const transfers = elchi.data?.transfers ?? null;
  // Pul oqimi: taklif javobi bo'lsa — u; 404 bo'lsa — real Elchi o'tkazmalari (Elchi hisobi kelgach). Davr — javobning
  // o'zi (davr almashganda yangi sonlar kelguncha eski davr butunligicha ko'rinadi, aralashmaydi).
  const flow = useMemo(() => {
    if (ready) return cashFlowView({ from: ready.from, to: ready.to }, ready, transfers?.days ?? []);
    if (missing && transfers) return cashFlowView({ from: transfers.from, to: transfers.to }, null, transfers.days);
    return null;
  }, [ready, missing, transfers]);
  const flowError = !flow ? (panel.isError && !panelData ? panel.error : missing && elchi.isError ? elchi.error : null) : null;

  return (
    <div className={styles.page} data-testid="finance-panel">
      <div className={styles.topRow}>
        <div className={styles.topLeft}>
          <PeriodPicker period={period} today={today} onChange={setPeriod} />
          <LiveStatus updatedAt={updatedAt} stale={failing.length > 0} />
        </div>
        {phone ? null : <span className={styles.basisNote}>{t('fpn.basis')}</span>}
      </div>
      {failing.length ? <StaleBanner updatedAt={staleAt} /> : null}

      <PanelKpis
        transfers={transfers?.days ?? null}
        transfersFailed={elchi.isError && !elchi.data}
        panel={missing ? 'missing' : ready}
        panelFailed={panel.isError && !panelData}
        phone={phone}
      />

      <CashFlowBlock
        view={flow}
        today={today}
        missing={missing}
        error={flowError}
        onRetry={() => { void panel.refetch(); void elchi.refetch(); }}
      />

      <div className={styles.row}>
        <BalancesBlock
          overview={accounts.data ?? null}
          overviewError={accounts.isError ? accounts.error : null}
          onRetryOverview={() => void accounts.refetch()}
          open={open.data ?? null}
          openError={open.isError ? open.error : null}
          onRetryOpen={() => void open.refetch()}
          now={now}
        />
        <ElchiBlock account={elchi.data ?? null} error={elchi.isError ? elchi.error : null} onRetry={() => void elchi.refetch()} />
      </div>
    </div>
  );
}
