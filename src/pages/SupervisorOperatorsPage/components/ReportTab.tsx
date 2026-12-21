import { createPortal } from 'react-dom';
import { usePeriod, usePeriodLabel } from '../../../features/adminMetrics/lib/usePeriod';
import { LiveStatus } from '../../../features/adminMetrics/ui/MetricsParts';
import { OperatorsReport } from '../../../features/adminMetrics/ui/OperatorsReport';
import { PeriodPicker } from '../../../features/adminMetrics/ui/PeriodPicker';
import { ReportExportButton, type ToolbarInfo } from '../../../features/adminMetrics/ui/ReportParts';
import reports from '../../../features/adminMetrics/ui/reports.module.css';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { usePageHeaderSlot } from '../../../shared/ui/PageHeader/pageTitle';

/**
 * «Operatorlar → Hisobot» (FE-22, FE-54; karkas-E 3.2.4 `nazoratchi-hisobot`: tab «Hisobot», chap slotda davr):
 * nazoratchi-hisobot chizilmagan — ega qarori bilan admin-hisobot-operatorlar ko'rinishi. Ko'rsatkichlar — BE-55
 * `GET /supervisor/metrics?groupBy=OPERATOR` (faqat o'z jamoasi), «Eksport» — operatorlar KPI fayli (BE-79 formati).
 * Desktopda «Davr:» yuqori qatorda, «Real vaqtda yangilanadi · Eksport» — bo'lim tablari qatorida (`actions`);
 * planshetda «Davr · yangilanish … Eksport» tab ostida, telefonda davr alohida qatorda, ostida «yangilanish … ⋮»
 * (admin-hisobot-operatorlar.planshet / .mobil).
 */
export function ReportTab({ actions }: { actions: HTMLElement | null }) {
  const { period, today, setPeriod } = usePeriod('today');
  const periodLabel = usePeriodLabel(period);
  const headerSlot = usePageHeaderSlot();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const picker = <PeriodPicker period={period} today={today} onChange={setPeriod} />;
  const live = (info: ToolbarInfo) => <LiveStatus updatedAt={info.updatedAt} stale={info.stale} />;
  const exportButton = (info: ToolbarInfo) => (info.exporter ? <ReportExportButton tab="operators" periodLabel={periodLabel} exporter={info.exporter} compact={phone} /> : null);
  const toolbar = (info: ToolbarInfo) => {
    if (actions) return createPortal(<div className={reports.toolbarRight}>{live(info)}{exportButton(info)}</div>, actions);
    return (
      <div className={reports.toolbar} data-testid="supervisor-report-toolbar">
        <div className={reports.toolbarLeft}>
          {headerSlot ? null : picker}
          {phone ? null : live(info)}
        </div>
        <div className={reports.toolbarRight} data-spread={phone || undefined}>
          {phone ? live(info) : null}
          {exportButton(info)}
        </div>
      </div>
    );
  };
  return (
    <div className={reports.page} data-testid="supervisor-report">
      {headerSlot ? createPortal(picker, headerSlot) : null}
      <OperatorsReport period={period} today={today} admin={false} toolbar={toolbar} onPeriod={setPeriod} />
    </div>
  );
}
