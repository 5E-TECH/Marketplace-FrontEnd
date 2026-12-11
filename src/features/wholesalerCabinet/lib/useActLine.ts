import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import type { CabinetSettlement, CabinetSettlementAct } from '../model/cabinetTypes';
import type { ActView } from '../model/paymentTypes';
import { periodLabel } from './panelStats';
import { lastDispute, openDispute } from './settlementView';

/** Holat qatori: «04.01–10.01.2027 · tayyorlandi 11.01.2027, 09:00» (holatlar 3). */
export function useActLine() {
  const { t } = useTranslation();
  return (settlement: CabinetSettlement, act: CabinetSettlementAct | null, view: ActView) => {
    const period = periodLabel(settlement.periodStart, settlement.periodEnd);
    const open = act ? openDispute(act) : null;
    const answered = act ? lastDispute(act) : null;
    const tail = (() => {
      switch (view) {
        case 'ACCEPTED': return act?.acceptedAt ? t('wp.act.acceptedLine', { when: tashkentDateTime(act.acceptedAt) }) : null;
        case 'DISPUTED': return open ? t('wp.act.disputedLine', { when: tashkentDateTime(open.createdAt) }) : null;
        case 'ANSWERED': return answered?.answeredAt ? t('wp.act.answeredLine', { when: tashkentDateTime(answered.answeredAt) }) : null;
        case 'EXPORTED': return settlement.exportedAt ? t('wp.act.exportedLine', { when: tashkentDateTime(settlement.exportedAt) }) : null;
        case 'PAID': return settlement.paidAt ? t('wp.act.paidLine', { when: tashkentDateTime(settlement.paidAt) }) : null;
        case 'NETTED':
        case 'VOID': return t('wp.act.noTransferLine');
        default: return t('wp.act.prepared', { when: tashkentDateTime(settlement.createdAt) });
      }
    })();
    return [period, tail].filter(Boolean).join(' · ');
  };
}

