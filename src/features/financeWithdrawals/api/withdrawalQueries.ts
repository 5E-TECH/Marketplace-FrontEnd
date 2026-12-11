import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { WithdrawalFilters, WithdrawalQuery } from '../model/withdrawalTypes';
import {
  approveWithdrawal,
  findWithdrawal,
  getWithdrawalCounts,
  getWithdrawalMin,
  getWithdrawals,
  markWithdrawalFailed,
  markWithdrawalPaid,
  PAGE_MAX,
  rejectWithdrawal,
  setPayoutResult,
} from './withdrawalsApi';

/** Ro'yxat har 60 soniyada yangilanadi (dizayn: «Ro‘yxat har 60 soniyada yangilanadi»). */
export const WITHDRAWALS_REFRESH_MS = 60_000;

export const withdrawalKeys = {
  all: ['finance-withdrawals'] as const,
  list: (query: WithdrawalQuery) => ['finance-withdrawals', 'list', query] as const,
  counts: (filters: WithdrawalFilters) => ['finance-withdrawals', 'counts', filters] as const,
  one: (id: string) => ['finance-withdrawals', 'one', id] as const,
  min: ['finance-withdrawals-settings', 'min'] as const,
};

const live = { refetchInterval: WITHDRAWALS_REFRESH_MS, placeholderData: keepPreviousData, retry: 1 } as const;

export function useWithdrawalsQuery(query: WithdrawalQuery, enabled = true) {
  return useQuery({ queryKey: withdrawalKeys.list(query), queryFn: ({ signal }) => getWithdrawals(query, signal), enabled, ...live });
}

/** Holat bo'yicha eng yangi 100 ta so'rov (sarlavha, «To‘lovga tayyor», median, «So‘nggi amallar»). */
export function useStatusListQuery(status: WithdrawalQuery['status'], filters: WithdrawalFilters = {}, enabled = true) {
  return useWithdrawalsQuery({ status, page: 1, limit: PAGE_MAX, ...filters }, enabled);
}

export function useWithdrawalCountsQuery(filters: WithdrawalFilters) {
  return useQuery({ queryKey: withdrawalKeys.counts(filters), queryFn: ({ signal }) => getWithdrawalCounts(filters, signal), ...live });
}

export function useWithdrawalQuery(id: string | null | undefined) {
  return useQuery({ queryKey: withdrawalKeys.one(id ?? ''), queryFn: ({ signal }) => findWithdrawal(String(id), signal), enabled: Boolean(id), refetchInterval: WITHDRAWALS_REFRESH_MS, retry: 1 });
}

export function useWithdrawalMinQuery() {
  return useQuery({ queryKey: withdrawalKeys.min, queryFn: ({ signal }) => getWithdrawalMin(signal), staleTime: 10 * 60_000, retry: false });
}

/**
 * Amaldan keyin ro'yxatlar qayta so'raladi, lekin kutilmaydi: kutilsa, so'rov tabdan chiqib panel almashadi (unmount)
 * va `mutate` dagi `onSuccess` (toast) chaqirilmay qoladi. JShShIR navbati ham yangilanadi (oxirgi pul yechish).
 */
function useInvalidateWithdrawals() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: withdrawalKeys.all });
    void client.invalidateQueries({ queryKey: ['self-employed'] });
  };
}

export function useApproveWithdrawalMutation() {
  const invalidate = useInvalidateWithdrawals();
  return useMutation({ mutationFn: approveWithdrawal, onSettled: invalidate });
}

/** Ommaviy tasdiq: har so'rov alohida `approve` (audit ham alohida); bittasi yiqilsa, qolganlari davom etadi. */
export function useBulkApproveMutation() {
  const invalidate = useInvalidateWithdrawals();
  return useMutation({
    mutationFn: async (ids: readonly string[]) => {
      const results = [];
      for (const id of ids) {
        try {
          results.push({ id, ok: true as const, data: await approveWithdrawal(id) });
        } catch (error) {
          results.push({ id, ok: false as const, error });
        }
      }
      return results;
    },
    onSettled: invalidate,
  });
}

export function useRejectWithdrawalMutation() {
  const invalidate = useInvalidateWithdrawals();
  return useMutation({ mutationFn: rejectWithdrawal, onSettled: invalidate });
}

export function useMarkPaidMutation() {
  const invalidate = useInvalidateWithdrawals();
  return useMutation({ mutationFn: markWithdrawalPaid, onSettled: invalidate });
}

export function usePayoutResultMutation() {
  const invalidate = useInvalidateWithdrawals();
  return useMutation({ mutationFn: setPayoutResult, onSettled: invalidate });
}

export function useMarkFailedMutation() {
  const invalidate = useInvalidateWithdrawals();
  return useMutation({ mutationFn: markWithdrawalFailed, onSettled: invalidate });
}
