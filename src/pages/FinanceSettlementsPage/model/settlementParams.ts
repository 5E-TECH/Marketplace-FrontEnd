import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SETTLEMENT_STATUSES } from '../../../features/financeSettlements/lib/financeSettlementView';
import type { SettlementStatus } from '../../../features/financeSettlements/model/financeSettlementTypes';

export type SettlementTab = 'ALL' | SettlementStatus;
export const SETTLEMENT_TABS: readonly SettlementTab[] = ['ALL', ...SETTLEMENT_STATUSES];

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** URL holati: `?tab=EXPORTED&period=2027-01-10&page=2` — sahifa yangilanganda va havola bilan saqlanadi. */
export function useSettlementParams() {
  const [params, setParams] = useSearchParams();
  const rawTab = params.get('tab');
  const tab: SettlementTab = SETTLEMENT_TABS.includes(rawTab as SettlementTab) ? (rawTab as SettlementTab) : 'ALL';
  const rawPeriod = params.get('period') ?? '';
  const period = DAY.test(rawPeriod) ? rawPeriod : '';
  const page = Math.max(1, Math.trunc(Number(params.get('page'))) || 1);
  const update = useCallback((patch: Partial<Record<'tab' | 'period' | 'page', string | null>>) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === '' || (key === 'tab' && value === 'ALL') || (key === 'page' && value === '1')) next.delete(key);
        else if (value !== undefined) next.set(key, value);
      }
      return next;
    }, { replace: true });
  }, [setParams]);
  return { tab, period, page, update };
}
