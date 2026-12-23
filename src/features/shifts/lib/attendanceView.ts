import type { AttendanceStatus, ShiftDay, ShiftReport, ShiftSummary } from '../model/shiftTypes';

/**
 * Davomat (ish vaqti hisoboti) ko'rinishi — nazoratchi-smena «haftalik; kechikkanlar; tanaffus». Sonlar serverniki
 * (BE-88 `GET /supervisor/shifts/report`); bu yerda faqat ekrandagi holat nomi, filtr, tartib, rang va jamoa jami
 * (operatorlar jamining yig'indisi).
 */

/**
 * Ekrandagi holat: server `absent` — «Kelmadi»; kelgan — `late` bo'yicha «Kechikdi» / «O‘z vaqtida»; kelmagan —
 * smena boshlanmagan (`PLANNED`) «Boshlanmagan», davom etmoqda (`ACTIVE`) «Hali kelmadi».
 */
export function attendanceStatus(day: Pick<ShiftDay, 'status' | 'arrivedAt' | 'late' | 'absent'>): AttendanceStatus {
  if (day.absent) return 'ABSENT';
  if (day.arrivedAt) return day.late ? 'LATE' : 'ON_TIME';
  return day.status === 'PLANNED' ? 'PENDING' : 'MISSING';
}

export const ATTENDANCE_FILTERS = ['all', 'late', 'breaks', 'absent'] as const;
export type AttendanceFilter = (typeof ATTENDANCE_FILTERS)[number];

export const parseAttendanceFilter = (value: string | null): AttendanceFilter =>
  ((ATTENDANCE_FILTERS as readonly string[]).includes(value ?? '') ? value as AttendanceFilter : 'all');

/** «Kechikkanlar» — server `late`; «Tanaffus» — smena ichida tanaffus olgan; «Kelmadi» — server `absent`. */
export function matchesAttendance(day: ShiftDay, filter: AttendanceFilter): boolean {
  switch (filter) {
    case 'late':
      return day.late;
    case 'breaks':
      return day.breakCount > 0;
    case 'absent':
      return day.absent;
    default:
      return true;
  }
}

export function attendanceCounts(days: readonly ShiftDay[]): Record<AttendanceFilter, number> {
  return {
    all: days.length,
    late: days.filter((day) => matchesAttendance(day, 'late')).length,
    breaks: days.filter((day) => matchesAttendance(day, 'breaks')).length,
    absent: days.filter((day) => matchesAttendance(day, 'absent')).length,
  };
}

/** Diqqat talab qiladigani tepada: hali kelmagan, kechikkan, kelmagan, keyin o'z vaqtida, boshlanmagan. */
const ORDER: Record<AttendanceStatus, number> = { MISSING: 0, LATE: 1, ABSENT: 2, ON_TIME: 3, PENDING: 4 };

/** Ism: server `operatorName` (bo'lmasa — ID). */
export const operatorLabel = (item: { operatorId: string; operatorName: string | null }) => item.operatorName?.trim() || item.operatorId;

/**
 * Tartib: sana (yangisi tepada), keyin holat; «Kechikkanlar» — kechikish ko'pidan ozga; «Tanaffus» — tanaffus vaqti
 * ko'pidan ozga. Ism — o'zbek alifbosi tartibida.
 */
export function sortAttendance(days: readonly ShiftDay[], filter: AttendanceFilter): ShiftDay[] {
  const byName = (a: ShiftDay, b: ShiftDay) => operatorLabel(a).localeCompare(operatorLabel(b), 'uz');
  return [...days].sort((a, b) => {
    if (filter === 'late') return b.lateMinutes - a.lateMinutes || b.date.localeCompare(a.date) || byName(a, b);
    if (filter === 'breaks') return b.breakMinutes - a.breakMinutes || b.date.localeCompare(a.date) || byName(a, b);
    return b.date.localeCompare(a.date) || ORDER[attendanceStatus(a)] - ORDER[attendanceStatus(b)] || byName(a, b);
  });
}

/** Hisobotdagi hamma smena (operatorlar bo'yicha guruhdan tekis ro'yxat). */
export const reportDays = (report: ShiftReport): ShiftDay[] => report.operators.flatMap((summary) => summary.items);

/** Smena rejadagi uzunligi, daqiqa (server lahzalaridan). */
export const plannedMinutes = (day: Pick<ShiftDay, 'startsAt' | 'endsAt'>) => Math.max(0, Math.round((Date.parse(day.endsAt) - Date.parse(day.startsAt)) / 60_000));

export interface ShiftTotals {
  shifts: number;
  arrived: number;
  pending: number;
  missing: number;
  lateCount: number;
  lateMinutes: number;
  absentCount: number;
  breakCount: number;
  breakMinutes: number;
  onlineMinutes: number;
  plannedMinutes: number;
}

/** Jami: server jamilari (`OperatorShiftSummaryDto`) yig'indisi; kelgan / kutilayotgan soni — smena holatlaridan. */
export function shiftTotals(summaries: readonly ShiftSummary[]): ShiftTotals {
  const totals: ShiftTotals = { shifts: 0, arrived: 0, pending: 0, missing: 0, lateCount: 0, lateMinutes: 0, absentCount: 0, breakCount: 0, breakMinutes: 0, onlineMinutes: 0, plannedMinutes: 0 };
  for (const summary of summaries) {
    totals.shifts += summary.shifts;
    totals.lateCount += summary.lateCount;
    totals.lateMinutes += summary.lateMinutes;
    totals.absentCount += summary.absentCount;
    totals.breakCount += summary.breakCount;
    totals.breakMinutes += summary.breakMinutes;
    totals.onlineMinutes += summary.onlineMinutes;
    for (const day of summary.items) {
      const status = attendanceStatus(day);
      if (day.arrivedAt) totals.arrived += 1;
      if (status === 'PENDING') totals.pending += 1;
      if (status === 'MISSING') totals.missing += 1;
      totals.plannedMinutes += plannedMinutes(day);
    }
  }
  return totals;
}

export type StatusTone = 'success' | 'warning' | 'danger' | 'neutral' | 'info';

export const STATUS_TONE: Record<AttendanceStatus, StatusTone> = {
  ON_TIME: 'success',
  LATE: 'warning',
  MISSING: 'danger',
  ABSENT: 'danger',
  PENDING: 'info',
};
