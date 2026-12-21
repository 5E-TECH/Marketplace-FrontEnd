import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useLiveQuery } from '../../../shared/api/liveQuery';
import { useLotsQuery } from '../../inbound/api/inboundQueries';
import { batchesFromLots, cellsFromStock } from '../lib/skuView';
import type { CellsDirectory, MovementParams, SkuBatches, SkuRow } from '../model/skuCellsTypes';
import {
  createAdjustRequest,
  createCells,
  deleteCell,
  getCells,
  getMovements,
  getSkuBatches,
  getSkuRows,
  markCellLabels,
  moveSku,
  renameCell,
} from './skuCellsApi';

/**
 * Kalitlar: qoldiq, partiyalar va harakatlar `admin-inventory` ostida — FE-16 qabul yakunlansa (u shu kalitni
 * yangilaydi) SKU sahifasi ham yangilanadi.
 */
export const skuCellsKeys = {
  skus: ['admin-inventory', 'sku-cells'] as const,
  batches: (variantId: string) => ['admin-inventory', 'sku-batches', variantId] as const,
  movements: (params: MovementParams) => ['admin-inventory', 'sku-movements', params] as const,
  movementPages: (params: Omit<MovementParams, 'page'>) => ['admin-inventory', 'sku-movement-pages', params] as const,
  cells: ['warehouse-cells'] as const,
};

export function useSkuRowsQuery() {
  return useLiveQuery({ queryKey: skuCellsKeys.skus, queryFn: ({ signal }) => getSkuRows(signal) });
}

/** Kod bo'yicha SKU topish uchun (yig'ishdagi noto'g'ri SKU bloki): faqat kerak bo'lganda, jonli yangilanishsiz. */
export function useSkuLookup(enabled: boolean) {
  return useQuery({ queryKey: skuCellsKeys.skus, queryFn: ({ signal }) => getSkuRows(signal), enabled, staleTime: 60_000 });
}

/** Ma'lumotnoma (taklif); `data === null` — server hali bermaydi. */
export function useCellsQuery(enabled = true) {
  return useLiveQuery({ queryKey: skuCellsKeys.cells, queryFn: ({ signal }) => getCells(signal), enabled });
}

/** Yacheykalar: server ma'lumotnomasi yoki (404) qoldiqdagi yacheykalar — soxta bo'sh yacheykasiz. */
export function useCellsDirectory(skus: SkuRow[] | undefined) {
  const cells = useCellsQuery();
  const data = useMemo<CellsDirectory | undefined>(() => {
    if (cells.data) return { source: 'server', items: cells.data };
    if (cells.data === null && skus) return { source: 'stock', items: cellsFromStock(skus) };
    return undefined;
  }, [cells.data, skus]);
  return { ...cells, data };
}

/** Partiyalar: server (taklif) yoki muddatli partiyalar real `lots` dan. */
export function useSkuBatches(variantId: string) {
  const batches = useQuery({
    queryKey: skuCellsKeys.batches(variantId),
    queryFn: ({ signal }) => getSkuBatches(variantId, signal),
    enabled: Boolean(variantId),
  });
  const lots = useLotsQuery();
  const fallback = batches.data === null;
  const data = useMemo<SkuBatches | undefined>(() => {
    if (batches.data) return { source: 'server', items: batches.data };
    if (!fallback || !lots.data) return undefined;
    const items = batchesFromLots(lots.data, variantId);
    return { source: items.length ? 'lots' : 'none', items };
  }, [batches.data, fallback, lots.data, variantId]);
  return {
    data,
    isPending: batches.isPending || (fallback && lots.isPending),
    isError: batches.isError || (fallback && lots.isError && !lots.data),
    error: batches.error ?? (fallback ? lots.error : null),
    refetch: () => Promise.all([batches.refetch(), fallback ? lots.refetch() : null]),
  };
}

export function useMovementsQuery(params: MovementParams | null) {
  return useQuery({
    queryKey: skuCellsKeys.movements(params ?? { variantId: '', page: 1, limit: 1 }),
    queryFn: ({ signal }) => getMovements(params!, signal),
    enabled: Boolean(params?.variantId),
    placeholderData: keepPreviousData,
  });
}

/** «Hamma harakatlar»: sahifalab (`limit` ≤ 100), «Yana yuklash» bilan. */
export function useMovementPages(params: Omit<MovementParams, 'page'>) {
  return useInfiniteQuery({
    queryKey: skuCellsKeys.movementPages(params),
    queryFn: ({ pageParam, signal }) => getMovements({ ...params, page: pageParam }, signal),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (pages.reduce((sum, page) => sum + page.items.length, 0) < last.total && last.items.length > 0 ? pages.length + 1 : undefined),
    enabled: Boolean(params.variantId),
    placeholderData: keepPreviousData,
  });
}

function useSyncAll() {
  const client = useQueryClient();
  return () => Promise.all([
    client.invalidateQueries({ queryKey: skuCellsKeys.cells }),
    client.invalidateQueries({ queryKey: ['admin-inventory'] }),
  ]);
}

export function useCreateCellsMutation() {
  const sync = useSyncAll();
  return useMutation({ mutationFn: createCells, onSuccess: sync });
}

export function useRenameCellMutation() {
  const sync = useSyncAll();
  return useMutation({ mutationFn: renameCell, onSuccess: sync });
}

export function useDeleteCellMutation() {
  const sync = useSyncAll();
  return useMutation({ mutationFn: deleteCell, onSuccess: sync });
}

export function useMarkCellLabelsMutation() {
  const sync = useSyncAll();
  return useMutation({ mutationFn: markCellLabels, onSuccess: sync });
}

export function useMoveSkuMutation() {
  const sync = useSyncAll();
  return useMutation({ mutationFn: moveSku, onSuccess: sync });
}

export function useAdjustRequestMutation() {
  const sync = useSyncAll();
  return useMutation({ mutationFn: createAdjustRequest, onSuccess: sync });
}
