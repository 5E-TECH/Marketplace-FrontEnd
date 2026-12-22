import axios from 'axios';
import { getApiErrorMessage, getApiErrorStatus } from '../../../shared/api/apiError';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { fetchFile, type FetchedFile } from '../../../shared/api/download';
import { httpClient } from '../../../shared/api/httpClient';
import { createIdempotencyKey } from '../../../shared/api/requestOptions';
import { asRecord, readItems, readNumber, readText, type UnknownRecord } from '../../../shared/api/responseFields';
import {
  MOVEMENT_TYPES,
  type AdjustRequestPayload,
  type BatchState,
  type CellCreateBody,
  type CellSku,
  type CellUpdatePayload,
  type CodeLookup,
  type MovementPage,
  type MovementParams,
  type MoveSkuPayload,
  type NewCellsPayload,
  type SkuBatch,
  type SkuCellQty,
  type SkuDetail,
  type SkuLabelSize,
  type SkuLot,
  type SkuRow,
  type StockMovement,
  type WarehouseCell,
} from '../model/skuCellsTypes';

/**
 * «SKU va yacheykalar» (FE-39). Real: BE-16/BE-17 — `GET /admin/inventory/stock`, `GET /admin/inventory/movements`;
 * BE-59 (backend 1c296dd) — kod skani `GET /warehouse/sku/{code}`, ko'chirish `POST /warehouse/sku/{variantId}/move`,
 * SKU yorlig'i PDF `GET /warehouse/sku/{variantId}/label`, yacheykalar `GET|POST /warehouse/cells`,
 * `PATCH /warehouse/cells/{id}`, yorliq o'lchami `GET /warehouse/settings/sku-label`. Taklif (hali backendda yo'q) —
 * `contract/pending-endpoints.json`, docs/api-taklif/fe-39-ombor-sku.md: yorliq belgisi, SKU partiyalari, tuzatish
 * so'rovi. Mock — `src/mocks/handlers/skuCells.ts`. Yo'llar chaqiruvda literal (`npm run contract:check`).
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

/** Backend `errorCode` (BE-59 kodlari umumiy ro'yxatda yo'q: `CODE_NOT_FOUND`, `AMBIGUOUS_CODE`, `CELL_EXISTS` …). */
export function serverErrorCode(error: unknown): string | null {
  const data: unknown = axios.isAxiosError(error) ? error.response?.data : null;
  const code = asRecord(data).errorCode;
  return typeof code === 'string' ? code : null;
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

/** BE-59 `WarehouseCellView` (+ taklif §5 `labelPrintedAt`). SKU lar — alohida (qoldiq yoki yacheyka skani). */
function readCell(value: unknown, skus: CellSku[] = []): WarehouseCell {
  const record = asRecord(value);
  const code = readText(record, 'code');
  if (!code) throw new Error('Yacheyka noto‘g‘ri formatda');
  return {
    id: textOrNull(record, 'id'),
    code,
    zone: textOrNull(record, 'zone'),
    isActive: record.isActive !== false,
    quantity: readNumber(record, ['quantity']),
    skuCount: readNumber(record, ['skuCount']),
    createdAt: textOrNull(record, 'createdAt'),
    labelPrintedAt: textOrNull(record, 'labelPrintedAt'),
    skus,
  };
}

/** Sahifa cheklovi 200 (BE-59 `@Max(200)`); hamma yacheyka — sahifalab, 20 sahifagacha (4 000 yacheyka). */
const CELLS_LIMIT = 200;
const CELLS_MAX_PAGES = 20;

/**
 * BE-59 yacheykalar ma'lumotnomasi (kod tartibida, jami dona va SKU soni). `labels` — javobda taklif §5 `labelPrintedAt`
 * maydoni bormi. `null` — server bermaydi (eski backend, 404).
 */
export async function getCells(signal?: AbortSignal): Promise<{ items: WarehouseCell[]; labels: boolean } | null> {
  try {
    const items: WarehouseCell[] = [];
    let labels = false;
    for (let page = 1; page <= CELLS_MAX_PAGES; page += 1) {
      const { data } = await httpClient.get<unknown>('/warehouse/cells', { params: { page, limit: CELLS_LIMIT }, signal });
      const record = asRecord(unwrapApiData(data));
      const rows = readItems(record, 'items');
      if (!rows) throw new Error('Yacheykalar ro‘yxati noto‘g‘ri formatda');
      labels ||= rows.some((row) => 'labelPrintedAt' in asRecord(row));
      items.push(...rows.map((row) => readCell(row)));
      if (items.length >= readNumber(record, ['total'], items.length) || rows.length < CELLS_LIMIT) break;
    }
    return { items, labels };
  } catch (error) {
    if (isMissingRoute(error, true)) return null;
    throw error;
  }
}

/** BE-59: har manzil — alohida `POST /warehouse/cells {code, zone}`; takror kod — 409 `CELL_EXISTS` (to'xtaydi). */
export async function createCells({ zone, codes }: NewCellsPayload): Promise<WarehouseCell[]> {
  const created: WarehouseCell[] = [];
  for (const code of codes) {
    const body: CellCreateBody = { code, zone };
    const { data } = await httpClient.post<unknown>('/warehouse/cells', body);
    created.push(readCell(unwrapApiData(data)));
  }
  return created;
}

/** BE-59: kod, zona yoki faollik (o'chirish o'rniga `isActive: false`). Kod o'zgarsa — SKU asosiy yacheykasi ham. */
export async function updateCell({ id, ...payload }: CellUpdatePayload): Promise<WarehouseCell> {
  const body = Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== undefined));
  const { data } = await httpClient.patch<unknown>(`/warehouse/cells/${encodeURIComponent(id)}`, body);
  return readCell(unwrapApiData(data));
}

/** Taklif §5: yorliq chop etildi — belgisi (sana) saqlanadi. */
export async function markCellLabels(codes: readonly string[]): Promise<void> {
  await httpClient.post<unknown>('/warehouse/cells/labels', { codes });
}

function readLot(value: unknown): SkuLot {
  const record = asRecord(value);
  return {
    id: readText(record, 'id'),
    batch: textOrNull(record, 'batch'),
    expiryDate: readText(record, 'expiryDate'),
    sellableUntil: readText(record, 'sellableUntil'),
    quantity: readNumber(record, ['quantity']),
    cell: textOrNull(record, 'cell'),
    blocked: record.blocked === true,
  };
}

function readPlacement(value: unknown): SkuCellQty {
  const record = asRecord(value);
  return { code: readText(record, 'code'), zone: textOrNull(record, 'zone'), quantity: readNumber(record, ['quantity']), primary: record.primary === true };
}

/** BE-59 `WarehouseSkuView`. */
export function readSkuDetail(value: unknown): SkuDetail {
  const record = asRecord(value);
  const variantId = readText(record, 'variantId');
  if (!variantId) throw new Error('SKU noto‘g‘ri formatda');
  return {
    variantId,
    productId: textOrNull(record, 'productId'),
    name: readText(record, 'productName') || readText(record, 'variantName') || readText(record, 'sku'),
    sku: textOrNull(record, 'sku'),
    barcode: textOrNull(record, 'barcode'),
    scanCode: textOrNull(record, 'scanCode'),
    onHand: readNumber(record, ['onHand']),
    reserved: readNumber(record, ['reserved']),
    blocked: readNumber(record, ['blocked']),
    available: readNumber(record, ['available']),
    cell: textOrNull(record, 'cell'),
    cells: (readItems(record.cells) ?? []).map(readPlacement).filter((cell) => cell.code),
    lots: (readItems(record.lots) ?? []).map(readLot),
  };
}

/** Yacheyka skanidagi tovar (`WarehouseCellItem`): shu yacheykadagi dona va partiyalar. */
function readCellItem(value: unknown): CellSku {
  const record = asRecord(value);
  return {
    variantId: readText(record, 'variantId'),
    productName: readText(record, 'productName') || readText(record, 'sku'),
    barcode: textOrNull(record, 'barcode'),
    sku: textOrNull(record, 'sku'),
    onHand: readNumber(record, ['quantity']),
    batches: (readItems(record.lots) ?? []).map(readLot).filter((lot) => lot.quantity > 0 && lot.batch).map((lot) => lot.batch ?? ''),
  };
}

export function readLookup(value: unknown, code: string): CodeLookup {
  const record = asRecord(value);
  if (record.type === 'SKU') return { kind: 'sku', code, sku: readSkuDetail(record.sku) };
  if (record.type === 'CELL') return { kind: 'cell', code, cell: readCell(record.cell, (readItems(record.items) ?? []).map(readCellItem)) };
  throw new Error('Kod skani javobi noto‘g‘ri formatda');
}

/**
 * BE-59 kod skani: `type` berilmasa — avval yacheyka, keyin SKU yoki shtrix-kod (aniq moslik). 404 `CODE_NOT_FOUND` —
 * noma'lum kod; 409 `AMBIGUOUS_CODE` — shtrix-kod bir nechta tovarda. `null` — server bermaydi (eski backend).
 */
export async function lookupCode(code: string, type?: 'sku' | 'cell', signal?: AbortSignal): Promise<CodeLookup | null> {
  try {
    const { data } = await httpClient.get<unknown>(`/warehouse/sku/${encodeURIComponent(code)}`, { params: type ? { type } : undefined, signal });
    return readLookup(unwrapApiData(data), code);
  } catch (error) {
    const errorCode = serverErrorCode(error);
    if (errorCode === 'CODE_NOT_FOUND') return { kind: 'unknown', code };
    if (errorCode === 'AMBIGUOUS_CODE') return { kind: 'ambiguous', code, message: getApiErrorMessage(error) };
    if (isMissingRoute(error)) return null;
    throw error;
  }
}

/** BE-59: yacheykadan yacheykaga (qoldiq o'zgarmaydi, jurnalda `TRANSFER`). Javob — SKU ning yangi holati. */
export async function moveSku({ variantId, ...payload }: MoveSkuPayload): Promise<SkuDetail> {
  const { data } = await httpClient.post<unknown>(`/warehouse/sku/${encodeURIComponent(variantId)}/move`, payload);
  return readSkuDetail(unwrapApiData(data));
}

/** BE-59: SKU yorlig'i o'lchami (mm, sukut 100 × 60). */
export async function getSkuLabelSize(signal?: AbortSignal): Promise<SkuLabelSize> {
  const { data } = await httpClient.get<unknown>('/warehouse/settings/sku-label', { signal });
  const record = asRecord(unwrapApiData(data));
  return { widthMm: readNumber(record, ['widthMm'], 100), heightMm: readNumber(record, ['heightMm'], 60) };
}

/** BE-59: termo yorliq PDF (Code128 — yig'ish skaneri taniydigan kod), har nusxa — alohida bet. */
export function fetchSkuLabel(variantId: string, options: { copies: number; cell?: string | null; fileName: string }): Promise<FetchedFile> {
  const params = { copies: options.copies, ...(options.cell ? { cell: options.cell } : {}) };
  return fetchFile(`/warehouse/sku/${encodeURIComponent(variantId)}/label`, options.fileName, { params });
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
