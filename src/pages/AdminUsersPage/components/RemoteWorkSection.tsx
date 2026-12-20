import { App } from 'antd';
import { ChevronRight, CircleAlert, CircleCheck, CircleOff, Clock, Power, Smartphone } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ROLE_LABEL_KEYS } from '../../../features/auth/lib/roleLabels';
import { isUserRole } from '../../../features/auth/model/authTypes';
import type { RemoteRevokeMode } from '../../../features/operator/lib/remoteWork';
import { useSetRemoteWorkMutation } from '../../../features/staff/api/staffQueries';
import { displayName, lastLoginText } from '../../../features/staff/lib/staffFormat';
import { accountStatus } from '../../../features/staff/model/staffRules';
import type { StaffRemoteWork, UserAccount } from '../../../features/staff/model/staffTypes';
import { remotePresence } from '../../../features/staff/lib/remotePresence';
import { RemoteGrantDialog, RemoteRevokeDialog } from '../../../features/staff/ui/RemoteWorkDialogs';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { useNow } from '../../../shared/lib/useNow';
import { shortPersonName } from '../../../shared/lib/personName';
import { formatUzPhone } from '../../../shared/lib/phone';
import { tashkentClock, tashkentDate, tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Badge, DotLabel } from '../../../shared/ui/Badge/Badge';
import styles from './StaffCard.module.css';

type T = (key: TranslationKey, params?: Record<string, string | number>) => string;

/** «bugun, 14:38» yoki «10.01.2027, 10:12». */
const whenText = (iso: string, t: T) => (tashkentDate(Date.parse(iso)) === tashkentDate() ? t('staff.time.today', { time: tashkentClock(Date.parse(iso)) }) : tashkentDateTime(iso));

/** «Nodira K. (siz)» / «Nodira K.» — o'zgartirgan admin. */
const actorText = (actor: { id: string; name: string; role?: string } | null, viewerId: string, t: T) => {
  if (!actor) return '';
  const name = shortPersonName(actor.name);
  return actor.id === viewerId ? `${name} ${t('staff.you')}` : name;
};

/**
 * Xodim kartasidagi «Masofadan ishlash» bo'limi (admin-operator-ruxsat, .holatlar 1–8; taklif — fe-50 §1–§2):
 * o'chiq (yangi, hech qachon yoqilmagan, o'chirilgan), yoqilgan, «Suhbatdan keyin o'chadi», bloklangan, saqlash xatosi.
 * Server maydonni bermasa — sozlama ulanmagan deb ko'rsatiladi, yoqib bo'lmaydi.
 */
export function RemoteWorkSection({ user, viewerId, fetching }: { user: UserAccount; viewerId: string; fetching: boolean }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const now = useNow();
  const cancel = useSetRemoteWorkMutation();
  const [dialog, setDialog] = useState<{ kind: 'grant' } | { kind: 'revoke'; mode: RemoteRevokeMode } | null>(null);
  const remote: StaffRemoteWork | null | undefined = user.remoteWork;
  const titleId = `staff-card-${user.code}-remote`;
  const name = displayName(user);

  const head = (badge: ReactNode) => (
    <div className={styles.sectionHead}>
      <div><h3 id={titleId}>{t('arw.title')}</h3></div>
      {badge}
    </div>
  );
  const offBadge = <Badge tone="neutral" icon={CircleOff} testId="remote-badge">{t('arw.badge.off')}</Badge>;

  // Hisob yuklanmoqda (8-kadr).
  if (remote === undefined && fetching) {
    return (
      <section className={styles.section} aria-labelledby={titleId} aria-busy="true" data-testid="staff-remote">
        {head(null)}
        <p className={styles.muted} role="status">{t('staff.card.loading')}</p>
      </section>
    );
  }
  // Server bu sozlamani bermaydi — soxta «yoqilgan» holat ko'rsatilmaydi.
  if (!remote) {
    return (
      <section className={styles.section} aria-labelledby={titleId} data-testid="staff-remote" data-state="unavailable">
        {head(offBadge)}
        <p className={styles.muted}>{t('arw.unavailable')}</p>
        <div className={styles.actionStack}>
          <button type="button" className={styles.secondary} disabled aria-describedby={`${titleId}-why`}><Smartphone aria-hidden />{t('arw.grant.confirm')}</button>
          <p id={`${titleId}-why`} className={styles.why}>{t('arw.unavailableWhy')}</p>
        </div>
      </section>
    );
  }

  const pending = remote.allowed && remote.pending !== null;
  const activity = remote.activity;
  const blocked = user.isBlocked;
  const presence = remotePresence(remote, now, t, false);
  const state = activity?.state ?? 'OFFLINE';

  const cancelPending = () => cancel.mutate({ id: user.id, allowed: true }, {
    onSuccess: () => notification.success({ title: t('arw.toast.cancelled', { name }), description: t('arw.toast.cancelledText'), placement: phone ? 'top' : 'bottomRight', duration: 4 }),
  });

  let badge = offBadge;
  if (pending) badge = <Badge tone="warning" icon={Clock} testId="remote-badge">{t('arw.badge.pending')}</Badge>;
  else if (remote.allowed) badge = <Badge tone="success" icon={CircleCheck} testId="remote-badge">{t('arw.badge.on')}</Badge>;

  let text: string;
  if (blocked && !remote.allowed) text = t('arw.text.blocked');
  else if (pending) {
    const lead = activity?.lead;
    text = lead ? (lead.bookedUntil ? t('arw.text.pending', { lead: leadNumber(lead.id), time: tashkentClock(Date.parse(lead.bookedUntil)) }) : t('arw.text.pendingNoTime', { lead: leadNumber(lead.id) })) : t('arw.text.pendingNoLead');
  } else if (remote.allowed) text = t('arw.text.on');
  else if (!remote.grantedAt && accountStatus(user) === 'NEVER_LOGGED_IN') text = t('arw.text.new');
  else text = t('arw.text.off');

  const callRow = (
    <div data-testid="staff-remote-call">
      <dt>{t('arw.call.label')}</dt>
      <dd>
        {remote.callPhone ? formatUzPhone(remote.callPhone) : <span className={styles.danger}>{t('arw.call.none')}</span>}
        <span className={styles.ddHint}>{t(remote.callPhone ? (remote.allowed ? 'arw.call.onHint' : 'arw.call.offHint') : 'arw.call.noneHint')}</span>
      </dd>
    </div>
  );
  const nowRow = (
    <div data-testid="staff-remote-now">
      <dt>{t('arw.now.label')}</dt>
      <dd>
        <DotLabel tone={state === 'ONLINE' ? 'success' : state === 'BREAK' ? 'warning' : 'neutral'}>{t(state === 'ONLINE' ? 'operator.online' : state === 'BREAK' ? 'operator.break' : 'operator.offline')}</DotLabel>
        <span className={styles.ddHint}>
          {presence ?? (remote.lastRemoteAt ? t('arw.now.lastRemote', { when: lastLoginText(remote.lastRemoteAt, t) })
            : user.lastLoginAt ? t('arw.now.notYet', { when: lastLoginText(user.lastLoginAt, t) }) : t('arw.now.notYetNever'))}
        </span>
      </dd>
    </div>
  );
  const grantedRow = remote.grantedAt ? (
    <div><dt>{t('arw.granted')}</dt><dd>{[whenText(remote.grantedAt, t), actorText(remote.grantedBy, viewerId, t)].filter(Boolean).join(' · ')}</dd></div>
  ) : null;
  const pendingRow = pending && remote.pending ? (
    <div>
      <dt>{t('arw.revoked')}</dt>
      <dd>
        {[whenText(remote.pending.at, t), actorText(remote.pending.by, viewerId, t)].filter(Boolean).join(' · ')}
        <span className={styles.ddHint}>{t('arw.mode.quoted.AFTER_CALL')}{remote.pending.comment ? ` · ${remote.pending.comment}` : ''}</span>
      </dd>
    </div>
  ) : null;
  const lastChange = !remote.allowed && remote.revokedAt ? (
    <div data-testid="staff-remote-last">
      <dt>{t('arw.lastChange')}</dt>
      <dd>
        {[whenText(remote.revokedAt, t), actorText(remote.revokedBy, viewerId, t)].filter(Boolean).join(' · ')}
        <span className={styles.ddHint}>
          {[
            remote.revokedBy && isUserRole(remote.revokedBy.role) && remote.revokedBy.id !== viewerId ? t(ROLE_LABEL_KEYS[remote.revokedBy.role]).toLocaleLowerCase() : null,
            // «o‘chirdi · telefondagi ish joyi 14:41 da yopildi» — yopilish vaqti bo'lmasa tanlangan rejim.
            remote.closedAt
              ? t('arw.closedAt', { time: tashkentClock(Date.parse(remote.closedAt)) })
              : t('arw.lastChangeOff', { mode: t(remote.revokeMode === 'NOW' ? 'arw.mode.quoted.NOW' : 'arw.mode.quoted.AFTER_CALL') }),
          ].filter(Boolean).join(' · ')}
        </span>
      </dd>
    </div>
  ) : null;

  const auditLink = <Link to="/admin/audit-logs" className={styles.link}>{t('staff.card.auditLink')}<ChevronRight aria-hidden /></Link>;
  let actions: ReactNode;
  if (cancel.isError) {
    actions = (
      <div className={styles.actionStack}>
        <button type="button" className={styles.secondary} disabled={cancel.isPending} onClick={cancelPending}>{t('arw.retry')}</button>
      </div>
    );
  } else if (pending) {
    actions = (
      <div className={styles.row}>
        <button type="button" className={styles.secondary} aria-haspopup="dialog" onClick={() => setDialog({ kind: 'revoke', mode: 'NOW' })}><Power aria-hidden />{t('arw.closeNow')}</button>
        <button type="button" className={styles.linkButton} data-testid="remote-cancel-pending" disabled={cancel.isPending} onClick={cancelPending}>{t('arw.cancelPending')}</button>
      </div>
    );
  } else if (remote.allowed) {
    actions = (
      <div className={styles.row}>
        <button type="button" className={styles.secondary} aria-haspopup="dialog" onClick={() => setDialog({ kind: 'revoke', mode: 'AFTER_CALL' })}><Power aria-hidden />{t('arw.revoke.confirm')}</button>
        {auditLink}
      </div>
    );
  } else if (blocked) {
    actions = (
      <div className={styles.actionStack}>
        <button type="button" className={styles.secondary} disabled aria-describedby={`${titleId}-why`}><Smartphone aria-hidden />{t('arw.grant.confirm')}</button>
        <p id={`${titleId}-why`} className={styles.why}>{t('arw.blockedWhy')}</p>
      </div>
    );
  } else {
    actions = (
      <div className={styles.row}>
        <button type="button" className={styles.secondary} aria-haspopup="dialog" onClick={() => setDialog({ kind: 'grant' })}><Smartphone aria-hidden />{t('arw.grant.confirm')}</button>
        {remote.revokedAt ? auditLink : null}
      </div>
    );
  }

  return (
    <section className={styles.section} aria-labelledby={titleId} data-testid="staff-remote" data-state={pending ? 'pending' : remote.allowed ? 'on' : 'off'}>
      {head(badge)}
      {cancel.isError ? (
        <div className={styles.note} data-tone="danger" role="alert">
          <CircleAlert aria-hidden />
          <div>
            <p className={styles.noteTitle}>{t('arw.failedTitle')}</p>
            <p className={styles.noteText}>{getApiErrorMessage(cancel.error)} {t('arw.failedCancelText', { name })}</p>
          </div>
        </div>
      ) : null}
      <p className={styles.muted}>{text}</p>
      {blocked && !remote.allowed ? null : (
        <dl className={styles.facts}>
          {pending ? null : callRow}
          {remote.allowed && !pending ? (
            <div><dt>{t('arw.customer')}</dt><dd>{t('arw.customerHidden')}<span className={styles.ddHint}>{t('arw.customerHint')}</span></dd></div>
          ) : null}
          {remote.allowed ? nowRow : null}
          {pendingRow}
          {remote.allowed ? grantedRow : null}
          {lastChange}
          {!remote.allowed && !remote.grantedAt ? <div><dt>{t('arw.changes')}</dt><dd><span className={styles.muted}>{t('arw.changesNone')}</span></dd></div> : null}
        </dl>
      )}
      {actions}
      {dialog?.kind === 'grant' ? <RemoteGrantDialog user={user} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === 'revoke' ? <RemoteRevokeDialog user={user} initialMode={dialog.mode} onClose={() => setDialog(null)} /> : null}
    </section>
  );
}
