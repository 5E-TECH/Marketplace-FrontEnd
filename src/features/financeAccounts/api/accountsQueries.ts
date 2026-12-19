import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { getWithdrawals, PAGE_MAX } from '../../financeWithdrawals/api/withdrawalsApi';
import type { Withdrawal, WithdrawalStatus } from '../../financeWithdrawals/model/withdrawalTypes';
import type { AccountsQuery, ElchiParcelsQuery, EntryView } from '../model/accountTypes';
import {
  downloadAccountsExport,
  downloadElchiAct,
  downloadElchiExport,
  downloadEntriesExport,
  getAccountEntries,
  getAccounts,
  getAccountsSummary,
  getBalanceCheck,
  getElchiAccount,
  getElchiParcels,
  getOrderTrail,
  getReturnWindowDays,
} from './accountsApi';

/** Kalitlar `finance-accounts` bilan boshlanadi (boshqa moliya so'rovlari bilan to'qnashmaydi). */
export const accountKeys = {
  all: ['finance-accounts'] as const,
  summary: ['finance-accounts', 'summary'] as const,
  list: (query: AccountsQuery) => ['finance-accounts', 'list', query] as const,
  entries: (id: string, view: EntryView | 'ALL', limit: number, page: number) => ['finance-accounts', 'entries', id, view, limit, page] as const,
  check: ['finance-accounts', 'balance-check'] as const,
  trail: (number: string) => ['finance-accounts', 'trail', number] as const,
  elchi: ['finance-accounts', 'elchi'] as const,
  parcels: (query: ElchiParcelsQuery) => ['finance-accounts', 'parcels', query] as const,
  openWithdrawals: ['finance-accounts', 'open-withdrawals'] as const,
  returnWindow: ['finance-accounts', 'return-window'] as const,
};

/** Taklif yo'li yo'q (`MISSING`) — qayta urinilmaydi; boshqa xato — bir marta. */
const retry = (count: number) => count < 1;
/** Ma'lumot har 60 soniyada yangilanadi (xato holati ham 60 s da o'zi qayta urinadi — LoadError). */
const live = { refetchInterval: 60_000, retry } as const;

export function useAccountsSummaryQuery() {
  return useQuery({ queryKey: accountKeys.summary, queryFn: ({ signal }) => getAccountsSummary(signal), ...live });
}

export function useAccountsQuery(query: AccountsQuery, enabled = true) {
  return useQuery({ queryKey: accountKeys.list(query), queryFn: ({ signal }) => getAccounts(query, signal), enabled, placeholderData: keepPreviousData, ...live });
}

export function useAccountEntriesQuery(id: string | null, view: EntryView | 'ALL', limit: number, page = 1) {
  return useQuery({
    queryKey: accountKeys.entries(id ?? '', view, limit, page),
    queryFn: ({ signal }) => getAccountEntries(String(id), { view, page, limit }, signal),
    enabled: Boolean(id),
    placeholderData: keepPreviousData,
    retry,
  });
}

export function useBalanceCheckQuery() {
  return useQuery({ queryKey: accountKeys.check, queryFn: ({ signal }) => getBalanceCheck(signal), staleTime: 5 * 60_000, retry });
}

export function useOrderTrailQuery(number: string | null) {
  return useQuery({ queryKey: accountKeys.trail(number ?? ''), queryFn: ({ signal }) => getOrderTrail(String(number), signal), enabled: Boolean(number), retry });
}

export function useElchiAccountQuery() {
  return useQuery({ queryKey: accountKeys.elchi, queryFn: ({ signal }) => getElchiAccount(signal), ...live });
}

export function useElchiParcelsQuery(query: ElchiParcelsQuery, enabled = true) {
  return useQuery({ queryKey: accountKeys.parcels(query), queryFn: ({ signal }) => getElchiParcels(query, signal), enabled, placeholderData: keepPreviousData, ...live });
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

/** Qaytarish muddati kamdan-kam o'zgaradi. */
export function useReturnWindowQuery() {
  return useQuery({ queryKey: accountKeys.returnWindow, queryFn: ({ signal }) => getReturnWindowDays(signal), staleTime: 30 * 60_000, retry: false });
}

export function useAccountsExportMutation() {
  return useMutation({ mutationFn: ({ format, day }: { format: 'csv' | 'pdf'; day: string }) => downloadAccountsExport(format, day) });
}

export function useEntriesExportMutation() {
  return useMutation({ mutationFn: ({ id, day }: { id: string; day: string }) => downloadEntriesExport(id, day) });
}

export function useElchiExportMutation() {
  return useMutation({ mutationFn: ({ format, day }: { format: 'csv' | 'pdf'; day: string }) => downloadElchiExport(format, day) });
}

export function useElchiActMutation() {
  return useMutation({ mutationFn: (month: string) => downloadElchiAct(month) });
}
