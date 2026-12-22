import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import type { OperatorGroupInput, StreamDistributionInput } from '../model/distributionTypes';
import {
  createOperatorGroup,
  deleteOperatorGroup,
  getDistributionOperators,
  getGroupCandidates,
  getOperatorGroups,
  getStreamDistribution,
  getSupervisorDistribution,
  saveStreamDistribution,
  type SupervisorDistributionQuery,
} from './distributionApi';

export const distributionKeys = {
  all: ['leadDistribution'] as const,
  stream: (streamId: string) => [...distributionKeys.all, 'stream', streamId] as const,
  operators: () => [...distributionKeys.all, 'operators'] as const,
  supervisor: () => [...distributionKeys.all, 'supervisor'] as const,
  supervisorPage: (query: SupervisorDistributionQuery) => [...distributionKeys.supervisor(), 'pages', query] as const,
  groups: () => [...distributionKeys.supervisor(), 'groups'] as const,
  candidates: () => [...distributionKeys.supervisor(), 'candidates'] as const,
};

const STREAM_STALE = 30_000;

const streamQuery = (streamId: string) => ({
  queryKey: distributionKeys.stream(streamId),
  queryFn: ({ signal }: { signal: AbortSignal }) => getStreamDistribution(streamId, signal),
  staleTime: STREAM_STALE,
});

export const useStreamDistributionQuery = (streamId: string, enabled = true) => useQuery({ ...streamQuery(streamId), enabled });

/**
 * Sahifalar ro'yxati (mezon 1): backend `GET /affiliate/streams` da rejim bermaydi — har sahifa uchun
 * `GET …/distribution` (keshi sahifa sozlamasi bilan bitta). Taklif: ro'yxat qatoriga `distributionMode` (fe-56 §1).
 */
export const useStreamDistributionsQueries = (streamIds: readonly string[]) => useQueries({ queries: streamIds.map(streamQuery) });

/** Tanlash ro'yxati: faol operatorlar (ro'yxatda yo'q tanlangan operator — lid ololmaydi, TC2). */
export const useDistributionOperatorsQuery = (enabled = true) => useQuery({
  queryKey: distributionKeys.operators(),
  queryFn: ({ signal }) => getDistributionOperators(signal),
  enabled,
  staleTime: 60_000,
});

export function useSaveDistributionMutation(streamId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: StreamDistributionInput) => saveStreamDistribution(streamId, input),
    onSuccess: (saved) => {
      queryClient.setQueryData(distributionKeys.stream(streamId), saved);
    },
    // Rad etilsa (operator endi faol emas yoki boshqa sotuvchiga biriktirildi) — ro'yxat yangilanadi, ogohlantirish chiqadi.
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: distributionKeys.operators() });
    },
  });
}

/** Nazoratchi: navbat kabi daqiqada yangilanadi (kutayotgan lidlar soni). */
export const useSupervisorDistributionQuery = (query: SupervisorDistributionQuery) => useQuery({
  queryKey: distributionKeys.supervisorPage(query),
  queryFn: ({ signal }) => getSupervisorDistribution(query, signal),
  placeholderData: keepPreviousData,
  refetchInterval: 60_000,
});

export const useOperatorGroupsQuery = () => useQuery({
  queryKey: distributionKeys.groups(),
  queryFn: ({ signal }) => getOperatorGroups(signal),
});

export const useGroupCandidatesQuery = (enabled: boolean) => useQuery({
  queryKey: distributionKeys.candidates(),
  queryFn: ({ signal }) => getGroupCandidates(signal),
  enabled,
});

export function useCreateGroupMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: OperatorGroupInput) => createOperatorGroup(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: distributionKeys.groups() }),
  });
}

export function useDeleteGroupMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (groupId: string) => deleteOperatorGroup(groupId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: distributionKeys.groups() }),
  });
}
