import { keepPreviousData } from '@tanstack/react-query';
import { useLiveQuery } from '../../../shared/api/liveQuery';
import { getAccountsOverview, getElchiAccount } from '../../financeAccounts/api/accountsApi';
import { accountKeys } from '../../financeAccounts/api/accountsQueries';
import type { PanelRange } from '../model/panelTypes';
import { getFinancePanel, getOpenWithdrawals } from './panelApi';

/**
 * «Real vaqtda» (MOL-9): panel so'rovlari har 30 soniyada qayta so'raladi va oynaga qaytilganda darhol yangilanadi
 * (eskirmagan bo'lsa ham). Aloqa uzilsa — sahifada «Oxirgi yangilanish · HH:MM» va karkas banneri (`useLiveQuery`).
 * Davr almashsa eski sonlar yangisi kelguncha qoladi (sakramasin).
 */
export const PANEL_LIVE_MS = 30_000;

export const panelKeys = {
  all: ['finance-panel'] as const,
  panel: (range: PanelRange) => ['finance-panel', 'panel', range] as const,
  elchi: (range: PanelRange) => ['finance-panel', 'elchi', range] as const,
  openWithdrawals: ['finance-panel', 'open-withdrawals'] as const,
};

const live = { intervalMs: PANEL_LIVE_MS, refetchOnWindowFocus: 'always' } as const;

/** Taklif: kunlik pul oqimi va davrdagi to'langan yechishlar (404 — `MISSING`). */
export function useFinancePanelQuery(range: PanelRange) {
  return useLiveQuery({ queryKey: panelKeys.panel(range), queryFn: ({ signal }) => getFinancePanel(range, signal), placeholderData: keepPreviousData, ...live });
}

/** Elchi hisobi (BE-62) davr bilan: kutilayotgan pul — hozir, o'tkazma kunlari — davrda. */
export function usePanelElchiQuery(range: PanelRange) {
  return useLiveQuery({ queryKey: panelKeys.elchi(range), queryFn: ({ signal }) => getElchiAccount(signal, range), placeholderData: keepPreviousData, ...live });
}

/** Hisob turlari bo'yicha qoldiqlar (BE-62) — «Hisoblar» sahifasi bilan bitta kesh. */
export function usePanelAccountsQuery() {
  return useLiveQuery({ queryKey: accountKeys.overview({}), queryFn: ({ signal }) => getAccountsOverview({}, signal), ...live });
}

/** Ochiq pul yechish so'rovlari (BE-32). */
export function usePanelOpenWithdrawalsQuery() {
  return useLiveQuery({ queryKey: panelKeys.openWithdrawals, queryFn: ({ signal }) => getOpenWithdrawals(signal), ...live });
}
