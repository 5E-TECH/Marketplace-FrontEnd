import { CircleX, Save } from 'lucide-react';
import { useState } from 'react';
import { COMMENT_MAX, COMMENT_MIN, commentReady, tashkentIso, type FraudChange } from '../../../features/fraudSettings/lib/fraudRules';
import { getApiErrorMessage, getApiErrorStatus, getApiRequestId } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { addDays, tashkentDate } from '../../../shared/lib/tashkentTime';
import { DateInput } from '../../../shared/ui/DateInput/DateInput';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { TimeSelect } from '../../../shared/ui/TimeSelect/TimeSelect';
import { ChangeList } from './FraudBits';
import styles from './FraudSection.module.css';

export interface FraudSaveInput {
  effectiveFrom?: string;
  comment: string;
}

interface FraudSaveDialogProps {
  changes: FraudChange[];
  saving: boolean;
  error: unknown;
  onClose: () => void;
  onSubmit: (input: FraudSaveInput) => void;
}

/**
 * Izoh maydoni (saqlash va bekor qilish oynalari): «majburiy · audit jurnaliga yoziladi»; bo'sh — nima yozishni
 * aytadi («Saqlash» yopiq), 1–2 belgi — xato. 500 dan ortig'ini maydon qabul qilmaydi.
 */
export function CommentField({ id, value, onChange, disabled, placeholder }: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  placeholder: string;
}) {
  const { t } = useTranslation();
  const length = value.trim().length;
  const short = length > 0 && length < COMMENT_MIN;
  return (
    <div className={styles.field}>
      <div className={styles.commentHead}>
        <label htmlFor={id} className={styles.commentLabel}>{t('fs.dlg.comment')}</label>
        <span className={styles.commentHint}>{t('fs.dlg.commentHint')}</span>
      </div>
      <textarea
        id={id}
        className={styles.textarea}
        placeholder={placeholder}
        value={value}
        maxLength={COMMENT_MAX}
        aria-required
        aria-invalid={short || undefined}
        aria-describedby={short || !length ? `${id}-note` : undefined}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
      />
      {short ? (
        <p id={`${id}-note`} className={styles.error} role="alert"><CircleX aria-hidden /><span>{t('fs.dlg.commentShort')}</span></p>
      ) : length ? null : (
        <p id={`${id}-note`} className={styles.whenHint}>{t('fs.dlg.commentNeed')}</p>
      )}
    </div>
  );
}

/**
 * «O‘zgarishni saqlash» (P-SA1 naqshi): o'zgarishlar ro'yxati, kuchga kirish — darhol yoki belgilangan vaqtda
 * (Toshkent sanasi va vaqti), majburiy izoh (backend: 3–500). Server xatosida oyna ochiq qoladi, kiritilgani joyida.
 */
export function FraudSaveDialog({ changes, saving, error, onClose, onSubmit }: FraudSaveDialogProps) {
  const { t } = useTranslation();
  const [later, setLater] = useState(false);
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>('00:00');
  const [comment, setComment] = useState('');
  // Oyna ochilgan payt: o'tgan vaqt shunga nisbatan; keyin o'tib ketsa — server 400 qaytaradi (xato oynada).
  const [openedAt] = useState(() => Date.now());
  const at = later && date && time ? tashkentIso(date, time) : null;
  const past = at !== null && Date.parse(at) <= openedAt;
  const ready = (!later || (at !== null && !past)) && commentReady(comment);

  const pickLater = (value: boolean) => {
    setLater(value);
    if (value && !date) setDate(addDays(tashkentDate(), 1));
  };
  const submit = () => {
    if (!ready || saving) return;
    onSubmit({ effectiveFrom: at ?? undefined, comment: comment.trim() });
  };

  return (
    <Dialog
      open
      title={t('fs.dlg.title')}
      description={t('fs.dlg.desc', { count: changes.length })}
      icon={<Save />}
      locked={saving}
      onClose={onClose}
      testId="fraud-save-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('fs.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} disabled={!ready} saving={saving} savingLabel={t('fs.dlg.saving')} shortcut={false}>
            {later ? t('fs.dlg.schedule') : t('fs.save')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={styles.dialogBody}>
        {error ? <SaveError error={error} /> : null}
        <p className={styles.dialogLabel}>{t('fs.dlg.changes')}</p>
        <ChangeList changes={changes} />
        <div className={styles.when}>
          <div className={styles.whenPick}>
            <span id="fraud-when" className={styles.whenLabel}>{t('fs.dlg.when')}</span>
            <div role="radiogroup" aria-labelledby="fraud-when" className={styles.segment}>
              <button type="button" role="radio" aria-checked={!later} className={styles.segmentItem} onClick={() => pickLater(false)} disabled={saving}>{t('fs.dlg.now')}</button>
              <button type="button" role="radio" aria-checked={later} className={styles.segmentItem} onClick={() => pickLater(true)} disabled={saving}>{t('fs.dlg.later')}</button>
            </div>
          </div>
          {later ? (
            <>
              <div className={styles.whenFields}>
                <div className={styles.field}>
                  <label htmlFor="fraud-when-date" className={styles.fieldLabel}>{t('fs.dlg.date')}</label>
                  <DateInput id="fraud-when-date" value={date} onChange={setDate} min={tashkentDate()} disabled={saving} status={past ? 'error' : undefined} />
                </div>
                <div className={styles.field}>
                  <label htmlFor="fraud-when-time" className={styles.fieldLabel}>{t('fs.dlg.time')}</label>
                  <TimeSelect id="fraud-when-time" value={time} onChange={setTime} disabled={saving} />
                </div>
              </div>
              {past ? (
                <p className={styles.error} role="alert"><CircleX aria-hidden /><span>{t('fs.dlg.past')}</span></p>
              ) : (
                <p className={styles.whenHint}>{t('fs.dlg.laterHint')}</p>
              )}
            </>
          ) : (
            <p className={styles.whenHint}>{t('fs.dlg.nowHint')}</p>
          )}
        </div>
        <CommentField id="fraud-comment" value={comment} onChange={setComment} disabled={saving} placeholder={t('fs.dlg.commentPlaceholder')} />
        <p className={styles.whenHint}>{t('fs.foot.idle')}</p>
      </div>
    </Dialog>
  );
}

/** Saqlanmadi: 5xx va tarmoq — «tizim javob bermadi» + xato raqami; 4xx — backend xabari. */
export function SaveError({ error, title }: { error: unknown; title?: string }) {
  const { t } = useTranslation();
  const status = getApiErrorStatus(error);
  const rejected = status !== null && status >= 400 && status < 500;
  const code = getApiRequestId(error);
  return (
    <div className={styles.saveError} role="alert" data-testid="fraud-save-error">
      <CircleX className={styles.saveErrorIcon} aria-hidden />
      <div className={styles.saveErrorBody}>
        <p className={styles.saveErrorTitle}>{title ?? (rejected ? t('fs.dlg.rejected') : t('fs.dlg.errTitle'))}</p>
        <p className={styles.saveErrorText}>
          {rejected || title ? getApiErrorMessage(error) : t('fs.dlg.errText')}
          {code ? <> {t('fs.errCode')} <span className={styles.code}>{code}</span>.</> : null}
        </p>
      </div>
    </div>
  );
}
