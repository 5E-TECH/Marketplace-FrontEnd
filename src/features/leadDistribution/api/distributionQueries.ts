import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { OperatorGroupInput, StreamDistributionInput } from '../model/distributionTypes';
import {
  addOwnOperator,
  createOperatorGroup,
  deleteOperatorGroup,
  getGroupCandidates,
  getMarketOperators,
  getOperatorGroups,
  getOwnOperators,
  getStreamDistribution,
  getSupervisorDistribution,
  removeOwnOperator,
  saveStreamDistribution,
  type MarketOperatorQuery,
  type SupervisorDistributionQuery,
} from './distributionApi';

export const distributionKeys = {
  all: ['leadDistribution'] as const,
  catalogue: (query: MarketOperatorQuery) => [...distributionKeys.all, 'catalogue', query] as const,
  stream: (streamId: string) => [...distributionKeys.all, 'stream', streamId] as const,
  own: () => [...distributionKeys.all, 'own'] as const,
  supervisor: () => [...distributionKeys.all, 'supervisor'] as const,
  supervisorPage: (query: SupervisorDistributionQuery) => [...distributionKeys.supervisor(), 'pages', query] as const,
  groups: () => [...distributionKeys.supervisor(), 'groups'] as const,
  candidates: () => [...distributionKeys.supervisor(), 'candidates'] as const,
};

/** Sahifalar ro'yxati (`GET /affiliate/streams`) — rejim qisqachasi shu yerda (mezon 1). */
const STREAMS_KEY = ['affiliate', 'streams'] as const;

/** Katalog: qidiruv va saralash serverda; yangi sahifa kelguncha eskisi turadi. Yo'l yo'q (404) — `null`, qayta so'ralmaydi. */
export const useMarketOperatorsQuery = (query: MarketOperatorQuery, enabled = true) => useQuery({
  queryKey: distributionKeys.catalogue(query),
  queryFn: ({ signal }) => getMarketOperators(query, signal),
  enabled,
  placeholderData: keepPreviousData,
  staleTime: 60_000,
});

export const useStreamDistributionQuery = (streamId: string, enabled = true) => useQuery({
  queryKey: distributionKeys.stream(streamId),
  queryFn: ({ signal }) => getStreamDistribution(streamId, signal),
  enabled,
});

export function useSaveDistributionMutation(streamId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: StreamDistributionInput) => saveStreamDistribution(streamId, input),
    onSuccess: (saved) => {
      queryClient.setQueryData(distributionKeys.stream(streamId), saved);
      // Ro'yxatdagi qisqacha va o'z operatorlari sonlari — fonda (karta yopilmaydi, kutilmaydi).
      void queryClient.invalidateQueries({ queryKey: STREAMS_KEY });
      void queryClient.invalidateQueries({ queryKey: distributionKeys.own() });
    },
  });
}

export const useOwnOperatorsQuery = (enabled = true) => useQuery({
  queryKey: distributionKeys.own(),
  queryFn: ({ signal }) => getOwnOperators(signal),
  enabled,
});

export function useAddOwnOperatorMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (phone: string) => addOwnOperator(phone),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: distributionKeys.own() });
      // O'z operatori katalogdan chiqadi (taklif §4).
      void queryClient.invalidateQueries({ queryKey: [...distributionKeys.all, 'catalogue'] });
    },
  });
}

export function useRemoveOwnOperatorMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (operatorId: string) => removeOwnOperator(operatorId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: distributionKeys.all });
      void queryClient.invalidateQueries({ queryKey: STREAMS_KEY });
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
