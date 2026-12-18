import type { OperatorStatsDay } from '../model/operatorStatsTypes';
import type { LeadOutcome, OperatorAttemptItem } from '../model/operatorTypes';

/**
 * «Statistikam» (operator-statistikam) hisoblari — sof funksiyalar. Natija taqsimoti bugungi urinishlardan
 * (`GET /operator/attempts`), davr yig'indisi — kunlar jadvalidan.
 */

/** «38 urinishdan 9 tasi buyurtma bo‘ldi» qatorlari (dizayn tartibi). `MISSED` — javob bermadi / band / o'chiq (TEL-4). */
export const OUTCOME_ROWS = ['CONFIRMED', 'MISSED', 'CALL_LATER', 'THINKING', 'REJECTED', 'INVALID', 'DUPLICATE'] as const;
export type OutcomeRow = (typeof OUTCOME_ROWS)[number];

const MISSED: readonly LeadOutcome[] = ['NO_ANSWER', 'BUSY', 'PHONE_OFF'];

export interface OutcomeBreakdown {
  rows: Array<{ key: OutcomeRow; count: number }>;
  attempts: number;
  /** Urinish bo'lgan lidlar. */
  leads: number;
  invalid: number;
  duplicates: number;
  /** Yaroqli lid = lidlar − yaroqsiz − dublikat (tasdiq foizi maxraji). */
  valid: number;
}

export function outcomeBreakdown(attempts: readonly Pick<OperatorAttemptItem, 'leadId' | 'outcome'>[]): OutcomeBreakdown {
  const counts = new Map<OutcomeRow, number>(OUTCOME_ROWS.map((key) => [key, 0]));
  const leads = new Set<string>();
  const invalid = new Set<string>();
  const duplicates = new Set<string>();
  for (const attempt of attempts) {
    leads.add(attempt.leadId);
    const key: OutcomeRow | null = MISSED.includes(attempt.outcome) ? 'MISSED' : (OUTCOME_ROWS as readonly string[]).includes(attempt.outcome) ? attempt.outcome as OutcomeRow : null;
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    if (attempt.outcome === 'INVALID') invalid.add(attempt.leadId);
    if (attempt.outcome === 'DUPLICATE') duplicates.add(attempt.leadId);
  }
  return {
    rows: OUTCOME_ROWS.map((key) => ({ key, count: counts.get(key) ?? 0 })),
    attempts: attempts.length,
    leads: leads.size,
    invalid: invalid.size,
    duplicates: duplicates.size,
    valid: Math.max(0, leads.size - invalid.size - duplicates.size),
  };
}

/** Foiz (backend 0–100 beradi): «41%»; yo'q — null. */
export const percentText = (rate: number | null | undefined) => (rate === null || rate === undefined || !Number.isFinite(rate) ? null : `${Math.round(rate)}%`);

/**
 * Foiz backenddagidek (`offer-math.ts` `percent`): `Math.round(part * 100 / whole)`; maxraj 0 — null.
 * `part / whole * 100` emas — suzuvchi nuqta 29 / 200 da 14 beradi, backend 15.
 */
export const percentOf = (part: number | null | undefined, whole: number | null | undefined) =>
  part === null || part === undefined || !whole ? null : Math.round((part * 100) / whole);

/** Ulush (sanoqdan): `part / whole` → «72%»; maxraj 0 — null. */
export const shareText = (part: number | null | undefined, whole: number | null | undefined) => {
  const value = percentOf(part, whole);
  return value === null ? null : `${value}%`;
};

/**
 * Tasdiq foizi izohidagi maxraj («9 / 22 yaroqli lid»): faqat backend foizi bilan mos kelsa. Sahifada hisoblangan
 * yaroqli lid (urinishlardan) backend `worked` dan farq qilishi mumkin — unda izohda boshqa son chiqmaydi.
 */
export function consistentBase(part: number, whole: number | null | undefined, rate: number | null | undefined): number | null {
  if (whole === null || whole === undefined || whole <= 0 || rate === null || rate === undefined) return null;
  return percentOf(part, whole) === Math.round(rate) ? whole : null;
}

export interface PeriodTotals {
  attempts: number;
  confirmed: number;
  /** Hamma kunda ma'lum bo'lsa — yig'indi; aks holda null. */
  valid: number | null;
  received: number | null;
  refused: number | null;
  open: number | null;
  /** Urinish bo'lgan kunlar. */
  workDays: number;
  /** Dam olish (`workday=false`) yoki urinishsiz o'tgan kunlar — bugundan oldingi. */
  offDays: Array<{ date: string; rest: boolean }>;
}

const sumOrNull = (values: Array<number | null>) => (values.some((value) => value === null) ? null : values.reduce<number>((total, value) => total + (value ?? 0), 0));

export function periodTotals(days: readonly OperatorStatsDay[], today: string): PeriodTotals {
  return {
    attempts: days.reduce((total, day) => total + day.attempts, 0),
    confirmed: days.reduce((total, day) => total + day.confirmed, 0),
    valid: sumOrNull(days.map((day) => day.valid)),
    received: sumOrNull(days.map((day) => day.received)),
    refused: sumOrNull(days.map((day) => day.refused)),
    open: sumOrNull(days.map((day) => day.open)),
    workDays: days.filter((day) => day.attempts > 0).length,
    offDays: days.filter((day) => day.workday === false || (day.attempts === 0 && day.date < today)).map((day) => ({ date: day.date, rest: day.workday === false })),
  };
}

/** Kun ish kuni emasmi (jadval qatori «—»): dam olish yoki urinish bo'lmagan o'tgan kun. */
export const isOffDay = (day: OperatorStatsDay, today: string) => day.workday === false || (day.attempts === 0 && day.date < today);
