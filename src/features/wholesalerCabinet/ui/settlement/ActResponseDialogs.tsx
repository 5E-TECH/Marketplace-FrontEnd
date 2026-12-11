import { App } from 'antd';
import { Check, CircleX, MessageSquareText, Send } from 'lucide-react';
import { useId, useState } from 'react';
import { getApiErrorMessage } from '../../../../shared/api/apiError';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../../../shared/lib/useMediaQuery';
import { Dialog, DialogCancel, DialogPrimary } from '../../../../shared/ui/Dialog/Dialog';
import { formatMoney } from '../../../../shared/ui/MoneyText/formatMoney';
import { useAcceptSettlementMutation, useDisputeSettlementMutation } from '../../api/paymentsQueries';
import { periodLabel } from '../../lib/panelStats';
import { payoutOf } from '../../lib/settlementView';
import type { CabinetSettlement } from '../../model/cabinetTypes';
import cabinet from '../cabinet.module.css';
import styles from './settlement.module.css';

/** Backend `SettlementCommentDto`: 3–2000 belgi (trim). */
const COMMENT_MIN = 3;
const COMMENT_MAX = 2000;

interface DialogProps {
  settlement: CabinetSettlement | null;
  onClose: () => void;
}

/**
 * «Aktni qabul qilish» (BE-46 `POST /wholesaler/settlements/:id/accept`): summa ko'rsatiladi — qabul shu summaga
 * bog'liq. 409 (ochiq e'tiroz, VOID) — server matni; akt qayta so'raladi.
 */
export function AcceptActDialog({ settlement, onClose }: DialogProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const accept = useAcceptSettlementMutation();
  const [failure, setFailure] = useState<string | null>(null);
  const close = () => {
    if (accept.isPending) return;
    setFailure(null);
    onClose();
  };
  const submit = () => {
    if (!settlement) return;
    setFailure(null);
    accept.mutate(settlement.id, {
      onSuccess: () => {
        notification.success({ title: t('wp.accept.done', { number: settlement.number }), description: t('wp.accept.doneText'), placement: phone ? 'top' : 'bottomRight', duration: 4 });
        onClose();
      },
      onError: (error) => setFailure(getApiErrorMessage(error)),
    });
  };
  return (
    <Dialog
      open={settlement !== null}
      title={settlement ? t('wp.accept.title', { number: settlement.number }) : ''}
      description={settlement ? t('wp.accept.sub', { period: periodLabel(settlement.periodStart, settlement.periodEnd), amount: formatMoney(payoutOf(settlement)) }) : null}
      icon={<Check size={20} />}
      tone="success"
      locked={accept.isPending}
      onClose={close}
      testId="act-accept-dialog"
      footer={
        <>
          <DialogCancel onClick={close} disabled={accept.isPending}>{t('wp.accept.cancel')}</DialogCancel>
          <DialogPrimary shortcut={false} icon={<Check size={18} aria-hidden />} saving={accept.isPending} savingLabel={t('wp.accept.saving')} onClick={submit}>
            {t('wp.accept.confirm')}
          </DialogPrimary>
        </>
      }
    >
      <div className={styles.dialogStack}>
        <p className={styles.dialogText}>{t('wp.accept.text')}</p>
        {failure ? <div className={cabinet.errorBlock} role="alert"><strong>{t('wp.accept.failed')}</strong><p>{failure}</p></div> : null}
      </div>
    </Dialog>
  );
}

/**
 * «E'tiroz bildirish» (BE-46 `POST /wholesaler/settlements/:id/dispute`): izoh moliyaga boradi
 * (`admin/finance/act-responses/disputes`), javobi aktda ko'rinadi. Bitta ochiq e'tiroz — javobgacha qabul yopiq.
 */
export function DisputeActDialog({ settlement, onClose }: DialogProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const dispute = useDisputeSettlementMutation();
  const fieldId = useId();
  const [comment, setComment] = useState('');
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const trimmed = comment.trim();
  const invalid = tried && trimmed.length < COMMENT_MIN;
  const reset = () => {
    setComment('');
    setTried(false);
    setFailure(null);
  };
  const close = () => {
    if (dispute.isPending) return;
    reset();
    onClose();
  };
  const submit = () => {
    if (!settlement) return;
    setTried(true);
    setFailure(null);
    if (trimmed.length < COMMENT_MIN) return;
    dispute.mutate({ id: settlement.id, comment: trimmed }, {
      onSuccess: () => {
        notification.success({ title: t('wp.dispute.done'), description: t('wp.dispute.doneText', { number: settlement.number }), placement: phone ? 'top' : 'bottomRight', duration: 5 });
        reset();
        onClose();
      },
      onError: (error) => setFailure(getApiErrorMessage(error)),
    });
  };
  return (
    <Dialog
      open={settlement !== null}
      title={settlement ? t('wp.dispute.title', { number: settlement.number }) : ''}
      description={settlement ? t('wp.dispute.sub', { period: periodLabel(settlement.periodStart, settlement.periodEnd), amount: formatMoney(payoutOf(settlement)) }) : null}
      icon={<MessageSquareText size={20} />}
      tone="warning"
      locked={dispute.isPending}
      onClose={close}
      testId="act-dispute-dialog"
      footer={
        <>
          <DialogCancel onClick={close} disabled={dispute.isPending}>{t('wp.dispute.cancel')}</DialogCancel>
          <DialogPrimary shortcut={false} icon={<Send size={18} aria-hidden />} saving={dispute.isPending} savingLabel={t('wp.dispute.sending')} onClick={submit}>
            {t('wp.dispute.send')}
          </DialogPrimary>
        </>
      }
    >
      <div className={styles.dialogStack}>
        <div>
          <div className={styles.labelRow}>
            <label htmlFor={fieldId}>{t('wp.dispute.label')}</label>
            <span aria-hidden>{t('wp.dispute.counter', { count: comment.length, max: COMMENT_MAX })}</span>
          </div>
          <textarea
            id={fieldId}
            className={styles.textarea}
            value={comment}
            maxLength={COMMENT_MAX}
            placeholder={t('wp.dispute.placeholder')}
            aria-required
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? `${fieldId}-e` : undefined}
            onChange={(event) => setComment(event.target.value)}
          />
          {invalid ? <p className={styles.fieldError} id={`${fieldId}-e`}><CircleX aria-hidden />{t('wp.dispute.error')}</p> : null}
        </div>
        <p className={styles.note}>{t('wp.dispute.note')}</p>
        {failure ? <div className={cabinet.errorBlock} role="alert"><strong>{t('wp.dispute.failed')}</strong><p>{failure}</p></div> : null}
      </div>
    </Dialog>
  );
}
