import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Period } from '../../../features/financeWithdrawals/lib/withdrawalView';
import { WITHDRAWAL_STATUSES, type WithdrawalStatus } from '../../../features/financeWithdrawals/model/withdrawalTypes';

export type WithdrawalTab = WithdrawalStatus | 'ALL';

export interface WithdrawalParams {
  tab: WithdrawalTab;
  /** Sukut — 7 kun (dizayn: «Davr: 08.01–14.01.2027», median ham shu davr uchun). */
  period: Period;
  search: string;
  page: number;
  /** Tanlangan so'rov (desktop va planshetda ro'yxat yonida yoki ostida tafsilot). */
  id: string | null;
}

const PERIODS: readonly Period[] = ['7', '30', 'all'];

/** URL: `tab`, `davr` (sukut 7), `q`, `sahifa`, `id` — havola ulashilsa, xuddi shu ko'rinish ochiladi. */
export function parseWithdrawalParams(params: URLSearchParams): WithdrawalParams {
  const tab = params.get('tab') as WithdrawalStatus | null;
  const period = params.get('davr') as Period | null;
  return {
    tab: tab && WITHDRAWAL_STATUSES.includes(tab) ? tab : 'ALL',
    period: period && PERIODS.includes(period) ? period : '7',
    search: params.get('q') ?? '',
    page: Math.max(1, Number(params.get('sahifa')) || 1),
    id: params.get('id') || null,
  };
}

const KEYS: Record<keyof WithdrawalParams, string> = { tab: 'tab', period: 'davr', search: 'q', page: 'sahifa', id: 'id' };
const DEFAULTS: Partial<Record<keyof WithdrawalParams, string>> = { tab: 'ALL', period: '7', page: '1' };

export function useWithdrawalParams() {
  const [params, setParams] = useSearchParams();
  const update = useCallback((patch: Partial<Record<keyof WithdrawalParams, string | null>>) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [field, value] of Object.entries(patch) as [keyof WithdrawalParams, string | null][]) {
        if (value && value !== DEFAULTS[field]) next.set(KEYS[field], value);
        else next.delete(KEYS[field]);
      }
      return next;
    }, { replace: true });
  }, [setParams]);
  return { ...parseWithdrawalParams(params), update };
}
