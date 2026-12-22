import { httpClient } from '../../../shared/api/httpClient';
import { readDto } from '../../../shared/api/readDto';
import type { AnalyticsParams, StaleLots, WholesalerAnalytics } from '../model/analyticsTypes';

/**
 * Optovik «Sotuv tahlili» (BE-99) va «Sekin sotilayotgan tovar» (BE-98) — faqat o'z mahsulotlari: optovik JWT dan,
 * ID so'rovda yuborilmaydi (backend `wholesalerId` ni 400 bilan rad etadi).
 */

/**
 * `GET /wholesaler/analytics?from&to&productId` — viloyatlar, rad sabablari, haftalik sotilish foizi. Sonlar haftada bir
 * yangilanadi (`generatedAt`, `refreshAt`); `productId` bilan jami — mahsulot kartasi «Sotuv» bilan bir xil.
 */
export async function getWholesalerAnalytics({ from, to, productId }: AnalyticsParams, signal?: AbortSignal): Promise<WholesalerAnalytics> {
  const { data } = await httpClient.get<unknown>('/wholesaler/analytics', {
    params: productId ? { from, to, productId } : { from, to },
    signal,
  });
  return readDto<WholesalerAnalytics>(data, ['total', 'regions', 'rejectReasons', 'weeks', 'generatedAt']);
}

/** `GET /wholesaler/stock/stale-lots?productId` — 90 kundan beri sotilmagan partiyalar, eng uzoq sotilmagani tepada. */
export async function getStaleLots(productId?: string, signal?: AbortSignal): Promise<StaleLots> {
  const { data } = await httpClient.get<unknown>('/wholesaler/stock/stale-lots', {
    params: productId ? { productId } : undefined,
    signal,
  });
  return readDto<StaleLots>(data, ['staleDays', 'items']);
}
