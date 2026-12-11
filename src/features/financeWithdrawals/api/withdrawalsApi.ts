import axios from 'axios';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { httpClient } from '../../../shared/api/httpClient';
import { withOptionalParams } from '../../../shared/api/optionalParams';
import { readDto } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import {
  WITHDRAWAL_STATUSES,
  type PayoutResult,
  type Withdrawal,
  type WithdrawalCounts,
  type WithdrawalFilters,
  type WithdrawalPage,
  type WithdrawalQuery,
} from '../model/withdrawalTypes';

/**
 * Pul yechish so'rovlari (BE-32, `admin/finance/withdrawals`): ro'yxat — ADMIN, FINANCE, SUPERADMIN; tasdiq, rad,
 * «To‘landi» va natija — FINANCE, SUPERADMIN. Taklif (docs/api-taklif/fe-20-moliya-yechish.md): qidiruv va davr
 * filtrlari (§3), «To‘lov o‘tmadi» qo'lda (§4).
 */

/** Backend ro'yxat chegarasi (`limit ≤ 100`). */
export const PAGE_MAX = 100;
const OPTIONAL = ['search', 'from', 'to'] as const;

type Params = Record<string, string | number | boolean | undefined>;
type RawPage = Omit<WithdrawalPage, 'dropped'>;

async function fetchPage(params: Params, signal?: AbortSignal): Promise<RawPage> {
  const { data } = await httpClient.get<unknown>('/admin/finance/withdrawals', { params, signal });
  return readDto<RawPage>(data, ['items', 'total']);
}

/**
 * Ro'yxat. Backend taklif filtrini (`search`, `from`, `to`) rad etsa — eng yangi 100 ta so'rov qaytadi va `dropped`
 * da qaysi filtr qo'llanmagani: sahifa ularni shu 100 ta ichida o'zi filtrlaydi.
 */
export async function getWithdrawals(query: WithdrawalQuery, signal?: AbortSignal): Promise<WithdrawalPage> {
  const params: Params = {
    page: query.page,
    limit: query.limit,
    status: query.status,
    affiliateId: query.affiliateId,
    search: query.search?.trim() || undefined,
    from: query.from,
    to: query.to,
  };
  const { data, dropped } = await withOptionalParams(
    (sent) => fetchPage(OPTIONAL.some((key) => key in sent) || !hasFilters(query) ? sent : { ...sent, page: 1, limit: PAGE_MAX }, signal),
    params,
    OPTIONAL,
  );
  return { ...data, dropped };
}

const hasFilters = (filters: WithdrawalFilters) => Boolean(filters.search?.trim() || filters.from || filters.to);

/**
 * Tab sonlari: har holat bo'yicha `limit=1` so'rovining `total` i. Filtr backendda yo'q bo'lsa (`sample`) — sonlarni
 * sahifa eng yangi 100 ta so'rovdan o'zi sanaydi.
 */
export async function getWithdrawalCounts(filters: WithdrawalFilters, signal?: AbortSignal): Promise<{ counts: WithdrawalCounts; sample: Withdrawal[] | null }> {
  const all = await getWithdrawals({ ...filters, page: 1, limit: 1 }, signal);
  if (all.dropped.length) return { counts: emptyCounts(), sample: all.items };
  const totals = await Promise.all(WITHDRAWAL_STATUSES.map((status) => getWithdrawals({ ...filters, status, page: 1, limit: 1 }, signal)));
  const counts = emptyCounts();
  counts.ALL = all.total;
  WITHDRAWAL_STATUSES.forEach((status, index) => { counts[status] = totals[index].total; });
  return { counts, sample: null };
}

export function emptyCounts(): WithdrawalCounts {
  return { ALL: 0, REQUESTED: 0, APPROVED: 0, PAYING: 0, PAID: 0, REJECTED: 0, FAILED: 0 };
}

/** Bitta so'rov: backendda `GET withdrawals/{id}` yo'q — ro'yxat sahifalaridan topiladi (telefon tafsiloti). */
export async function findWithdrawal(id: string, signal?: AbortSignal): Promise<Withdrawal | null> {
  for (let page = 1; page <= 5; page += 1) {
    const result = await fetchPage({ page, limit: PAGE_MAX }, signal);
    const found = result.items.find((item) => String(item.id) === id);
    if (found) return found;
    if (page * PAGE_MAX >= result.total) break;
  }
  return null;
}

const action = { timeout: REQUEST_TIMEOUT.action };
const readWithdrawal = (data: unknown) => readDto<Withdrawal>(data, ['id', 'status', 'approvals']);

/**
 * Tasdiq. 5 mln dan katta so'rov ikki xil xodim tasdig'idan keyin «Tasdiqlandi»; xatolar: 409 INVALID_STATE (holat
 * yoki «siz tasdiqlagansiz»), 409 NAME_CHANGED, 400 BUSINESS_RULE_VIOLATION (JShShIR tasdiqlanmagan).
 */
export async function approveWithdrawal(id: string): Promise<Withdrawal> {
  const { data } = await httpClient.post<unknown>(`/admin/finance/withdrawals/${encodeURIComponent(id)}/approve`, undefined, action);
  return readWithdrawal(data);
}

export async function rejectWithdrawal({ id, reason }: { id: string; reason: string }): Promise<Withdrawal> {
  const { data } = await httpClient.post<unknown>(`/admin/finance/withdrawals/${encodeURIComponent(id)}/reject`, { reason: reason.trim() }, action);
  return readWithdrawal(data);
}

/** «To‘landi» (qo'lda). Takror bosilsa — o'sha natija; JShShIR yo'q — 400; balans yetmasa yoki avtomatik — 409. */
export async function markWithdrawalPaid(id: string): Promise<Withdrawal> {
  const { data } = await httpClient.post<unknown>(`/admin/finance/withdrawals/${encodeURIComponent(id)}/paid`, undefined, action);
  return readWithdrawal(data);
}

/** Kartaga yuborilgan (`PAYING`) so'rov natijasi: provayder kabinetida tekshirib, izoh bilan. */
export async function setPayoutResult({ id, result, note }: { id: string; result: PayoutResult; note: string }): Promise<Withdrawal> {
  const { data } = await httpClient.post<unknown>(`/admin/finance/withdrawals/${encodeURIComponent(id)}/payout-result`, { result, note: note.trim() }, action);
  return readWithdrawal(data);
}

/** Taklif §4: qo'lda to'lanadigan tasdiqlangan so'rov — bank pulni qaytardi («To‘lov o‘tmadi»). */
export async function markWithdrawalFailed({ id, reason }: { id: string; reason: string }): Promise<Withdrawal> {
  const { data } = await httpClient.post<unknown>(`/admin/finance/withdrawals/${encodeURIComponent(id)}/failed`, { reason: reason.trim() }, action);
  return readWithdrawal(data);
}

/** Eng kam so'rov (`withdrawal_min`, BE-32): «Kamida 50 000 so‘m». O'qib bo'lmasa — `null` (sahifa 50 000 deb oladi). */
export async function getWithdrawalMin(signal?: AbortSignal): Promise<number | null> {
  try {
    const { data } = await httpClient.get<unknown>('/admin/finance/settings', { signal });
    const rows = unwrapApiData(data);
    if (!Array.isArray(rows)) return null;
    const row = rows.find((item): item is { current?: { value?: unknown } } => typeof item === 'object' && item !== null && (item as { key?: unknown }).key === 'withdrawal_min');
    const value = row?.current?.value;
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response && error.response.status < 500) return null;
    throw error;
  }
}

/** Server xato kodi (umumiy ro'yxatda yo'q kodlar ham: `NAME_CHANGED`). */
export function rawErrorCode(error: unknown): string | null {
  if (!axios.isAxiosError(error)) return null;
  const data: unknown = error.response?.data;
  const code = typeof data === 'object' && data !== null ? (data as { errorCode?: unknown }).errorCode : null;
  return typeof code === 'string' ? code : null;
}
