import { downloadFile, type DownloadedFile } from '../../../shared/api/download';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto, readDtoPage } from '../../../shared/api/readDto';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { errorCodeOf, httpStatus } from '../../wholesalerCabinet/lib/httpStatus';
import {
  MISSING,
  type AccountRef,
  type AccountVerification,
  type BalanceCheck,
  type ElchiAwaiting,
  type AccountsOverview,
  type AccountsQuery,
  type ElchiAccount,
  type ElchiParcelsPage,
  type ElchiParcelsQuery,
  type EntriesPage,
  type EntriesQuery,
  type FinanceAccount,
  type OrderTrail,
  type Page,
  type Served,
} from '../model/accountTypes';

/**
 * Hisoblar API (FE-42). Backend BE-62: `GET /admin/finance/accounts` (turlar, jami, kechki tekshiruv, egalar sahifasi),
 * `…/accounts/{type}/{ownerId|-}/entries` (yozuvlar va jonli MOL-1), `…/elchi-account`, `…/elchi-account/parcels`.
 * Har so'rov faqat backend qabul qiladigan parametrlarni yuboradi (boshqasi — 400 «property … should not exist»).
 * Pul izi va eksportlar — taklif (docs/api-taklif/fe-42-moliya-hisoblar.md): yo'l yo'q bo'lsa (404 «Cannot GET») —
 * `MISSING`, ekran blokni o'rnida qoldiradi va «server hali bermaydi» deydi.
 */

const FORMAT_ERROR = 'Server javobi kutilgan formatda emas';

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

const ACCOUNT_KEYS = ['accountId', 'type', 'ownerId', 'hold', 'available', 'balance'] as const;

/** Hisob yo'li: `accounts/AFFILIATE/42`, tizim hisobi — `accounts/ELCHI/-`. */
export const accountPath = (ref: AccountRef) => `/admin/finance/accounts/${encodeURIComponent(ref.type)}/${encodeURIComponent(ref.ownerId ?? '-')}`;

/**
 * Turlar bo'yicha jami (doim 7 qator), Σ balans, oxirgi kechki tekshiruv; `type=WHOLESALER|AFFILIATE` bilan — egalar
 * sahifasi (balans kamayishi bo'yicha), `ownerId` — aniq ega.
 */
export async function getAccountsOverview(query: AccountsQuery, signal?: AbortSignal): Promise<AccountsOverview> {
  const { data } = await httpClient.get<unknown>('/admin/finance/accounts', {
    params: clean({ type: query.type, ownerId: query.ownerId, page: query.page, limit: query.limit }),
    signal,
  });
  const overview = readDto<AccountsOverview>(data, ['generatedAt', 'types', 'totals', 'check', 'owners']);
  if (!Array.isArray(overview.types)) throw new Error(FORMAT_ERROR);
  if (overview.check) readDto<BalanceCheck>(overview.check, ['id', 'startedAt', 'ok', 'diffAbsTotal', 'accountDiffs']);
  if (overview.owners) readDtoPage<Page<FinanceAccount>>(overview.owners, ['items', 'total', 'page', 'limit', 'totalPages'], [...ACCOUNT_KEYS]);
  return overview;
}

/** Hisob yozuvlari (yangisi birinchi) va jonli MOL-1 tekshiruvi (`verification`, butun hisob bo'yicha). */
export async function getAccountEntries(ref: AccountRef, query: EntriesQuery, signal?: AbortSignal): Promise<EntriesPage> {
  const { data } = await httpClient.get<unknown>(`/admin/finance/accounts/${encodeURIComponent(ref.type)}/${encodeURIComponent(ref.ownerId ?? '-')}/entries`, {
    params: clean({
      state: query.state, journalKind: query.journalKind, from: query.from, to: query.to,
      search: query.search?.trim() || undefined, page: query.page, limit: query.limit,
    }),
    signal,
  });
  const page = readDtoPage<EntriesPage>(data, ['account', 'verification', 'items', 'total', 'page', 'limit', 'totalPages'], ['id', 'journalKind', 'lineKind', 'state', 'amount', 'createdAt']);
  readDto<FinanceAccount>(page.account, [...ACCOUNT_KEYS]);
  readDto<AccountVerification>(page.verification, ['entries', 'holdSum', 'availableSum', 'reversedSum', 'entriesSum', 'diff', 'ok']);
  return page;
}

/** Buyurtma pul izi (taklif §5). Buyurtma yo'q — `null` (404 `ORDER_NOT_FOUND`). */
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

/**
 * Elchi hisobi: kutilayotgan pul (yosh guruhlari), ledger ko'prigi, ELCHI balansi, o'tkazmalar — sukut oxirgi 30 kun;
 * `range` berilsa (moliya paneli davri, FE-82) — o'tkazma kunlari shu oynada (backend: ≤ 366 kun).
 */
export async function getElchiAccount(signal?: AbortSignal, range?: { from: string; to: string }): Promise<ElchiAccount> {
  const { data } = await httpClient.get<unknown>('/admin/finance/elchi-account', { params: range ? { from: range.from, to: range.to } : undefined, signal });
  const account = readDto<ElchiAccount>(data, ['generatedAt', 'today', 'awaiting', 'ledger', 'balance', 'transfers']);
  readDto<ElchiAwaiting>(account.awaiting, ['count', 'amount', 'buckets', 'late', 'notYetDue']);
  if (!Array.isArray(account.awaiting.buckets) || !Array.isArray(account.balance.lines)) throw new Error(FORMAT_ERROR);
  return account;
}

/** Elchi'dan puli kelmagan posilkalar (eskisi birinchi): yosh guruhi va aniq qidiruv (buyurtma ID/raqami, trek). */
export async function getElchiParcels(query: ElchiParcelsQuery, signal?: AbortSignal): Promise<ElchiParcelsPage> {
  const { data } = await httpClient.get<unknown>('/admin/finance/elchi-account/parcels', {
    params: clean({ bucket: query.bucket, search: query.search?.trim() || undefined, page: query.page, limit: query.limit }),
    signal,
  });
  return readDtoPage<ElchiParcelsPage>(data, ['items', 'total', 'page', 'limit', 'totalPages'], ['orderId', 'state', 'finishedAt', 'bucket', 'expectedAmount', 'remaining']);
}

// ── Eksport (taklif §8) ──

export type ExportFormat = 'csv' | 'pdf';

export function downloadAccountsExport(format: ExportFormat, day: string): Promise<DownloadedFile> {
  return downloadFile('/admin/finance/accounts/export', `hisoblar_${day}.${format}`, { params: { format } });
}

export function downloadEntriesExport(ref: AccountRef, day: string): Promise<DownloadedFile> {
  return downloadFile(`${accountPath(ref)}/entries/export`, `yozuvlar_${ref.type}_${ref.ownerId ?? 'tizim'}_${day}.csv`, { params: { format: 'csv' } });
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
