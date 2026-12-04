import { delay, http, type HttpHandler } from 'msw';
import { db } from '../db';
import { mockProductReturns } from '../fixtures/wholesalerFinance';
import {
  MOCK_COUNTING, MOCK_RESERVED_ORDERS, mockExpiryDashboard, mockExpiryLots, mockStockDefects, mockStockHandover, mockStockMovements,
} from '../fixtures/wholesalerStock';
import { samplePdf } from '../samplePdf';
import { API, fail, ok, pageOf, tashkentDate } from '../utils';
import { cabinetLots, guard } from './wholesalerCabinet';

/**
 * Optovik kabineti (FE-23) — qoldiq sahifasining taklif endpointlari (docs/api-taklif/fe-23-optovik-kabineti.md §9):
 * harakatlar jurnali, brak, jarayondagi qaytish/qabul, partiyani qaytarib olish so'rovi va brak aktlari.
 * `wholesalerCabinetHandlers` dan oldin ro'yxatga olingan.
 *
 * Dizayn holatlari uchun `mockStockScenario` cookie (faqat qo'lda qo'yilsa; bo'lmasa javob kabinet mockiga o'tadi):
 * `stock-empty` (1.1/3.3), `stock-expiry` (1.3), `stock-warning` (1.4), `stock-error` (1.7/3.5), `stock-slow` (1.6/3.4).
 */
const DAY = /^\d{4}-\d{2}-\d{2}$/;
type Scenario = 'stock-empty' | 'stock-expiry' | 'stock-warning' | 'stock-error' | 'stock-slow';
const SCENARIOS: readonly Scenario[] = ['stock-empty', 'stock-expiry', 'stock-warning', 'stock-error', 'stock-slow'];

const scenarioOf = (cookies: Record<string, string>): Scenario | null =>
  SCENARIOS.find((item) => item === cookies.mockStockScenario) ?? null;
/** Namuna Savdo (7) dan boshqa optovikda harakat va brak namunasi yo'q — bo'sh ro'yxat. */
const isSample = (wholesalerId: string, scenario: Scenario | null) => wholesalerId === '7' && !scenario;

const EMPTY_TOTALS = { onHand: 0, reserved: 0, available: 0, inTransit: 0, outForDelivery: 0, sold: 0, returned: 0, defective: 0 };
const receivedAtOf = (shipmentId: string) => db.inbound.shipments.find((item) => item.id === shipmentId)?.receivedAt ?? null;
/**
 * Yuborilgan qaytarib olish so'rovlari: partiya → so'rov (bitta partiyaga bitta ochiq so'rov). Mock bazasiga bog'langan —
 * `resetMockDb()` dan keyin bo'sh (e2e testlari bir-biriga ta'sir qilmaydi).
 */
type ReturnRequest = { id: string; lotId: string; quantity: number; status: 'REQUESTED'; createdAt: string; comment: string | null };
const requestsByDb = new WeakMap<object, Map<string, ReturnRequest>>();
function returnRequestsOf(): Map<string, ReturnRequest> {
  const current = requestsByDb.get(db.inbound) ?? new Map<string, ReturnRequest>();
  requestsByDb.set(db.inbound, current);
  return current;
}

export const wholesalerStockHandlers: HttpHandler[] = [
  // ── Dizayn holatlari (cookie) — panel, postavkalar va partiyalar ustidan ──
  http.get(`${API}/wholesaler/dashboard`, async ({ cookies }) => {
    const scenario = scenarioOf(cookies);
    if (!scenario) return undefined;
    if (scenario === 'stock-slow') await delay('infinite');
    if (scenario === 'stock-error') return fail(500, 'INTERNAL_ERROR', 'Server javob bermadi');
    if (scenario === 'stock-expiry' || scenario === 'stock-warning') return ok(mockExpiryDashboard(scenario === 'stock-warning'));
    return ok({ stock: [], stockTotals: EMPTY_TOTALS, money: { held: 0, payable: 0, paid: 0 } });
  }),
  http.get(`${API}/wholesaler/shipments`, ({ request, cookies }) => {
    const scenario = scenarioOf(cookies);
    if (!scenario || scenario === 'stock-error' || scenario === 'stock-slow') return undefined;
    const counts = { DECLARED: 0, IN_TRANSIT: 0, RECEIVED: 0, DISCREPANCY: 0, CANCELLED: 0 };
    return ok({ ...pageOf([], new URL(request.url), 20), counts });
  }),
  http.get(`${API}/wholesaler/stock/lots`, ({ cookies }) => {
    const scenario = scenarioOf(cookies);
    if (!scenario || scenario === 'stock-error' || scenario === 'stock-slow') return undefined;
    return ok({ items: scenario === 'stock-empty' ? [] : mockExpiryLots(tashkentDate(), scenario === 'stock-warning') });
  }),

  // ── Taklif §9 ──
  http.get(`${API}/wholesaler/stock/movements`, ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const from = url.searchParams.get('from') ?? '';
    const to = url.searchParams.get('to') ?? '';
    if (!DAY.test(from) || !DAY.test(to) || from > to) return fail(400, 'VALIDATION_ERROR', 'from va to — YYYY-MM-DD, from ≤ to');
    const type = url.searchParams.get('type');
    const productId = url.searchParams.get('productId');
    const today = tashkentDate();
    const sample = isSample(wholesaler.id, scenarioOf(cookies));
    const items = (sample ? mockStockMovements(today) : [])
      .filter((item) => {
        const day = tashkentDate(Date.parse(item.at));
        return day >= from && day <= to && (!type || item.type === type) && (!productId || item.productId === productId);
      })
      .sort((a, b) => b.at.localeCompare(a.at));
    return ok({ items, handover: sample ? mockStockHandover(today) : null });
  }),

  http.get(`${API}/wholesaler/stock/defects`, ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    if (!isSample(wholesaler.id, scenarioOf(cookies))) return ok({ items: [], returnAct: null });
    return ok(mockStockDefects(tashkentDate(), receivedAtOf));
  }),

  http.get(`${API}/wholesaler/stock/in-progress`, ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    if (!isSample(wholesaler.id, scenarioOf(cookies))) return ok({ returning: [], receiving: [], reservedOrders: [] });
    const own = db.inbound.skus.filter((item) => item.wholesalerId === wholesaler.id);
    const returning = own.map((item) => {
      const returns = mockProductReturns(item.productId).items;
      const sum = (state: string) => returns.filter((entry) => entry.state === state).reduce((total, entry) => total + entry.quantity, 0);
      return { productId: item.productId, sorting: sum('SORTING'), atCourier: sum('AT_COURIER') };
    }).filter((item) => item.sorting + item.atCourier > 0);
    // Sanalayotgan postavka — omborchi hali qabulni yakunlamagan bo'lsa (ombor mockida qabul qilinsa ro'yxatdan chiqadi).
    const receiving = MOCK_COUNTING.filter((item) => {
      const shipment = db.inbound.shipments.find((entry) => entry.id === item.shipmentId);
      return shipment && (shipment.status === 'DECLARED' || shipment.status === 'IN_TRANSIT');
    });
    const reservedOrders = MOCK_RESERVED_ORDERS.filter((item) => (own.find((sku) => sku.productId === item.productId)?.reserved ?? 0) > 0)
      .map((item) => ({ ...item, orders: item.orders.slice(0, own.find((sku) => sku.productId === item.productId)?.reserved ?? 0) }));
    return ok({ returning, receiving, reservedOrders });
  }),

  http.post(`${API}/wholesaler/stock/lots/:id/return-request`, async ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies, { active: true });
    if (denied) return denied;
    const scenario = scenarioOf(cookies);
    const lots = scenario === 'stock-expiry' || scenario === 'stock-warning' ? mockExpiryLots(tashkentDate(), scenario === 'stock-warning') : cabinetLots(wholesaler);
    const lot = lots.find((item) => item.id === params.id);
    if (!lot) return fail(404, 'NOT_FOUND', 'Partiya topilmadi');
    if (lot.status === 'EMPTY' || lot.onHand <= 0) return fail(409, 'CONFLICT', 'Partiyada qoldiq yo‘q');
    const returnRequests = returnRequestsOf();
    if (returnRequests.has(lot.id)) return fail(409, 'CONFLICT', 'Bu partiya bo‘yicha so‘rov allaqachon yuborilgan');
    const body = (await request.json().catch(() => ({}))) as { quantity?: unknown; comment?: unknown };
    const quantity = Number(body.quantity);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > lot.onHand) {
      return fail(400, 'VALIDATION_ERROR', `quantity — 1 dan ${lot.onHand} gacha butun son`);
    }
    const comment = typeof body.comment === 'string' && body.comment.trim() ? body.comment.trim().slice(0, 500) : null;
    const created = { id: `RR-${String(returnRequests.size + 1).padStart(4, '0')}`, lotId: lot.id, quantity, status: 'REQUESTED' as const, createdAt: new Date().toISOString(), comment };
    returnRequests.set(lot.id, created);
    return ok(created, 201);
  }),

  http.get(`${API}/wholesaler/stock/acts/:file`, ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const id = String(params.file).replace(/\.pdf$/, '');
    if (!isSample(wholesaler.id, scenarioOf(cookies))) return fail(404, 'NOT_FOUND', 'Akt topilmadi');
    const today = tashkentDate();
    const defects = mockStockDefects(today, receivedAtOf);
    const handover = mockStockMovements(today).filter((item) => item.type === 'SHIPPED' && item.act?.id === id);
    const lines = id === defects.returnAct.number
      ? [`Brakni topshirish akti ${id}`, wholesaler.name, ...defects.items.map((item) => `${item.productName}: ${item.quantity} dona`)]
      : handover.length
        ? [`Kuryerga topshirish akti ${id}`, wholesaler.name, ...handover.map((item) => `${item.productName}: ${Math.abs(item.quantity)} dona · ${item.lotNumber ?? ''}`)]
        : defects.items.filter((item) => item.act?.id === id).map((item) => `Brak akti ${id} · ${item.productName}: ${item.quantity} dona · qaytgan ${item.orderNumber ?? ''}`);
    if (!lines.length) return fail(404, 'NOT_FOUND', 'Akt topilmadi');
    return new Response(samplePdf(lines).buffer as ArrayBuffer, {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${id}.pdf"` },
    });
  }),
];
