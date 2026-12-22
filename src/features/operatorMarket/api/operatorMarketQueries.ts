import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { OperatorApplicationDetails, OperatorApplicationQuery, OperatorRejectReason } from '../model/operatorMarketTypes';
import {
  acceptOperatorContract,
  approveOperatorApplication,
  createOperatorWithdrawal,
  getIndependentOperator,
  getOperatorApplication,
  getOperatorApplications,
  getOperatorContract,
  getOperatorEarnings,
  getOperatorMovements,
  getOperatorWithdrawals,
  rejectOperatorApplication,
  resubmitApplication,
} from './operatorMarketApi';

export const operatorMarketKeys = {
  all: ['operatorMarket'] as const,
  me: () => [...operatorMarketKeys.all, 'me'] as const,
  contract: () => ['legal', 'documents', 'operator-contract'] as const,
  earnings: () => [...operatorMarketKeys.all, 'earnings'] as const,
  movements: (page: number, limit: number) => [...operatorMarketKeys.all, 'movements', page, limit] as const,
  withdrawals: (page: number, limit: number) => [...operatorMarketKeys.all, 'withdrawals', page, limit] as const,
  applications: () => [...operatorMarketKeys.all, 'applications'] as const,
  applicationPage: (query: OperatorApplicationQuery) => [...operatorMarketKeys.applications(), 'page', query] as const,
  application: (id: string) => [...operatorMarketKeys.applications(), 'one', id] as const,
};

/** Darvoza va «Arizam»: admin qarori kutilayotganda 60 s da yangilanadi — tasdiqlansa ish joyi o'zi ochiladi. */
export const useIndependentOperatorQuery = (enabled = true) => useQuery({
  queryKey: operatorMarketKeys.me(),
  queryFn: ({ signal }) => getIndependentOperator(signal),
  enabled,
  refetchInterval: 60_000,
});

/** Shartnoma matni kamdan-kam o'zgaradi — 30 daqiqa kesh (boshqa huquqiy hujjatlar kabi). */
export const useOperatorContractQuery = (enabled = true) => useQuery({
  queryKey: operatorMarketKeys.contract(),
  queryFn: ({ signal }) => getOperatorContract(signal),
  enabled,
  staleTime: 30 * 60_000,
  retry: false,
});

export function useResubmitApplicationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (details: OperatorApplicationDetails) => resubmitApplication(details),
    onSuccess: (me) => queryClient.setQueryData(operatorMarketKeys.me(), me),
  });
}

export function useAcceptContractMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (version: string) => acceptOperatorContract(version),
    onSuccess: (me) => queryClient.setQueryData(operatorMarketKeys.me(), me),
  });
}

// ── Kabinet ──

export const useOperatorEarningsQuery = (enabled = true) => useQuery({
  queryKey: operatorMarketKeys.earnings(),
  queryFn: ({ signal }) => getOperatorEarnings(signal),
  enabled,
});

export const useOperatorMovementsQuery = (page: number, limit: number, enabled = true) => useQuery({
  queryKey: operatorMarketKeys.movements(page, limit),
  queryFn: ({ signal }) => getOperatorMovements({ page, limit }, signal),
  enabled,
});

export const useOperatorWithdrawalsQuery = (page: number, limit: number, enabled = true) => useQuery({
  queryKey: operatorMarketKeys.withdrawals(page, limit),
  queryFn: ({ signal }) => getOperatorWithdrawals({ page, limit }, signal),
  enabled,
});

export function useCreateOperatorWithdrawalMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (amount: number) => createOperatorWithdrawal(amount),
    onSettled: () => queryClient.invalidateQueries({ queryKey: operatorMarketKeys.all }),
  });
}

// ── Admin ──

export const useOperatorApplicationsQuery = (query: OperatorApplicationQuery, enabled = true) => useQuery({
  queryKey: operatorMarketKeys.applicationPage(query),
  queryFn: ({ signal }) => getOperatorApplications(query, signal),
  enabled,
  refetchInterval: 60_000,
});

export const useOperatorApplicationQuery = (id: string | null) => useQuery({
  queryKey: operatorMarketKeys.application(id ?? ''),
  queryFn: ({ signal }) => getOperatorApplication(id ?? '', signal),
  enabled: Boolean(id),
});

export function useApproveOperatorMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => approveOperatorApplication(id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: operatorMarketKeys.applications() }),
  });
}

export function useRejectOperatorMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason, comment }: { id: string; reason: OperatorRejectReason; comment: string }) => rejectOperatorApplication(id, reason, comment),
    onSettled: () => queryClient.invalidateQueries({ queryKey: operatorMarketKeys.applications() }),
  });
}
