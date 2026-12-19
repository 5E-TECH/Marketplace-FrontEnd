import { http } from 'msw';
import {
  bonusTotals,
  cancelBonuses,
  earnBonuses,
  isMonthKey,
  monthBounds,
  monthOf,
  percent,
  rowTotal,
  shiftMonth,
  type BonusEntry,
  type BonusLead,
} from '../../features/financeBonus/lib/bonusRules';
import type { MonthKey, OperatorBonusLine, OperatorBonusReport, OperatorBonusRow } from '../../features/financeBonus/model/bonusTypes';
import { db } from '../db';
import { samplePdf } from '../samplePdf';
import { API, fail, ok, seeded, tashkentDate } from '../utils';
import { guard } from './staff';

/**
 * Operator bonuslari (FE-44) — taklif endpointlari (docs/api-taklif/fe-44-moliya-bonus-cheklar.md §1–§3). Mock = backend:
 * bonus qatorlari `lead.operator_bonus` kabi saqlanadi va faqat backend qoidasi bilan yoziladi/bekor qilinadi
 * (`earnBonuses`, `cancelBonuses` — operator-bonus.service.ts); oylik hisobot `bonusTotals` (lead-stats.service.ts SQL i)
 * bilan — bir operator va oy uchun `/operator/stats` dagi `upsellBonus*` bilan teng. Sotuv bonusi (14-qoida) backendda
 * yo'q → `salesBonus: null`. Rollar: FINANCE, SUPERADMIN (taklif); qolgani 403.
 */

const VIEW_ROLES = ['FINANCE', 'SUPERADMIN'];
const DAY = 86_400_000;
/** Namunadagi bonuslar yozilgan paytdagi sozlama (OpenAPI misoli: 10 000). Keyingi yozuvlar — `db.operatorBonus`. */
const SEED_SETTING = 10_000;

/** Hisobotdagi operatorlar — mock xodimlar (fixtures/users, fixtures/staff). */
export const MOCK_BONUS_OPERATORS: ReadonlyArray<{ id: string; name: string }> = [
  { id: 'U-0003', name: 'Dilnoza Rahimova' },
  { id: 'U-1053', name: 'Jamshid Eshonqulov' },
  { id: 'U-1054', name: 'Lola Azimova' },
  { id: 'U-1055', name: 'Marjona Ismoilova' },
  { id: 'U-1056', name: 'Ravshan To‘xtayev' },
  { id: 'U-1057', name: 'Sabina Xolmatova' },
  { id: 'U-1058', name: 'Sanjar Boboyev' },
  { id: 'U-1059', name: 'Shohruh Mirzayev' },
  { id: 'U-1060', name: 'Zarina Hamidova' },
  { id: 'U-1061', name: 'Umida Sobirova' },
  { id: 'U-1062', name: 'Temur Komilov' },
  { id: 'U-1066', name: 'Feruza Yo‘ldosheva' },
];

const PRODUCTS: ReadonlyArray<{ id: string; name: string }> = [
  { id: '501', name: 'Simsiz quloqchinlar' },
  { id: '502', name: 'Bolalar termos shishasi' },
  { id: '503', name: 'Aqlli soat' },
  { id: '504', name: 'Massaj qurilmasi' },
  { id: '505', name: 'Quvvat banki 20 000 mAh' },
];

/** Mock lid: holat vaqtlari va qatorlar (`lead.lead`, `lead.lead_item`). */
export interface MockBonusLead extends BonusLead {
  orderNumber: string;
  confirmedBy: string;
  confirmedAt: string;
  deliveredAt: string | null;
  refusedAt: string | null;
  returnedAt: string | null;
}

interface Store {
  now: number;
  leads: MockBonusLead[];
  entries: BonusEntry[];
  seq: number;
}

const iso = (time: number) => new Date(time).toISOString();
const productName = (id: string) => PRODUCTS.find((product) => product.id === id)?.name ?? null;
const operatorName = (id: string) => MOCK_BONUS_OPERATORS.find((operator) => operator.id === id)?.name ?? id;

let clockOffset = 0;
const mockNow = () => Date.now() + clockOffset;
let store: Store = seed(Date.now());

function newLead(target: Store, operatorId: string, confirmedAt: number, upsell: number, productIndex: number): MockBonusLead {
  target.seq += 1;
  const seq = target.seq;
  const main = PRODUCTS[productIndex % PRODUCTS.length];
  const items = [{ id: `${seq}01`, productId: main.id, isUpsell: false, addedBy: null as string | null }];
  for (let index = 0; index < upsell; index += 1) {
    const extra = PRODUCTS[(productIndex + index + 1) % PRODUCTS.length];
    items.push({ id: `${seq}0${index + 2}`, productId: extra.id, isUpsell: true, addedBy: operatorId });
  }
  const lead: MockBonusLead = {
    id: String(70_000 + seq),
    orderId: String(80_000 + seq),
    orderNumber: `L-${2000 + seq}`,
    orderStatus: 'CONFIRMED',
    confirmedBy: operatorId,
    confirmedAt: iso(confirmedAt),
    deliveredAt: null,
    refusedAt: null,
    returnedAt: null,
    items,
  };
  target.leads.push(lead);
  return lead;
}

function deliver(target: Store, lead: MockBonusLead, at: number, setting: number): number {
  lead.deliveredAt = iso(at);
  lead.orderStatus = 'DELIVERED';
  const added = earnBonuses(target.entries, lead, setting, iso(at), () => String(90_000 + target.entries.length + 1));
  target.entries.push(...added);
  return added.length;
}

function giveBack(target: Store, lead: MockBonusLead, at: number): void {
  lead.returnedAt = iso(at);
  lead.orderStatus = 'RETURNED_GRADED';
  target.entries = cancelBonuses(target.entries, lead.id, iso(at));
}

/**
 * Namuna: joriy va oldingi 2 oy, har operatorga oyiga 14–30 tasdiq (joriy oyda — o'tgan kunlarga mutanosib). Taxminan
 * 68% mijoz oladi, 24% olmaydi, qolgani yakunlanmagan; har 7- yoki 11- lidda upsell tovar. Yetkazilgan upsell buyurtmalarning
 * bir qismi 3–9 kundan keyin qaytariladi — bonus qaytarilgan oyda bekor bo'ladi (oy chegarasidan o'tsa ham).
 */
function seed(now: number): Store {
  const target: Store = { now, leads: [], entries: [], seq: 0 };
  const current = monthOf(now);
  for (const month of [shiftMonth(current, -2), shiftMonth(current, -1), current]) {
    const { start, end } = monthBounds(month);
    const until = Math.min(end, now);
    if (until <= start) continue;
    const share = (until - start) / (end - start);
    for (const [operatorIndex, operator] of MOCK_BONUS_OPERATORS.entries()) {
      const count = Math.round(seeded(`${operator.id}-${month}`, 14, 30) * share);
      for (let index = 0; index < count; index += 1) {
        const roll = seeded(`${operator.id}-${month}-${index}`, 0, 99);
        const confirmedAt = start + Math.floor(((index + 0.5) / count) * (until - start));
        const upsell = roll % 7 === 0 || roll % 11 === 0 ? (roll % 22 === 0 ? 2 : 1) : 0;
        const lead = newLead(target, operator.id, confirmedAt, upsell, operatorIndex + index);
        const outcomeAt = confirmedAt + (1 + (roll % 3)) * DAY;
        if (outcomeAt > now) continue;
        if (roll < 68) {
          deliver(target, lead, outcomeAt, SEED_SETTING);
          const backAt = outcomeAt + (3 + (roll % 7)) * DAY;
          if (upsell && roll % 5 === 0 && backAt <= now) giveBack(target, lead, backAt);
        } else if (roll < 92) {
          lead.refusedAt = iso(outcomeAt);
          lead.orderStatus = 'REFUSED';
        }
      }
    }
  }
  // O'tgan oyda yetkazilib, shu oyda qaytarilgan upsell (Temur K.): o'tgan oy o'zgarmaydi, bekor — shu oyda.
  const { start } = monthBounds(current);
  const backAt = start + 2 * DAY + 10 * 3_600_000;
  if (backAt <= now) {
    const lead = newLead(target, 'U-1062', start - 6 * DAY, 1, 2);
    deliver(target, lead, start - 4 * DAY, SEED_SETTING);
    giveBack(target, lead, backAt);
  }
  return target;
}

/** e2e va skrinshot: namunani boshqa «hozir» bilan qayta yaratish. */
export function resetMockFinanceBonus(now = Date.now()): void {
  clockOffset = now - Date.now();
  store = seed(now);
}

/** e2e (TC4): operator tasdiqlagan yangi buyurtma, `upsell` ta qo'shimcha tovar bilan. */
export function addMockBonusLead(operatorId: string, confirmedAt: number, upsell = 1): MockBonusLead {
  return newLead(store, operatorId, confirmedAt, upsell, 0);
}

/** e2e: buyurtma yetkazildi — bonus `db.operatorBonus` dagi hozirgi summa bilan (backend `earn`). Qaytadi: yozilgan soni. */
export function deliverMockBonusLead(leadId: string, at = mockNow()): number {
  const lead = store.leads.find((item) => item.id === leadId);
  if (!lead) throw new Error(`lid ${leadId} yo‘q`);
  return deliver(store, lead, at, db.operatorBonus.upsellBonus);
}

/** e2e: mijoz olmadi — bonus yo'q. */
export function refuseMockBonusLead(leadId: string, at = mockNow()): void {
  const lead = store.leads.find((item) => item.id === leadId);
  if (!lead) throw new Error(`lid ${leadId} yo‘q`);
  lead.refusedAt = iso(at);
  lead.orderStatus = 'REFUSED';
}

/** e2e: yetkazilgandan keyin qaytarildi — bonus bekor (backend `cancel`). */
export function returnMockBonusLead(leadId: string, at = mockNow()): void {
  const lead = store.leads.find((item) => item.id === leadId);
  if (!lead) throw new Error(`lid ${leadId} yo‘q`);
  giveBack(store, lead, at);
}

export const mockBonusEntries = (): readonly BonusEntry[] => store.entries;

const inRange = (value: string | null, start: number, end: number) => value !== null && Date.parse(value) >= start && Date.parse(value) < end;

/** Oylik hisobot (taklif §1) — `GET /admin/finance/operator-bonuses?month=`. */
export function mockBonusReport(month: MonthKey): OperatorBonusReport {
  const now = mockNow();
  const { from, to, start, end } = monthBounds(month);
  const closed = end <= now;
  const ids = new Set<string>();
  for (const lead of store.leads) if (inRange(lead.confirmedAt, start, end)) ids.add(lead.confirmedBy);
  for (const entry of store.entries) if (inRange(entry.earnedAt, start, end) || inRange(entry.cancelledAt, start, end)) ids.add(entry.operatorId);
  const items: OperatorBonusRow[] = [...ids].sort().map((operatorId) => {
    const confirmed = store.leads.filter((lead) => lead.confirmedBy === operatorId && inRange(lead.confirmedAt, start, end));
    const delivered = confirmed.filter((lead) => lead.deliveredAt !== null).length;
    const refused = confirmed.filter((lead) => lead.refusedAt !== null && lead.deliveredAt === null).length;
    const bonus = bonusTotals(store.entries, operatorId, start, end);
    const row = {
      operatorId,
      operatorName: operatorName(operatorId),
      confirmed: confirmed.length,
      delivered,
      refused,
      pending: confirmed.length - delivered - refused,
      saleRate: percent(delivered, delivered + refused),
      salesBonus: null,
      upsellBonusEarned: bonus.earned,
      upsellBonusEarnedCount: bonus.earnedCount,
      upsellBonusCancelled: bonus.upsellBonusCancelled,
      upsellBonusCancelledCount: bonus.cancelledCount,
      upsellBonus: bonus.upsellBonus,
      upsellBonusCount: bonus.upsellBonusCount,
    };
    return { ...row, total: rowTotal(row) };
  });
  return { month, from, to: closed ? to : tashkentDate(now), closed, generatedAt: iso(now), items };
}

function monthError(month: string | null): Response | null {
  if (!isMonthKey(month)) return fail(400, 'VALIDATION_ERROR', 'month — YYYY-MM bo‘lishi kerak', undefined, { details: [{ field: 'month', error: 'month — YYYY-MM' }] });
  if (month > monthOf(mockNow())) return fail(400, 'VALIDATION_ERROR', 'Kelajak oy uchun hisobot yo‘q', undefined, { details: [{ field: 'month', error: 'kelajak oy' }] });
  return null;
}

export const financeBonusHandlers = [
  http.get(`${API}/admin/finance/operator-bonuses`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, VIEW_ROLES);
    if (denied) return denied;
    const month = new URL(request.url).searchParams.get('month');
    const invalid = monthError(month);
    if (invalid) return invalid;
    return ok(mockBonusReport(String(month)));
  }),

  http.get(`${API}/admin/finance/operator-bonuses/statement`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, VIEW_ROLES);
    if (denied) return denied;
    const month = new URL(request.url).searchParams.get('month');
    const invalid = monthError(month);
    if (invalid) return invalid;
    const report = mockBonusReport(String(month));
    const pdf = samplePdf([
      `Operator bonus vedomosti ${report.from} - ${report.to}`,
      report.closed ? 'Oy yopildi' : 'Oraliq kesim',
      ...report.items.map((row) => `${row.operatorName} ${row.operatorId}: ${row.total}`),
    ]);
    return new Response(pdf.buffer as ArrayBuffer, {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="operator-bonus_${String(month)}.pdf"` },
    });
  }),

  http.get(`${API}/admin/finance/operator-bonuses/:operatorId/lines`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies, VIEW_ROLES);
    if (denied) return denied;
    const month = new URL(request.url).searchParams.get('month');
    const invalid = monthError(month);
    if (invalid) return invalid;
    const operatorId = String(params.operatorId);
    if (!MOCK_BONUS_OPERATORS.some((operator) => operator.id === operatorId)) return fail(404, 'NOT_FOUND', 'Operator topilmadi');
    const { start, end } = monthBounds(String(month));
    const items: OperatorBonusLine[] = store.entries
      .filter((entry) => entry.operatorId === operatorId && (inRange(entry.earnedAt, start, end) || inRange(entry.cancelledAt, start, end)))
      .map((entry) => {
        const lead = store.leads.find((item) => item.id === entry.leadId);
        return {
          id: entry.id,
          kind: entry.kind,
          leadId: entry.leadId,
          orderId: entry.orderId,
          orderNumber: lead?.orderNumber ?? null,
          productId: entry.productId,
          productName: productName(entry.productId),
          amount: entry.amount,
          earnedAt: entry.earnedAt,
          cancelledAt: entry.cancelledAt,
          earnedInPeriod: inRange(entry.earnedAt, start, end),
          cancelledInPeriod: inRange(entry.cancelledAt, start, end),
        };
      })
      .sort((a, b) => Date.parse(b.cancelledInPeriod ? String(b.cancelledAt) : b.earnedAt) - Date.parse(a.cancelledInPeriod ? String(a.cancelledAt) : a.earnedAt));
    return ok({ items });
  }),
];
