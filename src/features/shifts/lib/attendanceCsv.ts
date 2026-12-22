import type { TranslationKey } from '../../../shared/i18n/translations';
import { buildCsv, csvFileName, formatCsvDate, type CsvColumn } from '../../../shared/lib/csv';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import type { AttendanceDay, AttendanceSummary, AttendanceTotals, TeamAttendance } from '../model/shiftTypes';

/**
 * Davomat CSV (hujjat-statistika-csv formati: BOM, «;», CRLF, sonlar butun). Ikki fayl: operatorlar bo'yicha jami
 * (oxirida «Jami» — serverning `totals`) va kunlar bo'yicha (har operator × kun). Hamma son serverdan, o'zgarishsiz.
 */
type Translate = (key: TranslationKey) => string;

const clock = (value: string | null) => (value ? tashkentClock(Date.parse(value)) : '');

type SummaryRow = AttendanceTotals & { operatorId: string; name: string };

export function attendanceSummaryCsv(data: TeamAttendance, t: Translate) {
  const columns: CsvColumn<SummaryRow>[] = [
    { header: t('smn.csv.operatorId'), value: (row) => row.operatorId },
    { header: t('smn.csv.operator'), value: (row) => row.name },
    { header: t('smn.csv.shifts'), value: (row) => row.shifts },
    { header: t('smn.csv.present'), value: (row) => row.present },
    { header: t('smn.csv.onTime'), value: (row) => row.onTime },
    { header: t('smn.csv.lateCount'), value: (row) => row.late },
    { header: t('smn.csv.lateMinutes'), value: (row) => row.lateMinutes },
    { header: t('smn.csv.missing'), value: (row) => row.missing },
    { header: t('smn.csv.absent'), value: (row) => row.absent },
    { header: t('smn.csv.breakMinutes'), value: (row) => row.breakMinutes },
    { header: t('smn.csv.breakOverCount'), value: (row) => row.breakOver },
    { header: t('smn.csv.breakOverMinutes'), value: (row) => row.breakOverMinutes },
    { header: t('smn.csv.earlyCount'), value: (row) => row.earlyLeave },
    { header: t('smn.csv.earlyMinutes'), value: (row) => row.earlyLeaveMinutes },
    { header: t('smn.csv.workedMinutes'), value: (row) => row.workedMinutes },
    { header: t('smn.csv.plannedMinutes'), value: (row) => row.plannedMinutes },
  ];
  const rows: SummaryRow[] = [...data.operators].sort((a: AttendanceSummary, b: AttendanceSummary) => a.name.localeCompare(b.name, 'uz'));
  return {
    csv: buildCsv(columns, [...rows, { ...data.totals, operatorId: '', name: t('smn.csv.total') }]),
    fileName: csvFileName(t('smn.csv.summaryPrefix'), data.from, data.to),
    rows: rows.length,
  };
}

export function attendanceDaysCsv(data: TeamAttendance, t: Translate) {
  const columns: CsvColumn<AttendanceDay>[] = [
    { header: t('smn.csv.date'), value: (row) => formatCsvDate(row.date) },
    { header: t('smn.csv.operatorId'), value: (row) => row.operatorId },
    { header: t('smn.csv.operator'), value: (row) => row.name },
    { header: t('smn.csv.shiftStart'), value: (row) => row.shift?.start ?? '' },
    { header: t('smn.csv.shiftEnd'), value: (row) => row.shift?.end ?? '' },
    { header: t('smn.csv.breakAllowed'), value: (row) => row.shift?.breakMinutes ?? null },
    { header: t('smn.csv.status'), value: (row) => t(`smn.status.${row.status}` as TranslationKey) },
    { header: t('smn.csv.checkIn'), value: (row) => clock(row.checkInAt) },
    { header: t('smn.csv.checkOut'), value: (row) => clock(row.checkOutAt) },
    { header: t('smn.csv.lateMinutes'), value: (row) => row.lateMinutes },
    { header: t('smn.csv.breakMinutes'), value: (row) => row.breakMinutes },
    { header: t('smn.csv.breakCount'), value: (row) => row.breakCount },
    { header: t('smn.csv.breakOverMinutes'), value: (row) => row.breakOverMinutes },
    { header: t('smn.csv.earlyMinutes'), value: (row) => row.earlyLeaveMinutes },
    { header: t('smn.csv.workedMinutes'), value: (row) => row.workedMinutes },
  ];
  const rows = [...data.items].sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name, 'uz'));
  return {
    csv: buildCsv(columns, rows),
    fileName: csvFileName(t('smn.csv.daysPrefix'), data.from, data.to),
    rows: rows.length,
  };
}
