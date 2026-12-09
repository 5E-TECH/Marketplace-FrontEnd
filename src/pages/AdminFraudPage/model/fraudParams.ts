import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { FraudPeriod } from '../../../features/adminFraud/lib/fraudTime';
import { FRAUD_RULES, type FraudRule, type FraudState } from '../../../features/adminFraud/model/fraudTypes';

export type HistoryBy = '' | 'SYSTEM' | 'ADMIN';

export interface FraudParams {
  state: FraudState;
  rule: FraudRule | '';
  period: FraudPeriod;
  /** Tanlangan hodisa (desktop va planshetda ro'yxat yonida). */
  incident: string | null;
  by: HistoryBy;
}

const STATES: readonly FraudState[] = ['OPEN', 'CLOSED', 'ALL'];
const PERIODS: readonly FraudPeriod[] = ['7', '30', 'all'];

/**
 * URL dagi filtrlar: `state` (sukut «Ochiq»), `rule`, `period` (sukut 7 kun), `incident`, `by` (tarix «Kim:»).
 * Havolani ulashsa, boshqa admin xuddi shu ko'rinishni ochadi.
 */
export function parseFraudParams(params: URLSearchParams): FraudParams {
  const state = params.get('state') as FraudState | null;
  const rule = params.get('rule') as FraudRule | null;
  const period = params.get('period') as FraudPeriod | null;
  const by = params.get('by');
  return {
    state: state && STATES.includes(state) ? state : 'OPEN',
    rule: rule && FRAUD_RULES.includes(rule) ? rule : '',
    period: period && PERIODS.includes(period) ? period : '7',
    incident: params.get('incident') || null,
    by: by === 'SYSTEM' || by === 'ADMIN' ? by : '',
  };
}

export function useFraudParams() {
  const [params, setParams] = useSearchParams();
  const update = useCallback((patch: Partial<Record<keyof FraudParams, string | null>>) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(patch)) {
        const isDefault = (key === 'state' && value === 'OPEN') || (key === 'period' && value === '7');
        if (value && !isDefault) next.set(key, value);
        else next.delete(key);
      }
      return next;
    }, { replace: true });
  }, [setParams]);
  return { ...parseFraudParams(params), update };
}
