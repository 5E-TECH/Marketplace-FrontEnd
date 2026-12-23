import { App } from 'antd';
import { AudioLines, CalendarClock, CircleAlert, Inbox, Lock, LogOut, Monitor, PhoneCall, Power, Smartphone } from 'lucide-react';
import { useId } from 'react';
import { ROLE_LABEL_KEYS } from '../../auth/lib/roleLabels';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatUzPhone } from '../../../shared/lib/phone';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { useSetOperatorRemoteAccessMutation } from '../api/staffQueries';
import { displayName, lastLoginText } from '../lib/staffFormat';
import type { UserAccount } from '../model/staffTypes';
import { AccountStatusBadge, PersonSummary } from './StaffBadges';
import styles from './staffUi.module.css';

const placement = (phone: boolean) => (phone ? 'top' as const : 'bottomRight' as const);

/** «Operator · oxirgi kirish bugun, 15:54» — oynadagi xodim qatori. */
function useSummarySub(user: UserAccount) {
  const { t } = useTranslation();
  return [user.role ? t(ROLE_LABEL_KEYS[user.role]) : null, user.lastLoginAt ? t('arw.lastLogin', { when: lastLoginText(user.lastLoginAt, t) }) : null].filter(Boolean).join(' · ');
}

/**
 * «{ism} ga masofadan ishlash ruxsati» (admin-operator-ruxsat.holatlar 9, 10, 24): operator nimaga ega bo'ladi,
 * qo'ng'iroq qaysi raqamga keladi (MOBILE raqam; yo'q bo'lsa telefonda lid berilmaydi — 409); saqlanmasa oyna yopilmaydi.
 */
export function RemoteGrantDialog({ user, callPhone, mobileReady, onClose }: { user: UserAccount; callPhone: string | null; mobileReady: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const mutation = useSetOperatorRemoteAccessMutation();
  const sub = useSummarySub(user);
  const name = displayName(user);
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
      <PersonSummary name={user.name || user.phone} title={`${name} · ${user.code}`} sub={sub} badge={<AccountStatusBadge user={user} />} />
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
          <div data-testid="remote-grant-call">
            <dt>{t('arw.grant.callTo')}</dt>
            <dd>
              {mobileReady ? (callPhone ? formatUzPhone(callPhone) : '—') : <span className={styles.remoteDanger}>{t('arw.call.none')}</span>}
              <span className={styles.ddHint}>{t(mobileReady ? 'arw.grant.callToHint' : 'arw.call.noneHint')}</span>
            </dd>
          </div>
        </dl>
      </div>
    </Dialog>
  );
}

/**
 * «{ism} — masofadan ishlashni o'chirish» (holatlar 11, 12, 25). BE-78 ruxsatni darhol o'chiradi: hamma sessiyalar
 * (kompyuter ham) tugaydi, suhbatsiz bronlar navbatga qaytadi, holat «Oflayn». «Suhbatdan keyin» va izoh serverda yo'q —
 * oynada ko'rinadi, lekin tanlab bo'lmaydi. Saqlanmasa oyna yopilmaydi.
 */
export function RemoteRevokeDialog({ user, onClose }: { user: UserAccount; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const mutation = useSetOperatorRemoteAccessMutation();
  const sub = useSummarySub(user);
  const baseId = useId();
  const commentId = `${baseId}-comment`;
  const name = displayName(user);
  const failed = mutation.isError;

  const submit = () => {
    if (mutation.isPending) return;
    mutation.mutate({ id: user.id, allowed: false }, {
      onSuccess: (saved) => {
        notification.success({
          title: t('arw.toast.revoked', { name }),
          description: saved.releasedBookings > 0 ? t('arw.toast.revokedReleased', { count: saved.releasedBookings }) : t('arw.toast.revokedText'),
          placement: placement(phone),
          duration: 5,
        });
        onClose();
      },
    });
  };

  const afterId = `${baseId}-AFTER_CALL`;
  const nowId = `${baseId}-NOW`;

  return (
    <Dialog
      open
      title={t('arw.revoke.title', { name })}
      description={t('arw.revoke.sub')}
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
            {t(failed ? 'arw.retry' : 'arw.revoke.confirmNow')}
          </DialogPrimary>
        </>
      )}
    >
      <PersonSummary name={user.name || user.phone} title={`${name} · ${user.code}`} sub={sub} badge={<AccountStatusBadge user={user} />} />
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
          <div className={styles.option} data-disabled data-testid="remote-mode-after-call">
            <div className={styles.optionRow}>
              <label htmlFor={afterId} className={styles.optionLabel}>
                <span className={styles.radio}>
                  <input type="radio" id={afterId} name={`${baseId}-mode`} checked={false} disabled aria-describedby={`${afterId}-d`} readOnly />
                  <span aria-hidden />
                </span>
                <span className={styles.optionName}>{t('arw.mode.AFTER_CALL')}</span>
              </label>
              <span className={styles.optionTag}>{t('arw.mode.soon')}</span>
            </div>
            <p id={`${afterId}-d`} className={styles.optionText}>{t('arw.revoke.afterUnavailable')}</p>
          </div>
          <div className={styles.option} data-selected>
            <div className={styles.optionRow}>
              <label htmlFor={nowId} className={styles.optionLabel}>
                <span className={styles.radio}>
                  <input type="radio" id={nowId} name={`${baseId}-mode`} checked disabled={mutation.isPending} aria-describedby={`${nowId}-d`} readOnly />
                  <span aria-hidden />
                </span>
                <span className={styles.optionName}>{t('arw.mode.NOW')}</span>
              </label>
            </div>
            <p id={`${nowId}-d`} className={styles.optionText}>{t('arw.revoke.nowText')}</p>
          </div>
        </div>
      </fieldset>
      <div className={styles.consequences} data-testid="remote-revoke-consequences">
        <ul className={styles.remoteList}>
          <li><LogOut aria-hidden /><span>{t('arw.revoke.sessions')}</span></li>
          <li><Inbox aria-hidden /><span>{t('arw.revoke.bookings')}</span></li>
          <li><PhoneCall aria-hidden /><span>{t('arw.revoke.inCall')}</span></li>
          <li><CalendarClock aria-hidden /><span>{t('arw.revoke.callbacksKept')}</span></li>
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
          value=""
          placeholder={t('arw.revoke.commentPlaceholder')}
          disabled
          aria-describedby={`${commentId}-hint`}
          readOnly
        />
        <p id={`${commentId}-hint`} className={styles.hint}>{t('arw.revoke.commentUnavailable')}</p>
      </div>
    </Dialog>
  );
}
