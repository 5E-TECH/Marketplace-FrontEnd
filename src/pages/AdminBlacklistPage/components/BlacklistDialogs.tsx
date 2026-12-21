import { CircleX, Info, ShieldOff } from 'lucide-react';
import { useId, useState } from 'react';
import { maskedPhone, releaseReasonValid } from '../../../features/adminFraud/lib/blacklistLogic';
import { fullDayClock } from '../../../features/adminFraud/lib/fraudTime';
import { RELEASE_REASON, type BlacklistEntry } from '../../../features/adminFraud/model/blacklistTypes';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import styles from '../AdminBlacklistPage.module.css';
import { leadsText } from '../model/blacklistText';

function FormError({ text }: { text: string | null }) {
  return text ? <p className={ui.fieldError} role="alert"><CircleX aria-hidden /><span>{text}</span></p> : null;
}

interface ReleaseDialogProps {
  entry: BlacklistEntry;
  saving: boolean;
  error: string | null;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}

/** «Qora ro‘yxatdan chiqarasizmi?»: sabab 3–500 belgi (majburiy, auditga yoziladi); sababsiz tugma yopiq. */
export function ReleaseBlacklistDialog({ entry, saving, error, onConfirm, onClose }: ReleaseDialogProps) {
  const { t } = useTranslation();
  const id = useId();
  const [reason, setReason] = useState('');
  const valid = releaseReasonValid(reason);
  const short = reason.trim().length > 0 && reason.trim().length < RELEASE_REASON.min;
  return (
    <Dialog
      open
      title={t('bl.remove.title')}
      description={`${maskedPhone(entry.phoneMasked)} · ${entry.customerName || '—'}`}
      icon={<ShieldOff />}
      tone="warning"
      width={480}
      locked={saving}
      onClose={onClose}
      testId="blacklist-remove-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('bn.cancel')}</DialogCancel>
          <DialogPrimary onClick={() => onConfirm(reason.trim())} disabled={!valid} saving={saving} savingLabel={t('bn.saving')} shortcut={false}>{t('bl.remove.submit')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.dialogBody}>
        <dl className={ui.pairs}>
          <div><dt>{t('bl.col.reason')}</dt><dd>{t('bl.reason.auto', { count: entry.rejections })}</dd></div>
          <div><dt>{t('bl.col.leads')}</dt><dd>{leadsText(entry.rejectedLeadIds)}</dd></div>
          <div><dt>{t('bl.col.since')}</dt><dd>{entry.lastRejectedAt ? fullDayClock(entry.lastRejectedAt) : '—'}</dd></div>
        </dl>
        <div className={styles.field}>
          <label htmlFor={id}>{t('bl.form.reason')} <span className={styles.required}>{t('bn.form.required')}</span></label>
          <textarea id={id} className={ui.textarea} data-tall value={reason} maxLength={RELEASE_REASON.max} placeholder={t('bl.form.reasonRemove')} aria-required aria-invalid={short || undefined} onChange={(event) => setReason(event.target.value)} />
          {short ? <p className={ui.fieldError}>{t('bl.form.reasonShort', { min: RELEASE_REASON.min })}</p> : null}
        </div>
        <p className={ui.note}><Info aria-hidden /><span>{t('bl.remove.notePhone')}</span></p>
        <FormError text={error} />
      </div>
    </Dialog>
  );
}
