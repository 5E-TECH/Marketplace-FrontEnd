import type { LeadOutcome } from '../../operator/model/operatorTypes';
import type { CallResult } from '../model/supervisorTypes';

/**
 * Urinish natijasi → yozuvlar ro'yxatidagi natija guruhi (lid qaysi holatga o'tdi): «Tasdiqlandi», «Qayta qo‘ng‘iroq»,
 * «Rad etildi», «Yaroqsiz». Javob bermadi, band, o'chiq, keyinroq — qayta qo'ng'iroq; natija hali yo'q — null.
 */
export function callResultOf(outcome: LeadOutcome | null | undefined): CallResult | null {
  if (!outcome) return null;
  if (outcome === 'CONFIRMED') return 'CONFIRMED';
  if (outcome === 'REJECTED') return 'REJECTED';
  if (outcome === 'INVALID' || outcome === 'DUPLICATE') return 'INVALID';
  return 'CALLBACK';
}
