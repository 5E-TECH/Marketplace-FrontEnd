import { CalendarClock, Save } from 'lucide-react';
import { useId, useState } from 'react';
import { ddmmyyyy } from '../../../features/adminMetrics/lib/period';
import { useApplyShiftsMutation } from '../../../features/shifts/api/shiftsQueries';
import { hoursText, isOvernight, planShiftOps, sameShift, SHIFT_COMMENT_MAX, SHIFT_PRESETS, shiftLength, shiftProblem, weekdayIndex } from '../../../features/shifts/lib/shiftWeek';
import type { Shift, ShiftPlanResult, ShiftTime } from '../../../features/shifts/model/shiftTypes';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { TimeSelect } from '../../../shared/ui/TimeSelect/TimeSelect';
import styles from './ShiftTab.module.css';

interface ShiftDialogProps {
  name: string;
  operatorId: string;
  date: string;
  today: string;
  shift: Shift | null;
  /** Shu operatorning boshqa kunlaridagi smena (haftaning keyingi ish kunlari uchun). */
  existing: (date: string) => Shift | null;
  onClose: () => void;
  onSaved: (result: ShiftPlanResult) => void;
}

/**
 * Smena oynasi (katak bosilganda): tayyor smenalar, boshlanish va tugash (15 daqiqa qadam), izoh, «Dam olish»; ish
 * kunida — «haftaning keyingi ish kunlariga ham». Qoidalar backend BE-88 bilan bir xil: tugash ≤ boshlanish — ertasi
 * kuni (tungi smena), davomiyligi 1–16 soat; bir operatorga bir kunda bitta smena, vaqti kesishmaydi (409 — xabar shu
 * yerda). Har kun alohida so'rov: smena yo'q — qo'shiladi, bor — o'zgartiriladi, dam olish — o'chiriladi.
 */
export function ShiftDialog({ name, operatorId, date, today, shift, existing, onClose, onSaved }: ShiftDialogProps) {
  const { t } = useTranslation();
  const ids = useId();
  const save = useApplyShiftsMutation();
  const initial: ShiftTime = shift ?? SHIFT_PRESETS[0];
  const [off, setOff] = useState(false);
  const [start, setStart] = useState<string | null>(initial.start);
  const [end, setEnd] = useState<string | null>(initial.end);
  const [comment, setComment] = useState(shift?.comment ?? '');
  const [weekdays, setWeekdays] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const value: ShiftTime | null = start && end ? { start, end } : null;
  const problem = off ? null : value ? shiftProblem(value) : 'required';
  // Payshanbagacha: shu haftada keyingi ish kunlari bor.
  const canRepeat = weekdayIndex(date) < 4;
  const repeat = canRepeat && weekdays;
  const ops = problem ? [] : planShiftOps({ operatorId, date, value: off ? null : value, comment, applyWeekdays: repeat, existing: (day) => (day === date ? shift : existing(day)) });
  const unchanged = !problem && ops.length === 0;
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
  };

  const submit = () => {
    if (problem || unchanged || save.isPending) return;
    setError(null);
    save.mutate(ops, {
      onSuccess: (result) => {
        // Hammasi rad etildi — oyna ochiq qoladi, server sababi shu yerda (masalan, 409 «shu kunga bor»).
        if (result.failed.length === ops.length) setError(result.failed.map((item) => item.message).join(' · '));
        else onSaved(result);
      },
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
          <p className={styles.summary}>{t(shift ? 'smn.dialog.offRemove' : 'smn.dialog.offText')}</p>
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
              <div className={`${styles.field} ${styles.fieldWide}`}>
                <label htmlFor={`${ids}-comment`}>{t('smn.dialog.comment')}</label>
                <input
                  id={`${ids}-comment`}
                  type="text"
                  value={comment}
                  maxLength={SHIFT_COMMENT_MAX}
                  placeholder={t('smn.dialog.commentHint')}
                  autoComplete="off"
                  onChange={(event) => { setComment(event.target.value); setError(null); }}
                  data-testid="shift-dialog-comment"
                />
              </div>
            </div>
            {problem ? (
              <p className={styles.error} role="alert" data-testid="shift-dialog-problem">{t(`smn.problem.${problem}` as TranslationKey)}</p>
            ) : value ? (
              <p className={styles.summary} data-testid="shift-dialog-summary">
                {t('smn.dialog.length')} <strong>{hoursText(t, shiftLength(value))}</strong>
                {isOvernight(value) ? <> · {t('smn.dialog.overnight', { end: value.end })}</> : null}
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
        {date < today ? <p className={styles.note} data-testid="shift-dialog-past">{t('smn.dialog.past')}</p> : null}
        {shift ? <p className={styles.note}>{t('smn.dialog.updated', { at: `${ddmmyyyy(tashkentDate(Date.parse(shift.updatedAt)))} ${tashkentClock(Date.parse(shift.updatedAt))}` })}</p> : null}
        {error ? <p className={styles.error} role="alert" data-testid="shift-dialog-error">{error}</p> : null}
      </div>
    </Dialog>
  );
}
