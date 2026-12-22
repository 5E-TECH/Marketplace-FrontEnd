import { CalendarClock, Save } from 'lucide-react';
import { useId, useState } from 'react';
import { ddmmyyyy } from '../../../features/adminMetrics/lib/period';
import { useSaveShiftsMutation } from '../../../features/shifts/api/shiftsQueries';
import { hoursText, sameShift, SHIFT_PRESETS, shiftInputs, shiftProblem, shiftWorkMinutes, weekdayIndex } from '../../../features/shifts/lib/shiftWeek';
import type { ShiftSaveResult, ShiftTime } from '../../../features/shifts/model/shiftTypes';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { TimeSelect } from '../../../shared/ui/TimeSelect/TimeSelect';
import styles from './ShiftTab.module.css';

const BREAKS = [0, 15, 30, 45, 60, 90, 120];

interface ShiftDialogProps {
  name: string;
  operatorId: string;
  date: string;
  today: string;
  shift: ShiftTime | null;
  onClose: () => void;
  onSaved: (result: ShiftSaveResult) => void;
}

/**
 * Smena oynasi (katak bosilganda): tayyor smenalar, boshlanish va tugash (15 daqiqa qadam), ruxsat etilgan tanaffus,
 * «Dam olish»; ish kunida — «haftaning qolgan ish kunlariga ham». Qoidalar backend bilan bir xil: tugash keyin (tun
 * smenasi yo'q), 1–12 soat, tanaffus smenadan qisqa.
 */
export function ShiftDialog({ name, operatorId, date, today, shift, onClose, onSaved }: ShiftDialogProps) {
  const { t } = useTranslation();
  const ids = useId();
  const save = useSaveShiftsMutation();
  const initial = shift ?? SHIFT_PRESETS[0];
  const [off, setOff] = useState(false);
  const [start, setStart] = useState<string | null>(initial.start);
  const [end, setEnd] = useState<string | null>(initial.end);
  const [breakMinutes, setBreakMinutes] = useState(initial.breakMinutes);
  const [weekdays, setWeekdays] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const value: ShiftTime | null = start && end ? { start, end, breakMinutes } : null;
  const problem = off ? null : value ? shiftProblem(value) : 'required';
  // Payshanbagacha: shu haftada keyingi ish kunlari bor.
  const canRepeat = weekdayIndex(date) < 4;
  const repeat = canRepeat && weekdays;
  const unchanged = !repeat && (off ? !shift : sameShift(shift, value));
  const breaks = BREAKS.includes(breakMinutes) ? BREAKS : [...BREAKS, breakMinutes].sort((a, b) => a - b);
  const day = `${t(`smn.wdLong.${weekdayIndex(date)}` as TranslationKey)}, ${ddmmyyyy(date)}`;

  const pick = (preset: ShiftTime | null) => {
    setError(null);
    if (!preset) {
      setOff(true);
      return;
    }
    setOff(false);
    setStart(preset.start);
    setEnd(preset.end);
    setBreakMinutes(preset.breakMinutes);
  };

  const submit = () => {
    if (problem || unchanged || save.isPending) return;
    setError(null);
    save.mutate(shiftInputs(operatorId, date, off ? null : value, repeat, today), {
      onSuccess: onSaved,
      onError: (reason) => setError(getApiErrorMessage(reason)),
    });
  };

  return (
    <Dialog
      open
      title={t('smn.dialog.title', { name })}
      description={day}
      icon={<CalendarClock />}
      width={520}
      locked={save.isPending}
      onClose={onClose}
      testId="shift-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={save.isPending}>{t('smn.dialog.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} disabled={Boolean(problem) || unchanged} saving={save.isPending} savingLabel={t('smn.dialog.saving')} icon={<Save />}>{t('smn.dialog.save')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.dialogBody}>
        <div className={styles.presets} role="group" aria-label={t('smn.dialog.presets')}>
          {SHIFT_PRESETS.map((preset) => (
            <button key={`${preset.start}-${preset.end}`} type="button" className={styles.preset} aria-pressed={!off && sameShift(preset, value)} onClick={() => pick(preset)}>
              {preset.start}–{preset.end}
            </button>
          ))}
          <button type="button" className={styles.preset} aria-pressed={off} onClick={() => pick(null)} data-testid="shift-dialog-off">{t('smn.cell.off')}</button>
        </div>
        {off ? (
          <p className={styles.summary}>{t('smn.dialog.offText')}</p>
        ) : (
          <>
            <div className={styles.fields}>
              <div className={styles.field}>
                <label htmlFor={`${ids}-start`}>{t('smn.dialog.start')}</label>
                <TimeSelect id={`${ids}-start`} value={start} onChange={(next) => { setStart(next); setError(null); }} />
              </div>
              <div className={styles.field}>
                <label htmlFor={`${ids}-end`}>{t('smn.dialog.end')}</label>
                <TimeSelect id={`${ids}-end`} value={end} onChange={(next) => { setEnd(next); setError(null); }} />
              </div>
              <div className={styles.field}>
                <label htmlFor={`${ids}-break`}>{t('smn.dialog.break')}</label>
                <select id={`${ids}-break`} value={breakMinutes} onChange={(event) => { setBreakMinutes(Number(event.target.value)); setError(null); }} data-testid="shift-dialog-break">
                  {breaks.map((minutes) => <option key={minutes} value={minutes}>{minutes ? hoursText(t, minutes) : t('smn.dialog.noBreak')}</option>)}
                </select>
              </div>
            </div>
            {problem ? (
              <p className={styles.error} role="alert" data-testid="shift-dialog-problem">{t(`smn.problem.${problem}` as TranslationKey)}</p>
            ) : value ? (
              <p className={styles.summary} data-testid="shift-dialog-summary">
                {t('smn.dialog.work')} <strong>{hoursText(t, shiftWorkMinutes(value))}</strong>
                {value.breakMinutes ? <> · {t('smn.dialog.breakSummary', { break: hoursText(t, value.breakMinutes) })}</> : null}
              </p>
            ) : null}
          </>
        )}
        {canRepeat ? (
          <label className={styles.check}>
            <input type="checkbox" checked={weekdays} onChange={(event) => setWeekdays(event.target.checked)} data-testid="shift-dialog-weekdays" />
            <span>{t('smn.dialog.weekdays')}</span>
          </label>
        ) : null}
        {error ? <p className={styles.error} role="alert" data-testid="shift-dialog-error">{error}</p> : null}
      </div>
    </Dialog>
  );
}
