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
import { useShiftCsvMutation, useTeamShiftReportQuery } from '../../../features/shifts/api/shiftsQueries';
import { ddmm, hoursText } from '../../../features/shifts/lib/shiftWeek';
import {
  ATTENDANCE_FILTERS,
  attendanceCounts,
  attendanceStatus,
  matchesAttendance,
  operatorLabel,
  parseAttendanceFilter,
  plannedMinutes,
  reportDays,
  shiftTotals,
  sortAttendance,
  STATUS_TONE,
  type AttendanceFilter,
  type ShiftTotals,
} from '../../../features/shifts/lib/attendanceView';
import type { ShiftDay, ShiftReport, ShiftSummary } from '../../../features/shifts/model/shiftTypes';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import type { ShiftLayout } from './ShiftTab';
import styles from './ShiftTab.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];

/** Hisobot davri: backend ko'pi bilan 62 kun beradi (`OPERATOR_SHIFT_MAX_PERIOD_DAYS`). */
const MAX_DAYS = 62;
const clock = (iso: string | null) => (iso ? tashkentClock(Date.parse(iso)) : null);
const nameOf = (item: { operatorId: string; operatorName: string | null }) => shortPersonName(operatorLabel(item));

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
 * bugun), jamoa jami, filtr «Kechikkanlar / Tanaffus / Kelmadi», smenalar jadvali va (bir kundan uzun davrda)
 * operatorlar bo'yicha jami; «Eksport» — server CSV si. Hamma son — `GET /supervisor/shifts/report` javobi, ekran
 * qayta hisoblamaydi (jamoa jami — operatorlar jamining yig'indisi).
 */
export function ShiftAttendance({ layout, segment }: { layout: ShiftLayout; segment: ReactNode }) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const { period, today, setPeriod } = usePeriod('today', MAX_DAYS);
  const periodLabel = usePeriodLabel(period);
  const query = useTeamShiftReportQuery(period.from, period.to);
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
  const hasRows = Boolean(data?.operators.length);

  const setFilter = (next: AttendanceFilter) => {
    const search = new URLSearchParams(window.location.search);
    if (next === 'all') search.delete('holat');
    else search.set('holat', next);
    setParams(search, { replace: true });
  };

  const picker = <PeriodPicker period={period} today={today} onChange={setPeriod} maxDays={MAX_DAYS} />;
  const exportButton = phone ? (
    <button type="button" className={styles.iconButton} aria-haspopup="dialog" aria-label={t('rep.export')} title={t('rep.export')} disabled={!hasRows} onClick={() => setExporting(true)} data-testid="attendance-export">
      <MoreVertical aria-hidden />
    </button>
  ) : (
    <button type="button" className={styles.ghost} aria-haspopup="dialog" disabled={!hasRows} onClick={() => setExporting(true)} data-testid="attendance-export">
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
      {exporting && data ? <ExportDialog t={t} from={data.from} to={data.to} periodLabel={periodLabel} rows={reportDays(data).length} onClose={() => setExporting(false)} /> : null}
    </>
  );
}

interface BodyProps {
  t: Translate;
  data: ShiftReport;
  filter: AttendanceFilter;
  onFilter: (filter: AttendanceFilter) => void;
  single: boolean;
  phone: boolean;
}

function AttendanceBody({ t, data, filter, onFilter, single, phone }: BodyProps) {
  const items = useMemo(() => reportDays(data), [data]);
  const totals = useMemo(() => shiftTotals(data.operators), [data]);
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
        <KpiCard label={t('smn.kpi.shifts')} value={totals.shifts} sub={t('smn.kpi.shiftsSub', { arrived: totals.arrived, pending: totals.pending + totals.missing })} testId="kpi-shifts" />
        <KpiCard label={t('smn.kpi.late')} value={totals.lateCount} sub={t('smn.kpi.lateSub', { minutes: mins(totals.lateMinutes), threshold: data.lateThresholdMinutes })} testId="kpi-late" />
        <KpiCard label={t('smn.kpi.absent')} value={totals.absentCount} sub={totals.missing ? t('smn.kpi.absentSubMissing', { missing: totals.missing }) : t('smn.kpi.absentSub')} testId="kpi-absent" />
        <KpiCard label={t('smn.kpi.breaks')} value={totals.breakCount} sub={t('smn.kpi.breaksSub', { minutes: mins(totals.breakMinutes) })} testId="kpi-break" />
        <KpiCard label={t('smn.kpi.online')} {...kpiHours(t, totals.onlineMinutes)} sub={t('smn.kpi.onlineSub', { planned: mins(totals.plannedMinutes) })} testId="kpi-online" />
      </KpiRow>
      <section className={styles.card} aria-labelledby="attendance-title" data-testid="attendance-days">
        <div className={styles.cardHead}>
          <div className={styles.cardTitle}>
            <h2 id="attendance-title">{t('smn.att.title')}</h2>
            <p data-testid="attendance-threshold">{t('smn.att.sub', { threshold: data.lateThresholdMinutes })}</p>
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
          <li>{t('smn.att.foot.late', { threshold: data.lateThresholdMinutes })}</li>
          <li>{t('smn.att.foot.break')}</li>
          <li>{t('smn.att.foot.online')}</li>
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

function StatusBadge({ t, day }: { t: Translate; day: ShiftDay }) {
  const status = attendanceStatus(day);
  return <Badge tone={STATUS_TONE[status]} testId="attendance-status">{t(`smn.status.${status}` as TranslationKey)}</Badge>;
}

function LateCell({ t, day }: { t: Translate; day: ShiftDay }) {
  if (day.late) {
    return (
      <span className={styles.pair} data-tone="danger">
        <span>{hoursText(t, day.lateMinutes)}</span>
        <span>{t('smn.att.threshold', { m: day.lateThresholdMinutes })}</span>
      </span>
    );
  }
  return <span className={styles.none}>—</span>;
}

function BreakCell({ t, day }: { t: Translate; day: ShiftDay }) {
  if (!day.breakCount) return <span className={styles.none}>—</span>;
  return (
    <span className={styles.pair}>
      <span>{hoursText(t, day.breakMinutes)}</span>
      <span>{t('smn.att.breakCount', { count: day.breakCount })}</span>
    </span>
  );
}

function ShiftCell({ t, day }: { t: Translate; day: ShiftDay }) {
  return (
    <span className={styles.pair}>
      <span>{day.start}–{day.end}</span>
      <span>{t(`smn.shiftStatus.${day.status}` as TranslationKey)}</span>
    </span>
  );
}

function DayTable({ t, rows, single }: { t: Translate; rows: readonly ShiftDay[]; single: boolean }) {
  const columns = single ? 7 : 8;
  return (
    <div className={styles.tableScroll}>
      <table className={styles.table} data-testid="attendance-table">
        <thead>
          <tr>
            <th scope="col">{t('smn.col.operator')}</th>
            {single ? null : <th scope="col">{t('smn.col.date')}</th>}
            <th scope="col">{t('smn.col.shift')}</th>
            <th scope="col">{t('smn.col.status')}</th>
            <th scope="col">{t('smn.col.arrived')}</th>
            <th scope="col">{t('smn.col.late')}</th>
            <th scope="col">{t('smn.col.break')}</th>
            <th scope="col" className={styles.num}>{t('smn.col.online')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.length ? rows.map((day) => (
            <tr key={day.id} data-testid={`attendance-row-${day.operatorId}-${day.date}`}>
              <td><strong>{nameOf(day)}</strong></td>
              {single ? null : <td>{ddmmyyyy(day.date)}</td>}
              <td><ShiftCell t={t} day={day} /></td>
              <td><StatusBadge t={t} day={day} /></td>
              <td data-testid="attendance-arrived">{clock(day.arrivedAt) ?? <span className={styles.none}>—</span>}</td>
              <td data-testid="attendance-late"><LateCell t={t} day={day} /></td>
              <td data-testid="attendance-break"><BreakCell t={t} day={day} /></td>
              <td className={styles.num} data-testid="attendance-online">{hoursText(t, day.onlineMinutes)}</td>
            </tr>
          )) : (
            <tr className={styles.messageRow}><td colSpan={columns}><p className={styles.note}><Info aria-hidden />{t('smn.att.noRows')}</p></td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function DayCards({ t, rows, single }: { t: Translate; rows: readonly ShiftDay[]; single: boolean }) {
  if (!rows.length) return <p className={styles.note}><Info aria-hidden />{t('smn.att.noRows')}</p>;
  return (
    <ul className={styles.mList} data-testid="attendance-cards">
      {rows.map((day) => (
        <li key={day.id} data-testid={`attendance-row-${day.operatorId}-${day.date}`}>
          <div className={styles.mTop}>
            <span>
              <strong>{nameOf(day)}</strong>
              <small>{single ? '' : `${ddmm(day.date)} · `}{day.start}–{day.end}</small>
            </span>
            <StatusBadge t={t} day={day} />
          </div>
          <dl className={styles.facts}>
            <div><dt>{t('smn.col.arrived')}</dt><dd>{clock(day.arrivedAt) ?? '—'}</dd></div>
            <div><dt>{t('smn.col.late')}</dt><dd data-tone={day.late ? 'danger' : undefined}>{day.late ? hoursText(t, day.lateMinutes) : '—'}</dd></div>
            <div><dt>{t('smn.col.break')}</dt><dd>{day.breakCount ? `${hoursText(t, day.breakMinutes)} · ${t('smn.att.breakCount', { count: day.breakCount })}` : '—'}</dd></div>
            <div><dt>{t('smn.col.online')}</dt><dd>{hoursText(t, day.onlineMinutes)}</dd></div>
          </dl>
        </li>
      ))}
    </ul>
  );
}

function CountPair({ t, count, minutes, tone }: { t: Translate; count: number; minutes: number; tone?: 'danger' }) {
  if (!count) return <span className={styles.none}>0</span>;
  return (
    <span className={styles.pair} data-end data-tone={tone}>
      <span>{count}</span>
      <span>{hoursText(t, minutes)}</span>
    </span>
  );
}

type SummaryRow = Pick<ShiftTotals, 'shifts' | 'lateCount' | 'lateMinutes' | 'absentCount' | 'breakCount' | 'breakMinutes' | 'onlineMinutes'> & { planned: number; arrived: number };

const summaryRow = (summary: ShiftSummary): SummaryRow => ({
  ...summary,
  arrived: summary.items.filter((day) => day.arrivedAt).length,
  planned: summary.items.reduce((sum, day) => sum + plannedMinutes(day), 0),
});

function SummaryTable({ t, operators, totals }: { t: Translate; operators: readonly ShiftSummary[]; totals: ShiftTotals }) {
  const sorted = [...operators].sort((a, b) => operatorLabel(a).localeCompare(operatorLabel(b), 'uz'));
  const row = (item: SummaryRow) => (
    <>
      <td className={styles.num}>{item.shifts}</td>
      <td className={styles.num}>{item.arrived}</td>
      <td className={styles.num}><CountPair t={t} count={item.lateCount} minutes={item.lateMinutes} tone="danger" /></td>
      <td className={styles.num}>{item.absentCount ? <span className={styles.danger}>{item.absentCount}</span> : <span className={styles.none}>0</span>}</td>
      <td className={styles.num}><CountPair t={t} count={item.breakCount} minutes={item.breakMinutes} /></td>
      <td className={styles.num}>
        <span className={styles.pair} data-end>
          <span>{hoursText(t, item.onlineMinutes)}</span>
          <span>{t('smn.att.planned', { minutes: hoursText(t, item.planned) })}</span>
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
            <th scope="col" className={styles.num}>{t('smn.col.breaks')}</th>
            <th scope="col" className={styles.num}>{t('smn.col.online')}</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((item) => (
            <tr key={item.operatorId} data-testid={`attendance-summary-${item.operatorId}`}>
              <td><strong>{nameOf(item)}</strong></td>
              {row(summaryRow(item))}
            </tr>
          ))}
          <tr data-total data-testid="attendance-summary-total">
            <td>{t('smn.total')}</td>
            {row({ ...totals, planned: totals.plannedMinutes })}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function SummaryCards({ t, operators }: { t: Translate; operators: readonly ShiftSummary[] }) {
  const sorted = [...operators].sort((a, b) => operatorLabel(a).localeCompare(operatorLabel(b), 'uz'));
  return (
    <ul className={styles.mList}>
      {sorted.map((item) => {
        const row = summaryRow(item);
        return (
          <li key={item.operatorId} data-testid={`attendance-summary-${item.operatorId}`}>
            <div className={styles.mTop}>
              <span>
                <strong>{nameOf(item)}</strong>
                <small>{t('smn.att.summaryLine', { shifts: row.shifts, present: row.arrived })}</small>
              </span>
            </div>
            <dl className={styles.facts}>
              <div><dt>{t('smn.col.lateCount')}</dt><dd data-tone={row.lateCount ? 'danger' : undefined}>{row.lateCount ? `${row.lateCount} · ${hoursText(t, row.lateMinutes)}` : '0'}</dd></div>
              <div><dt>{t('smn.col.absent')}</dt><dd data-tone={row.absentCount ? 'danger' : undefined}>{row.absentCount}</dd></div>
              <div><dt>{t('smn.col.breaks')}</dt><dd>{row.breakCount ? `${row.breakCount} · ${hoursText(t, row.breakMinutes)}` : '0'}</dd></div>
              <div><dt>{t('smn.col.online')}</dt><dd>{hoursText(t, row.onlineMinutes)}</dd></div>
            </dl>
          </li>
        );
      })}
    </ul>
  );
}

/** Eksport oynasi (hisobotlar eksportidek): davr va fayl tarkibi; CSV ni server tayyorlaydi va auditga yozadi. */
function ExportDialog({ t, from, to, periodLabel, rows, onClose }: { t: Translate; from: string; to: string; periodLabel: string; rows: number; onClose: () => void }) {
  const csv = useShiftCsvMutation();
  const [error, setError] = useState<string | null>(null);
  const download = () => {
    setError(null);
    csv.mutate({ from, to }, { onSuccess: onClose, onError: (reason) => setError(getApiErrorMessage(reason)) });
  };
  return (
    <Dialog
      open
      title={t('smn.export.title')}
      description={t('rep.export.desc')}
      icon={<Download />}
      width={520}
      locked={csv.isPending}
      onClose={onClose}
      testId="attendance-export-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={csv.isPending}>{t('rep.export.cancel')}</DialogCancel>
          <DialogPrimary onClick={download} shortcut={false} saving={csv.isPending} savingLabel={t('smn.export.saving')} icon={<Download />}>{t('rep.export.download')}</DialogPrimary>
        </>
      )}
    >
      <div className={reports.exportBody}>
        <div className={reports.exportField}>
          <span className={reports.exportLabel}>{t('rep.export.period')}</span>
          <span className={reports.exportValue}>{periodLabel}</span>
        </div>
        <div className={reports.exportField}>
          <span className={reports.exportLabel}>{t('rep.export.what')}</span>
          <span className={reports.exportValue} data-testid="attendance-export-rows">{t('smn.export.rows', { count: rows })}</span>
        </div>
        <p className={reports.exportNote}><Info aria-hidden /><span>{t('smn.export.note')}</span></p>
        {error ? <p className={styles.error} role="alert" data-testid="attendance-export-error">{error}</p> : null}
      </div>
    </Dialog>
  );
}
