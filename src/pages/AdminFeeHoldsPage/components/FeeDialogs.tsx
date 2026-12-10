import { Ban, CircleX, Info, LockOpen, TriangleAlert } from 'lucide-react';
import { useId, useState } from 'react';
import { fullDayClock, holdDay } from '../../../features/adminFraud/lib/fraudTime';
import type { FeeHold } from '../../../features/adminFraud/model/fraudTypes';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { holdLead, sellerName } from '../model/feeText';
import styles from '../AdminFeeHoldsPage.module.css';

interface DialogProps {
  hold: FeeHold;
  now: number;
  phone: boolean;
  saving: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}

/** «Sabab *» — majburiy; bo'sh yuborilsa qizil chegara va xato matni. */
function ReasonField({ value, onChange, invalid, placeholder, error }: { value: string; onChange: (value: string) => void; invalid: boolean; placeholder: string; error: string }) {
  const { t } = useTranslation();
  const id = useId();
  const errorId = useId();
  return (
    <div className={ui.field}>
      <div className={ui.labelRow}>
        <label htmlFor={id}>{t('fh.rel.reason')} <span className={ui.required} aria-hidden>*</span></label>
      </div>
      <textarea
        id={id}
        className={`${ui.textarea} ${styles.reason}`}
        value={value}
        maxLength={500}
        placeholder={placeholder}
        aria-required
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? errorId : undefined}
        autoFocus
        onChange={(event) => onChange(event.target.value)}
      />
      {invalid ? <p id={errorId} className={ui.fieldError}><CircleX aria-hidden /><span>{error}</span></p> : null}
    </div>
  );
}

function useReason(saving: boolean, onConfirm: (reason: string) => void) {
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const submit = () => {
    setTouched(true);
    if (!reason.trim() || saving) return;
    onConfirm(reason.trim());
  };
  return { reason, setReason, invalid: touched && !reason.trim(), submit };
}

const lowerFirst = (value: string) => value.charAt(0).toLocaleLowerCase('uz') + value.slice(1);

/** «Haqni qo‘yib yuborish» — sabab majburiy (FraudDecisionDto.reason); telefonda varaq (R7). */
export function ReleaseDialog({ hold, now, phone, saving, onCancel, onConfirm }: DialogProps) {
  const { t } = useTranslation();
  const { reason, setReason, invalid, submit } = useReason(saving, onConfirm);
  const lead = holdLead(hold);
  const name = sellerName(hold);
  const rule = hold.rule ? lowerFirst(t(`fr.rule.${hold.rule}`)) : null;
  return (
    <Dialog
      open
      title={t('fh.rel.title')}
      description={phone ? undefined : [lead, name, rule].filter(Boolean).join(' · ')}
      icon={<LockOpen />}
      tone="success"
      width={520}
      locked={saving}
      onClose={onCancel}
      testId="fee-release-dialog"
      footer={(
        <>
          <DialogCancel onClick={onCancel} disabled={saving}>{phone ? t('fh.rel.cancelPhone') : t('fh.rel.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={saving} savingLabel={t('fh.rel.saving')} icon={phone ? undefined : <LockOpen />} shortcut={false}>
            {t('fh.rel.submit')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={styles.dialogBody}>
        <dl className={styles.dlgPairs} data-phone={phone || undefined}>
          <div><dt>{t('fh.rel.lead')}</dt><dd>{t('fh.rel.leadValue', { lead, name })}</dd></div>
          {phone ? null : (
            <>
              <div><dt>{t('fh.rel.held')}</dt><dd>{t('fh.rel.heldValue', { days: holdDay(hold.heldAt, now), time: fullDayClock(hold.heldAt) })}</dd></div>
              <div><dt>{t('fh.rel.amount')}</dt><dd>{hold.amount === null ? t('fh.rel.amountNone') : t('fh.amount.value', { amount: formatMoney(hold.amount) })}</dd></div>
            </>
          )}
        </dl>
        <ReasonField value={reason} onChange={setReason} invalid={invalid} placeholder={t('fh.rel.placeholder')} error={t('fh.rel.required')} />
        <p className={ui.note}><Info aria-hidden /><span>{phone ? t('fh.rel.notePhone') : t('fh.rel.note')}</span></p>
      </div>
    </Dialog>
  );
}

/** «Haqni bekor qilish» — xavfli tasdiq, sabab majburiy [taklif: API da faqat bloklash bilan]. */
export function CancelDialog({ hold, phone, saving, onCancel, onConfirm }: DialogProps) {
  const { t } = useTranslation();
  const { reason, setReason, invalid, submit } = useReason(saving, onConfirm);
  const lead = holdLead(hold);
  const name = sellerName(hold);
  return (
    <Dialog
      open
      title={t('fh.can.title')}
      description={phone ? undefined : t('fh.can.desc', { lead, name })}
      icon={<Ban />}
      tone="danger"
      width={520}
      locked={saving}
      onClose={onCancel}
      testId="fee-cancel-dialog"
      footer={(
        <>
          <DialogCancel onClick={onCancel} disabled={saving}>{t('fh.can.back')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={saving} savingLabel={t('fh.rel.saving')} icon={phone ? undefined : <Ban />} danger shortcut={false}>
            {phone ? t('fh.can.submitPhone') : t('fh.can.submit')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={styles.dialogBody}>
        <dl className={styles.dlgPairs} data-phone={phone || undefined}>
          <div><dt>{t('fh.rel.lead')}</dt><dd>{t('fh.rel.leadValue', { lead, name })}</dd></div>
          {phone ? null : (
            <div><dt>{t('fh.rel.amount')}</dt><dd>{hold.amount === null ? t('fh.can.amountNone') : t('fh.can.amountValue', { amount: formatMoney(hold.amount) })}</dd></div>
          )}
        </dl>
        <ReasonField value={reason} onChange={setReason} invalid={invalid} placeholder={phone ? t('fh.can.placeholderPhone') : t('fh.can.placeholder')} error={t('fh.can.required')} />
        <div className={ui.warnNote} role="note">
          <TriangleAlert aria-hidden />
          <div>
            <p>{phone ? t('fh.can.warnTitlePhone') : t('fh.can.warnTitle')}</p>
            <p>{phone ? t('fh.can.warnTextPhone') : t('fh.can.warnText')}</p>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
