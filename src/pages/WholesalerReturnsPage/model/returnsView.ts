import { CircleCheck, CircleX, Clock, PackageCheck, Truck, type LucideIcon } from 'lucide-react';
import { downloadCabinetShipmentAct } from '../../../features/wholesalerCabinet/api/cabinetApi';
import { downloadStockAct } from '../../../features/wholesalerCabinet/api/stockApi';
import { clockOrDay, type PickupState, type ReturnRow, type ReturnState } from '../../../features/wholesalerCabinet/lib/ordersView';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { tashkentClock, tashkentDate, tashkentDay } from '../../../shared/lib/tashkentTime';
import type { BadgeTone } from '../../../shared/ui/Badge/Badge';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

/** Qator nishoni: Elchi'da (mijoz olmadi), saralanmoqda, omborga qaytdi, brak, saralandi (natija topilmadi). */
export const STATE_BADGE: Record<ReturnState, { tone: BadgeTone; icon: LucideIcon }> = {
  AT_COURIER: { tone: 'danger', icon: Truck },
  SORTING: { tone: 'warning', icon: Clock },
  RESTOCKED: { tone: 'success', icon: CircleCheck },
  DEFECT: { tone: 'danger', icon: CircleX },
  SORTED: { tone: 'neutral', icon: PackageCheck },
};

/** «bugun, 14:21» yoki «13.01, 18:40». */
export function whenText(value: string, t: Translate): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) return t('wo.dash');
  return tashkentDate(at) === tashkentDate() ? t('wo.todayAt', { time: tashkentClock(at) }) : clockOrDay(value);
}

/** Saralash natijasi matni (qator va oyna). */
export function resultText(row: ReturnRow, t: Translate): string {
  switch (row.state) {
    case 'AT_COURIER':
    case 'SORTING':
    case 'SORTED':
      return t(`wr.result.${row.state}`);
    case 'RESTOCKED':
      return t('wr.result.RESTOCKED', { count: formatMoney(row.sorting?.restocked ?? row.quantity) });
    default: {
      if (row.source === 'DEFECT') return t(row.defect?.origin === 'RECEIVING' ? 'wr.result.DEFECT_RECEIVING' : 'wr.result.DEFECT', { count: formatMoney(row.quantity) });
      const defective = row.sorting?.defective ?? row.quantity;
      const restocked = row.sorting?.restocked ?? 0;
      return restocked > 0
        ? t('wr.result.DEFECT_MIXED', { count: formatMoney(defective), sellable: formatMoney(restocked) })
        : t('wr.result.DEFECT', { count: formatMoney(defective) });
    }
  }
}

/** Brak qayerda: OT-akt (imzo kutilmoqda / olib ketildi) yoki olib ketishni kutmoqda. */
export function pickupText(state: PickupState, t: Translate): string {
  switch (state.key) {
    case 'ready':
      return t('wr.pickup.ready', { act: state.act });
    case 'act':
      return state.act;
    case 'done':
      if (!state.act) return t('wr.pickup.doneNoAct');
      return state.at ? t('wr.pickup.done', { act: state.act, date: `${tashkentDay(state.at)}, ${tashkentClock(Date.parse(state.at))}` }) : t('wr.pickup.doneNoDate', { act: state.act });
    default:
      return t('wr.pickup.waiting');
  }
}

/** Brak akti: qaytgan posilka — BA-… (saralash natijasi yoki ombor brak yozuvi), qabuldagi — postavka qabul akti. */
export function defectAct(row: ReturnRow): { label: string; open: () => Promise<unknown> } | null {
  const number = row.sorting?.defectAct ?? row.defect?.act?.number ?? null;
  if (number) {
    const id = row.defect?.act && row.defect.act.number === number ? row.defect.act.id : number;
    return { label: number, open: () => downloadStockAct(id, `${number}.pdf`) };
  }
  const defect = row.defect;
  if (defect?.origin === 'RECEIVING' && defect.shipmentId && defect.shipmentNumber) {
    const { shipmentId, shipmentNumber } = defect;
    return { label: shipmentNumber, open: () => downloadCabinetShipmentAct(shipmentId, `${shipmentNumber}-akt.pdf`) };
  }
  return null;
}
