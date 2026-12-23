/**
 * Smena jadvali va ish vaqti hisobi (FE-63, OPR-9; sahifalar №111 `operator-smenam`, №131 `nazoratchi-smena`) —
 * backend BE-88 (`apps/api-gateway/src/leads/operator-shifts.controller.ts`, `libs/common/src/dto/operator-shift.dto.ts`).
 * Sanalar — Toshkent kuni `YYYY-MM-DD`, smena vaqtlari — Toshkent soati `HH:mm` (tugash ≤ boshlanish — ertasi kuni,
 * tungi smena), lahzalar — ISO. Hamma son (kelish, kechikish, tanaffus, «Ishda») serverdan: ekran qayta hisoblamaydi.
 * Maydonlar backend DTO si bilan `contractAssertions.ts` da solishtiriladi.
 */

/** Smena oynasi (boshlanish va tugash, `HH:mm`). */
export interface ShiftTime {
  start: string;
  end: string;
}

/** `OperatorShiftDto` — jadvaldagi bitta smena (operator × kun; bir operatorga bir kunda bitta). */
export interface Shift extends ShiftTime {
  id: string;
  operatorId: string;
  operatorName: string | null;
  date: string;
  startsAt: string;
  endsAt: string;
  comment: string | null;
  /** `user:<id>` */
  createdBy: string | null;
  updatedBy: string | null;
  updatedAt: string;
}

/** Smena holati so'rov paytida: boshlanmagan, davom etmoqda (sonlar hozirgacha), tugagan. */
export const SHIFT_STATUSES = ['PLANNED', 'ACTIVE', 'FINISHED'] as const;
export type ShiftStatus = (typeof SHIFT_STATUSES)[number];

/** `OperatorShiftDayDto` — bitta smena hisobi (operator holati jurnalidan). */
export interface ShiftDay extends Shift {
  status: ShiftStatus;
  /** Kelish — smena kunidagi birinchi «Onlayn» (kelish oynasi: kun boshi yoki oldingi smena tugashidan). */
  arrivedAt: string | null;
  /** Shu smena boshlanishida amalda bo'lgan kechikish chegarasi, daqiqa. */
  lateThresholdMinutes: number;
  /** Kechikish = kelish − smena boshi (butun daqiqa), faqat chegaradan oshsa; aks holda 0. */
  lateMinutes: number;
  late: boolean;
  /** Smena tugadi, operator «Onlayn» bo'lmadi. */
  absent: boolean;
  breakCount: number;
  breakMinutes: number;
  /** Smena ichida «Onlayn» bo'lgan vaqt, daqiqa. */
  onlineMinutes: number;
}

/** `OperatorShiftSummaryDto` — operator jami (davr) va smenalari. */
export interface ShiftSummary {
  operatorId: string;
  operatorName: string | null;
  shifts: number;
  lateCount: number;
  lateMinutes: number;
  absentCount: number;
  breakCount: number;
  breakMinutes: number;
  onlineMinutes: number;
  items: ShiftDay[];
}

/** `OperatorShiftReportDto` — ish vaqti hisoboti (smenasi bor operatorlar, ID bo'yicha). */
export interface ShiftReport {
  from: string;
  to: string;
  /** Hozir amaldagi kechikish chegarasi (sozlama `late_threshold_minutes`). */
  lateThresholdMinutes: number;
  operators: ShiftSummary[];
}

/** `CreateOperatorShiftDto` — `POST /supervisor/shifts`. */
export interface CreateShiftBody extends ShiftTime {
  operatorId: string;
  date: string;
  comment?: string;
}

/** `UpdateOperatorShiftDto` — `PATCH /supervisor/shifts/{id}`: yuborilmagan maydon o'zgarmaydi; operator o'zgarmaydi. */
export interface UpdateShiftBody {
  date?: string;
  start?: string;
  end?: string;
  /** `null` — izoh o'chiriladi. */
  comment?: string | null;
}

/** `DELETE /supervisor/shifts/{id}` javobi. */
export interface DeletedShift {
  id: string;
  deleted: true;
}

/**
 * Jadval tahriri bitta-bitta so'rov bilan (backendda ommaviy saqlash yo'q): qo'shish, o'zgartirish yoki o'chirish
 * (dam olish — smena yo'q).
 */
export type ShiftOp =
  | { kind: 'create'; body: CreateShiftBody }
  | { kind: 'update'; id: string; date: string; body: UpdateShiftBody }
  | { kind: 'delete'; id: string; date: string };

export interface ShiftOpFailure {
  date: string;
  message: string;
}

export interface ShiftPlanResult {
  created: number;
  updated: number;
  removed: number;
  failed: ShiftOpFailure[];
}

/**
 * Ekrandagi davomat holati — serverning `status`, `arrivedAt`, `late`, `absent` maydonlaridan (son qayta
 * hisoblanmaydi): `PENDING` — smena hali boshlanmagan; `MISSING` — smena boshlangan, hali kelmagan; `ON_TIME` /
 * `LATE` — keldi; `ABSENT` — smena tugadi, kelmadi.
 */
export const ATTENDANCE_STATUSES = ['PENDING', 'MISSING', 'ON_TIME', 'LATE', 'ABSENT'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

/** Endpoint 404 (eski server) — ekran soxta qator ko'rsatmaydi. */
export type Maybe<T> = { available: true; data: T } | { available: false };
