import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cabinetKeys } from './cabinetQueries';
import { getStockDefects, getStockInProgress, getStockMovements, requestLotReturn, type MovementParams } from './stockApi';

/** Qoldiq sahifasi kalitlari — `cabinet` ostida (rol almashganda birga tozalanadi). */
export const stockKeys = {
  all: ['cabinet', 'stock'] as const,
  movements: (params: MovementParams) => ['cabinet', 'stock', 'movements', params] as const,
  defects: ['cabinet', 'stock', 'defects'] as const,
  inProgress: ['cabinet', 'stock', 'in-progress'] as const,
};

/** Taklif §9 — 404 bo'lsa qayta urinilmaydi (jurnal bloki yashiriladi); davr almashganda eski qatorlar turadi. */
export function useStockMovementsQuery(params: MovementParams, enabled = true) {
  return useQuery({
    queryKey: stockKeys.movements(params),
    queryFn: ({ signal }) => getStockMovements(params, signal),
    enabled,
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 30_000,
  });
}

export function useStockDefectsQuery(enabled = true) {
  return useQuery({ queryKey: stockKeys.defects, queryFn: ({ signal }) => getStockDefects(signal), enabled, retry: false, staleTime: 30_000 });
}

/** Qaytish va qabul jarayoni panel bilan birga yangilanadi (1 daqiqa). */
export function useStockInProgressQuery(enabled = true) {
  return useQuery({ queryKey: stockKeys.inProgress, queryFn: ({ signal }) => getStockInProgress(signal), enabled, retry: false, staleTime: 30_000, refetchInterval: 60_000 });
}

export function useLotReturnRequestMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: requestLotReturn,
    onSuccess: () => Promise.all([client.invalidateQueries({ queryKey: cabinetKeys.lots().slice(0, 2) }), client.invalidateQueries({ queryKey: stockKeys.all })]),
  });
}
