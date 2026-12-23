import { App } from 'antd';
import { Ban, CircleAlert, CircleX, ClipboardCheck, ShieldCheck } from 'lucide-react';
import { useId, useState } from 'react';
import { useApproveCountMutation, useCancelCountMutation } from '../../../features/inventoryCount/api/inventoryCountQueries';
import { correctionOf, formatPercent, signed } from '../../../features/inventoryCount/lib/countDifference';
import type { ApproveResult, InventoryCount } from '../../../features/inventoryCount/model/inventoryCountTypes';
import styles from '../../../features/inventoryCount/ui/InventoryCount.module.css';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';

const MIN_COMMENT = 3;

function useComment() {
  const [value, setValue] = useState('');
  const [touched, setTouched] = useState(false);
  const invalid = value.trim().length < MIN_COMMENT;
  return { value, setValue, touched, touch: () => setTouched(true), invalid, showError: touched && invalid };
}

interface DialogProps {
  count: InventoryCount;
  open: boolean;
  phone: boolean;
  onClose: () => void;
}

/**
 * «Farqni tasdiqlash» (ombor-inventarizatsiya oynasi; TC3): farqi bor har tovar uchun tuzatish (tizimda → sanaldi),
 * farq > 0,5% — qizil ogohlantirish, izoh majburiy. Tasdiq — qoldiq yangilanadi, harakat jurnaliga sabab bilan.
 */
export function ApproveDialog({ count, open, phone, onClose, onApproved }: DialogProps & { onApproved: (result: ApproveResult) => void }) {
  const { t, language } = useTranslation();
  const { notification } = App.useApp();
  const approve = useApproveCountMutation();
  const id = useId();
  const comment = useComment();
  const corrections = count.lines.flatMap((line) => {
    const correction = correctionOf(line);
    return correction ? [{ line, correction }] : [];
  });
  const percent = count.summary.percent === null ? '—' : formatPercent(count.summary.percent, language, count.summary.overThreshold);
  const submit = () => {
    comment.touch();
    if (comment.invalid || approve.isPending) return;
    approve.mutate({ count, comment: comment.value.trim() }, {
      onSuccess: (result) => {
        const fixed = result.mode === 'server' ? corrections.length : result.adjusted.length;
        notification.success({ title: t('ivc.approve.done'), description: t('ivc.approve.doneText', { number: count.number, count: fixed }), placement: phone ? 'top' : 'bottomRight', duration: 4 });
        onApproved(result);
      },
      onError: (error) => notification.error({ title: t('ivc.approve.error'), description: getApiErrorMessage(error), placement: phone ? 'top' : 'bottomRight' }),
    });
  };
  return (
    <Dialog
      open={open}
      title={t('ivc.approve')}
      description={t('ivc.approve.sub', { number: count.number, count: corrections.length })}
      icon={<ClipboardCheck size={20} />}
      tone={count.summary.overThreshold ? 'danger' : 'action'}
      width={520}
      locked={approve.isPending}
      onClose={onClose}
      testId="count-approve-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={approve.isPending}>{t('common.cancel')}</DialogCancel>
          <DialogPrimary shortcut={false} saving={approve.isPending} onClick={submit}>{t('ivc.approve.submit')}</DialogPrimary>
        </>
      )}
    >
      {count.summary.overThreshold ? (
        <div className={styles.banner} data-tone="danger" role="note">
          <div className={styles.bannerBody}>
            <CircleAlert aria-hidden />
            <div>
              <p className={styles.bannerTitle}>{t('ivc.approve.overTitle', { percent })}</p>
              <p>{t('ivc.approve.overText')}</p>
            </div>
          </div>
        </div>
      ) : null}
      <div>
        <span className={styles.label}>{t('ivc.approve.list')}</span>
        <dl className={styles.dialogFacts} data-testid="approve-corrections">
          {corrections.map(({ line, correction }) => (
            <div key={line.variantId}>
              <dt>{line.productName}{line.cell ? ` · ${line.cell}` : ''}</dt>
              <dd className={correction.delta < 0 ? styles.danger : styles.warn}>{t('ivc.result.proposalValue', { from: correction.from, to: correction.to, delta: signed(correction.delta) })}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div>
        <div className={styles.labelRow}>
          <label className={styles.label} htmlFor={`${id}-c`}>{t('ivc.approve.comment')}</label>
          <span>{t('ivc.approve.required')}</span>
        </div>
        <textarea id={`${id}-c`} className={styles.textarea} maxLength={500} aria-invalid={comment.showError || undefined} placeholder={t('ivc.approve.commentPlaceholder')} value={comment.value} onChange={(event) => comment.setValue(event.target.value)} />
        {comment.showError ? <p className={styles.error}><CircleX aria-hidden />{t('ivc.approve.commentInvalid')}</p> : null}
      </div>
      <p className={styles.audit}><ShieldCheck aria-hidden />{t('ivc.approve.audit')}</p>
    </Dialog>
  );
}

/** Rejalashtirilgan yoki sanalayotgan vazifani bekor qilish: sabab majburiy, qoldiq o‘zgarmaydi. */
export function CancelDialog({ count, open, phone, onClose }: DialogProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const cancel = useCancelCountMutation();
  const id = useId();
  const reason = useComment();
  const submit = () => {
    reason.touch();
    if (reason.invalid || cancel.isPending) return;
    cancel.mutate({ id: count.id, reason: reason.value.trim() }, {
      onSuccess: () => {
        notification.success({ title: t('ivc.cancel.done'), description: count.number, placement: phone ? 'top' : 'bottomRight', duration: 4 });
        onClose();
      },
      onError: (error) => notification.error({ title: t('ivc.cancel.error'), description: getApiErrorMessage(error), placement: phone ? 'top' : 'bottomRight' }),
    });
  };
  return (
    <Dialog
      open={open}
      title={t('ivc.cancel.title')}
      description={t('ivc.cancel.sub', { number: count.number })}
      icon={<Ban size={20} />}
      tone="danger"
      width={480}
      locked={cancel.isPending}
      onClose={onClose}
      testId="count-cancel-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={cancel.isPending}>{t('ivc.cancel.keep')}</DialogCancel>
          <DialogPrimary danger shortcut={false} saving={cancel.isPending} onClick={submit}>{t('ivc.cancel.submit')}</DialogPrimary>
        </>
      )}
    >
      <div>
        <div className={styles.labelRow}>
          <label className={styles.label} htmlFor={`${id}-r`}>{t('ivc.cancel.reason')}</label>
          <span>{t('ivc.approve.required')}</span>
        </div>
        <textarea id={`${id}-r`} className={styles.textarea} maxLength={500} aria-invalid={reason.showError || undefined} placeholder={t('ivc.cancel.reasonPlaceholder')} value={reason.value} onChange={(event) => reason.setValue(event.target.value)} />
        {reason.showError ? <p className={styles.error}><CircleX aria-hidden />{t('ivc.approve.commentInvalid')}</p> : null}
      </div>
    </Dialog>
  );
}
