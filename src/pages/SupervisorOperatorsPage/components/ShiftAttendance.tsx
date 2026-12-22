import { ClipboardX, Download, Info, MoreVertical } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ddmmyyyy, isSingleDay } from '../../../features/adminMetrics/lib/period';
import { usePeriod, usePeriodLabel } from '../../../features/adminMetrics/lib/usePeriod';
import { KpiCard, LiveStatus } from '../../../features/adminMetrics/ui/MetricsParts';
import shared from '../../../features/adminMetrics/ui/metrics.module.css';
import { PeriodPicker } from '../../../features/adminMetrics/ui/PeriodPicker';
import { KpiRow, ReportEmpty } from '../../../features/adminMetrics/ui/ReportParts';
import reports from '../../../features/adminMetrics/ui/reports.module.css';
import { useTeamAttendanceQuery } from '../../../features/shifts/api/shiftsQueries';
import { attendanceDaysCsv, attendanceSummaryCsv } from '../../../features/shifts/lib/attendanceCsv';
import { ddmm, hoursText } from '../../../features/shifts/lib/shiftWeek';
import { ATTENDANCE_FILTERS, attendanceCounts, matchesAttendance, parseAttendanceFilter, sortAttendance, STATUS_TONE, type AttendanceFilter } from '../../../features/shifts/lib/attendanceView';
import type { AttendanceDay, AttendanceSummary, AttendanceTotals, TeamAttendance } from '../../../features/shifts/model/shiftTypes';
import { saveCsv } from '../../../shared/api/download';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { RadioDot } from '../../../shared/ui/CheckBox/CheckBox';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import type { ShiftLayout } from './ShiftTab';
import styles from './ShiftTab.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];

/** Davomat davri: server ko'pi bilan 31 kun beradi. */
const MAX_DAYS = 31;
const clock = (iso: string | null) => (iso ? tashkentClock(Date.parse(iso)) : null);

/** KPI: katta son — soat (bir soatdan kam bo'lsa daqiqa), qolgani birlik matnida («392» + «soat 20 daq»). */
function kpiHours(t: Translate, minutes: number): { value: number; unit: string } {
  const total = Math.max(0, Math.floor(Number.isFinite(minutes) ? minutes : 0));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (!h) return { value: m, unit: t('smn.kpi.unitM') };
  return { value: h, unit: m ? t('smn.kpi.unitHm', { m }) : t('smn.kpi.unitH') };
}

/**
 * «Davomat» (nazoratchi-smena «kechikkanlar; tanaffus»; OPR-9 «kechikish va tanaffuslar hisobotda»): davr (sukut —
 * bugun), jamoa jami, filtr «Kechikkanlar / Tanaffus oshgan / Kelmadi», kunlar jadvali va (bir kundan uzun davrda)
 * operatorlar bo'yicha jami; «Eksport» — CSV. Hamma son — `GET /supervisor/attendance` javobi, ekran qayta hisoblamaydi.
 */
export function ShiftAttendance({ layout, segment }: { layout: ShiftLayout; segment: ReactNode }) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const { period, today, setPeriod } = usePeriod('today', MAX_DAYS);
  const periodLabel = usePeriodLabel(period);
  const query = useTeamAttendanceQuery(period.from, period.to);
  const filter = parseAttendanceFilter(params.get('holat'));
  const [exporting, setExporting] = useState(false);
  const phone = layout === 'phone';

  const result = query.data;
  // Davr almashganda oldingi davr sonlari ko'rinmaydi — yangisi kelguncha «hisoblanmoqda».
  const loading = query.isPending || query.isPlaceholderData;
  const data = result?.available && !loading ? result.data : null;
  const unavailable = !loading && result?.available === false;
  const failed = query.isError && !result;
  const stale = query.isError && Boolean(result);

  const setFilter = (next: AttendanceFilter) => {
    const search = new URLSearchParams(window.location.search);
    if (next === 'all') search.delete('holat');
    else search.set('holat', next);
    setParams(search, { replace: true });
  };

  const picker = <PeriodPicker period={period} today={today} onChange={setPeriod} maxDays={MAX_DAYS} />;
  const exportButton = phone ? (
    <button type="button" className={styles.iconButton} aria-haspopup="dialog" aria-label={t('rep.export')} title={t('rep.export')} disabled={!data?.items.length} onClick={() => setExporting(true)} data-testid="attendance-export">
      <MoreVertical aria-hidden />
    </button>
  ) : (
    <button type="button" className={styles.ghost} aria-haspopup="dialog" disabled={!data?.items.length} onClick={() => setExporting(true)} data-testid="attendance-export">
      <Download aria-hidden />{t('rep.export')}
    </button>
  );

  let body: ReactNode;
  if (failed) {
    body = <LoadError error={query.error} onRetry={() => void query.refetch()} title={t('smn.att.error')} />;
  } else if (loading) {
    body = <p className={shared.loadingLine} role="status"><span className={shared.spinner} aria-hidden />{t('smn.att.loading')}</p>;
  } else if (unavailable) {
    body = (
      <section className={styles.empty} data-testid="attendance-pending">
        <ClipboardX aria-hidden />
        <div>
          <p className={styles.emptyTitle}>{t('smn.att.missingTitle')}</p>
          <p className={styles.emptyText}>{t('smn.att.missingText')}</p>
        </div>
      </section>
    );
  } else if (data) {
    body = <AttendanceBody t={t} data={data} filter={filter} onFilter={setFilter} single={isSingleDay(period)} phone={phone} />;
  }

  return (
    <>
      <div className={styles.toolbar}>
        {segment}
        <div className={styles.toolbarRight}>
          {picker}
          {data && !phone ? <LiveStatus updatedAt={query.dataUpdatedAt} stale={stale} /> : null}
          {exportButton}
        </div>
      </div>
      {data && phone ? <LiveStatus updatedAt={query.dataUpdatedAt} stale={stale} /> : null}
      {body}
      {exporting && data ? <AttendanceExportDialog t={t} data={data} periodLabel={periodLabel} onClose={() => setExporting(false)} /> : null}
    </>
  );
}

interface BodyProps {
  t: Translate;
  data: TeamAttendance;
  filter: AttendanceFilter;
  onFilter: (filter: AttendanceFilter) => void;
  single: boolean;
  phone: boolean;
}

function AttendanceBody({ t, data, filter, onFilter, single, phone }: BodyProps) {
  const { items, totals } = data;
  const counts = useMemo(() => attendanceCounts(items), [items]);
  const rows = useMemo(() => sortAttendance(items.filter((day) => matchesAttendance(day, filter)), filter), [items, filter]);
  const mins = (value: number) => hoursText(t, value);

  if (!items.length) {
    return (
      <section className={styles.card} data-testid="attendance-empty">
        <ReportEmpty title={t('smn.att.emptyTitle')} text={t('smn.att.emptyText')} />
      </section>
    );
  }

  return (
    <>
      <KpiRow testId="attendance-kpis">
        <KpiCard label={t('smn.kpi.shifts')} value={totals.shifts} sub={t('smn.kpi.shiftsSub', { present: totals.present, pending: totals.pending })} testId="kpi-shifts" />
        <KpiCard
          label={t('smn.kpi.late')}
          value={totals.late}
          sub={totals.missing ? t('smn.kpi.lateSubMissing', { minutes: mins(totals.lateMinutes), missing: totals.missing }) : t('smn.kpi.lateSub', { minutes: mins(totals.lateMinutes) })}
          testId="kpi-late"
        />
        <KpiCard label={t('smn.kpi.absent')} value={totals.absent} sub={t('smn.kpi.absentSub')} testId="kpi-absent" />
        <KpiCard label={t('smn.kpi.breakOver')} value={totals.breakOver} sub={t('smn.kpi.breakOverSub', { minutes: mins(totals.breakOverMinutes), total: mins(totals.breakMinutes) })} testId="kpi-break" />
        <KpiCard label={t('smn.kpi.worked')} {...kpiHours(t, totals.workedMinutes)} sub={t('smn.kpi.workedSub', { planned: mins(totals.plannedMinutes), early: totals.earlyLeave })} testId="kpi-worked" />
      </KpiRow>
      <section className={styles.card} aria-labelledby="attendance-title" data-testid="attendance-days">
        <div className={styles.cardHead}>
          <div className={styles.cardTitle}>
            <h2 id="attendance-title">{t('smn.att.title')}</h2>
            <p>{t('smn.att.sub', { at: tashkentClock(Date.parse(data.generatedAt)), grace: data.graceMinutes })}</p>
          </div>
        </div>
        <div className={styles.filters} role="tablist" aria-label={t('smn.att.filters')}>
          {ATTENDANCE_FILTERS.map((key) => (
            <button key={key} type="button" role="tab" className={styles.filter} aria-selected={filter === key} onClick={() => onFilter(key)} data-testid={`attendance-filter-${key}`}>
              {t(`smn.filter.${key}` as TranslationKey)}<span className={styles.count}>{counts[key]}</span>
            </button>
          ))}
        </div>
        {phone ? <DayCards t={t} rows={rows} single={single} /> : <DayTable t={t} rows={rows} single={single} />}
        <ul className={styles.foot}>
          <li>{t('smn.att.foot.late', { grace: data.graceMinutes })}</li>
          <li>{t('smn.att.foot.break')}</li>
          <li>{t('smn.att.foot.worked')}</li>
          <li>{t('smn.foot.tz')}</li>
        </ul>
      </section>
      {single ? null : (
        <section className={styles.card} aria-labelledby="attendance-operators" data-testid="attendance-operators">
          <div className={styles.cardHead}>
            <div className={styles.cardTitle}>
              <h2 id="attendance-operators">{t('smn.att.byOperator')}</h2>
              <p>{t('smn.att.byOperatorSub', { from: ddmmyyyy(data.from), to: ddmmyyyy(data.to) })}</p>
            </div>
          </div>
          {phone ? <SummaryCards t={t} operators={data.operators} /> : <SummaryTable t={t} operators={data.operators} totals={totals} />}
        </section>
      )}
    </>
  );
}

function StatusBadge({ t, day }: { t: Translate; day: AttendanceDay }) {
  return <Badge tone={STATUS_TONE[day.status]} testId="attendance-status">{t(`smn.status.${day.status}` as TranslationKey)}</Badge>;
}

const onBreak = (day: AttendanceDay) => day.breaks.some((item) => item.to === null);

function LateCell({ t, day }: { t: Translate; day: AttendanceDay }) {
  if (day.status === 'LATE') return <span className={styles.danger}>{hoursText(t, day.lateMinutes)}</span>;
  if (day.status === 'MISSING') return <span className={styles.pair} data-tone="danger"><span>{hoursText(t, day.lateMinutes)}</span><span>{t('smn.att.notYet')}</span></span>;
  return <span className={styles.none}>—</span>;
}

function BreakCell({ t, day }: { t: Translate; day: AttendanceDay }) {
  if (!day.breakCount && !day.shift) return <span className={styles.none}>—</span>;
  const sub = [
    day.breakCount ? t('smn.att.breakCount', { count: day.breakCount }) : null,
    day.shift ? t('smn.att.breakAllowed', { minutes: hoursText(t, day.shift.breakMinutes) }) : null,
  ].filter(Boolean).join(' · ');
  return (
    <span className={styles.pair} data-tone={day.breakOverMinutes > 0 ? 'warning' : undefined}>
      <span>
        {hoursText(t, day.breakMinutes)}
        {day.breakOverMinutes > 0 ? ` (+${hoursText(t, day.breakOverMinutes)})` : ''}
      </span>
      <span>{onBreak(day) ? t('smn.att.onBreak') : sub}</span>
    </span>
  );
}

function ShiftCell({ t, day }: { t: Translate; day: AttendanceDay }) {
  if (!day.shift) return <span className={styles.none}>{t('smn.cell.off')}</span>;
  return (
    <span className={styles.pair}>
      <span>{day.shift.start}–{day.shift.end}</span>
      <span>{t('smn.cell.break', { m: day.shift.breakMinutes })}</span>
    </span>
  );
}

function OutCell({ t, day }: { t: Translate; day: AttendanceDay }) {
  const out = clock(day.checkOutAt);
  if (!out) return <span className={styles.none}>—</span>;
  return (
    <span className={styles.pair} data-tone={day.earlyLeaveMinutes > 0 ? 'danger' : undefined}>
      <span>{out}</span>
      {day.earlyLeaveMinutes > 0 ? <span>{t('smn.att.early', { minutes: hoursText(t, day.earlyLeaveMinutes) })}</span> : null}
    </span>
  );
}

function DayTable({ t, rows, single }: { t: Translate; rows: readonly AttendanceDay[]; single: boolean }) {
  const columns = single ? 8 : 9;
  return (
    <div className={styles.tableScroll}>
      <table className={styles.table} data-testid="attendance-table">
        <thead>
          <tr>
            <th scope="col">{t('smn.col.operator')}</th>
            {single ? null : <th scope="col">{t('smn.col.date')}</th>}
            <th scope="col">{t('smn.col.shift')}</th>
            <th scope="col">{t('smn.col.status')}</th>
            <th scope="col">{t('smn.col.checkIn')}</th>
            <th scope="col">{t('smn.col.late')}</th>
            <th scope="col">{t('smn.col.break')}</th>
            <th scope="col">{t('smn.col.checkOut')}</th>
            <th scope="col" className={styles.num}>{t('smn.col.worked')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.length ? rows.map((day) => (
            <tr key={`${day.operatorId}|${day.date}`} data-testid={`attendance-row-${day.operatorId}-${day.date}`}>
              <td><strong>{shortPersonName(day.name)}</strong></td>
              {single ? null : <td>{ddmmyyyy(day.date)}</td>}
              <td><ShiftCell t={t} day={day} /></td>
              <td><StatusBadge t={t} day={day} /></td>
              <td data-testid="attendance-checkin">{clock(day.checkInAt) ?? <span className={styles.none}>—</span>}</td>
              <td data-testid="attendance-late"><LateCell t={t} day={day} /></td>
              <td data-testid="attendance-break"><BreakCell t={t} day={day} /></td>
              <td><OutCell t={t} day={day} /></td>
              <td className={styles.num} data-testid="attendance-worked">{hoursText(t, day.workedMinutes)}</td>
            </tr>
          )) : (
            <tr className={styles.messageRow}><td colSpan={columns}><p className={styles.note}><Info aria-hidden />{t('smn.att.noRows')}</p></td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function DayCards({ t, rows, single }: { t: Translate; rows: readonly AttendanceDay[]; single: boolean }) {
  if (!rows.length) return <p className={styles.note}><Info aria-hidden />{t('smn.att.noRows')}</p>;
  return (
    <ul className={styles.mList} data-testid="attendance-cards">
      {rows.map((day) => (
        <li key={`${day.operatorId}|${day.date}`} data-testid={`attendance-row-${day.operatorId}-${day.date}`}>
          <div className={styles.mTop}>
            <span>
              <strong>{shortPersonName(day.name)}</strong>
              <small>
                {single ? '' : `${ddmm(day.date)} · `}
                {day.shift ? `${day.shift.start}–${day.shift.end}` : t('smn.cell.off')}
              </small>
            </span>
            <StatusBadge t={t} day={day} />
          </div>
          <dl className={styles.facts}>
            <div><dt>{t('smn.col.checkIn')}</dt><dd>{clock(day.checkInAt) ?? '—'}</dd></div>
            <div><dt>{t('smn.col.late')}</dt><dd data-tone={day.lateMinutes > 0 ? 'danger' : undefined}>{day.lateMinutes > 0 ? hoursText(t, day.lateMinutes) : '—'}</dd></div>
            <div><dt>{t('smn.col.break')}</dt><dd data-tone={day.breakOverMinutes > 0 ? 'danger' : undefined}>{hoursText(t, day.breakMinutes)}{day.breakOverMinutes > 0 ? ` (+${hoursText(t, day.breakOverMinutes)})` : ''}</dd></div>
            <div><dt>{t('smn.col.worked')}</dt><dd>{hoursText(t, day.workedMinutes)}</dd></div>
          </dl>
        </li>
      ))}
    </ul>
  );
}

function CountPair({ t, count, minutes, tone }: { t: Translate; count: number; minutes: number; tone: 'danger' | 'warning' }) {
  if (!count) return <span className={styles.none}>0</span>;
  return (
    <span className={styles.pair} data-end data-tone={tone}>
      <span>{count}</span>
      <span>{hoursText(t, minutes)}</span>
    </span>
  );
}

function SummaryTable({ t, operators, totals }: { t: Translate; operators: readonly AttendanceSummary[]; totals: AttendanceTotals }) {
  const sorted = [...operators].sort((a, b) => a.name.localeCompare(b.name, 'uz'));
  const row = (item: AttendanceTotals) => (
    <>
      <td className={styles.num}>{item.shifts}</td>
      <td className={styles.num}>{item.present}</td>
      <td className={styles.num}><CountPair t={t} count={item.late} minutes={item.lateMinutes} tone="danger" /></td>
      <td className={styles.num}>{item.absent ? <span className={styles.danger}>{item.absent}</span> : <span className={styles.none}>0</span>}</td>
      <td className={styles.num}><CountPair t={t} count={item.breakOver} minutes={item.breakOverMinutes} tone="warning" /></td>
      <td className={styles.num}><CountPair t={t} count={item.earlyLeave} minutes={item.earlyLeaveMinutes} tone="danger" /></td>
      <td className={styles.num}>
        <span className={styles.pair} data-end>
          <span>{hoursText(t, item.workedMinutes)}</span>
          <span>{t('smn.att.planned', { minutes: hoursText(t, item.plannedMinutes) })}</span>
        </span>
      </td>
    </>
  );
  return (
    <div className={styles.tableScroll}>
      <table className={styles.table} data-testid="attendance-summary">
        <thead>
          <tr>
            <th scope="col">{t('smn.col.operator')}</th>
            <th scope="col" className={styles.num}>{t('smn.col.shifts')}</th>
            <th scope="col" className={styles.num}>{t('smn.col.present')}</th>
            <th scope="col" className={styles.num}>{t('smn.col.lateCount')}</th>
            <th scope="col" className={styles.num}>{t('smn.col.absent')}</th>
            <th scope="col" className={styles.num}>{t('smn.col.breakOver')}</th>
            <th scope="col" className={styles.num}>{t('smn.col.early')}</th>
            <th scope="col" className={styles.num}>{t('smn.col.worked')}</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((item) => (
            <tr key={item.operatorId} data-testid={`attendance-summary-${item.operatorId}`}>
              <td><strong>{shortPersonName(item.name)}</strong></td>
              {row(item)}
            </tr>
          ))}
          <tr data-total data-testid="attendance-summary-total">
            <td>{t('smn.csv.total')}</td>
            {row(totals)}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function SummaryCards({ t, operators }: { t: Translate; operators: readonly AttendanceSummary[] }) {
  const sorted = [...operators].sort((a, b) => a.name.localeCompare(b.name, 'uz'));
  return (
    <ul className={styles.mList}>
      {sorted.map((item) => (
        <li key={item.operatorId} data-testid={`attendance-summary-${item.operatorId}`}>
          <div className={styles.mTop}>
            <span>
              <strong>{shortPersonName(item.name)}</strong>
              <small>{t('smn.att.summaryLine', { shifts: item.shifts, present: item.present })}</small>
            </span>
          </div>
          <dl className={styles.facts}>
            <div><dt>{t('smn.col.lateCount')}</dt><dd data-tone={item.late ? 'danger' : undefined}>{item.late ? `${item.late} · ${hoursText(t, item.lateMinutes)}` : '0'}</dd></div>
            <div><dt>{t('smn.col.absent')}</dt><dd data-tone={item.absent ? 'danger' : undefined}>{item.absent}</dd></div>
            <div><dt>{t('smn.col.breakOver')}</dt><dd>{item.breakOver ? `${item.breakOver} · ${hoursText(t, item.breakOverMinutes)}` : '0'}</dd></div>
            <div><dt>{t('smn.col.worked')}</dt><dd>{hoursText(t, item.workedMinutes)}</dd></div>
          </dl>
        </li>
      ))}
    </ul>
  );
}

type ExportKind = 'summary' | 'days';

/** Eksport oynasi (hisobotlar eksportidek): davr, ikki fayldan biri, CSV — UTF-8, «;». */
function AttendanceExportDialog({ t, data, periodLabel, onClose }: { t: Translate; data: TeamAttendance; periodLabel: string; onClose: () => void }) {
  const [kind, setKind] = useState<ExportKind>('summary');
  const files = {
    summary: () => attendanceSummaryCsv(data, t),
    days: () => attendanceDaysCsv(data, t),
  };
  const counts: Record<ExportKind, number> = { summary: data.operators.length, days: data.items.length };
  const download = () => {
    const file = files[kind]();
    saveCsv(file.csv, file.fileName);
    onClose();
  };
  return (
    <Dialog
      open
      title={t('smn.export.title')}
      description={t('rep.export.desc')}
      icon={<Download />}
      width={520}
      onClose={onClose}
      testId="attendance-export-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose}>{t('rep.export.cancel')}</DialogCancel>
          <DialogPrimary onClick={download} shortcut={false} icon={<Download />}>{t('rep.export.download')}</DialogPrimary>
        </>
      )}
    >
      <div className={reports.exportBody}>
        <div className={reports.exportField}>
          <span className={reports.exportLabel}>{t('rep.export.period')}</span>
          <span className={reports.exportValue}>{periodLabel}</span>
        </div>
        <fieldset className={reports.exportSet}>
          <legend>{t('rep.export.what')}</legend>
          {(['summary', 'days'] as const).map((key) => (
            <label key={key} className={reports.exportOption} data-checked={kind === key || undefined}>
              <RadioDot name="attendance-export" checked={kind === key} onChange={() => setKind(key)} data-testid={`attendance-export-${key}`} />
              <span className={reports.exportOptionText}>
                <strong>{t(`smn.export.${key}` as TranslationKey)}</strong>
                <span>{t('smn.export.rows', { count: counts[key] })}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <p className={reports.exportNote}><Info aria-hidden /><span>{t('smn.export.note')}</span></p>
      </div>
    </Dialog>
  );
}
