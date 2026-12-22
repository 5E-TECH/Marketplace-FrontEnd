import { useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Info, RotateCw } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ddmmyyyy, rangeText } from '../../features/adminMetrics/lib/period';
import { useTashkentToday } from '../../features/adminMetrics/lib/usePeriod';
import { PendingNote } from '../../features/adminMetrics/ui/MetricsParts';
import { useOperatorStateQuery } from '../../features/operator/api/operatorQueries';
import { OperatorPhoneStub } from '../../features/operator/ui/OperatorPhoneStub';
import { shiftsKeys, useOwnShiftsQuery } from '../../features/shifts/api/shiftsQueries';
import { STATUS_TONE } from '../../features/shifts/lib/attendanceView';
import { ddmm, hoursText, mondayOf, parseWeek, weekdayIndex } from '../../features/shifts/lib/shiftWeek';
import type { AttendanceDay, AttendanceTotals } from '../../features/shifts/model/shiftTypes';
import type { TranslationKey } from '../../shared/i18n/translations';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { addDays, tashkentClock } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { Badge } from '../../shared/ui/Badge/Badge';
import { LoadError } from '../../shared/ui/LoadError/LoadError';
import styles from './OperatorShiftPage.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];

const clock = (iso: string | null) => (iso ? tashkentClock(Date.parse(iso)) : null);
const STATE_LABEL = { ONLINE: 'operator.online', BREAK: 'operator.break', OFFLINE: 'operator.offline' } as const;

/**
 * «Smenam» (operator-smenam, №111; OPR-9): bugungi smena — boshlanishi, kirgan vaqt, kechikish, tanaffus va ishlagan
 * vaqt («bugun; boshlanmagan; kechikdi; tanaffus hisobi»), ostida hafta. Smena ish joyidagi holat bilan hisoblanadi:
 * «Onlayn» — boshlandi, «Tanaffus» — tanaffus, «Oflayn» — tugadi. Taxta chizilmagan — «Statistikam» naqshida. Sonlar —
 * taklif `GET /operator/shifts` (server bermasa — halol izoh va real joriy holat). Telefonda — ish joyi qopqog'i.
 */
export default function OperatorShiftPage() {
  const phone = useMediaQuery('(max-width: 767.98px)');
  useRefreshOnStateChange();
  return phone ? <PhoneView /> : <DesktopView />;
}

/** Holat o'zgarsa (ish joyida «Onlayn» / «Tanaffus» / «Oflayn») — smena sonlari darhol qayta so'raladi. */
function useRefreshOnStateChange() {
  const client = useQueryClient();
  const state = useOperatorStateQuery().data;
  const key = state ? `${state.state}|${state.since ?? ''}` : null;
  const seen = useRef<string | null>(null);
  useEffect(() => {
    if (key === null) return;
    const previous = seen.current;
    seen.current = key;
    if (previous !== null && previous !== key) void client.invalidateQueries({ queryKey: [...shiftsKeys.all, 'own'] });
  }, [key, client]);
}

function DesktopView() {
  const { t } = useTranslation();
  const today = useTashkentToday();
  const [params, setParams] = useSearchParams();
  const monday = parseWeek(params.get('hafta'), today);
  const todayQuery = useOwnShiftsQuery(today, today);
  const weekQuery = useOwnShiftsQuery(monday, addDays(monday, 6));

  const setWeek = (next: string) => {
    const search = new URLSearchParams(window.location.search);
    if (next === mondayOf(today)) search.delete('hafta');
    else search.set('hafta', next);
    setParams(search, { replace: true });
  };

  const todayResult = todayQuery.data;
  const todayData = todayResult?.available ? todayResult.data : null;
  const day = todayData?.items.find((item) => item.date === today) ?? null;

  return (
    <div className={styles.page} data-testid="operator-shift-page">
      <section className={styles.card} aria-labelledby="shift-today" aria-busy={todayQuery.isPending || undefined} data-testid="operator-shift-today">
        <div className={styles.cardHead}>
          <h2 id="shift-today">{t('smn.my.today')} <span className={styles.headSub}>{t(`smn.wdLong.${weekdayIndex(today)}` as TranslationKey)}, {ddmmyyyy(today)}</span></h2>
          {todayData ? <span className={styles.live}><RotateCw aria-hidden />{t('dsh.live')} · <strong>{tashkentClock(todayQuery.dataUpdatedAt)}</strong></span> : null}
        </div>
        {todayQuery.isPending ? (
          <p className={styles.loading} role="status"><span className={styles.ring} aria-hidden />{t('smn.loading')}</p>
        ) : todayQuery.isError && !todayResult ? (
          <LoadError variant="row" error={todayQuery.error} onRetry={() => void todayQuery.refetch()} title={t('smn.my.error')} />
        ) : todayResult?.available === false ? (
          <>
            <PendingNote testId="operator-shift-pending">{t('smn.my.pending')}</PendingNote>
            <CurrentState t={t} />
          </>
        ) : todayData ? (
          <TodayBody t={t} day={day} grace={todayData.graceMinutes} />
        ) : null}
        <p className={styles.note}><Info aria-hidden />{t('smn.my.hint')}</p>
      </section>
      <section className={styles.card} aria-labelledby="shift-week" aria-busy={weekQuery.isPending || undefined} data-testid="operator-shift-week">
        <div className={styles.cardHead}>
          <h2 id="shift-week" className={styles.h16}>{t('smn.my.week')} <span className={styles.headSub}>{rangeText(monday, addDays(monday, 6))}</span></h2>
          <div className={styles.weekNav}>
            {monday === mondayOf(today) ? null : <button type="button" className={styles.ghost} onClick={() => setWeek(mondayOf(today))}>{t('smn.week.current')}</button>}
            <button type="button" className={styles.iconButton} aria-label={t('smn.week.prev')} onClick={() => setWeek(addDays(monday, -7))} data-testid="my-week-prev"><ChevronLeft aria-hidden /></button>
            <button type="button" className={styles.iconButton} aria-label={t('smn.week.next')} onClick={() => setWeek(addDays(monday, 7))} data-testid="my-week-next"><ChevronRight aria-hidden /></button>
          </div>
        </div>
        <WeekBody t={t} today={today} query={weekQuery} />
      </section>
    </div>
  );
}

/** Server smenani bermasa ham joriy holat ko'rinadi (real `GET /operator/state`). */
function CurrentState({ t }: { t: Translate }) {
  const state = useOperatorStateQuery().data;
  if (!state) return null;
  const since = clock(state.since ?? null);
  return (
    <p className={styles.current} data-testid="operator-shift-state">
      {t('smn.my.stateNow')} <strong>{t(STATE_LABEL[state.state])}</strong>
      {since ? <> · {t('smn.my.since', { time: since })}</> : null}
    </p>
  );
}

function statusText(t: Translate, day: AttendanceDay | null, grace: number): string {
  if (!day || !day.shift) return day?.checkInAt ? t('smn.my.status.offIn', { time: clock(day.checkInAt) ?? '' }) : t('smn.my.status.DAY_OFF');
  const params = { start: day.shift.start, end: day.shift.end, time: clock(day.checkInAt) ?? '', late: hoursText(t, day.lateMinutes), grace };
  return t(`smn.my.status.${day.status}` as TranslationKey, params);
}

function TodayBody({ t, day, grace }: { t: Translate; day: AttendanceDay | null; grace: number }) {
  const shift = day?.shift ?? null;
  const breaks = day?.breaks ?? [];
  const over = (day?.breakOverMinutes ?? 0) > 0;
  return (
    <>
      <div className={styles.status} data-testid="operator-shift-status">
        <Badge tone={STATUS_TONE[day?.status ?? 'DAY_OFF']}>{t(`smn.status.${day?.status ?? 'DAY_OFF'}` as TranslationKey)}</Badge>
        <span>{statusText(t, day, grace)}</span>
      </div>
      <div className={styles.tiles}>
        <Tile label={t('smn.my.tile.shift')} value={shift ? `${shift.start}–${shift.end}` : t('smn.cell.off')} sub={shift ? t('smn.cell.break', { m: shift.breakMinutes }) : null} testId="my-shift" />
        <Tile label={t('smn.my.tile.in')} value={clock(day?.checkInAt ?? null) ?? '—'} sub={day?.checkInAt ? t('smn.my.tile.inSub') : null} testId="my-in" />
        <Tile
          label={t('smn.my.tile.late')}
          value={day && day.lateMinutes > 0 ? hoursText(t, day.lateMinutes) : '—'}
          sub={day?.status === 'MISSING' ? t('smn.att.notYet') : t('smn.my.tile.lateSub', { grace })}
          tone={day && day.lateMinutes > 0 ? 'danger' : undefined}
          testId="my-late"
        />
        <Tile
          label={t('smn.my.tile.break')}
          value={hoursText(t, day?.breakMinutes ?? 0)}
          sub={shift ? (over ? t('smn.my.tile.breakOver', { over: hoursText(t, day?.breakOverMinutes ?? 0), allowed: hoursText(t, shift.breakMinutes) }) : t('smn.att.breakAllowed', { minutes: hoursText(t, shift.breakMinutes) })) : null}
          tone={over ? 'danger' : undefined}
          testId="my-break"
        />
        <Tile label={t('smn.my.tile.worked')} value={hoursText(t, day?.workedMinutes ?? 0)} sub={shift ? t('smn.my.tile.workedSub') : null} testId="my-worked" />
        <Tile
          label={t('smn.my.tile.out')}
          value={clock(day?.checkOutAt ?? null) ?? '—'}
          sub={day && day.earlyLeaveMinutes > 0 ? t('smn.att.early', { minutes: hoursText(t, day.earlyLeaveMinutes) }) : null}
          tone={day && day.earlyLeaveMinutes > 0 ? 'danger' : undefined}
          testId="my-out"
        />
      </div>
      {breaks.length ? (
        <div className={styles.breaks} data-testid="operator-shift-breaks">
          <span>{t('smn.my.breaks')}</span>
          <ul>
            {breaks.map((item) => (
              <li key={item.from}>
                {clock(item.from)}–{item.to ? clock(item.to) : t('smn.my.now')} <span>({hoursText(t, item.minutes)})</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}

function Tile({ label, value, sub, tone, testId }: { label: string; value: string; sub?: ReactNode; tone?: 'danger'; testId?: string }) {
  return (
    <div className={styles.tile} data-testid={testId}>
      <span className={styles.tileLabel}>{label}</span>
      <span className={styles.tileValue} data-tone={tone}>{value}</span>
      {sub ? <span className={styles.tileSub}>{sub}</span> : null}
    </div>
  );
}

type WeekQuery = ReturnType<typeof useOwnShiftsQuery>;

function WeekBody({ t, today, query }: { t: Translate; today: string; query: WeekQuery }) {
  const result = query.data;
  if (query.isPending || query.isPlaceholderData) return <p className={styles.loading} role="status"><span className={styles.ring} aria-hidden />{t('smn.loading')}</p>;
  if (query.isError && !result) return <LoadError variant="row" error={query.error} onRetry={() => void query.refetch()} title={t('smn.my.error')} />;
  if (!result) return null;
  if (!result.available) return <PendingNote testId="operator-week-pending">{t('smn.my.weekPending')}</PendingNote>;
  const { items, totals } = result.data;
  const rows = [...items].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table} data-testid="operator-week-table">
        <thead>
          <tr>
            <th scope="col">{t('smn.col.day')}</th>
            <th scope="col">{t('smn.col.shift')}</th>
            <th scope="col">{t('smn.col.status')}</th>
            <th scope="col">{t('smn.col.checkIn')}</th>
            <th scope="col">{t('smn.col.late')}</th>
            <th scope="col">{t('smn.col.break')}</th>
            <th scope="col">{t('smn.col.checkOut')}</th>
            <th scope="col">{t('smn.col.worked')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((day) => (
            <tr key={day.date} data-today={day.date === today || undefined} data-testid={`my-day-${day.date}`}>
              <th scope="row">
                <span className={styles.dayName}>{t(`smn.wdLong.${weekdayIndex(day.date)}` as TranslationKey)}</span>
                <span className={styles.daySub}>{day.date === today ? t('smn.my.todayShort', { date: ddmm(day.date) }) : ddmm(day.date)}</span>
              </th>
              <td>{day.shift ? `${day.shift.start}–${day.shift.end}` : <span className={styles.muted}>{t('smn.cell.off')}</span>}</td>
              <td><Badge tone={STATUS_TONE[day.status]}>{t(`smn.status.${day.status}` as TranslationKey)}</Badge></td>
              <td>{clock(day.checkInAt) ?? '—'}</td>
              <td data-tone={day.lateMinutes > 0 ? 'danger' : undefined}>{day.lateMinutes > 0 ? hoursText(t, day.lateMinutes) : '—'}</td>
              <td data-tone={day.breakOverMinutes > 0 ? 'danger' : undefined}>
                {day.breakCount || day.breakMinutes ? hoursText(t, day.breakMinutes) : '—'}
                {day.breakOverMinutes > 0 ? ` (+${hoursText(t, day.breakOverMinutes)})` : ''}
              </td>
              <td>{clock(day.checkOutAt) ?? '—'}</td>
              <td>{day.workedMinutes ? hoursText(t, day.workedMinutes) : '—'}</td>
            </tr>
          ))}
        </tbody>
        <WeekTotals t={t} totals={totals} />
      </table>
    </div>
  );
}

function WeekTotals({ t, totals }: { t: Translate; totals: AttendanceTotals }) {
  return (
    <tfoot data-testid="operator-week-total">
      <tr>
        <th scope="row">{t('smn.csv.total')}</th>
        <td>{t('smn.my.totalShifts', { count: totals.shifts })}</td>
        <td>{t('smn.my.totalPresent', { count: totals.present })}</td>
        <td />
        <td>{totals.late ? t('smn.my.totalLate', { count: totals.late, minutes: hoursText(t, totals.lateMinutes) }) : '—'}</td>
        <td>{hoursText(t, totals.breakMinutes)}{totals.breakOverMinutes ? ` (+${hoursText(t, totals.breakOverMinutes)})` : ''}</td>
        <td>{totals.earlyLeave ? t('smn.my.totalEarly', { count: totals.earlyLeave }) : '—'}</td>
        <td>{t('smn.my.totalWorked', { worked: hoursText(t, totals.workedMinutes), planned: hoursText(t, totals.plannedMinutes) })}</td>
      </tr>
    </tfoot>
  );
}

/** Telefon: ish joyi kompyuterda; bugungi smena va hafta ro'yxat bo'lib (Statistikam.mobil naqshi). */
function PhoneView() {
  const { t } = useTranslation();
  const today = useTashkentToday();
  const monday = mondayOf(today);
  const week = useOwnShiftsQuery(monday, addDays(monday, 6));
  const result = week.data;
  const items = result?.available ? result.data.items : null;
  const day = items?.find((item) => item.date === today) ?? null;
  const grace = result?.available ? result.data.graceMinutes : 0;
  const rows: Array<[string, ReactNode]> = day ? [
    [t('smn.my.tile.shift'), day.shift ? `${day.shift.start}–${day.shift.end}` : t('smn.cell.off')],
    [t('smn.col.status'), t(`smn.status.${day.status}` as TranslationKey)],
    [t('smn.my.tile.in'), clock(day.checkInAt) ?? '—'],
    [t('smn.my.tile.late'), day.lateMinutes > 0 ? hoursText(t, day.lateMinutes) : '—'],
    [t('smn.my.tile.break'), hoursText(t, day.breakMinutes)],
    [t('smn.my.tile.worked'), hoursText(t, day.workedMinutes)],
  ] : [];
  return (
    <OperatorPhoneStub note={t('smn.my.phoneNote')} testId="operator-shift-phone">
      <section className={styles.phoneCard} aria-labelledby="shift-phone-today">
        <h2 id="shift-phone-today">{t('smn.my.today')}</h2>
        {week.isPending ? (
          <p className={styles.loading} role="status"><span className={styles.ring} aria-hidden />{t('smn.loading')}</p>
        ) : week.isError && !result ? (
          <LoadError variant="row" error={week.error} onRetry={() => void week.refetch()} title={t('smn.my.error')} />
        ) : result?.available === false ? (
          <>
            <PendingNote testId="operator-shift-pending">{t('smn.my.pending')}</PendingNote>
            <CurrentState t={t} />
          </>
        ) : (
          <>
            <p className={styles.phoneStatus}>{statusText(t, day, grace)}</p>
            <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          </>
        )}
      </section>
      {items ? (
        <section className={styles.phoneCard} aria-labelledby="shift-phone-week">
          <h2 id="shift-phone-week">{t('smn.my.week')} <span className={styles.phoneMuted}>{rangeText(monday, addDays(monday, 6))}</span></h2>
          <dl>
            {[...items].sort((a, b) => a.date.localeCompare(b.date)).map((item) => (
              <div key={item.date}>
                <dt>{t(`smn.wd.${weekdayIndex(item.date)}` as TranslationKey)} {ddmm(item.date)}</dt>
                <dd>{item.shift ? `${item.shift.start}–${item.shift.end}` : <span className={styles.phoneMuted}>{t('smn.cell.off')}</span>}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
    </OperatorPhoneStub>
  );
}
