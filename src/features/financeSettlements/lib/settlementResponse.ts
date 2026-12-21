import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { lastDispute, openDispute } from '../../wholesalerCabinet/lib/settlementView';
import type { FinanceAct, FinanceSettlement } from '../model/financeSettlementTypes';

/** Holat ostidagi qator: tuzilgan, fayl olingan yoki to'langan vaqt; o'tkazmasiz aktlar — «o'tkazma yo'q». */
export function useStateLine() {
  const { t } = useTranslation();
  return (item: Pick<FinanceSettlement, 'status' | 'createdAt' | 'exportedAt' | 'paidAt'>) => {
    if (item.status === 'PAID' && item.paidAt) return t('fws.state.paid', { when: tashkentDateTime(item.paidAt) });
    if (item.status === 'EXPORTED' && item.exportedAt) return t('fws.state.exported', { when: tashkentDateTime(item.exportedAt) });
    if (item.status === 'NETTED' || item.status === 'VOID') return t('fws.state.noTransfer');
    return t('fws.state.prepared', { when: tashkentDateTime(item.createdAt) });
  };
}

export type ResponseKind = 'open' | 'accepted' | 'answered' | 'none';

/** Optovik javobi (BE-46): ochiq e'tiroz ustun, keyin qabul (summa o'zgarmagan bo'lsa), keyin javob berilgan e'tiroz. */
export function responseOf(act: Pick<FinanceAct, 'acceptedAt' | 'disputes'>): { kind: ResponseKind; when: string | null; comment: string | null } {
  const open = openDispute(act);
  if (open) return { kind: 'open', when: open.createdAt, comment: open.comment };
  if (act.acceptedAt) return { kind: 'accepted', when: act.acceptedAt, comment: null };
  const last = lastDispute(act);
  if (last?.answeredAt) return { kind: 'answered', when: last.answeredAt, comment: null };
  return { kind: 'none', when: null, comment: null };
}

