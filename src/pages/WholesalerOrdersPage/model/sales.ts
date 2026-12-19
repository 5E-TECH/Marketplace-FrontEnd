import { useMemo } from 'react';
import { useSalesSlicesQueries, type SalesSlice } from '../../../features/wholesalerCabinet/api/ordersQueries';
import { periodRange } from '../../../features/wholesalerCabinet/lib/moneyView';
import { allTimeSummary, periodChunks, pilotStart, sumSales, type SalesSummary } from '../../../features/wholesalerCabinet/lib/ordersView';
import type { CabinetProduct } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import type { PeriodKey } from './filters';

/** Davr → sotuv so'rovi oralig'i: «Barchasi» — pilot boshidan (birinchi mahsulot kuni) bugungacha. */
export function salesRange(period: PeriodKey, products: readonly Pick<CabinetProduct, 'createdAt'>[], today: string) {
  return period === 'all' ? { from: pilotStart(products, today), to: today } : periodRange(period, today);
}

const shapeOf = (allTime: boolean, summary: SalesSummary) => (allTime ? allTimeSummary(summary) : summary);

export interface SalesState {
  /** Mahsulot bo'yicha (hisobot qatorlari) va jami. */
  byProduct: Map<string, SalesSummary> | null;
  total: SalesSummary | null;
  pending: boolean;
  error: unknown;
  updatedAt: number;
  refetch: () => void;
}

/**
 * Har mahsulot va har 366 kunlik bo'lak uchun `GET /wholesaler/products/:id/sales` (BE-25) — KPI va «Sotuv hisoboti»
 * shu javoblardan yig'iladi (server hisobi; sahifa o'zi sanamaydi).
 */
export function useSales(products: readonly CabinetProduct[] | undefined, productIds: readonly string[], period: PeriodKey, today: string, enabled = true): SalesState {
  const range = products ? salesRange(period, products, today) : null;
  const from = range?.from ?? '';
  const to = range?.to ?? '';
  const slices = useMemo<SalesSlice[]>(() => {
    const chunks = from && to ? periodChunks(from, to) : [];
    return productIds.flatMap((productId) => chunks.map((chunk) => ({ productId, ...chunk })));
  }, [productIds, from, to]);
  const result = useSalesSlicesQueries(slices, enabled && Boolean(products));
  // «Barchasi» — sizga yozilgan pilotdan beri (`lifetime`): panel «Sotilgan» va moliya bilan bir xil (OPT-3, TC4).
  const allTime = period === 'all';
  const byProduct = useMemo(() => {
    if (!result.data) return null;
    const map = new Map<string, SalesSummary>();
    productIds.forEach((productId) => {
      map.set(productId, shapeOf(allTime, sumSales(result.data?.filter((_, index) => slices[index]?.productId === productId).map((row) => ({ ...row, productId })) ?? [])));
    });
    return map;
  }, [result.data, productIds, slices, allTime]);
  const total = useMemo(() => {
    if (!result.data) return null;
    return shapeOf(allTime, sumSales(result.data.map((row, index) => ({ ...row, productId: slices[index]?.productId }))));
  }, [result.data, slices, allTime]);
  return {
    byProduct,
    total: products && !productIds.length ? sumSales([]) : total,
    pending: !products || (productIds.length > 0 && result.pending),
    error: result.error,
    updatedAt: result.updatedAt,
    refetch: () => void result.refetch(),
  };
}
