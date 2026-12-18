import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLiveQuery } from '../../../shared/api/liveQuery';
import type { SellerLead, SellerLeadsPage, SellerLeadsQuery } from '../model/sellerLeadsTypes';
import { getSellerLeadDetail, getSellerLeads } from './sellerLeadsApi';

/** «Real vaqtda» (sotuvchi-lidlar): ro'yxat 30 soniyada yangilanadi; filtr o'zgarsa eski sahifa ko'rinib turadi. */
export function useSellerLeadsQuery(query: SellerLeadsQuery) {
  return useLiveQuery<SellerLeadsPage>({
    queryKey: ['affiliate', 'leads', 'list', query],
    queryFn: ({ signal }) => getSellerLeads(query, signal),
    placeholderData: keepPreviousData,
  });
}

/** Keshdagi ro'yxatlardan lid qatori (tafsilot taklif endpointi yo'q bo'lsa — shu qatordan). */
export function useCachedLead(id: string | null): SellerLead | null {
  const client = useQueryClient();
  if (!id) return null;
  for (const [, page] of client.getQueriesData<SellerLeadsPage>({ queryKey: ['affiliate', 'leads', 'list'] })) {
    const found = page?.items.find((lead) => lead.id === id);
    if (found) return found;
  }
  return null;
}

export function useSellerLeadDetailQuery(id: string | null, row: SellerLead | null, today: string) {
  return useQuery({
    queryKey: ['affiliate', 'leads', 'detail', id, row?.status ?? null, row?.orderStatus ?? null, row?.commissionState ?? null],
    queryFn: ({ signal }) => getSellerLeadDetail(id as string, row, today, signal),
    enabled: Boolean(id),
    staleTime: 30_000,
    retry: false,
  });
}
