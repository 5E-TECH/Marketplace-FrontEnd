import { useQuery } from '@tanstack/react-query';
import { getApiErrorStatus } from '../../../shared/api/apiError';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto, readDtoPage } from '../../../shared/api/readDto';
import { addDays, tashkentDate } from '../../../shared/lib/tashkentTime';
import { getAffiliateStats, getAffiliateStreams } from '../../affiliate/api/affiliateApi';
import type { Maybe, SellerMeasuresPage, SellerOverview, SellerQualitySummary } from '../model/sellerQualityTypes';

/**
 * Sotuvchi «Sifat va choralar» (FE-46) — backend BE-66 (`affiliate-measures.controller.ts`). Hammasi faqat
 * sotuvchining o'ziniki (ID tokendan). 404 — eski backend (yo'l yo'q): `{ available: false }`, ekran soxta qator
 * ko'rsatmaydi. Sahifadagi mahsulot nomi — `GET /affiliate/streams`, sotilish % — BE-28 statistikasi.
 */
async function optional<T>(load: () => Promise<T>): Promise<Maybe<T>> {
  try {
    return { available: true, data: await load() };
  } catch (error) {
    if (getApiErrorStatus(error) === 404) return { available: false };
    throw error;
  }
}

/** Tarix sahifasi (backend: `limit` 1–100, boshqa parametr — 400). */
export const MEASURES_LIMIT = 100;

/** `GET /affiliate/measures` — sotuvchiga ko'rinadigan choralar, yangisi birinchi. */
export function getSellerMeasures(signal?: AbortSignal): Promise<Maybe<SellerMeasuresPage>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/affiliate/measures', { params: { page: 1, limit: MEASURES_LIMIT }, signal });
    return readDtoPage<SellerMeasuresPage>(data, ['items', 'total'], ['id', 'action', 'reason', 'createdAt']);
  });
}

/** `GET /affiliate/measures/overview` — joriy jazo, ushlangan haq, sahifalar sifati va amaldagi qoidalar. */
export function getSellerOverview(signal?: AbortSignal): Promise<Maybe<SellerOverview>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/affiliate/measures/overview', { signal });
    const overview = readDto<SellerOverview>(data, ['sanction', 'heldFees', 'streams', 'rules']);
    if (!Array.isArray(overview.streams) || !Array.isArray(overview.heldFees.items)) throw new Error('Server javobi kutilgan formatda emas');
    return overview;
  });
}

/** `GET /affiliate/quality` (BE-65) — hamma sahifalar birga, oxirgi `windowDays` kun hozirgacha (jonli ko'rsatkich). */
export function getSellerQualitySummary(signal?: AbortSignal): Promise<Maybe<SellerQualitySummary>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/affiliate/quality', { signal });
    return readDto<SellerQualitySummary>(data, ['from', 'to', 'rules', 'leads', 'validRate', 'confirmRate', 'quality']);
  });
}

/** Sahifa ma'lumoti: mahsulot nomi va ochilgan vaqt (`/affiliate/streams`), sotilish uchun yakunlangan buyurtmalar (BE-28). */
export interface StreamExtras {
  streams: Record<string, { productName: string; createdAt: string }>;
  sales: Record<string, { delivered: number; refused: number }>;
}

/**
 * `GET /affiliate/streams` (100 tagacha) va `GET /affiliate/stats?groupBy=STREAM` — oxirgi `windowDays` Toshkent kuni
 * (bugun bilan). Kesh kaliti «Statistika» sahifasidagidek (FE-06) — raqamlar bir xil.
 */
export async function getStreamExtras(windowDays: number, now: number, signal?: AbortSignal): Promise<StreamExtras> {
  const to = tashkentDate(now);
  const from = addDays(to, -(windowDays - 1));
  const [streams, stats] = await Promise.all([getAffiliateStreams({ page: 1, limit: 100 }, signal), getAffiliateStats(from, to, signal, 'STREAM')]);
  return {
    streams: Object.fromEntries(streams.items.map((stream) => [String(stream.id), { productName: stream.productName, createdAt: stream.createdAt }])),
    sales: Object.fromEntries(stats.rows.map((row) => [row.key, { delivered: row.delivered ?? 0, refused: row.refused ?? 0 }])),
  };
}

export const sellerQualityKeys = {
  all: ['affiliate', 'measures'] as const,
  measures: ['affiliate', 'measures', 'history'] as const,
  overview: ['affiliate', 'measures', 'overview'] as const,
  summary: ['affiliate', 'measures', 'summary'] as const,
  extras: (windowDays: number) => ['affiliate', 'measures', 'extras', windowDays] as const,
};

/** Choralar soatda bir tekshiriladi, admin qarori istalgan payt — sahifaga qaytganda yangilanadi. */
export function useSellerMeasuresQuery() {
  return useQuery({ queryKey: sellerQualityKeys.measures, queryFn: ({ signal }) => getSellerMeasures(signal), staleTime: 60_000, retry: 1 });
}

export function useSellerOverviewQuery() {
  return useQuery({ queryKey: sellerQualityKeys.overview, queryFn: ({ signal }) => getSellerOverview(signal), staleTime: 60_000, retry: 1 });
}

export function useSellerQualitySummaryQuery() {
  return useQuery({ queryKey: sellerQualityKeys.summary, queryFn: ({ signal }) => getSellerQualitySummary(signal), staleTime: 60_000, retry: 1 });
}

/** Nom va sotilish — sifat jadvali uchun; kelmasa jadval nomsiz va «—» bilan chiziladi. */
export function useStreamExtrasQuery(windowDays: number, now: number, enabled: boolean) {
  return useQuery({
    queryKey: sellerQualityKeys.extras(windowDays),
    queryFn: ({ signal }) => getStreamExtras(windowDays, now, signal),
    enabled,
    staleTime: 60_000,
    retry: 1,
  });
}
