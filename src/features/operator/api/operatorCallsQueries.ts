import { keepPreviousData } from '@tanstack/react-query';
import { useLiveQuery } from '../../../shared/api/liveQuery';
import type { OperatorCallsQuery } from '../model/operatorCallsTypes';
import { getOperatorAttemptsOfPeriod, getOperatorCallCounts, getOperatorCalls } from './operatorCallsApi';

export const operatorCallsKeys = {
  all: ['operator', 'calls'] as const,
  list: (query: OperatorCallsQuery) => ['operator', 'calls', 'list', query] as const,
  counts: (query: Omit<OperatorCallsQuery, 'tab' | 'page' | 'limit'>) => ['operator', 'calls', 'counts', query] as const,
  attempts: (from: string, to: string) => ['operator', 'calls', 'attempts', from, to] as const,
};

/** Qo'ng'iroq tugagach yozuv shu ro'yxatga qo'shiladi — har 30 s yangilanadi (60 s — xatoda qayta urinish). */
const CALLS_INTERVAL_MS = 30_000;

export const useOperatorCallsQuery = (query: OperatorCallsQuery, enabled = true) => useLiveQuery({
  queryKey: operatorCallsKeys.list(query),
  queryFn: ({ signal }) => getOperatorCalls(query, signal),
  placeholderData: keepPreviousData,
  intervalMs: CALLS_INTERVAL_MS,
  enabled,
});

export const useOperatorCallCountsQuery = (query: Omit<OperatorCallsQuery, 'tab' | 'page' | 'limit'>, enabled = true) => useLiveQuery({
  queryKey: operatorCallsKeys.counts(query),
  queryFn: ({ signal }) => getOperatorCallCounts(query, signal),
  placeholderData: keepPreviousData,
  intervalMs: CALLS_INTERVAL_MS,
  enabled,
});

/** Qatorlarni to'ldirish (mahsulot, natija izohi) — backend qo'ng'iroqda taklif maydonlarini bermaguncha. */
export const useOperatorPeriodAttemptsQuery = (from: string, to: string, enabled = true) => useLiveQuery({
  queryKey: operatorCallsKeys.attempts(from, to),
  queryFn: ({ signal }) => getOperatorAttemptsOfPeriod(from, to, signal),
  intervalMs: CALLS_INTERVAL_MS,
  enabled,
});
