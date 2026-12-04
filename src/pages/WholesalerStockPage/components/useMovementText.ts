import type { StockMovement, StockMovementType } from '../../../features/wholesalerCabinet/model/stockTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { addDays, tashkentDay } from '../../../shared/lib/tashkentTime';
import { quantityKey, signed, type MovementPeriod } from '../model/stockView';

/** Harakat yozuvlari — jadval, telefon ro'yxati, manba oynasi va CSV uchun bir xil. */
export function useMovementText() {
  const { t } = useTranslation();
  const label = (type: StockMovementType) => t(`wc.stock.move.${type}` as TranslationKey);
  const quantity = (item: StockMovement) => t(quantityKey(item.type), { value: signed(item.quantity) });
  /** Hujjat raqami: brakda — brak akti (BA-…), qolganida manba (buyurtma, postavka, topshirish akti). */
  const docNumber = (item: StockMovement) => (item.type === 'DEFECT' && item.act ? item.act.number : item.source.number);
  const reason = (item: StockMovement) => {
    if (item.type === 'DEFECT') {
      return item.source.kind === 'SHIPMENT' ? t('wc.stock.reason.defectReceiving') : t('wc.stock.reason.defectReturn', { order: item.source.number });
    }
    return t(`wc.stock.reason.${item.type}` as TranslationKey);
  };
  return { label, quantity, docNumber, reason };
}

/** «Bugun, 14.01.2027», «Kecha, 13.01.2027», «Oxirgi 7 kun». */
export function usePeriodLabel() {
  const { t } = useTranslation();
  return (period: MovementPeriod, today: string) => {
    if (period === 'today') return t('wc.stock.period.today', { date: tashkentDay(`${today}T12:00:00+05:00`) });
    if (period === 'yesterday') return t('wc.stock.period.yesterday', { date: tashkentDay(`${addDays(today, -1)}T12:00:00+05:00`) });
    return t(`wc.stock.period.${period}`);
  };
}
