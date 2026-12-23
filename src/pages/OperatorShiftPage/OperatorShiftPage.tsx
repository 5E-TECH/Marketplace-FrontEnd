import { useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Info, RotateCw } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ddmmyyyy, rangeText } from '../../features/adminMetrics/lib/period';
import { useTashkentToday } from '../../features/adminMetrics/lib/usePeriod';
import { PendingNote } from '../../features/adminMetrics/ui/MetricsParts';
import { useOperatorStateQuery } from '../../features/operator/api/operatorQueries';
import { OperatorPhoneStub } from '../../features/operator/ui/OperatorPhoneStub';
import { shiftsKeys, useOwnShiftReportQuery } from '../../features/shifts/api/shiftsQueries';
import { attendanceStatus, plannedMinutes, STATUS_TONE } from '../../features/shifts/lib/attendanceView';
import { ddmm, hoursText, isOvernight, mondayOf, parseWeek, weekDates, weekdayIndex } from '../../features/shifts/lib/shiftWeek';
import type { ShiftDay, ShiftReport, ShiftSummary } from '../../features/shifts/model/shiftTypes';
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

/** O'z hisobotida operator bitta (smenasi bo'lmasa — ro'yxat bo'sh). */
const ownSummary = (report: ShiftReport): ShiftSummary | null => report.operators[0] ?? null;
const ownDays = (report: ShiftReport | null): ShiftDay[] => (report ? ownSummary(report)?.items ?? [] : []);

/**
 * Bugungi smena: davom etayotgani (kechagi tungi smena bugun ertalab tugashi mumkin), bo'lmasa bugun sanasidagi smena.
 */
const currentDay = (days: readonly ShiftDay[], today: string): ShiftDay | null =>
  days.find((day) => day.status === 'ACTIVE') ?? days.find((day) => day.date === today) ?? null;

/**
 * «Smenam» (operator-smenam, №111; OPR-9): bugungi smena — boshlanishi, kelgan vaqt, kechikish, tanaffus va «Onlayn»
 * vaqt («bugun; boshlanmagan; kechikdi; tanaffus hisobi»), ostida hafta. Kelish — smena oynasidagi birinchi «Onlayn»;
 * tanaffus — ish joyidagi «Tanaffus» holati. Taxta chizilmagan — «Statistikam» naqshida. Sonlar — `GET /operator/shifts/report`
 * (operator ID tokendan); server bermasa — halol izoh va real joriy holat. Telefonda — ish joyi qopqog'i.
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
  // Kechagi kun ham — tungi smena bugun davom etayotgan bo'lishi mumkin.
  const todayQuery = useOwnShiftReportQuery(addDays(today, -1), today);
  const weekQuery = useOwnShiftReportQuery(monday, addDays(monday, 6));

  const setWeek = (next: string) => {
    const search = new URLSearchParams(window.location.search);
    if (next === mondayOf(today)) search.delete('hafta');
    else search.set('hafta', next);
    setParams(search, { replace: true });
  };

  const todayResult = todayQuery.data;
  const todayData = todayResult?.available ? todayResult.data : null;
  const day = currentDay(ownDays(todayData), today);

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
          <TodayBody t={t} day={day} threshold={todayData.lateThresholdMinutes} />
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
        <WeekBody t={t} today={today} monday={monday} query={weekQuery} />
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

/** Holat jumlasi; chegara — smena boshidagi qiymat (server har smenaga yozadi). */
function statusText(t: Translate, day: ShiftDay | null): string {
  if (!day) return t('smn.my.status.DAY_OFF');
  const params = { start: day.start, end: day.end, time: clock(day.arrivedAt) ?? '', late: hoursText(t, day.lateMinutes), threshold: day.lateThresholdMinutes };
  return t(`smn.my.status.${attendanceStatus(day)}` as TranslationKey, params);
}

function TodayStatus({ t, day }: { t: Translate; day: ShiftDay | null }) {
  if (!day) return <Badge tone="neutral">{t('smn.cell.off')}</Badge>;
  const status = attendanceStatus(day);
  return <Badge tone={STATUS_TONE[status]}>{t(`smn.status.${status}` as TranslationKey)}</Badge>;
}

function TodayBody({ t, day, threshold }: { t: Translate; day: ShiftDay | null; threshold: number }) {
  return (
    <>
      <div className={styles.status} data-testid="operator-shift-status">
        <TodayStatus t={t} day={day} />
        <span>{statusText(t, day)}</span>
      </div>
      <div className={styles.tiles}>
        <Tile
          label={t('smn.my.tile.shift')}
          value={day ? `${day.start}–${day.end}` : t('smn.cell.off')}
          sub={day ? (isOvernight(day) ? t('smn.my.tile.shiftNight', { length: hoursText(t, plannedMinutes(day)) }) : hoursText(t, plannedMinutes(day))) : null}
          testId="my-shift"
        />
        <Tile label={t('smn.my.tile.in')} value={clock(day?.arrivedAt ?? null) ?? '—'} sub={day ? t('smn.my.tile.inSub') : null} testId="my-in" />
        <Tile
          label={t('smn.my.tile.late')}
          value={day?.late ? hoursText(t, day.lateMinutes) : '—'}
          sub={t('smn.my.tile.lateSub', { threshold: day?.lateThresholdMinutes ?? threshold })}
          tone={day?.late ? 'danger' : undefined}
          testId="my-late"
        />
        <Tile
          label={t('smn.my.tile.break')}
          value={hoursText(t, day?.breakMinutes ?? 0)}
          sub={day ? t('smn.my.tile.breakSub', { count: day.breakCount }) : null}
          testId="my-break"
        />
        <Tile label={t('smn.my.tile.online')} value={hoursText(t, day?.onlineMinutes ?? 0)} sub={day ? t('smn.my.tile.onlineSub') : null} testId="my-online" />
      </div>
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

type WeekQuery = ReturnType<typeof useOwnShiftReportQuery>;

/** Hafta 7 kun: smenasi bo'lmagan kun — «Dam olish» (server dam olish kunini qaytarmaydi). */
const weekRows = (monday: string, days: readonly ShiftDay[]) =>
  weekDates(monday).map((date) => ({ date, day: days.find((item) => item.date === date) ?? null }));

function WeekBody({ t, today, monday, query }: { t: Translate; today: string; monday: string; query: WeekQuery }) {
  const result = query.data;
  if (query.isPending || query.isPlaceholderData) return <p className={styles.loading} role="status"><span className={styles.ring} aria-hidden />{t('smn.loading')}</p>;
  if (query.isError && !result) return <LoadError variant="row" error={query.error} onRetry={() => void query.refetch()} title={t('smn.my.error')} />;
  if (!result) return null;
  if (!result.available) return <PendingNote testId="operator-week-pending">{t('smn.my.weekPending')}</PendingNote>;
  const summary = ownSummary(result.data);
  const rows = weekRows(monday, summary?.items ?? []);
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table} data-testid="operator-week-table">
        <thead>
          <tr>
            <th scope="col">{t('smn.col.day')}</th>
            <th scope="col">{t('smn.col.shift')}</th>
            <th scope="col">{t('smn.col.status')}</th>
            <th scope="col">{t('smn.col.arrived')}</th>
            <th scope="col">{t('smn.col.late')}</th>
            <th scope="col">{t('smn.col.break')}</th>
            <th scope="col">{t('smn.col.online')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ date, day }) => (
            <tr key={date} data-today={date === today || undefined} data-testid={`my-day-${date}`}>
              <th scope="row">
                <span className={styles.dayName}>{t(`smn.wdLong.${weekdayIndex(date)}` as TranslationKey)}</span>
                <span className={styles.daySub}>{date === today ? t('smn.my.todayShort', { date: ddmm(date) }) : ddmm(date)}</span>
              </th>
              {day ? (
                <>
                  <td>{day.start}–{day.end}{day.comment ? <span className={styles.daySub}>{day.comment}</span> : null}</td>
                  <td><TodayStatus t={t} day={day} /></td>
                  <td>{clock(day.arrivedAt) ?? '—'}</td>
                  <td data-tone={day.late ? 'danger' : undefined}>{day.late ? hoursText(t, day.lateMinutes) : '—'}</td>
                  <td>{day.breakCount ? `${hoursText(t, day.breakMinutes)} · ${t('smn.att.breakCount', { count: day.breakCount })}` : '—'}</td>
                  <td>{day.onlineMinutes ? hoursText(t, day.onlineMinutes) : '—'}</td>
                </>
              ) : (
                <>
                  <td><span className={styles.muted}>{t('smn.cell.off')}</span></td>
                  <td colSpan={5} />
                </>
              )}
            </tr>
          ))}
        </tbody>
        <WeekTotals t={t} summary={summary} />
      </table>
    </div>
  );
}

function WeekTotals({ t, summary }: { t: Translate; summary: ShiftSummary | null }) {
  const items = summary?.items ?? [];
  const arrived = items.filter((day) => day.arrivedAt).length;
  const planned = items.reduce((sum, day) => sum + plannedMinutes(day), 0);
  return (
    <tfoot data-testid="operator-week-total">
      <tr>
        <th scope="row">{t('smn.total')}</th>
        <td>{t('smn.my.totalShifts', { count: summary?.shifts ?? 0 })}</td>
        <td>{t('smn.my.totalPresent', { count: arrived })}</td>
        <td>{summary?.absentCount ? t('smn.my.totalAbsent', { count: summary.absentCount }) : null}</td>
        <td>{summary?.lateCount ? t('smn.my.totalLate', { count: summary.lateCount, minutes: hoursText(t, summary.lateMinutes) }) : '—'}</td>
        <td>{summary?.breakCount ? `${hoursText(t, summary.breakMinutes)} · ${t('smn.att.breakCount', { count: summary.breakCount })}` : '—'}</td>
        <td>{t('smn.my.totalOnline', { online: hoursText(t, summary?.onlineMinutes ?? 0), planned: hoursText(t, planned) })}</td>
      </tr>
    </tfoot>
  );
}

/** Telefon: ish joyi kompyuterda; bugungi smena va hafta ro'yxat bo'lib (Statistikam.mobil naqshi). */
function PhoneView() {
  const { t } = useTranslation();
  const today = useTashkentToday();
  const monday = mondayOf(today);
  // Dushanba ertalab kechagi (yakshanba) tungi smena davom etayotgan bo'lishi mumkin — bir kun oldindan.
  const week = useOwnShiftReportQuery(addDays(monday, -1), addDays(monday, 6));
  const result = week.data;
  const report = result?.available ? result.data : null;
  const days = ownDays(report);
  const day = currentDay(days, today);
  const rows: Array<[string, ReactNode]> = day ? [
    [t('smn.my.tile.shift'), `${day.start}–${day.end}`],
    [t('smn.col.status'), t(`smn.status.${attendanceStatus(day)}` as TranslationKey)],
    [t('smn.my.tile.in'), clock(day.arrivedAt) ?? '—'],
    [t('smn.my.tile.late'), day.late ? hoursText(t, day.lateMinutes) : '—'],
    [t('smn.my.tile.break'), hoursText(t, day.breakMinutes)],
    [t('smn.my.tile.online'), hoursText(t, day.onlineMinutes)],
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
            <p className={styles.phoneStatus}>{statusText(t, day)}</p>
            <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          </>
        )}
      </section>
      {report ? (
        <section className={styles.phoneCard} aria-labelledby="shift-phone-week">
          <h2 id="shift-phone-week">{t('smn.my.week')} <span className={styles.phoneMuted}>{rangeText(monday, addDays(monday, 6))}</span></h2>
          <dl>
            {weekRows(monday, days).map(({ date, day: item }) => (
              <div key={date}>
                <dt>{t(`smn.wd.${weekdayIndex(date)}` as TranslationKey)} {ddmm(date)}</dt>
                <dd>{item ? `${item.start}–${item.end}` : <span className={styles.phoneMuted}>{t('smn.cell.off')}</span>}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
    </OperatorPhoneStub>
  );
}
