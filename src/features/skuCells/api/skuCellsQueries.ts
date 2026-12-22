import { keepPreviousData, useInfiniteQuery, useMutation, useQueries, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useLiveQuery } from '../../../shared/api/liveQuery';
import { batchesFromLots, cellsFromStock, cellsNeedingItems, withCellItems, withStockSkus } from '../lib/skuView';
import type { CellSku, CellsDirectory, CodeLookup, MovementParams, SkuBatches, SkuDetail, SkuRow } from '../model/skuCellsTypes';
import {
  createAdjustRequest,
  createCells,
  getCells,
  getMovements,
  getSkuBatches,
  getSkuLabelSize,
  getSkuRows,
  lookupCode,
  markCellLabels,
  moveSku,
  updateCell,
} from './skuCellsApi';

/**
 * Kalitlar: qoldiq, kod skani, partiyalar va harakatlar `admin-inventory` ostida — FE-16 qabul yakunlansa (u shu kalitni
 * yangilaydi) SKU sahifasi ham yangilanadi; ko'chirishdan keyin ham shu prefiks yangilanadi.
 */
export const skuCellsKeys = {
  skus: ['admin-inventory', 'sku-cells'] as const,
  lookup: (code: string, type: 'sku' | 'cell' | null) => ['admin-inventory', 'sku-lookup', code, type] as const,
  detail: (variantId: string) => ['admin-inventory', 'sku-detail', variantId] as const,
  batches: (variantId: string) => ['admin-inventory', 'sku-batches', variantId] as const,
  movements: (params: MovementParams) => ['admin-inventory', 'sku-movements', params] as const,
  movementPages: (params: Omit<MovementParams, 'page'>) => ['admin-inventory', 'sku-movement-pages', params] as const,
  cells: ['warehouse-cells'] as const,
  labelSize: ['warehouse-sku-label-size'] as const,
};

export function useSkuRowsQuery() {
  return useLiveQuery({ queryKey: skuCellsKeys.skus, queryFn: ({ signal }) => getSkuRows(signal) });
}

/** Kod skani natijasi tegishli kalitlarga ham yoziladi: SKU kartasi va yacheyka kartasi qayta so'ramaydi. */
function seedLookup(client: QueryClient, result: CodeLookup | null) {
  if (result?.kind === 'sku') client.setQueryData(skuCellsKeys.detail(result.sku.variantId), result.sku);
  if (result?.kind === 'cell') client.setQueryData(skuCellsKeys.lookup(result.cell.code, 'cell'), result);
}

/** BE-59 kod skani (`GET /warehouse/sku/{code}`); `null` — server bermaydi (eski backend). */
export function useCodeLookup(code: string | null, type: 'sku' | 'cell' | null = null, enabled = true) {
  const client = useQueryClient();
  const value = code?.trim() ?? '';
  return useQuery({
    queryKey: skuCellsKeys.lookup(value, type),
    queryFn: async ({ signal }) => {
      const result = await lookupCode(value, type ?? undefined, signal);
      seedLookup(client, result);
      return result;
    },
    enabled: enabled && value.length > 0 && value.length <= 100,
    staleTime: 5_000,
    retry: false,
  });
}

/**
 * SKU kartasi uchun BE-59 holati (yacheykalar bo'yicha dona, partiyalar va ularning yacheykasi). Kod — SKU (aniq),
 * bo'lmasa shtrix-kod; `null` — server bermadi yoki tovar katalogda topilmadi (qoldiq qatori ishlatiladi).
 */
export function useSkuDetail(row: Pick<SkuRow, 'variantId' | 'sku' | 'barcode'> | null) {
  const code = row?.sku ?? row?.barcode ?? '';
  return useQuery({
    queryKey: skuCellsKeys.detail(row?.variantId ?? ''),
    queryFn: async ({ signal }): Promise<SkuDetail | null> => {
      const result = await lookupCode(code, row?.sku ? 'sku' : undefined, signal);
      return result?.kind === 'sku' && result.sku.variantId === row?.variantId ? result.sku : null;
    },
    enabled: Boolean(row?.variantId && code),
    staleTime: 5_000,
    retry: false,
  });
}

/** Kod bo'yicha SKU topish uchun (yig'ishdagi noto'g'ri SKU bloki): faqat kerak bo'lganda, jonli yangilanishsiz. */
export function useSkuLookup(enabled: boolean) {
  return useQuery({ queryKey: skuCellsKeys.skus, queryFn: ({ signal }) => getSkuRows(signal), enabled, staleTime: 60_000 });
}

/** BE-59 ma'lumotnoma; `data === null` — server bermaydi (eski backend, 404). */
export function useCellsQuery(enabled = true) {
  return useLiveQuery({ queryKey: skuCellsKeys.cells, queryFn: ({ signal }) => getCells(signal), enabled });
}

/** `useQueries` natijasidan faqat ma'lumot (barqaror funksiya — natija keraksiz qayta hisoblanmaydi). */
const lookupData = (results: ReadonlyArray<{ data: CodeLookup | null | undefined }>) => results.map((result) => result.data);

/**
 * Yacheykalar: server ma'lumotnomasi yoki (404) qoldiqdagi yacheykalar — soxta bo'sh yacheykasiz. Tovar nomlari —
 * qoldiqdagi asosiy yacheykadan; sonlar mos kelmagan yacheykalarda (tovar ko'chirilgan) — yacheyka skanidan (BE-59).
 */
export function useCellsDirectory(skus: SkuRow[] | undefined) {
  const client = useQueryClient();
  const cells = useCellsQuery();
  const base = useMemo(() => (cells.data ? withStockSkus(cells.data.items, skus) : null), [cells.data, skus]);
  const needed = useMemo(() => (base && skus ? cellsNeedingItems(base) : []), [base, skus]);
  const lookups = useQueries({
    queries: needed.map((code) => ({
      queryKey: skuCellsKeys.lookup(code, 'cell'),
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const result = await lookupCode(code, 'cell', signal);
        seedLookup(client, result);
        return result;
      },
      staleTime: 5_000,
      retry: false,
    })),
    combine: lookupData,
  });
  const data = useMemo<CellsDirectory | undefined>(() => {
    if (cells.data && base) {
      const found = new Map<string, CellSku[]>();
      lookups.forEach((result, index) => { if (result?.kind === 'cell') found.set(needed[index], result.cell.skus); });
      return { source: 'server', items: withCellItems(base, found, skus ?? []), labels: cells.data.labels };
    }
    if (cells.data === null && skus) return { source: 'stock', items: cellsFromStock(skus), labels: false };
    return undefined;
  }, [cells.data, base, needed, lookups, skus]);
  return { ...cells, data };
}

/** Partiyalar: server (taklif §7) yoki muddatli partiyalar BE-59 kod skanidan. */
export function useSkuBatches(row: SkuRow) {
  const batches = useQuery({
    queryKey: skuCellsKeys.batches(row.variantId),
    queryFn: ({ signal }) => getSkuBatches(row.variantId, signal),
    enabled: Boolean(row.variantId),
  });
  const fallback = batches.data === null;
  const detail = useSkuDetail(fallback ? row : null);
  const data = useMemo<SkuBatches | undefined>(() => {
    if (batches.data) return { source: 'server', items: batches.data };
    if (!fallback || detail.data === undefined) return undefined;
    const items = batchesFromLots(detail.data?.lots ?? []);
    return { source: items.length ? 'lots' : 'none', items };
  }, [batches.data, fallback, detail.data]);
  return {
    data,
    isPending: batches.isPending || (fallback && detail.isPending),
    isError: batches.isError || (fallback && detail.isError && detail.data === undefined),
    error: batches.error ?? (fallback ? detail.error : null),
    refetch: () => Promise.all([batches.refetch(), fallback ? detail.refetch() : null]),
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

/** BE-59 SKU yorlig'i o'lchami (termo printer). */
export function useSkuLabelSize() {
  return useQuery({ queryKey: skuCellsKeys.labelSize, queryFn: ({ signal }) => getSkuLabelSize(signal), staleTime: 300_000, retry: false });
}

function useSyncAll() {
  const client = useQueryClient();
  return () => Promise.all([
    client.invalidateQueries({ queryKey: skuCellsKeys.cells }),
    client.invalidateQueries({ queryKey: ['admin-inventory'] }),
  ]);
}

/** Bir nechta manzil — ketma-ket; o'rtada xato bo'lsa ham qo'shilganlari ro'yxatda ko'rinsin (`onSettled`). */
export function useCreateCellsMutation() {
  const sync = useSyncAll();
  return useMutation({ mutationFn: createCells, onSettled: sync });
}

export function useUpdateCellMutation() {
  const sync = useSyncAll();
  return useMutation({ mutationFn: updateCell, onSuccess: sync });
}

export function useMarkCellLabelsMutation() {
  const sync = useSyncAll();
  return useMutation({ mutationFn: markCellLabels, onSuccess: sync });
}

export function useMoveSkuMutation() {
  const client = useQueryClient();
  const sync = useSyncAll();
  return useMutation({
    mutationFn: moveSku,
    onSuccess: (detail) => {
      // Javob — SKU ning yangi holati: karta darhol yangi yacheykani ko'rsatadi, qolgani fonda yangilanadi.
      client.setQueryData(skuCellsKeys.detail(detail.variantId), detail);
      return sync();
    },
  });
}

export function useAdjustRequestMutation() {
  const sync = useSyncAll();
  return useMutation({ mutationFn: createAdjustRequest, onSuccess: sync });
}
