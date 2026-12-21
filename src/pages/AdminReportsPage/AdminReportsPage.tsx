import { Truck } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useParams } from 'react-router-dom';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { usePageHeaderSlot } from '../../shared/ui/PageHeader/pageTitle';
import { periodSearch } from '../../features/adminMetrics/lib/period';
import { usePeriod, usePeriodLabel, usePeriodShort } from '../../features/adminMetrics/lib/usePeriod';
import { OperatorsReport } from '../../features/adminMetrics/ui/OperatorsReport';
import { PeriodPicker } from '../../features/adminMetrics/ui/PeriodPicker';
import { isReportTab, type ReportTab } from '../../features/adminMetrics/lib/reportTabs';
import { ReportToolbar, type ToolbarInfo } from '../../features/adminMetrics/ui/ReportParts';
import { SectionCard } from '../../features/adminMetrics/ui/MetricsParts';
import shared from '../../features/adminMetrics/ui/metrics.module.css';
import reports from '../../features/adminMetrics/ui/reports.module.css';
import { OffersReport } from './components/OffersReport';
import { SellersReport } from './components/SellersReport';
import { WarehouseReport } from './components/WarehouseReport';

/**
 * «Hisobotlar» (FE-22; TZ 9-bo'lim, ADM-5): sotuvchilar, operatorlar, offerlar, ombor (+ «Yetkazish» — dizayn yo'q).
 * Hamma son serverda (BE-46 `GET /admin/metrics?groupBy=…`, BE-39 S1/S3, ombor endpointlari). Davr URL da
 * (`?davr=last7`), tab — `/admin/reports/:tab`; sukut — oxirgi 7 kun (ombor — bugun).
 */
export default function AdminReportsPage() {
  const { t } = useTranslation();
  const params = useParams();
  const tab: ReportTab = isReportTab(params.tab) ? params.tab : 'sellers';
  const { period, today, setPeriod } = usePeriod(tab === 'warehouse' ? 'today' : 'last7');
  const periodLabel = usePeriodLabel(period);
  const periodShort = usePeriodShort(period, today);
  const headerSlot = usePageHeaderSlot();
  const search = periodSearch(period);

  const picker = <PeriodPicker period={period} today={today} onChange={setPeriod} />;
  const toolbar = (info: ToolbarInfo) => (
    <ReportToolbar tab={tab} search={search} periodLabel={periodLabel} period={headerSlot ? null : picker} info={info} />
  );

  return (
    <div className={reports.page} data-testid="admin-reports" data-tab={tab}>
      {headerSlot ? createPortal(picker, headerSlot) : null}
      {tab === 'sellers' ? <SellersReport key={tab} period={period} toolbar={toolbar} /> : null}
      {tab === 'operators' ? <OperatorsReport key={tab} period={period} today={today} admin toolbar={toolbar} onPeriod={setPeriod} /> : null}
      {tab === 'offers' ? <OffersReport key={tab} period={period} periodShort={periodShort} toolbar={toolbar} /> : null}
      {tab === 'warehouse' ? <WarehouseReport key={tab} period={period} today={today} periodShort={periodShort} toolbar={toolbar} /> : null}
      {tab === 'delivery' ? (
        <>
          {toolbar({ updatedAt: 0, stale: false, exporter: null })}
          <SectionCard id="delivery-title" title={t('rep.pendingTab.title')} testId="report-delivery">
            <div className={shared.stateBody}>
              <span className={shared.stateIcon} aria-hidden><Truck /></span>
              <p className={shared.stateText}>{t('rep.pendingTab.text')}</p>
            </div>
          </SectionCard>
        </>
      ) : null}
    </div>
  );
}
