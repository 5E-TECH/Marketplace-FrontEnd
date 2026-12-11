import { downloadFile, fetchFile, type DownloadedFile, type FetchedFile } from '../../../shared/api/download';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { asRecord } from '../../../shared/api/responseFields';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import type { CabinetSettlement, CabinetSettlementAct } from '../model/cabinetTypes';
import {
  MONEY_STATES,
  MONEY_TABS,
  type MoneyMovement,
  type MoneyMovementOrder,
  type MoneyMovementPage,
  type MoneyMovementParams,
  type MoneyReversal,
  type MoneyState,
  type MoneyTab,
} from '../model/paymentTypes';

/**
 * «To'lovlar va aktlar» API si (FE-24). Akt-sverka, qabul va e'tiroz — BE-33/BE-46 (`/wholesaler/settlements/*`,
 * `wholesaler-settlements.controller.ts`). Pul harakatlari jurnali — taklif §1 (docs/api-taklif/fe-24-optovik-tolovlar.md).
 */

const ACT_KEYS = ['settlement', 'acceptedAt', 'disputes'] as const;
const SETTLEMENT_PAGE = 100;

/** Hamma aktlar (yangisi tepada) — tab soni, «Bank o'tkazmalari» va panel kartasi bitta ro'yxatdan. */
export async function getAllCabinetSettlements(signal?: AbortSignal): Promise<CabinetSettlement[]> {
  const items: CabinetSettlement[] = [];
  for (let page = 1; page <= 50; page += 1) {
    const { data } = await httpClient.get<unknown>('/wholesaler/settlements', { params: { page, limit: SETTLEMENT_PAGE }, signal });
    const chunk = readDto<{ items: CabinetSettlement[]; total: number }>(data, ['items', 'total']);
    items.push(...chunk.items);
    if (!chunk.items.length || items.length >= chunk.total) break;
  }
  return items;
}

/** Aktni qabul qilish: bir marta; ochiq e'tiroz yoki VOID — 409. */
export async function acceptCabinetSettlement(id: string): Promise<CabinetSettlementAct> {
  const { data } = await httpClient.post<unknown>(`/wholesaler/settlements/${encodeURIComponent(id)}/accept`, {}, { timeout: REQUEST_TIMEOUT.action });
  return readDto<CabinetSettlementAct>(data, ACT_KEYS);
}

/** E'tiroz (3–2000 belgi): moliyaga boradi — `admin/finance/act-responses`; javobi shu aktda ko'rinadi. */
export async function disputeCabinetSettlement({ id, comment }: { id: string; comment: string }): Promise<CabinetSettlementAct> {
  const { data } = await httpClient.post<unknown>(`/wholesaler/settlements/${encodeURIComponent(id)}/dispute`, { comment }, { timeout: REQUEST_TIMEOUT.action });
  return readDto<CabinetSettlementAct>(data, ACT_KEYS);
}

/** Akt-sverka PDF (backend `labelPdf`): nom serverdan — `akt-sverka_<raqam>_<davr oxiri>.pdf`. */
export function fetchSettlementActPdf(settlement: Pick<CabinetSettlement, 'id' | 'number' | 'periodEnd'>): Promise<FetchedFile> {
  return fetchFile(`/wholesaler/settlements/${encodeURIComponent(settlement.id)}/act.pdf`, `akt-sverka_${settlement.number}_${settlement.periodEnd}.pdf`);
}

// ── Taklif §1: pul harakatlari ──────────────────────────────────────────────

const text = (value: unknown) => (typeof value === 'string' ? value : '');
const textOrNull = (value: unknown) => (typeof value === 'string' && value ? value : null);
const scalar = (value: unknown) => (typeof value === 'string' || typeof value === 'number' ? String(value) : '');
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isState = (value: unknown): value is MoneyState => (MONEY_STATES as readonly unknown[]).includes(value);

const BROKEN = 'Pul harakatlari javobi kutilgan formatda emas';

function readOrder(value: unknown): MoneyMovementOrder {
  const row = asRecord(value);
  if (!scalar(row.orderId) || !isNumber(row.amount)) throw new Error(BROKEN);
  return { orderId: scalar(row.orderId), orderNumber: text(row.orderNumber) || `L-${scalar(row.orderId)}`, deliveredAt: text(row.deliveredAt), amount: row.amount };
}

function readReversal(value: unknown): MoneyReversal | null {
  if (value === null || value === undefined) return null;
  const row = asRecord(value);
  return {
    orderNumber: text(row.orderNumber),
    deliveredAt: text(row.deliveredAt),
    stateBefore: isState(row.stateBefore) ? row.stateBefore : 'PAYABLE',
    elchiPaidAt: textOrNull(row.elchiPaidAt),
    reversedAt: text(row.reversedAt),
    inSettlement: row.inSettlement === true,
  };
}

function readMovement(value: unknown): MoneyMovement {
  const row = asRecord(value);
  if (!scalar(row.id) || !isState(row.state) || !isNumber(row.quantity) || !isNumber(row.amount) || typeof row.day !== 'string') throw new Error(BROKEN);
  return {
    id: scalar(row.id),
    day: row.day,
    productId: scalar(row.productId),
    productName: text(row.productName),
    state: row.state,
    quantity: row.quantity,
    unitPrice: isNumber(row.unitPrice) ? row.unitPrice : 0,
    amount: row.amount,
    entries: isNumber(row.entries) ? row.entries : Math.abs(row.quantity),
    elchiPaidAt: textOrNull(row.elchiPaidAt),
    reconciliation: row.reconciliation === 'MATCHED' || row.reconciliation === 'MISMATCH' ? row.reconciliation : null,
    settlementNumber: textOrNull(row.settlementNumber),
    orders: Array.isArray(row.orders) ? row.orders.map(readOrder) : [],
    reversal: readReversal(row.reversal),
  };
}

export function readMovementPage(value: unknown): MoneyMovementPage {
  const data = asRecord(unwrapApiData(value));
  if (!Array.isArray(data.items) || !isNumber(data.total)) throw new Error(BROKEN);
  const items = data.items.map(readMovement);
  const counts = asRecord(data.counts);
  return {
    items,
    total: data.total,
    page: isNumber(data.page) ? data.page : 1,
    limit: isNumber(data.limit) ? data.limit : items.length,
    entries: isNumber(data.entries) ? data.entries : items.reduce((sum, item) => sum + item.entries, 0),
    amount: isNumber(data.amount) ? data.amount : items.reduce((sum, item) => sum + item.amount, 0),
    counts: Object.fromEntries(MONEY_TABS.map((key) => [key, isNumber(counts[key]) ? counts[key] : 0])) as Record<MoneyTab, number>,
  };
}

/** Bo'sh filtrlar yuborilmaydi; holat «Hammasi» — `state` siz. */
function movementQuery(params: Partial<MoneyMovementParams>) {
  return {
    ...(params.state && params.state !== 'ALL' ? { state: params.state } : {}),
    ...(params.search?.trim() ? { search: params.search.trim() } : {}),
    ...(params.from ? { from: params.from } : {}),
    ...(params.to ? { to: params.to } : {}),
    ...(params.productId ? { productId: params.productId } : {}),
    ...(params.page ? { page: params.page } : {}),
    ...(params.limit ? { limit: params.limit } : {}),
  };
}

export async function getMoneyMovements(params: MoneyMovementParams, signal?: AbortSignal): Promise<MoneyMovementPage> {
  const { data } = await httpClient.get<unknown>('/wholesaler/money/movements', { params: movementQuery(params), signal });
  return readMovementPage(data);
}

/** CSV: har yozuv alohida qatorda, buyurtma raqami bilan (sahifalashsiz — joriy filtr). */
export function downloadMoneyMovementsCsv(params: Omit<MoneyMovementParams, 'page' | 'limit'>, fallbackName: string): Promise<DownloadedFile> {
  return downloadFile('/wholesaler/money/movements/export', fallbackName, { params: movementQuery(params) });
}
