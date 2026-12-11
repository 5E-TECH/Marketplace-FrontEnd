import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getAccountsPage } from '../../staff/api/staffApi';
import type { SelfEmployedQuery } from '../model/selfEmployedTypes';
import { approveSelfEmployed, getSelfEmployed, getSelfEmployedPage, getSellerDirectory, rejectSelfEmployed } from './selfEmployedApi';

/** Navbat har 60 soniyada yangilanadi (dizayn: «Navbat har 60 soniyada yangilanadi»). */
const REFRESH_MS = 60_000;

export const selfEmployedKeys = {
  all: ['self-employed'] as const,
  page: (query: SelfEmployedQuery) => ['self-employed', 'page', query] as const,
  one: (id: string) => ['self-employed', 'one', id] as const,
  directory: ['self-employed', 'directory'] as const,
};

export function useSelfEmployedPageQuery(query: SelfEmployedQuery) {
  return useQuery({
    queryKey: selfEmployedKeys.page(query),
    queryFn: ({ signal }) => getSelfEmployedPage(query, signal),
    placeholderData: keepPreviousData,
    refetchInterval: REFRESH_MS,
    retry: 1,
  });
}

export function useSelfEmployedQuery(id: string | null | undefined) {
  return useQuery({ queryKey: selfEmployedKeys.one(id ?? ''), queryFn: ({ signal }) => getSelfEmployed(String(id), signal), enabled: Boolean(id), retry: 1 });
}

/** affiliateId → ism va JShShIR maqomi (5 daqiqa kesh; qaror qilinganda yangilanadi). */
export function useSellerDirectoryQuery(enabled = true) {
  return useQuery({ queryKey: selfEmployedKeys.directory, queryFn: ({ signal }) => getSellerDirectory(signal), enabled, staleTime: 5 * 60_000, retry: 1 });
}

/** «Sotuvchilar 41» yorlig'i — sotuvchi hisoblari soni (admin `GET /admin/users?role=AFFILIATE`). */
export function useSellerCountQuery(enabled: boolean) {
  return useQuery({
    queryKey: ['self-employed', 'seller-count'] as const,
    queryFn: async ({ signal }) => (await getAccountsPage({ role: 'AFFILIATE', page: 1, limit: 1 }, signal)).total,
    enabled,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

/** Qarordan keyin navbat va pul yechish ro'yxati qayta so'raladi — kutilmaydi (panel almashsa ham toast chiqadi). */
function useInvalidateReview() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: selfEmployedKeys.all });
    void client.invalidateQueries({ queryKey: ['finance-withdrawals'] });
  };
}

export function useApproveSelfEmployedMutation() {
  const invalidate = useInvalidateReview();
  return useMutation({ mutationFn: approveSelfEmployed, onSettled: invalidate });
}

export function useRejectSelfEmployedMutation() {
  const invalidate = useInvalidateReview();
  return useMutation({ mutationFn: rejectSelfEmployed, onSettled: invalidate });
}
