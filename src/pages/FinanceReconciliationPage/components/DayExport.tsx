import { App } from 'antd';
import { ChevronDown, CircleX, Download, EllipsisVertical, RefreshCw, Shield } from 'lucide-react';
import { useId, useState } from 'react';
import { useDayExportMutation } from '../../../features/financeReconciliation/api/reconciliationQueries';
import { fullDay, shortDay } from '../../../features/financeReconciliation/lib/reconView';
import type { ExportFormat, ExportPart } from '../../../features/financeReconciliation/model/reconciliationTypes';
import { httpStatus } from '../../../features/wholesalerCabinet/lib/httpStatus';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { CheckBox } from '../../../shared/ui/CheckBox/CheckBox';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import styles from '../FinanceReconciliationPage.module.css';

const PARTS: readonly ExportPart[] = ['items', 'totals', 'diffs'];

interface DayExportDialogProps {
  day: string;
  /** Tanlash mumkin bo'lgan kunlar (yangisi birinchi) va posilkalar soni. */
  days: ReadonlyArray<{ day: string; orders: number }>;
  onClose: () => void;
}

/**
 * «Kun eksporti — 13.01» (`GET …/days/{day}/export`): CSV yoki PDF, kun, faylga qismlar; mijoz ismi va
 * telefoni yo'q, fayl audit jurnaliga yoziladi. Endpoint 404 qaytarsa (eski backend) — oynada «hali ishga tushmagan» xabari.
 */
export function DayExportDialog({ day: initialDay, days, onClose }: DayExportDialogProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const formatId = useId();
  const dayId = useId();
  const [format, setFormat] = useState<ExportFormat>('csv');
  const [day, setDay] = useState(initialDay);
  const [parts, setParts] = useState<ReadonlySet<ExportPart>>(() => new Set(PARTS));
  const [error, setError] = useState<string | null>(null);
  const exporting = useDayExportMutation();
  const count = days.find((item) => item.day === day)?.orders ?? 0;

  const toggle = (part: ExportPart, checked: boolean) => {
    const next = new Set(parts);
    if (checked) next.add(part);
    else next.delete(part);
    setParts(next);
    setError(null);
  };

  const submit = () => {
    if (!parts.size) {
      setError(t('frc.export.pick'));
      return;
    }
    setError(null);
    exporting.mutate({ day, format, parts: PARTS.filter((part) => parts.has(part)) }, {
      onSuccess: (file) => {
        notification.success({ title: t('frc.export.done'), description: t('frc.export.doneText', { name: file.fileName }), placement: 'bottomRight', duration: 5 });
        onClose();
      },
      onError: (failure) => setError(httpStatus(failure) === 404 ? t('frc.export.unavailable') : getApiErrorMessage(failure)),
    });
  };

  const labels: Record<ExportPart, string> = {
    items: t('frc.export.items', { count }),
    totals: t('frc.export.totals'),
    diffs: t('frc.export.diffs'),
  };

  return (
    <Dialog
      open
      title={t('frc.export.button')}
      description={t('frc.export.sub')}
      icon={<Download />}
      locked={exporting.isPending}
      onClose={onClose}
      testId="frc-export"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={exporting.isPending}>{t('frc.form.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={exporting.isPending} savingLabel={t('frc.export.download')} shortcut={false} icon={<Download />}>
            {t('frc.export.download')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={styles.exportBody}>
        <div className={styles.exportGrid}>
          <div>
            <p id={formatId} className={styles.label}>{t('frc.export.format')}</p>
            <div className={styles.segment} role="radiogroup" aria-labelledby={formatId}>
              {(['csv', 'pdf'] as const).map((value) => (
                <button key={value} type="button" role="radio" aria-checked={format === value} onClick={() => setFormat(value)}>{value.toUpperCase()}</button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor={dayId} className={styles.label}>{t('frc.export.day')}</label>
            <span className={styles.select}>
              <select id={dayId} value={day} onChange={(event) => setDay(event.target.value)}>
                {days.map((item) => <option key={item.day} value={item.day}>{fullDay(item.day)}</option>)}
              </select>
              <ChevronDown aria-hidden />
            </span>
          </div>
        </div>
        <fieldset className={styles.fieldset}>
          <legend>{t('frc.export.parts')}</legend>
          {PARTS.map((part) => (
            <label key={part} className={styles.option}>
              <CheckBox checked={parts.has(part)} aria-label={labels[part]} onChange={(event) => toggle(part, event.target.checked)} />
              <span>{labels[part]}</span>
            </label>
          ))}
        </fieldset>
        <div className={styles.privacy}><p><Shield aria-hidden /><span>{t('frc.export.privacy')}</span></p></div>
        {error ? <p className={styles.error} role="alert"><CircleX aria-hidden /><span>{error}</span></p> : null}
      </div>
    </Dialog>
  );
}

interface DayActionsSheetProps {
  day: string;
  transferAt: string | null;
  canRun: boolean;
  running: boolean;
  onRun: () => void;
  onExport: () => void;
  onClose: () => void;
}

/** Telefon: «⋮» — kun amallari varag'i (Hozir tekshirish, Kun eksporti); telefonda `Dialog` pastdan varaq (R7). */
export function DayActionsSheet({ day, transferAt, canRun, running, onRun, onExport, onClose }: DayActionsSheetProps) {
  const { t } = useTranslation();
  return (
    <Dialog open title={t('frc.sheet.title', { day: shortDay(day) })} description={transferAt} icon={<EllipsisVertical />} onClose={onClose} testId="frc-actions">
      <ul className={styles.sheetList} role="menu">
        {canRun ? (
          <li role="none">
            <button type="button" role="menuitem" aria-haspopup="dialog" className={styles.sheetItem} disabled={running} onClick={onRun}>
              <RefreshCw aria-hidden />
              <span><span>{t('frc.check.run')}</span><small>{t('frc.sheet.checkSub')}</small></span>
            </button>
          </li>
        ) : null}
        <li role="none">
          <button type="button" role="menuitem" aria-haspopup="dialog" className={styles.sheetItem} onClick={onExport}>
            <Download aria-hidden />
            <span><span>{t('frc.export.button')}</span><small>{t('frc.sheet.exportSub')}</small></span>
          </button>
        </li>
      </ul>
    </Dialog>
  );
}
