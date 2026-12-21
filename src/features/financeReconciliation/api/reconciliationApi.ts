import { downloadFile, type DownloadedFile } from '../../../shared/api/download';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto, readDtoList } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { httpStatus } from '../../wholesalerCabinet/lib/httpStatus';
import type {
  AwaitingDay,
  CodDailyCheck,
  ElchiCheckItem,
  ElchiCheckItemPage,
  ElchiCheckItemQuery,
  ElchiCheckRun,
  ExportFormat,
  ExportPart,
  LateSummary,
  RemittanceDay,
  RemittanceItem,
  RemittanceItemPage,
  RemittanceItemQuery,
  TariffNote,
} from '../model/reconciliationTypes';

/**
 * Elchi sverkasi (FE-19): BE-46/BE-25 `admin/finance/reconciliation/*` (kunlar, posilkalar, kutilayotgan kunlar,
 * kechikkanlar, kun eksporti — backend dev be908a7 da bor), BE-21 kunlik COD sverkasi va moliya sozlamalari.
 * Qo'shimcha qism (kutilayotgan kunlar, kechikkanlar, COD sverkasi) 404 qaytarsa — `null`: ekran o'sha qismni
 * yashiradi, qolgani ishlayveradi.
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

const clean = (params: Record<string, string | number | undefined>) =>
  Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== ''));

function readItemPage(data: unknown): RemittanceItemPage {
  const page = readDto<RemittanceItemPage>(data, ['items', 'total']);
  return { items: page.items, total: page.total, page: page.page ?? 1, limit: page.limit ?? page.items.length, totalPages: page.totalPages ?? 1 };
}

/** `GET …/days?from&to` — faqat o'tkazma kelgan kunlar, yangisi birinchi (davr ≤ 366 kun). */
export async function getReconciliationDays(range: { from: string; to: string }, signal?: AbortSignal): Promise<RemittanceDay[]> {
  const { data } = await httpClient.get<unknown>('/admin/finance/reconciliation/days', { params: range, signal });
  return readDtoList<RemittanceDay>(data, ['day', 'state', 'orders']);
}

/** `GET …/items?day&state&search&page&limit` — farqlilari tepada. */
export async function getReconciliationItems(query: RemittanceItemQuery, signal?: AbortSignal): Promise<RemittanceItemPage> {
  const { data } = await httpClient.get<unknown>('/admin/finance/reconciliation/items', { params: clean({ ...query }), signal });
  return readItemPage(data);
}

/** `POST …/items/{id}/resolve` — «Hal qilindi deb yopish», izoh 3–1000 belgi; audit jurnaliga yoziladi. */
export async function resolveReconciliationItem({ id, comment }: { id: string; comment: string }): Promise<RemittanceItem> {
  const { data } = await httpClient.post<unknown>(`/admin/finance/reconciliation/items/${encodeURIComponent(id)}/resolve`, { comment: comment.trim() }, { timeout: REQUEST_TIMEOUT.action });
  return readDto<RemittanceItem>(data, ['id', 'state']);
}

/** `GET …/elchi-check` — oxirgi tekshiruv (ishlayotgan yoki yiqilgani ham). 404 — hali tekshiruv bo'lmagan. */
export function getElchiCheckRun(signal?: AbortSignal): Promise<ElchiCheckRun | null> {
  return orNull(async () => {
    const { data } = await httpClient.get<unknown>('/admin/finance/reconciliation/elchi-check', { signal });
    return readDto<ElchiCheckRun>(data, ['id', 'startedAt', 'finishedAt']);
  });
}

/** `GET …/elchi-check/items` — oxirgi tugagan tekshiruvning farqlari (moslari sanaladi, ro'yxatda yo'q). */
export async function getElchiCheckItems(query: ElchiCheckItemQuery, signal?: AbortSignal): Promise<ElchiCheckItemPage> {
  const { data } = await httpClient.get<unknown>('/admin/finance/reconciliation/elchi-check/items', { params: clean({ ...query }), signal });
  const page = readDto<ElchiCheckItemPage>(data, ['items', 'total']);
  return { run: page.run ?? null, items: page.items, total: page.total, page: page.page ?? 1, limit: page.limit ?? page.items.length, totalPages: page.totalPages ?? 1 };
}

/** `POST …/elchi-check/run` — «Hozir tekshirish»: 202, fonda ishlaydi; ishlayotgan bo'lsa 409. */
export async function startElchiCheck(): Promise<void> {
  await httpClient.post<unknown>('/admin/finance/reconciliation/elchi-check/run', undefined, { timeout: REQUEST_TIMEOUT.action });
}

/** `POST …/elchi-check/items/{id}/resolve` — tekshiruv farqini izoh bilan yopish (pul o'zgarmaydi). */
export async function resolveElchiCheckItem({ id, comment }: { id: string; comment: string }): Promise<ElchiCheckItem> {
  const { data } = await httpClient.post<unknown>(`/admin/finance/reconciliation/elchi-check/items/${encodeURIComponent(id)}/resolve`, { comment: comment.trim() }, { timeout: REQUEST_TIMEOUT.action });
  return readDto<ElchiCheckItem>(data, ['id', 'state']);
}

/** BE-21 `GET /admin/finance/cod-reconciliation?date` — kun hisoblanmagan bo'lsa 404 (`null`). */
export function getCodDailyCheck(date: string, signal?: AbortSignal): Promise<CodDailyCheck | null> {
  return orNull(async () => {
    const { data } = await httpClient.get<unknown>('/admin/finance/cod-reconciliation', { params: { date }, signal });
    return readDto<CodDailyCheck>(data, ['date', 'computedAt']);
  });
}

// ── Kutilayotgan kunlar, kechikkanlar, kun eksporti (BE-25) ──

/** `GET …/awaiting?from&to` — o'tkazma kutilayotgan kunlar. */
export function getAwaitingDays(range: { from: string; to: string }, signal?: AbortSignal): Promise<AwaitingDay[] | null> {
  return orNull(async () => {
    const { data } = await httpClient.get<unknown>('/admin/finance/reconciliation/awaiting', { params: range, signal });
    return readDtoList<AwaitingDay>(data, ['day', 'orders', 'expectedTotal']);
  });
}

/** `GET …/awaiting/items?day&search&page&limit` — tizim kutgan posilkalar (yakunlangan vaqti bo'yicha). */
export async function getAwaitingItems(query: Omit<RemittanceItemQuery, 'state'>, signal?: AbortSignal): Promise<RemittanceItemPage> {
  const { data } = await httpClient.get<unknown>('/admin/finance/reconciliation/awaiting/items', { params: clean({ ...query }), signal });
  return readItemPage(data);
}

/** `GET …/late` — yetkazilganiga 2 kundan oshgan, puli kelmagan posilkalar jami. */
export function getLateSummary(signal?: AbortSignal): Promise<LateSummary | null> {
  return orNull(async () => {
    const { data } = await httpClient.get<unknown>('/admin/finance/reconciliation/late', { signal });
    return readDto<LateSummary>(data, ['count', 'amount']);
  });
}

/** `GET …/days/{day}/export?format&parts` (kelajak kun — 400) — buxgalteriya va Elchi bilan akt uchun fayl. */
export function downloadDayExport({ day, format, parts }: { day: string; format: ExportFormat; parts: readonly ExportPart[] }): Promise<DownloadedFile> {
  return downloadFile(`/admin/finance/reconciliation/days/${encodeURIComponent(day)}/export`, `sverka_${day}.${format}`, { params: { format, parts: parts.join(',') } });
}

// ── Tarif izohi ──

const amount = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const asList = (data: unknown): Record<string, unknown>[] => {
  const value = unwrapApiData(data);
  return Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null) : [];
};

/**
 * Tizim hisobi izohi: Elchi tarifi (`GET /admin/pricing/elchi-tariffs` — ADMIN, FINANCE, SUPERADMIN o'qiydi) va
 * rad to'lovi (`GET /admin/finance/settings`, `refusal_fee`). Ikkalasi ham ixtiyoriy: kelmaganlari `null`.
 */
export async function getTariffNote(signal?: AbortSignal): Promise<TariffNote> {
  const [tariffs, settings] = await Promise.allSettled([
    httpClient.get<unknown>('/admin/pricing/elchi-tariffs', { signal }),
    httpClient.get<unknown>('/admin/finance/settings', { signal }),
  ]);
  const now = Date.now();
  const tariff = tariffs.status === 'fulfilled'
    ? asList(tariffs.value.data).find((row) => !(Date.parse(String(row.effectiveFrom)) > now) && row.isDeleted !== true)
    : undefined;
  const refusal = settings.status === 'fulfilled' ? asList(settings.value.data).find((row) => row.key === 'refusal_fee') : undefined;
  const current = refusal?.current;
  const center = amount(tariff?.centerBase);
  const extra = amount(tariff?.addressExtra);
  return {
    center,
    door: center !== null && extra !== null ? center + extra : null,
    baseWeightGrams: amount(tariff?.baseWeightGrams),
    perExtraKg: amount(tariff?.perExtraKg),
    effectiveFrom: typeof tariff?.effectiveFrom === 'string' ? tariff.effectiveFrom : null,
    refusalFee: typeof current === 'object' && current !== null ? amount((current as Record<string, unknown>).value) : null,
  };
}
