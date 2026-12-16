import { CircleCheck, LogOut, Monitor, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { useAuthSessionsQuery, useRevokeAuthSessionMutation } from '../../../features/auth/api/authQueries';
import { useLogoutMutation } from '../../../features/auth/api/useLogoutMutation';
import { deviceLabel } from '../../../features/auth/lib/deviceLabel';
import type { AuthDeviceSession } from '../../../features/auth/model/authTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { PHONE_QUERY, useNotify, useWhen } from '../model/profileFormat';
import styles from '../WholesalerProfilePage.module.css';
import { Section, Summary } from './ProfileUi';

const MOBILE_UA = /Android|iPhone|iPad|iPod|Mobile/i;

/**
 * «Faol sessiyalar» (optovik-profil; holatlar 5): kabinetga kirilgan qurilmalar (`GET /auth/sessions`), boshqa
 * qurilmani yopish (`DELETE /auth/sessions/:id`, tasdiq oynasi), «Hamma qurilmadan chiqish» (`POST /auth/logout`).
 */
export function SessionsSection() {
  const { t } = useTranslation();
  const when = useWhen();
  const sessions = useAuthSessionsQuery();
  const logout = useLogoutMutation();
  const [closing, setClosing] = useState<AuthDeviceSession | null>(null);

  return (
    <Section
      id="profile-sessions"
      order="sessions"
      testId="profile-sessions"
      title={t('wc.profile.sessions.title')}
      sub={t('wc.profile.sessions.sub')}
      aside={
        <button type="button" className={styles.small} data-tone="danger" disabled={logout.isPending} aria-busy={logout.isPending || undefined} onClick={() => logout.mutate()}>
          <LogOut aria-hidden />
          {t('wc.profile.sessions.logoutAll')}
        </button>
      }
    >
      {sessions.isPending ? (
        <span className={styles.loading}><span className={styles.spinner} aria-hidden />{t('wc.profile.loading')}</span>
      ) : sessions.isError ? (
        <LoadError variant="row" error={sessions.error} title={t('wc.profile.sessions.loadFailed')} onRetry={() => void sessions.refetch()} />
      ) : (
        <ul className={styles.sessions}>
          {sessions.data.map((session) => {
            // Backend qurilmani bermasa (taklif) — kirish vaqti nomi bilan; xom User-Agent chiqmaydi.
            const device = deviceLabel(session.userAgent) ?? t('acs.signedIn', { time: when(session.createdAt) });
            const DeviceIcon = MOBILE_UA.test(session.userAgent ?? '') ? Smartphone : Monitor;
            return (
              <li key={session.id} data-testid="profile-session">
                <span className={styles.sessionIcon} aria-hidden><DeviceIcon /></span>
                <div className={styles.sessionText}>
                  <span className={styles.sessionName}>
                    {device}
                    {session.current ? <Badge tone="success" icon={CircleCheck}>{t('wc.profile.sessions.thisDevice')}</Badge> : null}
                  </span>
                  <span className={styles.sessionMeta}>
                    {session.current
                      ? t('wc.profile.sessions.current', { time: when(session.createdAt) })
                      : session.lastUsedAt
                        ? t('wc.profile.sessions.lastActive', { time: when(session.lastUsedAt) })
                        : t('acs.validUntil', { time: when(session.expiresAt) })}
                  </span>
                </div>
                {session.current ? null : (
                  <button type="button" className={styles.small} aria-label={t('wc.profile.sessions.closeAria', { device })} onClick={() => setClosing(session)}>
                    <LogOut aria-hidden />
                    {t('wc.profile.sessions.close')}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className={styles.note}>{t('wc.profile.sessions.note')}</p>
      {closing ? <CloseSessionDialog session={closing} onClose={() => setClosing(null)} /> : null}
    </Section>
  );
}

/** «Sessiyani yopasizmi?» (holatlar 5, 440): qurilma va oxirgi faollik; telefonda varaq, qizil tugma o'ngda (R7). */
function CloseSessionDialog({ session, onClose }: { session: AuthDeviceSession; onClose: () => void }) {
  const { t } = useTranslation();
  const when = useWhen();
  const notify = useNotify();
  const phone = useMediaQuery(PHONE_QUERY);
  const revoke = useRevokeAuthSessionMutation();
  const device = deviceLabel(session.userAgent) ?? t('acs.signedIn', { time: when(session.createdAt) });
  const last = when(session.lastUsedAt ?? session.createdAt);

  const close = () =>
    revoke.mutate(session.id, {
      onSuccess: () => {
        notify.success(t('wc.profile.sessions.closed'), device);
        onClose();
      },
      onError: (error) => notify.failure(error),
    });

  return (
    <Dialog
      open
      width={440}
      tone="neutral"
      icon={<LogOut size={20} />}
      title={t('wc.profile.sessions.dialogTitle')}
      description={phone ? t('wc.profile.sessions.lastActive', { time: last }) : device}
      locked={revoke.isPending}
      onClose={onClose}
      testId="profile-session-dialog"
      footer={
        <>
          <DialogCancel onClick={onClose} disabled={revoke.isPending}>{t('wc.profile.cancel')}</DialogCancel>
          <DialogPrimary danger shortcut={false} saving={revoke.isPending} savingLabel={t('wc.profile.sessions.confirm')} onClick={close}>
            {t('wc.profile.sessions.confirm')}
          </DialogPrimary>
        </>
      }
    >
      <div className={styles.dialogBody}>
        {phone ? (
          <p className={styles.dialogText}>{t('wc.profile.sessions.textPhone', { device })}</p>
        ) : (
          <>
            <Summary items={[{ label: t('wc.profile.sessions.device'), value: device }, { label: t('wc.profile.sessions.last'), value: last }]} />
            <p className={styles.dialogText}>{t('wc.profile.sessions.text')}</p>
          </>
        )}
      </div>
    </Dialog>
  );
}
