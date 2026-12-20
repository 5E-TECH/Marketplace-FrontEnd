import { App } from 'antd';
import { AudioLines, CalendarClock, CircleAlert, Inbox, Lock, Monitor, PhoneCall, PhoneOff, Power, Smartphone } from 'lucide-react';
import { useId, useState } from 'react';
import { ROLE_LABEL_KEYS } from '../../auth/lib/roleLabels';
import type { RemoteRevokeMode } from '../../operator/lib/remoteWork';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { rich } from '../../../shared/i18n/richText';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { formatUzPhone } from '../../../shared/lib/phone';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { useNow } from '../../../shared/lib/useNow';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { useSetRemoteWorkMutation } from '../api/staffQueries';
import { remotePresence } from '../lib/remotePresence';
import { displayName, lastLoginText } from '../lib/staffFormat';
import type { UserAccount } from '../model/staffTypes';
import { AccountStatusBadge, PersonSummary } from './StaffBadges';
import styles from './staffUi.module.css';

const COMMENT_MAX = 500;

const placement = (phone: boolean) => (phone ? 'top' as const : 'bottomRight' as const);

/**
 * «{ism} ga masofadan ishlash ruxsati» (admin-operator-ruxsat.holatlar 9, 10, 24): operator nimaga ega bo'ladi,
 * qo'ng'iroq qaysi raqamga keladi; saqlanmasa oyna yopilmaydi.
 */
export function RemoteGrantDialog({ user, onClose }: { user: UserAccount; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const mutation = useSetRemoteWorkMutation();
  const name = displayName(user);
  const callPhone = user.remoteWork?.callPhone ?? null;
  const failed = mutation.isError;

  const submit = () => {
    if (mutation.isPending) return;
    mutation.mutate({ id: user.id, allowed: true }, {
      onSuccess: () => {
        notification.success({
          title: t('arw.toast.granted', { name }),
          description: t('arw.toast.grantedText', { time: tashkentClock(Date.now()) }),
          placement: placement(phone),
          duration: 5,
        });
        onClose();
      },
    });
  };

  return (
    <Dialog
      open
      title={t('arw.grant.title', { name })}
      description={t('arw.grant.sub')}
      icon={<Smartphone />}
      width={480}
      locked={mutation.isPending}
      onClose={onClose}
      testId="remote-grant-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={mutation.isPending}>{t('staff.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={mutation.isPending} savingLabel={t('arw.saving')} shortcut={false} icon={<Smartphone />}>
            {t(failed ? 'arw.retry' : 'arw.grant.confirm')}
          </DialogPrimary>
        </>
      )}
    >
      <PersonSummary
        name={user.name || user.phone}
        title={`${name} · ${user.code}`}
        sub={[user.role ? t(ROLE_LABEL_KEYS[user.role]) : null, user.lastLoginAt ? t('arw.lastLogin', { when: lastLoginText(user.lastLoginAt, t) }) : null].filter(Boolean).join(' · ')}
        badge={<AccountStatusBadge user={user} />}
      />
      {failed ? (
        <div className={styles.alert} role="alert">
          <CircleAlert aria-hidden />
          <div>
            <p className={styles.alertTitle}>{t('arw.grant.failedTitle')}</p>
            <p className={styles.alertText}>{getApiErrorMessage(mutation.error)} {t('arw.grant.failedText')}</p>
          </div>
        </div>
      ) : null}
      <p className={styles.remoteLabel}>{t('arw.grant.listTitle')}</p>
      <div className={styles.remoteBox}>
        <ul className={styles.remoteList}>
          <li><Smartphone aria-hidden /><span>{t('arw.grant.item.workspace')}</span></li>
          <li><PhoneCall aria-hidden /><span>{t('arw.grant.item.call')}</span></li>
          <li><Lock aria-hidden /><span>{t('arw.grant.item.hidden')}</span></li>
          <li><AudioLines aria-hidden /><span>{t('arw.grant.item.record')}</span></li>
          <li><Monitor aria-hidden /><span>{t('arw.grant.item.desktop')}</span></li>
        </ul>
      </div>
      <div className={`${styles.after} ${styles.remoteCall}`}>
        <dl>
          <div>
            <dt>{t('arw.grant.callTo')}</dt>
            <dd>
              {callPhone ? formatUzPhone(callPhone) : <span className={styles.remoteDanger}>{t('arw.call.none')}</span>}
              <span className={styles.ddHint}>{t(callPhone ? 'arw.grant.callToHint' : 'arw.call.noneHint')}</span>
            </dd>
          </div>
        </dl>
      </div>
    </Dialog>
  );
}

/**
 * «{ism} — masofadan ishlashni o'chirish» (holatlar 11, 12, 25): «Suhbatdan keyin» (sukut) — yangi lid berilmaydi,
 * natija kiritilgach yopiladi; «Hozir» — suhbat uziladi, lid navbat boshiga qaytadi. Izoh ixtiyoriy, auditga yoziladi.
 * Saqlanmasa oyna yopilmaydi, tanlov va izoh qoladi.
 */
export function RemoteRevokeDialog({ user, initialMode = 'AFTER_CALL', onClose }: { user: UserAccount; initialMode?: RemoteRevokeMode; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const now = useNow();
  const mutation = useSetRemoteWorkMutation();
  const [mode, setMode] = useState<RemoteRevokeMode>(initialMode);
  const [comment, setComment] = useState('');
  const commentId = useId();
  const hintId = useId();
  const name = displayName(user);
  const remote = user.remoteWork ?? null;
  const activity = remote?.activity ?? null;
  const lead = activity?.lead ?? null;
  const leadLabel = lead ? leadNumber(lead.id) : null;
  const busy = Boolean(activity && (activity.call || activity.bookings > 0));
  const presence = remotePresence(remote, now, t);
  const failed = mutation.isError;
  const callbacks = activity?.callbacksToday ?? [];

  const submit = () => {
    if (mutation.isPending) return;
    mutation.mutate({ id: user.id, allowed: false, mode, comment }, {
      onSuccess: (saved) => {
        const pending = Boolean(saved.remoteWork?.pending);
        notification.success({
          title: pending ? t('arw.toast.pending', { name }) : t('arw.toast.revoked', { name }),
          description: pending
            ? (leadLabel ? t('arw.toast.pendingText', { lead: leadLabel }) : t('arw.toast.pendingTextNoLead'))
            : mode === 'NOW' && leadLabel ? t('arw.toast.revokedNowText', { lead: leadLabel }) : t('arw.toast.revokedText'),
          placement: placement(phone),
          duration: 5,
        });
        onClose();
      },
    });
  };

  const option = (value: RemoteRevokeMode, label: TranslationKey, text: string) => {
    const selected = mode === value;
    const id = `${commentId}-${value}`;
    return (
      <div className={styles.option} data-selected={selected || undefined}>
        <div className={styles.optionRow}>
          <label htmlFor={id} className={styles.optionLabel}>
            <span className={styles.radio}>
              <input type="radio" id={id} name={`${commentId}-mode`} checked={selected} disabled={mutation.isPending} aria-describedby={selected ? `${id}-d` : undefined} onChange={() => setMode(value)} />
              <span aria-hidden />
            </span>
            <span className={styles.optionName}>{t(label)}</span>
          </label>
        </div>
        {selected ? <p id={`${id}-d`} className={styles.optionText}>{text}</p> : null}
      </div>
    );
  };

  const afterText = !busy ? t('arw.revoke.afterIdle')
    : lead?.bookedUntil ? t('arw.revoke.afterText', { name, time: tashkentClock(Date.parse(lead.bookedUntil)) })
      : t('arw.revoke.afterTextNoTime', { name });
  const nowText = activity?.call && leadLabel ? t('arw.revoke.nowText', { lead: leadLabel }) : t('arw.revoke.nowTextIdle');

  return (
    <Dialog
      open
      title={t('arw.revoke.title', { name })}
      description={busy ? t('arw.revoke.subBusy', { name }) : t('arw.revoke.sub')}
      icon={<Power />}
      tone="warning"
      width={480}
      locked={mutation.isPending}
      onClose={onClose}
      testId="remote-revoke-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={mutation.isPending}>{t('staff.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={mutation.isPending} savingLabel={t('arw.saving')} shortcut={false} danger icon={<Power />}>
            {t(failed ? 'arw.retry' : mode === 'NOW' ? 'arw.revoke.confirmNow' : 'arw.revoke.confirm')}
          </DialogPrimary>
        </>
      )}
    >
      <PersonSummary
        name={user.name || user.phone}
        title={`${name} · ${user.code}`}
        sub={[user.role ? t(ROLE_LABEL_KEYS[user.role]) : null, presence].filter(Boolean).join(' · ')}
        badge={activity?.call ? <Badge tone="warning" icon={PhoneCall}>{t('arw.now.inCall')}</Badge> : <AccountStatusBadge user={user} />}
      />
      {failed ? (
        <div className={styles.alert} role="alert">
          <CircleAlert aria-hidden />
          <div>
            <p className={styles.alertTitle}>{t('arw.grant.failedTitle')}</p>
            <p className={styles.alertText}>{getApiErrorMessage(mutation.error)} {t('arw.revoke.failedText', { name })}</p>
          </div>
        </div>
      ) : null}
      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>{t('arw.revoke.when')}</legend>
        <div className={styles.options}>
          {option('AFTER_CALL', 'arw.mode.AFTER_CALL', afterText)}
          {option('NOW', 'arw.mode.NOW', nowText)}
        </div>
      </fieldset>
      <div className={mode === 'NOW' && activity?.call ? styles.consequences : styles.remoteBox} data-testid="remote-revoke-consequences">
        <ul className={styles.remoteList}>
          {mode === 'NOW' && activity?.call ? (
            <li><PhoneOff aria-hidden /><span>{rich(t('arw.revoke.dropCall'), { strong: <strong>{t('arw.revoke.dropCallStrong')}</strong>, lead: leadLabel ?? '' })}</span></li>
          ) : activity && activity.bookings > 0 ? (
            <li><Inbox aria-hidden /><span>{t(mode === 'NOW' ? 'arw.revoke.bookingsNow' : 'arw.revoke.bookingsAfter', { count: activity.bookings, max: activity.maxBookings })}</span></li>
          ) : null}
          {/* Faollik ma'lumoti kelmasa (activity yo'q) qo'ng'iroqlar qatori ko'rsatilmaydi — «yo'q» deb aldamaymiz */}
          {activity ? (
            <li>
              <CalendarClock aria-hidden />
              <span>{callbacks.length ? t('arw.revoke.callbacks', { count: callbacks.length, times: callbacks.map((at) => tashkentClock(Date.parse(at))).join(', ') }) : t('arw.revoke.callbacksNone')}</span>
            </li>
          ) : null}
          <li><Monitor aria-hidden /><span>{t('arw.revoke.desktop')}</span></li>
        </ul>
      </div>
      <div>
        <div className={styles.labelRow}>
          <label htmlFor={commentId}>{t('arw.revoke.comment')}</label>
          <span className={styles.subtle}>{t('arw.revoke.optional')}</span>
        </div>
        <textarea
          id={commentId}
          className={styles.textarea}
          value={comment}
          maxLength={COMMENT_MAX}
          placeholder={t('arw.revoke.commentPlaceholder')}
          disabled={mutation.isPending}
          aria-describedby={hintId}
          onChange={(event) => setComment(event.target.value)}
        />
        <p id={hintId} className={styles.hint}>{t('arw.revoke.commentHint')}</p>
      </div>
    </Dialog>
  );
}
