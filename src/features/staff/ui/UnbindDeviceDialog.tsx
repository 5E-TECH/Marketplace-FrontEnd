import { App } from 'antd';
import { Inbox, Link2Off, Monitor, Smartphone } from 'lucide-react';
import { useId, useState } from 'react';
import { deviceTitle } from '../../auth/lib/boundDevice';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { rich } from '../../../shared/i18n/richText';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { useUnbindOperatorDeviceMutation } from '../api/staffQueries';
import { dayText, displayName, lastLoginText } from '../lib/staffFormat';
import { UNBIND_REASON_MAX, unbindReasonValid, type OperatorDevice } from '../model/operatorDevice';
import type { UserAccount } from '../model/staffTypes';
import styles from './staffUi.module.css';

/**
 * «{ism} ning qurilmasini ajratish» (admin-operatorlar-jamoasi.holatlar «Qurilmani ajratish», TEL-10; taklif BE-94):
 * qurilma, bog'langan payt va oxirgi faollik; oqibatlar — shu qurilmadagi ilova yoki panel darhol chiqadi, bronlar
 * 10 daqiqada navbatga qaytadi, operator yangi qurilmada kirib uni bog'laydi; «Sabab *» auditga. Saqlanmasa oyna ochiq qoladi.
 */
export function UnbindDeviceDialog({ user, device, onClose }: { user: UserAccount; device: OperatorDevice; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const unbind = useUnbindOperatorDeviceMutation();
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const reasonId = useId();
  const hintId = useId();
  const name = displayName(user);
  const app = device.client === 'APP';
  const invalid = touched && !unbindReasonValid(reason);
  const placement = phone ? 'top' as const : 'bottomRight' as const;

  const submit = () => {
    setTouched(true);
    if (!unbindReasonValid(reason) || unbind.isPending) return;
    unbind.mutate({ id: user.id, reason }, {
      onSuccess: (result) => {
        if (result.unbound) {
          notification.warning({ title: t('dvb.toast.title', { name }), description: t(app ? 'dvb.toast.textApp' : 'dvb.toast.textWeb'), placement, duration: 5 });
        } else {
          notification.info({ title: t('dvb.toast.already', { name }), placement, duration: 4 });
        }
        onClose();
      },
      onError: (error) => notification.error({ title: t('dvb.dialog.failed'), description: getApiErrorMessage(error), placement }),
    });
  };

  return (
    <Dialog
      open
      title={t('dvb.dialog.title', { name })}
      description={t('dvb.dialog.sub')}
      icon={<Link2Off />}
      tone="danger"
      width={440}
      locked={unbind.isPending}
      onClose={onClose}
      testId="unbind-device-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={unbind.isPending}>{t('staff.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={unbind.isPending} savingLabel={t('dvb.dialog.saving')} shortcut={false} icon={<Link2Off />} danger>
            {t('dvb.dialog.submit')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={`${styles.facts} ${styles.deviceFacts}`}>
        <dl>
          <div><dt>{t('dvb.dialog.device')}</dt><dd data-testid="unbind-device-name">{deviceTitle(device, t)}</dd></div>
          <div><dt>{t('dvb.dialog.boundAt')}</dt><dd>{device.boundAt ? dayText(device.boundAt, t) : '—'}</dd></div>
          <div><dt>{t('dvb.dialog.lastSeen')}</dt><dd>{device.lastSeenAt ? lastLoginText(device.lastSeenAt, t) : '—'}</dd></div>
        </dl>
      </div>
      <div className={styles.consequences}>
        <ul>
          <li>
            {app ? <Smartphone aria-hidden /> : <Monitor aria-hidden />}
            <span>{rich(t(app ? 'dvb.dialog.exitApp' : 'dvb.dialog.exitWeb'), { now: <strong>{t('dvb.dialog.exitNow')}</strong> })}</span>
          </li>
          <li><Inbox aria-hidden /><span>{t('dvb.dialog.bookings')}</span></li>
          <li><Link2Off aria-hidden /><span>{t('dvb.dialog.rebind')}</span></li>
        </ul>
      </div>
      <div>
        <div className={styles.labelRow}>
          <label htmlFor={reasonId}>{t('dvb.dialog.reason')} <span className={styles.required} aria-hidden>*</span></label>
        </div>
        <textarea
          id={reasonId}
          className={styles.textarea}
          value={reason}
          maxLength={UNBIND_REASON_MAX}
          placeholder={t('dvb.dialog.reasonPlaceholder')}
          required
          autoFocus
          aria-invalid={invalid || undefined}
          aria-describedby={hintId}
          onChange={(event) => setReason(event.target.value)}
        />
        <p id={hintId} className={invalid ? styles.error : styles.hint}>{t(invalid ? 'dvb.dialog.reasonRequired' : 'dvb.dialog.reasonHint')}</p>
      </div>
    </Dialog>
  );
}
