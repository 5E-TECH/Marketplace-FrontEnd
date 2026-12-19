import { delay, http, HttpResponse, type HttpHandler } from 'msw';
import { ELCHI_ALIASES, elchiTarget } from '../../features/adminIntegrations/lib/integrationView';
import type { AdminShipment, ElchiWebhook } from '../../features/adminIntegrations/model/integrationTypes';
import {
  INTEGRATION_SCENARIOS,
  integrationStore,
  JOURNAL_SCENARIOS,
  MOCK_ACTS,
  mockAttention,
  mockCardPayouts,
  mockChannels,
  mockSummary,
  ago,
  type IntegrationScenario,
  type IntegrationStore,
  type JournalScenario,
} from '../fixtures/adminIntegrations';
import { REGION_TREE } from '../fixtures/regions';
import { API, fail, ok } from '../utils';
import { currentMockUser } from './auth';

/**
 * Admin «Integratsiyalar» (FE-37). Backend (be908a7) qoidalari: `admin/integration/*` — faqat ADMIN va SUPERADMIN
 * (nazoratchi — 403); `page ≥ 1`, `1 ≤ limit ≤ 100`; `shipmentState` all|created|missing; `orderId`/`shipmentId` —
 * ^[1-9]\d*$; `result` — APPLIED|NOOP|REJECTED|IGNORED; noma'lum parametr — 400 `details[].field` («should not exist»).
 * Posilkalar `created_at` kamayishi bo'yicha, webhooklar `processed_at DESC`. Taklif (docs/api-taklif/fe-37-…):
 * `view|search|productId|regionSoato|actId|handedFrom|handedTo`, `counts`, natija `DUPLICATE|UNKNOWN_PARCEL`, xulosa
 * va «Jurnal». `legacy` ssenariysi taklifsiz backendni takrorlaydi (taklif parametri 400, taklif yo'li 404).
 */
const BASE = `${API}/admin/integration`;
const ADMIN = ['ADMIN', 'SUPERADMIN'];
const ID = /^[1-9]\d*$/;
const BEFORE_HANDOVER = ['CONFIRMED', 'PICKING', 'PACKED'];
/** «Qayta yuborish» dan keyin posilka shuncha vaqtda yaratiladi (navbat ishchisi). */
const CREATE_AFTER_MS = 1_500;

type Cookies = Record<string, string>;
const scenarioOf = (cookies: Cookies): IntegrationScenario => INTEGRATION_SCENARIOS.find((item) => item === cookies.mockIntegrationScenario) ?? 'default';
const journalOf = (cookies: Cookies): JournalScenario => JOURNAL_SCENARIOS.find((item) => item === cookies.mockJournalScenario) ?? 'retrying';
const storeOf = (cookies: Cookies) => integrationStore(scenarioOf(cookies), journalOf(cookies));
const legacy = (cookies: Cookies) => scenarioOf(cookies) === 'legacy';

function guard(request: Request, cookies: Cookies) {
  const user = currentMockUser(request, cookies);
  if (!user) return { denied: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan'), user: null };
  if (!ADMIN.includes(user.role)) return { denied: fail(403, 'FORBIDDEN', 'Ruxsat yo‘q'), user: null };
  return { denied: null, user };
}

const missingRoute = (request: Request) => fail(404, 'NOT_FOUND', `Cannot ${request.method} ${new URL(request.url).pathname}`);
const detailError = (field: string, error: string) => fail(400, 'VALIDATION_ERROR', error, undefined, { details: [{ field, error }] });

/** Backend `ValidationPipe`: sahifa, ruxsat etilgan parametrlar va qiymatlari. */
function queryError(url: URL, allowed: readonly string[], rules: Record<string, (value: string) => boolean>): Response | null {
  for (const key of url.searchParams.keys()) {
    if (!allowed.includes(key)) return detailError(key, `property ${key} should not exist`);
  }
  const page = url.searchParams.get('page');
  if (page !== null && !(Number.isInteger(Number(page)) && Number(page) >= 1)) return detailError('page', 'page must not be less than 1');
  const limit = url.searchParams.get('limit');
  if (limit !== null && !(Number.isInteger(Number(limit)) && Number(limit) >= 1 && Number(limit) <= 100)) return detailError('limit', 'limit must not be greater than 100');
  for (const [key, rule] of Object.entries(rules)) {
    const value = url.searchParams.get(key);
    if (value !== null && !rule(value)) return detailError(key, `${key} noto‘g‘ri`);
  }
  return null;
}

const isDate = (value: string) => !Number.isNaN(Date.parse(value));

function paged<T>(rows: readonly T[], url: URL) {
  const page = Number(url.searchParams.get('page') ?? 1);
  const limit = Number(url.searchParams.get('limit') ?? 20);
  return { items: rows.slice((page - 1) * limit, page * limit), total: rows.length, page, limit, totalPages: Math.ceil(rows.length / limit) };
}

// ── Posilkalar ──

const AT_ELCHI = new Set(['HANDED_TO_ELCHI', 'IN_TRANSIT', 'RETURNING', 'REFUSED', 'RETURN_REQUESTED']);
const DELIVERED = new Set(['DELIVERED', 'REMITTED', 'SETTLED']);
/** Backend `AT_ELCHI` (admin-orders.service): Elchi'dan holat so'rash mumkin bo'lgan buyurtma holatlari. */
const REFRESHABLE_AT = new Set(['HANDED_TO_ELCHI', 'IN_TRANSIT']);
/** Backend `REFRESHABLE`: so'rov bilan qo'llanadigan Elchi holatlari (pul holatlari — faqat webhook). */
const REFRESHABLE_STATUS = new Set(['on_the_road', 'sold', 'cancelled', 'returned']);
const CLOSED = new Set(['CANCELLED', 'RETURNED_GRADED', 'DELIVERED', 'REMITTED', 'SETTLED']);
/** Mock mahsulot id lari (admin mahsulotlar mock'i: 501–504). */
const PRODUCT_IDS: Record<string, string> = { 'Simsiz quloqchinlar': '501', 'Oshxona tarozisi': '502', 'Elektr choynak': '503', 'Bolalar termos shishasi': '504' };
const problem = (row: AdminShipment) => Boolean(row.mismatch) || row.elchiState === 'FAILED';
const missing = (row: AdminShipment) => !row.shipmentId && !CLOSED.has(row.orderStatus);

/** «Qayta yuborish»dan keyin navbat ishchisi posilkani yaratgan bo'ladi (mock — `CREATE_AFTER_MS` dan keyin). */
const pendingCreates = new WeakMap<AdminShipment, number>();
function settle(store: IntegrationStore) {
  for (const row of store.shipments) {
    const at = pendingCreates.get(row);
    if (at !== undefined && Date.now() >= at) {
      pendingCreates.delete(row);
      const track = String(880000 + Number(row.salesOrderId));
      Object.assign(row, { shipmentId: track, trackingUrl: `https://elchi.uz/t/${track}`, elchiState: 'CREATED', elchiError: null, updatedAt: new Date().toISOString() });
      row.queue = { status: 'CREATED', attempts: (row.queue?.attempts ?? 1) + 1, lastError: null, lastErrorCode: null, lastAttemptAt: new Date().toISOString(), nextAttemptAt: null };
    }
  }
}

/** Taklif maydonlari olib tashlanadi — `legacy` (backend be908a7 shakli). */
function backendShape(row: AdminShipment): AdminShipment {
  const { id, salesOrderId, shopId, elchiMarketId, shipmentId, trackingUrl, status, subtotal, deliveryFee, codAmount, orderStatus, paymentMethod, buyerName, deliveryAddress, whereDeliver, createdAt, updatedAt } = row;
  return { id, salesOrderId, shopId, elchiMarketId, shipmentId, trackingUrl, status, subtotal, deliveryFee, codAmount, orderStatus, paymentMethod, buyerName, deliveryAddress, whereDeliver, createdAt, updatedAt };
}

function backendHook(row: ElchiWebhook): ElchiWebhook {
  const { eventId, shipmentId, sellerOrderId, status, occurredAt, processedAt, result, detail, orderId, payload } = row;
  return { eventId, shipmentId, sellerOrderId, status, occurredAt, processedAt, result, detail, orderId, payload };
}

const SHIPMENT_PARAMS = ['page', 'limit', 'shipmentState', 'shopId', 'status', 'shipmentId', 'dateFrom', 'dateTo'];
const SHIPMENT_PROPOSED = ['view', 'search', 'productId', 'regionSoato', 'actId', 'handedFrom', 'handedTo'];

function matchesSearch(row: AdminShipment, text: string): boolean {
  const value = text.trim().toLowerCase();
  if (!value) return true;
  const number = /^(?:l-?)?(\d+)$/i.exec(value)?.[1];
  if (number && (row.salesOrderId === number || row.shipmentId === number)) return true;
  return (row.buyerName ?? '').toLowerCase().includes(value);
}

// ── Webhook (Elchi → biz) — backend `ElchiLeadWebhookService` qoidalari ──

const SALE = ['HANDED_TO_ELCHI', 'IN_TRANSIT', 'DELIVERED', 'REMITTED', 'SETTLED'];
const REFUSAL = ['HANDED_TO_ELCHI', 'IN_TRANSIT', 'REFUSED', 'RETURNING', 'RETURNED_GRADED'];
function forward(from: string, to: string): boolean {
  return [SALE, REFUSAL].some((branch) => branch.includes(from) && branch.includes(to) && branch.indexOf(to) > branch.indexOf(from));
}

let rowCounter = 1000;

/** Webhook javobi konvertsiz — backend `rawResponse` (Elchi `{ received, … }` ni to'g'ridan-to'g'ri o'qiydi). */
const rawJson = (body: Record<string, unknown>, status: number) => HttpResponse.json(body, { status });

function processWebhook(store: IntegrationStore, body: Record<string, unknown>, scenario: IntegrationScenario) {
  const pick = (...keys: string[]) => keys.map((key) => body[key]).find((value) => typeof value === 'string' && value.trim()) as string | undefined;
  const eventId = pick('event_id', 'eventId');
  if (!eventId) return fail(400, 'VALIDATION_ERROR', 'Webhook `event_id` maydoni yo‘q');
  const raw = (pick('status') ?? '').trim().toLowerCase();
  const status = ELCHI_ALIASES[raw];
  if (!status) return fail(400, 'VALIDATION_ERROR', `Elchi statusi qo‘llab-quvvatlanmaydi: ${raw}`);
  const occurred = Date.parse(pick('occurred_at', 'occurredAt') ?? '');
  if (Number.isNaN(occurred) || occurred < Date.now() - 60 * 60_000 || occurred > Date.now() + 5 * 60_000) return fail(401, 'UNAUTHENTICATED', 'Hodisa vaqti ruxsat etilgan oynada emas');
  const shipmentId = pick('shipment_id', 'shipmentId') ?? null;
  const external = pick('external_order_id', 'externalOrderId') ?? '';
  const orderId = /^mp-order:(\d+)$/i.exec(external)?.[1] ?? null;
  const now = new Date().toISOString();
  const payload = { type: 'shipment.status_changed', status, eventId, occurredAt: new Date(occurred).toISOString(), shipmentId, externalOrderId: external };
  const base = { eventId, shipmentId, sellerOrderId: null, status, occurredAt: new Date(occurred).toISOString(), processedAt: now, orderId, payload, rawStatus: raw, externalOrderId: external, responseCode: 201 };

  const original = store.webhooks.find((row) => row.eventId === eventId && row.result !== 'DUPLICATE');
  if (original) {
    // Taklif §2: dublikat ham jurnalga yoziladi (holat o'zgarmaydi); backend hozir faqat javob qaytaradi.
    if (store.recordDuplicates) {
      rowCounter += 1;
      store.webhooks.unshift({ ...base, id: `wh-${rowCounter}`, sellerOrderId: original.sellerOrderId, orderId: original.orderId, result: 'DUPLICATE', detail: null, fromStatus: store.shipments.find((row) => row.salesOrderId === original.orderId)?.orderStatus ?? null, toStatus: null, duplicateOf: original.processedAt, responseCode: 201 });
    }
    return rawJson({ received: true, duplicate: true }, 201);
  }
  const parcel = store.shipments.find((row) => row.salesOrderId === orderId && row.shipmentId === shipmentId);
  if (!parcel) {
    if (scenario === 'legacy') return fail(404, 'NOT_FOUND', 'Posilka topilmadi');
    rowCounter += 1;
    store.webhooks.unshift({ ...base, id: `wh-${rowCounter}`, orderId: null, result: 'UNKNOWN_PARCEL', detail: null, fromStatus: null, toStatus: null, duplicateOf: null, responseCode: 200 });
    return rawJson({ received: true, result: 'UNKNOWN_PARCEL' }, 200);
  }
  const from = parcel.orderStatus;
  const target = elchiTarget(status, from);
  let result: ElchiWebhook['result'];
  let detail: string | null = null;
  let to: string | null = null;
  if (target === null) {
    result = 'NOOP';
    detail = `holatga ta’siri yo‘q: ${status} (${from})`;
  } else if (target === from) {
    result = 'NOOP';
  } else if (!forward(from, target)) {
    result = 'REJECTED';
    detail = `${from} → ${target}: faqat oldinga`;
    to = target;
  } else {
    result = 'APPLIED';
    to = target;
    parcel.orderStatus = target;
  }
  parcel.elchiStatus = raw;
  parcel.elchiStatusAt = now;
  rowCounter += 1;
  store.webhooks.unshift({ ...base, id: `wh-${rowCounter}`, sellerOrderId: parcel.id, result, detail, fromStatus: from, toStatus: to, duplicateOf: null });
  return rawJson({ received: true, result, status: parcel.orderStatus }, 201);
}

/** Bitta buyurtma ko'rinishi (`GET /admin/orders/{id}`, backend shakli) — faqat integratsiya mock'idagi buyurtmalar. */
function orderView(row: AdminShipment) {
  return {
    id: row.salesOrderId,
    status: row.orderStatus,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    buyerName: row.buyerName,
    paymentMethod: 'cod',
    totalAmount: row.codAmount,
    deliveryFee: row.deliveryFee,
    deliveryAddress: row.deliveryAddress,
    sellerOrders: [{ id: row.id, subtotal: row.subtotal, deliveryFee: row.deliveryFee, codAmount: row.codAmount, elchiShipmentId: row.shipmentId, trackingUrl: row.trackingUrl, items: [{ productId: '504', productName: row.productName ?? 'Tovar', quantity: row.productCount ?? 1, unitPrice: row.subtotal, lineTotal: row.subtotal, priceSnapshot: null }] }],
    lead: { source: 'SITE', leadId: row.salesOrderId, streamId: null, affiliateId: null, wholesalerId: null, customerPhone: null, regionSoato: null, districtSoato: null, whereDeliver: row.whereDeliver, deliveryMode: 'SEPARATE', deliveryShown: row.deliveryFee, deliveryCost: row.deliveryFee, deliveryEmbedded: 0, weightGrams: null, codAmount: row.codAmount, confirmedBy: null, addressConfirmedBy: null, statusHistory: [] },
    statusAt: row.updatedAt,
    statusDetail: null,
    customer: { regionName: row.regionName ?? '—', districtName: row.districtName ?? '—', addressLine: row.deliveryAddress ?? '' },
    parcel: {
      track: row.shipmentId,
      state: row.elchiState ?? 'PENDING',
      error: row.elchiError ?? null,
      act: row.act ? { code: row.act.code, at: row.act.at, count: 12 } : null,
      label: null,
      lastWebhookAt: row.elchiStatusAt ?? null,
    },
    elchiEvents: [],
  };
}

export const adminIntegrationHandlers: HttpHandler[] = [
  http.get(`${BASE}/shipments`, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const allowed = legacy(cookies) ? SHIPMENT_PARAMS : [...SHIPMENT_PARAMS, ...SHIPMENT_PROPOSED];
    const invalid = queryError(url, allowed, {
      shipmentState: (value) => ['all', 'created', 'missing'].includes(value),
      shopId: (value) => ID.test(value),
      shipmentId: (value) => ID.test(value),
      dateFrom: isDate,
      dateTo: isDate,
      view: (value) => ['AT_ELCHI', 'DELIVERED', 'PROBLEM'].includes(value),
      search: (value) => value.length <= 64,
    });
    if (invalid) return invalid;
    await delay(120);
    const store = storeOf(cookies);
    settle(store);
    const state = url.searchParams.get('shipmentState') ?? 'all';
    const view = url.searchParams.get('view');
    const params = url.searchParams;
    const base = store.shipments.filter((row) => {
      if (params.get('shipmentId') && row.shipmentId !== params.get('shipmentId')) return false;
      if (params.get('search') && !matchesSearch(row, params.get('search') ?? '')) return false;
      if (params.get('productId') && PRODUCT_IDS[row.productName ?? ''] !== params.get('productId')) return false;
      if (params.get('regionSoato') && REGION_TREE.find((region) => region.name === row.regionName)?.satoCode !== params.get('regionSoato')) return false;
      if (params.get('actId') && row.act?.id !== params.get('actId')) return false;
      const handed = row.act ? Date.parse(row.act.at) : null;
      if (params.get('handedFrom') && (handed === null || handed < Date.parse(`${params.get('handedFrom') ?? ''}T00:00:00+05:00`))) return false;
      if (params.get('handedTo') && (handed === null || handed >= Date.parse(`${params.get('handedTo') ?? ''}T00:00:00+05:00`) + 86_400_000)) return false;
      return true;
    });
    const rows = base.filter((row) => {
      if (state === 'created' && !row.shipmentId) return false;
      if (state === 'missing' && !missing(row)) return false;
      if (view === 'AT_ELCHI' && !AT_ELCHI.has(row.orderStatus)) return false;
      if (view === 'DELIVERED' && !DELIVERED.has(row.orderStatus)) return false;
      if (view === 'PROBLEM' && !problem(row)) return false;
      return true;
    });
    // Backend `created_at DESC`; taklif `view` — muammolilar tepada, keyin Elchi holati vaqti bo'yicha.
    const sorted = [...rows].sort((a, b) => {
      if (view) {
        const byProblem = Number(problem(b)) - Number(problem(a));
        if (byProblem) return byProblem;
        return Date.parse(b.elchiStatusAt ?? b.createdAt) - Date.parse(a.elchiStatusAt ?? a.createdAt);
      }
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
    const page = paged(legacy(cookies) ? sorted.map(backendShape) : sorted, url);
    if (legacy(cookies)) return ok(page);
    const counts = {
      atElchi: base.filter((row) => row.shipmentId && AT_ELCHI.has(row.orderStatus)).length,
      delivered: base.filter((row) => row.shipmentId && DELIVERED.has(row.orderStatus)).length,
      problem: base.filter(problem).length,
      queue: base.filter(missing).length,
      all: base.length,
    };
    return ok({ ...page, counts });
  }),

  http.get(`${BASE}/webhooks`, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const results = legacy(cookies) ? ['APPLIED', 'NOOP', 'REJECTED', 'IGNORED'] : ['APPLIED', 'NOOP', 'REJECTED', 'IGNORED', 'DUPLICATE', 'UNKNOWN_PARCEL'];
    const invalid = queryError(url, ['page', 'limit', 'eventId', 'shipmentId', 'sellerOrderId', 'orderId', 'status', 'result', 'dateFrom', 'dateTo'], {
      eventId: (value) => value.length <= 128,
      shipmentId: (value) => ID.test(value),
      sellerOrderId: (value) => ID.test(value),
      orderId: (value) => ID.test(value),
      status: (value) => /^[A-Za-z_]{1,20}$/.test(value),
      result: (value) => results.includes(value),
      dateFrom: isDate,
      dateTo: isDate,
    });
    if (invalid) return invalid;
    await delay(100);
    const store = storeOf(cookies);
    const params = url.searchParams;
    const visible = legacy(cookies) ? store.webhooks.filter((row) => row.result !== 'DUPLICATE' && row.result !== 'UNKNOWN_PARCEL') : store.webhooks;
    const base = visible.filter((row) => {
      if (params.get('eventId') && row.eventId !== params.get('eventId')) return false;
      if (params.get('orderId') && row.orderId !== params.get('orderId')) return false;
      if (params.get('shipmentId') && row.shipmentId !== params.get('shipmentId')) return false;
      return true;
    });
    const rows = base.filter((row) => !params.get('result') || row.result === params.get('result'))
      .sort((a, b) => Date.parse(b.processedAt) - Date.parse(a.processedAt) || b.eventId.localeCompare(a.eventId));
    const page = paged(legacy(cookies) ? rows.map(backendHook) : rows, url);
    if (legacy(cookies)) return ok(page);
    const count = (result: string) => base.filter((row) => row.result === result).length;
    return ok({ ...page, counts: { ALL: base.length, APPLIED: count('APPLIED'), NOOP: count('NOOP'), REJECTED: count('REJECTED'), DUPLICATE: count('DUPLICATE'), UNKNOWN_PARCEL: count('UNKNOWN_PARCEL') } });
  }),

  // Elchi webhooki (mock): imzo sarlavhasi bo'lmasa 401; backend qoidalari — dublikat, faqat oldinga, noma'lum posilka.
  http.post(`${API}/webhooks/elchi`, async ({ request, cookies }) => {
    if (!request.headers.get('x-elchi-signature')) return fail(401, 'UNAUTHENTICATED', 'Imzo noto‘g‘ri');
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') return fail(400, 'VALIDATION_ERROR', 'Webhook tanasi obyekt bo‘lishi kerak');
    return processWebhook(storeOf(cookies), body, scenarioOf(cookies));
  }),

  http.post(`${BASE}/geo/sync`, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    await delay(700);
    if (cookies.mockGeoSync === 'fail') return fail(503, 'SERVICE_UNAVAILABLE', 'Elchi geo ro‘yxati bo‘sh qaytdi; mavjud cache o‘zgartirilmadi');
    if (cookies.mockGeoSync === 'timeout') return fail(504, 'GATEWAY_TIMEOUT', 'Mikroservis belgilangan vaqtda javob bermadi');
    return ok({ regions: 14, districts: 181, added: 2, updated: 3, deleted: 0 }, 201);
  }),

  http.get(`${BASE}/summary`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (legacy(cookies)) return missingRoute(request);
    const scenario = scenarioOf(cookies);
    const store = storeOf(cookies);
    settle(store);
    const summary = mockSummary(scenario);
    const queue = store.shipments.filter(missing);
    const failed = queue.filter((row) => row.elchiState === 'FAILED').length;
    const attention = mockAttention().filter((item) => store.shipments.some((row) => row.salesOrderId === item.orderId && row.mismatch));
    return ok({
      ...summary,
      queue: { ...summary.queue, pending: queue.length - failed, failed, failedOrderId: queue.find((row) => row.elchiState === 'FAILED')?.salesOrderId ?? null },
      checksToday: { ...summary.checksToday, createFailed: failed, duplicate: store.webhooks.filter((row) => row.result === 'DUPLICATE').length, unknownParcel: store.webhooks.filter((row) => row.result === 'UNKNOWN_PARCEL').length },
      attention: scenario === 'empty' ? [] : attention,
    });
  }),

  // Oxirgi topshirish aktlari: integratsiya ssenariysida (cookie bor) — dizayndagi T-0230…T-0228; aks holda ombor mock'i.
  http.get(`${API}/warehouse/handover-acts`, ({ request, cookies }) => {
    if (!cookies.mockIntegrationScenario) return undefined;
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (scenarioOf(cookies) === 'empty') return ok({ items: [], total: 0, page: 1, limit: 3 });
    const items = MOCK_ACTS.map((act) => ({
      id: act.id, parcelCount: act.parcelCount, createdBy: 'U-0005', createdAt: ago(act.minutes),
      items: Array.from({ length: act.parcelCount }, (_, index) => ({ parcelId: `${act.id}${index}`, orderId: String(1100 + index), orderNumber: `L-${1100 + index}`, shipmentId: String(881100 + index), qrCodeToken: `qr-${act.id}-${index}` })),
    }));
    return ok({ items, total: items.length, page: 1, limit: 3 });
  }),

  // Buyurtma kartasi amallari — faqat integratsiya mock'idagi (raqamli) buyurtmalar; boshqasi — buyurtmalar mock'iga o'tadi.
  http.get(`${API}/admin/orders/:id`, ({ request, cookies, params }) => {
    const row = storeOf(cookies).shipments.find((item) => item.salesOrderId === String(params.id));
    if (!row) return undefined;
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    settle(storeOf(cookies));
    return ok(orderView(row));
  }),

  http.post(`${API}/admin/orders/:id/elchi/refresh`, async ({ request, cookies, params }) => {
    const store = storeOf(cookies);
    const row = store.shipments.find((item) => item.salesOrderId === String(params.id));
    if (!row) return undefined;
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    // Backend `refreshFromElchi`: faqat trek bor va `HANDED_TO_ELCHI` / `IN_TRANSIT` holatida.
    if (!row.shipmentId || !REFRESHABLE_AT.has(row.orderStatus)) return fail(409, 'INVALID_STATE', 'Posilka hozir Elchi’da emas');
    await delay(500);
    if (scenarioOf(cookies) === 'down') return ok({ orderId: row.salesOrderId, elchiStatus: null, status: row.orderStatus, applied: false, detail: 'Elchi javob bermadi — keyinroq urinib ko‘ring' }, 202);
    // Mock: L-1144 — webhook kelmagan, Elchi'da «sold».
    const elchi = row.salesOrderId === '1144' ? 'sold' : row.elchiStatus ?? 'on the road';
    const normal = ELCHI_ALIASES[elchi.trim().toLowerCase()];
    const unchanged = normal === 'on_the_road' && row.orderStatus === 'IN_TRANSIT';
    if (!normal || !REFRESHABLE_STATUS.has(normal) || unchanged) {
      const detail = !normal ? 'Noma’lum Elchi holati' : normal === 'paid' || normal === 'partly_paid' ? 'Pul holati so‘rov bilan qo‘llanmaydi — webhook yoki kunlik tekshiruv' : 'Holat o‘zgarmagan';
      return ok({ orderId: row.salesOrderId, elchiStatus: elchi, status: row.orderStatus, applied: false, detail }, 202);
    }
    const target = elchiTarget(elchi, row.orderStatus);
    if (!target || target === row.orderStatus || !forward(row.orderStatus, target)) {
      return ok({ orderId: row.salesOrderId, elchiStatus: elchi, status: row.orderStatus, applied: false, detail: target && target !== row.orderStatus ? 'Holat faqat oldinga o‘tadi' : 'Holat o‘zgarmagan' }, 202);
    }
    const from = row.orderStatus;
    row.orderStatus = target;
    row.elchiStatus = elchi;
    row.elchiStatusAt = new Date().toISOString();
    const eventId = `refresh:${row.shipmentId}:${ELCHI_ALIASES[elchi] ?? elchi}`;
    rowCounter += 1;
    store.webhooks.unshift({ eventId, shipmentId: row.shipmentId, sellerOrderId: row.id, status: ELCHI_ALIASES[elchi] ?? elchi, occurredAt: row.elchiStatusAt, processedAt: row.elchiStatusAt, result: 'APPLIED', detail: null, orderId: row.salesOrderId, payload: { type: 'shipment.status_changed', status: ELCHI_ALIASES[elchi] ?? elchi, eventId, shipmentId: row.shipmentId }, id: `wh-${rowCounter}`, rawStatus: elchi, fromStatus: from, toStatus: target, duplicateOf: null, externalOrderId: `mp-order:${row.salesOrderId}`, responseCode: null });
    return ok({ orderId: row.salesOrderId, elchiStatus: elchi, status: target, applied: true, detail: null }, 202);
  }),

  http.post(`${API}/admin/orders/:id/elchi/resend`, async ({ request, cookies, params }) => {
    const row = storeOf(cookies).shipments.find((item) => item.salesOrderId === String(params.id));
    if (!row) return undefined;
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (row.elchiState !== 'FAILED' || !BEFORE_HANDOVER.includes(row.orderStatus)) {
      return fail(409, 'INVALID_STATE', 'Qayta yuborib bo‘lmaydi: posilka so‘rovi rad etilmagan yoki buyurtma topshirilgan');
    }
    await delay(300);
    row.elchiState = 'PENDING';
    row.elchiError = null;
    row.queue = { status: 'PENDING', attempts: row.queue?.attempts ?? 1, lastError: null, lastErrorCode: null, lastAttemptAt: row.queue?.lastAttemptAt ?? null, nextAttemptAt: new Date().toISOString() };
    pendingCreates.set(row, Date.now() + CREATE_AFTER_MS);
    return ok({ orderId: row.salesOrderId, elchiState: 'PENDING' }, 202);
  }),

  // ── Jurnal (taklif §4) ──
  http.get(`${BASE}/channels`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (legacy(cookies) || journalOf(cookies) === 'off') return missingRoute(request);
    const channels = mockChannels(journalOf(cookies));
    const store = storeOf(cookies);
    const postback = channels.find((item) => item.key === 'POSTBACK');
    if (postback) {
      const queued = store.deliveries.filter((row) => row.channel === 'POSTBACK' && row.status === 'PENDING');
      postback.queued = queued.length;
      if (!queued.length && postback.state === 'RETRYING') postback.state = 'OK';
    }
    const dlq = channels.find((item) => item.key === 'DLQ');
    if (dlq) {
      dlq.messages = store.dlq.length;
      if (!store.dlq.length) Object.assign(dlq, { state: 'EMPTY', oldestAt: null, oldestConsumer: null });
    }
    return ok(channels);
  }),

  http.get(`${BASE}/deliveries/export`, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (legacy(cookies) || journalOf(cookies) === 'off') return missingRoute(request);
    await delay(200);
    const lines = ['Vaqt;Kanal;Hodisa;Obyekt;Urinish;Javob;Holat', ...storeOf(cookies).deliveries.map((row) => [row.createdAt, row.channel, row.event, row.leadId ? `L-${row.leadId}` : row.orderId ? `L-${row.orderId}` : '', row.attempts, row.responseCode ?? '', row.status].join(';'))];
    return new HttpResponse(lines.join('\n'), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="integratsiya.csv"' } });
  }),

  http.get(`${BASE}/deliveries`, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (legacy(cookies) || journalOf(cookies) === 'off') return missingRoute(request);
    const url = new URL(request.url);
    const invalid = queryError(url, ['page', 'limit', 'status', 'channel', 'event', 'search', 'from', 'to'], {
      status: (value) => ['PENDING', 'FAILED', 'SKIPPED', 'SENT'].includes(value),
      channel: (value) => ['POSTBACK', 'CAPI', 'SMS'].includes(value),
      search: (value) => value.length <= 64,
      from: (value) => /^\d{4}-\d{2}-\d{2}$/.test(value),
      to: (value) => /^\d{4}-\d{2}-\d{2}$/.test(value),
    });
    if (invalid) return invalid;
    await delay(100);
    const params = url.searchParams;
    const from = params.get('from') ? Date.parse(`${params.get('from') ?? ''}T00:00:00+05:00`) : -Infinity;
    const to = params.get('to') ? Date.parse(`${params.get('to') ?? ''}T00:00:00+05:00`) + 86_400_000 : Infinity;
    const search = (params.get('search') ?? '').trim().toLowerCase().replace(/^l-?/, '');
    const base = storeOf(cookies).deliveries.filter((row) => {
      const at = Date.parse(row.createdAt);
      if (at < from || at >= to) return false;
      if (params.get('channel') && row.channel !== params.get('channel')) return false;
      if (params.get('event') && row.event !== params.get('event')) return false;
      if (search && ![row.leadId, row.orderId, row.streamCode, row.sellerName?.toLowerCase()].some((value) => value?.includes(search))) return false;
      return true;
    });
    const rows = base.filter((row) => !params.get('status') || row.status === params.get('status'))
      .sort((a, b) => Number(b.status === 'PENDING' || b.status === 'FAILED') - Number(a.status === 'PENDING' || a.status === 'FAILED') || Date.parse(b.createdAt) - Date.parse(a.createdAt));
    const count = (status: string) => base.filter((row) => row.status === status).length;
    return ok({ ...paged(rows.map((row) => ({ ...row, request: undefined, attemptLog: undefined })), url), counts: { ALL: base.length, PENDING: count('PENDING'), FAILED: count('FAILED'), SKIPPED: count('SKIPPED') } });
  }),

  http.get(`${BASE}/deliveries/:id`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (legacy(cookies) || journalOf(cookies) === 'off') return missingRoute(request);
    const row = storeOf(cookies).deliveries.find((item) => item.id === String(params.id));
    return row ? ok(row) : fail(404, 'NOT_FOUND', 'Yozuv topilmadi');
  }),

  http.post(`${BASE}/deliveries/:id/retry`, async ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (legacy(cookies) || journalOf(cookies) === 'off') return missingRoute(request);
    const row = storeOf(cookies).deliveries.find((item) => item.id === String(params.id));
    if (!row) return fail(404, 'NOT_FOUND', 'Yozuv topilmadi');
    if (row.status !== 'FAILED' || row.channel !== 'POSTBACK') return fail(409, 'INVALID_STATE', 'Faqat «Xato» postback qayta yuboriladi');
    await delay(300);
    const now = new Date().toISOString();
    Object.assign(row, { status: 'SENT', attempts: 1, responseCode: 200, error: null, nextAttemptAt: null, updatedAt: now });
    row.attemptLog = [{ n: 1, at: now, code: 200, state: 'DONE', error: null }];
    return ok(row);
  }),

  http.get(`${BASE}/card-payouts`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (legacy(cookies) || journalOf(cookies) === 'off') return missingRoute(request);
    return ok({ items: mockCardPayouts(journalOf(cookies)) });
  }),

  http.get(`${BASE}/dlq`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (legacy(cookies) || journalOf(cookies) === 'off') return missingRoute(request);
    return ok({ items: storeOf(cookies).dlq });
  }),

  http.post(`${BASE}/dlq/retry`, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (legacy(cookies) || journalOf(cookies) === 'off') return missingRoute(request);
    const body = (await request.json().catch(() => ({}))) as { ids?: unknown };
    const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
    if (!ids.length) return detailError('ids', 'Xabar tanlanmagan');
    await delay(300);
    const store = storeOf(cookies);
    const before = store.dlq.length;
    store.dlq = store.dlq.filter((item) => !ids.includes(item.id));
    return ok({ retried: before - store.dlq.length });
  }),
];
