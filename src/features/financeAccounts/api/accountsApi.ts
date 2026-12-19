import { downloadFile, type DownloadedFile } from '../../../shared/api/download';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto, readDtoPage } from '../../../shared/api/readDto';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { errorCodeOf, httpStatus } from '../../wholesalerCabinet/lib/httpStatus';
import {
  MISSING,
  type AccountsPage,
  type AccountsQuery,
  type AccountsSummary,
  type BalanceCheck,
  type ElchiAccount,
  type ElchiParcelsPage,
  type ElchiParcelsQuery,
  type EntriesPage,
  type EntryView,
  type OrderTrail,
  type Served,
} from '../model/accountTypes';

/**
 * Hisoblar API (FE-42). Backend be908a7 da hisoblar modeli bor (finance-service RPC: `finance.accounts.list`,
 * `finance.order.split`, `finance.balance-check.latest`), lekin gateway HTTP yo'li yo'q — taklif BE-62
 * (docs/api-taklif/fe-42-moliya-hisoblar.md). Yo'l yo'q bo'lsa (404 «Cannot GET») — `MISSING`: ekran blokni
 * o'rnida qoldiradi va «server hali bermaydi» deydi, soxta qator chizmaydi. Boshqa xato — odatdagi xato holati.
 */

const clean = (params: Record<string, string | number | undefined>) =>
  Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== ''));

/** 404: yo'l yo'q (taklif hali qo'shilmagan) — `MISSING`; buyurtma topilmadi (`ORDER_NOT_FOUND`) — alohida. */
export const isRouteMissing = (error: unknown) => httpStatus(error) === 404 && errorCodeOf(error) !== 'ORDER_NOT_FOUND';

async function served<T>(request: () => Promise<T>): Promise<Served<T>> {
  try {
    return await request();
  } catch (error) {
    if (isRouteMissing(error)) return MISSING;
    throw error;
  }
}

/** §1 Hisob turlari: keshdagi balanslar yig'indisi (COD_CLEARING kirmaydi). */
export function getAccountsSummary(signal?: AbortSignal): Promise<Served<AccountsSummary>> {
  return served(async () => {
    const { data } = await httpClient.get<unknown>('/admin/finance/accounts/summary', { signal });
    const summary = readDto<AccountsSummary>(data, ['asOf', 'types']);
    if (!Array.isArray(summary.types)) throw new Error('Server javobi kutilgan formatda emas');
    return summary;
  });
}

/** §2 Hisoblar ro'yxati (guruh, yozuvi bor/yo'q, qidiruv, «Mavjud» bo'yicha tartib). */
export function getAccounts(query: AccountsQuery, signal?: AbortSignal): Promise<Served<AccountsPage>> {
  return served(async () => {
    const { data } = await httpClient.get<unknown>('/admin/finance/accounts', {
      params: clean({ group: query.group, entries: query.entries, search: query.search?.trim() || undefined, sort: query.sort, page: query.page, limit: query.limit }),
      signal,
    });
    return readDtoPage<AccountsPage>(data, ['items', 'total', 'counts', 'totals'], ['id', 'type', 'hold', 'available']);
  });
}

/** §3 Hisob yozuvlari: ko'rinish holati bo'yicha (asl yozuv — teskari qilinishidan oldingi holati). */
export function getAccountEntries(id: string, query: { view: EntryView | 'ALL'; page: number; limit: number }, signal?: AbortSignal): Promise<Served<EntriesPage>> {
  return served(async () => {
    const { data } = await httpClient.get<unknown>(`/admin/finance/accounts/${encodeURIComponent(id)}/entries`, {
      params: clean({ view: query.view === 'ALL' ? undefined : query.view, page: query.page, limit: query.limit }),
      signal,
    });
    return readDtoPage<EntriesPage>(data, ['account', 'items', 'total', 'counts', 'sums'], ['id', 'amount', 'state', 'createdAt']);
  });
}

/** §4 Oxirgi kechki tekshiruv. Hali o'tmagan bo'lsa — `null` (200, `data: null`). */
export function getBalanceCheck(signal?: AbortSignal): Promise<Served<BalanceCheck | null>> {
  return served(async () => {
    const { data } = await httpClient.get<unknown>('/admin/finance/balance-check', { signal });
    if (unwrapApiData(data) === null) return null;
    return readDto<BalanceCheck>(data, ['id', 'startedAt', 'ok', 'diffAbsTotal', 'details']);
  });
}

/** §5 Buyurtma pul izi. Buyurtma yo'q — `null` (404 `ORDER_NOT_FOUND`). */
export function getOrderTrail(number: string, signal?: AbortSignal): Promise<Served<OrderTrail | null>> {
  return served(async () => {
    try {
      const { data } = await httpClient.get<unknown>(`/admin/finance/orders/${encodeURIComponent(number)}/trail`, { signal });
      return readDto<OrderTrail>(data, ['order', 'entries']);
    } catch (error) {
      if (httpStatus(error) === 404 && errorCodeOf(error) === 'ORDER_NOT_FOUND') return null;
      throw error;
    }
  });
}

/** §6 Elchi bilan hisob-kitob: Elchi'dagi pul, yoshi bo'yicha, ELCHI hisobi. */
export function getElchiAccount(signal?: AbortSignal): Promise<Served<ElchiAccount>> {
  return served(async () => {
    const { data } = await httpClient.get<unknown>('/admin/finance/elchi-account', { signal });
    return readDto<ElchiAccount>(data, ['asOf', 'atElchi', 'byAge', 'account']);
  });
}

/** §7 Elchi'dagi posilkalar (eskisi tepada). */
export function getElchiParcels(query: ElchiParcelsQuery, signal?: AbortSignal): Promise<Served<ElchiParcelsPage>> {
  return served(async () => {
    const { data } = await httpClient.get<unknown>('/admin/finance/elchi-account/parcels', {
      params: clean({ tab: query.tab === 'ALL' ? undefined : query.tab, search: query.search?.trim() || undefined, productId: query.productId, finishedOn: query.finishedOn, page: query.page, limit: query.limit }),
      signal,
    });
    return readDtoPage<ElchiParcelsPage>(data, ['items', 'total', 'counts'], ['orderId', 'kind', 'finishedAt', 'expected']);
  });
}

// ── Eksport (§8) ──

export type ExportFormat = 'csv' | 'pdf';

export function downloadAccountsExport(format: ExportFormat, day: string): Promise<DownloadedFile> {
  return downloadFile('/admin/finance/accounts/export', `hisoblar_${day}.${format}`, { params: { format } });
}

export function downloadEntriesExport(id: string, day: string): Promise<DownloadedFile> {
  return downloadFile(`/admin/finance/accounts/${encodeURIComponent(id)}/entries/export`, `yozuvlar_${id}_${day}.csv`, { params: { format: 'csv' } });
}

export function downloadElchiExport(format: ExportFormat, day: string): Promise<DownloadedFile> {
  return downloadFile('/admin/finance/elchi-account/export', `elchi_hisob_${day}.${format}`, { params: { format } });
}

/** «Oylik akt-sverka» (§8): oy bo'yicha Elchi o'tkazmalari va tizim hisobi — PDF. */
export function downloadElchiAct(month: string): Promise<DownloadedFile> {
  return downloadFile('/admin/finance/elchi-account/act', `elchi_akt_${month}.pdf`, { params: { month, format: 'pdf' } });
}

/**
 * Qaytarish muddati (kun) — haqiqiy `GET /admin/finance/settings` (`return_window_days`, BE-22). Yo'q bo'lsa — `null`:
 * izoh muddatsiz chiqadi.
 */
export async function getReturnWindowDays(signal?: AbortSignal): Promise<number | null> {
  try {
    const { data } = await httpClient.get<unknown>('/admin/finance/settings', { signal });
    const rows = unwrapApiData(data);
    if (!Array.isArray(rows)) return null;
    const row = rows.find((item): item is Record<string, unknown> => typeof item === 'object' && item !== null && (item as Record<string, unknown>).key === 'return_window_days');
    const current = row?.current;
    const value = typeof current === 'object' && current !== null ? (current as Record<string, unknown>).value : current;
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}
