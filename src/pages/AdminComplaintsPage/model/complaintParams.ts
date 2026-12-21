import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { FraudPeriod } from '../../../features/adminFraud/lib/fraudTime';
import { COMPLAINT_TABS, type ComplaintTab } from '../../../features/complaints/model/complaintTypes';

export interface ComplaintParams {
  /** Holat tabi — sukut «Yangi». */
  status: ComplaintTab;
  /** Sotuvchi (`affiliateId`) — bo'sh: barchasi. */
  seller: string;
  /** Davr — sukut «Hammasi». */
  period: FraudPeriod;
  /** Tanlangan shikoyat (desktop va planshet). */
  id: string | null;
}

const PERIODS: readonly FraudPeriod[] = ['7', '30', 'all'];
const DEFAULTS: Record<string, string> = { status: 'NEW', period: 'all' };

export function parseComplaintParams(params: URLSearchParams): ComplaintParams {
  const status = params.get('status') as ComplaintTab | null;
  const period = params.get('period') as FraudPeriod | null;
  const seller = params.get('seller') ?? '';
  return {
    status: status && COMPLAINT_TABS.includes(status) ? status : 'NEW',
    seller: /^[\w-]{1,40}$/.test(seller) ? seller : '',
    period: period && PERIODS.includes(period) ? period : 'all',
    id: params.get('id') || null,
  };
}

/** URL dagi filtrlar: sukut qiymatlar URL ga yozilmaydi; o'zgarish tarixni to'ldirmaydi (`replace`). */
export function useComplaintParams() {
  const [params, setParams] = useSearchParams();
  const update = useCallback((patch: Partial<Record<keyof ComplaintParams, string | null>>) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(patch)) {
        if (value && DEFAULTS[key] !== value) next.set(key, value);
        else next.delete(key);
      }
      return next;
    }, { replace: true });
  }, [setParams]);
  return { ...parseComplaintParams(params), update };
}
