import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLiveQuery } from '../../../shared/api/liveQuery';
import { getOperatorPeriodStats, getOperatorProfile, requestBonusRevoke } from './operatorProfileApi';

export const operatorProfileKeys = {
  all: ['operator-profile'] as const,
  profile: (id: string) => ['operator-profile', 'profile', id] as const,
  stats: (id: string, from: string, to: string) => ['operator-profile', 'stats', id, from, to] as const,
};

/** «Bugun» — real vaqtda (har 30 s; uzilsa karkas «Ma’lumot yangilanmayapti» bannerini ko'rsatadi). */
export const useOperatorProfileQuery = (operatorId: string) => useLiveQuery({
  queryKey: operatorProfileKeys.profile(operatorId),
  queryFn: ({ signal }) => getOperatorProfile(operatorId, signal),
});

/** Davr jadvali va rad foizi: buyurtma yakunlangach o'zgaradi — daqiqada bir yangilanadi. */
export const useOperatorPeriodStatsQuery = (operatorId: string, range: { from: string; to: string }) => useQuery({
  queryKey: operatorProfileKeys.stats(operatorId, range.from, range.to),
  queryFn: ({ signal }) => getOperatorPeriodStats(operatorId, range, signal),
  // Davr almashganda eski jadval turadi; boshqa operator profiliga o'tilganda — yo'q.
  placeholderData: (previous, previousQuery) => (previousQuery?.queryKey[2] === operatorId ? keepPreviousData(previous) : undefined),
  refetchInterval: 60_000,
});

export function useBonusRevokeMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: requestBonusRevoke,
    onSettled: () => client.invalidateQueries({ queryKey: operatorProfileKeys.all }),
  });
}
