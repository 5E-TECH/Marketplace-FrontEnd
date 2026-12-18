import { CircleX, Info, ShieldBan, ShieldOff } from 'lucide-react';
import { useId, useState } from 'react';
import { blacklistDraftValid, blacklistValueError, displayValue, emptyBlacklistDraft, type BlacklistDraft } from '../../../features/adminFraud/lib/blacklistLogic';
import { fullDayClock } from '../../../features/adminFraud/lib/fraudTime';
import { BLACKLIST_TERMS, BLACKLIST_TYPES, type BlacklistEntry, type BlacklistType } from '../../../features/adminFraud/model/blacklistTypes';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { PhoneInput } from '../../../shared/ui/PhoneInput/PhoneInput';
import styles from '../AdminBlacklistPage.module.css';
import { reasonText } from '../model/blacklistText';

function FormError({ text }: { text: string | null }) {
  return text ? <p className={ui.fieldError} role="alert"><CircleX aria-hidden /><span>{text}</span></p> : null;
}

function ReasonField({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{t('bl.form.reason')} <span className={styles.required}>{t('bn.form.required')}</span></label>
      <textarea id={id} className={ui.textarea} data-tall value={value} maxLength={500} placeholder={placeholder} aria-required onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

interface AddDialogProps {
  phone: boolean;
  saving: boolean;
  error: string | null;
  onSubmit: (draft: BlacklistDraft) => void;
  onClose: () => void;
}

/** «Qora ro‘yxatga qo‘shish»: tur, qiymat, muddat, sabab (majburiy) — sababsiz «Qo‘shish» yopiq (TC6). */
export function AddBlacklistDialog({ phone, saving, error, onSubmit, onClose }: AddDialogProps) {
  const { t } = useTranslation();
  const valueId = useId();
  const [draft, setDraft] = useState<BlacklistDraft>(() => emptyBlacklistDraft());
  const [touched, setTouched] = useState(false);
  const valueError = blacklistValueError(draft);
  const showValueError = touched && valueError && valueError !== 'empty';
  const setType = (type: BlacklistType) => {
    setTouched(false);
    setDraft({ ...draft, type, value: '' });
  };
  return (
    <Dialog
      open
      title={t('bl.add.title')}
      description={phone ? undefined : t('bl.add.desc')}
      icon={<ShieldBan />}
      tone="danger"
      width={480}
      locked={saving}
      onClose={onClose}
      testId="blacklist-add-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('bn.cancel')}</DialogCancel>
          <DialogPrimary onClick={() => onSubmit(draft)} disabled={!blacklistDraftValid(draft)} saving={saving} savingLabel={t('bn.saving')} shortcut={false}>{t('bl.add.submit')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.dialogBody}>
        <div className={styles.field}>
          <span className={styles.fieldLabel} id={`${valueId}-type`}>{t('bl.form.type')}</span>
          <div className={styles.segment} role="radiogroup" aria-labelledby={`${valueId}-type`}>
            {BLACKLIST_TYPES.map((type) => (
              <button key={type} type="button" role="radio" aria-checked={draft.type === type} onClick={() => setType(type)}>{t(`bl.type.${type}`)}</button>
            ))}
          </div>
        </div>
        <div className={styles.field}>
          <label htmlFor={valueId}>{t(`bl.form.value.${draft.type}`)}</label>
          {draft.type === 'PHONE' ? (
            <PhoneInput id={valueId} value={draft.value} onChange={(value) => setDraft({ ...draft, value })} onBlur={() => setTouched(true)} aria-invalid={showValueError ? true : undefined} />
          ) : (
            <input
              id={valueId}
              className={styles.input}
              value={draft.value}
              maxLength={128}
              placeholder={t(`bl.form.placeholder.${draft.type}`)}
              spellCheck={false}
              autoComplete="off"
              aria-invalid={showValueError ? true : undefined}
              onBlur={() => setTouched(true)}
              onChange={(event) => setDraft({ ...draft, value: event.target.value })}
            />
          )}
          {showValueError ? <FormError text={t(`bl.form.invalid.${valueError}`)} /> : null}
        </div>
        <div className={styles.field}>
          <span className={styles.fieldLabel} id={`${valueId}-term`}>{t('bl.form.term')}</span>
          <div className={styles.terms} role="radiogroup" aria-labelledby={`${valueId}-term`}>
            {BLACKLIST_TERMS.map((term) => (
              <button key={term ?? 'none'} type="button" role="radio" aria-checked={draft.term === term} onClick={() => setDraft({ ...draft, term })}>
                {term === null ? t('bl.term.none') : t('bl.term.days', { days: term })}
              </button>
            ))}
          </div>
        </div>
        <ReasonField value={draft.reason} onChange={(reason) => setDraft({ ...draft, reason })} placeholder={t('bl.form.reasonAdd')} />
        <p className={ui.note}><Info aria-hidden /><span>{t('bl.add.note')}</span></p>
        <FormError text={error} />
      </div>
    </Dialog>
  );
}

interface RemoveDialogProps {
  entry: BlacklistEntry;
  saving: boolean;
  error: string | null;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}

/** «Qora ro‘yxatdan chiqarish»: raqam niqobda, sabab majburiy; shu raqamdan yangi lid odatdagidek navbatga (TC5). */
export function RemoveBlacklistDialog({ entry, saving, error, onConfirm, onClose }: RemoveDialogProps) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  return (
    <Dialog
      open
      title={t('bl.remove.title')}
      description={`${displayValue(entry)} · ${t(`bl.type.${entry.type}`)}`}
      icon={<ShieldOff />}
      tone="warning"
      width={480}
      locked={saving}
      onClose={onClose}
      testId="blacklist-remove-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('bn.cancel')}</DialogCancel>
          <DialogPrimary onClick={() => onConfirm(reason.trim())} disabled={!reason.trim()} saving={saving} savingLabel={t('bn.saving')} shortcut={false}>{t('bl.remove.submit')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.dialogBody}>
        <dl className={ui.pairs}>
          <div><dt>{t('bl.col.since')}</dt><dd>{fullDayClock(entry.createdAt)}</dd></div>
          <div><dt>{t('bl.col.source')}</dt><dd>{t(`bl.source.${entry.source}`)}</dd></div>
          <div><dt>{t('bl.col.reason')}</dt><dd>{reasonText(entry, t)}</dd></div>
        </dl>
        <ReasonField value={reason} onChange={setReason} placeholder={t('bl.form.reasonRemove')} />
        <p className={ui.note}><Info aria-hidden /><span>{entry.type === 'PHONE' ? t('bl.remove.notePhone') : t('bl.remove.note')}</span></p>
        <FormError text={error} />
      </div>
    </Dialog>
  );
}
