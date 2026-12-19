import { buildCsv, csvFileName, formatCsvDate, type CsvColumn } from '../../../shared/lib/csv';
import type { MonthKey, OperatorBonusLine, OperatorBonusRow } from '../model/bonusTypes';

/**
 * Operator upsell bonusi qoidalari — backend be908a7 bilan aynan bir xil (mock va hisobot shu yerdan):
 * - `apps/lead-service/src/operator-bonus.service.ts`: har `is_upsell` lid qatori uchun bitta bonus, qatorni qo'shgan
 *   operatorga (`added_by`), buyurtma yetkazilganda (`earned_at`), summa — shu paytdagi sozlama (0 — yozilmaydi); rad
 *   etilgan buyurtmada bonus yo'q; yetkazilgandan keyin qaytarilsa `cancelled_at` (qayta yozilmaydi).
 * - `apps/lead-service/src/lead-stats.service.ts:405-485`: davr hisobi — shu davrda yozilganlar minus shu davrda bekor
 *   qilinganlar; o'tgan davr o'zgarmaydi, qaytarish qaytarilgan davrda ayiriladi; natija manfiy bo'lishi mumkin.
 */

const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;

/** Yetkazilgandan keyin qaytarilgan buyurtma holatlari (backend `RETURNED_AFTER_DELIVERY`). */
export const RETURNED_AFTER_DELIVERY: readonly string[] = ['RETURNING', 'RETURNED_GRADED'];

/** `lead.operator_bonus` qatori. */
export interface BonusEntry {
  id: string;
  kind: string;
  leadId: string;
  leadItemId: string;
  operatorId: string;
  productId: string;
  orderId: string | null;
  amount: number;
  earnedAt: string;
  cancelledAt: string | null;
}

/** `earn` uchun lid: holat va qatorlar (`lead.lead_item`). */
export interface BonusLead {
  id: string;
  orderId: string | null;
  orderStatus: string | null;
  items: ReadonlyArray<{ id: string; productId: string; isUpsell: boolean; addedBy: string | null }>;
}

/**
 * Buyurtma yetkazildi (`OperatorBonusService.earn`): lidning `is_upsell` va `added_by` li qatorlariga bonus. Qaytarish
 * hodisasi «yetkazildi» dan oldin kelgan bo'lsa yoki sozlama 0 bo'lsa — hech narsa. Bir qatorga bir marta
 * (`UNIQUE (kind, lead_item_id)` — `ON CONFLICT DO NOTHING`). Qaytadi: yangi qatorlar.
 */
export function earnBonuses(
  existing: readonly BonusEntry[],
  lead: BonusLead,
  setting: number,
  at: string,
  nextId: () => string,
): BonusEntry[] {
  if (lead.orderStatus && RETURNED_AFTER_DELIVERY.includes(lead.orderStatus)) return [];
  if (!(setting > 0)) return [];
  const taken = new Set(existing.filter((entry) => entry.kind === 'UPSELL').map((entry) => entry.leadItemId));
  return lead.items
    .filter((item) => item.isUpsell && item.addedBy !== null && !taken.has(item.id))
    .map((item) => ({
      id: nextId(),
      kind: 'UPSELL',
      leadId: lead.id,
      leadItemId: item.id,
      operatorId: String(item.addedBy),
      productId: item.productId,
      orderId: lead.orderId,
      amount: setting,
      earnedAt: at,
      cancelledAt: null,
    }));
}

/** Yetkazilgan buyurtma qaytarildi (`OperatorBonusService.cancel`): lidning bekor qilinmagan bonuslari — `cancelledAt`. */
export function cancelBonuses(entries: readonly BonusEntry[], leadId: string, at: string): BonusEntry[] {
  return entries.map((entry) => (entry.leadId === leadId && entry.cancelledAt === null ? { ...entry, cancelledAt: at } : entry));
}

/** Toshkent sanasi (`YYYY-MM-DD`) boshlanishi, ms (backend `tashkentDayStart`). */
export function tashkentDayStartMs(day: string, addDays = 0): number {
  const [year, month, date] = day.split('-').map(Number);
  return Date.UTC(year, month - 1, date + addDays) - TASHKENT_OFFSET_MS;
}

/** «2026-12» → oy chegaralari (Toshkent): `from`, `to` sanalari va `[start, end)` ms. */
export function monthBounds(month: MonthKey): { from: string; to: string; start: number; end: number } {
  const [year, index] = month.split('-').map(Number);
  const last = new Date(Date.UTC(year, index, 0)).getUTCDate();
  const from = `${month}-01`;
  const to = `${month}-${String(last).padStart(2, '0')}`;
  return { from, to, start: tashkentDayStartMs(from), end: tashkentDayStartMs(to, 1) };
}

/** Vaqt qaysi Toshkent oyiga tushadi: «2026-12». */
export function monthOf(value: number | string): MonthKey {
  const time = typeof value === 'string' ? Date.parse(value) : value;
  return new Date(time + TASHKENT_OFFSET_MS).toISOString().slice(0, 7);
}

/** Oy siljitish: `shiftMonth('2027-01', -1)` → «2026-12». */
export function shiftMonth(month: MonthKey, delta: number): MonthKey {
  const [year, index] = month.split('-').map(Number);
  return new Date(Date.UTC(year, index - 1 + delta, 1)).toISOString().slice(0, 7);
}

/** Oy tanlovi: joriy oydan orqaga `count` ta (yangisi birinchi). */
export function monthOptions(current: MonthKey, count = 12): MonthKey[] {
  return Array.from({ length: count }, (_, index) => shiftMonth(current, -index));
}

export const isMonthKey = (value: string | null): value is MonthKey => Boolean(value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value));

export interface BonusTotals {
  earned: number;
  earnedCount: number;
  cancelled: number;
  cancelledCount: number;
  /** `/operator/stats` maydonlari. */
  upsellBonus: number;
  upsellBonusCount: number;
  upsellBonusCancelled: number;
}

/**
 * Bir operatorning `[start, end)` davridagi bonusi — `lead-stats.service.ts` SQL i bilan aynan: yozilgan (`earned_at`
 * davrda) va bekor qilingan (`cancelled_at` davrda) alohida yig'iladi; `upsellBonus = earned − cancelled`.
 */
export function bonusTotals(entries: readonly BonusEntry[], operatorId: string, start: number, end: number): BonusTotals {
  const inRange = (value: string | null) => {
    if (value === null) return false;
    const time = Date.parse(value);
    return time >= start && time < end;
  };
  let earned = 0;
  let earnedCount = 0;
  let cancelled = 0;
  let cancelledCount = 0;
  for (const entry of entries) {
    if (entry.operatorId !== operatorId) continue;
    if (inRange(entry.earnedAt)) {
      earned += entry.amount;
      earnedCount += 1;
    }
    if (inRange(entry.cancelledAt)) {
      cancelled += entry.amount;
      cancelledCount += 1;
    }
  }
  return {
    earned,
    earnedCount,
    cancelled,
    cancelledCount,
    upsellBonus: earned - cancelled,
    upsellBonusCount: earnedCount - cancelledCount,
    upsellBonusCancelled: cancelled,
  };
}

/** Backend `percent`: maxraj 0 — null, aks holda butun foiz. */
export function percent(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part * 100) / whole) : null;
}

/** Jami qatori: sonlar yig'indisi; sotilish % — yig'indilardan; sotuv bonusi — hech kimda bo'lmasa null. */
export function reportTotals(items: readonly OperatorBonusRow[]): Omit<OperatorBonusRow, 'operatorId' | 'operatorName'> {
  const sum = (pick: (row: OperatorBonusRow) => number) => items.reduce((total, row) => total + pick(row), 0);
  const delivered = sum((row) => row.delivered);
  const refused = sum((row) => row.refused);
  const sales = items.some((row) => row.salesBonus !== null) ? sum((row) => row.salesBonus ?? 0) : null;
  return {
    confirmed: sum((row) => row.confirmed),
    delivered,
    refused,
    pending: sum((row) => row.pending),
    saleRate: percent(delivered, delivered + refused),
    salesBonus: sales,
    upsellBonusEarned: sum((row) => row.upsellBonusEarned),
    upsellBonusEarnedCount: sum((row) => row.upsellBonusEarnedCount),
    upsellBonusCancelled: sum((row) => row.upsellBonusCancelled),
    upsellBonusCancelledCount: sum((row) => row.upsellBonusCancelledCount),
    upsellBonus: sum((row) => row.upsellBonus),
    upsellBonusCount: sum((row) => row.upsellBonusCount),
    total: sum((row) => row.total),
  };
}

/** Ish haqiga jami: sotuv bonusi (bo'lsa) + upsell (yozilgan − bekor). */
export const rowTotal = (row: Pick<OperatorBonusRow, 'salesBonus' | 'upsellBonus'>) => (row.salesBonus ?? 0) + row.upsellBonus;

/** Qator hisobotga qanday ta'sir qilgan: shu oyda yozilgan (+) va bekor qilingan (−) summa. */
export function lineEffect(line: Pick<OperatorBonusLine, 'amount' | 'earnedInPeriod' | 'cancelledInPeriod'>): { earned: number; cancelled: number; net: number } {
  const earned = line.earnedInPeriod ? line.amount : 0;
  const cancelled = line.cancelledInPeriod ? line.amount : 0;
  return { earned, cancelled, net: earned - cancelled };
}

/** «Dilnoza Rahimova» → «Dilnoza R.» (vedomost ustuni). */
export function shortOperatorName(name: string): string {
  const [first, ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last.charAt(0)}.` : (first ?? '');
}

export interface CsvLabels {
  operator: string;
  id: string;
  period: string;
  confirmed: string;
  delivered: string;
  refused: string;
  pending: string;
  saleRate: string;
  salesBonus: string;
  upsellBonus: string;
  cancelled: string;
  total: string;
  note: string;
  /** Izoh ustuni: bekor qilingan bo'lsa. */
  cancelledNote: (count: number) => string;
}

/**
 * Ish haqi tizimi uchun CSV (hujjat-operator-bonus.holatlar §3): har operator — bitta qator, har maydon alohida ustunda,
 * summa — butun son, so'mda. Jami qatori yo'q (import qilinganda ikki marta qo'shilmasin): «Jami» ustuni yig'indisi
 * ekrandagi jamiga teng.
 */
export function bonusCsv(items: readonly OperatorBonusRow[], period: { from: string; to: string }, labels: CsvLabels): string {
  const davr = `${formatCsvDate(period.from)}-${formatCsvDate(period.to)}`;
  const columns: CsvColumn<OperatorBonusRow>[] = [
    { header: labels.operator, value: (row) => row.operatorName },
    { header: labels.id, value: (row) => row.operatorId },
    { header: labels.period, value: () => davr },
    { header: labels.confirmed, value: (row) => row.confirmed },
    { header: labels.delivered, value: (row) => row.delivered },
    { header: labels.refused, value: (row) => row.refused },
    { header: labels.pending, value: (row) => row.pending },
    { header: labels.saleRate, value: (row) => row.saleRate },
    { header: labels.salesBonus, value: (row) => row.salesBonus },
    { header: labels.upsellBonus, value: (row) => row.upsellBonusEarned },
    { header: labels.cancelled, value: (row) => row.upsellBonusCancelled },
    { header: labels.total, value: (row) => row.total },
    { header: labels.note, value: (row) => (row.upsellBonusCancelledCount > 0 ? labels.cancelledNote(row.upsellBonusCancelledCount) : null) },
  ];
  return buildCsv(columns, items);
}

/** `operator-bonus_01.12-31.12.2026.csv` */
export const bonusCsvName = (period: { from: string; to: string }) => csvFileName('operator-bonus', period.from, period.to);
