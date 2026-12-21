import { App, Dropdown } from 'antd';
import { AudioLines, Ban, ChevronRight, Ellipsis, ListChecks, MoonStar, Power, TriangleAlert, UserRound } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAppSelector } from '../../../app/store/hooks';
import { selectAuthUser } from '../../../features/auth/model/authSlice';
import { useOperatorsStatsQuery, useSupervisorTeamQuery } from '../../../features/staff/api/staffQueries';
import type { StatsPeriod } from '../../../features/staff/model/operatorTypes';
import { Avatar } from '../../../features/staff/ui/StaffBadges';
import { useQueueLeadsQuery, useQueueOperatorsQuery } from '../../../features/supervisor/api/supervisorQueries';
import { oldestNewLead, splitQueue, waitingMinutes } from '../../../features/supervisor/lib/queueView';
import { rich } from '../../../shared/i18n/richText';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMinutes } from '../../../shared/lib/duration';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { groupMoneyDigits } from '../../../shared/lib/money';
import { addDays, tashkentClock, tashkentDate, tashkentDay } from '../../../shared/lib/tashkentTime';
import { useNow } from '../../../shared/lib/useNow';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import rowMenu from '../../../shared/ui/RowMenu/RowMenu.module.css';
import { countdown, minutesSince } from '../../SupervisorQueuePage/model/queueFormat';
import { consumeOwnStateChange, useChangedOperators, type StateChange } from '../model/liveStates';
import { stateSinceText } from '../model/operatorText';
import {
  ACTIVITY_GROUPS, activityGroup, buildNowRows, matchesNowFilter, NOW_FILTERS, nowCounts, parseNowFilter, percent, sinceToday, teamTotals,
  WORK_END_HOUR, WORK_START_HOUR, type NowCounts, type NowFilter, type NowRow,
} from '../model/nowRows';
import styles from './NowTab.module.css';

export type NowLayout = 'desktop' | 'tablet' | 'phone';
type Translate = ReturnType<typeof useTranslation>['t'];
export type NowAction = 'profile' | 'recordings' | 'bookings' | 'state';

interface NowTabProps {
  layout: NowLayout;
  /** Operator profili (o'ng panel yoki telefonda sahifa) — `?operator=`. */
  onOpen: (row: NowRow) => void;
  /** «Holatini o‘zgartirish» [savol 62]. */
  onChangeState: (row: NowRow) => void;
}

const SKELETON = [0, 1, 2, 3];
const BONE_WIDTHS = [120, 72, 64, 64, 40, 40, 40];
const num = (value: number | null | undefined) => (value == null ? '—' : groupMoneyDigits(String(value)));

/**
 * Operatorlar «Hozir» (nazoratchi-operatorlar, FE-11): holatlar (onlayn / tanaffus / oflayn), hozir nima qilyapti va bo'sh
 * operatorlar, ro'yxat — holat, hozirgi lid, bronlar va «Bugun» / «Oxirgi 7 kun» ko'rsatkichlari. Har 5 soniyada
 * yangilanadi (TC2: operator tanaffusga chiqdi — panelda 5 s ichida, qatori ko'k fonda).
 */
export function NowTab({ layout, onOpen, onChangeState }: NowTabProps) {
  const now = useNow();
  const [params, setParams] = useSearchParams();
  const filter = parseNowFilter(params.get('state'));
  const period: StatsPeriod = params.get('period') === 'week' ? 'week' : 'today';
  const operatorsQuery = useQueueOperatorsQuery();
  const team = useSupervisorTeamQuery();
  const stats = useOperatorsStatsQuery(period, 'supervisor');
  const leadsQuery = useQueueLeadsQuery();

  const selfId = useAppSelector(selectAuthUser)?.id;
  const operatorsData = operatorsQuery.data;
  // FE-32: nazoratchi o'z ish joyida lid olsa, backend uni ham `queue-summary` ga qo'shadi — operatorlar ro'yxati va jamoa
  // jamisiga kirmaydi: natijalari alohida (ish joyidagi «Bugun — siz», admin hisobotida «Nazoratchilar»).
  const operators = useMemo(() => operatorsData?.filter((item) => String(item.operatorId) !== String(selfId)) ?? null, [operatorsData, selfId]);
  const members = team.data?.team ? team.data.members : null;
  const live = useChangedOperators(operators, now);
  const { isChanged } = live;
  const built = operators ? buildNowRows(operators, members, stats.data, now, live.before) : null;
  const rows = built?.rows ?? null;
  const counts = rows ? nowCounts(rows) : null;
  useLiveStateToasts(live.changes, rows, layout === 'phone');
  const items = leadsQuery.data?.items;
  const today = tashkentDate(now);
  const queue = useMemo(() => (items ? splitQueue(items, today).queue : null), [items, today]);

  const update = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  };

  const failed = operatorsQuery.isError && !operatorsQuery.data;
  const loading = operatorsQuery.isPending;
  const status: CardStatus = loading ? 'loading' : failed ? 'error' : 'ready';

  return (
    <div className={styles.now} data-layout={layout}>
      <div className={styles.top}>
        <StateCard status={status} rows={rows} counts={counts} blocked={built?.blocked ?? []} now={now} isChanged={isChanged} />
        <NowCard status={status} rows={rows} counts={counts} queue={queue} now={now} />
      </div>
      <OperatorsList
        rows={rows}
        counts={counts}
        filter={filter}
        period={period}
        now={now}
        loading={loading}
        failed={failed}
        error={operatorsQuery.error}
        onRetry={() => void operatorsQuery.refetch()}
        isChanged={isChanged}
        onFilter={(value) => update({ state: value === 'all' ? undefined : value })}
        onPeriod={(value) => update({ period: value === 'week' ? value : undefined })}
        onOpen={onOpen}
        onChangeState={onChangeState}
        layout={layout}
      />
    </div>
  );
}

/**
 * Jonli xabar (holatlar 6, TC2): operator holati o'zgarsa — «Umida S. tanaffusga chiqdi · 14:38 · L-1256 natijasi
 * saqlandi, bronlari 0/5». Nazoratchining o'zi o'zgartirgani uchun chiqmaydi (o'z toasti bor).
 */
function useLiveStateToasts(changes: ReadonlyMap<string, StateChange>, rows: readonly NowRow[] | null, phone: boolean) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const shown = useRef(new Set<string>());
  useEffect(() => {
    for (const change of changes.values()) {
      const key = `${change.operatorId}:${change.at}`;
      if (shown.current.has(key)) continue;
      shown.current.add(key);
      const row = rows?.find((item) => item.id === change.operatorId);
      if (!row || consumeOwnStateChange(change.operatorId)) continue;
      const time = tashkentClock(change.at);
      const bookings = `${row.operator.activeBookings}/${row.operator.maxBookings}`;
      const description = change.beforeActivity === 'WRAP_UP' && change.beforeLeadId
        ? t('so.live.textResult', { time, lead: leadNumber(change.beforeLeadId), bookings })
        : t('so.live.text', { time, bookings });
      notification.info({ title: t(`so.live.${row.operator.state}`, { name: row.name }), description, placement: phone ? 'top' : 'bottomRight', duration: 5 });
    }
  }, [changes, rows, phone, notification, t]);
}

/* ── «Operatorlar holati» ── */

type CardStatus = 'loading' | 'error' | 'ready';

/** Karta yuklanayotganda — katta son o'rnida pilla va chiziqlar; xatoda — «—» va izoh (nazoratchi-operatorlar.holatlar 7–8). */
function CardPlaceholder({ status, labelId, label, className }: { status: Exclude<CardStatus, 'ready'>; labelId: string; label: string; className: string }) {
  const { t } = useTranslation();
  return (
    <section className={`${styles.card} ${className}`} data-placeholder aria-labelledby={labelId} aria-busy={status === 'loading' || undefined}>
      <h2 id={labelId} className={styles.cardLabel}>{label}</h2>
      {status === 'loading' ? (
        <>
          <span className={styles.bone} data-size="big" aria-hidden />
          <span className={styles.bone} data-size="full" aria-hidden />
          <span className={styles.bone} data-size="full" aria-hidden />
          <span className={styles.bone} data-size="part" aria-hidden />
        </>
      ) : (
        <>
          <p className={styles.bigNumber} data-tone="muted">—</p>
          <p className={styles.lineNote}>{t('so.state.error')}</p>
        </>
      )}
    </section>
  );
}

function StateCard({ status, rows, counts, blocked, now, isChanged }: { status: CardStatus; rows: readonly NowRow[] | null; counts: NowCounts | null; blocked: readonly string[]; now: number; isChanged: (id: string) => boolean }) {
  const { t } = useTranslation();
  const breaks = (rows ?? []).filter((row) => row.operator.state === 'BREAK');
  const offline = (rows ?? []).filter((row) => row.operator.state === 'OFFLINE');
  const breakNote = breaks.length
    ? breaks.map((row) => {
      const at = row.operator.since ? Date.parse(row.operator.since) : Number.NaN;
      if (Number.isNaN(at)) return row.name;
      const minutes = minutesSince(at, now);
      return minutes && !isChanged(row.id) ? t('so.state.breakItem', { name: row.name, duration: formatMinutes(t, minutes) }) : t('so.state.breakJustNow', { name: row.name });
    }).join(', ')
    : counts?.online ? t('so.state.breakNone') : '—';
  const left = offline.filter((row) => sinceToday(row.operator, now));
  const notToday = offline.filter((row) => !sinceToday(row.operator, now));
  // Bugun hech kim chiqmagan bo'lsa — kirmaganlar nomma-nom (10:05 lahzasi), aks holda chiqqanlar va kirmaganlar soni.
  const offlineNote = counts && counts.total && offline.length === counts.total
    ? t('so.state.allOut')
    : !left.length && notToday.length
      ? t('so.state.notTodayNames', { names: notToday.map((row) => row.name).sort((a, b) => a.localeCompare(b)).join(', ') })
      : [
        left.length ? left.map((row) => t('so.state.leftAt', { name: row.name, time: tashkentClock(Date.parse(row.operator.since ?? '')) })).join(', ') : null,
        notToday.length ? t('so.state.notToday', { count: notToday.length }) : null,
      ].filter(Boolean).join('; ') || '—';
  const lines: Array<{ key: 'ONLINE' | 'BREAK' | 'OFFLINE'; count: number | undefined; note: string }> = [
    { key: 'ONLINE', count: counts?.online, note: counts?.online ? t('so.state.onlineNote') : '—' },
    { key: 'BREAK', count: counts?.onBreak, note: breakNote },
    { key: 'OFFLINE', count: counts?.offline, note: offlineNote },
  ];
  if (status !== 'ready') return <CardPlaceholder status={status} labelId="so-state" label={t('so.state.title')} className={styles.stateCard} />;

  return (
    <section className={`${styles.card} ${styles.stateCard}`} aria-labelledby="so-state">
      <div className={styles.big}>
        <h2 id="so-state" className={styles.cardLabel}>{t('so.state.title')}</h2>
        <p className={styles.bigNumber}>{counts ? counts.online : '—'}<span>&nbsp;{t('so.state.big', { total: counts?.total ?? '—' })}</span></p>
      </div>
      {counts && counts.total ? (
        <div className={styles.stateBar} role="img" aria-label={t('so.state.bar', { online: counts.online, onBreak: counts.onBreak, offline: counts.offline })}>
          {counts.online ? <span data-state="ONLINE" style={{ flexGrow: counts.online }} /> : null}
          {counts.onBreak ? <span data-state="BREAK" style={{ flexGrow: counts.onBreak }} /> : null}
          {counts.offline ? <span data-state="OFFLINE" style={{ flexGrow: counts.offline }} /> : null}
        </div>
      ) : <div className={styles.stateBar} aria-hidden><span data-state="EMPTY" /></div>}
      <ul className={styles.lines}>
        {lines.map((line) => (
          <li key={line.key}>
            <span className={styles.lineText}>
              <span className={styles.stateLabel}><span className={styles.dot} data-state={line.key} aria-hidden />{t(`staff.ops.state.${line.key}`)}</span>
              <span className={styles.lineNote} data-indent>{rows ? line.note : '—'}</span>
            </span>
            <span className={styles.lineCount}>{line.count ?? '—'}</span>
          </li>
        ))}
      </ul>
      {blocked.length ? (
        <p className={styles.blockedNote}><Ban aria-hidden />{t('so.state.blocked', { names: blocked.join(', ') })}</p>
      ) : null}
    </section>
  );
}

/* ── «Hozir»: bo'sh operatorlar va kim nima qilyapti ── */

function NowCard({ status, rows, counts, queue, now }: { status: CardStatus; rows: readonly NowRow[] | null; counts: NowCounts | null; queue: ReturnType<typeof splitQueue>['queue'] | null; now: number }) {
  const { t } = useTranslation();
  // Yuklanish va xatoda «Hozir» kartasi chiqmaydi (holatlar 7–8, 20–21) — faqat holat kartasi va ro'yxat.
  if (status !== 'ready') return null;
  const link = (
    <Link to="/supervisor" className={styles.cardLink}>
      {t('so.now.queueLink')}
      <ChevronRight aria-hidden />
    </Link>
  );

  if (counts && !counts.online) {
    const hour = Number(tashkentClock(now).slice(0, 2));
    const text = hour >= WORK_END_HOUR ? t('so.now.afterHours') : hour < WORK_START_HOUR ? t('so.now.beforeHours') : t('so.now.inHours');
    return (
      <section className={`${styles.card} ${styles.nowCard}`} data-empty aria-labelledby="so-now">
        <h2 id="so-now" className={styles.cardLabel}>{t('so.now.title')}</h2>
        <div className={styles.emptyNow}>
          <span className={styles.emptyIcon} aria-hidden><MoonStar /></span>
          <p className={styles.emptyTitle}>{t('so.now.noneOnline')}</p>
          <p className={styles.emptyText}>{text}</p>
          <div>{link}</div>
        </div>
      </section>
    );
  }

  const groups = ACTIVITY_GROUPS.map((group) => {
    const members = (rows ?? []).filter((row) => activityGroup(row.operator) === group);
    const names = members.map((row) => {
      if (group !== 'waiting') return row.name;
      const since = row.operator.activity?.since ?? row.operator.since;
      const at = since ? Date.parse(since) : Number.NaN;
      return Number.isNaN(at) ? row.name : t('so.now.waitingItem', { name: row.name, duration: formatMinutes(t, minutesSince(at, now)) });
    });
    return { group, count: members.length, names };
  }).filter((item) => item.count);
  const queueSize = queue?.length ?? null;
  const oldest = queue ? oldestNewLead(queue) : null;
  let notice: ReactNode = null;
  if (counts && !counts.free) {
    const parts = [queueSize !== null ? t('so.now.noFreeText', { count: queueSize }) : null, oldest ? t('so.now.oldest', { id: leadNumber(oldest.id), duration: formatMinutes(t, waitingMinutes(oldest, now)) }) : null].filter(Boolean).join(' ');
    notice = (
      <div className={styles.warnBox} role="status">
        <TriangleAlert aria-hidden />
        <p><strong>{t('so.now.noFree')}</strong> {parts}</p>
      </div>
    );
  } else if (counts && queueSize !== null) {
    notice = <p className={styles.nowText}>{queueSize ? t('so.now.freeQueue', { count: queueSize }) : t('so.now.emptyQueue')}</p>;
  }

  return (
    <section className={`${styles.card} ${styles.nowCard}`} aria-labelledby="so-now">
      <div className={styles.nowHead}>
        <div className={styles.big}>
          <h2 id="so-now" className={styles.cardLabel}>{t('so.now.title')}</h2>
          <p className={styles.bigNumber} data-tone={counts && !counts.free ? 'warning' : undefined}>{counts ? counts.free : '—'}<span>&nbsp;{t('so.now.free')}</span></p>
        </div>
        {link}
      </div>
      {notice}
      {groups.length ? (
        <ul className={styles.lines}>
          {groups.map((item) => (
            <li key={item.group}>
              <span className={styles.lineText}>
                <span className={styles.groupLabel}>{t(`so.now.group.${item.group}`)}</span>
                <span className={styles.lineNote}>{item.names.join(', ')}</span>
              </span>
              <span className={styles.lineCount}>{item.count}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/* ── «Operatorlar ro'yxati» ── */

interface ListProps {
  rows: readonly NowRow[] | null;
  counts: NowCounts | null;
  filter: NowFilter;
  period: StatsPeriod;
  now: number;
  loading: boolean;
  failed: boolean;
  error: unknown;
  onRetry: () => void;
  isChanged: (id: string) => boolean;
  onFilter: (value: NowFilter) => void;
  onPeriod: (value: StatsPeriod) => void;
  onOpen: (row: NowRow) => void;
  onChangeState: (row: NowRow) => void;
  layout: NowLayout;
}

/**
 * Ro'yxat: desktopda to'liq jadval; planshetda ixcham (urinishlar va birinchi qo'ng'iroq — profilda); telefonda
 * kartalar (KM R5: avatar, holat, hozir, bronlar, tasdiq foizi) va pastda jamoa jami.
 */
function OperatorsList({ rows, counts, filter, period, now, loading, failed, error, onRetry, isChanged, onFilter, onPeriod, onOpen, onChangeState, layout }: ListProps) {
  const { t } = useTranslation();
  const week = period === 'week';
  const compact = layout === 'tablet';
  const phone = layout === 'phone';
  const today = tashkentDate(now);
  const [from, to] = [addDays(today, -6), today];
  const caption = week
    ? t('so.list.week', { from: tashkentDay(Date.parse(`${from}T12:00:00Z`)).slice(0, 5), to: tashkentDay(Date.parse(`${to}T12:00:00Z`)) })
    : t('so.list.today', { date: tashkentDay(now), time: tashkentClock(now) });
  const shown = (rows ?? []).filter((row) => matchesNowFilter(row, filter));
  const tabCount = (key: NowFilter) => (counts ? (key === 'all' ? counts.total : key === 'ONLINE' ? counts.online : key === 'BREAK' ? counts.onBreak : counts.offline) : undefined);
  const columns = compact ? 6 : 8;
  // Tor ish stolida CSS yashiradigan ustunlar (NowTab.module.css, container `content`): skelet katagi ham sarlavha bilan birga yashirinadi.
  const narrowCols: Readonly<Record<number, string>> = compact ? {} : week ? { 3: 'confirmed', 6: 'firstCall' } : { 4: 'attempts', 6: 'firstCall' };
  const tableCaption = filter !== 'all' ? t(`so.list.caption.${filter}`) : t(week ? 'so.list.caption.week' : 'so.list.caption.today');

  const empty = (
    <div className={styles.message} data-testid="ops-empty">
      <span>{t(`so.empty.${filter}`)}</span>
      <span>{t(filter === 'all' ? 'so.empty.allText' : 'so.empty.stateText')}</span>
    </div>
  );
  let body: ReactNode;
  if (phone) {
    if (loading) {
      body = (
        <ul className={styles.mList} aria-busy>
          {SKELETON.slice(0, 3).map((key) => (
            <li key={key} className={styles.mSkeleton} aria-hidden>
              <span><span className={styles.boneCircle} /><span className={styles.bone} style={{ width: 64 }} /><span className={styles.bone} data-pill style={{ width: 96 }} /></span>
              <span className={styles.bone} style={{ width: '60%' }} />
              <span><span className={styles.bone} style={{ width: '45%' }} /><span className={styles.bone} style={{ width: 56 }} /></span>
            </li>
          ))}
        </ul>
      );
    } else if (failed) {
      body = <LoadError error={error} onRetry={onRetry} title={t('so.error')} />;
    } else if (!shown.length) {
      body = empty;
    } else {
      body = (
        <>
          <ul className={styles.mList} aria-label={t('so.m.list')}>
            {shown.map((row) => <OperatorCard key={row.id} row={row} week={week} now={now} changed={isChanged(row.id)} onOpen={onOpen} />)}
          </ul>
          {filter === 'all' && rows && counts ? <MobileTotal rows={rows} counts={counts} week={week} /> : null}
        </>
      );
    }
  } else if (loading) {
    body = SKELETON.map((key) => (
      <tr key={key} className={styles.skeletonRow} aria-hidden>
        {Array.from({ length: columns }, (_, cell) => <td key={cell} data-col={narrowCols[cell]}><span className={styles.bone} style={{ width: BONE_WIDTHS[cell] ?? 40 }} /></td>)}
      </tr>
    ));
  } else if (failed) {
    body = <tr className={styles.messageRow}><td colSpan={columns}><LoadError variant="row" error={error} onRetry={onRetry} title={t('so.error')} /></td></tr>;
  } else if (!shown.length) {
    body = <tr className={styles.messageRow}><td colSpan={columns}>{empty}</td></tr>;
  } else {
    body = (
      <>
        {shown.map((row) => <OperatorRow key={row.id} row={row} week={week} compact={compact} now={now} changed={isChanged(row.id)} onOpen={onOpen} onChangeState={onChangeState} />)}
        {filter === 'all' && rows && counts ? <TotalRow rows={rows} counts={counts} week={week} compact={compact} /> : null}
      </>
    );
  }
  const approveFoot = phone ? 'so.foot.approvePhone' as const : compact ? 'so.foot.approveTablet' as const : 'so.foot.approve' as const;

  return (
    <section className={`${styles.card} ${styles.list}`} data-layout={layout} aria-labelledby="so-list">
      <div className={styles.listHead}>
        <h2 id="so-list">{t('so.list.title')}</h2>
        <span>{caption}</span>
      </div>
      <div className={styles.toolbar}>
        <div className={styles.tabs} role="tablist" aria-label={t('so.list.tabs')}>
          {NOW_FILTERS.map((key) => (
            <button key={key} type="button" role="tab" className={styles.tab} aria-selected={filter === key} onClick={() => onFilter(key)}>
              {key === 'all' ? t('so.list.all') : t(`staff.ops.state.${key}`)}
              {tabCount(key) !== undefined ? <span className={styles.count}>{tabCount(key)}</span> : null}
            </button>
          ))}
        </div>
        <div className={styles.period}>
          <span id="so-period">{t('so.list.stats')}</span>
          <div className={styles.segment} role="radiogroup" aria-labelledby="so-period">
            {(['today', 'week'] as const).map((key) => (
              <button key={key} type="button" role="radio" aria-checked={period === key} onClick={() => onPeriod(key)}>{t(`so.list.period.${key}`)}</button>
            ))}
          </div>
        </div>
      </div>
      {phone ? <div className={styles.mCard}>{body}</div> : (
        <div className={styles.tableScroll}>
          <table className={styles.table} data-compact={compact || undefined} aria-busy={loading || undefined}>
            <caption className={styles.visuallyHidden}>{tableCaption}</caption>
            <thead>
              <tr>
                <th scope="col">{t('so.col.operator')}</th>
                <th scope="col">{t('so.col.state')}</th>
                {week ? null : <th scope="col">{t('so.col.now')}</th>}
                {week ? null : <th scope="col">{t('so.col.bookings')}</th>}
                {week || !compact ? <th scope="col" className={styles.num} data-col={week ? undefined : 'attempts'}>{t('so.col.attempts')}</th> : null}
                {week && !compact ? <th scope="col" className={styles.num} data-col="confirmed">{t('so.col.confirmed')}</th> : null}
                <th scope="col" className={styles.num}>{t('so.col.approve')}</th>
                {week ? <th scope="col" className={styles.num}>{t('so.col.sold')}</th> : null}
                {compact ? null : <th scope="col" className={styles.num} data-col="firstCall">{t('so.col.firstCall')}</th>}
                <th scope="col" className={styles.num}><span className={styles.visuallyHidden}>{t('so.col.actions')}</span></th>
              </tr>
            </thead>
            <tbody>{body}</tbody>
          </table>
        </div>
      )}
      <ul className={styles.foot}>
        <li>{rich(t(approveFoot), { approve: <strong>{t('so.col.approve')}</strong>, first: <strong>{t('so.col.firstCall')}</strong> })}</li>
        <li>{t('so.foot.bookings')}</li>
        <li>{t('so.foot.sold')}</li>
      </ul>
    </section>
  );
}

/** Ikki qatorli katak: qiymat va izoh («41%» / «9 / 22»). */
function Pair({ top, sub, end }: { top: ReactNode; sub?: ReactNode; end?: boolean }) {
  return (
    <span className={styles.pair} data-end={end || undefined}>
      <span>{top}</span>
      {sub ? <span>{sub}</span> : null}
    </span>
  );
}

/** Holat: «● Onlayn / 13:15 dan», «● Tanaffus / 14:15 dan · 22 daq», «● Oflayn / bugun kirmagan». */
export function StateCell({ row, now, changed = false }: { row: NowRow; now: number; changed?: boolean }) {
  const { t } = useTranslation();
  const { state, since } = row.operator;
  const sub = changed && state === 'BREAK' && since ? t('so.sinceJustNow', { time: tashkentClock(Date.parse(since)) }) : stateSinceText(t, row.operator, now);
  return (
    <span className={styles.stateCell}>
      <span className={styles.stateLabel}><span className={styles.dot} data-state={state} aria-hidden />{t(`staff.ops.state.${state}`)}</span>
      {sub ? <span>{sub}</span> : null}
    </span>
  );
}

/** Hozir: lid havolasi va faoliyat («L-1284 / suhbatda 01:12»), bo'sh onlayn — «lid kutmoqda», boshqasi — «—». */
export function ActivityCell({ row, now }: { row: NowRow; now: number }) {
  const { t } = useTranslation();
  const { state, activity } = row.operator;
  if (state !== 'ONLINE') return <span className={styles.none}>—</span>;
  if (!activity || activity.kind === 'IDLE') return <span className={styles.muted}>{t('so.idle')}</span>;
  const since = activity.since ? Date.parse(activity.since) : Number.NaN;
  const label = activity.kind === 'IN_CALL'
    ? (Number.isNaN(since) ? t('nq.activity.IN_CALL') : t('nq.activity.IN_CALL_TIME', { time: countdown(now - since) }))
    : t(`nq.activity.${activity.kind}`);
  const lead = activity.leadId ? <Link to={`/supervisor?tab=booked&lead=${encodeURIComponent(activity.leadId)}`} className={styles.leadLink}>{leadNumber(activity.leadId)}</Link> : '—';
  return <Pair top={lead} sub={label} />;
}

export function BookingsCell({ row }: { row: NowRow }) {
  const { t } = useTranslation();
  const { state, activeBookings, maxBookings, scheduledCalls } = row.operator;
  if (state === 'OFFLINE') return <span className={styles.none}>—</span>;
  return <Pair top={`${activeBookings}/${maxBookings}`} sub={scheduledCalls ? t('so.scheduled', { count: scheduledCalls }) : t('so.scheduledNone')} />;
}

function OperatorRow({ row, week, compact, now, changed, onOpen, onChangeState }: { row: NowRow; week: boolean; compact: boolean; now: number; changed: boolean; onOpen: (row: NowRow) => void; onChangeState: (row: NowRow) => void }) {
  const { t } = useTranslation();
  const { stats } = row;
  const approve = percent(stats?.confirmed, stats?.valid);
  const sold = percent(stats?.sold, stats?.shipped);
  const ratio = (part: number | null | undefined, whole: number | null | undefined) => (part != null && whole ? t('so.ratio', { part: num(part), whole: num(whole) }) : null);
  return (
    <tr data-testid="ops-row" data-state={row.operator.state} data-changed={changed || undefined}>
      <td>
        <span className={styles.who}>
          <Avatar name={row.name} />
          <button type="button" className={styles.nameLink} aria-haspopup="dialog" title={t('so.row.open', { name: row.name })} onClick={() => onOpen(row)}>{row.name}</button>
        </span>
      </td>
      <td><StateCell row={row} now={now} changed={changed} /></td>
      {week ? null : <td><ActivityCell row={row} now={now} /></td>}
      {week ? null : <td><BookingsCell row={row} /></td>}
      {week || !compact ? <td className={styles.num} data-col={week ? undefined : 'attempts'}>{num(stats?.attempts)}</td> : null}
      {week && !compact ? <td className={styles.num} data-col="confirmed">{num(stats?.confirmed)}</td> : null}
      <td className={styles.num}>{approve === null ? '—' : <Pair top={`${approve}%`} sub={ratio(stats?.confirmed, stats?.valid)} end />}</td>
      {week ? <td className={styles.num}>{sold === null ? '—' : <Pair top={`${sold}%`} sub={ratio(stats?.sold, stats?.shipped)} end />}</td> : null}
      {compact ? null : <td className={styles.num} data-col="firstCall">{stats?.firstCallMedianMinutes == null ? '—' : formatMinutes(t, stats.firstCallMedianMinutes)}</td>}
      <td className={styles.num}>
        <span className={styles.actions}>
          {compact ? null : (
            <Link to={`/supervisor/recordings?operator=${encodeURIComponent(row.id)}`} className={styles.iconButton} data-col="recordings" aria-label={t('so.row.recordings', { name: row.name })} title={t('so.row.recordings', { name: row.name })}>
              <AudioLines aria-hidden />
            </Link>
          )}
          <OperatorMenu row={row} onOpen={onOpen} onChangeState={onChangeState} />
        </span>
      </td>
    </tr>
  );
}

/** Qator menyusi (nazoratchi-operatorlar.holatlar «Qator menyusi»): profil, yozuvlar, bronlar; holatini o'zgartirish. */
export function OperatorMenu({ row, onOpen, onChangeState, className }: { row: NowRow; onOpen: (row: NowRow) => void; onChangeState: (row: NowRow) => void; className?: string }) {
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
          { key: 'profile', icon: <UserRound aria-hidden />, label: t('so.menu.profile') },
          { key: 'recordings', icon: <AudioLines aria-hidden />, label: t('so.menu.recordings') },
          { key: 'bookings', icon: <ListChecks aria-hidden />, label: t('so.menu.bookings') },
          { type: 'divider' },
          { key: 'state', icon: <Power aria-hidden />, label: t('so.menu.state'), disabled: row.operator.state === 'OFFLINE' },
        ],
        onClick: ({ key }) => {
          setOpen(false);
          if (key === 'profile') window.setTimeout(() => onOpen(row));
          if (key === 'recordings') void navigate(`/supervisor/recordings?operator=${encodeURIComponent(row.id)}`);
          if (key === 'bookings') void navigate(`/supervisor?tab=booked&operator=${encodeURIComponent(row.id)}`);
          if (key === 'state') window.setTimeout(() => onChangeState(row));
        },
      }}
    >
      <button type="button" className={className ?? styles.iconButton} aria-label={label} title={label} aria-expanded={open}>
        <Ellipsis aria-hidden />
      </button>
    </Dropdown>
  );
}

function TotalRow({ rows, counts, week, compact }: { rows: readonly NowRow[]; counts: NowCounts; week: boolean; compact: boolean }) {
  const { t } = useTranslation();
  const totals = teamTotals(rows);
  const approve = percent(totals.confirmed, totals.valid);
  const sold = percent(totals.sold, totals.shipped);
  const ratio = (part: number | null, whole: number | null) => (part != null && whole ? t('so.ratio', { part: num(part), whole: num(whole) }) : null);
  return (
    <tr className={styles.totalRow} data-testid="ops-total">
      <td><strong>{t(compact ? 'so.total.teamShort' : 'so.total.team', { count: counts.total })}</strong></td>
      <td><Pair top={t('so.total.online', { count: counts.online })} sub={t('so.total.away', { onBreak: counts.onBreak, offline: counts.offline })} /></td>
      {week ? null : <td><Pair top={t('so.total.busy', { count: counts.busy })} sub={t('so.total.free', { count: counts.free })} /></td>}
      {week ? null : <td><Pair top={t('so.total.bookings', { count: totals.bookings })} sub={t('so.scheduled', { count: totals.scheduled })} /></td>}
      {week || !compact ? <td className={styles.num} data-col={week ? undefined : 'attempts'}>{num(totals.attempts)}</td> : null}
      {week && !compact ? <td className={styles.num} data-col="confirmed">{num(totals.confirmed)}</td> : null}
      <td className={styles.num}>{approve === null ? '—' : <Pair top={`${approve}%`} sub={ratio(totals.confirmed, totals.valid)} end />}</td>
      {week ? <td className={styles.num}>{sold === null ? '—' : <Pair top={`${sold}%`} sub={ratio(totals.sold, totals.shipped)} end />}</td> : null}
      {compact ? null : <td className={styles.num} data-col="firstCall">{totals.firstCallMedian === null ? '—' : <Pair top={formatMinutes(t, totals.firstCallMedian)} sub={t('so.total.median')} end />}</td>}
      <td />
    </tr>
  );
}

/** Faoliyat bir qatorda (telefon kartasi): «suhbatda 01:12 · L-1284», bo'sh — «lid kutmoqda». */
function activityLine(t: Translate, row: NowRow, now: number): string | null {
  const { state, activity } = row.operator;
  if (state !== 'ONLINE') return null;
  if (!activity || activity.kind === 'IDLE') return t('so.idle');
  const since = activity.since ? Date.parse(activity.since) : Number.NaN;
  const label = activity.kind === 'IN_CALL' && !Number.isNaN(since) ? t('nq.activity.IN_CALL_TIME', { time: countdown(now - since) }) : t(`nq.activity.${activity.kind}`);
  return activity.leadId ? `${label} · ${leadNumber(activity.leadId)}` : label;
}

/** Telefon: operator kartasi — bosilsa operator sahifasi (R8). TC2: holati o'zgargan karta ko'k fonda. */
function OperatorCard({ row, week, now, changed, onOpen }: { row: NowRow; week: boolean; now: number; changed: boolean; onOpen: (row: NowRow) => void }) {
  const { t } = useTranslation();
  const { operator, stats } = row;
  const since = stateSinceText(t, operator, now);
  const approve = percent(stats?.confirmed, stats?.valid);
  const sold = percent(stats?.sold, stats?.shipped);
  const stateText = [t(`staff.ops.state.${operator.state}`), since].filter(Boolean).join(', ');
  let middle: string | null;
  let bottom: string;
  if (week) {
    middle = stats ? t('so.m.week', { attempts: num(stats.attempts), confirmed: num(stats.confirmed) }) : null;
    bottom = sold === null ? '' : t('so.m.sold', { rate: sold, part: num(stats?.sold), whole: num(stats?.shipped) });
  } else {
    middle = activityLine(t, row, now);
    const notToday = operator.state === 'OFFLINE' && !stats;
    bottom = notToday ? t('so.m.noStats')
      : operator.state === 'OFFLINE' ? t('so.m.noBookings')
        : t('so.m.bookings', {
          bookings: `${operator.activeBookings}/${operator.maxBookings}`,
          scheduled: operator.scheduledCalls ? t('so.scheduled', { count: operator.scheduledCalls }) : t('so.scheduledNone'),
        });
  }
  return (
    <li data-testid="ops-card" data-state={operator.state} data-changed={changed || undefined}>
      <button type="button" className={styles.mItem} aria-label={t('so.m.open', { name: row.name, state: stateText })} onClick={() => onOpen(row)}>
        <span className={styles.mTop}>
          <Avatar name={row.name} size={36} />
          <span className={styles.mWho}>
            <strong>{row.name}</strong>
            {since ? <span>{since}</span> : null}
          </span>
          <span className={styles.stateLabel}><span className={styles.dot} data-state={operator.state} aria-hidden />{t(`staff.ops.state.${operator.state}`)}</span>
        </span>
        {middle && !week ? <span className={styles.mActivity}>{middle}</span> : null}
        <span className={styles.mBottom}>
          <span>{week ? middle ?? '—' : bottom}</span>
          {approve === null ? <span /> : <span className={styles.mRate}>{t('so.m.approve')} <strong>{`${approve}%`}</strong></span>}
        </span>
        {week && bottom ? <span className={styles.mBottom}><span>{bottom}</span></span> : null}
      </button>
    </li>
  );
}

/** Telefon: jamoa jami kartaning pastida (kulrang blok). */
function MobileTotal({ rows, counts, week }: { rows: readonly NowRow[]; counts: NowCounts; week: boolean }) {
  const { t } = useTranslation();
  const totals = teamTotals(rows);
  const approve = percent(totals.confirmed, totals.valid);
  const sold = percent(totals.sold, totals.shipped);
  const lines = week
    ? [
      t('so.m.total.week', { attempts: num(totals.attempts), confirmed: num(totals.confirmed) }),
      approve === null ? null : t('so.m.total.rates', { rate: approve, part: num(totals.confirmed), whole: num(totals.valid), sold: sold ?? '—', soldPart: num(totals.sold), soldWhole: num(totals.shipped) }),
    ]
    : [
      t('so.m.total.states', { online: counts.online, onBreak: counts.onBreak, offline: counts.offline, busy: counts.busy, free: counts.free }),
      t('so.m.total.bookings', { bookings: totals.bookings, scheduled: totals.scheduled }),
      approve === null ? null : t('so.m.total.today', { attempts: num(totals.attempts), rate: approve, part: num(totals.confirmed), whole: num(totals.valid) }),
    ];
  if (totals.firstCallMedian !== null) lines.push(t('so.m.total.median', { duration: formatMinutes(t, totals.firstCallMedian) }));
  return (
    <div className={styles.mTotal} data-testid="ops-total">
      <p><strong>{t('so.total.team', { count: counts.total })}</strong></p>
      {lines.filter(Boolean).map((line) => <p key={line}>{line}</p>)}
    </div>
  );
}

