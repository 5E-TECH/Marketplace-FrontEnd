import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LIVE_INTERVAL_MS } from '../../../shared/api/liveQuery';
import type { CountLineResult, CountListParams, InventoryCount, Maybe } from '../model/inventoryCountTypes';
import { approveCount, cancelCount, createCount, finishCount, getCount, getCounts, scanCount, setCountLine, startCount } from './inventoryCountApi';

/** Kalitlar: ro‘yxat, karta; tasdiqdan keyin qoldiq (`admin-inventory`) ham yangilanadi. */
export const countKeys = {
  all: ['inventory-counts'] as const,
  lists: ['inventory-counts', 'list'] as const,
  list: (params: CountListParams) => ['inventory-counts', 'list', params] as const,
  item: (id: string) => ['inventory-counts', 'item', id] as const,
};

/**
 * Ro‘yxat jonli (admin vazifa ochsa — omborchida chiqadi). Server yo‘li yo‘q bo‘lsa (`available: false`) so‘rov
 * qaytarilmaydi — har 30 soniyada 404 yuborilmasin.
 */
export function useCountsQuery(params: CountListParams, enabled = true) {
  return useQuery({
    queryKey: countKeys.list(params),
    queryFn: ({ signal }) => getCounts(params, signal),
    placeholderData: keepPreviousData,
    enabled,
    refetchInterval: (query) => (query.state.data?.available === false ? false : LIVE_INTERVAL_MS),
  });
}

export function useCountQuery(id: string | undefined) {
  return useQuery({ queryKey: countKeys.item(id ?? ''), queryFn: ({ signal }) => getCount(id ?? '', signal), enabled: Boolean(id) });
}

/** Javobdagi vazifa — kartaga darhol, ro‘yxatlar qayta so‘raladi (kutilmaydi: oyna yopilib ketmasin). */
function useCountSync() {
  const client = useQueryClient();
  return (count: InventoryCount) => {
    const value: Maybe<InventoryCount> = { available: true, data: count };
    client.setQueryData(countKeys.item(count.id), value);
    void client.invalidateQueries({ queryKey: countKeys.lists });
  };
}

export function useCreateCountMutation() {
  const sync = useCountSync();
  return useMutation({ mutationFn: createCount, onSuccess: sync });
}

export function useStartCountMutation() {
  const sync = useCountSync();
  return useMutation({ mutationFn: startCount, onSuccess: sync });
}

export function useFinishCountMutation() {
  const sync = useCountSync();
  return useMutation({ mutationFn: finishCount, onSuccess: sync });
}

export function useCancelCountMutation() {
  const sync = useCountSync();
  return useMutation({ mutationFn: ({ id, reason }: { id: string; reason: string }) => cancelCount(id, reason), onSuccess: sync });
}

/** Skan va qo‘lda son: qator kartadagi vazifaga darhol yoziladi (har skandan keyin butun vazifa so‘ralmaydi). */
function usePatchLine(countId: string) {
  const client = useQueryClient();
  return (result: CountLineResult) => {
    client.setQueryData<Maybe<InventoryCount>>(countKeys.item(countId), (previous) => {
      if (!previous?.available) return previous;
      const exists = previous.data.lines.some((line) => line.variantId === result.line.variantId);
      const lines = exists
        ? previous.data.lines.map((line) => (line.variantId === result.line.variantId ? result.line : line))
        : [...previous.data.lines, result.line];
      const summary = { ...previous.data.summary, lines: result.progress.lines || lines.length, counted: result.progress.counted };
      return { available: true, data: { ...previous.data, lines, summary } };
    });
  };
}

export function useScanCountMutation(countId: string) {
  const patch = usePatchLine(countId);
  return useMutation({ mutationFn: (code: string) => scanCount(countId, code), onSuccess: patch });
}

export function useSetCountLineMutation(countId: string) {
  const patch = usePatchLine(countId);
  return useMutation({ mutationFn: ({ variantId, counted }: { variantId: string; counted: number }) => setCountLine(countId, variantId, counted), onSuccess: patch });
}

/** Tasdiq: vazifa (server yo‘li bor) yoki qoldiq tuzatildi — qoldiq, harakatlar va mahsulot qoldig‘i qayta so‘raladi. */
export function useApproveCountMutation() {
  const client = useQueryClient();
  const sync = useCountSync();
  return useMutation({
    mutationFn: ({ count, comment }: { count: InventoryCount; comment: string }) => approveCount(count, comment),
    onSuccess: (result) => {
      if (result.mode === 'server') sync(result.count);
      void client.invalidateQueries({ queryKey: ['admin-inventory'] });
    },
  });
}
