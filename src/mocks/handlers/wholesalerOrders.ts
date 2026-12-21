import { http, type HttpHandler } from 'msw';
import { nextSettlementDay } from '../../features/wholesalerCabinet/lib/panelStats';
import type { components } from '../../generated/api-types';
import { db } from '../db';
import { mockStockDefects } from '../fixtures/wholesalerStock';
import { mockWholesalerOrders, type MockWholesalerOrder } from '../fixtures/wholesalerOrders';
import { mockNow } from '../mockClock';
import { API, fail, ok, tashkentDate } from '../utils';
import { currentMockUser } from './auth';
import { guard } from './wholesalerCabinet';

/**
 * Optovik «Buyurtmalar» va «Qaytganlar» (FE-41) — backend BE-61 (`GET /wholesaler/orders`, `GET /wholesaler/returns`)
 * aynan: qator — buyurtma × optovikning mahsuloti, tab — hozirgi holat (qaytish yo'li holat jurnalidagi `REFUSED`
 * bo'yicha «Mijoz olmadi» yoki «Mijoz qaytardi»), `counts`/`units` tabsiz, davr — buyurtma yaratilgan Toshkent kuni.
 * Tartib backend kabi: sessiya va rol (401/403) → so'rov shakli (ValidationPipe: ortiqcha parametr `search`,
 * `regionCode`… — «property X should not exist», maydon xatolari `message` massivi va `details[{field, error}]`) →
 * `from > to` (`message` matn) → optovik yozuvi (403). Boshqa optovik mahsuloti — 200, bo'sh ro'yxat.
 * `GET /wholesaler/orders/{id}` — taklif §2 (backendda hali yo'q).
 */
type Schemas = components['schemas'];
type Tab = 'WAREHOUSE' | 'TRANSIT' | 'DELIVERED' | 'REFUSED' | 'RETURNED' | 'CANCELLED';
const TABS: readonly Tab[] = ['WAREHOUSE', 'TRANSIT', 'DELIVERED', 'REFUSED', 'RETURNED', 'CANCELLED'];
const KINDS = ['REFUSED', 'CUSTOMER_RETURN'] as const;
type Kind = (typeof KINDS)[number];
const STAGE: Partial<Record<MockWholesalerOrder['status'], Schemas['WholesalerReturnRowDto']['stage']>> = { REFUSED: 'AT_COURIER', RETURNING: 'SORTING', RETURNED_GRADED: 'SORTED' };
const RETURN_WINDOW_DAYS = 10;
const MAX_LIMIT = 100;
const DEFAULT_LIMIT = 20;

const refusedBefore = (order: MockWholesalerOrder) => order.history.some((step) => step.status === 'REFUSED');

function tabOf(order: MockWholesalerOrder): Tab {
  switch (order.status) {
    case 'CONFIRMED': case 'PICKING': case 'PACKED': return 'WAREHOUSE';
    case 'HANDED_TO_ELCHI': case 'IN_TRANSIT': return 'TRANSIT';
    case 'DELIVERED': case 'REMITTED': case 'RETURN_REQUESTED': case 'SETTLED': return 'DELIVERED';
    case 'REFUSED': return 'REFUSED';
    case 'RETURNING': case 'RETURNED_GRADED': return refusedBefore(order) ? 'REFUSED' : 'RETURNED';
    default: return 'CANCELLED';
  }
}

// ── Tekshiruv (gateway ValidationPipe: whitelist + forbidNonWhitelisted, DTO maydonlari tartibida) ─────────────

interface FieldError { field: string; error: string }
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Backend `isSalesDay`: shakl, `0001-01-01` dan keyin va haqiqiy kun (2027-13-01, 2027-02-30 — xato). */
const validDay = (value: string) => {
  if (!DAY.test(value) || value < '0001-01-01') return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const LEAD_ID = /^[1-9]\d{0,18}$/;

/** `@Type(Number) @IsInt @Min(1) @Max(max)` — class-validator xatolari teskari tartibda (Max, Min, IsInt). */
function intErrors(field: 'page' | 'limit', raw: string, max: number, maxMessage: string): FieldError[] {
  const value = Number(raw);
  return [
    !(value <= max) ? maxMessage : null,
    !(value >= 1) ? `${field} kamida 1` : null,
    !Number.isInteger(value) ? `${field} butun son bo‘lsin` : null,
  ].filter((error): error is string => error !== null).map((error) => ({ field, error }));
}

function queryErrors(url: URL, enumField: 'status' | 'kind'): FieldError[] {
  const allowed = new Set(['from', 'to', 'productId', 'page', 'limit', enumField]);
  const params = url.searchParams;
  const errors: FieldError[] = [...new Set(params.keys())].filter((key) => !allowed.has(key)).map((key) => ({ field: key, error: `property ${key} should not exist` }));
  const from = params.get('from');
  const to = params.get('to');
  if (from !== null && !validDay(from)) errors.push({ field: 'from', error: 'from YYYY-MM-DD sana bo‘lishi kerak' });
  if (to !== null && !validDay(to)) errors.push({ field: 'to', error: 'to YYYY-MM-DD sana bo‘lishi kerak' });
  const productId = params.get('productId');
  if (productId !== null && !LEAD_ID.test(productId)) errors.push({ field: 'productId', error: 'productId musbat son bo‘lishi kerak' });
  const page = params.get('page');
  if (page !== null) errors.push(...intErrors('page', page, 1_000_000, 'page juda katta'));
  const limit = params.get('limit');
  if (limit !== null) errors.push(...intErrors('limit', limit, MAX_LIMIT, `limit ${MAX_LIMIT} dan oshmasin`));
  const value = params.get(enumField);
  if (enumField === 'status' && value !== null && !TABS.includes(value as Tab)) errors.push({ field: 'status', error: `status — ${TABS.join(', ')} dan biri` });
  if (enumField === 'kind' && value !== null && !KINDS.includes(value as Kind)) errors.push({ field: 'kind', error: `kind — ${KINDS.join(', ')} dan biri` });
  return errors;
}

/** Sessiya va rol (guard) → shakl → davr → optovik yozuvi: backend tartibi. */
function checked(request: Request, cookies: Record<string, string>, enumField: 'status' | 'kind'): ReturnType<typeof guard> {
  const user = currentMockUser(request, cookies);
  const guarded = guard(request, cookies);
  if (!user || user.role !== 'WHOLESALER') return guarded;
  const url = new URL(request.url);
  const errors = queryErrors(url, enumField);
  const denied = (response: Response) => ({ denied: response, user: null, wholesaler: null });
  // class-validator xatolari — `message` massiv (gateway formati), `extra` asosiy maydonni almashtiradi.
  if (errors.length) return denied(fail(400, 'VALIDATION_ERROR', '', undefined, { message: errors.map((item) => item.error), details: errors }));
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  if (from && to && from > to) return denied(fail(400, 'VALIDATION_ERROR', 'from to dan keyin bo‘lmasin', undefined, { details: [{ field: 'from', error: 'from to dan keyin bo‘lmasin' }] }));
  return guarded;
}

interface ListQuery { from: string | null; to: string | null; productId: string | null; page: number; limit: number }
function listQuery(url: URL): ListQuery {
  const params = url.searchParams;
  return {
    from: params.get('from') || null,
    to: params.get('to') || null,
    productId: params.get('productId') || null,
    page: params.get('page') ? Number(params.get('page')) : 1,
    limit: params.get('limit') ? Number(params.get('limit')) : DEFAULT_LIMIT,
  };
}

const priceOf = (productId: string) => db.adminProducts.find((item) => item.id === productId)?.basePrice ?? 0;
const dayOf = (iso: string) => tashkentDate(Date.parse(iso));
const inPeriod = (iso: string, query: ListQuery) => {
  const day = dayOf(iso);
  return (!query.from || day >= query.from) && (!query.to || day <= query.to);
};
/** Backend `ORDER BY <vaqt> DESC, order_id DESC, product_id`. */
const byNewest = (at: (order: MockWholesalerOrder) => string) => (a: MockWholesalerOrder, b: MockWholesalerOrder) =>
  Date.parse(at(b)) - Date.parse(at(a)) || Number(b.id) - Number(a.id) || Number(a.productId) - Number(b.productId);
const ordersOf = (wholesalerId: string) => (wholesalerId === '7' ? mockWholesalerOrders() : []);

function rowOf(order: MockWholesalerOrder): Schemas['WholesalerOrderRowDto'] {
  return {
    orderId: order.id, orderNumber: order.number, createdAt: order.confirmedAt, productId: order.productId, productName: order.productName,
    quantity: order.quantity, regionName: order.regionName || null, status: tabOf(order), orderStatus: order.status, amount: priceOf(order.productId) * order.quantity,
  };
}

/** Qaytish yo'liga kirgan vaqt: jurnaldagi birinchi `REFUSED` yoki `RETURNING` (jurnal yo'q — holat vaqti). */
const returnedAtOf = (order: MockWholesalerOrder) => order.history.find((step) => step.status === 'REFUSED' || step.status === 'RETURNING')?.at ?? order.statusAt;
const kindOf = (order: MockWholesalerOrder): Kind => (order.status === 'REFUSED' || refusedBefore(order) ? 'REFUSED' : 'CUSTOMER_RETURN');
// Ombor brak ro'yxati (`stock/defects` handleri kabi — sahifa soati bo'yicha kun).
const stockDefects = () => mockStockDefects(tashkentDate(), () => null);

/**
 * Saralash natijasi (inventory inspeksiyasi). Brak akti va OT-akt — ombor brak yozuvidan (`stock/defects`, FE-23 mocki:
 * BA-0041/BA-0042, OT-000001), qoldiq sahifasi bilan bir raqam; backend raqami `BA-` + 6 xonali buyurtma ID si.
 */
function sortingOf(order: MockWholesalerOrder): Schemas['WholesalerReturnSortingDto'] | null {
  if (order.status !== 'RETURNED_GRADED' || !order.grade) return null;
  const defects = stockDefects();
  const defect = defects.items.find((item) => item.origin === 'RETURN' && item.orderNumber === order.number && item.productId === order.productId);
  const defective = order.grade.defective;
  return {
    restocked: order.grade.sellable, defective, sortedAt: order.statusAt,
    defectAct: defective > 0 ? defect?.act?.number ?? `BA-${order.id.padStart(6, '0')}` : null,
    handedToWholesaler: 0,
    returnAct: defective > 0 && defect ? defects.returnAct.number : null,
  };
}

/** Topshirilgan OT-akt (faqat `mockReturnActs=handed` cookie): partiyani qaytarib olish — 5 dona, imzolangan. */
export const MOCK_HANDED_ACT = { id: 'OT-000002', number: 'OT-000002', status: 'HANDED' as const, quantity: 5, defective: 0, lotReturn: 5, lines: 1, signed: true };

/** OT-aktlar (BE-57), yangisi tepada: OT-000001 — brak, vakil imzosi kutilmoqda. */
function actsOf(wholesalerId: string, cookies: Record<string, string>): Schemas['WholesalerCabinetReturnActDto'][] {
  if (wholesalerId !== '7' || cookies.mockStockScenario) return [];
  const defects = stockDefects();
  const ready = defects.returnAct;
  const awaiting: Schemas['WholesalerCabinetReturnActDto'] = {
    id: ready.id, number: ready.number, status: 'AWAITING_SIGNATURE', createdAt: ready.readyAt, handedAt: null, quantity: ready.quantity,
    defective: defects.items.reduce((sum, item) => sum + item.quantity, 0), lotReturn: 0, lines: defects.items.length, signed: false,
  };
  if (cookies.mockReturnActs !== 'handed') return [awaiting];
  const at = (minutes: number) => new Date(Date.parse(ready.readyAt) + minutes * 60_000).toISOString();
  return [{ ...MOCK_HANDED_ACT, createdAt: at(1), handedAt: at(5) }, awaiting];
}

/** Taklif §2: holat tarixi va pul yozuvlari (sotuv, teskari) — buyurtmadagi optovikning barcha qatorlari. */
function detailOf(lines: MockWholesalerOrder[]) {
  const [order] = lines;
  const entries = lines.flatMap((line) => {
    const price = priceOf(line.productId);
    return [
      ...(line.deliveredAt ? [{
        id: `${line.id}-${line.productId}-sale`, kind: 'SALE', amount: price * line.quantity, quantity: line.quantity, unitPrice: price,
        state: line.elchiPaidAt ? 'PAYABLE' : 'HELD', at: line.deliveredAt, settlementNumber: null,
      }] : []),
      ...(line.reversedAt ? [{
        id: `${line.id}-${line.productId}-reversal`, kind: 'REVERSAL', amount: -price * line.quantity, quantity: -line.quantity, unitPrice: price,
        state: 'REVERSED', at: line.reversedAt, settlementNumber: null,
      }] : []),
    ];
  });
  return {
    orderId: order.id, orderNumber: order.number, createdAt: order.confirmedAt, regionName: order.regionName || null, status: tabOf(order), orderStatus: order.status,
    statusAt: order.statusAt, lines: lines.map((line) => ({ productId: line.productId, productName: line.productName, quantity: line.quantity, unitPrice: priceOf(line.productId) })),
    history: order.history, entries, nextSettlementDate: nextSettlementDay(mockNow()), returnWindowDays: RETURN_WINDOW_DAYS,
  };
}

export const wholesalerOrdersHandlers: HttpHandler[] = [
  http.get(`${API}/wholesaler/orders`, ({ request, cookies }) => {
    const { denied, wholesaler } = checked(request, cookies, 'status');
    if (denied) return denied;
    const url = new URL(request.url);
    const query = listQuery(url);
    const status = url.searchParams.get('status') as Tab | null;
    const filtered = ordersOf(wholesaler.id).filter((order) => inPeriod(order.confirmedAt, query) && (!query.productId || order.productId === query.productId));
    const tally = (value: (order: MockWholesalerOrder) => number) => ({
      ALL: filtered.reduce((sum, order) => sum + value(order), 0),
      ...Object.fromEntries(TABS.map((tab) => [tab, filtered.filter((order) => tabOf(order) === tab).reduce((sum, order) => sum + value(order), 0)])),
    }) as Schemas['WholesalerOrderCountsDto'];
    const counts = tally(() => 1);
    const items = (status ? filtered.filter((order) => tabOf(order) === status) : filtered).sort(byNewest((order) => order.confirmedAt));
    const start = (query.page - 1) * query.limit;
    const body: Schemas['WholesalerOrdersPageDto'] = {
      items: items.slice(start, start + query.limit).map(rowOf), total: status ? counts[status] : counts.ALL, page: query.page, limit: query.limit,
      counts, units: tally((order) => order.quantity),
    };
    return ok(body);
  }),

  // Taklif §2: buyurtma — faqat o'ziniki (boshqasi 404, borligi ham bilinmaydi).
  http.get(`${API}/wholesaler/orders/:id`, ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const lines = ordersOf(wholesaler.id).filter((item) => item.id === String(params.id)).sort((a, b) => Number(a.productId) - Number(b.productId));
    return lines.length ? ok(detailOf(lines)) : fail(404, 'ORDER_NOT_FOUND', 'Buyurtma topilmadi');
  }),

  http.get(`${API}/wholesaler/returns`, ({ request, cookies }) => {
    const { denied, wholesaler } = checked(request, cookies, 'kind');
    if (denied) return denied;
    const url = new URL(request.url);
    const query = listQuery(url);
    const kind = url.searchParams.get('kind') as Kind | null;
    const onPath = ordersOf(wholesaler.id).filter((order) => STAGE[order.status] !== undefined
      && inPeriod(returnedAtOf(order), query) && (!query.productId || order.productId === query.productId));
    const counts: Schemas['WholesalerReturnCountsDto'] = {
      ALL: onPath.length, REFUSED: onPath.filter((order) => kindOf(order) === 'REFUSED').length, CUSTOMER_RETURN: onPath.filter((order) => kindOf(order) === 'CUSTOMER_RETURN').length,
    };
    const items = (kind ? onPath.filter((order) => kindOf(order) === kind) : onPath).sort(byNewest(returnedAtOf));
    const start = (query.page - 1) * query.limit;
    const body: Schemas['WholesalerReturnsPageDto'] = {
      items: items.slice(start, start + query.limit).map((order) => ({
        orderId: order.id, orderNumber: order.number, kind: kindOf(order), stage: STAGE[order.status] ?? 'AT_COURIER', returnedAt: returnedAtOf(order),
        productId: order.productId, productName: order.productName, quantity: order.quantity, regionName: order.regionName || null,
        amount: kindOf(order) === 'CUSTOMER_RETURN' ? priceOf(order.productId) * order.quantity : null, sorting: sortingOf(order),
      })),
      total: kind ? counts[kind] : counts.ALL, page: query.page, limit: query.limit, counts, acts: actsOf(wholesaler.id, cookies),
    };
    return ok(body);
  }),
];
