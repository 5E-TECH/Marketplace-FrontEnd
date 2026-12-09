import { AudioLines, CircleDot, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ROLE_LABEL_KEYS } from '../../../features/auth/lib/roleLabels';
import { fullDay } from '../../../features/operatorProfile/lib/profileView';
import type { OpenIncident, ProfileWorkspace } from '../../../features/operatorProfile/model/operatorProfileTypes';
import { bookedUntilOf } from '../../../features/supervisor/lib/queueView';
import type { QueueLead, QueueOperator } from '../../../features/supervisor/model/supervisorTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { initials } from '../../../shared/lib/initials';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { countdown } from '../../SupervisorQueuePage/model/queueFormat';
import { stateLine, stateSinceText } from '../../SupervisorOperatorsPage/model/operatorText';
import styles from '../SupervisorOperatorProfilePage.module.css';

export interface ProfileCardProps {
  name: string;
  operator: QueueOperator;
  code: string;
  workspace: ProfileWorkspace | null;
  /** Hali kirmagan («Ma’lumot kam»): holat o'rnida belgi, amallar va «Hozir» qatori yo'q. */
  neverLoggedIn: boolean;
  createdAt: string | null;
  softphone: string | null;
  incident: OpenIncident | null;
  activityLead: QueueLead | null;
  scheduled: readonly QueueLead[] | null;
  sparse: boolean;
  phone: boolean;
  now: number;
  /** ⋯ tugmasi (desktop — menyu, telefon — varaq). */
  menu: ReactNode;
  recordingsHref: string;
}

const atText = (value: string) => {
  const at = Date.parse(value);
  return { date: fullDay(tashkentDate(at)), time: tashkentClock(at) };
};

/**
 * Profil kartasi (nazoratchi-operator-profili): avatar, ism, holat va qachondan, rol · kod, softfon va ish joyi;
 * «Qo‘ng‘iroq yozuvlari» va ⋯; soxta tasdiq hodisasi izohi; «Hozir», «Bronlar», «Rejalashtirilgan, bugun».
 */
export function ProfileCard(props: ProfileCardProps) {
  const { t } = useTranslation();
  const { name, operator, code, workspace, neverLoggedIn, createdAt, softphone, incident, sparse, phone, now, menu, recordingsHref } = props;
  const role = t(ROLE_LABEL_KEYS.OPERATOR_LEAD);
  const since = stateSinceText(t, operator, now);
  const state = (
    <span className={styles.state}><span className={styles.dot} data-state={operator.state} aria-hidden />{t(`staff.ops.state.${operator.state}`)}</span>
  );
  const notLogged = <Badge tone="info" icon={CircleDot}>{t('opr.neverLogged')}</Badge>;
  const added = createdAt ? t('opr.added', atText(createdAt)) : null;

  const note = incident ? (
    <div className={styles.incident} role="note" data-testid="profile-incident">
      <TriangleAlert aria-hidden />
      <div className={styles.incidentText}>
        <p>{t('opr.incident.title')}</p>
        <p>{t('opr.incident.text', atText(incident.openedAt))}</p>
        {/* [savol 16]: Firibgarlik markazi faqat admin uchun — nazoratchiga havola ochilmaydi. */}
        <div><button type="button" className={styles.textButton} aria-disabled title={t('opr.incident.adminOnly')}>{t('opr.incident.open')}</button></div>
      </div>
    </div>
  ) : null;

  if (phone) {
    return (
      <section className={`${styles.card} ${styles.profile}`} aria-label={t('opr.profileLabel', { name })} data-order="profile" data-testid="profile-card">
        <div className={styles.phoneTop}>
          <span className={styles.avatar} aria-hidden>{initials(name)}</span>
          <div className={styles.phoneWho}>
            <span className={styles.phoneState}>{neverLoggedIn ? notLogged : <>{state}{since ? <span>{since}</span> : null}</>}</span>
            <span className={styles.phoneCode}>{`${role} · ${code}`}</span>
          </div>
          {sparse ? null : menu}
        </div>
        {note}
        {sparse ? null : (
          <dl className={styles.phoneFacts}>
            <NowFact {...props} />
            <div><dt>{t('so.d.bookings')}</dt><dd>{`${operator.activeBookings}/${operator.maxBookings}`}</dd></div>
            <ScheduledFact {...props} />
          </dl>
        )}
      </section>
    );
  }

  return (
    <section className={`${styles.card} ${styles.profile}`} aria-label={t('opr.profileLabel', { name })} data-order="profile" data-testid="profile-card">
      <div className={styles.profileTop}>
        <div className={styles.who}>
          <span className={styles.avatar} aria-hidden>{initials(name)}</span>
          <div className={styles.whoText}>
            <span className={styles.name}>{name}</span>
            <span className={styles.meta}>
              {neverLoggedIn ? (
                <>
                  {notLogged}
                  <span>{[added, role, code, softphone ? t('opr.softphone', { account: softphone }) : null].filter(Boolean).join(' · ')}</span>
                </>
              ) : (
                <>
                  {state}
                  {since ? <span>{since}</span> : null}
                  <span>{`· ${role} · ${code}`}</span>
                  {workspace ? <span>{`· ${t(`staff.ops.ws.${workspace}`)} · ${t(workspace === 'APP' ? 'so.d.remote' : 'so.d.office')}`}</span> : null}
                </>
              )}
            </span>
          </div>
        </div>
        {sparse ? null : (
          <div className={styles.actions}>
            <Link to={recordingsHref} className={styles.secondary}><AudioLines aria-hidden />{t('so.menu.recordings')}</Link>
            {menu}
          </div>
        )}
      </div>
      {note}
      {sparse ? null : (
        <div className={styles.factsRow}>
          <dl className={styles.facts}>
            <NowFact {...props} />
            <div>
              <dt>{t('so.d.bookings')}</dt>
              <dd>{`${operator.activeBookings}/${operator.maxBookings}`}<small>{t('opr.bookingsMax', { count: operator.maxBookings })}</small></dd>
            </div>
            <ScheduledFact {...props} />
          </dl>
        </div>
      )}
    </section>
  );
}

/** «Hozir»: onlayn — faollik, lid (havola) va mijoz, ostida mahsulot va bron qolgan vaqt; aks holda — holat. */
function NowFact({ operator, activityLead: lead, now }: ProfileCardProps) {
  const { t } = useTranslation();
  const { activity } = operator;
  if (operator.state !== 'ONLINE') return <div><dt>{t('so.d.now')}</dt><dd>{stateLine(t, operator, now)}</dd></div>;
  const since = activity?.since ? Date.parse(activity.since) : Number.NaN;
  const label = !activity || activity.kind === 'IDLE' ? t('so.idle')
    : activity.kind === 'IN_CALL' && !Number.isNaN(since) ? t('nq.activity.IN_CALL_TIME', { time: countdown(now - since) })
      : t(`nq.activity.${activity.kind}`);
  const leadId = activity && activity.kind !== 'IDLE' ? activity.leadId : null;
  const small = lead ? [lead.productName, lead.status === 'BOOKED' ? t('so.d.bookedLeft', { time: countdown(bookedUntilOf(lead) - now) }) : null].filter(Boolean).join(' · ') : null;
  return (
    <div>
      <dt>{t('so.d.now')}</dt>
      <dd>
        {label}
        {leadId ? <> · <Link to={`/supervisor?tab=booked&lead=${encodeURIComponent(leadId)}`} className={styles.leadLink}>{leadNumber(leadId)}</Link></> : null}
        {lead ? ` · ${lead.customerName}` : null}
        {small ? <small>{small}</small> : null}
      </dd>
    </div>
  );
}

/** «Rejalashtirilgan, bugun»: desktop — soni va ro'yxat; telefon — «3 ta · keyingisi 15:00». */
function ScheduledFact({ operator, scheduled, phone }: ProfileCardProps) {
  const { t } = useTranslation();
  const count = scheduled ? scheduled.length : operator.scheduledCalls;
  const clock = (lead: QueueLead) => (lead.callbackAt ? tashkentClock(Date.parse(lead.callbackAt)) : null);
  if (phone) {
    const next = scheduled?.[0] ? clock(scheduled[0]) : null;
    return (
      <div>
        <dt>{t('so.d.scheduled')}</dt>
        <dd>{!count ? t('so.scheduledNone') : next ? t('opr.scheduledNext', { count, time: next }) : t('so.d.count', { count })}</dd>
      </div>
    );
  }
  return (
    <div>
      <dt>{t('so.d.scheduled')}</dt>
      <dd>
        {count ? t('so.d.count', { count }) : t('so.scheduledNone')}
        {(scheduled ?? []).map((lead) => <small key={lead.id}>{[clock(lead), leadNumber(lead.id), lead.customerName].filter(Boolean).join(' · ')}</small>)}
      </dd>
    </div>
  );
}
