import { useQuery } from '@tanstack/react-query';
import type { AnalyticsParams } from '../model/analyticsTypes';
import { getStaleLots, getWholesalerAnalytics } from './analyticsApi';

/**
 * Kalitlar `cabinet` ostida (rol almashganda birga tozalanadi). Sekin sotilayotganlar — `cabinet/stock` ostida:
 * qaytarib olish so'rovi yuborilgach (`useLotReturnRequestMutation`) ro'yxat o'zi yangilanadi.
 */
export const analyticsKeys = {
  analytics: (params: AnalyticsParams) => ['cabinet', 'analytics', params.from, params.to, params.productId ?? null] as const,
  stale: (productId?: string) => ['cabinet', 'stock', 'stale', productId ?? null] as const,
};

/** Server sonlari haftada bir yangilanadi — sahifa ichida qayta so'ralmaydi; 404 (eski server) — qayta urinilmaydi. */
export function useWholesalerAnalyticsQuery(params: AnalyticsParams, enabled = true) {
  return useQuery({
    queryKey: analyticsKeys.analytics(params),
    queryFn: ({ signal }) => getWholesalerAnalytics(params, signal),
    enabled,
    retry: false,
    staleTime: 5 * 60_000,
  });
}

export function useStaleLotsQuery(productId?: string, enabled = true) {
  return useQuery({
    queryKey: analyticsKeys.stale(productId),
    queryFn: ({ signal }) => getStaleLots(productId, signal),
    enabled,
    retry: false,
    staleTime: 60_000,
  });
}
