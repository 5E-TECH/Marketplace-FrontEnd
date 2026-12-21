import { Download, Info, MoreVertical, SearchX } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { saveCsv } from '../../../shared/api/download';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { RadioDot } from '../../../shared/ui/CheckBox/CheckBox';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { REPORT_TABS, type ReportTab } from '../lib/reportTabs';
import { KpiSkeleton, LiveStatus } from './MetricsParts';
import shared from './metrics.module.css';
import styles from './reports.module.css';

/**
 * Eksport (faqat jamlangan sonlar, mijoz ma'lumoti yo'q): `build` — joriy jadval brauzerda CSV ga; `download` — server
 * tayyorlagan fayl (operatorlar KPI, BE-79: auditga yoziladi). Ikkalasidan biri bo'ladi.
 */
export interface ReportExporter {
  /** «Sotuvchilar» — «Sotuvchilar kesimi». */
  name: string;
  /** Fayldagi qatorlar soni (jamisiz). */
  count: number;
  fileName: string;
  build?: () => string;
  download?: () => Promise<unknown>;
  /** Sahifalar kesimi varianti (sotuvchilar) — taklif, tanlab bo'lmaydi. */
  streams?: boolean;
  /** Oyna pastidagi izoh (sukut — «Eksport — faqat admin»). */
  note?: string;
}

/** Hisobot yuqori qatori uchun ma'lumot: yangilanish vaqti va eksport. */
export interface ToolbarInfo {
  updatedAt: number;
  stale: boolean;
  exporter: ReportExporter | null;
}

/**
 * Hisobotlar yuqori qatori (admin-hisobot-*): bo'lim tablari (pill 40), o'ngda «Real vaqtda yangilanadi · 14:37» va
 * «Eksport» (44). Planshet va telefonda «Davr:» pilli shu qatorda (sarlavha joyi yo'q), tablar pastki qatorda;
 * telefonda eksport — «⋮», tablar gorizontal aylanadi.
 */
export function ReportToolbar({ tab, search, periodLabel, period, info }: { tab: ReportTab; search: string; periodLabel: string; period: ReactNode; info: ToolbarInfo }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const tabs = (
    <div role="tablist" aria-label={t('rep.tabs')} className={styles.tabs}>
      {REPORT_TABS.map((key) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={key === tab}
          className={styles.tab}
          data-testid={`report-tab-${key}`}
          onClick={() => void navigate(`/admin/reports/${key}${search}`)}
        >
          {t(`rep.tab.${key}` as TranslationKey)}
        </button>
      ))}
    </div>
  );
  return (
    <>
      <div className={styles.toolbar}>
        {period ? <div className={styles.toolbarLeft}>{period}<LiveStatus updatedAt={info.updatedAt} stale={info.stale} /></div> : tabs}
        <div className={styles.toolbarRight}>
          {period ? null : <LiveStatus updatedAt={info.updatedAt} stale={info.stale} />}
          {info.exporter ? <ReportExportButton tab={tab} periodLabel={periodLabel} exporter={info.exporter} compact={phone} /> : null}
        </div>
      </div>
      {period ? tabs : null}
    </>
  );
}

/** «Eksport» tugmasi (telefonda — «⋮») va uning oynasi: admin hisobotlari va nazoratchi «Operatorlar → Hisobot». */
export function ReportExportButton({ tab, periodLabel, exporter, compact }: { tab: ReportTab; periodLabel: string; exporter: ReportExporter; compact: boolean }) {
  const { t } = useTranslation();
  const [exporting, setExporting] = useState(false);
  return (
    <>
      {compact ? (
        <button type="button" className={styles.iconButton} aria-haspopup="dialog" aria-label={t('rep.export')} title={t('rep.export')} onClick={() => setExporting(true)} data-testid="report-export">
          <MoreVertical aria-hidden />
        </button>
      ) : (
        <button type="button" className={styles.exportButton} aria-haspopup="dialog" onClick={() => setExporting(true)} data-testid="report-export">
          <Download aria-hidden />
          {t('rep.export')}
        </button>
      )}
      {exporting ? <ReportExportDialog tab={tab} periodLabel={periodLabel} exporter={exporter} onClose={() => setExporting(false)} /> : null}
    </>
  );
}

/** Eksport oynasi (admin-hisobot-sotuvchi holatlar): CSV, UTF-8, «;»; nima eksport qilinadi; faqat jamlangan sonlar. */
export function ReportExportDialog({ tab, periodLabel, exporter, onClose }: { tab: ReportTab; periodLabel: string; exporter: ReportExporter; onClose: () => void }) {
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const download = () => {
    if (exporter.download) {
      // Server fayli (BE-79): tayyorlanguncha oyna ochiq; xato (403, 503 — audit yozilmadi) oynada, fayl berilmaydi.
      setSaving(true);
      setError(null);
      exporter.download().then(onClose, (reason: unknown) => {
        setSaving(false);
        setError(getApiErrorMessage(reason));
      });
      return;
    }
    if (exporter.build) saveCsv(exporter.build(), exporter.fileName);
    onClose();
  };
  return (
    <Dialog
      open
      title={t('rep.export.title', { tab: t(`rep.tab.${tab}` as TranslationKey).toLowerCase() })}
      description={t('rep.export.desc')}
      icon={<Download />}
      width={520}
      locked={saving}
      onClose={onClose}
      testId="report-export-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('rep.export.cancel')}</DialogCancel>
          <DialogPrimary onClick={download} shortcut={false} icon={<Download />} saving={saving} savingLabel={t('nzh.export.saving')}>{t('rep.export.download')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.exportBody}>
        <div className={styles.exportField}>
          <span className={styles.exportLabel}>{t('rep.export.period')}</span>
          <span className={styles.exportValue}>{periodLabel}</span>
        </div>
        <fieldset className={styles.exportSet}>
          <legend>{t('rep.export.what')}</legend>
          <label className={styles.exportOption} data-checked>
            <RadioDot name="report-export" checked readOnly />
            <span className={styles.exportOptionText}>
              <strong>{t('rep.export.main', { name: exporter.name })}</strong>
              <span>{t('rep.export.mainSub', { count: exporter.count })}</span>
            </span>
          </label>
          {exporter.streams ? (
            <label className={styles.exportOption} data-disabled>
              <RadioDot name="report-export" checked={false} disabled />
              <span className={styles.exportOptionText}>
                <strong>{t('rep.export.streams')}</strong>
                <span>{t('rep.export.streamsSub')}</span>
              </span>
            </label>
          ) : null}
        </fieldset>
        <p className={styles.exportNote}><Info aria-hidden /><span>{exporter.note ?? t('rep.export.note')}</span></p>
        {error ? <p className={styles.exportError} role="alert" data-testid="report-export-error">{t('nzh.export.error', { message: error })}</p> : null}
      </div>
    </Dialog>
  );
}

/** Hisobot yuklanmoqda: KPI nomlari darhol, sonlar skelet; «Hisobot hisoblanmoqda…». */
export function ReportLoading({ labels, wideLast = false }: { labels: readonly string[]; wideLast?: boolean }) {
  const { t } = useTranslation();
  return (
    <>
      <div className={styles.kpiRow} data-wide-last={wideLast || undefined} aria-busy="true">
        {labels.map((label) => <KpiSkeleton key={label} label={label} withTarget={false} />)}
      </div>
      <p className={shared.loadingLine} role="status">
        <span className={shared.spinner} aria-hidden />
        {t('rep.loading')}
      </p>
    </>
  );
}

/** Bo'sh: «Bu davrda ma’lumot yo‘q»; `action` — masalan, davrni kengaytirish tugmasi (admin-hisobot-operatorlar.holatlar). */
export function ReportEmpty({ title, text, action }: { title?: string; text?: string; action?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className={shared.stateBody} data-testid="report-empty">
      <span className={shared.stateIcon} aria-hidden><SearchX /></span>
      <p className={shared.stateTitle}>{title ?? t('rep.empty.title')}</p>
      <p className={shared.stateText}>{text ?? t('rep.empty.text')}</p>
      {action}
    </div>
  );
}

/** KPI qatori: N karta teng (oxirgisi kengroq — sotuvchi daromadi). */
export function KpiRow({ children, wideLast = false, testId }: { children: ReactNode; wideLast?: boolean; testId?: string }) {
  return <div className={styles.kpiRow} data-wide-last={wideLast || undefined} data-testid={testId}>{children}</div>;
}
