import { indicatorStatus } from '../../../features/adminMetrics/lib/indicators';
import { DASH, num, signed } from '../../../features/adminMetrics/lib/format';
import { KpiCard, KpiSkeleton } from '../../../features/adminMetrics/ui/MetricsParts';
import shared from '../../../features/adminMetrics/ui/metrics.module.css';
import { openDiff } from '../../../features/financeAccounts/lib/elchiView';
import { transfersSummary } from '../../../features/financePanel/lib/panelView';
import type { FinancePanel } from '../../../features/financePanel/model/panelTypes';
import type { RemittanceDay } from '../../../features/financeReconciliation/model/reconciliationTypes';
import { formatMinutes, isLongMinutes } from '../../../shared/lib/duration';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import styles from '../FinancePanelPage.module.css';

interface PanelKpisProps {
  /** Davrdagi o'tkazma kunlari (real `elchi-account.transfers.days`); yuklanmagan — null. */
  transfers: readonly RemittanceDay[] | null;
  transfersFailed: boolean;
  /** Taklif javobi; `missing` — server bermaydi (404); `null` — yuklanmoqda yoki xato. */
  panel: FinancePanel | 'missing' | null;
  panelFailed: boolean;
  phone: boolean;
}

const ddmm = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;

/**
 * To'rtta KPI (admin-panel KPI kartasi naqshida): Elchi o'tkazmalari va sverka farqi — real Elchi hisobi kunlaridan,
 * chiqim va pul yechish muddati — taklif API dan (404 — «server hali bermaydi»).
 */
export function PanelKpis({ transfers, transfersFailed, panel, panelFailed, phone }: PanelKpisProps) {
  const { t } = useTranslation();
  const unit = t('fpn.unit');
  const short = t('fpn.kpi.short');
  const names = ['fpn.kpi.transfers', 'fpn.kpi.outflow', 'fpn.kpi.diff', 'fpn.kpi.payout'] as const;

  const summary = transfers ? transfersSummary(transfers) : null;
  const diff = transfers ? openDiff(transfers) : null;
  const ready = panel && panel !== 'missing' ? panel : null;
  const outflow = ready ? ready.cashFlow.totals.outflow : null;
  const hours = ready ? ready.withdrawals.medianHours : null;

  const transfersCard = summary ? (
    <KpiCard
      testId="fpn-kpi-transfers"
      label={t('fpn.kpi.transfers')}
      value={num(summary.amount)}
      unit={unit}
      sub={summary.last?.transferAt
        ? t('fpn.kpi.transfers.sub', { count: summary.count, date: ddmm(summary.last.day), time: tashkentClock(Date.parse(summary.last.transferAt)) })
        : t('fpn.kpi.transfers.none')}
      link={{ to: '/finance/elchi-account', label: phone ? short : t('fpn.elchi.account') }}
    />
  ) : transfersFailed ? (
    <KpiCard testId="fpn-kpi-transfers" label={t('fpn.kpi.transfers')} value={DASH} sub={t('fpn.error.elchi')} />
  ) : <KpiSkeleton label={t(names[0])} withTarget={false} />;

  let outflowCard;
  if (ready && outflow) {
    outflowCard = (
      <KpiCard
        testId="fpn-kpi-outflow"
        label={t('fpn.kpi.outflow')}
        value={num(outflow.affiliatePayouts + outflow.wholesalerPayouts + outflow.other)}
        unit={unit}
        sub={t('fpn.kpi.outflow.sub', { affiliates: num(outflow.affiliatePayouts), wholesalers: num(outflow.wholesalerPayouts) })}
        link={{ to: '/finance/withdrawals', label: phone ? short : t('fpn.kpi.payout.link') }}
      />
    );
  } else if (panel === 'missing' || panelFailed) {
    outflowCard = (
      <KpiCard
        testId="fpn-kpi-outflow"
        label={t('fpn.kpi.outflow')}
        value={<span className={shared.muted}>{DASH}</span>}
        sub={<span data-testid="fpn-outflow-missing">{panelFailed ? t('fpn.error.flow') : t('fpn.kpi.outflow.missing')}</span>}
      />
    );
  } else {
    outflowCard = <KpiSkeleton label={t(names[1])} withTarget={false} />;
  }

  const diffCard = diff ? (
    <KpiCard
      testId="fpn-kpi-diff"
      label={t('fpn.kpi.diff')}
      value={diff.amount === 0 ? '0' : signed(diff.amount)}
      unit={unit}
      sub={diff.days.length ? t('fpn.kpi.diff.sub', { count: diff.days.length }) : t('fpn.kpi.diff.none')}
      targets={[{ label: t('fpn.kpi.target'), value: t('dsh.target.reconciliationDiff') }]}
      status={diff.days.length ? 'diff' : 'ok'}
      link={{ to: diff.days[0] ? `/finance?kun=${diff.days[0].day}` : '/finance', label: phone ? short : t('fpn.kpi.diff.link') }}
    />
  ) : transfersFailed ? (
    <KpiCard testId="fpn-kpi-diff" label={t('fpn.kpi.diff')} value={DASH} sub={t('fpn.error.elchi')} />
  ) : <KpiSkeleton label={t(names[2])} />;

  let payoutCard;
  if (ready) {
    payoutCard = (
      <KpiCard
        testId="fpn-kpi-payout"
        label={t('fpn.kpi.payout')}
        value={hours === null ? DASH : isLongMinutes(hours * 60) ? formatMinutes(t, Math.round(hours * 60)) : num(Math.round(hours * 60))}
        unit={hours !== null && !isLongMinutes(hours * 60) ? t('dsh.unit.min') : undefined}
        sub={ready.withdrawals.paidCount ? t('fpn.kpi.payout.sub', { count: ready.withdrawals.paidCount }) : t('fpn.kpi.payout.none')}
        targets={[{ label: t('fpn.kpi.target'), value: t('dsh.target.withdrawalTime') }]}
        status={hours === null ? 'none' : indicatorStatus('withdrawalTime', hours)}
        link={{ to: '/finance/withdrawals', label: phone ? short : t('fpn.kpi.payout.link') }}
      />
    );
  } else if (panel === 'missing' || panelFailed) {
    payoutCard = (
      <KpiCard
        testId="fpn-kpi-payout"
        label={t('fpn.kpi.payout')}
        value={<span className={shared.muted}>{DASH}</span>}
        sub={<span data-testid="fpn-payout-missing">{panelFailed ? t('fpn.error.flow') : t('fpn.kpi.payout.missing')}</span>}
        targets={[{ label: t('fpn.kpi.target'), value: t('dsh.target.withdrawalTime') }]}
        link={{ to: '/finance/withdrawals', label: phone ? short : t('fpn.kpi.payout.link') }}
      />
    );
  } else {
    payoutCard = <KpiSkeleton label={t(names[3])} />;
  }

  return (
    <div className={`${shared.kpiGrid} ${styles.kpis}`} data-testid="fpn-kpis">
      {transfersCard}
      {outflowCard}
      {diffCard}
      {payoutCard}
    </div>
  );
}
