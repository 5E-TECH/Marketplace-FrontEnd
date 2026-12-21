import { keepPreviousData, useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query';
import type { ProductSales } from '../model/cabinetTypes';
import type { WholesalerOrderParams, WholesalerReturnParams } from '../model/orderTypes';
import { getProductSales } from './cabinetApi';
import { cabinetKeys } from './cabinetQueries';
import { getWholesalerOrder, getWholesalerOrders, getWholesalerReturns } from './ordersApi';

/** Buyurtmalar va qaytganlar — `cabinet` kaliti ostida: rol almashganda birga tozalanadi. */
export const orderKeys = {
  all: ['cabinet', 'orders'] as const,
  list: (params: WholesalerOrderParams) => ['cabinet', 'orders', 'list', params] as const,
  pages: (params: Omit<WholesalerOrderParams, 'page'>) => ['cabinet', 'orders', 'pages', params] as const,
  detail: (id: string) => ['cabinet', 'orders', 'detail', id] as const,
  returns: (params: WholesalerReturnParams) => ['cabinet', 'returns', params] as const,
};

/** BE-61 ro'yxat: 404 (eski backend — yo'l yo'q) qayta urinmaydi, sahifa «server hali bermaydi» deydi; 60 s da yangilanadi. */
export function useWholesalerOrdersQuery(params: WholesalerOrderParams, enabled = true) {
  return useQuery({
    queryKey: orderKeys.list(params),
    queryFn: ({ signal }) => getWholesalerOrders(params, signal),
    enabled,
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
}

/**
 * Telefon «Yana 10 ta» (optovik-buyurtmalar.mobil): sahifalar ketma-ket qo'shiladi — har so'rov `limit` o'zgarmaydi
 * (backend chegarasi 100 dan oshmaydi), keyingi sahifa faqat yuklangani jamidan kam bo'lsa.
 */
export function useWholesalerOrderPages(params: Omit<WholesalerOrderParams, 'page'>, enabled = true) {
  return useInfiniteQuery({
    queryKey: orderKeys.pages(params),
    queryFn: ({ pageParam, signal }) => getWholesalerOrders({ ...params, page: pageParam }, signal),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (pages.reduce((sum, page) => sum + page.items.length, 0) < last.total && last.items.length > 0 ? pages.length + 1 : undefined),
    enabled,
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
}

/** Taklif §2: holat tarixi va pul yozuvlari. */
export function useWholesalerOrderQuery(id: string | null) {
  return useQuery({ queryKey: orderKeys.detail(id ?? ''), queryFn: ({ signal }) => getWholesalerOrder(id ?? '', signal), enabled: Boolean(id), retry: false, staleTime: 30_000 });
}

/** BE-61 qaytganlar: posilkalar (tur, mahsulot, sahifa) va OT-aktlar. */
export function useWholesalerReturnsQuery(params: WholesalerReturnParams, enabled = true) {
  return useQuery({
    queryKey: orderKeys.returns(params),
    queryFn: ({ signal }) => getWholesalerReturns(params, signal),
    enabled,
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
}

export interface SalesSlice {
  productId: string;
  from: string;
  to: string;
}

/**
 * BE-25 `GET /wholesaler/products/:id/sales` — har mahsulot va har davr bo'lagi (≤ 366 kun) alohida; KPI va «Sotuv
 * hisoboti» shulardan yig'iladi (sahifa o'zi sanamaydi).
 */
export function useSalesSlicesQueries(slices: readonly SalesSlice[], enabled = true) {
  return useQueries({
    queries: slices.map((slice) => ({
      queryKey: cabinetKeys.sales(slice.productId, slice.from, slice.to),
      queryFn: ({ signal }: { signal: AbortSignal }) => getProductSales(slice.productId, { from: slice.from, to: slice.to }, signal),
      enabled,
      retry: false,
      staleTime: 30_000,
      refetchInterval: 60_000,
    })),
    combine: (results) => ({
      data: results.every((result) => result.data) ? results.map((result) => result.data as ProductSales) : null,
      pending: results.some((result) => result.isPending),
      error: results.find((result) => result.isError)?.error ?? null,
      fetching: results.some((result) => result.isFetching),
      updatedAt: Math.max(0, ...results.map((result) => result.dataUpdatedAt)),
      refetch: () => Promise.all(results.map((result) => result.refetch())),
    }),
  });
}
