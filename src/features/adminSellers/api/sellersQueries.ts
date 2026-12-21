import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useCallback } from 'react';
import { useLiveQuery } from '../../../shared/api/liveQuery';
import { METRICS_LIVE_MS } from '../../adminMetrics/api/metricsQueries';
import type { SellersQuery, StreamsQuery } from '../model/sellerTypes';
import {
  type SellersCache,
  getSellerIntegrations,
  getSellerLedger,
  getSellerProfile,
  getSellersPage,
  getStreamCounts,
  getStreams,
  holdSellerFee,
  releaseSellerFee,
  resumeStream,
  revokeSellerKey,
  SellerNotFoundError,
  stopStream,
  unblockSeller,
  warnSeller,
} from './sellersApi';

export const sellersKeys = {
  all: ['admin-sellers'] as const,
  list: (query: SellersQuery) => ['admin-sellers', 'list', query] as const,
  profile: (id: string) => ['admin-sellers', 'profile', id] as const,
  ledger: (id: string, limit: number) => ['admin-sellers', 'ledger', id, limit] as const,
  streams: (query: StreamsQuery) => ['admin-sellers', 'streams', query] as const,
  streamCounts: (scope: Pick<StreamsQuery, 'affiliateId' | 'productId' | 'code'>) => ['admin-sellers', 'stream-counts', scope] as const,
  keys: (id: string) => ['admin-sellers', 'keys', id] as const,
};

/**
 * Ro'yxat keshi: davr va mahsulot bo'yicha hamma sotuvchi (holat kartalari) va yig'ishdagi xom ma'lumot — qidiruv, tab
 * va saralash almashganda qayta so'ralmaydi (bir daqiqa; amaldan keyin `admin-sellers` bilan birga yangilanadi).
 */
export function useSellersCache(): SellersCache {
  const client = useQueryClient();
  return useCallback(<T,>(key: readonly string[], load: (signal?: AbortSignal) => Promise<T>) => client.fetchQuery({
    queryKey: [...sellersKeys.all, 'cache', ...key],
    queryFn: ({ signal }) => load(signal),
    staleTime: METRICS_LIVE_MS,
  }), [client]);
}

/** Ro'yxat: statistika har soatda yangilanadi — sahifa ochiq turganda daqiqada bir so'raladi (FE-22 bilan bir xil). */
export function useSellersQuery(query: SellersQuery) {
  const cache = useSellersCache();
  return useLiveQuery({
    queryKey: sellersKeys.list(query),
    queryFn: ({ signal }) => getSellersPage(query, signal, cache),
    intervalMs: METRICS_LIVE_MS,
    placeholderData: keepPreviousData,
  });
}

export const useSellerProfileQuery = (id: string) => useQuery({
  queryKey: sellersKeys.profile(id),
  queryFn: ({ signal }) => getSellerProfile(id, signal),
  enabled: Boolean(id),
  retry: (count, error) => !(error instanceof SellerNotFoundError) && !(axios.isAxiosError(error) && error.response?.status === 403) && count < 2,
});

export const useSellerLedgerQuery = (id: string, limit: number) => useQuery({
  queryKey: sellersKeys.ledger(id, limit),
  queryFn: ({ signal }) => getSellerLedger(id, limit, signal),
  enabled: Boolean(id),
  placeholderData: keepPreviousData,
  retry: 1,
});

export const useStreamsQuery = (query: StreamsQuery, enabled = true) => useQuery({
  queryKey: sellersKeys.streams(query),
  queryFn: ({ signal }) => getStreams(query, signal),
  enabled,
  placeholderData: keepPreviousData,
  retry: 1,
});

export const useStreamCountsQuery = (scope: Pick<StreamsQuery, 'affiliateId' | 'productId' | 'code'>, enabled = true) => useQuery({
  queryKey: sellersKeys.streamCounts(scope),
  queryFn: ({ signal }) => getStreamCounts(scope, signal),
  enabled,
  placeholderData: keepPreviousData,
  retry: 1,
});

export const useSellerIntegrationsQuery = (id: string) => useQuery({
  queryKey: sellersKeys.keys(id),
  queryFn: ({ signal }) => getSellerIntegrations(id, signal),
  enabled: Boolean(id),
  retry: 1,
});

/** Har amaldan keyin: «Sotuvchilar», choralar tarixi, foydalanuvchilar va audit qayta so'raladi. */
function useSellerMutation<TVariables, TResult>(mutationFn: (variables: TVariables) => Promise<TResult>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (variables: TVariables) => mutationFn(variables),
    onSuccess: () => {
      void Promise.all([
        client.invalidateQueries({ queryKey: sellersKeys.all }),
        client.invalidateQueries({ queryKey: ['admin-fraud'] }),
        client.invalidateQueries({ queryKey: ['staff'] }),
        client.invalidateQueries({ queryKey: ['admin-audit'] }),
      ]);
    },
  });
}

export const useWarnSellerMutation = () => useSellerMutation(warnSeller);
export const useHoldFeeMutation = () => useSellerMutation(holdSellerFee);
export const useReleaseFeeMutation = () => useSellerMutation(releaseSellerFee);
export const useUnblockSellerMutation = () => useSellerMutation(unblockSeller);
export const useStopStreamMutation = () => useSellerMutation(stopStream);
export const useResumeStreamMutation = () => useSellerMutation(resumeStream);
export const useRevokeKeyMutation = () => useSellerMutation(revokeSellerKey);
