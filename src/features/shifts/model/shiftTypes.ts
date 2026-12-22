/**
 * Smena jadvali va davomat (FE-63, OPR-9; sahifalar №111 `operator-smenam`, №131 `nazoratchi-smena`). Backendda hali
 * yo'q (BE-88) — shakl taklif: docs/api-taklif/fe-63-smena-davomat.md. Sanalar — Toshkent kuni `YYYY-MM-DD`, smena
 * vaqtlari — Toshkent soati `HH:MM` (UTC+5), vaqt nuqtalari — ISO. Hamma son serverdan: ekran qayta hisoblamaydi.
 */

/** Smena: boshlanish va tugash (tun smenasi yo'q — tugash boshlanishdan keyin), ruxsat etilgan tanaffus daqiqasi. */
export interface ShiftTime {
  start: string;
  end: string;
  breakMinutes: number;
}

/** Jadvaldagi bitta katak: operator × kun. Smenasiz kun — dam olish (qator yo'q). */
export interface Shift extends ShiftTime {
  operatorId: string;
  date: string;
  updatedAt: string;
  updatedBy: { id: string; name: string } | null;
}

export interface ShiftTeamRef {
  id: string;
  supervisorId: string | null;
  supervisorName: string | null;
}

/** `GET /supervisor/shifts?from&to` — nazoratchi jamoasi jadvali (jamoa yo'q — `team: null`, `items: []`). */
export interface ShiftSchedule {
  team: ShiftTeamRef | null;
  from: string;
  to: string;
  graceMinutes: number;
  items: Shift[];
}

/** `PUT /supervisor/shifts` qatori: smena yoki dam olish (`dayOff: true` — katak bo'shatiladi). */
export type ShiftInput =
  | { operatorId: string; date: string; start: string; end: string; breakMinutes: number }
  | { operatorId: string; date: string; dayOff: true };

export interface ShiftSaveResult {
  saved: number;
  removed: number;
  items: Shift[];
}

/**
 * Kun holati: `DAY_OFF` — dam olish; `PENDING` — smena hali boshlanmagan yoki kechikish chegarasi o'tmagan;
 * `MISSING` — chegara o'tdi, hali kirmagan (kechikmoqda); `ON_TIME` / `LATE` — kirdi; `ABSENT` — smena tugadi, kirmadi.
 */
export const ATTENDANCE_STATUSES = ['DAY_OFF', 'PENDING', 'MISSING', 'ON_TIME', 'LATE', 'ABSENT'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export interface AttendanceBreak {
  from: string;
  /** Tanaffus davom etmoqda — null. */
  to: string | null;
  minutes: number;
}

/** Operator × kun davomati (holat hodisalaridan: «Onlayn», «Tanaffus», «Oflayn»). */
export interface AttendanceDay {
  operatorId: string;
  name: string;
  date: string;
  shift: ShiftTime | null;
  status: AttendanceStatus;
  /** Kundagi birinchi «Onlayn» (smena tugashidan oldin). */
  checkInAt: string | null;
  /** Oxirgi «Oflayn» — hozir ishda yoki tanaffusda bo'lsa null. */
  checkOutAt: string | null;
  /** `LATE` — kirish − boshlanish; `MISSING` — hozir − boshlanish; boshqasida 0. */
  lateMinutes: number;
  breakMinutes: number;
  breakCount: number;
  breakOverMinutes: number;
  earlyLeaveMinutes: number;
  workedMinutes: number;
  breaks: AttendanceBreak[];
}

/** Jami (davr, operator yoki jamoa): sanoqlar — kunlar soni, daqiqalar — yig'indi. */
export interface AttendanceTotals {
  shifts: number;
  present: number;
  onTime: number;
  late: number;
  lateMinutes: number;
  missing: number;
  absent: number;
  pending: number;
  breakMinutes: number;
  breakOver: number;
  breakOverMinutes: number;
  earlyLeave: number;
  earlyLeaveMinutes: number;
  workedMinutes: number;
  plannedMinutes: number;
}

export interface AttendanceSummary extends AttendanceTotals {
  operatorId: string;
  name: string;
}

/** `GET /supervisor/attendance?from&to` — jamoa davomati (bugungacha). */
export interface TeamAttendance {
  team: ShiftTeamRef | null;
  from: string;
  to: string;
  graceMinutes: number;
  generatedAt: string;
  items: AttendanceDay[];
  operators: AttendanceSummary[];
  totals: AttendanceTotals;
}

/** `GET /operator/shifts?from&to` — operatorning o'z kunlari (har kun bitta qator, kelajak kunlar ham). */
export interface OwnShifts {
  from: string;
  to: string;
  graceMinutes: number;
  generatedAt: string;
  items: AttendanceDay[];
  totals: AttendanceTotals;
}

/** Taklif endpointi 404 — server hali bermaydi: ekran soxta qator ko'rsatmaydi. */
export type Maybe<T> = { available: true; data: T } | { available: false };
