import type { MonthKey, OperatorBonusCancelReason, OperatorBonusKind, OperatorBonusLine, OperatorBonusRow } from '../model/bonusTypes';

/**
 * Operator bonusi qoidalari — backend b0e9ab7 bilan aynan bir xil (MSW hisoboti shu yerdan hisoblaydi):
 * - `apps/lead-service/src/operator-bonus.service.ts` `earn`: mijoz buyurtmani birinchi marta olganda — sotuv bonusi
 *   (BE-51, 14-qoida) tasdiqlagan operatorga (`lead.confirmed_by`, lidga bitta) va upsell bonusi (BE-45) har `is_upsell`
 *   qatorga, qatorni qo'shgan operatorga (`added_by`); summa — shu paytdagi sozlama, 0 bo'lsa yozilmaydi; qaytarish
 *   hodisasi «yetkazildi» dan oldin kelgan bo'lsa — bonus yo'q.
 * - `cancel`: yetkazilgandan keyin qaytarildi — lidning bekor qilinmagan bonuslari bekor (`RETURNED`), qayta
 *   yozilmaydi; firibgarlik qarori (REVOKE_BONUS) — `FRAUD`.
 * - `bonusTotals` + `bonusReportRow`: davrda yozilganlar (`earned_at`) minus davrda bekor qilinganlar (`cancelled_at`) —
 *   bonus qaysi oyda yozilganidan qat'i nazar bekor qilingan oyda ayiriladi; o'tgan oy o'zgarmaydi; jami manfiy
 *   bo'lishi mumkin. Operator statistikasi (`/operator/stats`) ham shu funksiyadan o'qiydi (qabul mezoni 3).
 */

const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;

/** Yetkazilgandan keyin qaytarilgan buyurtma holatlari (backend `RETURNED_AFTER_DELIVERY`). */
export const RETURNED_AFTER_DELIVERY: readonly string[] = ['RETURNING', 'RETURNED_GRADED'];

/** `lead.operator_bonus` qatori. */
export interface BonusEntry {
  id: string;
  kind: OperatorBonusKind;
  leadId: string;
  /** Upsell — lid qatori; sotuv bonusida bo'sh. */
  leadItemId: string | null;
  operatorId: string;
  productId: string;
  orderId: string | null;
  amount: number;
  earnedAt: string;
  cancelledAt: string | null;
  cancelReason: OperatorBonusCancelReason | null;
}

/** `earn` uchun lid: holat, tasdiqlagan operator va qatorlar (`lead.lead`, `lead.lead_item`). */
export interface BonusLead {
  id: string;
  orderId: string | null;
  orderStatus: string | null;
  /** `lead.confirmed_by` — SMS bilan tasdiqlangan sayt buyurtmasida bo'sh (sotuv bonusi yo'q). */
  confirmedBy: string | null;
  productId: string;
  items: ReadonlyArray<{ id: string; productId: string; isUpsell: boolean; addedBy: string | null }>;
}

/** Bonus sozlamasi (`lead.operator_bonus_setting`). */
export interface BonusSetting {
  saleBonus: number;
  upsellBonus: number;
}

/**
 * Buyurtma yetkazildi (`OperatorBonusService.earn`): sotuv bonusi (lidga bitta — `uq_lead_operator_bonus_sale`) va
 * upsell bonuslari (qatorga bitta — `UNIQUE (kind, lead_item_id)`), `ON CONFLICT DO NOTHING`. Qaytadi: yangi qatorlar.
 */
export function earnBonuses(
  existing: readonly BonusEntry[],
  lead: BonusLead,
  setting: BonusSetting,
  at: string,
  nextId: () => string,
): BonusEntry[] {
  if (lead.orderStatus && RETURNED_AFTER_DELIVERY.includes(lead.orderStatus)) return [];
  const created: BonusEntry[] = [];
  const base = { leadId: lead.id, orderId: lead.orderId, earnedAt: at, cancelledAt: null, cancelReason: null };
  if (setting.saleBonus > 0 && lead.confirmedBy !== null
    && !existing.some((entry) => entry.kind === 'SALE' && entry.leadId === lead.id)) {
    created.push({ ...base, id: nextId(), kind: 'SALE', leadItemId: null, operatorId: lead.confirmedBy, productId: lead.productId, amount: setting.saleBonus });
  }
  if (setting.upsellBonus > 0) {
    const taken = new Set(existing.filter((entry) => entry.kind === 'UPSELL').map((entry) => entry.leadItemId));
    for (const item of lead.items) {
      if (!item.isUpsell || item.addedBy === null || taken.has(item.id)) continue;
      created.push({ ...base, id: nextId(), kind: 'UPSELL', leadItemId: item.id, operatorId: String(item.addedBy), productId: item.productId, amount: setting.upsellBonus });
    }
  }
  return created;
}

/**
 * Yetkazilgan buyurtma qaytarildi (`cancel`, `RETURNED`) yoki firibgarlik qarori (`FRAUD`): lidning bekor qilinmagan
 * bonuslari (sotuv va upsell) bekor — vaqti va sababi bilan; bekor qilingani o'zgarmaydi.
 */
export function cancelBonuses(entries: readonly BonusEntry[], leadId: string, at: string, reason: OperatorBonusCancelReason = 'RETURNED'): BonusEntry[] {
  return entries.map((entry) => (entry.leadId === leadId && entry.cancelledAt === null ? { ...entry, cancelledAt: at, cancelReason: reason } : entry));
}

/** Toshkent sanasi (`YYYY-MM-DD`) boshlanishi, ms (backend `tashkentDayStart`). */
export function tashkentDayStartMs(day: string, addDays = 0): number {
  const [year, month, date] = day.split('-').map(Number);
  return Date.UTC(year, month - 1, date + addDays) - TASHKENT_OFFSET_MS;
}

/** «2026-12» → oy chegaralari (Toshkent, backend `monthPeriod`): `from`, `to` sanalari va `[start, end)` ms. */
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

/** Backend `OperatorBonusReportQueryDto` qoidasi: `^\d{4}-(0[1-9]|1[0-2])$`. */
export const isMonthKey = (value: string | null): value is MonthKey => Boolean(value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value));

/** Bir operatorning davrdagi hisobi (backend `OperatorBonusTotals`). */
export interface OperatorBonusTotals {
  operatorId: string;
  saleCount: number;
  saleEarned: number;
  saleCancelledCount: number;
  saleCancelled: number;
  upsellCount: number;
  upsellEarned: number;
  upsellCancelledCount: number;
  upsellCancelled: number;
  cancelledReturned: number;
  cancelledFraud: number;
}

export const emptyBonusTotals = (operatorId: string): OperatorBonusTotals => ({
  operatorId, saleCount: 0, saleEarned: 0, saleCancelledCount: 0, saleCancelled: 0, upsellCount: 0, upsellEarned: 0,
  upsellCancelledCount: 0, upsellCancelled: 0, cancelledReturned: 0, cancelledFraud: 0,
});

/**
 * `[start, end)` davrda bonusi yozilgan yoki bekor qilingan har operator (`bonusTotals` SQL i): yozilganlar va bekor
 * qilinganlar turlar bo'yicha alohida; bekor qilinganning sababi bo'lmasa — `RETURNED`. Tartib — `operator_id` (son).
 */
export function bonusTotals(entries: readonly BonusEntry[], start: number, end: number, operatorId?: string): OperatorBonusTotals[] {
  const inRange = (value: string | null) => value !== null && Date.parse(value) >= start && Date.parse(value) < end;
  const byOperator = new Map<string, OperatorBonusTotals>();
  for (const entry of entries) {
    if (operatorId !== undefined && entry.operatorId !== operatorId) continue;
    const earned = inRange(entry.earnedAt);
    const cancelled = inRange(entry.cancelledAt);
    if (!earned && !cancelled) continue;
    const totals = byOperator.get(entry.operatorId) ?? emptyBonusTotals(entry.operatorId);
    const sale = entry.kind === 'SALE';
    if (earned) {
      if (sale) { totals.saleCount += 1; totals.saleEarned += entry.amount; } else { totals.upsellCount += 1; totals.upsellEarned += entry.amount; }
    }
    if (cancelled) {
      if (sale) { totals.saleCancelledCount += 1; totals.saleCancelled += entry.amount; } else { totals.upsellCancelledCount += 1; totals.upsellCancelled += entry.amount; }
      if ((entry.cancelReason ?? 'RETURNED') === 'RETURNED') totals.cancelledReturned += entry.amount;
      if (entry.cancelReason === 'FRAUD') totals.cancelledFraud += entry.amount;
    }
    byOperator.set(entry.operatorId, totals);
  }
  return [...byOperator.values()].sort((a, b) => compareIds(a.operatorId, b.operatorId));
}

/** `ORDER BY operator_id` (bigint): avval uzunlik, keyin matn — raqamli ID lar son tartibida. */
const compareIds = (a: string, b: string) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);

/** Hisobot qatori (backend `bonusReportRow`): sof summalar statistikadagi `salesBonus`, `upsellBonus` formulasi. */
export function bonusReportRow(totals: OperatorBonusTotals, operatorName: string | null): OperatorBonusRow {
  const salesBonus = totals.saleEarned - totals.saleCancelled;
  const upsellBonus = totals.upsellEarned - totals.upsellCancelled;
  return {
    operatorId: totals.operatorId,
    operatorName,
    sales: totals.saleCount,
    salesBonusEarned: totals.saleEarned,
    upsells: totals.upsellCount,
    upsellBonusEarned: totals.upsellEarned,
    cancelledCount: totals.saleCancelledCount + totals.upsellCancelledCount,
    cancelled: totals.saleCancelled + totals.upsellCancelled,
    cancelledReturned: totals.cancelledReturned,
    cancelledFraud: totals.cancelledFraud,
    salesBonus,
    upsellBonus,
    total: salesBonus + upsellBonus,
  };
}

const SUM_KEYS = [
  'sales', 'salesBonusEarned', 'upsells', 'upsellBonusEarned', 'cancelledCount', 'cancelled', 'cancelledReturned',
  'cancelledFraud', 'salesBonus', 'upsellBonus', 'total',
] as const;

/** Jami qatori (backend `report().totals`): har ustun — qatorlar yig'indisi, `operatorId` va `operatorName` — null. */
export function reportTotalsRow(items: readonly OperatorBonusRow[]): OperatorBonusRow {
  const totals = { operatorId: null, operatorName: null } as OperatorBonusRow;
  for (const key of SUM_KEYS) totals[key] = items.reduce((sum, row) => sum + row[key], 0);
  return totals;
}

/** «Dilnoza Rahimova» → «Dilnoza R.»; ism kelmasa — «#22» (backend identity javob bermaganda ham shunday). */
export function shortOperatorName(name: string | null, operatorId: string | null = null): string {
  const text = (name ?? '').trim();
  if (!text) return operatorId ? `#${operatorId}` : '—';
  if (text.startsWith('#')) return text;
  const [first, ...rest] = text.split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last.charAt(0)}.` : first;
}

/** Bonus qatori (taklif §2) hisobotga qanday ta'sir qilgan: shu oyda yozilgan (+) va bekor qilingan (−) summa. */
export function lineEffect(line: Pick<OperatorBonusLine, 'amount' | 'earnedInPeriod' | 'cancelledInPeriod'>): { earned: number; cancelled: number; net: number } {
  const earned = line.earnedInPeriod ? line.amount : 0;
  const cancelled = line.cancelledInPeriod ? line.amount : 0;
  return { earned, cancelled, net: earned - cancelled };
}
