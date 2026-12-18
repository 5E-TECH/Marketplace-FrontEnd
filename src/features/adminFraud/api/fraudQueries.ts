import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useLiveQuery } from '../../../shared/api/liveQuery';
import type { BlacklistQuery } from '../model/blacklistTypes';
import type { FeeHoldQuery, FraudActionQuery, FraudIncidentQuery } from '../model/fraudTypes';
import {
  addBlacklist,
  cancelFeeHold,
  createFraudIncident,
  decideFraudIncident,
  getFeeHold,
  getBlacklist,
  getFeeHolds,
  getFraudActions,
  getFraudIncident,
  getFraudIncidents,
  getLeadProductName,
  getMetrics,
  getPeople,
  getPersonName,
  removeBlacklist,
} from './fraudApi';

export const fraudKeys = {
  all: ['admin-fraud'] as const,
  incidents: (query: FraudIncidentQuery) => ['admin-fraud', 'incidents', query] as const,
  incident: (id: string) => ['admin-fraud', 'incident', id] as const,
  actions: (query: FraudActionQuery) => ['admin-fraud', 'actions', query] as const,
  holds: (query: FeeHoldQuery) => ['admin-fraud', 'holds', query] as const,
  hold: (leadId: string) => ['admin-fraud', 'hold', leadId] as const,
  metrics: (params: object) => ['admin-fraud', 'metrics', params] as const,
  person: (id: string) => ['admin-fraud', 'person', id] as const,
  product: (leadId: string) => ['admin-fraud', 'product', leadId] as const,
  people: (kind: string) => ['admin-fraud', 'people', kind] as const,
  blacklist: (query: BlacklistQuery) => ['admin-fraud', 'blacklist', query] as const,
};

/** Hodisalar ro'yxati — jonli (tizim har soatda yangi hodisa ochadi; boshqa admin qaror qiladi). */
export function useFraudIncidentsQuery(query: FraudIncidentQuery, enabled = true) {
  return useLiveQuery({ queryKey: fraudKeys.incidents(query), queryFn: ({ signal }) => getFraudIncidents(query, signal), placeholderData: keepPreviousData, enabled });
}

export function useFraudIncidentQuery(id: string | null | undefined) {
  return useQuery({ queryKey: fraudKeys.incident(id ?? ''), queryFn: ({ signal }) => getFraudIncident(String(id), signal), enabled: Boolean(id), retry: 1 });
}

export function useFraudActionsQuery(query: FraudActionQuery, enabled = true) {
  return useQuery({ queryKey: fraudKeys.actions(query), queryFn: ({ signal }) => getFraudActions(query, signal), placeholderData: keepPreviousData, enabled, retry: 1 });
}

export function useFeeHoldsQuery(query: FeeHoldQuery, enabled = true) {
  return useQuery({ queryKey: fraudKeys.holds(query), queryFn: ({ signal }) => getFeeHolds(query, signal), placeholderData: keepPreviousData, enabled, retry: 1 });
}

export function useFeeHoldQuery(leadId: string | null | undefined) {
  return useQuery({ queryKey: fraudKeys.hold(leadId ?? ''), queryFn: ({ signal }) => getFeeHold(String(leadId), signal), enabled: Boolean(leadId), retry: 1 });
}

export function useMetricsQuery(params: { from: string; to: string; groupBy: 'DAY' | 'AFFILIATE' | 'OPERATOR' } | null) {
  return useQuery({
    queryKey: fraudKeys.metrics(params ?? {}),
    queryFn: ({ signal }) => getMetrics(params!, signal),
    enabled: Boolean(params),
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export function usePeopleQuery(kind: 'AFFILIATE' | 'OPERATOR' | null) {
  return useQuery({ queryKey: fraudKeys.people(kind ?? ''), queryFn: ({ signal }) => getPeople(kind!, signal), enabled: Boolean(kind), staleTime: 5 * 60_000 });
}

/**
 * Id → qisqa ism: taklif ism maydoni kelmagan id lar uchun `GET /admin/users/{id}` (kesh 10 daqiqa).
 * `undefined` — hali yuklanmoqda, `null` — topilmadi («—»).
 */
export function usePersonNames(ids: readonly (string | null | undefined)[]): Map<string, string | null | undefined> {
  const unique = useMemo(() => [...new Set(ids.filter((id): id is string => Boolean(id)))], [ids]);
  const results = useQueries({
    queries: unique.map((id) => ({ queryKey: fraudKeys.person(id), queryFn: ({ signal }: { signal: AbortSignal }) => getPersonName(id, signal), staleTime: 10 * 60_000, retry: false })),
  });
  return useMemo(() => new Map(unique.map((id, index) => [id, results[index]?.isError ? null : results[index]?.data])), [unique, results]);
}

export function useLeadProductQuery(leadId: string | null | undefined, enabled: boolean) {
  return useQuery({ queryKey: fraudKeys.product(leadId ?? ''), queryFn: ({ signal }) => getLeadProductName(String(leadId), signal), enabled: enabled && Boolean(leadId), staleTime: 10 * 60_000, retry: false });
}

/**
 * Javobdan keyin firibgarlik ro'yxatlari qayta so'raladi, lekin bu kutilmaydi: kutilsa, yopilgan hodisa ro'yxatdan
 * chiqib panel almashadi (unmount) va `mutate` dagi `onSuccess` (toast, keyingi hodisani tanlash) chaqirilmay qoladi.
 */
function useInvalidateFraud() {
  const client = useQueryClient();
  const stable = new Set(['person', 'product', 'people', 'metrics']);
  return () => {
    void client.invalidateQueries({ queryKey: fraudKeys.all, predicate: (query) => !stable.has(String(query.queryKey[1])) });
  };
}

export function useDecideMutation() {
  const invalidate = useInvalidateFraud();
  return useMutation({ mutationFn: decideFraudIncident, onSettled: invalidate });
}

export function useCreateIncidentMutation() {
  const invalidate = useInvalidateFraud();
  return useMutation({ mutationFn: createFraudIncident, onSettled: invalidate });
}

export function useCancelHoldMutation() {
  const invalidate = useInvalidateFraud();
  return useMutation({ mutationFn: cancelFeeHold, onSettled: invalidate });
}

/** Qora ro'yxat — taklif endpointi; 404 da choralar tarixidan (`fromActions`). */
export function useBlacklistQuery(query: BlacklistQuery) {
  return useQuery({ queryKey: fraudKeys.blacklist(query), queryFn: ({ signal }) => getBlacklist(query, signal), placeholderData: keepPreviousData, retry: 1 });
}

/** Qo'shish va chiqarishdan keyin: ro'yxat, choralar tarixi va audit (`entityType=Blacklist`) qayta so'raladi. */
function useInvalidateBlacklist() {
  const invalidateFraud = useInvalidateFraud();
  const client = useQueryClient();
  return () => {
    invalidateFraud();
    void client.invalidateQueries({ queryKey: ['moderation-lists', 'audit', 'Blacklist'] });
  };
}

export function useAddBlacklistMutation() {
  const invalidate = useInvalidateBlacklist();
  return useMutation({ mutationFn: addBlacklist, onSettled: invalidate });
}

export function useRemoveBlacklistMutation() {
  const invalidate = useInvalidateBlacklist();
  return useMutation({ mutationFn: removeBlacklist, onSettled: invalidate });
}
