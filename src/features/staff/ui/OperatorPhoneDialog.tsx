import { App } from 'antd';
import { Headset, PhoneOff, Trash2, TriangleAlert } from 'lucide-react';
import { useId, useState } from 'react';
import { getApiErrorFields, getApiErrorMessage, getApiErrorStatus } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { useDeleteOperatorPhoneMutation, useOperatorPhoneQuery, useOperatorsLiveQuery, useSetOperatorPhoneMutation } from '../api/staffQueries';
import { activityText } from '../lib/operatorFormat';
import { displayName } from '../lib/staffFormat';
import {
  isSamePhone, phoneErrorField, phoneFormValues, phonePayload, phoneText, type OperatorPhone, type PhoneField, type PhoneFormValues,
} from '../model/operatorPhone';
import type { UserAccount } from '../model/staffTypes';
import { OperatorPhoneFields } from './OperatorPhoneFields';
import { AccountStatusBadge, PersonSummary } from './StaffBadges';
import styles from './operatorDialogs.module.css';
import ui from './staffUi.module.css';

const IN_CALL = new Set(['CONNECTING', 'RINGING', 'IN_CALL', 'WRAP_UP']);

/**
 * «Qo‘ng‘iroq telefoni» (FE-105; admin-operatorlar-jamoasi.holatlar «Softfon hisobi» oynasi ko'rinishida): hozirgi
 * telefon, tur (ichki raqam yoki mobil) va raqam — `PUT /admin/operators/{id}/phone`; «Olib tashlash» — tasdiqdan keyin
 * `DELETE`. Backend xatosi (400 raqam qoidasi, 409 raqam band) raqam maydoni ostida.
 */
export function OperatorPhoneDialog({ user, onClose }: { user: UserAccount; onClose: () => void }) {
  const { t } = useTranslation();
  const query = useOperatorPhoneQuery(user.id);
  const name = displayName(user);

  if (query.isPending || query.isError) {
    return (
      <Dialog open title={t('oph.title')} description={t('oph.sub')} icon={<Headset />} width={480} onClose={onClose} testId="operator-phone-dialog"
        footer={<DialogCancel onClick={onClose}>{t('staff.cancel')}</DialogCancel>}>
        {query.isPending
          ? <p className={styles.empty} role="status">{t('oph.loading')}</p>
          : <LoadError error={query.error} onRetry={() => void query.refetch()} variant="block" context={name} text={t('oph.loadError')} />}
      </Dialog>
    );
  }
  return <PhoneForm user={user} current={query.data} onClose={onClose} />;
}

function PhoneForm({ user, current, onClose }: { user: UserAccount; current: OperatorPhone | null; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phoneLayout = useMediaQuery('(max-width: 767.98px)');
  const live = useOperatorsLiveQuery().data?.find((item) => item.operatorId === user.id) ?? null;
  const save = useSetOperatorPhoneMutation();
  const remove = useDeleteOperatorPhoneMutation();
  const baseId = useId();
  const [values, setValues] = useState<PhoneFormValues>(() => phoneFormValues(current));
  const [error, setError] = useState<{ field: PhoneField; text: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const name = displayName(user);
  const placement = phoneLayout ? 'top' : 'bottomRight';
  const busy = IN_CALL.has(live?.activity?.kind ?? '');
  const payload = phonePayload(values);
  const pending = save.isPending || remove.isPending;

  const state = live?.state ?? 'OFFLINE';
  const presence = [
    `${t(`staff.ops.state.${state}`).toLowerCase()}${live?.since ? ` ${t('staff.ops.since', { time: tashkentClock(Date.parse(live.since)) })}` : ''}`,
    busy && live?.activity ? t('oph.nowBusy', { lead: live.activity.leadId ?? '—' }) : activityText(live, t),
  ].filter(Boolean).join(' · ');

  const change = (next: PhoneFormValues) => {
    setValues(next);
    setError(null);
  };

  const submit = () => {
    if (pending) return;
    if (!payload) {
      setError({ field: 'value', text: t('oph.required') });
      return;
    }
    save.mutate({ id: user.id, ...payload }, {
      onSuccess: (saved) => {
        const shown = saved ?? { kind: payload.kind, value: payload.value };
        notification.success({
          title: t('oph.saved'),
          description: t('oph.savedText', { name, kind: t(`oph.kindLower.${shown.kind}`), phone: phoneText(shown) }),
          placement,
          duration: 5,
        });
        onClose();
      },
      onError: (failure) => {
        const field = phoneErrorField(getApiErrorStatus(failure), getApiErrorFields(failure));
        if (field) setError({ field, text: getApiErrorMessage(failure) });
        else notification.error({ title: t('oph.failed'), description: getApiErrorMessage(failure), placement });
      },
    });
  };

  const confirmRemove = () => {
    if (pending) return;
    remove.mutate({ id: user.id }, {
      onSuccess: () => {
        notification.success({ title: t('oph.removed'), description: t('oph.removedText', { name }), placement, duration: 5 });
        onClose();
      },
      onError: (failure) => notification.error({ title: t('oph.removeFailed'), description: getApiErrorMessage(failure), placement }),
    });
  };

  if (confirming && current) {
    return (
      <Dialog
        open
        title={t('oph.removeTitle')}
        icon={<PhoneOff />}
        tone="danger"
        width={440}
        locked={remove.isPending}
        onClose={() => setConfirming(false)}
        testId="operator-phone-remove"
        footer={(
          <>
            <DialogCancel onClick={() => setConfirming(false)} disabled={remove.isPending}>{t('staff.cancel')}</DialogCancel>
            <DialogPrimary onClick={confirmRemove} saving={remove.isPending} savingLabel={t('oph.removing')} icon={<Trash2 aria-hidden />} danger shortcut={false}>{t('oph.remove')}</DialogPrimary>
          </>
        )}
      >
        <p className={styles.removeText}>{t('oph.removeText', { name, phone: phoneText(current) })}</p>
      </Dialog>
    );
  }

  return (
    <Dialog
      open
      title={t('oph.title')}
      description={t('oph.sub')}
      icon={<Headset />}
      width={480}
      locked={pending}
      onClose={onClose}
      testId="operator-phone-dialog"
      footer={(
        <>
          {current ? (
            <button type="button" className={styles.removeButton} onClick={() => setConfirming(true)} disabled={pending}>
              <Trash2 aria-hidden />{t('oph.remove')}
            </button>
          ) : null}
          <DialogCancel onClick={onClose} disabled={pending}>{t('staff.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} disabled={isSamePhone(current, payload)} saving={save.isPending} savingLabel={t('oph.saving')} shortcut={false}>{t('oph.save')}</DialogPrimary>
        </>
      )}
    >
      <PersonSummary
        name={user.name || user.phone}
        title={`${name} · ${user.code}`}
        sub={t('oph.personSub', { presence })}
        badge={<AccountStatusBadge user={user} />}
      />
      <div className={`${ui.facts} ${styles.wideFacts}`} data-testid="operator-phone-current">
        <dl>
          <div>
            <dt>{t('oph.fact.current')}</dt>
            <dd>
              {current ? (
                <span className={styles.phoneNow}>
                  <span className={styles.chip}>{phoneText(current)}</span>
                  <span className={styles.status} data-tone="REGISTERED">{t(`oph.kindLower.${current.kind}`)}</span>
                </span>
              ) : (
                <>
                  <span className={styles.status} data-tone="DISABLED">{t('oph.none')}</span>
                  <span className={styles.subValue}>{t('oph.noneHint')}</span>
                </>
              )}
            </dd>
          </div>
          {current?.updatedAt ? <div><dt>{t('oph.fact.updated')}</dt><dd>{tashkentDateTime(current.updatedAt)}</dd></div> : null}
          <div><dt>{t('oph.fact.caller')}</dt><dd>{t('oph.fact.callerValue')}<span className={styles.subValue}>{t('oph.fact.callerSub')}</span></dd></div>
          <div><dt>{t('oph.fact.recording')}</dt><dd>{t('oph.fact.recordingValue')}</dd></div>
        </dl>
      </div>
      <OperatorPhoneFields idPrefix={baseId} values={values} onChange={change} error={error} disabled={pending} />
      {busy ? (
        <div className={styles.busy} role="note">
          <TriangleAlert aria-hidden />
          <div>
            <p className={styles.busyTitle}>{t('oph.busyTitle', { name })}</p>
            <p className={styles.busyText}>{t('oph.busyText')}</p>
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}
