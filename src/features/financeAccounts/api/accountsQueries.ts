import { useMutation, useQueries, useQuery } from '@tanstack/react-query';
import { getWithdrawals, PAGE_MAX } from '../../financeWithdrawals/api/withdrawalsApi';
import type { Withdrawal, WithdrawalStatus } from '../../financeWithdrawals/model/withdrawalTypes';
import { refKey } from '../lib/ledgerView';
import { ENTRY_STATES, type AccountRef, type AccountsQuery, type ElchiParcelsQuery, type EntriesQuery, type EntryState } from '../model/accountTypes';
import {
  downloadAccountsExport,
  downloadElchiAct,
  downloadElchiExport,
  downloadEntriesExport,
  getAccountEntries,
  getAccountsOverview,
  getElchiAccount,
  getElchiParcels,
  getOrderTrail,
  getReturnWindowDays,
} from './accountsApi';

/** Kalitlar `finance-accounts` bilan boshlanadi (boshqa moliya so'rovlari bilan to'qnashmaydi). */
export const accountKeys = {
  all: ['finance-accounts'] as const,
  overview: (query: AccountsQuery) => ['finance-accounts', 'overview', query] as const,
  entries: (ref: AccountRef | null, query: EntriesQuery) => ['finance-accounts', 'entries', ref ? refKey(ref) : '', query] as const,
  entryCounts: (ref: AccountRef | null) => ['finance-accounts', 'entry-counts', ref ? refKey(ref) : ''] as const,
  trail: (number: string) => ['finance-accounts', 'trail', number] as const,
  elchi: ['finance-accounts', 'elchi'] as const,
  parcels: (query: ElchiParcelsQuery) => ['finance-accounts', 'parcels', query] as const,
  openWithdrawals: ['finance-accounts', 'open-withdrawals'] as const,
  lastWithdrawal: (affiliateId: string) => ['finance-accounts', 'last-withdrawal', affiliateId] as const,
  returnWindow: ['finance-accounts', 'return-window'] as const,
};

/** Kalit qismi sahifa raqamisiz (bo'sh maydonlar tashlanadi, tartib barqaror). */
const withoutPage = (part: unknown) => (part && typeof part === 'object'
  ? Object.entries(part as Record<string, unknown>).filter(([name, value]) => name !== 'page' && value !== undefined).sort(([a], [b]) => a.localeCompare(b))
  : part);
const scopeOf = (key: readonly unknown[]) => JSON.stringify(key.map(withoutPage));

/**
 * Oldingi natija faqat sahifa almashganda ko'rsatiladi (yangi sahifa kelguncha). Boshqa hisob, tab, guruh yoki qidiruvda —
 * yuklanish holati: eski qatorlar yangi sarlavha ostida bir lahza ham chiqmasin.
 */
const samePageScope = <T>(previous: T | undefined, previousQuery: { queryKey: readonly unknown[] } | undefined, key: readonly unknown[]) =>
  (previousQuery && scopeOf(previousQuery.queryKey) === scopeOf(key) ? previous : undefined);

/** Xato — bir marta qayta urinish; taklif yo'li yo'q (`MISSING`) — natija, qayta urinilmaydi. */
const retry = (count: number) => count < 1;
/** Ma'lumot har 60 soniyada yangilanadi (xato holati ham 60 s da o'zi qayta urinadi — LoadError). */
const live = { refetchInterval: 60_000, retry } as const;

/** Turlar, jami, kechki tekshiruv; `type=WHOLESALER|AFFILIATE` bilan — egalar sahifasi. */
export function useAccountsOverviewQuery(query: AccountsQuery = {}, enabled = true) {
  const queryKey = accountKeys.overview(query);
  return useQuery({ queryKey, queryFn: ({ signal }) => getAccountsOverview(query, signal), enabled, placeholderData: (previous, previousQuery) => samePageScope(previous, previousQuery, queryKey), ...live });
}

export function useAccountEntriesQuery(ref: AccountRef | null, query: EntriesQuery) {
  const queryKey = accountKeys.entries(ref, query);
  return useQuery({
    queryKey,
    queryFn: ({ signal }) => getAccountEntries(ref as AccountRef, query, signal),
    enabled: Boolean(ref),
    placeholderData: (previous, previousQuery) => samePageScope(previous, previousQuery, queryKey),
    retry,
  });
}

/** Holat tablari soni: har holat bo'yicha `limit=1` so'rovning `total` i (backend sonlarni alohida bermaydi). */
export function useEntryCountsQuery(ref: AccountRef | null) {
  return useQuery({
    queryKey: accountKeys.entryCounts(ref),
    queryFn: async ({ signal }) => {
      const totals = await Promise.all(ENTRY_STATES.map((state) => getAccountEntries(ref as AccountRef, { state, page: 1, limit: 1 }, signal).then((page) => page.total)));
      return Object.fromEntries(ENTRY_STATES.map((state, index) => [state, totals[index]])) as Record<EntryState, number>;
    },
    enabled: Boolean(ref),
    retry,
  });
}

export function useOrderTrailQuery(number: string | null) {
  return useQuery({ queryKey: accountKeys.trail(number ?? ''), queryFn: ({ signal }) => getOrderTrail(String(number), signal), enabled: Boolean(number), retry });
}

export function useElchiAccountQuery() {
  return useQuery({ queryKey: accountKeys.elchi, queryFn: ({ signal }) => getElchiAccount(signal), ...live });
}

export function useElchiParcelsQuery(query: ElchiParcelsQuery, enabled = true) {
  const queryKey = accountKeys.parcels(query);
  return useQuery({ queryKey, queryFn: ({ signal }) => getElchiParcels(query, signal), enabled, placeholderData: (previous, previousQuery) => samePageScope(previous, previousQuery, queryKey), ...live });
}

const OPEN: readonly WithdrawalStatus[] = ['REQUESTED', 'APPROVED', 'PAYING'];

/**
 * «Yechishga so‘ralgan, to‘lanmagan»: haqiqiy `GET /admin/finance/withdrawals` (FE-20) dan — holati REQUESTED,
 * APPROVED yoki PAYING so'rovlar summasi va kartaga boradigan qismi (`netAmount`). Har holat 100 talik sahifalarda.
 */
export function useOpenWithdrawalsQuery() {
  return useQuery({
    queryKey: accountKeys.openWithdrawals,
    queryFn: async ({ signal }) => {
      const items: Withdrawal[] = [];
      for (const status of OPEN) {
        for (let page = 1; page <= 20; page += 1) {
          const result = await getWithdrawals({ status, page, limit: PAGE_MAX }, signal);
          items.push(...result.items.filter((item) => item.status === status));
          if (page >= result.totalPages || result.items.length < PAGE_MAX) break;
        }
      }
      return {
        count: items.length,
        amount: items.reduce((total, item) => total + item.amount, 0),
        net: items.reduce((total, item) => total + item.netAmount, 0),
      };
    },
    ...live,
  });
}

/**
 * Sotuvchining oxirgi pul yechish so'rovi (FE-20 `GET /admin/finance/withdrawals?affiliateId=`): «Pul yechish» ustuni
 * va karta (`cardMask`). Hisob qatori bu ma'lumotni bermaydi — sahifadagi sotuvchilar uchun bittadan so'rov.
 */
export function useLastWithdrawals(affiliateIds: readonly string[]) {
  return useQueries({
    queries: affiliateIds.map((affiliateId) => ({
      queryKey: accountKeys.lastWithdrawal(affiliateId),
      queryFn: async ({ signal }: { signal: AbortSignal }) => (await getWithdrawals({ affiliateId, page: 1, limit: 1 }, signal)).items[0] ?? null,
      staleTime: 60_000,
      retry,
    })),
    combine: (results) => new Map(affiliateIds.map((id, index) => [id, results[index]?.data])),
  });
}

/** Qaytarish muddati kamdan-kam o'zgaradi. */
export function useReturnWindowQuery() {
  return useQuery({ queryKey: accountKeys.returnWindow, queryFn: ({ signal }) => getReturnWindowDays(signal), staleTime: 30 * 60_000, retry: false });
}

export function useAccountsExportMutation() {
  return useMutation({ mutationFn: ({ format, day }: { format: 'csv' | 'pdf'; day: string }) => downloadAccountsExport(format, day) });
}

export function useEntriesExportMutation() {
  return useMutation({ mutationFn: ({ ref, day }: { ref: AccountRef; day: string }) => downloadEntriesExport(ref, day) });
}

export function useElchiExportMutation() {
  return useMutation({ mutationFn: ({ format, day }: { format: 'csv' | 'pdf'; day: string }) => downloadElchiExport(format, day) });
}

export function useElchiActMutation() {
  return useMutation({ mutationFn: (month: string) => downloadElchiAct(month) });
}
