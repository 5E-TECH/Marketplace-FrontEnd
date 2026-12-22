import { useMemo } from 'react';
import { signedQuantity } from '../../../features/skuCells/lib/skuView';
import type { StockMovement } from '../../../features/skuCells/model/skuCellsTypes';
import { hasTranslation } from '../../../shared/i18n/useTranslation';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import type { TranslationKey } from '../../../shared/i18n/translations';

/** Toshkent kuni chegaralari (ISO, UTC) — `dateFrom`/`dateTo` (BE-16 `IsDateString`). */
export const dayStartIso = (day: string) => new Date(`${day}T00:00:00+05:00`).toISOString();
export const dayEndIso = (day: string) => new Date(`${day}T23:59:59.999+05:00`).toISOString();

/**
 * Harakat matnlari (ombor-sku 2-bo'lim): tur nomi va belgili miqdor («Band +1»), asos (lid raqami yoki bron/postavka
 * havolasi), izoh (server sababi yoki tur bo'yicha izoh), kim («Tizim · lid tasdiqlandi» yoki xodim).
 */
export function useMovementText() {
  const { t } = useTranslation();
  return useMemo(() => {
    const typeLabel = (movement: StockMovement) => (movement.type ? t(`skc.mv.${movement.type}` as TranslationKey) : t('skc.mv.other'));
    const why = (movement: StockMovement) => {
      const key = `skc.mv.why.${movement.rawType}`;
      return hasTranslation(key) ? t(key as TranslationKey) : null;
    };
    return {
      typeLabel,
      /** «Band +1»; ko'chirishda — «Ko'chirish» (miqdor alohida). */
      title: (movement: StockMovement) => (movement.type === 'TRANSFER' ? typeLabel(movement) : `${typeLabel(movement)} ${signedQuantity(movement.quantity)}`),
      quantity: (movement: StockMovement) => (movement.type === 'TRANSFER' ? String(movement.quantity) : signedQuantity(movement.quantity)),
      basis: (movement: StockMovement) => {
        // BE-59 ko'chirish: `referenceId` — qabul qilgan yacheyka ID si (raqam ma'nosiz), yacheykalar sababda
        // («Yacheyka A-01 → B-02») — izoh ustunida.
        if (movement.referenceType === 'CELL_MOVE') return null;
        if (movement.orderId) return movement.orderId;
        if (!movement.referenceId) return null;
        const key = `skc.ref.${movement.referenceType ?? ''}`;
        return t((hasTranslation(key) ? key : 'skc.ref.other') as TranslationKey, { id: movement.referenceId });
      },
      note: (movement: StockMovement) => movement.reason ?? why(movement),
      who: (movement: StockMovement) => {
        if (movement.actorName) return movement.actorName;
        if (movement.actorId) return t('skc.mv.actorId', { id: movement.actorId });
        const reason = why(movement);
        return reason ? `${t('skc.mv.system')} · ${reason}` : t('skc.mv.system');
      },
    };
  }, [t]);
}
