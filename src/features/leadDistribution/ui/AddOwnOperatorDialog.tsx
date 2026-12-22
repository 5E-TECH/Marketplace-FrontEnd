import { App } from 'antd';
import { CircleX, UserPlus } from 'lucide-react';
import { useId, useState } from 'react';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { isUzMobileNumber } from '../../../shared/lib/phone';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { Dialog, DialogCancel, DialogHint, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { PhoneInput } from '../../../shared/ui/PhoneInput/PhoneInput';
import { useAddOwnOperatorMutation } from '../api/distributionQueries';
import { OWN_OPERATOR_MAX, type OwnOperator } from '../model/distributionTypes';
import styles from './leadDistribution.module.css';

/**
 * «Operator qo‘shish» (sotuvchi-lid-taqsimoti, oyna): Elchi'da ro'yxatdan o'tgan YaTT operator — telefon raqami bilan.
 * Server xatosi (topilmadi, shtatdagi, boshqa sotuvchiniki, chegara) — oyna ichida, server matni bilan.
 */
export function AddOwnOperatorDialog({ count, onClose, onAdded }: { count: number; onClose: () => void; onAdded?: (operator: OwnOperator) => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const add = useAddOwnOperatorMutation();
  const [value, setValue] = useState('');
  const [touched, setTouched] = useState(false);
  const id = useId();
  const valid = isUzMobileNumber(value);
  const showError = touched && !valid;

  const submit = () => {
    setTouched(true);
    if (!valid) return;
    add.mutate(`+998${value}`, {
      onSuccess: (operator) => {
        notification.success({ title: t('ld.add.toast', { name: operator.name }), description: t('ld.add.toastText'), placement: phone ? 'top' : 'bottomRight', duration: 4 });
        onAdded?.(operator);
        onClose();
      },
    });
  };

  return (
    <Dialog
      open
      onClose={add.isPending ? () => undefined : onClose}
      locked={add.isPending}
      title={t('ld.add.title')}
      description={t('ld.add.text')}
      icon={<UserPlus />}
      width={520}
      testId="add-own-operator"
      footer={
        <>
          <DialogHint>{t('ld.add.limit', { max: OWN_OPERATOR_MAX, count })}</DialogHint>
          <DialogCancel onClick={onClose} disabled={add.isPending}>{t('ld.cancel')}</DialogCancel>
          <DialogPrimary shortcut={false} saving={add.isPending} savingLabel={t('ld.saving')} onClick={submit}>{t('ld.add.submit')}</DialogPrimary>
        </>
      }
    >
      <div className={styles.dlgBody}>
        <div className={styles.field}>
          <label className={styles.label} htmlFor={`${id}-phone`}>{t('ld.add.phone')}</label>
          <PhoneInput
            id={`${id}-phone`}
            value={value}
            onChange={(next) => {
              setValue(next);
              add.reset();
            }}
            onBlur={() => setTouched(value.length > 0)}
            onPressEnter={submit}
            status={showError ? 'error' : undefined}
            aria-invalid={showError || undefined}
            aria-describedby={showError ? `${id}-error` : undefined}
          />
          {showError ? <p id={`${id}-error`} className={styles.fieldError}><CircleX aria-hidden />{t('ld.add.phoneError')}</p> : null}
        </div>
        {add.isError ? (
          <p className={styles.fieldError} role="alert"><CircleX aria-hidden />{getApiErrorMessage(add.error)}</p>
        ) : null}
      </div>
    </Dialog>
  );
}
