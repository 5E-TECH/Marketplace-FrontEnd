import type { TranslationKey } from '../../../shared/i18n/translations';
import { addDays } from '../../../shared/lib/tashkentTime';
import type { Shift, ShiftOp, ShiftTime, UpdateShiftBody } from '../model/shiftTypes';

/**
 * Hafta (dushanbadan yakshanbagacha, Toshkent kunlari) va smena vaqti yordamchilari. Jadval va «Smenam» haftasi URL
 * da: `?hafta=2026-12-14` (dushanba); noto'g'ri qiymat — joriy hafta. Smena qoidalari backend BE-88 bilan bir xil
 * (`operator-shift.service.ts` `shiftTimes`): tugash ≤ boshlanish — ertasi kuni (tungi smena), davomiyligi 1–16 soat.
 */

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Backend: smena 1–16 soat. */
export const SHIFT_MIN_MINUTES = 60;
export const SHIFT_MAX_MINUTES = 16 * 60;
/** Backend `CreateOperatorShiftDto.comment` — `@MaxLength(300)`. */
export const SHIFT_COMMENT_MAX = 300;

/** 0 — dushanba … 6 — yakshanba. */
export const weekdayIndex = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;

export const mondayOf = (date: string) => addDays(date, -weekdayIndex(date));

/** «2026-12-17» → «17.12». */
export const ddmm = (date: string) => `${date.slice(8, 10)}.${date.slice(5, 7)}`;

export const weekDates = (monday: string) => Array.from({ length: 7 }, (_, index) => addDays(monday, index));

export function parseWeek(value: string | null, today: string): string {
  if (value && DAY.test(value)) {
    const date = new Date(`${value}T00:00:00Z`);
    if (!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value) return mondayOf(value);
  }
  return mondayOf(today);
}

/** «09:30» → 570. */
export const clockMinutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));

/** Tungi smena: tugash boshlanishdan kichik yoki teng — ertasi kuni tugaydi. */
export const isOvernight = (shift: ShiftTime) => clockMinutes(shift.end) <= clockMinutes(shift.start);

/** Smena uzunligi (reja), daqiqa — tungi smenada ertasi kungacha. */
export function shiftLength(shift: ShiftTime): number {
  const diff = clockMinutes(shift.end) - clockMinutes(shift.start);
  return diff <= 0 ? diff + 24 * 60 : diff;
}

/** Tayyor smenalar (qo'ng'iroq vaqti 09:00–21:00, 3-qoida): kunduzgi, kechki, shanba qisqa. */
export const SHIFT_PRESETS: readonly ShiftTime[] = [
  { start: '09:00', end: '18:00' },
  { start: '12:00', end: '21:00' },
  { start: '09:00', end: '14:00' },
];

export const sameShift = (a: ShiftTime | null | undefined, b: ShiftTime | null | undefined) =>
  Boolean(a && b && a.start === b.start && a.end === b.end);

/** Smena oynasidagi xato (backend qoidasi): davomiyligi 1–16 soat (tungi smena ham). */
export function shiftProblem(shift: ShiftTime): 'length' | null {
  const length = shiftLength(shift);
  return length < SHIFT_MIN_MINUTES || length > SHIFT_MAX_MINUTES ? 'length' : null;
}

/** Saqlash tartibi: avval o'chirish, keyin o'zgartirish, keyin qo'shish (vaqt kesishishi 409 ga kamroq uchraydi). */
const OP_ORDER: Record<ShiftOp['kind'], number> = { delete: 0, update: 1, create: 2 };
const opDate = (op: ShiftOp) => (op.kind === 'create' ? op.body.date : op.date);
const ordered = (ops: ShiftOp[]) => ops.sort((a, b) => OP_ORDER[a.kind] - OP_ORDER[b.kind] || opDate(a).localeCompare(opDate(b)));

interface PlanInput {
  operatorId: string;
  date: string;
  /** `null` — dam olish (smena o'chiriladi). */
  value: ShiftTime | null;
  comment: string;
  /** Shu haftaning keyingi ish kunlariga ham (du–ju). */
  applyWeekdays: boolean;
  existing: (date: string) => Shift | null;
}

/**
 * Smena oynasidan so'rovlar: tanlangan kun va (belgilangan bo'lsa) shu haftaning keyingi ish kunlari (du–ju). Smena
 * yo'q kun — qo'shiladi, bor — faqat o'zgargan maydonlar (`PATCH`), dam olish — o'chiriladi. O'zgarmaganlar yuborilmaydi.
 */
export function planShiftOps({ operatorId, date, value, comment, applyWeekdays, existing }: PlanInput): ShiftOp[] {
  const dates = applyWeekdays ? weekDates(mondayOf(date)).filter((day) => weekdayIndex(day) < 5 && day >= date) : [date];
  const note = comment.trim();
  const ops: ShiftOp[] = [];
  for (const day of dates) {
    const current = existing(day);
    if (!value) {
      if (current) ops.push({ kind: 'delete', id: current.id, date: day });
      continue;
    }
    if (!current) {
      ops.push({ kind: 'create', body: { operatorId, date: day, start: value.start, end: value.end, ...(note ? { comment: note } : {}) } });
      continue;
    }
    const body: UpdateShiftBody = {};
    if (current.start !== value.start) body.start = value.start;
    if (current.end !== value.end) body.end = value.end;
    if ((current.comment ?? '') !== note) body.comment = note || null;
    if (Object.keys(body).length) ops.push({ kind: 'update', id: current.id, date: day, body });
  }
  return ordered(ops);
}

/**
 * «O‘tgan haftadan nusxa»: o'tgan hafta smenalari shu haftaga (+7 kun), bugundan oldingi kunlarsiz (o'tgan kun
 * hisoboti nusxa bilan o'zgarmasin); o'tgan haftada smenasi yo'q kun — shu haftada dam olish (smena o'chiriladi).
 * Izoh ko'chirilmaydi (u o'sha kunga tegishli). Faqat o'zgaradigan kataklar yuboriladi.
 */
export function copyWeekOps(
  previous: ReadonlyMap<string, Shift>,
  current: ReadonlyMap<string, Shift>,
  operatorIds: readonly string[],
  monday: string,
  today: string,
  slot: (operatorId: string, date: string) => string,
): ShiftOp[] {
  const ops: ShiftOp[] = [];
  for (const operatorId of operatorIds) {
    for (const date of weekDates(monday)) {
      if (date < today) continue;
      const source = previous.get(slot(operatorId, addDays(date, -7)));
      const now = current.get(slot(operatorId, date));
      if (source && now) {
        if (!sameShift(source, now)) ops.push({ kind: 'update', id: now.id, date, body: { start: source.start, end: source.end } });
      } else if (source) {
        ops.push({ kind: 'create', body: { operatorId, date, start: source.start, end: source.end } });
      } else if (now) {
        ops.push({ kind: 'delete', id: now.id, date });
      }
    }
  }
  return ordered(ops);
}

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

/**
 * Smena va hisobot vaqti: «40 soat», «37 soat 30 daq», «26 daq» — haftalik va davr jami kunga aylantirilmaydi
 * (umumiy `formatMinutes` bir kundan oshsa «1 kun 16 soat» yozadi).
 */
export function hoursText(t: Translate, minutes: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(minutes) ? minutes : 0));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h) return m ? t('dur.hm', { h, m }) : t('dur.h', { h });
  return t('dur.m', { m });
}
