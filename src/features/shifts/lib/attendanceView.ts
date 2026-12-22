import type { AttendanceDay, AttendanceStatus } from '../model/shiftTypes';

/**
 * Davomat jadvali ko'rinishi (nazoratchi-smena: «haftalik; kechikkanlar; tanaffus»). Sonlar — serverniki; bu yerda faqat
 * filtr, tartib va rang.
 */
export const ATTENDANCE_FILTERS = ['all', 'late', 'breaks', 'absent'] as const;
export type AttendanceFilter = (typeof ATTENDANCE_FILTERS)[number];

export const parseAttendanceFilter = (value: string | null): AttendanceFilter =>
  ((ATTENDANCE_FILTERS as readonly string[]).includes(value ?? '') ? value as AttendanceFilter : 'all');

/** «Kechikkanlar» — kirib kechikkan va hali kirmagan (chegara o'tgan); «Tanaffus» — ruxsatdan oshgan; «Kelmadi». */
export function matchesAttendance(day: AttendanceDay, filter: AttendanceFilter): boolean {
  switch (filter) {
    case 'late':
      return day.status === 'LATE' || day.status === 'MISSING';
    case 'breaks':
      return day.breakOverMinutes > 0;
    case 'absent':
      return day.status === 'ABSENT';
    default:
      return true;
  }
}

export function attendanceCounts(days: readonly AttendanceDay[]): Record<AttendanceFilter, number> {
  return {
    all: days.length,
    late: days.filter((day) => matchesAttendance(day, 'late')).length,
    breaks: days.filter((day) => matchesAttendance(day, 'breaks')).length,
    absent: days.filter((day) => matchesAttendance(day, 'absent')).length,
  };
}

/** Diqqat talab qiladigani tepada: hali kirmagan, kechikkan, kelmagan, keyin o'z vaqtida, kutilmoqda, dam olish. */
const ORDER: Record<AttendanceStatus, number> = { MISSING: 0, LATE: 1, ABSENT: 2, ON_TIME: 3, PENDING: 4, DAY_OFF: 5 };

/**
 * Tartib: sana (yangisi tepada), keyin holat; «Kechikkanlar» — kechikish ko'pidan ozga; «Tanaffus» — oshgan daqiqa
 * ko'pidan ozga. Ism — o'zbek alifbosi tartibida.
 */
export function sortAttendance(days: readonly AttendanceDay[], filter: AttendanceFilter): AttendanceDay[] {
  const byName = (a: AttendanceDay, b: AttendanceDay) => a.name.localeCompare(b.name, 'uz');
  return [...days].sort((a, b) => {
    if (filter === 'late') return b.lateMinutes - a.lateMinutes || b.date.localeCompare(a.date) || byName(a, b);
    if (filter === 'breaks') return b.breakOverMinutes - a.breakOverMinutes || b.date.localeCompare(a.date) || byName(a, b);
    return b.date.localeCompare(a.date) || ORDER[a.status] - ORDER[b.status] || byName(a, b);
  });
}

export type StatusTone = 'success' | 'warning' | 'danger' | 'neutral' | 'info';

export const STATUS_TONE: Record<AttendanceStatus, StatusTone> = {
  ON_TIME: 'success',
  LATE: 'warning',
  MISSING: 'danger',
  ABSENT: 'danger',
  PENDING: 'info',
  DAY_OFF: 'neutral',
};
