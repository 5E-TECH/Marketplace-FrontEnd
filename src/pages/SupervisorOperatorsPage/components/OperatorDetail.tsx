import { Dropdown } from 'antd';
import { AudioLines, ChevronRight, Ellipsis, EllipsisVertical, ListChecks, Play, Power, UserRound, X } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ROLE_LABEL_KEYS } from '../../../features/auth/lib/roleLabels';
import { useOperatorsStatsQuery, useSupervisorTeamQuery } from '../../../features/staff/api/staffQueries';
import type { OperatorStatsRow } from '../../../features/staff/model/operatorTypes';
import { userCode } from '../../../features/staff/model/staffRules';
import type { TeamMember } from '../../../features/staff/model/teamTypes';
import { Avatar } from '../../../features/staff/ui/StaffBadges';
import { useCallsQuery, useQueueLeadsQuery, useQueueOperatorsQuery } from '../../../features/supervisor/api/supervisorQueries';
import { callResultOf } from '../../../features/supervisor/lib/callResult';
import { bookedUntilOf, splitQueue } from '../../../features/supervisor/lib/queueView';
import type { CallRecord, QueueLead } from '../../../features/supervisor/model/supervisorTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { groupMoneyDigits } from '../../../shared/lib/money';
import { addDays, tashkentClock, tashkentDate, tashkentDay } from '../../../shared/lib/tashkentTime';
import { useNow } from '../../../shared/lib/useNow';
import { formatAudioTime } from '../../../shared/ui/AudioPlayer/audioTime';
import { Dialog } from '../../../shared/ui/Dialog/Dialog';
import rowMenu from '../../../shared/ui/RowMenu/RowMenu.module.css';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import { countdown } from '../../SupervisorQueuePage/model/queueFormat';
import { buildNowRows, percent, type NowRow } from '../model/nowRows';
import { stateLine, stateSinceText } from '../model/operatorText';
import styles from './OperatorDetail.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];

export interface OperatorDetailProps {
  operatorId: string;
  /** Telefon: alohida sahifa (R8) — kartalar ketma-ket, «Yozuvlarini ochish» pastda yopishqoq. */
  page?: boolean;
  onClose: () => void;
  onChangeState: (row: NowRow) => void;
}

const RECENT_CALLS = 4;
const num = (value: number | null | undefined) => (value == null ? '—' : groupMoneyDigits(String(value)));
const recordingsHref = (id: string, callId?: string) => `/supervisor/recordings?operator=${encodeURIComponent(id)}${callId ? `&call=${encodeURIComponent(callId)}` : ''}`;
const bookingsHref = (id: string) => `/supervisor?tab=booked&operator=${encodeURIComponent(id)}`;

/**
 * Operator profili (nazoratchi-operatorlar.holatlar 9, 16): hozir (qo'ng'iroq, bronlar, bugungi rejalashtirilganlar),
 * bugungi va 7 kunlik ko'rsatkichlar, so'nggi qo'ng'iroqlar (tinglash — yozuvlar sahifasida, TEL-7 auditi bilan).
 * «To‘liq profil» — M2 (nazoratchi-operator-profili). Desktop/planshetda o'ng panel 480, telefonda alohida sahifa.
 */
export function OperatorDetail({ operatorId, page = false, onClose, onChangeState }: OperatorDetailProps) {
  const { t } = useTranslation();
  const now = useNow();
  const today = tashkentDate(now);
  const operators = useQueueOperatorsQuery();
  const team = useSupervisorTeamQuery();
  const todayStats = useOperatorsStatsQuery('today');
  const weekStats = useOperatorsStatsQuery('week');
  const leads = useQueueLeadsQuery();
  const calls = useCallsQuery({ tab: 'all', operatorId, from: today, to: today, page: 1, limit: RECENT_CALLS });
  const [sheet, setSheet] = useState(false);

  const members = team.data?.team ? team.data.members : null;
  const row = useMemo(
    () => (operators.data ? buildNowRows(operators.data, members, todayStats.data, now).rows.find((item) => item.id === operatorId) ?? null : null),
    [operators.data, members, todayStats.data, now, operatorId],
  );
  const member = members?.find((item) => item.user.id === operatorId) ?? null;
  const week = weekStats.data?.find((item) => item.operatorId === operatorId) ?? null;
  const items = leads.data?.items;
  const scheduled = useMemo(
    () => (items ? splitQueue(items, today).scheduled.filter((lead) => lead.operatorId === operatorId) : null),
    [items, today, operatorId],
  );
  const activityLead = row?.operator.activity?.leadId ? items?.find((lead) => lead.id === row.operator.activity?.leadId) ?? null : null;

  if (!row) {
    const loading = operators.isPending || (team.isPending && !operators.isError);
    return (
      <div className={styles.panel} data-page={page || undefined} data-testid="operator-detail">
        {page ? null : (
          <div className={styles.head}>
            <div className={styles.headText}><h2 id="so-detail-title">{loading ? '…' : t('so.d.notFound')}</h2></div>
            <CloseButton onClose={onClose} />
          </div>
        )}
        <div className={styles.body}>
          <section className={styles.section} aria-busy={loading || undefined}>
            {loading ? <><span className={styles.bone} /><span className={styles.bone} /></> : (
              <>
                {page ? <h3>{t('so.d.notFound')}</h3> : null}
                <p className={styles.muted}>{t('so.d.notFoundText')}</p>
              </>
            )}
          </section>
        </div>
      </div>
    );
  }

  const code = member?.user.code ?? userCode(operatorId);
  const role = t(ROLE_LABEL_KEYS.OPERATOR_LEAD);
  const since = stateSinceText(t, row.operator, now);
  const device = deviceLine(t, member, now);
  const stateBadge = (
    <span className={styles.stateLabel}><span className={styles.dot} data-state={row.operator.state} aria-hidden />{t(`staff.ops.state.${row.operator.state}`)}</span>
  );

  const nowSection = (
    <Section title={t('so.d.now')}>
      <dl className={styles.facts}>
        <NowFacts row={row} lead={activityLead} scheduled={scheduled} now={now} />
      </dl>
    </Section>
  );
  const sections = (
    <>
      {nowSection}
      <TodaySection stats={row.stats} loading={todayStats.isPending} now={now} />
      <WeekSection stats={week} loading={weekStats.isPending} today={today} />
      <CallsSection operatorId={operatorId} calls={calls.data?.items ?? null} total={calls.data?.total ?? null} loading={calls.isPending} failed={calls.isError && !calls.data} page={page} />
    </>
  );
  const recordingsLink = (
    <Link to={recordingsHref(operatorId)} className={styles.primary}><AudioLines aria-hidden />{t('so.d.recordings')}</Link>
  );

  if (page) {
    return (
      <div className={styles.panel} data-page data-testid="operator-detail">
        <section className={styles.headCard} aria-labelledby="so-detail-title">
          <div className={styles.headRow}>
            <Avatar name={row.name} size={48} />
            <div className={styles.headText}>
              <h2 id="so-detail-title">{row.name}</h2>
              <p className={styles.sub}>{t('so.d.head', { role, code })}</p>
            </div>
            <button type="button" className={styles.moreButton} aria-haspopup="dialog" aria-label={t('so.row.actions', { name: row.name })} title={t('so.row.actions', { name: row.name })} onClick={() => setSheet(true)}>
              <EllipsisVertical aria-hidden />
            </button>
          </div>
          <p className={styles.stateLine}>{stateBadge}{since ? <span>· {since}</span> : null}</p>
          {device ? <p className={styles.sub}>{device}</p> : null}
        </section>
        {sections}
        <p className={styles.m2Note}>
          <span className={styles.m2}>{t('nq.d.m2')}</span>
          <span>{t('so.d.m2Note')}</span>
        </p>
        <div className={styles.foot}>{recordingsLink}</div>
        {sheet ? (
          <Dialog
            open
            title={t('so.d.sheetTitle', { name: row.name })}
            description={[stateLine(t, row.operator, now), t('so.d.bookingsShort', { count: `${row.operator.activeBookings}/${row.operator.maxBookings}` })].join(' · ')}
            icon={<Ellipsis />}
            tone="neutral"
            onClose={() => setSheet(false)}
            testId="operator-actions-sheet"
          >
            <ul className={styles.sheetMenu} role="menu">
              <li role="none"><Link role="menuitem" to={bookingsHref(operatorId)}><ListChecks aria-hidden />{t('so.menu.bookings')}</Link></li>
              <li role="none">
                <button type="button" role="menuitem" aria-disabled title={t('so.d.profileHint')}>
                  <UserRound aria-hidden />{t('so.d.profile')}<span className={styles.m2}>{t('nq.d.m2')}</span>
                </button>
              </li>
              <li role="none">
                <button type="button" role="menuitem" disabled={row.operator.state === 'OFFLINE'} onClick={() => { setSheet(false); onChangeState(row); }}>
                  <Power aria-hidden />{t('so.menu.state')}
                </button>
              </li>
            </ul>
          </Dialog>
        ) : null}
      </div>
    );
  }

  return (
    <div className={styles.panel} data-testid="operator-detail">
      <div className={styles.head}>
        <div className={styles.headText}>
          <h2 id="so-detail-title">{row.name}</h2>
          <p className={styles.headMeta}>{stateBadge}<span>{[since, role, code].filter(Boolean).join(' · ')}</span></p>
          {device ? <p className={styles.sub}>{device}</p> : null}
        </div>
        <DetailMenu row={row} onChangeState={onChangeState} />
        <CloseButton onClose={onClose} />
      </div>
      <div className={styles.body}>{sections}</div>
      <div className={styles.foot}>
        <span className={styles.m2Group}>
          <button type="button" className={styles.secondary} aria-disabled title={t('so.d.profileHint')}><UserRound aria-hidden />{t('so.d.profile')}</button>
          <span className={styles.m2} title={t('so.d.profileHint')}>{t('nq.d.m2')}</span>
        </span>
        {recordingsLink}
      </div>
    </div>
  );
}

function CloseButton({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <button type="button" className={styles.iconButton} aria-label={t('nq.d.close')} title={t('nq.d.close')} onClick={onClose}>
      <X aria-hidden />
    </button>
  );
}

/** Panel sarlavhasidagi «⋯»: yozuvlar, bronlar va holatini o'zgartirish (qator menyusi bilan bir xil). */
function DetailMenu({ row, onChangeState }: { row: NowRow; onChangeState: (row: NowRow) => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const label = t('so.row.actions', { name: row.name });
  return (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      rootClassName={rowMenu.root}
      open={open}
      onOpenChange={setOpen}
      menu={{
        items: [
          { key: 'recordings', icon: <AudioLines aria-hidden />, label: t('so.menu.recordings') },
          { key: 'bookings', icon: <ListChecks aria-hidden />, label: t('so.menu.bookings') },
          { type: 'divider' },
          { key: 'state', icon: <Power aria-hidden />, label: t('so.menu.state'), disabled: row.operator.state === 'OFFLINE' },
        ],
        onClick: ({ key }) => {
          setOpen(false);
          if (key === 'recordings') void navigate(recordingsHref(row.id));
          if (key === 'bookings') void navigate(bookingsHref(row.id));
          if (key === 'state') window.setTimeout(() => onChangeState(row));
        },
      }}
    >
      <button type="button" className={styles.iconButton} aria-label={label} title={label} aria-expanded={open}>
        <Ellipsis aria-hidden />
      </button>
    </Dropdown>
  );
}

/** «Brauzer softfoni · ofis · bugun 13:15 da kirdi». */
function deviceLine(t: Translate, member: TeamMember | null, now: number): string | null {
  if (!member) return null;
  const workspace = member.softphone?.workspace;
  const login = member.user.lastLoginAt;
  const loginText = !login ? t('so.d.loginNever')
    : tashkentDate(Date.parse(login)) === tashkentDate(now) ? t('so.d.loginToday', { time: tashkentClock(Date.parse(login)) })
      : t('so.d.loginDay', { date: tashkentDay(login) });
  return [
    workspace ? t(`staff.ops.ws.${workspace}`) : null,
    workspace ? t(workspace === 'APP' ? 'so.d.remote' : 'so.d.office') : null,
    loginText,
  ].filter(Boolean).join(' · ');
}

function Section({ title, sub, action, children, last }: { title: string; sub?: string; action?: ReactNode; children: ReactNode; last?: boolean }) {
  return (
    <section className={styles.section} data-last={last || undefined}>
      <div className={styles.sectionHead}>
        <div>
          <h3>{title}</h3>
          {sub ? <p>{sub}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Tile({ label, value, sub, muted }: { label: string; value: ReactNode; sub?: ReactNode; muted?: boolean }) {
  return (
    <div className={styles.tile}>
      <span>{label}</span>
      <span data-muted={muted || undefined}>{value}</span>
      {sub ? <span>{sub}</span> : null}
    </div>
  );
}

/** «Hozir»: onlayn — qo'ng'iroq (bosqich, lid, mijoz, bron qolgan vaqt), aks holda — holat; bronlar; rejalashtirilganlar. */
function NowFacts({ row, lead, scheduled, now }: { row: NowRow; lead: QueueLead | null; scheduled: readonly QueueLead[] | null; now: number }) {
  const { t } = useTranslation();
  const { operator } = row;
  const { activity } = operator;
  let first: ReactNode;
  if (operator.state !== 'ONLINE') {
    first = <div><dt>{t('so.d.state')}</dt><dd>{stateLine(t, operator, now)}</dd></div>;
  } else {
    const since = activity?.since ? Date.parse(activity.since) : Number.NaN;
    const label = !activity || activity.kind === 'IDLE' ? t('so.idle')
      : activity.kind === 'IN_CALL' && !Number.isNaN(since) ? t('nq.activity.IN_CALL_TIME', { time: countdown(now - since) })
        : t(`nq.activity.${activity.kind}`);
    const leadId = activity && activity.kind !== 'IDLE' ? activity.leadId : null;
    first = (
      <div>
        <dt>{t('so.d.call')}</dt>
        <dd>
          {label}
          {leadId ? <> · <Link to={`/supervisor?tab=booked&lead=${encodeURIComponent(leadId)}`} className={styles.leadLink}>{leadNumber(leadId)}</Link></> : null}
          {lead ? ` · ${lead.customerName}` : null}
          {lead ? <small>{[lead.productName, lead.status === 'BOOKED' ? t('so.d.bookedLeft', { time: countdown(bookedUntilOf(lead) - now) }) : null].filter(Boolean).join(' · ')}</small> : null}
        </dd>
      </div>
    );
  }
  const count = scheduled ? scheduled.length : operator.scheduledCalls;
  return (
    <>
      {first}
      <div><dt>{t('so.d.bookings')}</dt><dd>{`${operator.activeBookings}/${operator.maxBookings}`}</dd></div>
      <div>
        <dt>{t('so.d.scheduled')}</dt>
        <dd>
          {count ? t('so.d.count', { count }) : t('so.scheduledNone')}
          {(scheduled ?? []).map((item) => (
            <small key={item.id}>{[item.callbackAt ? tashkentClock(Date.parse(item.callbackAt)) : null, leadNumber(item.id), item.customerName].filter(Boolean).join(' · ')}</small>
          ))}
        </dd>
      </div>
    </>
  );
}

function TodaySection({ stats, loading, now }: { stats: OperatorStatsRow | null; loading: boolean; now: number }) {
  const { t } = useTranslation();
  const approve = percent(stats?.confirmed, stats?.valid);
  const answered = stats?.answered;
  return (
    <Section title={t('so.d.today', { time: tashkentClock(now) })}>
      <div className={styles.tiles} aria-busy={loading || undefined}>
        <Tile label={t('so.d.attempts')} value={num(stats?.attempts)} muted={!stats} sub={stats && answered != null ? t('so.d.attemptsSub', { answered, missed: Math.max(0, stats.attempts - answered) }) : null} />
        <Tile label={t('so.d.confirmed')} value={num(stats?.confirmed)} muted={!stats} sub={stats ? t('so.d.confirmedSub') : null} />
        <Tile label={t('so.d.approve')} value={approve === null ? '—' : `${approve}%`} muted={approve === null} sub={stats && stats.valid ? t('so.d.approveSub', { part: num(stats.confirmed), whole: num(stats.valid) }) : null} />
        <Tile label={t('so.d.firstCall')} value={stats?.firstCallMedianMinutes == null ? '—' : t('so.d.minutes', { count: stats.firstCallMedianMinutes })} muted={stats?.firstCallMedianMinutes == null} sub={t('so.d.median')} />
        <Tile label={t('so.d.upsell')} value="—" muted sub={t('so.d.later')} />
        <Tile label={t('so.d.bonus')} value="—" muted sub={t('so.d.later')} />
      </div>
    </Section>
  );
}

function WeekSection({ stats, loading, today }: { stats: OperatorStatsRow | null; loading: boolean; today: string }) {
  const { t } = useTranslation();
  const approve = percent(stats?.confirmed, stats?.valid);
  const sold = percent(stats?.sold, stats?.shipped);
  const day = (iso: string) => tashkentDay(Date.parse(`${iso}T12:00:00Z`)).slice(0, 5);
  return (
    <Section title={t('so.d.week')} sub={t('so.d.weekSub')}>
      <div className={styles.tiles} data-count="3" aria-busy={loading || undefined}>
        <Tile label={t('so.d.attempts')} value={num(stats?.attempts)} muted={!stats} sub={`${day(addDays(today, -6))}–${day(today)}`} />
        <Tile label={t('so.d.approve')} value={approve === null ? '—' : `${approve}%`} muted={approve === null} sub={stats && stats.valid ? t('so.ratio', { part: num(stats.confirmed), whole: num(stats.valid) }) : null} />
        <Tile label={t('so.d.sold')} value={sold === null ? '—' : `${sold}%`} muted={sold === null} sub={stats?.shipped ? t('so.d.soldSub', { part: num(stats.sold), whole: num(stats.shipped) }) : null} />
      </div>
    </Section>
  );
}

/** So'nggi qo'ng'iroqlar (bugun): vaqt, lid · mijoz, urinish va davomiylik, natija; tinglash — yozuvlar sahifasida. */
function CallsSection({ operatorId, calls, total, loading, failed, page }: { operatorId: string; calls: readonly CallRecord[] | null; total: number | null; loading: boolean; failed: boolean; page: boolean }) {
  const { t } = useTranslation();
  const all = total ? (
    <Link to={recordingsHref(operatorId)} className={styles.allLink} data-testid="operator-calls-all">
      {t('so.d.callsAll', { count: num(total) })}
      <ChevronRight aria-hidden />
    </Link>
  ) : null;
  let body: ReactNode;
  if (loading) body = <><span className={styles.bone} /><span className={styles.bone} /></>;
  else if (failed) body = <p className={styles.muted}>{t('so.d.callsError')}</p>;
  else if (!calls?.length) body = <p className={styles.muted}>{t('so.d.callsEmpty')}</p>;
  else {
    body = (
      <ul className={styles.calls}>
        {calls.map((call) => <CallItem key={call.id} call={call} operatorId={operatorId} page={page} />)}
      </ul>
    );
  }
  return (
    <Section title={t('so.d.calls')} action={page ? null : all} last>
      {body}
      {page && all ? <div className={styles.allRow}>{all}</div> : null}
    </Section>
  );
}

function CallItem({ call, operatorId, page }: { call: CallRecord; operatorId: string; page: boolean }) {
  const { t } = useTranslation();
  const time = tashkentClock(Date.parse(call.requestedAt));
  const id = leadNumber(call.leadId);
  const result = callResultOf(call.outcome);
  const live = call.recording === 'LIVE';
  const meta = [
    call.attemptNumber ? t('so.d.attemptN', { number: call.attemptNumber }) : null,
    live ? t('so.d.live') : call.answeredAt ? null : t('so.d.noAnswer'),
    call.durationSeconds ? formatAudioTime(call.durationSeconds) : null,
  ].filter(Boolean);
  const chip = result ? <StatusBadge family="lead" code={result} /> : null;
  const listen = call.recording === 'READY' ? (
    <Link to={recordingsHref(operatorId, call.id)} className={styles.playButton} aria-label={t('so.d.listen', { id, time })} title={t('so.d.listen', { id, time })}>
      <Play aria-hidden />
    </Link>
  ) : <span className={styles.playSpacer} aria-hidden />;
  if (page) {
    return (
      <li data-testid="operator-call">
        <span className={styles.callMain}>
          <span className={styles.callTop}><strong>{`${time} · ${id}`}</strong>{chip}</span>
          <span className={styles.callMeta}>{[call.customerName, ...meta].join(' · ')}</span>
        </span>
        {listen}
      </li>
    );
  }
  return (
    <li data-testid="operator-call">
      <span className={styles.callTime}>{time}</span>
      <span className={styles.callMain}>
        <strong>{`${id} · ${call.customerName}`}</strong>
        <span className={styles.callMeta}>{meta.join(' · ') || '—'}</span>
      </span>
      {chip}
      {listen}
    </li>
  );
}
