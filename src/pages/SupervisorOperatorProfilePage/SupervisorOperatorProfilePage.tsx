import { AudioLines } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useOperatorPeriodStatsQuery, useOperatorProfileQuery } from '../../features/operatorProfile/api/operatorProfileQueries';
import { fullDay, isSparse, periodRange, teamFromStatsRows, todayFromStatsRow } from '../../features/operatorProfile/lib/profileView';
import type { ProfilePeriod } from '../../features/operatorProfile/model/operatorProfileTypes';
import { useOperatorsStatsQuery, useSupervisorTeamQuery } from '../../features/staff/api/staffQueries';
import { displayName } from '../../features/staff/lib/staffFormat';
import { userCode } from '../../features/staff/model/staffRules';
import { useCallsQuery, useQueueLeadsQuery, useQueueOperatorsQuery } from '../../features/supervisor/api/supervisorQueries';
import { splitQueue } from '../../features/supervisor/lib/queueView';
import type { CallRecord, QueueOperator } from '../../features/supervisor/model/supervisorTypes';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { shortPersonName } from '../../shared/lib/personName';
import { tashkentClock, tashkentDate } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { useNow } from '../../shared/lib/useNow';
import { usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import { StateDialog } from '../SupervisorOperatorsPage/components/StateDialog';
import { stateLine } from '../SupervisorOperatorsPage/model/operatorText';
import { DisputeDialog } from '../SupervisorRecordingsPage/components/DisputeDialog';
import type { CallView } from '../SupervisorRecordingsPage/model/callView';
import { BonusRequestDialog } from './components/BonusRequestDialog';
import { CallsSection } from './components/CallsSection';
import { ListenDialog } from './components/ListenDialog';
import { OutcomeSection } from './components/OutcomeSection';
import { ProfileCard } from './components/ProfileCard';
import { ProfileMenu } from './components/ProfileMenu';
import { BonusSection, QualitySection } from './components/SideSections';
import { SparseSection } from './components/SparseSection';
import { TodaySection } from './components/TodaySection';
import { WeekSection } from './components/WeekSection';
import styles from './SupervisorOperatorProfilePage.module.css';

const RECENT_CALLS = 4;
/** Navbat qoidasi (BE QUEUE_RULES.maxNewBookings): jonli holati kelmagan operatorga ham «0/5». */
const MAX_BOOKINGS = 5;

type OpenDialog =
  | { kind: 'state' }
  | { kind: 'bonus' }
  | { kind: 'listen'; call: CallRecord }
  | { kind: 'dispute'; view: CallView };

const recordingsHref = (id: string) => `/supervisor/recordings?operator=${encodeURIComponent(id)}`;

/**
 * Operator profili (FE-21, nazoratchi-operator-profili; «Operatorlar» ichki sahifasi): kim va hozir nima qilyapti
 * (queue-summary, `/supervisor/team`), «Bugun», tasdiqlaganlari qanday yakunlandi (rad foizi, TZ 7), so'nggi
 * qo'ng'iroqlar (`GET /calls?operatorId=`), sifat, bonus va 7 kunlik jadval. Profil va davr statistikasi — taklif
 * endpointlar (docs/api-taklif/fe-21-operator-profili.md): 404 bo'lsa bloklar «—» bilan qoladi.
 */
export default function SupervisorOperatorProfilePage() {
  const { t } = useTranslation();
  const { operatorId = '' } = useParams();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const now = useNow();
  const today = tashkentDate(now);
  const operators = useQueueOperatorsQuery();
  const team = useSupervisorTeamQuery();
  const profile = useOperatorProfileQuery(operatorId);
  const leads = useQueueLeadsQuery();
  const calls = useCallsQuery({ tab: 'all', operatorId, from: today, to: today, page: 1, limit: RECENT_CALLS });
  const [period, setPeriod] = useState<ProfilePeriod>('last7');
  const ranges = useMemo(() => ({ last7: periodRange('last7', today), prev7: periodRange('prev7', today) }), [today]);
  const lastWeek = useOperatorPeriodStatsQuery(operatorId, ranges.last7);
  const selectedWeek = useOperatorPeriodStatsQuery(operatorId, ranges[period]);
  const p = profile.data ?? null;
  // Zaxira: profil taklifi bugungi ko'rsatkichlarni bermasa — `/supervisor/metrics` operator kesimi (BE-55).
  const fallback = useOperatorsStatsQuery('today', 'supervisor', !profile.isPending && !p?.today);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);

  const live = operators.data?.find((item) => item.operatorId === operatorId) ?? null;
  const member = team.data?.members.find((item) => item.user.id === operatorId && item.user.role === 'OPERATOR_LEAD') ?? null;
  const name = live?.name ?? (p ? shortPersonName(p.name) : null) ?? (member ? shortPersonName(displayName(member.user)) : null);
  const items = leads.data?.items;
  const scheduled = useMemo(() => (items ? splitQueue(items, today).scheduled.filter((lead) => lead.operatorId === operatorId) : null), [items, today, operatorId]);

  const resolving = operators.isPending || team.isPending || profile.isPending;
  const missing = !name && !resolving && !profile.isError;
  usePageTitle(name ?? (missing ? t('so.d.notFound') : null));

  if (!name) {
    const loading = resolving;
    if (!missing) {
      return (
        <div className={styles.page} data-phone={phone || undefined} data-testid="operator-profile" data-state={loading ? 'loading' : 'error'}>
          <TodaySection status={loading ? 'loading' : 'error'} today={null} team={null} date={fullDay(today)} time={tashkentClock(now)} sparse={false} phone={phone} onRetry={() => void profile.refetch()} />
        </div>
      );
    }
    return (
      <div className={styles.page} data-testid="operator-profile" data-state="not-found">
        <section className={styles.card} aria-labelledby="opr-missing">
          <div className={styles.empty}>
            <h3 id="opr-missing">{t('so.d.notFound')}</h3>
            <p>{t('so.d.notFoundText')}</p>
            <div><Link to="/supervisor/operators" className={styles.secondary}>{t('opr.notFoundBack')}</Link></div>
          </div>
        </section>
      </div>
    );
  }

  const operator: QueueOperator = live ?? { operatorId, name, state: 'OFFLINE', since: null, activeBookings: 0, maxBookings: MAX_BOOKINGS, scheduledCalls: 0, activity: null };
  const code = p?.code ?? member?.user.code ?? userCode(operatorId);
  const workspace = p?.softphone?.workspace ?? member?.softphone?.workspace ?? null;
  const softphone = p?.softphone?.account ?? member?.softphone?.account ?? null;
  // queue-summary da faqat holat qatori bor operatorlar — u yerda bo'lsa, demak kirgan.
  const neverLoggedIn = !live && (p ? p.lastLoginAt === null : member?.user.lastLoginAt === null);
  const createdAt = p?.createdAt ?? member?.user.createdAt ?? null;
  const todayStats = p?.today ?? todayFromStatsRow(fallback.data?.find((row) => row.operatorId === operatorId));
  const teamToday = p?.team ?? teamFromStatsRows(fallback.data);
  const sparse = isSparse({
    neverLoggedIn,
    todayAttempts: todayStats?.attempts ?? null,
    periodAttempts: lastWeek.data?.total.attempts ?? null,
    callsTotal: calls.data?.total ?? null,
  });
  const activityLead = operator.activity?.leadId ? items?.find((lead) => lead.id === operator.activity?.leadId) ?? null : null;
  const incident = p?.openIncident ?? null;
  const request = p?.bonus.request ?? null;
  const asOf = p?.generatedAt ? Date.parse(p.generatedAt) : profile.dataUpdatedAt || fallback.dataUpdatedAt || now;
  const todayStatus = profile.isPending || (!p?.today && fallback.isPending && fallback.fetchStatus !== 'idle') ? 'loading'
    : profile.isError && !todayStats ? 'error' : 'ready';
  let bonusBlocked: string | null = null;
  if (!incident) bonusBlocked = t('opr.menu.bonusNoIncident');
  else if (request?.status === 'PENDING') bonusBlocked = t('opr.menu.bonusPending');

  const menu = (
    <ProfileMenu
      name={name}
      phone={phone}
      summary={[stateLine(t, operator, now), t('so.d.bookingsShort', { count: `${operator.activeBookings}/${operator.maxBookings}` })].join(' · ')}
      recordingsHref={recordingsHref(operatorId)}
      stateDisabled={operator.state === 'OFFLINE'}
      bonusBlocked={bonusBlocked}
      onState={() => setDialog({ kind: 'state' })}
      onBonus={() => setDialog({ kind: 'bonus' })}
    />
  );
  const todaySection = (
    <TodaySection
      status={todayStatus}
      today={todayStats}
      team={teamToday}
      date={fullDay(today)}
      time={tashkentClock(asOf)}
      sparse={sparse}
      phone={phone}
      onRetry={() => void profile.refetch()}
    />
  );
  const outcome = <OutcomeSection stats={lastWeek.data ?? null} range={ranges.last7} phone={phone} />;
  const callsSection = (
    <CallsSection
      calls={calls.data?.items ?? null}
      total={calls.data?.total ?? null}
      loading={calls.isPending}
      failed={calls.isError && !calls.data}
      phone={phone}
      recordingsHref={recordingsHref(operatorId)}
      onListen={(call) => setDialog({ kind: 'listen', call })}
    />
  );
  const week = (
    <WeekSection
      name={name}
      stats={selectedWeek.data ?? null}
      loading={selectedWeek.isFetching}
      period={period}
      onPeriod={setPeriod}
      ranges={ranges}
      today={today}
      time={tashkentClock(asOf)}
      phone={phone}
    />
  );
  const quality = <QualitySection />;
  const bonus = <BonusSection amount={todayStats?.bonusAmount ?? null} revoked={p?.bonus.revoked ?? null} request={request} />;

  let body: ReactNode;
  if (sparse) body = <SparseSection name={name} />;
  else if (phone) body = <>{outcome}{week}{callsSection}{quality}{bonus}</>;
  else {
    body = (
      <>
        <div className={styles.columns}>
          <div className={styles.column} data-col="left">{outcome}{callsSection}</div>
          <div className={styles.column} data-col="right" data-order="side">{quality}{bonus}</div>
        </div>
        {week}
      </>
    );
  }

  return (
    <div className={styles.page} data-phone={phone || undefined} data-testid="operator-profile" data-state={sparse ? 'sparse' : 'ready'}>
      <ProfileCard
        name={name}
        operator={operator}
        code={code}
        workspace={workspace}
        neverLoggedIn={neverLoggedIn}
        createdAt={createdAt}
        softphone={softphone}
        incident={incident}
        activityLead={activityLead}
        scheduled={scheduled}
        sparse={sparse}
        phone={phone}
        now={now}
        menu={menu}
        recordingsHref={recordingsHref(operatorId)}
      />
      {todaySection}
      {body}
      {phone && !sparse ? (
        <div className={styles.foot}>
          <Link to={recordingsHref(operatorId)} className={styles.primary}><AudioLines aria-hidden />{t('so.menu.recordings')}</Link>
        </div>
      ) : null}

      {dialog?.kind === 'state' ? <StateDialog row={{ id: operatorId, name, operator, stats: null }} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === 'bonus' && incident ? <BonusRequestDialog operatorId={operatorId} name={name} code={code} incident={incident} onClose={() => setDialog(null)} /> : null}
      {dialog?.kind === 'listen' ? (
        <ListenDialog call={dialog.call} operatorName={name} onClose={() => setDialog(null)} onDispute={(view) => setDialog({ kind: 'dispute', view })} />
      ) : null}
      {dialog?.kind === 'dispute' ? <DisputeDialog view={dialog.view} card={null} onClose={() => setDialog(null)} /> : null}
    </div>
  );
}
