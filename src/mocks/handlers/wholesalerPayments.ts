import { http } from 'msw';
import type { MoneyMovement, MoneyState, MoneyTab } from '../../features/wholesalerCabinet/model/paymentTypes';
import { buildCsv } from '../../shared/lib/csv';
import { db } from '../db';
import { actDto, mockAccepted, moneyRowsOf, paymentsStore, settlementDto, settlementsOfWholesaler, type MockMoneyRow, type MockSettlement } from '../fixtures/wholesalerPayments';
import { samplePdf } from '../samplePdf';
import { API, fail, ok, pageOf } from '../utils';
import { currentMockUser } from './auth';
import { guard } from './wholesalerCabinet';

/**
 * «To'lovlar va aktlar» (FE-24). Akt-sverka — BE-33/BE-46 qoidalari (`wholesaler-settlements.controller.ts`,
 * `settlement-response.service.ts`): o'z akti (boshqasi 403), qabul bir marta, ochiq e'tirozda qabul yo'q (409), qabul
 * qilingan aktga e'tiroz yo'q (409), VOID — hech biri; izoh 3–2000 belgi. Moliya tomoni —
 * `admin/finance/act-responses`. Pul harakatlari — taklif §1 (docs/api-taklif/fe-24-optovik-tolovlar.md).
 */

/** e2e: xato holatlari — ro'yxat (500), akt PDF (500). */
export const mockPaymentFailures = { movements: false, pdf: false };

/** Namuna «hozir»i: e2e sahifa soati (14.01.2027) bilan Node soati farqi — qabul va e'tiroz vaqti (fraud.ts naqshi). */
let clockOffset = 0;
const nowIso = () => new Date(Date.now() + clockOffset).toISOString();
/** Moliya hisob-kitobi (FE-51) ham shu soatda: `run`, bank fayli va «To‘landi». */
export const mockPaymentsNow = () => Date.now() + clockOffset;

/** e2e: qabul, e'tiroz va javob vaqtini sahifa soatiga tenglash. */
export function setMockPaymentsClock(now: number): void {
  clockOffset = now - Date.now();
}

export function resetMockPaymentFailures(): void {
  mockPaymentFailures.movements = false;
  mockPaymentFailures.pdf = false;
  clockOffset = 0;
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ORDER_PREVIEW = 5;

function matches(row: MockMoneyRow, url: URL, withState: boolean): boolean {
  const state = url.searchParams.get('state');
  const search = text(url.searchParams.get('search')).toUpperCase().replace(/^L-?/, '');
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  const productId = url.searchParams.get('productId');
  if (withState && state && row.state !== state) return false;
  if (from && DAY.test(from) && row.day < from) return false;
  if (to && DAY.test(to) && row.day > to) return false;
  if (productId && row.productId !== productId) return false;
  if (search && !row.orders.some((order) => order.orderNumber.replace(/^L-/, '').includes(search))) return false;
  return true;
}

/** Javob qatori: optovik ID siz, buyurtmalarning boshi. */
const movementView = (row: MockMoneyRow): MoneyMovement => ({
  id: row.id, day: row.day, productId: row.productId, productName: row.productName, state: row.state, quantity: row.quantity,
  unitPrice: row.unitPrice, amount: row.amount, entries: row.entries, elchiPaidAt: row.elchiPaidAt, reconciliation: row.reconciliation,
  settlementNumber: row.settlementNumber, orders: row.orders.slice(0, ORDER_PREVIEW), reversal: row.reversal,
});

function ownSettlement(wholesalerId: string, id: unknown): { item: MockSettlement | null; denied: Response | null } {
  const item = paymentsStore.settlements.find((entry) => entry.id === String(id)) ?? null;
  if (!item) return { item: null, denied: fail(404, 'NOT_FOUND', 'Akt topilmadi') };
  if (item.wholesalerId !== wholesalerId) return { item: null, denied: fail(403, 'FORBIDDEN', 'Boshqa optovik akti') };
  return { item, denied: null };
}

const FINANCE_READ = ['ADMIN', 'SUPERADMIN', 'FINANCE'];
const FINANCE_WRITE = ['FINANCE', 'SUPERADMIN'];
const SETTLEMENT_STATES = ['READY', 'EXPORTED', 'PAID', 'NETTED', 'VOID'];

export function staff(request: Request, cookies: Record<string, string>, roles: readonly string[]) {
  const user = currentMockUser(request, cookies);
  if (!user) return { denied: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan'), user: null };
  if (!roles.includes(user.role)) return { denied: fail(403, 'FORBIDDEN', 'Bu amal uchun ruxsat yetarli emas'), user: null };
  return { denied: null, user };
}

/** Akt-sverka PDF matni — backend `actPdf` qatorlari bilan bir xil tartibda. */
function actPdf(item: MockSettlement) {
  const wholesaler = db.inbound.wholesalers.find((entry) => entry.id === item.wholesalerId);
  const day = (iso: string) => iso.slice(0, 10).split('-').reverse().join('.');
  const money = (value: number) => value.toLocaleString('ru-RU').replace(/\s/g, ' ');
  const payout = item.exportedTotal ?? Math.max(0, item.totalAmount - item.debtDeducted);
  const lines = [
    `AKT-SVERKA ${item.number}`,
    `Davr: ${day(item.periodStart)} - ${day(item.periodEnd)}`,
    'Komissioner: Elchi Market MChJ',
    `Komitent: ${wholesaler?.name ?? item.wholesalerId}, STIR ${wholesaler?.tin ?? '-'}`,
    `Asos: komissiya shartnomasi ${wholesaler?.contractNumber ?? '-'}`,
    `Qaytarish muddati: ${item.returnWindowDays} kun`,
    `Holat: ${item.status}`,
    'Buyurtma | Tovar | Soni | Yetkazilgan | Summa, som',
    ...item.items.map((row) => `${row.orderId} | ${row.productId ?? '-'} | ${row.quantity ?? '-'} | ${day(row.deliveredAt)} | ${money(row.amount)}`),
    `Tovarlar jami: ${money(item.totalAmount)} som`,
    `Oldingi qaytarishlar qarzi ushlandi: ${money(item.debtDeducted)} som`,
    `Otkaziladi: ${money(payout)} som`,
    'Komissioner ______________    Komitent ______________',
  ];
  return new Response(samplePdf(lines).buffer as ArrayBuffer, {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="akt-sverka_${item.number}_${item.periodEnd}.pdf"` },
  });
}

/** Moliya ro'yxati (`GET disputes`): ochiqlari tepada, eskisi oldin. */
function allDisputes() {
  return paymentsStore.settlements.flatMap((item) => item.disputes).sort((a, b) => (a.status === b.status ? a.createdAt.localeCompare(b.createdAt) : a.status === 'OPEN' ? -1 : 1));
}

export const wholesalerPaymentHandlers = [
  // ── Optovik: akt-sverkalar (BE-33 / BE-46) ──
  http.get(`${API}/wholesaler/settlements`, ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    const items = settlementsOfWholesaler(wholesaler.id).filter((item) => !status || item.status === status).map((item) => ({ ...settlementDto(item), paidBy: null }));
    return ok(pageOf(items, url));
  }),

  http.get(`${API}/wholesaler/settlements/:id/act.pdf`, ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const own = ownSettlement(wholesaler.id, params.id);
    if (own.denied) return own.denied;
    if (mockPaymentFailures.pdf) return fail(500, 'INTERNAL_ERROR', 'PDF tayyorlanmadi');
    return actPdf(own.item as MockSettlement);
  }),

  http.get(`${API}/wholesaler/settlements/:id`, ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const own = ownSettlement(wholesaler.id, params.id);
    return own.denied ?? ok(actDto(own.item as MockSettlement, true));
  }),

  // Qabul: takror — o'sha natija; ochiq e'tiroz — 409; VOID — 409. Qabul summasi saqlanadi (summa o'zgarsa amalda emas).
  http.post(`${API}/wholesaler/settlements/:id/accept`, ({ request, cookies, params }) => {
    const { denied, wholesaler, user } = guard(request, cookies);
    if (denied) return denied;
    const own = ownSettlement(wholesaler.id, params.id);
    if (own.denied) return own.denied;
    const item = own.item as MockSettlement;
    if (!mockAccepted(item)) {
      if (item.status === 'VOID') return fail(409, 'CONFLICT', 'Tovarlar qaytgan akt — javob yo‘q');
      if (item.disputes.some((dispute) => dispute.status === 'OPEN')) return fail(409, 'CONFLICT', 'E’tirozga moliya javobi kutilmoqda — keyin qabul qiling');
      item.acceptedAt = nowIso();
      item.acceptedBy = user.id;
      item.acceptedTotal = item.exportedTotal ?? Math.max(0, item.totalAmount - item.debtDeducted);
    }
    return ok(actDto(item, true));
  }),

  http.post(`${API}/wholesaler/settlements/:id/dispute`, async ({ request, cookies, params }) => {
    const { denied, wholesaler, user } = guard(request, cookies);
    if (denied) return denied;
    const own = ownSettlement(wholesaler.id, params.id);
    if (own.denied) return own.denied;
    const item = own.item as MockSettlement;
    const body = (await request.json().catch(() => ({}))) as { comment?: unknown };
    const comment = text(body.comment);
    if (comment.length < 3 || comment.length > 2000) return fail(400, 'VALIDATION_ERROR', 'Izoh majburiy (3–2000 belgi)', undefined, { details: [{ field: 'comment', message: 'Izoh majburiy (3–2000 belgi)' }] });
    if (mockAccepted(item)) return fail(409, 'CONFLICT', 'Akt qabul qilingan — e’tiroz yo‘q');
    if (item.status === 'VOID') return fail(409, 'CONFLICT', 'Tovarlar qaytgan akt — javob yo‘q');
    if (item.disputes.some((dispute) => dispute.status === 'OPEN')) return fail(409, 'CONFLICT', 'Bu aktda ochiq e’tiroz bor — moliya javobini kuting');
    item.disputes.push({
      id: String(paymentsStore.nextDisputeId++), settlementId: item.id, settlementNumber: item.number, wholesalerId: item.wholesalerId, comment, createdBy: user.id,
      createdAt: nowIso(), status: 'OPEN', answer: null, answeredBy: null, answeredAt: null,
    });
    return ok(actDto(item, true));
  }),

  // ── Taklif §1: pul harakatlari va CSV ──
  http.get(`${API}/wholesaler/money/movements/export`, ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const rows = moneyRowsOf(wholesaler.id).filter((row) => matches(row, url, true));
    // Har yozuv alohida qatorda — buyurtma raqami bilan.
    const entries = rows.flatMap((row) => row.orders.map((order) => ({ row, order })));
    const csv = buildCsv(
      [
        { header: 'Yetkazilgan kun', value: ({ row }) => row.day },
        { header: 'Buyurtma', value: ({ order }) => order.orderNumber },
        { header: 'Mahsulot', value: ({ row }) => row.productName },
        { header: 'Holat', value: ({ row }) => row.state },
        { header: 'Summa', value: ({ order }) => order.amount },
        { header: 'Elchi o‘tkazdi', value: ({ row }) => row.elchiPaidAt?.slice(0, 10) ?? '' },
      ],
      entries,
    );
    const today = new Date(Date.parse(nowIso()) + 5 * 3_600_000).toISOString().slice(0, 10);
    return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="tolovlar-${today}.csv"`, 'X-Total-Count': String(entries.length) } });
  }),

  http.get(`${API}/wholesaler/money/movements`, ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    if (mockPaymentFailures.movements) return fail(500, 'INTERNAL_ERROR', 'Ro‘yxat yuklanmadi');
    const url = new URL(request.url);
    const base = moneyRowsOf(wholesaler.id).filter((row) => matches(row, url, false));
    const filtered = base.filter((row) => matches(row, url, true));
    const tally = (state?: MoneyState) => base.filter((row) => !state || row.state === state).reduce((sum, row) => sum + row.entries, 0);
    const counts: Record<MoneyTab, number> = { ALL: tally(), HELD: tally('HELD'), PAYABLE: tally('PAYABLE'), REVERSED: tally('REVERSED'), PAID: tally('PAID') };
    const page = pageOf(filtered.map(movementView), url, 10);
    return ok({
      ...page,
      entries: filtered.reduce((sum, row) => sum + row.entries, 0),
      amount: filtered.reduce((sum, row) => sum + row.amount, 0),
      counts,
    });
  }),

  // ── Moliya: optovik javoblari (BE-46 `admin/finance/act-responses`) ──
  http.get(`${API}/admin/finance/act-responses/disputes`, ({ request, cookies }) => {
    const { denied } = staff(request, cookies, FINANCE_READ);
    if (denied) return denied;
    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    const settlementId = url.searchParams.get('settlementId');
    const items = allDisputes().filter((item) => (!status || item.status === status) && (!settlementId || item.settlementId === settlementId));
    return ok(pageOf(items, url));
  }),

  http.get(`${API}/admin/finance/act-responses/acts/:id`, ({ request, cookies, params }) => {
    const { denied } = staff(request, cookies, FINANCE_READ);
    if (denied) return denied;
    const item = paymentsStore.settlements.find((entry) => entry.id === String(params.id));
    return item ? ok(actDto(item, false)) : fail(404, 'NOT_FOUND', 'Akt topilmadi');
  }),

  // Backend tartibi: rol (403) → `SettlementCommentDto` (trim, 3–2000; class-validator 400) → topilmadi (404) → javob bor (409).
  http.post(`${API}/admin/finance/act-responses/disputes/:id/answer`, async ({ request, cookies, params }) => {
    const { denied, user } = staff(request, cookies, FINANCE_WRITE);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as { comment?: unknown };
    const comment = text(body.comment);
    if (typeof body.comment !== 'string' || comment.length < 3 || comment.length > 2000) {
      const error = comment.length > 2000 ? 'comment must be shorter than or equal to 2000 characters' : 'comment must be longer than or equal to 3 characters';
      return fail(400, 'VALIDATION_ERROR', error, undefined, { message: [error], details: [{ field: 'comment', error }] });
    }
    const dispute = allDisputes().find((item) => item.id === String(params.id));
    if (!dispute) return fail(404, 'NOT_FOUND', 'E’tiroz topilmadi');
    if (dispute.status !== 'OPEN') return fail(409, 'CONFLICT', 'E’tirozga allaqachon javob berilgan');
    Object.assign(dispute, { status: 'ANSWERED', answer: comment, answeredBy: user.id, answeredAt: nowIso() });
    return ok(dispute);
  }),

  // Moliya ro'yxati (BE-33) — admin kartasidagi «Pul va aktlar» va moliya «Optoviklar bilan hisob» (FE-51): holat, optovik,
  // davr oxiri; `WholesalerSettlementQueryDto` dagi kabi tekshiruv.
  http.get(`${API}/admin/finance/settlements`, ({ request, cookies }) => {
    const { denied } = staff(request, cookies, FINANCE_READ);
    if (denied) return denied;
    const url = new URL(request.url);
    const wholesalerId = url.searchParams.get('wholesalerId');
    const status = url.searchParams.get('status');
    const periodEnd = url.searchParams.get('periodEnd');
    const queryError = (field: string, error: string) => fail(400, 'VALIDATION_ERROR', error, undefined, { message: [error], details: [{ field, error }] });
    if (status !== null && !SETTLEMENT_STATES.includes(status)) return queryError('status', `status must be one of the following values: ${SETTLEMENT_STATES.join(', ')}`);
    if (wholesalerId !== null && !/^\d{1,19}$/.test(wholesalerId)) return queryError('wholesalerId', 'wholesalerId must match /^\\d{1,19}$/ regular expression');
    if (periodEnd !== null && !DAY.test(periodEnd)) return queryError('periodEnd', 'periodEnd must match /^\\d{4}-\\d{2}-\\d{2}$/ regular expression');
    const items = paymentsStore.settlements
      .filter((item) => (!wholesalerId || item.wholesalerId === wholesalerId) && (!status || item.status === status) && (!periodEnd || item.periodEnd === periodEnd))
      .sort((a, b) => b.periodEnd.localeCompare(a.periodEnd) || Number(b.id) - Number(a.id))
      .map((item) => settlementDto(item));
    return ok(pageOf(items, url));
  }),

  http.get(`${API}/admin/finance/settlements/:id/act.pdf`, ({ request, cookies, params }) => {
    const { denied } = staff(request, cookies, FINANCE_READ);
    if (denied) return denied;
    const item = paymentsStore.settlements.find((entry) => entry.id === String(params.id));
    return item ? actPdf(item) : fail(404, 'NOT_FOUND', 'Akt topilmadi');
  }),
];
