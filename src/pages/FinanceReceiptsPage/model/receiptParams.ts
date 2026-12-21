import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RECEIPT_ISSUERS, RECEIPT_STATUSES, type ReceiptIssuer, type ReceiptStatus, type ReceiptTab } from '../../../features/financeReceipts/model/receiptTypes';

export interface ReceiptParams {
  tab: ReceiptTab;
  /** Toshkent sanasi; null — hamma kunlar. Sukut — bugun (dizayn: «Davr: Bugun, 14.01.2027»). */
  day: string | null;
  issuer: ReceiptIssuer | null;
  search: string;
  page: number;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const ALL_DAYS = 'hammasi';

/** URL: `holat`, `kun` (sukut — bugun; `hammasi` — hamma kun), `chiqaruvchi`, `q`, `sahifa`. */
export function parseReceiptParams(params: URLSearchParams, today: string): ReceiptParams {
  const tab = params.get('holat') as ReceiptStatus | null;
  const day = params.get('kun');
  const issuer = params.get('chiqaruvchi') as ReceiptIssuer | null;
  return {
    tab: tab && RECEIPT_STATUSES.includes(tab) ? tab : 'ALL',
    day: day === ALL_DAYS ? null : day && DAY.test(day) && day <= today ? day : today,
    issuer: issuer && RECEIPT_ISSUERS.includes(issuer) ? issuer : null,
    search: params.get('q') ?? '',
    page: Math.max(1, Number(params.get('sahifa')) || 1),
  };
}

type Patch = Partial<Record<'holat' | 'kun' | 'chiqaruvchi' | 'q' | 'sahifa', string | null>>;

export function useReceiptParams(today: string) {
  const [params, setParams] = useSearchParams();
  const update = useCallback((patch: Patch) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(patch)) {
        const fallback = key === 'holat' ? 'ALL' : key === 'sahifa' ? '1' : key === 'kun' ? today : '';
        if (value && value !== fallback) next.set(key, value);
        else next.delete(key);
      }
      return next;
    }, { replace: true });
  }, [setParams, today]);
  return { ...parseReceiptParams(params, today), update };
}
