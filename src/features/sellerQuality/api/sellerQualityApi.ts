import { useQuery } from '@tanstack/react-query';
import { getApiErrorStatus } from '../../../shared/api/apiError';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto, readDtoPage } from '../../../shared/api/readDto';
import { addDays, tashkentDate } from '../../../shared/lib/tashkentTime';
import { getAffiliateStats, getAffiliateStreams } from '../../affiliate/api/affiliateApi';
import { DEFAULT_THRESHOLDS } from '../lib/sellerQualityLogic';
import type { Maybe, SellerFeeHolds, SellerMeasuresPage, SellerQuality, SellerQualityRow } from '../model/sellerQualityTypes';

/**
 * Sotuvchi «Sifat va choralar» (FE-46) — taklif endpointlari (docs/api-taklif/fe-46-sifat-choralar.md). Hammasi faqat
 * sotuvchining o'ziniki (backend JWT dan). 404 — endpoint hali yo'q: `{ available: false }`, ekran soxta qator
 * ko'rsatmaydi.
 */
async function optional<T>(load: () => Promise<T>): Promise<Maybe<T>> {
  try {
    return { available: true, data: await load() };
  } catch (error) {
    if (getApiErrorStatus(error) === 404) return { available: false };
    throw error;
  }
}

/** `GET /affiliate/fraud/measures` — choralar va jazo zinasidagi qadam (§1). */
export function getSellerMeasures(signal?: AbortSignal): Promise<Maybe<SellerMeasuresPage>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/affiliate/fraud/measures', { params: { page: 1, limit: 100 }, signal });
    return readDtoPage<SellerMeasuresPage>(data, ['items', 'total'], ['id', 'action', 'reason', 'status', 'createdAt']);
  });
}

/** `GET /affiliate/fraud/fee-holds` — ushlab turilgan haqlar (§2). */
export function getSellerFeeHolds(signal?: AbortSignal): Promise<Maybe<SellerFeeHolds>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/affiliate/fraud/fee-holds', { signal });
    return readDtoPage<SellerFeeHolds>(data, ['items', 'heldAmount', 'maxDays'], ['leadId', 'status', 'heldAt']);
  });
}

/** `GET /affiliate/fraud/quality` — tizim tekshiruvidagi sahifalar sifati (§3). */
export function getSellerQuality(signal?: AbortSignal): Promise<Maybe<SellerQuality>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/affiliate/fraud/quality', { signal });
    return readDto<SellerQuality>(data, ['items', 'thresholds', 'lastCheckAt']);
  });
}

/**
 * §3 kelmasa: BE-28 `GET /affiliate/stats?groupBy=STREAM` (oxirgi 7 Toshkent kuni, bugun bilan) va
 * `GET /affiliate/streams` dan shu shakl. Tekshiruv vaqti yo'q — `lastCheckAt: null`, chegaralar — kod qiymatlari.
 * Kesh kaliti «Statistika» sahifasidagidek (FE-06) — raqamlar bir xil.
 */
export async function getQualityFromStats(now: number, signal?: AbortSignal): Promise<SellerQuality> {
  const to = tashkentDate(now);
  const from = addDays(to, -(DEFAULT_THRESHOLDS.windowDays - 1));
  const [stats, streams] = await Promise.all([getAffiliateStats(from, to, signal, 'STREAM'), getAffiliateStreams({ page: 1, limit: 100 }, signal)]);
  const items: SellerQualityRow[] = streams.items.map((stream) => {
    const row = stats.rows.find((item) => item.key === stream.code);
    return {
      streamId: stream.id,
      code: stream.code,
      productName: stream.productName,
      status: stream.status,
      createdAt: stream.createdAt,
      from: new Date(`${from}T00:00:00+05:00`).toISOString(),
      since: 'WINDOW',
      leads: row?.leads ?? 0,
      valid: row?.validLeads ?? 0,
      confirmed: row?.confirmed ?? 0,
      delivered: row?.delivered ?? 0,
      refused: row?.refused ?? 0,
    };
  });
  return { lastCheckAt: null, nextCheckAt: null, thresholds: DEFAULT_THRESHOLDS, items };
}

export const sellerQualityKeys = {
  all: ['affiliate', 'fraud'] as const,
  measures: ['affiliate', 'fraud', 'measures'] as const,
  feeHolds: ['affiliate', 'fraud', 'fee-holds'] as const,
  quality: ['affiliate', 'fraud', 'quality'] as const,
};

/** Choralar soatda bir tekshiriladi, admin qarori istalgan payt — sahifaga qaytganda yangilanadi. */
export function useSellerMeasuresQuery() {
  return useQuery({ queryKey: sellerQualityKeys.measures, queryFn: ({ signal }) => getSellerMeasures(signal), staleTime: 60_000, retry: 1 });
}

export function useSellerFeeHoldsQuery() {
  return useQuery({ queryKey: sellerQualityKeys.feeHolds, queryFn: ({ signal }) => getSellerFeeHolds(signal), staleTime: 60_000, retry: 1 });
}

/** Sifat: avval §3; 404 bo'lsa — BE-28 statistikasidan (`source: 'stats'`). */
export function useSellerQualityQuery(now: number) {
  return useQuery({
    queryKey: sellerQualityKeys.quality,
    queryFn: async ({ signal }): Promise<{ source: 'check' | 'stats'; quality: SellerQuality }> => {
      const result = await getSellerQuality(signal);
      if (result.available) return { source: 'check', quality: result.data };
      return { source: 'stats', quality: await getQualityFromStats(now, signal) };
    },
    staleTime: 60_000,
    retry: 1,
  });
}
