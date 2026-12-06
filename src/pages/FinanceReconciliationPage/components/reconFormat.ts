import { shortDay } from '../../../features/financeReconciliation/lib/reconView';
import type { RemittanceItem } from '../../../features/financeReconciliation/model/reconciliationTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';

/** Dinamik kalit (`frc.weekday.3`, `frc.elchi.sold`) — mavjudligi i18n testida tekshiriladi. */
export const tKey = (key: string) => key as TranslationKey;

/** «L-1049»: backend `orderNumber`, bo'lmasa buyurtma ID si. */
export const orderLabel = (item: { orderNumber: string | null; orderId: string }) => item.orderNumber ?? leadNumber(item.orderId);

/** «14.01, 11:20» — Toshkent vaqti. */
export const dayClock = (iso: string) => `${shortDay(tashkentDate(Date.parse(iso)))}, ${tashkentClock(Date.parse(iso))}`;

/**
 * Posilka tavsifi: mahsulot (taklif `productName`) va «markazgacha» / «eshikkacha» / «rad etildi, mijoz olmadi»;
 * `extra` — kutilayotgan kunda yakunlangan soat, kechikkanda yakunlangan kun.
 */
export function itemDescription(item: RemittanceItem, t: (key: TranslationKey) => string, extra?: string | null) {
  const mode = item.kind === 'REFUSED' ? t('frc.items.refused') : item.deliveryMode === 'DOOR' ? t('frc.items.door') : item.deliveryMode === 'CENTER' ? t('frc.items.center') : null;
  return { product: item.productName ?? null, detail: [mode, extra].filter(Boolean).join(' · ') };
}
