import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { FraudPeriod } from '../../../features/adminFraud/lib/fraudTime';
import { FRAUD_RULES, type FeeHoldStatus, type FraudRule } from '../../../features/adminFraud/model/fraudTypes';

export interface FeeParams {
  status: FeeHoldStatus | '';
  rule: FraudRule | '';
  /** Sukut — «Hammasi» (haq 30 kungacha ushlanadi, eski yozuvlar ham kerak). */
  period: FraudPeriod;
  search: string;
  /** Tanlangan haq (desktop va planshetda ro'yxat yonida tafsilot). */
  lead: string | null;
}

const STATUSES: readonly FeeHoldStatus[] = ['HELD', 'RELEASED', 'CANCELLED'];
const PERIODS: readonly FraudPeriod[] = ['7', '30', 'all'];

/** URL: `status`, `rule`, `period` (sukut `all`), `q`, `lead` — havola ulashilsa, xuddi shu ko'rinish ochiladi. */
export function parseFeeParams(params: URLSearchParams): FeeParams {
  const status = params.get('status') as FeeHoldStatus | null;
  const rule = params.get('rule') as FraudRule | null;
  const period = params.get('period') as FraudPeriod | null;
  return {
    status: status && STATUSES.includes(status) ? status : '',
    rule: rule && FRAUD_RULES.includes(rule) ? rule : '',
    period: period && PERIODS.includes(period) ? period : 'all',
    search: params.get('q') ?? '',
    lead: params.get('lead') || null,
  };
}

const KEYS: Record<keyof FeeParams, string> = { status: 'status', rule: 'rule', period: 'period', search: 'q', lead: 'lead' };

export function useFeeParams() {
  const [params, setParams] = useSearchParams();
  const update = useCallback((patch: Partial<Record<keyof FeeParams, string | null>>) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [field, value] of Object.entries(patch) as [keyof FeeParams, string | null][]) {
        const key = KEYS[field];
        if (value && !(field === 'period' && value === 'all')) next.set(key, value);
        else next.delete(key);
      }
      return next;
    }, { replace: true });
  }, [setParams]);
  return { ...parseFeeParams(params), update };
}
