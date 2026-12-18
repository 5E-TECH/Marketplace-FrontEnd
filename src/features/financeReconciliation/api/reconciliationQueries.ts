import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ITEMS_PAGE, nextItemsPage } from '../lib/reconView';
import type { ElchiCheckItemQuery, ItemFilter, RemittanceItemQuery } from '../model/reconciliationTypes';
import {
  downloadDayExport,
  getAwaitingDays,
  getAwaitingItems,
  getCodDailyCheck,
  getElchiCheckItems,
  getElchiCheckRun,
  getLateSummary,
  getReconciliationDays,
  getReconciliationItems,
  getTariffNote,
  resolveElchiCheckItem,
  resolveReconciliationItem,
  startElchiCheck,
} from './reconciliationApi';

type Range = { from: string; to: string };
/** Telefon ro'yxati so'rovi: sahifa va hajmni hook o'zi qo'yadi (`ITEMS_PAGE`). */
type PagedQuery = Omit<RemittanceItemQuery, 'page' | 'limit'>;

export const reconKeys = {
  all: ['finance-recon'] as const,
  days: (range: Range) => ['finance-recon', 'days', range] as const,
  items: (query: RemittanceItemQuery) => ['finance-recon', 'items', query] as const,
  awaitingDays: (range: Range) => ['finance-recon', 'awaiting', range] as const,
  awaitingItems: (query: Omit<RemittanceItemQuery, 'state'>) => ['finance-recon', 'awaiting-items', query] as const,
  itemPages: (query: PagedQuery) => ['finance-recon', 'item-pages', query] as const,
  awaitingItemPages: (query: Omit<PagedQuery, 'state'>) => ['finance-recon', 'awaiting-item-pages', query] as const,
  late: ['finance-recon', 'late'] as const,
  cod: (date: string) => ['finance-recon', 'cod', date] as const,
  check: ['finance-recon', 'check'] as const,
  checkItems: (query: ElchiCheckItemQuery) => ['finance-recon', 'check-items', query] as const,
  tariff: ['finance-recon', 'tariff'] as const,
};

/** Kunlar: o'tkazma kuniga bir marta keladi — 5 daqiqada va oynaga qaytganda yangilanadi. */
export function useReconciliationDaysQuery(range: Range) {
  return useQuery({
    queryKey: reconKeys.days(range),
    queryFn: ({ signal }) => getReconciliationDays(range, signal),
    placeholderData: keepPreviousData,
    refetchInterval: 5 * 60_000,
  });
}

export function useReconciliationItemsQuery(query: RemittanceItemQuery, enabled = true) {
  return useQuery({ queryKey: reconKeys.items(query), queryFn: ({ signal }) => getReconciliationItems(query, signal), enabled, placeholderData: keepPreviousData });
}

/**
 * Telefon «Yana 10 ta posilka» (BE-25: `limit` ≤ 100, aks holda 400): har bosishda keyingi sahifa `ITEMS_PAGE` dan —
 * 100 dan ortiq posilkali kunda ham `limit` o'smaydi.
 */
export function useReconciliationItemPages(query: PagedQuery, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: reconKeys.itemPages(query),
    queryFn: ({ pageParam, signal }) => getReconciliationItems({ ...query, page: pageParam, limit: ITEMS_PAGE }, signal),
    initialPageParam: 1,
    getNextPageParam: (_last, pages) => nextItemsPage(pages),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useAwaitingItemPages(query: Omit<PagedQuery, 'state'>, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: reconKeys.awaitingItemPages(query),
    queryFn: ({ pageParam, signal }) => getAwaitingItems({ ...query, page: pageParam, limit: ITEMS_PAGE }, signal),
    initialPageParam: 1,
    getNextPageParam: (_last, pages) => nextItemsPage(pages),
    enabled,
    placeholderData: keepPreviousData,
  });
}

/**
 * Kun qutisidagi buyurtmalar: ochiq farq (`L-1049`), hal qilingan farq summasi, keyingi o'tkazmada kutilayotganlar
 * (`PARTIAL`, `PENDING`) va kechikkanlarning kuni (`LATE`).
 */
export function useDayProblemsQuery(day: string, state: ItemFilter, enabled: boolean) {
  const query: RemittanceItemQuery = { day, state, page: 1, limit: 20 };
  return useQuery({ queryKey: reconKeys.items(query), queryFn: ({ signal }) => getReconciliationItems(query, signal), enabled });
}

/** Kutilayotgan kunlar — 404 bo'lsa `null` (kutilayotgan kun chiqmaydi), qayta urinilmaydi. */
export function useAwaitingDaysQuery(range: Range) {
  return useQuery({ queryKey: reconKeys.awaitingDays(range), queryFn: ({ signal }) => getAwaitingDays(range, signal), retry: false, placeholderData: keepPreviousData, refetchInterval: 5 * 60_000 });
}

export function useAwaitingItemsQuery(query: Omit<RemittanceItemQuery, 'state'>, enabled: boolean) {
  return useQuery({ queryKey: reconKeys.awaitingItems(query), queryFn: ({ signal }) => getAwaitingItems(query, signal), enabled, placeholderData: keepPreviousData });
}

/** Kechikkanlar jami — «Kechikkan: N posilka». */
export function useLateSummaryQuery() {
  return useQuery({ queryKey: reconKeys.late, queryFn: ({ signal }) => getLateSummary(signal), retry: false, refetchInterval: 5 * 60_000 });
}

/** BE-21: tanlangan kunning COD sverkasi — «farq haqida ogohlantirish 17:21». Hisoblanmagan kun — `null`. */
export function useCodDailyCheckQuery(date: string, enabled: boolean) {
  return useQuery({ queryKey: reconKeys.cod(date), queryFn: ({ signal }) => getCodDailyCheck(date, signal), enabled, retry: false, staleTime: 5 * 60_000 });
}

/** Tekshiruv ishlayotganda (`finishedAt` yo'q) har 5 s so'raladi — tugagach farqlar ro'yxati yangilanadi. */
export function useElchiCheckRunQuery() {
  return useQuery({
    queryKey: reconKeys.check,
    queryFn: ({ signal }) => getElchiCheckRun(signal),
    refetchInterval: (query) => (query.state.data && !query.state.data.finishedAt ? 5_000 : 5 * 60_000),
  });
}

export function useElchiCheckItemsQuery(query: ElchiCheckItemQuery) {
  return useQuery({ queryKey: reconKeys.checkItems(query), queryFn: ({ signal }) => getElchiCheckItems(query, signal), placeholderData: keepPreviousData });
}

/** Tarif izohi kamdan-kam o'zgaradi. */
export function useTariffNoteQuery() {
  return useQuery({ queryKey: reconKeys.tariff, queryFn: ({ signal }) => getTariffNote(signal), staleTime: 30 * 60_000, retry: false });
}

/** Farq yopilgach: kunlar (holat, ochiq farq), posilkalar va tekshiruv farqlari qayta so'raladi. */
function useInvalidateRecon() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: reconKeys.all });
}

export function useResolveItemMutation() {
  const invalidate = useInvalidateRecon();
  return useMutation({ mutationFn: resolveReconciliationItem, onSuccess: invalidate });
}

export function useResolveCheckItemMutation() {
  const invalidate = useInvalidateRecon();
  return useMutation({ mutationFn: resolveElchiCheckItem, onSuccess: invalidate });
}

/** «Hozir tekshirish»: 202 dan keyin tekshiruv holati darhol so'raladi (ishlamoqda — 5 s da yangilanadi). */
export function useStartCheckMutation() {
  const client = useQueryClient();
  return useMutation({ mutationFn: startElchiCheck, onSettled: () => client.invalidateQueries({ queryKey: reconKeys.check }) });
}

export function useDayExportMutation() {
  return useMutation({ mutationFn: downloadDayExport });
}
