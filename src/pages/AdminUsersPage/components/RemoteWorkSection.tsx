import { ChevronRight, CircleCheck, CircleOff, Power, Smartphone } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useOperatorPhoneQuery, useOperatorRemoteAccessQuery } from '../../../features/staff/api/staffQueries';
import { accountStatus } from '../../../features/staff/model/staffRules';
import type { UserAccount } from '../../../features/staff/model/staffTypes';
import { RemoteGrantDialog, RemoteRevokeDialog } from '../../../features/staff/ui/RemoteWorkDialogs';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatUzPhone } from '../../../shared/lib/phone';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import styles from './StaffCard.module.css';

/**
 * Xodim kartasidagi «Masofadan ishlash» bo'limi (admin-operator-ruxsat): o'chiq (yangi yoki o'chirilgan), yoqilgan,
 * bloklangan. Holat — BE-78 `GET /admin/operators/{id}/remote-access`; qo'ng'iroq raqami — «Qo'ng'iroq telefoni» dagi
 * MOBILE raqam (`mobileReady`). Kim va qachon yoqqani, telefondagi faollik serverda yo'q — audit jurnaliga havola.
 */
export function RemoteWorkSection({ user }: { user: UserAccount }) {
  const { t } = useTranslation();
  const query = useOperatorRemoteAccessQuery(user.id);
  const phoneQuery = useOperatorPhoneQuery(user.id);
  const [dialog, setDialog] = useState<'grant' | 'revoke' | null>(null);
  const titleId = `staff-card-${user.code}-remote`;

  const head = (badge: ReactNode) => (
    <div className={styles.sectionHead}>
      <div><h3 id={titleId}>{t('arw.title')}</h3></div>
      {badge}
    </div>
  );

  if (query.isPending) {
    return (
      <section className={styles.section} aria-labelledby={titleId} aria-busy="true" data-testid="staff-remote">
        {head(null)}
        <p className={styles.muted} role="status">{t('staff.card.loading')}</p>
      </section>
    );
  }
  // Holat olinmadi — soxta «o'chiq» ko'rsatilmaydi, tugmalar yo'q.
  if (query.isError) {
    return (
      <section className={styles.section} aria-labelledby={titleId} data-testid="staff-remote" data-state="error">
        {head(null)}
        <LoadError error={query.error} onRetry={() => void query.refetch()} variant="row" />
      </section>
    );
  }

  const access = query.data;
  const allowed = access.allowed;
  const blocked = user.isBlocked;
  const mobile = phoneQuery.data?.kind === 'MOBILE' ? phoneQuery.data.value : null;

  const badge = allowed
    ? <Badge tone="success" icon={CircleCheck} testId="remote-badge">{t('arw.badge.on')}</Badge>
    : <Badge tone="neutral" icon={CircleOff} testId="remote-badge">{t('arw.badge.off')}</Badge>;

  let text: string;
  if (blocked && !allowed) text = t('arw.text.blocked');
  else if (allowed) text = t('arw.text.on');
  else if (accountStatus(user) === 'NEVER_LOGGED_IN') text = t('arw.text.new');
  else text = t('arw.text.off');

  const callRow = (
    <div data-testid="staff-remote-call">
      <dt>{t('arw.call.label')}</dt>
      <dd>
        {access.mobileReady ? (mobile ? formatUzPhone(mobile) : '—') : <span className={styles.danger}>{t('arw.call.none')}</span>}
        <span className={styles.ddHint}>{t(access.mobileReady ? (allowed ? 'arw.call.onHint' : 'arw.call.offHint') : 'arw.call.noneHint')}</span>
      </dd>
    </div>
  );

  const auditLink = <Link to="/admin/audit-logs" className={styles.link}>{t('staff.card.auditLink')}<ChevronRight aria-hidden /></Link>;
  let actions: ReactNode;
  if (allowed) {
    actions = (
      <div className={styles.row}>
        <button type="button" className={styles.secondary} aria-haspopup="dialog" onClick={() => setDialog('revoke')}><Power aria-hidden />{t('arw.revoke.confirm')}</button>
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
        <button type="button" className={styles.secondary} aria-haspopup="dialog" onClick={() => setDialog('grant')}><Smartphone aria-hidden />{t('arw.grant.confirm')}</button>
        {auditLink}
      </div>
    );
  }

  return (
    <section className={styles.section} aria-labelledby={titleId} data-testid="staff-remote" data-state={allowed ? 'on' : 'off'}>
      {head(badge)}
      <p className={styles.muted}>{text}</p>
      {blocked && !allowed ? null : (
        <dl className={styles.facts}>
          {callRow}
          {allowed ? (
            <div><dt>{t('arw.customer')}</dt><dd>{t('arw.customerHidden')}<span className={styles.ddHint}>{t('arw.customerHint')}</span></dd></div>
          ) : null}
        </dl>
      )}
      {actions}
      {dialog === 'grant' ? <RemoteGrantDialog user={user} callPhone={mobile} mobileReady={access.mobileReady} onClose={() => setDialog(null)} /> : null}
      {dialog === 'revoke' ? <RemoteRevokeDialog user={user} onClose={() => setDialog(null)} /> : null}
    </section>
  );
}
