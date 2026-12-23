import { App } from 'antd';
import { CircleX, PhoneOff, PhoneCall, Plus, Repeat, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useAddPhoneNumberMutation, useDeletePhoneNumberMutation, useUpdatePhoneNumberMutation } from '../../../features/telephony/api/telephonyQueries';
import { platformNumberOf, spamReasonError } from '../../../features/telephony/lib/telephonyRules';
import type { PhoneNumber } from '../../../features/telephony/model/telephonyTypes';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatUzPhone } from '../../../shared/lib/phone';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { PhoneInput } from '../../../shared/ui/PhoneInput/PhoneInput';
import styles from './Telephony.module.css';

/** Raqam qatori menyusidagi amallar. */
export type NumberAction = 'spam' | 'unspam' | 'disable' | 'enable' | 'replace' | 'delete';

const PROVIDER_MAX = 50;

/** Bildirishnoma joyi: telefonda tepada, kattaroq ekranda o'ng pastda. */
export type NotePlacement = 'top' | 'bottomRight';

function ErrorLine({ error }: { error: unknown }) {
  if (!error) return null;
  return <p className={styles.dlgError} role="alert" data-testid="tlf-dialog-error"><CircleX aria-hidden /><span>{getApiErrorMessage(error)}</span></p>;
}

/** Raqam maydoni: «+998» qotirilgan, 9 raqam; to'liq bo'lmasa — yuborishda xato. */
function NumberField({ id, label, value, onChange, invalid, disabled }: { id: string; label: string; value: string; onChange: (value: string) => void; invalid: boolean; disabled: boolean }) {
  const { t } = useTranslation();
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>{label}</label>
      <PhoneInput
        id={id}
        className={styles.phone}
        value={value}
        placeholder="71 200 00 05"
        status={invalid ? 'error' : undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={`${id}-hint`}
        disabled={disabled}
        onChange={onChange}
      />
      {invalid ? (
        <p id={`${id}-hint`} className={styles.error}><CircleX aria-hidden /><span>{t('tlf.d.numberRequired')}</span></p>
      ) : (
        <p id={`${id}-hint`} className={styles.hint}>{t('tlf.d.numberHint')}</p>
      )}
    </div>
  );
}

function ProviderField({ id, value, onChange, disabled }: { id: string; value: string; onChange: (value: string) => void; disabled: boolean }) {
  const { t } = useTranslation();
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>{t('tlf.d.provider')}</label>
      <input id={id} className={styles.textInput} value={value} maxLength={PROVIDER_MAX} autoComplete="off" disabled={disabled} aria-describedby={`${id}-hint`} onChange={(event) => onChange(event.target.value)} />
      <p id={`${id}-hint`} className={styles.hint}>{t('tlf.d.providerHint')}</p>
    </div>
  );
}

/** «Raqam qo‘shish»: `POST /admin/phone-numbers`; 409 — «Bu raqam to‘plamda bor». */
export function AddNumberDialog({ placement, onClose }: { placement: NotePlacement; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const add = useAddPhoneNumberMutation();
  const id = useId();
  const [local, setLocal] = useState('');
  const [provider, setProvider] = useState('');
  const [tried, setTried] = useState(false);
  const number = platformNumberOf(local);
  const submit = () => {
    setTried(true);
    if (!number || add.isPending) return;
    const name = provider.trim();
    add.mutate({ number, ...(name ? { provider: name } : {}) }, {
      onSuccess: (saved) => {
        notification.success({ title: t('tlf.d.added'), description: t('tlf.d.addedText', { number: formatUzPhone(saved.number) }), placement, duration: 4 });
        onClose();
      },
    });
  };
  return (
    <Dialog
      open
      title={t('tlf.d.addTitle')}
      description={t('tlf.d.addDesc')}
      icon={<Plus />}
      locked={add.isPending}
      onClose={onClose}
      testId="tlf-add-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={add.isPending}>{t('tlf.d.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={add.isPending} savingLabel={t('tlf.d.adding')} shortcut={false} icon={<Plus />}>{t('tlf.d.addSubmit')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.form}>
        <NumberField id={`${id}-number`} label={t('tlf.d.number')} value={local} onChange={setLocal} invalid={tried && !number} disabled={add.isPending} />
        <ProviderField id={`${id}-provider`} value={provider} onChange={setProvider} disabled={add.isPending} />
        <ErrorLine error={add.error} />
      </div>
    </Dialog>
  );
}

/**
 * Qator amali oynasi: spam belgisi (sabab ixtiyoriy, 3–300), belgini olish, o'chirib qo'yish / yoqish, to'plamdan olib
 * tashlash va almashtirish (yangi raqam qo'shiladi, eskisi olib tashlanadi — ikki so'rov ketma-ket).
 */
export function NumberActionDialog({ action, number, replacementEnabled, placement, onClose }: {
  action: NumberAction;
  number: PhoneNumber;
  replacementEnabled: boolean;
  placement: NotePlacement;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const update = useUpdatePhoneNumberMutation();
  const remove = useDeletePhoneNumberMutation();
  const add = useAddPhoneNumberMutation();
  const id = useId();
  const [reason, setReason] = useState('');
  const [local, setLocal] = useState('');
  const [provider, setProvider] = useState(number.provider ?? '');
  const [tried, setTried] = useState(false);
  const [half, setHalf] = useState<{ next: string; error: unknown } | null>(null);
  const shown = formatUzPhone(number.number);
  const pending = update.isPending || remove.isPending || add.isPending;
  const done = (key: Parameters<typeof t>[0], extra?: Record<string, string>) => {
    notification.success({ title: t('tlf.d.saved'), description: t(key, { number: shown, ...extra }), placement, duration: 4 });
    onClose();
  };

  const reasonError = spamReasonError(reason);
  const nextNumber = platformNumberOf(local);

  let title: string;
  let icon: ReactNode;
  let tone: 'action' | 'danger' | 'warning' | 'neutral' = 'action';
  let description: ReactNode;
  let submitLabel: string;
  let danger = false;
  let body: ReactNode = null;
  let submit: () => void;

  switch (action) {
    case 'spam':
      title = t('tlf.d.spamTitle');
      icon = <ShieldAlert />;
      tone = 'danger';
      danger = true;
      description = `${t('tlf.d.spamDesc', { number: shown })} ${t(replacementEnabled ? 'tlf.d.spamReplace' : 'tlf.d.spamNoReplace')}`;
      submitLabel = t('tlf.d.spamSubmit');
      body = (
        <div className={styles.field}>
          <label htmlFor={`${id}-reason`} className={styles.label}>{t('tlf.d.reason')}</label>
          <textarea
            id={`${id}-reason`}
            className={styles.textarea}
            value={reason}
            maxLength={400}
            disabled={pending}
            aria-invalid={tried && reasonError ? true : undefined}
            aria-describedby={`${id}-reason-hint`}
            onChange={(event) => setReason(event.target.value)}
          />
          {tried && reasonError ? (
            <p id={`${id}-reason-hint`} className={styles.error}><CircleX aria-hidden /><span>{t(reasonError === 'short' ? 'tlf.d.reasonShort' : 'tlf.d.reasonLong')}</span></p>
          ) : (
            <p id={`${id}-reason-hint`} className={styles.hint}>{t('tlf.d.reasonHint')}</p>
          )}
        </div>
      );
      submit = () => {
        setTried(true);
        if (reasonError) return;
        const text = reason.trim();
        update.mutate({ id: number.id, spam: true, ...(text ? { reason: text } : {}) }, { onSuccess: () => done('tlf.d.spamSet') });
      };
      break;
    case 'unspam':
      title = t('tlf.d.unspamTitle');
      icon = <ShieldCheck />;
      description = t('tlf.d.unspamDesc', { number: shown });
      submitLabel = t('tlf.d.unspamSubmit');
      submit = () => update.mutate({ id: number.id, spam: false }, { onSuccess: () => done('tlf.d.spamCleared') });
      break;
    case 'disable':
      title = t('tlf.d.disableTitle');
      icon = <PhoneOff />;
      tone = 'warning';
      description = t('tlf.d.disableDesc', { number: shown });
      submitLabel = t('tlf.n.act.disable');
      submit = () => update.mutate({ id: number.id, status: 'INACTIVE' }, { onSuccess: () => done('tlf.d.disabled') });
      break;
    case 'enable':
      title = t('tlf.d.enableTitle');
      icon = <PhoneCall />;
      description = t('tlf.d.enableDesc', { number: shown });
      submitLabel = t('tlf.n.act.enable');
      submit = () => update.mutate({ id: number.id, status: 'ACTIVE' }, { onSuccess: () => done('tlf.d.enabled') });
      break;
    case 'delete':
      title = t('tlf.d.deleteTitle');
      icon = <Trash2 />;
      tone = 'danger';
      danger = true;
      description = t('tlf.d.deleteDesc', { number: shown });
      submitLabel = t('tlf.d.deleteSubmit');
      submit = () => remove.mutate(number.id, { onSuccess: () => done('tlf.d.deleted') });
      break;
    case 'replace':
    default:
      title = t('tlf.d.replaceTitle');
      icon = <Repeat />;
      description = t('tlf.d.replaceDesc', { number: shown });
      submitLabel = t('tlf.d.replaceSubmit');
      body = half ? null : (
        <>
          <NumberField id={`${id}-next`} label={t('tlf.d.newNumber')} value={local} onChange={setLocal} invalid={tried && !nextNumber} disabled={pending} />
          <ProviderField id={`${id}-provider`} value={provider} onChange={setProvider} disabled={pending} />
        </>
      );
      submit = () => {
        setTried(true);
        if (!nextNumber) return;
        const name = provider.trim();
        // Yangi raqam qo'shiladi, keyin eskisi olib tashlanadi; ikkinchisi o'tmasa — yangisi qoladi, oynada aytiladi.
        add.mutate({ number: nextNumber, ...(name ? { provider: name } : {}) }, {
          onSuccess: (saved) => {
            remove.mutate(number.id, {
              onSuccess: () => {
                notification.success({ title: t('tlf.d.replaced'), description: t('tlf.d.replacedText', { old: shown, next: formatUzPhone(saved.number) }), placement, duration: 4 });
                onClose();
              },
              onError: (error) => setHalf({ next: saved.number, error }),
            });
          },
        });
      };
      break;
  }

  const error = update.error ?? (half ? null : add.error ?? remove.error);
  return (
    <Dialog
      open
      title={title}
      description={description}
      icon={icon}
      tone={tone}
      locked={pending}
      onClose={onClose}
      testId={`tlf-${action}-dialog`}
      footer={half ? (
        <DialogCancel onClick={onClose}>{t('dialog.close')}</DialogCancel>
      ) : (
        <>
          <DialogCancel onClick={onClose} disabled={pending}>{t('tlf.d.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={pending} savingLabel={t('tlf.d.saving')} shortcut={false} danger={danger} icon={icon}>{submitLabel}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.form}>
        {body}
        {half ? (
          <div className={styles.dlgError} role="alert" data-testid="tlf-replace-half">
            <CircleX aria-hidden />
            <span><strong>{t('tlf.d.replaceHalf')}</strong> {formatUzPhone(half.next)} · {getApiErrorMessage(half.error)}</span>
          </div>
        ) : <ErrorLine error={error} />}
      </div>
    </Dialog>
  );
}
