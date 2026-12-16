import { CircleCheck, LockKeyhole, LogOut, Monitor, MonitorSmartphone, Smartphone, UserRound } from 'lucide-react';
import { App, Button, Card, Typography } from 'antd';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '../../shared/ui/PageHeader/PageHeader';
import styles from './SettingsPage.module.css';
import { useAuthSessionsQuery, useRevokeAuthSessionMutation } from '../../features/auth/api/authQueries';
import { deviceLabel } from '../../features/auth/lib/deviceLabel';
import type { AuthDeviceSession } from '../../features/auth/model/authTypes';
import { ContentState } from '../../shared/ui/ContentState/ContentState';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog/ConfirmDialog';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { formatDateTime } from '../../shared/lib/date';
import { Badge } from '../../shared/ui/Badge/Badge';

const MOBILE_UA = /Android|iPhone|iPad|iPod|Mobile/i;

/**
 * Akkaunt sozlamalari: profilga havola va «Faol sessiyalar» (`GET /auth/sessions`, faqat `active`). Backend joriy
 * sessiyani hozircha belgilamaydi (`current` doim `false`, taklif: docs/api-taklif/tuzatish-audit-sessiyalar.md) —
 * shunda hech bir qator «Joriy qurilma» deb ko'rsatilmaydi va yopishdan oldin tasdiq so'raladi.
 */
export default function SettingsPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const sessions = useAuthSessionsQuery();
  const [closing, setClosing] = useState<AuthDeviceSession | null>(null);
  const list = sessions.data ?? [];
  const currentKnown = list.some((session) => session.current);

  return <>
    <PageHeader title={t('acs.title')} description={t('acs.description')} />
    <Card className={styles.settingsCard} title={<><LockKeyhole /> {t('acs.security')}</>}>
      <div className={styles.profileToolbar}>
        <div>
          <Typography.Title level={4}>{t('acs.profileTitle')}</Typography.Title>
          <Typography.Text type="secondary">{t('acs.profileText')}</Typography.Text>
        </div>
        <Button type="primary" icon={<UserRound />} onClick={() => void navigate('/profile')}>{t('acs.editProfile')}</Button>
      </div>
    </Card>
    <Card className={styles.settingsCard} title={<><MonitorSmartphone /> {t('acs.sessions')}</>} data-testid="settings-sessions">
      {sessions.isPending ? <ContentState state="loading" /> : sessions.isError ? (
        <ContentState state="error" description={getApiErrorMessage(sessions.error)} onAction={() => void sessions.refetch()} />
      ) : list.length ? (
        <>
          {currentKnown ? null : <p className={styles.note} data-testid="settings-sessions-note">{t('acs.currentUnknown')}</p>}
          <ul className={styles.sessions}>
            {list.map((session) => <SessionRow key={session.id} session={session} onClose={() => setClosing(session)} />)}
          </ul>
        </>
      ) : (
        <p className={styles.empty}>{t('acs.sessionsEmpty')}</p>
      )}
    </Card>
    {closing ? <CloseSessionDialog session={closing} onDone={() => setClosing(null)} /> : null}
  </>;
}

/** Sessiya nomi: qurilma («Chrome · Windows»); backend bermasa — kirish vaqti («16.12.2026, 17:01 dagi kirish»). */
function useSessionTitle() {
  const { t, locale } = useTranslation();
  return (session: AuthDeviceSession) => deviceLabel(session.userAgent) ?? t('acs.signedIn', { time: formatDateTime(session.createdAt, locale) });
}

function SessionRow({ session, onClose }: { session: AuthDeviceSession; onClose: () => void }) {
  const { t, locale } = useTranslation();
  const title = useSessionTitle()(session);
  const DeviceIcon = MOBILE_UA.test(session.userAgent ?? '') ? Smartphone : Monitor;
  // Qurilma ma'lumoti bo'lsa — kirish vaqti izohda; bo'lmasa u sarlavhada, izohda — oxirgi faollik va muddat.
  const meta = [
    deviceLabel(session.userAgent) ? t('acs.signedIn', { time: formatDateTime(session.createdAt, locale) }) : null,
    session.lastUsedAt ? t('acs.lastActive', { time: formatDateTime(session.lastUsedAt, locale) }) : null,
    session.expiresAt ? t('acs.validUntil', { time: formatDateTime(session.expiresAt, locale) }) : null,
    session.ipAddress,
  ].filter(Boolean).join(' · ');
  return (
    <li className={styles.session} data-testid="settings-session">
      <span className={styles.deviceIcon} aria-hidden><DeviceIcon /></span>
      <div className={styles.sessionText}>
        <span className={styles.sessionName}>
          {title}
          {session.current ? <Badge tone="success" icon={CircleCheck}>{t('acs.thisDevice')}</Badge> : null}
        </span>
        {meta ? <span className={styles.sessionMeta}>{meta}</span> : null}
      </div>
      {session.current ? null : (
        <Button danger type="text" icon={<LogOut size={16} />} aria-label={t('acs.closeAria', { device: title })} onClick={onClose}>
          {t('acs.close')}
        </Button>
      )}
    </li>
  );
}

function CloseSessionDialog({ session, onDone }: { session: AuthDeviceSession; onDone: () => void }) {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const revoke = useRevokeAuthSessionMutation();
  const title = useSessionTitle()(session);
  return (
    <ConfirmDialog
      open
      danger
      title={t('acs.closeTitle')}
      description={t('acs.closeText', { device: title })}
      confirmText={t('acs.close')}
      loading={revoke.isPending}
      onCancel={onDone}
      onConfirm={() => revoke.mutate(session.id, {
        onSuccess: () => {
          void message.success(t('acs.closed'));
          onDone();
        },
        onError: (error) => void message.error(getApiErrorMessage(error)),
      })}
    />
  );
}
