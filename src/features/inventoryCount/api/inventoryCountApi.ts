import { unwrapApiData } from '../../../shared/api/apiResponse';
import { downloadFile, type DownloadedFile } from '../../../shared/api/download';
import { httpClient } from '../../../shared/api/httpClient';
import { asRecord, readItems, readNumber, readText, type UnknownRecord } from '../../../shared/api/responseFields';
import { isMissingRoute } from '../../skuCells/api/skuCellsApi';
import { adjustKey, adjustReason } from '../lib/countAdjust';
import { correctionOf, summarize } from '../lib/countDifference';
import {
  COUNT_STATUSES,
  COUNT_TYPES,
  type ApproveResult,
  type CountLine,
  type CountLineResult,
  type CountListParams,
  type CountPage,
  type CountPerson,
  type CountStatus,
  type CountStatusCounts,
  type CountSummary,
  type CountType,
  type CreateCountPayload,
  type InventoryCount,
  type Maybe,
} from '../model/inventoryCountTypes';

/**
 * Inventarizatsiya (FE-75, OMB-7) — taklif, backendda hali yo‘q (docs/api-taklif/fe-75-inventarizatsiya.md,
 * `contract/pending-endpoints.json`): `GET|POST /admin/inventory/counts`, `GET /admin/inventory/counts/{id}`,
 * `POST …/{id}/start|scans|finish|approve|cancel`, `PUT …/{id}/lines/{variantId}`, `GET …/{id}/result.pdf`.
 * Real (BE-16): `POST /admin/inventory/adjust` — tasdiq yo‘li yo‘q bo‘lsa qoldiq shu bilan tuzatiladi (§6).
 * Yo‘l yo‘q (NestJS 404 «Cannot …») — `{ available: false }`: sahifa soxta ma'lumotsiz «server hali bermaydi» ko‘rsatadi.
 * Mock — `src/mocks/handlers/inventoryCounts.ts`. Yo‘llar chaqiruvda literal (`npm run contract:check`).
 */
const textOrNull = (record: UnknownRecord, key: string) => readText(record, key) || null;
const numberOrNull = (record: UnknownRecord, key: string) => (typeof record[key] === 'number' && Number.isFinite(record[key]) ? record[key] : null);
const oneOf = <T extends string>(list: readonly T[], value: unknown, fallback: T): T => (list.includes(value as T) ? value as T : fallback);

function readPerson(value: unknown): CountPerson | null {
  if (value === null || value === undefined) return null;
  const record = asRecord(value);
  const person = { id: textOrNull(record, 'id'), name: textOrNull(record, 'name') };
  return person.id || person.name ? person : null;
}

function readLine(value: unknown): CountLine {
  const record = asRecord(value);
  const variantId = readText(record, 'variantId');
  if (!variantId) throw new Error('Inventarizatsiya qatori noto‘g‘ri formatda');
  return {
    variantId,
    productName: readText(record, 'productName') || readText(record, 'sku') || `#${variantId}`,
    sku: textOrNull(record, 'sku'),
    barcode: textOrNull(record, 'barcode'),
    cell: textOrNull(record, 'cell'),
    wholesalerId: textOrNull(record, 'wholesalerId'),
    wholesalerName: textOrNull(record, 'wholesalerName'),
    expected: numberOrNull(record, 'expected'),
    counted: numberOrNull(record, 'counted'),
    countedAt: textOrNull(record, 'countedAt'),
    adjustedAt: textOrNull(record, 'adjustedAt'),
  };
}

/** Server yig‘indisi; yo‘q bo‘lsa (yoki qatorlar bor) — qatorlardan shu qoida bilan. */
function readSummary(value: unknown, lines: CountLine[]): CountSummary {
  if (lines.length) return summarize(lines);
  const record = asRecord(value);
  return {
    lines: readNumber(record, ['lines']),
    counted: readNumber(record, ['counted']),
    differenceLines: readNumber(record, ['differenceLines']),
    overLines: readNumber(record, ['overLines']),
    expectedTotal: readNumber(record, ['expectedTotal']),
    countedTotal: readNumber(record, ['countedTotal']),
    absDifference: readNumber(record, ['absDifference']),
    netDifference: readNumber(record, ['netDifference']),
    percent: numberOrNull(record, 'percent'),
    overThreshold: record.overThreshold === true,
  };
}

export function readCount(value: unknown): InventoryCount {
  const record = asRecord(unwrapApiData(value));
  const id = readText(record, 'id');
  if (!id) throw new Error('Inventarizatsiya noto‘g‘ri formatda');
  const lines = (readItems(record, 'lines') ?? []).map(readLine);
  return {
    id,
    number: readText(record, 'number') || `#${id}`,
    type: oneOf<CountType>(COUNT_TYPES, record.type, 'SAMPLE'),
    status: oneOf<CountStatus>(COUNT_STATUSES, record.status, 'PLANNED'),
    source: record.source === 'MANUAL' ? 'MANUAL' : 'SCHEDULE',
    plannedFor: readText(record, 'plannedFor'),
    note: textOrNull(record, 'note'),
    createdAt: textOrNull(record, 'createdAt'),
    createdBy: readPerson(record.createdBy),
    startedAt: textOrNull(record, 'startedAt'),
    startedBy: readPerson(record.startedBy),
    finishedAt: textOrNull(record, 'finishedAt'),
    finishedBy: readPerson(record.finishedBy),
    approvedAt: textOrNull(record, 'approvedAt'),
    approvedBy: readPerson(record.approvedBy),
    approvalComment: textOrNull(record, 'approvalComment'),
    cancelledAt: textOrNull(record, 'cancelledAt'),
    cancelReason: textOrNull(record, 'cancelReason'),
    summary: readSummary(record.summary, lines),
    lines,
  };
}

function readCounts(value: unknown): CountStatusCounts | null {
  const record = asRecord(value);
  if (!Object.keys(record).length) return null;
  return {
    PLANNED: readNumber(record, ['PLANNED']),
    COUNTING: readNumber(record, ['COUNTING']),
    REVIEW: readNumber(record, ['REVIEW']),
    COMPLETED: readNumber(record, ['COMPLETED']),
    CANCELLED: readNumber(record, ['CANCELLED']),
    OVER_THRESHOLD: readNumber(record, ['OVER_THRESHOLD']),
  };
}

async function optional<T>(load: () => Promise<T>): Promise<Maybe<T>> {
  try {
    return { available: true, data: await load() };
  } catch (error) {
    if (isMissingRoute(error)) return { available: false };
    throw error;
  }
}

/** Vazifalar ro‘yxati (ADMIN, WAREHOUSE, SUPERADMIN): yangisi oldin; `counts` — holatlar soni (chiplar). */
export function getCounts(params: CountListParams, signal?: AbortSignal): Promise<Maybe<CountPage>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/admin/inventory/counts', { params, signal });
    const record = asRecord(unwrapApiData(data));
    const items = readItems(record, 'items');
    if (!items) throw new Error('Inventarizatsiya ro‘yxati noto‘g‘ri formatda');
    const total = readNumber(record, ['total'], items.length);
    return {
      items: items.map(readCount),
      total,
      page: readNumber(record, ['page'], params.page),
      limit: readNumber(record, ['limit'], params.limit),
      totalPages: readNumber(record, ['totalPages'], Math.max(1, Math.ceil(total / params.limit))),
      counts: readCounts(record.counts),
    };
  });
}

/** Vazifa kartasi — hamma qator bilan. Biznes 404 (`COUNT_NOT_FOUND`) — xato, yo‘l yo‘q — `available: false`. */
export function getCount(id: string, signal?: AbortSignal): Promise<Maybe<InventoryCount>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>(`/admin/inventory/counts/${encodeURIComponent(id)}`, { signal });
    return readCount(data);
  });
}

/** Admin yangi vazifa ochadi (jadvaldan tashqari): to‘liq yoki tanlab (SKU ni server tanlaydi). */
export async function createCount(payload: CreateCountPayload): Promise<InventoryCount> {
  const { data } = await httpClient.post<unknown>('/admin/inventory/counts', payload);
  return readCount(data);
}

/** Omborchi: «Sanashni boshlash» (PLANNED → COUNTING). */
export async function startCount(id: string): Promise<InventoryCount> {
  const { data } = await httpClient.post<unknown>(`/admin/inventory/counts/${encodeURIComponent(id)}/start`);
  return readCount(data);
}

function readLineResult(value: unknown): CountLineResult {
  const record = asRecord(unwrapApiData(value));
  const progress = asRecord(record.progress);
  return { line: readLine(record.line), progress: { lines: readNumber(progress, ['lines']), counted: readNumber(progress, ['counted']) } };
}

/** Skan: shtrix-kod yoki SKU, har skan — +1 (yoki `quantity`). */
export async function scanCount(id: string, code: string): Promise<CountLineResult> {
  const { data } = await httpClient.post<unknown>(`/admin/inventory/counts/${encodeURIComponent(id)}/scans`, { code });
  return readLineResult(data);
}

/** Qo‘lda kiritilgan son (quti, «0 — topilmadi»): qator soni shu bilan almashtiriladi. */
export async function setCountLine(id: string, variantId: string, counted: number): Promise<CountLineResult> {
  const { data } = await httpClient.put<unknown>(`/admin/inventory/counts/${encodeURIComponent(id)}/lines/${encodeURIComponent(variantId)}`, { counted });
  return readLineResult(data);
}

/** «Sanashni yakunlash»: farq bor — REVIEW (admin tasdig‘i), farqsiz — COMPLETED. */
export async function finishCount(id: string): Promise<InventoryCount> {
  const { data } = await httpClient.post<unknown>(`/admin/inventory/counts/${encodeURIComponent(id)}/finish`);
  return readCount(data);
}

export async function cancelCount(id: string, reason: string): Promise<InventoryCount> {
  const { data } = await httpClient.post<unknown>(`/admin/inventory/counts/${encodeURIComponent(id)}/cancel`, { reason });
  return readCount(data);
}

/**
 * «Farqni tasdiqlash» (ADMIN, SUPERADMIN). Taklif yo‘li bor — server o‘zi bitta tranzaksiyada qoldiqni tuzatadi
 * (§5). Yo‘l yo‘q (404 «Cannot POST») — farqi bor har qator real BE-16 `POST /admin/inventory/adjust` bilan
 * (`delta` = sanaldi − tizimda, barqaror `idempotencyKey`) tuzatiladi; vazifa holatini server hali saqlamaydi.
 */
export async function approveCount(count: InventoryCount, comment: string): Promise<ApproveResult> {
  try {
    const { data } = await httpClient.post<unknown>(`/admin/inventory/counts/${encodeURIComponent(count.id)}/approve`, { comment });
    return { mode: 'server', count: readCount(data) };
  } catch (error) {
    if (!isMissingRoute(error)) throw error;
  }
  const adjusted: { variantId: string; delta: number; onHand: number }[] = [];
  for (const line of count.lines) {
    const correction = correctionOf(line);
    if (!correction) continue;
    const { data } = await httpClient.post<unknown>('/admin/inventory/adjust', {
      variantId: line.variantId,
      delta: correction.delta,
      reason: adjustReason(count, line, comment),
      idempotencyKey: adjustKey(count.id, line.variantId),
    });
    const result = asRecord(unwrapApiData(data));
    adjusted.push({ variantId: line.variantId, delta: correction.delta, onHand: readNumber(result, ['onHand'], correction.to) });
  }
  return { mode: 'adjusted', adjusted };
}

/** «Inventarizatsiya natijasi» PDF (hujjat №286) — server tuzadi; frontend faqat yuklab oladi. */
export function downloadCountResult(count: Pick<InventoryCount, 'id' | 'number'>): Promise<DownloadedFile> {
  return downloadFile(`/admin/inventory/counts/${encodeURIComponent(count.id)}/result.pdf`, `inventarizatsiya-${count.number}.pdf`);
}
