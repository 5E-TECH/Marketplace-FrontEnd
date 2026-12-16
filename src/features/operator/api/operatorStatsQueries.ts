import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useLiveQuery } from '../../../shared/api/liveQuery';
import { getOperatorAttemptsForStats, getOperatorStatsDays, getOperatorStatsView } from './operatorStatsApi';

export const operatorStatsKeys = {
  all: ['operator', 'stats-page'] as const,
  stats: (from: string, to: string) => ['operator', 'stats-page', 'stats', from, to] as const,
  attempts: (from: string, to: string) => ['operator', 'stats-page', 'attempts', from, to] as const,
  days: (from: string, to: string) => ['operator', 'stats-page', 'days', from, to] as const,
};

/** OPR-7: «Har daqiqada yangilanadi» — 60 s (BE-28 TC3 «bir daqiqada»). */
const STATS_INTERVAL_MS = 60_000;

export const useOperatorStatsViewQuery = (from: string, to: string, enabled = true) => useLiveQuery({
  queryKey: operatorStatsKeys.stats(from, to),
  queryFn: ({ signal }) => getOperatorStatsView(from, to, signal),
  placeholderData: keepPreviousData,
  intervalMs: STATS_INTERVAL_MS,
  enabled,
});

export const useOperatorStatsAttemptsQuery = (from: string, to: string, enabled = true) => useLiveQuery({
  queryKey: operatorStatsKeys.attempts(from, to),
  queryFn: ({ signal }) => getOperatorAttemptsForStats(from, to, signal),
  intervalMs: STATS_INTERVAL_MS,
  enabled,
});

/** Kunlar jadvali: davr almashganda so'raladi (zaxira yo'lida kuniga bitta so'rov — har daqiqada emas, 5 daqiqada). */
export const useOperatorStatsDaysQuery = (from: string, to: string, enabled = true) => useQuery({
  queryKey: operatorStatsKeys.days(from, to),
  queryFn: ({ signal }) => getOperatorStatsDays(from, to, signal),
  placeholderData: keepPreviousData,
  refetchInterval: 5 * 60_000,
  staleTime: 60_000,
  enabled,
});
