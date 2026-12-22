import type { TranslationKey } from '../../../shared/i18n/translations';
import { addDays } from '../../../shared/lib/tashkentTime';
import type { ShiftInput, ShiftTime } from '../model/shiftTypes';

/**
 * Hafta (dushanbadan yakshanbagacha, Toshkent kunlari) va smena vaqti yordamchilari. Jadval va «Smenam» haftasi URL
 * da: `?hafta=2026-12-14` (dushanba); noto'g'ri qiymat — joriy hafta.
 */

const DAY = /^\d{4}-\d{2}-\d{2}$/;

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

/** Smenaning ish vaqti — tanaffussiz (reja), daqiqa. */
export const shiftWorkMinutes = (shift: ShiftTime) => Math.max(0, clockMinutes(shift.end) - clockMinutes(shift.start) - shift.breakMinutes);

/** Tayyor smenalar (qo'ng'iroq vaqti 09:00–21:00, 3-qoida): kunduzgi, kechki, shanba qisqa. */
export const SHIFT_PRESETS: readonly ShiftTime[] = [
  { start: '09:00', end: '18:00', breakMinutes: 60 },
  { start: '12:00', end: '21:00', breakMinutes: 60 },
  { start: '09:00', end: '14:00', breakMinutes: 15 },
];

export const sameShift = (a: ShiftTime | null | undefined, b: ShiftTime | null | undefined) =>
  Boolean(a && b && a.start === b.start && a.end === b.end && a.breakMinutes === b.breakMinutes);

/** Smena oynasidagi xato (backend qoidasi bilan bir xil): tugash keyin, 1–12 soat, tanaffus smenadan qisqa. */
export function shiftProblem(shift: ShiftTime): 'order' | 'length' | 'break' | null {
  const length = clockMinutes(shift.end) - clockMinutes(shift.start);
  if (length <= 0) return 'order';
  if (length < 60 || length > 720) return 'length';
  if (shift.breakMinutes < 0 || shift.breakMinutes > 180 || shift.breakMinutes >= length) return 'break';
  return null;
}

/**
 * Oynadan saqlanadigan kataklar: tanlangan kun va (belgilangan bo'lsa) shu haftaning qolgan ish kunlari (du–ju),
 * o'tgan kunlarsiz. `shift: null` — dam olish.
 */
export function shiftInputs(operatorId: string, date: string, shift: ShiftTime | null, applyWeekdays: boolean, today: string): ShiftInput[] {
  const dates = applyWeekdays
    ? weekDates(mondayOf(date)).filter((day) => weekdayIndex(day) < 5 && day >= date)
    : [date];
  return dates.filter((day) => day >= today).map((day) => (shift
    ? { operatorId, date: day, start: shift.start, end: shift.end, breakMinutes: shift.breakMinutes }
    : { operatorId, date: day, dayOff: true as const }));
}

/**
 * «O‘tgan haftadan nusxa»: o'tgan hafta kataklari shu haftaga (+7 kun), bugundan oldingi kunlarsiz; o'tgan haftada
 * smenasi yo'q kun — dam olish (shu haftadagi smena bo'shatiladi). Faqat o'zgaradigan kataklar yuboriladi.
 * `operatorIds` — jadvaldagi operatorlar.
 */
export function copyWeekInputs(
  previous: ReadonlyMap<string, ShiftTime>,
  current: ReadonlyMap<string, ShiftTime>,
  operatorIds: readonly string[],
  monday: string,
  today: string,
  slot: (operatorId: string, date: string) => string,
): ShiftInput[] {
  const items: ShiftInput[] = [];
  for (const operatorId of operatorIds) {
    for (const date of weekDates(monday)) {
      if (date < today) continue;
      const shift = previous.get(slot(operatorId, addDays(date, -7)));
      const now = current.get(slot(operatorId, date));
      if (shift ? sameShift(shift, now) : !now) continue;
      items.push(shift
        ? { operatorId, date, start: shift.start, end: shift.end, breakMinutes: shift.breakMinutes }
        : { operatorId, date, dayOff: true });
    }
  }
  return items;
}

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

/**
 * Smena va davomat vaqti: «40 soat», «37 soat 30 daq», «26 daq» — haftalik va davr jami kunga aylantirilmaydi
 * (umumiy `formatMinutes` bir kundan oshsa «1 kun 16 soat» yozadi).
 */
export function hoursText(t: Translate, minutes: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(minutes) ? minutes : 0));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h) return m ? t('dur.hm', { h, m }) : t('dur.h', { h });
  return t('dur.m', { m });
}
