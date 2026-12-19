import axios from 'axios';
import { downloadFile, type DownloadedFile } from '../../../shared/api/download';
import { httpClient } from '../../../shared/api/httpClient';
import { withOptionalParams } from '../../../shared/api/optionalParams';
import { readDto, readDtoPage } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { httpStatus } from '../../wholesalerCabinet/lib/httpStatus';
import { isTrackNumber, orderIdFromSearch } from '../lib/integrationView';
import type {
  AdminShipment,
  CardPayout,
  DeliveryPage,
  DeliveryQuery,
  DlqMessage,
  ElchiParcelState,
  ElchiRefreshResult,
  ElchiResendResult,
  ElchiWebhook,
  GeoSyncResult,
  HandoverActRow,
  IntegrationChannel,
  IntegrationDelivery,
  IntegrationSummary,
  OrderParcelInfo,
  ShipmentPage,
  ShipmentQuery,
  ShipmentResult,
  WebhookPage,
  WebhookQuery,
} from '../model/integrationTypes';

/**
 * Integratsiyalar (FE-37). Backendda bor: `GET /admin/integration/shipments|webhooks`, `POST /admin/integration/geo/sync`,
 * `POST /admin/orders/{id}/elchi/resend|refresh`, `GET /admin/orders/{id}`, `GET /warehouse/handover-acts`.
 * Taklif (docs/api-taklif/fe-37-admin-integratsiya.md): qo'shimcha parametrlar (backend 400 bilan rad etsa — ularsiz),
 * holat xulosasi va «Jurnal» endpointlari (404 — `null`: ekran o'sha qismni ko'rsatmaydi yoki «ulanmagan» deydi).
 */

const notFound = (error: unknown) => httpStatus(error) === 404;

async function orNull<T>(request: () => Promise<T>): Promise<T | null> {
  try {
    return await request();
  } catch (error) {
    if (notFound(error)) return null;
    throw error;
  }
}

type Params = Record<string, string | number | boolean | undefined>;

const SHIPMENT_KEYS = ['id', 'salesOrderId', 'shipmentId', 'orderStatus', 'codAmount'] as const;
const WEBHOOK_KEYS = ['eventId', 'status', 'result', 'processedAt'] as const;
/** Taklif §1 parametrlari — backend `forbidNonWhitelisted` (400) bilan rad etsa, so'rov ularsiz qayta yuboriladi. */
const SHIPMENT_OPTIONAL = ['view', 'search', 'productId', 'regionSoato', 'actId', 'handedFrom', 'handedTo'] as const;
const unsupportedShipmentParams = new Set<string>();

/** Testlar uchun: backend qo'llamagan parametrlar xotirasini tozalash. */
export function resetUnsupportedParams(): void {
  unsupportedShipmentParams.clear();
}

function readShipmentPage(data: unknown): ShipmentPage {
  const page = readDtoPage<ShipmentPage>(data, ['items', 'total'], [...SHIPMENT_KEYS]);
  return { ...page, page: page.page ?? 1, limit: page.limit ?? page.items.length, totalPages: page.totalPages ?? 1, counts: page.counts ?? null };
}

async function requestShipments(params: Params, signal?: AbortSignal): Promise<ShipmentPage> {
  const { data } = await httpClient.get<unknown>('/admin/integration/shipments', { params, signal });
  return readShipmentPage(data);
}

/**
 * `GET /admin/integration/shipments` — `shipmentState`, `page`, `limit` (1–100) backendda bor. Qidiruv (`search`) taklif:
 * backend uni rad etsa va matn raqam bo'lsa — trek bo'yicha (`shipmentId`, backendda bor) izlanadi.
 */
export async function getShipments(query: ShipmentQuery, signal?: AbortSignal): Promise<ShipmentResult> {
  const search = query.search?.trim() || undefined;
  const params: Params = {
    shipmentState: query.state,
    page: query.page,
    limit: query.limit,
    view: query.view,
    search,
    productId: query.productId,
    regionSoato: query.regionSoato,
    actId: query.actId,
    handedFrom: query.handedFrom,
    handedTo: query.handedTo,
  };
  // Backend bir marta rad etgan taklif parametri sessiya davomida qayta yuborilmaydi (har 30 s da ikki so'rov bo'lmasin).
  const known = SHIPMENT_OPTIONAL.filter((key) => unsupportedShipmentParams.has(key) && params[key] !== undefined);
  known.forEach((key) => delete params[key]);
  const { data, dropped: rejected } = await withOptionalParams((sent) => requestShipments(sent, signal), params, SHIPMENT_OPTIONAL);
  rejected.forEach((key) => unsupportedShipmentParams.add(key));
  const dropped = [...known, ...rejected];
  if (!search || !dropped.includes('search')) return { page: data, dropped, searchedTrack: false, searchedLocal: null };
  const base = Object.fromEntries(Object.entries(params).filter(([key]) => !(SHIPMENT_OPTIONAL as readonly string[]).includes(key) && key !== 'page' && key !== 'limit'));
  if (isTrackNumber(search)) {
    const byTrack = await requestShipments({ ...base, page: query.page, limit: query.limit, shipmentId: search }, signal);
    if (byTrack.items.length) return { page: byTrack, dropped, searchedTrack: true, searchedLocal: null };
  }
  // Server qidiruvi yo'q: shu tabning eng yangi 100 posilkasi ichidan — buyurtma raqami, trek yoki mijoz/manzil bo'yicha.
  const recent = await requestShipments({ ...base, page: 1, limit: LOCAL_SEARCH_LIMIT }, signal);
  const found = recent.items.filter((row) => matchesSearch(row, search));
  const start = (query.page - 1) * query.limit;
  return {
    page: { ...recent, items: found.slice(start, start + query.limit), total: found.length, page: query.page, limit: query.limit, totalPages: Math.max(1, Math.ceil(found.length / query.limit)) },
    dropped,
    searchedTrack: false,
    searchedLocal: recent.items.length,
  };
}

const LOCAL_SEARCH_LIMIT = 100;

/** «L-50» / «50» — buyurtma yoki trek raqami; boshqa matn — mijoz, manzil yoki tovar nomida (katta-kichik harfsiz). */
function matchesSearch(row: AdminShipment, text: string): boolean {
  const id = orderIdFromSearch(text);
  if (id) return row.salesOrderId === id || row.shipmentId === id;
  const needle = text.toLocaleLowerCase();
  return [row.buyerName, row.deliveryAddress, row.productName].some((value) => value?.toLocaleLowerCase().includes(needle));
}

/** Faqat jami (KPI va tab soni): `limit=1`. */
export async function getShipmentTotal(state: 'missing' | 'created' | 'all', signal?: AbortSignal): Promise<number> {
  return (await requestShipments({ shipmentState: state, page: 1, limit: 1 }, signal)).total;
}

function readWebhookPage(data: unknown): WebhookPage {
  const page = readDtoPage<WebhookPage>(data, ['items', 'total'], [...WEBHOOK_KEYS]);
  return { ...page, page: page.page ?? 1, limit: page.limit ?? page.items.length, totalPages: page.totalPages ?? 1, counts: page.counts ?? null };
}

/** Backend `result` qabul qiladigan qiymatlar; `DUPLICATE`, `UNKNOWN_PARCEL` — taklif §2. */
const BACKEND_RESULTS = new Set(['APPLIED', 'NOOP', 'REJECTED', 'IGNORED']);

/**
 * `GET /admin/integration/webhooks` — `orderId` (buyurtma raqami bo'yicha, TC2), `result`, `eventId`, `page`, `limit`;
 * yangisi tepada (`processed_at DESC`). Taklif natijasi bo'yicha filtr backendda yo'q bo'lsa — `unsupported`.
 */
export async function getWebhooks(query: WebhookQuery, signal?: AbortSignal): Promise<WebhookPage & { unsupported: boolean }> {
  const params: Params = { page: query.page, limit: query.limit, orderId: query.orderId, eventId: query.eventId, result: query.result };
  const clean = Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== ''));
  try {
    const { data } = await httpClient.get<unknown>('/admin/integration/webhooks', { params: clean, signal });
    return { ...readWebhookPage(data), unsupported: false };
  } catch (error) {
    const proposed = query.result && !BACKEND_RESULTS.has(query.result);
    if (proposed && axios.isAxiosError(error) && error.response?.status === 400) {
      return { items: [], total: 0, page: 1, limit: query.limit, totalPages: 0, counts: null, unsupported: true };
    }
    throw error;
  }
}

/** Bitta webhook (tana oynasi, telefon sahifasi): `eventId` bo'yicha; dublikat yozuvi — `id` bilan tanlanadi. */
export async function getWebhook(eventId: string, rowId: string | null, signal?: AbortSignal): Promise<ElchiWebhook | null> {
  const page = await getWebhooks({ eventId, page: 1, limit: 20 }, signal);
  return page.items.find((item) => (rowId ? item.id === rowId : true)) ?? null;
}

/**
 * `POST /admin/integration/geo/sync` — Elchi'dan viloyat va tumanlar (`GET /partner/regions|districts`, har biri 15 s
 * gacha); bo'sh ro'yxat kelsa backend keshni o'zgartirmaydi va xato qaytaradi. Audit: `integration.geo.sync`.
 */
export async function syncGeo(): Promise<GeoSyncResult> {
  const { data } = await httpClient.post<unknown>('/admin/integration/geo/sync', undefined, { timeout: REQUEST_TIMEOUT.file });
  return readDto<GeoSyncResult>(data, ['regions', 'districts', 'added', 'updated', 'deleted']);
}

/** `POST /admin/orders/{id}/elchi/refresh` (202): Elchi'dagi joriy holat — faqat oldinga qo'llanadi. 409 — posilka Elchi'da emas. */
export async function refreshParcel(orderId: string): Promise<ElchiRefreshResult> {
  const { data } = await httpClient.post<unknown>(`/admin/orders/${encodeURIComponent(orderId)}/elchi/refresh`, undefined, { timeout: REQUEST_TIMEOUT.action });
  return readDto<ElchiRefreshResult>(data, ['orderId', 'status', 'applied']);
}

/** `POST /admin/orders/{id}/elchi/resend` (202): rad etilgan (FAILED) so'rov navbatga qaytadi. 409 — rad etilmagan yoki topshirilgan. */
export async function resendParcel(orderId: string): Promise<ElchiResendResult> {
  const { data } = await httpClient.post<unknown>(`/admin/orders/${encodeURIComponent(orderId)}/elchi/resend`, undefined, { timeout: REQUEST_TIMEOUT.action });
  return readDto<ElchiResendResult>(data, ['orderId', 'elchiState']);
}

const record = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {});
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value : typeof value === 'number' ? String(value) : null);
const PARCEL_STATES = new Set(['PENDING', 'CREATED', 'FAILED']);

/**
 * `GET /admin/orders/{id}` → posilka qismi: `parcel.state|error|track|act|lastWebhookAt` (BE-18/BE-20), tovar va manzil.
 * Navbat qatorida xato matni shu yerdan (ro'yxatda hali yo'q — taklif §1).
 */
export async function getOrderParcel(orderId: string, signal?: AbortSignal): Promise<OrderParcelInfo> {
  const { data } = await httpClient.get<unknown>(`/admin/orders/${encodeURIComponent(orderId)}`, { signal });
  const order = record(unwrapApiData(data));
  const parcel = record(order.parcel);
  const customer = record(order.customer);
  const sellers = Array.isArray(order.sellerOrders) ? order.sellerOrders : [];
  const firstItem = record(Array.isArray(record(sellers[0]).items) ? (record(sellers[0]).items as unknown[])[0] : null);
  const act = record(parcel.act);
  const state = text(parcel.state);
  return {
    orderId: text(order.id) ?? orderId,
    state: state && PARCEL_STATES.has(state) ? (state as ElchiParcelState) : null,
    error: text(parcel.error),
    track: text(parcel.track),
    productName: text(firstItem.productName) ?? text(record(order.product).name),
    quantity: typeof firstItem.quantity === 'number' ? firstItem.quantity : null,
    regionName: text(customer.regionName),
    districtName: text(customer.districtName),
    act: text(act.code) && text(act.at) ? { code: String(act.code), at: String(act.at) } : null,
    lastWebhookAt: text(parcel.lastWebhookAt),
  };
}

/** `GET /warehouse/handover-acts` (BE-19; ADMIN o'qiydi) — oxirgi aktlar, yangisi tepada. */
export async function getRecentActs(signal?: AbortSignal): Promise<HandoverActRow[] | null> {
  return orNull(async () => {
    const { data } = await httpClient.get<unknown>('/warehouse/handover-acts', { params: { page: 1, limit: 20 }, signal });
    const items = record(unwrapApiData(data)).items;
    return (Array.isArray(items) ? items : []).map((item) => {
      const row = record(item);
      const parcels = Array.isArray(row.items) ? row.items.map(record) : [];
      const id = text(row.id) ?? '';
      return {
        id,
        parcelCount: Number(row.parcelCount ?? parcels.length) || 0,
        createdAt: text(row.createdAt) ?? '',
        created: parcels.filter((parcel) => text(parcel.shipmentId)).length,
      };
    }).filter((row) => row.id);
  });
}

// ── Taklif §3: holat xulosasi ──

/** `GET /admin/integration/summary` (taklif §3) — Elchi API holati, KPI, «Diqqat talab qiladi», bugungi tekshiruvlar. */
export function getSummary(signal?: AbortSignal): Promise<IntegrationSummary | null> {
  return orNull(async () => {
    const { data } = await httpClient.get<unknown>('/admin/integration/summary', { signal });
    return readDto<IntegrationSummary>(data, ['api', 'queue', 'atElchi', 'finishedToday', 'checksToday', 'attention']);
  });
}

// ── Taklif §4: «Jurnal» ──

/** `GET /admin/integration/channels` — postback, Meta CAPI, SMS, karta to'lovi, DLQ kanallari holati. */
export function getChannels(signal?: AbortSignal): Promise<IntegrationChannel[] | null> {
  return orNull(async () => {
    const { data } = await httpClient.get<unknown>('/admin/integration/channels', { signal });
    const items = unwrapApiData(data);
    if (!Array.isArray(items)) throw new Error('Server javobi kutilgan formatda emas');
    return items as IntegrationChannel[];
  });
}

const deliveryParams = (query: Omit<DeliveryQuery, 'page' | 'limit'>) =>
  Object.fromEntries(Object.entries({ status: query.status, channel: query.channel, event: query.event, search: query.search?.trim(), from: query.from, to: query.to }).filter(([, value]) => value !== undefined && value !== ''));

/** `GET /admin/integration/deliveries` — yuborishlar jurnali: muammolilar tepada, keyin yangisi. */
export function getDeliveries(query: DeliveryQuery, signal?: AbortSignal): Promise<DeliveryPage | null> {
  return orNull(async () => {
    const { data } = await httpClient.get<unknown>('/admin/integration/deliveries', { params: { ...deliveryParams(query), page: query.page, limit: query.limit }, signal });
    const page = readDtoPage<DeliveryPage>(data, ['items', 'total'], ['id', 'channel', 'event', 'status', 'createdAt']);
    return { ...page, page: page.page ?? 1, limit: page.limit ?? page.items.length, totalPages: page.totalPages ?? 1, counts: page.counts ?? null };
  });
}

/** `GET /admin/integration/deliveries/{id}` — so'rov (sirsiz) va har urinish javobi. */
export async function getDelivery(id: string, signal?: AbortSignal): Promise<IntegrationDelivery> {
  const { data } = await httpClient.get<unknown>(`/admin/integration/deliveries/${encodeURIComponent(id)}`, { signal });
  return readDto<IntegrationDelivery>(data, ['id', 'channel', 'event', 'status', 'createdAt']);
}

/** `POST /admin/integration/deliveries/{id}/retry` — yangi 5 urinish (o'sha hodisa id si va imzo bilan). */
export async function retryDelivery(id: string): Promise<IntegrationDelivery> {
  const { data } = await httpClient.post<unknown>(`/admin/integration/deliveries/${encodeURIComponent(id)}/retry`, undefined, { timeout: REQUEST_TIMEOUT.action });
  return readDto<IntegrationDelivery>(data, ['id', 'status']);
}

/** `GET /admin/integration/deliveries/export` — CSV (sirsiz, mijoz raqamisiz). */
export function exportDeliveries(query: Omit<DeliveryQuery, 'page' | 'limit'>): Promise<DownloadedFile> {
  return downloadFile('/admin/integration/deliveries/export', `integratsiya_${query.from}_${query.to}.csv`, { params: deliveryParams(query) });
}

/** `GET /admin/integration/card-payouts` (M2) — kartaga to'lov urinishlari, bugungi xatolar. */
export function getCardPayouts(signal?: AbortSignal): Promise<CardPayout[] | null> {
  return orNull(async () => {
    const { data } = await httpClient.get<unknown>('/admin/integration/card-payouts', { params: { status: 'FAILED' }, signal });
    const items = record(unwrapApiData(data)).items;
    return Array.isArray(items) ? (items as CardPayout[]) : [];
  });
}

/** `GET /admin/integration/dlq` — qayta urinishdan keyin ham ishlanmagan outbox hodisalari. */
export function getDlq(signal?: AbortSignal): Promise<DlqMessage[] | null> {
  return orNull(async () => {
    const { data } = await httpClient.get<unknown>('/admin/integration/dlq', { signal });
    const items = record(unwrapApiData(data)).items;
    return Array.isArray(items) ? (items as DlqMessage[]) : [];
  });
}

/** `POST /admin/integration/dlq/retry {ids}` — xabarlar asosiy navbatga qaytadi (qabul qiluvchilar idempotent). */
export async function retryDlq(ids: readonly string[]): Promise<{ retried: number }> {
  const { data } = await httpClient.post<unknown>('/admin/integration/dlq/retry', { ids }, { timeout: REQUEST_TIMEOUT.action });
  return readDto<{ retried: number }>(data, ['retried']);
}
