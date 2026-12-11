import { CircleCheck, CircleX } from 'lucide-react';
import { useId, useState } from 'react';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { money } from '../../../features/financeWithdrawals/lib/withdrawalView';
import { fullDayClock } from '../../../features/financeWithdrawals/lib/withdrawalText';
import { REJECT_REASONS, type RejectReason, type SelfEmployedApplication } from '../../../features/selfEmployedReview/model/selfEmployedTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import styles from '../AdminSelfEmployedPage.module.css';

const COMMENT_MAX = 500;

interface DialogProps {
  item: SelfEmployedApplication;
  saving: boolean;
  onClose: () => void;
}

/** «Sevara Yusupova · JShShIR ···· 3365» — oyna boshidagi quti. */
function Box({ item, line }: { item: SelfEmployedApplication; line: string }) {
  const { t } = useTranslation();
  return (
    <div className={styles.dlgBox}>
      <strong>{t('jsh.dlg.box', { name: item.fullName, last4: item.pinflLast4 ?? '—' })}</strong>
      <span>{line}</span>
    </div>
  );
}

/** Tasdiqlash (alertdialog, yashil): 4 band belgilangan; pul yechish ochiladi, 1% soliq. */
export function ApproveReviewDialog({ item, saving, onClose, available, onConfirm }: DialogProps & { available: number | null; onConfirm: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog
      open
      title={t('jsh.dlg.approve.title')}
      description={t('jsh.dlg.approve.text')}
      icon={<CircleCheck />}
      tone="success"
      width={460}
      locked={saving}
      onClose={onClose}
      testId="review-approve-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('jsh.dlg.cancel')}</DialogCancel>
          <DialogPrimary onClick={onConfirm} saving={saving} savingLabel={t('jsh.dlg.saving')} icon={<CircleCheck />} shortcut={false}>{t('jsh.action.approve')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.dlgBody}>
        <Box item={item} line={t('jsh.dlg.boxApprove', { doc: item.documentName ?? '—' })} />
        <ul className={styles.dlgList}>
          <li>{available ? t('jsh.dlg.approve.open', { amount: money(available) }) : t('jsh.dlg.approve.openZero')}</li>
          <li>{t('jsh.dlg.approve.tax')}</li>
          <li>{t('jsh.dlg.approve.cabinet')}</li>
        </ul>
      </div>
    </Dialog>
  );
}

/** Rad etish: sabab (ro'yxatdan) va sotuvchiga izoh — ikkalasi majburiy, sotuvchiga ko'rinadi. */
export function RejectReviewDialog({ item, saving, onClose, onConfirm }: DialogProps & { onConfirm: (reason: RejectReason, comment: string) => void }) {
  const { t } = useTranslation();
  const [reason, setReason] = useState<RejectReason | ''>('');
  const [comment, setComment] = useState('');
  const [touched, setTouched] = useState(false);
  const reasonId = useId();
  const commentId = useId();
  const reasonError = touched && !reason;
  const commentError = touched && !comment.trim();
  const submit = () => {
    setTouched(true);
    if (!reason || !comment.trim() || saving) return;
    onConfirm(reason, comment.trim());
  };
  return (
    <Dialog
      open
      title={t('jsh.dlg.reject.title')}
      description={t('jsh.dlg.reject.text')}
      icon={<CircleX />}
      tone="danger"
      width={480}
      locked={saving}
      onClose={onClose}
      testId="review-reject-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('jsh.dlg.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={saving} savingLabel={t('jsh.dlg.saving')} danger shortcut={false}>{t('jsh.action.reject')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.dlgBody}>
        <Box item={item} line={t('jsh.dlg.boxReject', { date: fullDayClock(item.submittedAt) })} />
        <div className={ui.field}>
          <div className={ui.labelRow}>
            <label htmlFor={reasonId}>{t('jsh.dlg.reject.reason')} <span className={ui.required} aria-hidden>*</span></label>
          </div>
          <select
            id={reasonId}
            className={styles.select}
            value={reason}
            aria-required
            aria-invalid={reasonError || undefined}
            onChange={(event) => setReason(event.target.value as RejectReason | '')}
            data-testid="review-reject-reason"
          >
            <option value="">{t('jsh.dlg.reject.reasonPlaceholder')}</option>
            {REJECT_REASONS.map((value) => <option key={value} value={value}>{t(`jsh.reason.${value}`)}</option>)}
          </select>
          {reasonError ? <p className={ui.fieldError} role="alert"><CircleX aria-hidden /><span>{t('jsh.dlg.reject.reasonRequired')}</span></p> : null}
        </div>
        <div className={ui.field}>
          <div className={ui.labelRow}>
            <label htmlFor={commentId}>{t('jsh.dlg.reject.comment')} <span className={ui.required} aria-hidden>*</span></label>
          </div>
          <textarea
            id={commentId}
            className={ui.textarea}
            data-tall
            value={comment}
            maxLength={COMMENT_MAX}
            placeholder={t('jsh.dlg.reject.commentPlaceholder')}
            aria-required
            aria-invalid={commentError || undefined}
            onChange={(event) => setComment(event.target.value)}
            data-testid="review-reject-comment"
          />
          {commentError ? <p className={ui.fieldError} role="alert"><CircleX aria-hidden /><span>{t('jsh.dlg.reject.commentRequired')}</span></p> : null}
        </div>
        <ul className={styles.dlgList}>
          <li>{t('jsh.dlg.reject.closed')}</li>
          <li>{t('jsh.dlg.reject.resend')}</li>
        </ul>
      </div>
    </Dialog>
  );
}
