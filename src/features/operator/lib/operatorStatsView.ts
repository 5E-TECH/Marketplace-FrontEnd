import type { OperatorBonusCancellation, OperatorStatsDay, OperatorStatsView } from '../model/operatorStatsTypes';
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

/**
 * Sotuv bonusi (BE-51, 14-qoida) davrda hisoblanganmi: yozilgan yoki bekor qilingan bonus bo'lgan. Bo'lmasa katakda
 * «— so‘m» (taxta: bonus hali hisoblanmagan; yangi operator). Bo'lsa — backend `salesBonus` o'zi (0 yoki manfiy ham).
 */
export const salesBonusCounted = (stats: Pick<OperatorStatsView, 'salesBonus' | 'salesBonusCount' | 'salesBonusCancelled'>) =>
  stats.salesBonus !== 0 || stats.salesBonusCount !== 0 || stats.salesBonusCancelled !== 0;

/** «Bonus qaytarib olindi» oynasidagi bitta buyurtma: bir lidning bir sabab bilan bekor qilingan bonuslari (sotuv va upsell). */
export interface BonusCancellationGroup {
  leadId: string;
  confirmedAt: string | null;
  reason: OperatorBonusCancellation['reason'];
  rule: string | null;
  decidedBy: string | null;
  /** Bekor qilingan summa (turlari yig'indisi), so‘m. */
  amount: number;
  kinds: Array<OperatorBonusCancellation['kind']>;
}

const KIND_ORDER: ReadonlyArray<OperatorBonusCancellation['kind']> = ['SALE', 'UPSELL'];

/**
 * Backend `bonusCancellations` (har bonus — alohida qator, yangisi birinchi) → buyurtmalar bo'yicha: bitta lidning
 * bitta qarordagi sotuv va upsell bonuslari bitta blok, summa qo'shiladi. Bloklar tartibi — backenddagidek; turlar
 * doim «sotuv, upsell» (backend bir vaqtdagi qatorlarni id bo'yicha teskari beradi).
 */
export function bonusCancellationGroups(list: readonly OperatorBonusCancellation[]): BonusCancellationGroup[] {
  const groups = new Map<string, BonusCancellationGroup>();
  for (const item of list) {
    const key = [item.leadId, item.reason, item.rule ?? '', item.decidedBy ?? ''].join('|');
    const group = groups.get(key);
    if (group) {
      group.amount += item.amount;
      if (!group.kinds.includes(item.kind)) group.kinds.push(item.kind);
      group.confirmedAt ??= item.confirmedAt;
    } else {
      groups.set(key, { leadId: item.leadId, confirmedAt: item.confirmedAt, reason: item.reason, rule: item.rule, decidedBy: item.decidedBy, amount: item.amount, kinds: [item.kind] });
    }
  }
  return [...groups.values()].map((group) => ({ ...group, kinds: KIND_ORDER.filter((kind) => group.kinds.includes(kind)) }));
}

/** «Qaytarib olindi: N ta buyurtma» — bonusi bekor qilingan turli buyurtmalar (lidlar) soni. */
export const cancelledOrdersCount = (list: readonly OperatorBonusCancellation[]) => new Set(list.map((item) => item.leadId)).size;

/**
 * Davrda operator faolligi bormi: urinish yoki bonus harakati (BE-51 — bonus yetkazilganda yoziladi, tasdiqdan kunlar
 * keyin ham; bekor qilish — qaytarish/firibgarlik qarorida). Faollik bo'lmasa — «Statistika hali yo‘q».
 */
export const hasStatsActivity = (stats: Pick<OperatorStatsView, 'attempts' | 'salesBonus' | 'salesBonusCount' | 'salesBonusCancelled' | 'upsellBonus' | 'upsellBonusCount' | 'upsellBonusCancelled'>) =>
  stats.attempts > 0 || salesBonusCounted(stats) || stats.upsellBonus !== 0 || stats.upsellBonusCount !== 0 || stats.upsellBonusCancelled !== 0;
