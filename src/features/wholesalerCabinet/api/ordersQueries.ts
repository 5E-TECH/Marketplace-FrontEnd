import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query';
import type { ProductSales } from '../model/cabinetTypes';
import type { WholesalerOrderParams } from '../model/orderTypes';
import { getProductReturns, getProductSales } from './cabinetApi';
import { cabinetKeys } from './cabinetQueries';
import { getStockReturnActs, getWholesalerOrder, getWholesalerOrders } from './ordersApi';

/** Buyurtmalar va topshirish aktlari (taklif) — `cabinet` kaliti ostida: rol almashganda birga tozalanadi. */
export const orderKeys = {
  all: ['cabinet', 'orders'] as const,
  list: (params: WholesalerOrderParams) => ['cabinet', 'orders', 'list', params] as const,
  detail: (id: string) => ['cabinet', 'orders', 'detail', id] as const,
  returnActs: ['cabinet', 'stock', 'return-acts'] as const,
};

/** Taklif §1: 404 — qayta urinmaydi (sahifa «server hali bermaydi» deydi); 60 s da yangilanadi. */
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

/** Taklif §2: holat tarixi va pul yozuvlari. */
export function useWholesalerOrderQuery(id: string | null) {
  return useQuery({ queryKey: orderKeys.detail(id ?? ''), queryFn: ({ signal }) => getWholesalerOrder(id ?? '', signal), enabled: Boolean(id), retry: false, staleTime: 30_000 });
}

/** Taklif §3: brakni optovikka topshirish aktlari. */
export function useStockReturnActsQuery(enabled = true) {
  return useQuery({ queryKey: orderKeys.returnActs, queryFn: ({ signal }) => getStockReturnActs(signal), enabled, retry: false, staleTime: 30_000 });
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

/** BE-25 `GET /wholesaler/products/:id/returns` — har mahsulot (qaytganlar sahifasi). */
export function useProductReturnsQueries(productIds: readonly string[], enabled = true) {
  return useQueries({
    queries: productIds.map((id) => ({
      queryKey: cabinetKeys.returns(id),
      queryFn: ({ signal }: { signal: AbortSignal }) => getProductReturns(id, signal),
      enabled,
      retry: false,
      staleTime: 30_000,
      refetchInterval: 60_000,
    })),
    combine: (results) => ({
      data: results.every((result) => result.data) ? results.map((result, index) => ({ productId: productIds[index], ...(result.data as NonNullable<typeof result.data>) })) : null,
      pending: results.some((result) => result.isPending),
      error: results.find((result) => result.isError)?.error ?? null,
      refetch: () => Promise.all(results.map((result) => result.refetch())),
    }),
  });
}
