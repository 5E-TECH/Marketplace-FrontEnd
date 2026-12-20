import { CircleCheck, CircleX, Clock, Truck, Undo2, type LucideIcon } from 'lucide-react';
import { downloadCabinetShipmentAct } from '../../../features/wholesalerCabinet/api/cabinetApi';
import { downloadStockAct } from '../../../features/wholesalerCabinet/api/stockApi';
import { clockOrDay, type ReturnRow, type ReturnRowKind } from '../../../features/wholesalerCabinet/lib/ordersView';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';
import type { BadgeTone } from '../../../shared/ui/Badge/Badge';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

/** Qator turi belgisi: Elchi'da (mijoz olmadi), saralanmoqda, omborga qaytdi, mijoz qaytardi, brak. */
export const KIND_BADGE: Record<ReturnRowKind, { tone: BadgeTone; icon: LucideIcon }> = {
  AT_COURIER: { tone: 'danger', icon: Truck },
  SORTING: { tone: 'warning', icon: Clock },
  RESTOCKED: { tone: 'success', icon: CircleCheck },
  REFUNDED: { tone: 'orange', icon: Undo2 },
  DEFECT: { tone: 'danger', icon: CircleX },
};

/** «bugun, 14:21» yoki «13.01, 18:40». */
export function whenText(value: string, t: Translate): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) return t('wo.dash');
  return tashkentDate(at) === tashkentDate() ? t('wo.todayAt', { time: tashkentClock(at) }) : clockOrDay(value);
}

/** Saralash natijasi matni (qator va oyna). */
export function resultText(row: ReturnRow, t: Translate): string {
  switch (row.kind) {
    case 'AT_COURIER':
    case 'SORTING':
      return t(`wr.result.${row.kind}`);
    case 'RESTOCKED':
      return t('wr.result.RESTOCKED', { count: formatMoney(row.quantity) });
    case 'REFUNDED':
      return t('wr.result.REFUNDED', { amount: formatMoney(row.amount ?? 0) });
    default:
      return t(row.defect?.origin === 'RECEIVING' ? 'wr.result.DEFECT_RECEIVING' : 'wr.result.DEFECT', { count: formatMoney(row.quantity) });
  }
}

/** Brak qayerda: topshirish akti tayyor (OT-…) yoki olib ketishni kutmoqda. */
export function pickupText(act: { number: string } | null, t: Translate): string {
  return act ? t('wr.pickup.ready', { act: act.number }) : t('wr.pickup.waiting');
}

/** Brak akti: qaytgan posilka — BA-… (ombor), qabuldagi — postavka qabul akti. */
export function defectAct(row: ReturnRow): { label: string; open: () => Promise<unknown> } | null {
  const defect = row.defect;
  if (!defect) return null;
  if (defect.act) {
    const act = defect.act;
    return { label: act.number, open: () => downloadStockAct(act.id, `${act.number}.pdf`) };
  }
  if (defect.origin === 'RECEIVING' && defect.shipmentId && defect.shipmentNumber) {
    const { shipmentId, shipmentNumber } = defect;
    return { label: shipmentNumber, open: () => downloadCabinetShipmentAct(shipmentId, `${shipmentNumber}-akt.pdf`) };
  }
  return null;
}
