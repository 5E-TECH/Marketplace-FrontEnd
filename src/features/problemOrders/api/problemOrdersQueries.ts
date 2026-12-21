import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLiveQuery } from '../../../shared/api/liveQuery';
import type { ProblemOrdersQuery } from '../model/problemOrderTypes';
import { getProblemOrderHistory, getProblemOrders, resolveProblemOrder } from './problemOrdersApi';

export const problemOrderKeys = {
  all: ['problem-orders'] as const,
  list: (query: ProblemOrdersQuery) => ['problem-orders', 'list', query] as const,
  history: (orderId: string) => ['problem-orders', 'history', orderId] as const,
};

/** Ro'yxat buyurtmalar ro'yxati bilan bir xil — har 60 soniyada yangilanadi. */
export const PROBLEM_ORDERS_INTERVAL_MS = 60_000;

export function useProblemOrdersQuery(query: ProblemOrdersQuery, enabled = true) {
  return useLiveQuery({
    queryKey: problemOrderKeys.list(query),
    queryFn: ({ signal }) => getProblemOrders(query, signal),
    placeholderData: keepPreviousData,
    intervalMs: PROBLEM_ORDERS_INTERVAL_MS,
    enabled,
  });
}

export function useProblemHistoryQuery(orderId: string) {
  return useQuery({ queryKey: problemOrderKeys.history(orderId), queryFn: ({ signal }) => getProblemOrderHistory(orderId, signal), enabled: Boolean(orderId) });
}

/**
 * «Hal qilindi»: muvaffaqiyat yoki 409 (allaqachon hal qilingan) dan keyin ro'yxat, tab sonlari va tarix yangilanadi —
 * qator ro'yxatdan chiqadi. Kutilmaydi: oyna yopilib, qator o'chib ketadi.
 */
export function useResolveProblemMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: resolveProblemOrder,
    onSettled: () => {
      void client.invalidateQueries({ queryKey: problemOrderKeys.all });
    },
  });
}
