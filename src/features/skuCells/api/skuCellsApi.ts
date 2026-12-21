import axios from 'axios';
import { getApiErrorStatus } from '../../../shared/api/apiError';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { httpClient } from '../../../shared/api/httpClient';
import { createIdempotencyKey } from '../../../shared/api/requestOptions';
import { asRecord, readItems, readNumber, readText, type UnknownRecord } from '../../../shared/api/responseFields';
import {
  MOVEMENT_TYPES,
  type AdjustRequestPayload,
  type BatchState,
  type CellSku,
  type MovementPage,
  type MovementParams,
  type MoveSkuPayload,
  type NewCellsPayload,
  type SkuBatch,
  type SkuRow,
  type StockMovement,
  type WarehouseCell,
} from '../model/skuCellsTypes';

/**
 * «SKU va yacheykalar» (FE-39). Real (BE-16/BE-17, omborchiga ochiq): `GET /admin/inventory/stock`,
 * `GET /admin/inventory/movements`, `GET /admin/inventory/lots`. Taklif (BE-59) — `contract/pending-endpoints.json`,
 * docs/api-taklif/fe-39-ombor-sku.md; mock — `src/mocks/handlers/warehouse.ts`. Yo'llar chaqiruvda literal
 * (`npm run contract:check`).
 */
const textOrNull = (record: UnknownRecord, key: string) => readText(record, key) || null;

/**
 * Taklif endpointi backendda hali yo'q: NestJS «Cannot GET /api/v1/…» (404) yoki 405. Ro'yxat endpointlarida har
 * 404 shunday hisoblanadi — ro'yxat «topilmadi» bo'lmaydi.
 */
export function isMissingRoute(error: unknown, anyNotFound = false): boolean {
  const status = getApiErrorStatus(error);
  if (status === 405) return true;
  if (status !== 404) return false;
  if (anyNotFound) return true;
  const data: unknown = axios.isAxiosError(error) ? error.response?.data : null;
  const message = asRecord(data).message;
  return typeof message === 'string' && /^Cannot (GET|POST|PUT|PATCH|DELETE) \//.test(message.trim());
}

/** `null` — server qiymat bermadi (taklif maydoni yo'q). */
const numberOrNull = (record: UnknownRecord, key: string) => (typeof record[key] === 'number' && Number.isFinite(record[key]) ? record[key] : null);

function readSkuRow(value: unknown): SkuRow {
  const record = asRecord(value);
  if (!readText(record, 'variantId')) throw new Error('Qoldiq qatori noto‘g‘ri formatda');
  return {
    variantId: readText(record, 'variantId'),
    productId: textOrNull(record, 'productId'),
    name: readText(record, 'productName') || readText(record, 'variantName') || readText(record, 'sku'),
    wholesalerId: textOrNull(record, 'shopId'),
    wholesalerName: textOrNull(record, 'shopName'),
    sku: textOrNull(record, 'sku'),
    barcode: textOrNull(record, 'barcode'),
    cell: textOrNull(record, 'cell'),
    onHand: readNumber(record, ['onHand']),
    reserved: readNumber(record, ['reserved']),
    available: readNumber(record, ['available']),
    blocked: readNumber(record, ['blocked']),
    defect: readNumber(record, ['defect']),
    reservedToday: readNumber(record, ['reservedToday']),
    reservedTomorrow: readNumber(record, ['reservedTomorrow']),
    categoryName: textOrNull(record, 'categoryName'),
    weightKg: numberOrNull(record, 'weightKg'),
    expiryTracked: typeof record.expiryTracked === 'boolean' ? record.expiryTracked : null,
  };
}

/** Sahifa cheklovi 100 (BE-16 `@Max(100)`); ombordagi hamma SKU — sahifalab, 20 sahifagacha (2 000 SKU). */
const STOCK_LIMIT = 100;
const STOCK_MAX_PAGES = 20;

/** Hamma SKU (HQ ombor) — skan natijasi shu ro'yxatdan darhol (TC1: karta 1 s da). */
export async function getSkuRows(signal?: AbortSignal): Promise<SkuRow[]> {
  const rows: SkuRow[] = [];
  for (let page = 1; page <= STOCK_MAX_PAGES; page += 1) {
    const { data } = await httpClient.get<unknown>('/admin/inventory/stock', { params: { page, limit: STOCK_LIMIT }, signal });
    const record = asRecord(unwrapApiData(data));
    const items = readItems(record, 'items');
    if (!items) throw new Error('Qoldiq ro‘yxati noto‘g‘ri formatda');
    rows.push(...items.map(readSkuRow));
    const totalPages = readNumber(record, ['totalPages'], 1);
    if (page >= totalPages || items.length < STOCK_LIMIT) break;
  }
  return rows;
}

function readCellSku(value: unknown): CellSku {
  const record = asRecord(value);
  return {
    variantId: readText(record, 'variantId'),
    productName: readText(record, 'productName') || readText(record, 'sku'),
    barcode: textOrNull(record, 'barcode'),
    sku: textOrNull(record, 'sku'),
    onHand: readNumber(record, ['onHand']),
  };
}

function readCell(value: unknown): WarehouseCell {
  const record = asRecord(value);
  const code = readText(record, 'code');
  if (!code) throw new Error('Yacheyka noto‘g‘ri formatda');
  return {
    code,
    createdAt: textOrNull(record, 'createdAt'),
    labelPrintedAt: textOrNull(record, 'labelPrintedAt'),
    skus: (readItems(record.skus) ?? []).map(readCellSku),
  };
}

const readCells = (data: unknown) => {
  const items = readItems(unwrapApiData(data), 'items');
  if (!items) throw new Error('Yacheykalar ro‘yxati noto‘g‘ri formatda');
  return items.map(readCell);
};

/** Taklif §2: yacheykalar ma'lumotnomasi. `null` — server hali bermaydi. */
export async function getCells(signal?: AbortSignal): Promise<WarehouseCell[] | null> {
  try {
    const { data } = await httpClient.get<unknown>('/warehouse/cells', { signal });
    return readCells(data);
  } catch (error) {
    if (isMissingRoute(error, true)) return null;
    throw error;
  }
}

/** Taklif §3: bitta yoki bir nechta yacheyka (zona, javon, qavatlar oralig'i). */
export async function createCells(payload: NewCellsPayload): Promise<WarehouseCell[]> {
  const { data } = await httpClient.post<unknown>('/warehouse/cells', payload);
  return readCells(data);
}

/** Taklif §4: manzilni tahrirlash — faqat bo'sh yacheyka. */
export async function renameCell({ code, ...payload }: { code: string; zone: string; rack: number; level: number }): Promise<WarehouseCell> {
  const { data } = await httpClient.patch<unknown>(`/warehouse/cells/${encodeURIComponent(code)}`, payload);
  return readCell(unwrapApiData(data));
}

/** Taklif §4: o'chirish — faqat bo'sh yacheyka. */
export async function deleteCell(code: string): Promise<void> {
  await httpClient.delete(`/warehouse/cells/${encodeURIComponent(code)}`);
}

/** Taklif §5: yorliq chop etildi — belgisi (sana) saqlanadi. */
export async function markCellLabels(codes: readonly string[]): Promise<WarehouseCell[]> {
  const { data } = await httpClient.post<unknown>('/warehouse/cells/labels', { codes });
  return readCells(data);
}

/** Taklif §6: SKU ni boshqa yacheykaga ko'chirish (hamma dona) — harakatlar jurnaliga yoziladi. */
export async function moveSku({ variantId, ...payload }: MoveSkuPayload): Promise<void> {
  await httpClient.post(`/warehouse/skus/${encodeURIComponent(variantId)}/move`, payload);
}

const BATCH_STATES: readonly BatchState[] = ['IN_STOCK', 'EMPTY', 'RECEIVING'];

function readBatch(value: unknown): SkuBatch {
  const record = asRecord(value);
  const quantity = readNumber(record, ['quantity']);
  return {
    batch: readText(record, 'batch') || readText(record, 'shipmentNumber'),
    receivedAt: textOrNull(record, 'receivedAt'),
    quantity,
    expiryDate: textOrNull(record, 'expiryDate'),
    sellableUntil: textOrNull(record, 'sellableUntil'),
    blocked: record.blocked === true,
    state: BATCH_STATES.find((item) => item === record.state) ?? (quantity > 0 ? 'IN_STOCK' : 'EMPTY'),
    lotId: textOrNull(record, 'lotId'),
  };
}

/** Taklif §7: SKU partiyalari (muddatli va muddatsiz). `null` — server hali bermaydi. */
export async function getSkuBatches(variantId: string, signal?: AbortSignal): Promise<SkuBatch[] | null> {
  try {
    const { data } = await httpClient.get<unknown>(`/warehouse/skus/${encodeURIComponent(variantId)}/batches`, { signal });
    const items = readItems(unwrapApiData(data), 'items');
    if (!items) throw new Error('Partiyalar noto‘g‘ri formatda');
    return items.map(readBatch);
  } catch (error) {
    if (isMissingRoute(error, true)) return null;
    throw error;
  }
}

function readMovement(value: unknown): StockMovement {
  const record = asRecord(value);
  const rawType = readText(record, 'type');
  return {
    id: readText(record, 'id'),
    type: MOVEMENT_TYPES.find((item) => item === rawType) ?? null,
    rawType,
    quantity: readNumber(record, ['quantity']),
    onHandAfter: readNumber(record, ['onHandAfter']),
    reservedAfter: readNumber(record, ['reservedAfter']),
    referenceType: textOrNull(record, 'referenceType'),
    referenceId: textOrNull(record, 'referenceId'),
    reason: textOrNull(record, 'reason'),
    actorId: textOrNull(record, 'actorId'),
    actorName: textOrNull(record, 'actorName'),
    orderId: textOrNull(record, 'orderId'),
    fromCell: textOrNull(record, 'fromCell'),
    toCell: textOrNull(record, 'toCell'),
    createdAt: readText(record, 'createdAt'),
  };
}

/** Real (BE-16): bitta SKU harakatlari, yangisi tepada; davr va tur filtri — serverda. */
export async function getMovements(params: MovementParams, signal?: AbortSignal): Promise<MovementPage> {
  const query = Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== ''));
  const { data } = await httpClient.get<unknown>('/admin/inventory/movements', { params: query, signal });
  const record = asRecord(unwrapApiData(data));
  const items = readItems(record, 'items');
  if (!items) throw new Error('Harakatlar ro‘yxati noto‘g‘ri formatda');
  return {
    items: items.map(readMovement),
    total: readNumber(record, ['total'], items.length),
    page: readNumber(record, ['page'], params.page),
    limit: readNumber(record, ['limit'], params.limit),
  };
}

/** Taklif §8: tuzatish yoki hisobdan chiqarish — omborchi so'rov yuboradi, admin tasdiqlaydi. */
export async function createAdjustRequest(payload: AdjustRequestPayload): Promise<void> {
  await httpClient.post('/warehouse/stock-adjust-requests', { ...payload, idempotencyKey: createIdempotencyKey() });
}
