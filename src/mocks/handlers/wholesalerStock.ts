import { delay, http, type HttpHandler } from 'msw';
import { db } from '../db';
import { mockProductReturns } from '../fixtures/wholesalerFinance';
import {
  MOCK_COUNTING, MOCK_RESERVED_ORDERS, mockExpiryDashboard, mockExpiryLots, mockStockDefects, mockStockHandover, mockStockMovements, tashkentIso,
} from '../fixtures/wholesalerStock';
import { samplePdf } from '../samplePdf';
import type { components } from '../../generated/api-types';
import { mockNow } from '../mockClock';
import { API, fail, ok, pageOf, periodError, tashkentDate } from '../utils';
import { cabinetLots, guard } from './wholesalerCabinet';
import { MOCK_HANDED_ACT } from './wholesalerOrders';

/**
 * FE-38: topshirilgan OT-akt (`mockReturnActs=handed`) jurnalda — backend kabi ombordagi `RETURN_TO_SUPPLIER` `WRITTEN_OFF`
 * bo'lib keladi, manba va hujjat `HANDOVER` OT-… (oddiy hisobdan chiqarishda manba `ADJUSTMENT`).
 */
function handedActMovement(today: string): Schemas['WholesalerStockMovementDto'] {
  const { number } = MOCK_HANDED_ACT;
  return {
    id: 'MV-0100', at: tashkentIso(today, '14:35'), type: 'WRITTEN_OFF', productId: '501', productName: 'Simsiz quloqchinlar',
    quantity: -MOCK_HANDED_ACT.lotReturn, onHand: 123, reserved: 8, lotNumber: 'P-0097',
    source: { kind: 'HANDOVER', id: number, number }, act: { kind: 'HANDOVER', id: number, number },
  };
}

/**
 * Optovik kabineti (FE-23) — qoldiq sahifasi endpointlari (BE-25, backend dev be908a7; FE-23 §8–§9): partiyalar,
 * harakatlar jurnali, brak, jarayondagi qaytish/qabul, partiyani qaytarib olish so'rovi va brak aktlari. Javob shakli —
 * `WholesalerStock*Dto` (`satisfies` bilan bog'langan), tekshiruv tartibi va xato kodlari — backend kabi.
 * `wholesalerCabinetHandlers` dan oldin ro'yxatga olingan.
 *
 * Dizayn holatlari uchun `mockStockScenario` cookie (faqat qo'lda qo'yilsa; bo'lmasa javob kabinet mockiga o'tadi):
 * `stock-empty` (1.1/3.3), `stock-expiry` (1.3), `stock-warning` (1.4), `stock-error` (1.7/3.5), `stock-slow` (1.6/3.4).
 */
type Schemas = components['schemas'];
/** Harakatlar jurnali davri — backend `WHOLESALER_MOVEMENTS_MAX_DAYS`. */
const MOVEMENTS_MAX_DAYS = 92;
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

/** Partiyaning ochiq so'rovi — `GET /wholesaler/stock/lots` va «Sekin sotilayotgan» (`stale-lots`) da bir xil `returnRequest`. */
export function openReturnRequestOf(lotId: string): Schemas['WholesalerStockLotReturnRequestDto'] | null {
  const open = returnRequestsOf().get(lotId);
  // Mockdagi so'rov faqat REQUESTED — olib ketish kuni hali belgilanmagan (backend: `SCHEDULED` da sana).
  return open ? { id: open.id, quantity: open.quantity, status: open.status, createdAt: open.createdAt, pickupDate: null } : null;
}

export const wholesalerStockHandlers: HttpHandler[] = [
  // ── Dizayn holatlari (cookie) — panel, postavkalar va partiyalar ustidan ──
  http.get(`${API}/wholesaler/dashboard`, async ({ cookies }) => {
    const scenario = scenarioOf(cookies);
    if (!scenario) return undefined;
    if (scenario === 'stock-slow') await delay('infinite');
    if (scenario === 'stock-error') return fail(500, 'INTERNAL_ERROR', 'Server javob bermadi');
    if (scenario === 'stock-expiry' || scenario === 'stock-warning') return ok(mockExpiryDashboard(scenario === 'stock-warning'));
    return ok({ stock: [], stockTotals: EMPTY_TOTALS, money: { held: 0, payable: 0, paid: 0, storageFees: 0, earlyPayments: 0 } });
  }),
  http.get(`${API}/wholesaler/shipments`, ({ request, cookies }) => {
    const scenario = scenarioOf(cookies);
    if (!scenario || scenario === 'stock-error' || scenario === 'stock-slow') return undefined;
    const counts = { DECLARED: 0, IN_TRANSIT: 0, RECEIVED: 0, DISCREPANCY: 0, CANCELLED: 0 };
    return ok({ ...pageOf([], new URL(request.url), 20), counts });
  }),
  // Partiyalar: kabinet mocki yoki dizayn holati (muddat) + ochiq qaytarib olish so'rovi (`returnRequest`).
  http.get(`${API}/wholesaler/stock/lots`, ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const scenario = scenarioOf(cookies);
    const productId = new URL(request.url).searchParams.get('productId');
    if (productId !== null && !/^[1-9]\d*$/.test(productId)) {
      return fail(400, 'VALIDATION_ERROR', 'productId musbat son bo‘lishi kerak', undefined, { details: [{ field: 'productId', message: 'productId musbat son bo‘lishi kerak' }] });
    }
    const lots: Array<ReturnType<typeof cabinetLots>[number] | ReturnType<typeof mockExpiryLots>[number]> = scenario === 'stock-empty' ? []
      : scenario === 'stock-expiry' || scenario === 'stock-warning' ? mockExpiryLots(tashkentDate(), scenario === 'stock-warning') : cabinetLots(wholesaler);
    const items = lots.filter((lot) => !productId || lot.productId === productId).map((lot) => ({
      ...lot, stockLotId: lot.expiryDate ? lot.id : null, batch: null, expiryWarning: 'expiryWarning' in lot ? lot.expiryWarning : false,
      returnRequest: openReturnRequestOf(lot.id),
    }));
    return ok({ items } satisfies Schemas['WholesalerStockLotsDto']);
  }),

  // ── §9 ──
  http.get(`${API}/wholesaler/stock/movements`, ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const problem = periodError(url.searchParams.get('from'), url.searchParams.get('to'), MOVEMENTS_MAX_DAYS);
    if (problem) return problem;
    const from = url.searchParams.get('from') ?? '';
    const to = url.searchParams.get('to') ?? '';
    const type = url.searchParams.get('type');
    const productId = url.searchParams.get('productId');
    const today = tashkentDate(mockNow());
    const sample = isSample(wholesaler.id, scenarioOf(cookies));
    const items = (sample ? [...mockStockMovements(today), ...(cookies.mockReturnActs === 'handed' ? [handedActMovement(today)] : [])] : [])
      .filter((item) => {
        const day = tashkentDate(Date.parse(item.at));
        return day >= from && day <= to && (!type || item.type === type) && (!productId || item.productId === productId);
      })
      .sort((a, b) => b.at.localeCompare(a.at));
    // Backend: `handover` doim obyekt (`last` — oxirgi topshirish akti yoki null), 1000 tadan oshsa `truncated`.
    return ok({ items, handover: sample ? mockStockHandover(today) : { last: null, openNumber: null }, truncated: false } satisfies Schemas['WholesalerStockMovementsDto']);
  }),

  http.get(`${API}/wholesaler/stock/defects`, ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    if (!isSample(wholesaler.id, scenarioOf(cookies))) return ok({ items: [], returnAct: null } satisfies Schemas['WholesalerStockDefectsDto']);
    // Backend kabi: brak rasmlari (`photos`, taklif fe-41 §4) yo'q — oyna «rasmlarni server hali bermaydi» deydi.
    return ok(mockStockDefects(tashkentDate(mockNow()), receivedAtOf) satisfies Schemas['WholesalerStockDefectsDto']);
  }),

  http.get(`${API}/wholesaler/stock/in-progress`, ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    if (!isSample(wholesaler.id, scenarioOf(cookies))) return ok({ returning: [], receiving: [], reservedOrders: [] } satisfies Schemas['WholesalerStockInProgressDto']);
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
    return ok({ returning, receiving, reservedOrders } satisfies Schemas['WholesalerStockInProgressDto']);
  }),

  // Backend tartibi: shakl (butun son ≥ 1, ortiqcha maydon) → partiya 404 → qoldiq 409 → ochiq so'rov 409 →
  // quantity ≤ onHand (400 details[quantity]) → izoh ≤ 500 (400 details[comment]).
  http.post(`${API}/wholesaler/stock/lots/:id/return-request`, async ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies, { active: true });
    if (denied) return denied;
    const invalid = (field: string, message: string) => fail(400, 'VALIDATION_ERROR', message, undefined, { details: [{ field, message }] });
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const extra = Object.keys(body).find((key) => key !== 'quantity' && key !== 'comment');
    if (extra) return invalid(extra, `property ${extra} should not exist`);
    if (typeof body.quantity !== 'number' || !Number.isSafeInteger(body.quantity) || body.quantity < 1) return invalid('quantity', 'quantity — 1 dan katta butun son');
    if (body.comment !== undefined && body.comment !== null && typeof body.comment !== 'string') return invalid('comment', 'Izoh matn bo‘lishi kerak');
    const quantity = body.quantity;
    const scenario = scenarioOf(cookies);
    const lots = scenario === 'stock-expiry' || scenario === 'stock-warning' ? mockExpiryLots(tashkentDate(), scenario === 'stock-warning') : cabinetLots(wholesaler);
    const lot = lots.find((item) => item.id === params.id);
    if (!lot) return fail(404, 'NOT_FOUND', 'Partiya topilmadi');
    if (lot.status === 'EMPTY' || lot.onHand <= 0) return fail(409, 'CONFLICT', 'Partiyada qoldiq yo‘q');
    const returnRequests = returnRequestsOf();
    if (returnRequests.has(lot.id)) return fail(409, 'CONFLICT', 'Bu partiya bo‘yicha so‘rov allaqachon yuborilgan');
    if (quantity > lot.onHand) return invalid('quantity', `quantity — 1 dan ${lot.onHand} gacha butun son`);
    const comment = typeof body.comment === 'string' && body.comment.trim() ? body.comment.trim() : null;
    if (comment && comment.length > 500) return invalid('comment', 'Izoh 500 belgidan oshmasin');
    // Raqam backenddagidek: `RR-` + 6 xona (`lotReturnRequestNumber`).
    const created = { id: `RR-${String(returnRequests.size + 1).padStart(6, '0')}`, lotId: lot.id, quantity, status: 'REQUESTED' as const, createdAt: new Date().toISOString(), comment };
    returnRequests.set(lot.id, created);
    return ok(created satisfies Schemas['WholesalerLotReturnRequestResultDto'], 201);
  }),

  http.get(`${API}/wholesaler/stock/acts/:file`, ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const id = String(params.file).replace(/\.pdf$/, '');
    if (!isSample(wholesaler.id, scenarioOf(cookies))) return fail(404, 'NOT_FOUND', 'Akt topilmadi');
    const today = tashkentDate();
    const defects = mockStockDefects(today, receivedAtOf);
    const handover = mockStockMovements(today).filter((item) => item.type === 'SHIPPED' && item.act?.id === id);
    // FE-41: topshirilgan OT-akt («Olib ketildi», `mockReturnActs=handed`) — partiyani qaytarib olish.
    const handed = cookies.mockReturnActs === 'handed' && id === MOCK_HANDED_ACT.number;
    const lines = id === defects.returnAct.number
      ? [`Brakni topshirish akti ${id}`, wholesaler.name, ...defects.items.map((item) => `${item.productName}: ${item.quantity} dona`)]
      : handed ? [`Optovikka topshirish akti ${id}`, wholesaler.name, `Qaytarib olish: ${MOCK_HANDED_ACT.lotReturn} dona`]
      : handover.length
        ? [`Kuryerga topshirish akti ${id}`, wholesaler.name, ...handover.map((item) => `${item.productName}: ${Math.abs(item.quantity)} dona · ${item.lotNumber ?? ''}`)]
        : defects.items.filter((item) => item.act?.id === id).map((item) => `Brak akti ${id} · ${item.productName}: ${item.quantity} dona · qaytgan ${item.orderNumber ?? ''}`);
    if (!lines.length) return fail(404, 'NOT_FOUND', 'Akt topilmadi');
    // Backend nomi: optovikka topshirish akti — `optovikka-topshirish-akti_OT-000001.pdf` (BE-57).
    const fileName = id.startsWith('OT-') ? `optovikka-topshirish-akti_${id}.pdf` : `${id}.pdf`;
    return new Response(samplePdf(lines).buffer as ArrayBuffer, {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${fileName}"` },
    });
  }),
];
