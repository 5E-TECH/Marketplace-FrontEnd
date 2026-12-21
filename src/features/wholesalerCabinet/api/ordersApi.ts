import { httpClient } from '../../../shared/api/httpClient';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { asRecord } from '../../../shared/api/responseFields';
import { MONEY_STATES, type MoneyState } from '../model/paymentTypes';
import {
  ORDER_TAB_STATUSES,
  ORDER_TABS,
  ORDERS_MAX_LIMIT,
  RETURN_KINDS,
  RETURN_STAGES,
  WHOLESALER_ORDER_STATUSES,
  type OrderCounts,
  type OrderHistoryStep,
  type OrderMoneyEntry,
  type OrderTabStatus,
  type ReturnCounts,
  type ReturnKind,
  type ReturnStage,
  type WholesalerOrderDetail,
  type WholesalerOrderLine,
  type WholesalerOrderPage,
  type WholesalerOrderParams,
  type WholesalerOrderRow,
  type WholesalerOrderStatus,
  type WholesalerReturnAct,
  type WholesalerReturnParams,
  type WholesalerReturnRow,
  type WholesalerReturnSorting,
  type WholesalerReturnsPage,
} from '../model/orderTypes';

/**
 * Optovik buyurtmalari va qaytganlari — BE-61 (backend dev b0e9ab7): `GET /wholesaler/orders`, `GET /wholesaler/returns`.
 * Backend so'rovda faqat DTO maydonlarini qabul qiladi (`forbidNonWhitelisted`): qidiruv va viloyat yuborilmaydi —
 * ular sahifada, bitta sahifaga sig'gan to'liq ro'yxat ustida. Buyurtma holat tarixi (`/wholesaler/orders/{id}`) —
 * taklif §2; yo'l bo'lmasa (404) oynada «server hali bermaydi».
 */

const BROKEN = 'Buyurtmalar javobi kutilgan formatda emas';

const text = (value: unknown) => (typeof value === 'string' ? value : '');
const textOrNull = (value: unknown) => (typeof value === 'string' && value ? value : null);
const scalar = (value: unknown) => (typeof value === 'string' || typeof value === 'number' ? String(value) : '');
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const numberOrNull = (value: unknown) => (isNumber(value) ? value : null);
const oneOf = <T extends string>(list: readonly T[], value: unknown): value is T => (list as readonly unknown[]).includes(value);
const isStatus = (value: unknown): value is WholesalerOrderStatus => oneOf(WHOLESALER_ORDER_STATUSES, value);
const isTab = (value: unknown): value is OrderTabStatus => oneOf(ORDER_TAB_STATUSES, value);
const isMoneyState = (value: unknown): value is MoneyState => (MONEY_STATES as readonly unknown[]).includes(value);

/** `WholesalerOrderCountsDto`: har kalit doim (yo'q bo'lsa 0). */
function readCounts(value: unknown): OrderCounts {
  const counts = asRecord(value);
  return Object.fromEntries(ORDER_TABS.map((key) => [key, isNumber(counts[key]) ? counts[key] : 0])) as OrderCounts;
}

function readRow(value: unknown): WholesalerOrderRow {
  const row = asRecord(value);
  if (!scalar(row.orderId) || !scalar(row.productId) || !isTab(row.status) || !isStatus(row.orderStatus)) throw new Error(BROKEN);
  return {
    orderId: scalar(row.orderId),
    orderNumber: text(row.orderNumber) || `L-${scalar(row.orderId)}`,
    createdAt: text(row.createdAt),
    productId: scalar(row.productId),
    productName: text(row.productName),
    quantity: isNumber(row.quantity) ? row.quantity : 0,
    regionName: textOrNull(row.regionName),
    status: row.status,
    orderStatus: row.orderStatus,
    amount: numberOrNull(row.amount),
  };
}

export function readOrderPage(value: unknown): WholesalerOrderPage {
  const data = asRecord(unwrapApiData(value));
  if (!Array.isArray(data.items) || !isNumber(data.total)) throw new Error(BROKEN);
  const items = data.items.map(readRow);
  return {
    items,
    total: data.total,
    page: isNumber(data.page) ? data.page : 1,
    limit: isNumber(data.limit) ? data.limit : items.length,
    counts: readCounts(data.counts),
    units: readCounts(data.units),
  };
}

/** Faqat backend qabul qiladigan, bo'sh bo'lmagan parametrlar (bo'sh `from=` ham 400 beradi); «Hammasi» — `status` siz. */
function orderQuery(params: WholesalerOrderParams) {
  return {
    ...(params.status !== 'ALL' ? { status: params.status } : {}),
    ...(params.productId ? { productId: params.productId } : {}),
    ...(params.from ? { from: params.from } : {}),
    ...(params.to ? { to: params.to } : {}),
    ...(params.page > 1 ? { page: params.page } : {}),
    // Backend `limit` 1…100 — oshsa 400.
    ...(params.limit ? { limit: Math.min(params.limit, ORDERS_MAX_LIMIT) } : {}),
  };
}

/** BE-61: optovik tovari tushgan buyurtmalar (qator — buyurtma × mahsulot), yorliqlar soni va donasi bilan. */
export async function getWholesalerOrders(params: WholesalerOrderParams, signal?: AbortSignal): Promise<WholesalerOrderPage> {
  const { data } = await httpClient.get<unknown>('/wholesaler/orders', { params: orderQuery(params), signal });
  return readOrderPage(data);
}

// ── Taklif §2: buyurtma tafsiloti ───────────────────────────────────────────

function readLine(value: unknown): WholesalerOrderLine {
  const row = asRecord(value);
  return {
    productId: scalar(row.productId),
    productName: text(row.productName),
    quantity: isNumber(row.quantity) ? row.quantity : 0,
    unitPrice: isNumber(row.unitPrice) ? row.unitPrice : 0,
  };
}

function readStep(value: unknown): OrderHistoryStep | null {
  const row = asRecord(value);
  return isStatus(row.status) && text(row.at) ? { status: row.status, at: text(row.at) } : null;
}

function readEntry(value: unknown): OrderMoneyEntry {
  const row = asRecord(value);
  if (!isNumber(row.amount) || !isMoneyState(row.state)) throw new Error(BROKEN);
  return {
    id: scalar(row.id),
    kind: row.kind === 'REVERSAL' ? 'REVERSAL' : 'SALE',
    amount: row.amount,
    quantity: isNumber(row.quantity) ? row.quantity : 0,
    unitPrice: isNumber(row.unitPrice) ? row.unitPrice : 0,
    state: row.state,
    at: text(row.at),
    settlementNumber: textOrNull(row.settlementNumber),
  };
}

export function readOrderDetail(value: unknown): WholesalerOrderDetail {
  const data = asRecord(unwrapApiData(value));
  if (!scalar(data.orderId) || !isTab(data.status) || !isStatus(data.orderStatus)) throw new Error(BROKEN);
  return {
    orderId: scalar(data.orderId),
    orderNumber: text(data.orderNumber) || `L-${scalar(data.orderId)}`,
    createdAt: text(data.createdAt),
    regionName: textOrNull(data.regionName),
    status: data.status,
    orderStatus: data.orderStatus,
    statusAt: text(data.statusAt),
    lines: Array.isArray(data.lines) ? data.lines.map(readLine) : [],
    history: Array.isArray(data.history) ? data.history.map(readStep).filter((step): step is OrderHistoryStep => step !== null) : [],
    entries: Array.isArray(data.entries) ? data.entries.map(readEntry) : [],
    nextSettlementDate: textOrNull(data.nextSettlementDate),
    returnWindowDays: isNumber(data.returnWindowDays) ? data.returnWindowDays : null,
  };
}

/** Taklif §2: buyurtma — holat tarixi va pul yozuvlari; boshqa optovikniki — 404 `ORDER_NOT_FOUND`. */
export async function getWholesalerOrder(id: string, signal?: AbortSignal): Promise<WholesalerOrderDetail> {
  const { data } = await httpClient.get<unknown>(`/wholesaler/orders/${encodeURIComponent(id)}`, { signal });
  return readOrderDetail(data);
}

// ── Qaytganlar (BE-61) ──────────────────────────────────────────────────────

function readSorting(value: unknown): WholesalerReturnSorting | null {
  if (!value || typeof value !== 'object') return null;
  const row = asRecord(value);
  return {
    restocked: isNumber(row.restocked) ? row.restocked : 0,
    defective: isNumber(row.defective) ? row.defective : 0,
    sortedAt: text(row.sortedAt),
    defectAct: textOrNull(row.defectAct),
    handedToWholesaler: isNumber(row.handedToWholesaler) ? row.handedToWholesaler : 0,
    returnAct: textOrNull(row.returnAct),
  };
}

function readReturn(value: unknown): WholesalerReturnRow {
  const row = asRecord(value);
  if (!scalar(row.orderId) || !oneOf<ReturnKind>(RETURN_KINDS, row.kind) || !oneOf<ReturnStage>(RETURN_STAGES, row.stage)) throw new Error(BROKEN);
  return {
    orderId: scalar(row.orderId),
    orderNumber: text(row.orderNumber) || `L-${scalar(row.orderId)}`,
    kind: row.kind,
    stage: row.stage,
    returnedAt: text(row.returnedAt),
    productId: scalar(row.productId),
    productName: text(row.productName),
    quantity: isNumber(row.quantity) ? row.quantity : 0,
    regionName: textOrNull(row.regionName),
    amount: numberOrNull(row.amount),
    sorting: readSorting(row.sorting),
  };
}

function readAct(value: unknown): WholesalerReturnAct {
  const row = asRecord(value);
  if (!scalar(row.id) || (row.status !== 'AWAITING_SIGNATURE' && row.status !== 'HANDED')) throw new Error(BROKEN);
  return {
    id: scalar(row.id),
    number: text(row.number) || scalar(row.id),
    status: row.status,
    createdAt: text(row.createdAt),
    handedAt: textOrNull(row.handedAt),
    quantity: isNumber(row.quantity) ? row.quantity : 0,
    defective: isNumber(row.defective) ? row.defective : 0,
    lotReturn: isNumber(row.lotReturn) ? row.lotReturn : 0,
    lines: isNumber(row.lines) ? row.lines : 0,
    signed: row.signed === true,
  };
}

export function readReturnsPage(value: unknown): WholesalerReturnsPage {
  const data = asRecord(unwrapApiData(value));
  if (!Array.isArray(data.items) || !isNumber(data.total) || !Array.isArray(data.acts)) throw new Error(BROKEN);
  const items = data.items.map(readReturn);
  const counts = asRecord(data.counts);
  return {
    items,
    total: data.total,
    page: isNumber(data.page) ? data.page : 1,
    limit: isNumber(data.limit) ? data.limit : items.length,
    counts: Object.fromEntries((['ALL', ...RETURN_KINDS] as const).map((key) => [key, isNumber(counts[key]) ? counts[key] : 0])) as ReturnCounts,
    acts: data.acts.map(readAct),
  };
}

/** BE-61: qaytish yo'lidagi posilkalar (tur, mahsulot, sahifa) va optovikning OT-aktlari. */
export async function getWholesalerReturns(params: WholesalerReturnParams, signal?: AbortSignal): Promise<WholesalerReturnsPage> {
  const query = {
    ...(params.kind !== 'ALL' ? { kind: params.kind } : {}),
    ...(params.productId ? { productId: params.productId } : {}),
    ...(params.page > 1 ? { page: params.page } : {}),
    ...(params.limit ? { limit: Math.min(params.limit, ORDERS_MAX_LIMIT) } : {}),
  };
  const { data } = await httpClient.get<unknown>('/wholesaler/returns', { params: query, signal });
  return readReturnsPage(data);
}
