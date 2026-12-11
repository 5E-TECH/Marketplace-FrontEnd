import { usePeriod } from '../../../features/adminMetrics/lib/usePeriod';
import { LiveStatus } from '../../../features/adminMetrics/ui/MetricsParts';
import { OperatorsReport } from '../../../features/adminMetrics/ui/OperatorsReport';
import { PeriodPicker } from '../../../features/adminMetrics/ui/PeriodPicker';
import reports from '../../../features/adminMetrics/ui/reports.module.css';

/**
 * «Operatorlar → Hisobot» (FE-22): nazoratchi-hisobot chizilmagan — ega qarori bilan admin-hisobot-operatorlar
 * ko'rinishi [taklif]. Ko'rsatkichlar — taklif `GET /supervisor/metrics?groupBy=OPERATOR`; eksport va hodisa belgisi yo'q.
 */
export function ReportTab() {
  const { period, today, setPeriod } = usePeriod('today');
  return (
    <div className={reports.page} data-testid="supervisor-report">
      <OperatorsReport
        period={period}
        today={today}
        admin={false}
        toolbar={(info) => (
          <div className={reports.toolbar}>
            <div className={reports.toolbarLeft}>
              <PeriodPicker period={period} today={today} onChange={setPeriod} />
              <LiveStatus updatedAt={info.updatedAt} stale={info.stale} />
            </div>
          </div>
        )}
      />
    </div>
  );
}
