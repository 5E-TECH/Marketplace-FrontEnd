import { HttpResponse, http } from 'msw';
import {
  bonusReportRow,
  bonusTotals,
  cancelBonuses,
  earnBonuses,
  isMonthKey,
  monthBounds,
  monthOf,
  reportTotalsRow,
  shiftMonth,
  type BonusEntry,
  type BonusLead,
  type BonusSetting,
} from '../../features/financeBonus/lib/bonusRules';
import type { MonthKey, OperatorBonusCancelReason, OperatorBonusLine, OperatorBonusReport, OperatorBonusRow } from '../../features/financeBonus/model/bonusTypes';
import { db } from '../db';
import { samplePdf } from '../samplePdf';
import { API, fail, ok, seeded } from '../utils';
import { guard } from './staff';

/**
 * Operator bonuslari (FE-44). Mock = backend b0e9ab7 (BE-51):
 * - `GET /admin/finance/operator-bonuses?month=` — `OperatorBonusReportDto`; `…/csv?month=` — backend CSV i aynan
 *   (`operatorBonusCsv`: UTF-8 BOM, «;», CRLF, oxirida «Jami»), auditga yoziladi (`finance.operator-bonus.export`).
 *   Rollar: FINANCE, SUPERADMIN; boshqasi — 403 «Bu amal uchun ruxsat yetarli emas». Query: faqat `month`
 *   (`forbidNonWhitelisted`: boshqa parametr — 400 «property … should not exist»); `month` YYYY-MM emas — 400
 *   `["month: YYYY-MM kerak"]`, `details[].field = ""`. Kelajak oy — 200 (bo'sh hisobot), `to` — oyning oxirgi kuni.
 * - bonus qatorlari `lead.operator_bonus` kabi saqlanadi va faqat backend qoidasi bilan yoziladi/bekor qilinadi
 *   (`earnBonuses`, `cancelBonuses` — operator-bonus.service.ts); hisobot — `bonusTotals` + `bonusReportRow`.
 * - taklif (backendda hali yo'q, real — 404): `…/{operatorId}/lines` (§2) va `…/statement` (§3).
 */

const VIEW_ROLES = ['FINANCE', 'SUPERADMIN'];
const DAY = 86_400_000;
const HOUR = 3_600_000;
/** Namunadagi bonuslar yozilgan paytdagi sozlama; keyingi yozuvlar — `db.operatorBonus` dagi hozirgi summa. */
const SEED_SETTING: BonusSetting = { saleBonus: 5_000, upsellBonus: 10_000 };
const API_CLIENT_ONLY_MESSAGE = 'Eksport faqat panel orqali: X-Requested-With sarlavhasi kerak';

/** Hisobotdagi operatorlar (hujjat-operator-bonus taxtasidagi jamoa), backenddagidek raqamli ID. */
export const MOCK_BONUS_OPERATORS: ReadonlyArray<{ id: string; name: string }> = [
  { id: '1051', name: 'Dilnoza Rahimova' },
  { id: '1052', name: 'Feruza Yo‘ldosheva' },
  { id: '1053', name: 'Jamshid Eshonqulov' },
  { id: '1054', name: 'Lola Azimova' },
  { id: '1055', name: 'Marjona Ismoilova' },
  { id: '1056', name: 'Ravshan To‘xtayev' },
  { id: '1057', name: 'Sabina Xolmatova' },
  { id: '1058', name: 'Sanjar Boboyev' },
  { id: '1059', name: 'Shohruh Mirzayev' },
  { id: '1060', name: 'Temur Komilov' },
  { id: '1061', name: 'Umida Sobirova' },
  { id: '1062', name: 'Zarina Hamidova' },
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
  confirmedAt: string;
  deliveredAt: string | null;
  refusedAt: string | null;
  returnedAt: string | null;
}

interface Store {
  leads: MockBonusLead[];
  entries: BonusEntry[];
  seq: number;
}

const iso = (time: number) => new Date(time).toISOString();
const productName = (id: string | null) => PRODUCTS.find((product) => product.id === id)?.name ?? null;
/** Identity ismi; topilmasa — backenddagidek `#ID`. */
const operatorName = (id: string) => MOCK_BONUS_OPERATORS.find((operator) => operator.id === id)?.name ?? `#${id}`;

let clockOffset = 0;
const mockNow = () => Date.now() + clockOffset;
let store: Store = seed(Date.now());
/** Backend auditi (`finance.operator-bonus.export`): kim, qaysi oy — e2e tekshiradi. */
let exportsLog: Array<{ actorId: string; month: string }> = [];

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
    productId: main.id,
    confirmedAt: iso(confirmedAt),
    deliveredAt: null,
    refusedAt: null,
    returnedAt: null,
    items,
  };
  target.leads.push(lead);
  return lead;
}

function deliver(target: Store, lead: MockBonusLead, at: number, setting: BonusSetting): number {
  lead.deliveredAt = iso(at);
  lead.orderStatus = 'DELIVERED';
  const added = earnBonuses(target.entries, lead, setting, iso(at), () => String(90_000 + target.entries.length + 1));
  target.entries.push(...added);
  return added.length;
}

function cancel(target: Store, lead: MockBonusLead, at: number, reason: OperatorBonusCancelReason): void {
  if (reason === 'RETURNED') {
    lead.returnedAt = iso(at);
    lead.orderStatus = 'RETURNED_GRADED';
  }
  target.entries = cancelBonuses(target.entries, lead.id, iso(at), reason);
}

/**
 * Namuna: joriy va oldingi 2 oy, har operatorga oyiga 14–30 tasdiq (joriy oyda — o'tgan kunlarga mutanosib). Taxminan
 * 68% mijoz oladi (sotuv bonusi), 24% olmaydi, qolgani yakunlanmagan; har 7- yoki 11- lidda upsell tovar. Yetkazilgan
 * buyurtmalarning bir qismi 3–9 kundan keyin qaytariladi — bonuslar qaytarilgan oyda bekor (oy chegarasidan o'tsa ham).
 * Temur K. — firibgarlik qarori (soxta tasdiq): ikki buyurtmasi bonusi shu oyda `FRAUD` bilan bekor.
 */
function seed(now: number): Store {
  const target: Store = { leads: [], entries: [], seq: 0 };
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
          if (roll % 9 === 0 && backAt <= now) cancel(target, lead, backAt, 'RETURNED');
        } else if (roll < 92) {
          lead.refusedAt = iso(outcomeAt);
          lead.orderStatus = 'REFUSED';
        }
      }
    }
  }
  const { start } = monthBounds(current);
  // O'tgan oyda yetkazilib, shu oyda qaytarilgan upsell (Zarina H.): o'tgan oy o'zgarmaydi, bekor — shu oyda.
  const backAt = start + 2 * DAY + 10 * HOUR;
  if (backAt <= now) {
    const lead = newLead(target, '1062', start - 6 * DAY, 1, 2);
    deliver(target, lead, start - 4 * DAY, SEED_SETTING);
    cancel(target, lead, backAt, 'RETURNED');
  }
  // Firibgarlik qarori (REVOKE_BONUS): Temur K. ning shu oyda yetkazilgan ikki buyurtmasi bonusi bekor.
  const decidedAt = start + 3 * DAY + 15 * HOUR;
  if (decidedAt <= now) {
    for (const lead of target.leads.filter((item) => item.confirmedBy === '1060' && item.deliveredAt !== null && Date.parse(item.deliveredAt) >= start && Date.parse(item.deliveredAt) < decidedAt).slice(0, 2)) {
      cancel(target, lead, decidedAt, 'FRAUD');
    }
  }
  return target;
}

/** e2e va skrinshot: namunani boshqa «hozir» bilan qayta yaratish. */
export function resetMockFinanceBonus(now = Date.now()): void {
  clockOffset = now - Date.now();
  store = seed(now);
  exportsLog = [];
}

/** e2e (TC4): operator tasdiqlagan yangi buyurtma, `upsell` ta qo'shimcha tovar bilan. */
export function addMockBonusLead(operatorId: string, confirmedAt: number, upsell = 1): MockBonusLead {
  return newLead(store, operatorId, confirmedAt, upsell, 0);
}

const findLead = (leadId: string) => {
  const lead = store.leads.find((item) => item.id === leadId);
  if (!lead) throw new Error(`lid ${leadId} yo‘q`);
  return lead;
};

/** e2e: buyurtma yetkazildi — bonuslar `db.operatorBonus` dagi hozirgi summalar bilan (backend `earn`). Qaytadi: yozilgan soni. */
export function deliverMockBonusLead(leadId: string, at = mockNow()): number {
  return deliver(store, findLead(leadId), at, { saleBonus: db.operatorBonus.saleBonus, upsellBonus: db.operatorBonus.upsellBonus });
}

/** e2e: mijoz olmadi — bonus yo'q. */
export function refuseMockBonusLead(leadId: string, at = mockNow()): void {
  const lead = findLead(leadId);
  lead.refusedAt = iso(at);
  lead.orderStatus = 'REFUSED';
}

/** e2e: yetkazilgandan keyin qaytarildi — bonuslar bekor (backend `cancel`, `RETURNED`). */
export function returnMockBonusLead(leadId: string, at = mockNow()): void {
  cancel(store, findLead(leadId), at, 'RETURNED');
}

/** e2e: firibgarlik qarori (REVOKE_BONUS) — lid bonuslari bekor (`FRAUD`). */
export function revokeMockBonusLead(leadId: string, at = mockNow()): void {
  cancel(store, findLead(leadId), at, 'FRAUD');
}

export const mockBonusEntries = (): readonly BonusEntry[] => store.entries;
export const mockBonusExports = (): ReadonlyArray<{ actorId: string; month: string }> => exportsLog;

/** Oylik hisobot (`OperatorBonusService.report`). */
export function mockBonusReport(month: MonthKey): OperatorBonusReport {
  const now = mockNow();
  const { from, to, start, end } = monthBounds(month);
  const items: OperatorBonusRow[] = bonusTotals(store.entries, start, end).map((totals) => bonusReportRow(totals, operatorName(totals.operatorId)));
  return {
    month, from, to, closed: end <= now, generatedAt: iso(now),
    saleBonusSetting: db.operatorBonus.saleBonus, upsellBonusSetting: db.operatorBonus.upsellBonus,
    items, totals: reportTotalsRow(items),
  };
}

/** Backend `csvCell` (libs/common/src/files/csv.ts): bo'lak boshidagi formula belgisi oldiga «'», «;»/qo'shtirnoq — qo'shtirnoqda. */
function csvCell(value: string): string {
  let text = value.replace(/(^|[,;\t\r\n])([ \t"]*)(?=[=+\-@])/g, "$1$2'");
  if (/^[\t\r]/.test(text)) text = `'${text}`;
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Backend `operatorBonusCsv` aynan: sarlavha, `items`, oxirida «Jami»; summalar xom butun son (manfiy ham). */
export function operatorBonusCsv(report: OperatorBonusReport): { fileName: string; content: string } {
  const header = [
    'Operator ID', 'Operator', 'Sotuvlar', 'Sotuv bonusi (yozilgan), so‘m', 'Upsell tovarlar', 'Upsell bonusi (yozilgan), so‘m',
    'Bekor qilingan', 'Bekor qilingan, so‘m', 'shundan qaytarish, so‘m', 'shundan firibgarlik, so‘m', 'Sotuv bonusi (sof), so‘m',
    'Upsell bonusi (sof), so‘m', 'Jami, so‘m',
  ];
  const line = (row: OperatorBonusRow, label?: string) => [
    csvCell(row.operatorId ?? ''), csvCell(label ?? row.operatorName ?? ''), row.sales, row.salesBonusEarned, row.upsells,
    row.upsellBonusEarned, row.cancelledCount, row.cancelled, row.cancelledReturned, row.cancelledFraud, row.salesBonus,
    row.upsellBonus, row.total,
  ].join(';');
  return {
    fileName: `operator-bonus_${report.month}.csv`,
    content: `\ufeff${[header.join(';'), ...report.items.map((row) => line(row)), line(report.totals, 'Jami')].join('\r\n')}\r\n`,
  };
}

/** `OperatorBonusReportQueryDto` + `forbidNonWhitelisted` — backend javobi aynan (ortiqcha parametr birinchi). */
function monthQueryError(url: URL): Response | null {
  const messages: string[] = [];
  for (const key of new Set(url.searchParams.keys())) if (key !== 'month') messages.push(`property ${key} should not exist`);
  if (!isMonthKey(url.searchParams.get('month'))) messages.push('month: YYYY-MM kerak');
  if (!messages.length) return null;
  const field = (message: string) => /^property\s+(\S+)\s+/.exec(message)?.[1] ?? '';
  return fail(400, 'VALIDATION_ERROR', messages[0], undefined, { message: messages, details: messages.map((error) => ({ field: field(error), error })) });
}

/** Taklif endpointlari (§2, §3) uchun soddaroq tekshiruv. */
function proposalMonthError(month: string | null): Response | null {
  return isMonthKey(month) ? null : fail(400, 'VALIDATION_ERROR', 'month: YYYY-MM kerak', undefined, { message: ['month: YYYY-MM kerak'], details: [{ field: '', error: 'month: YYYY-MM kerak' }] });
}

const inRange = (value: string | null, start: number, end: number) => value !== null && Date.parse(value) >= start && Date.parse(value) < end;

export const financeBonusHandlers = [
  http.get(`${API}/admin/finance/operator-bonuses`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, VIEW_ROLES);
    if (denied) return denied;
    const url = new URL(request.url);
    const invalid = monthQueryError(url);
    if (invalid) return invalid;
    return ok(mockBonusReport(String(url.searchParams.get('month'))));
  }),

  http.get(`${API}/admin/finance/operator-bonuses/csv`, ({ request, cookies }) => {
    const { denied, actor } = guard(request, cookies, VIEW_ROLES);
    if (denied) return denied;
    const url = new URL(request.url);
    const invalid = monthQueryError(url);
    if (invalid) return invalid;
    if (!request.headers.get('authorization') && !request.headers.get('x-requested-with')) return fail(403, 'FORBIDDEN', API_CLIENT_ONLY_MESSAGE);
    const month = String(url.searchParams.get('month'));
    const file = operatorBonusCsv(mockBonusReport(month));
    exportsLog.push({ actorId: actor.id, month });
    return new HttpResponse(file.content, {
      headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${file.fileName}"`, 'Cache-Control': 'private, no-store' },
    });
  }),

  http.get(`${API}/admin/finance/operator-bonuses/statement`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, VIEW_ROLES);
    if (denied) return denied;
    const month = new URL(request.url).searchParams.get('month');
    const invalid = proposalMonthError(month);
    if (invalid) return invalid;
    const report = mockBonusReport(String(month));
    const pdf = samplePdf([
      `Operator bonus vedomosti ${report.from} - ${report.to}`,
      report.closed ? 'Oy yopildi' : 'Oraliq kesim',
      ...report.items.map((row) => `${row.operatorName ?? ''} ${row.operatorId ?? ''}: ${row.total}`),
    ]);
    return new Response(pdf.buffer as ArrayBuffer, {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="operator-bonus_${String(month)}.pdf"` },
    });
  }),

  http.get(`${API}/admin/finance/operator-bonuses/:operatorId/lines`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies, VIEW_ROLES);
    if (denied) return denied;
    const month = new URL(request.url).searchParams.get('month');
    const invalid = proposalMonthError(month);
    if (invalid) return invalid;
    const operatorId = String(params.operatorId);
    if (!/^\d{1,19}$/.test(operatorId)) return fail(400, 'VALIDATION_ERROR', 'operatorId: musbat son', undefined, { message: ['operatorId: musbat son'], details: [{ field: '', error: 'operatorId: musbat son' }] });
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
          cancelReason: entry.cancelledAt ? (entry.cancelReason ?? 'RETURNED') : null,
          earnedInPeriod: inRange(entry.earnedAt, start, end),
          cancelledInPeriod: inRange(entry.cancelledAt, start, end),
        };
      })
      .sort((a, b) => Date.parse(b.cancelledInPeriod ? String(b.cancelledAt) : b.earnedAt) - Date.parse(a.cancelledInPeriod ? String(a.cancelledAt) : a.earnedAt) || Number(b.id) - Number(a.id));
    return ok({ items });
  }),
];
