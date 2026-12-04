import type { DeliveryMode } from '../../adminProducts/model/adminProductTypes';
import type { CabinetPricing } from '../model/cabinetTypes';

/**
 * Yetkazish rejimi: optovik javobida `params` yo'q (NRX-2), shuning uchun hisobdan chiqariladi — ko'rinadigan yetkazish 0
 * bo'lsa «bepul», yashirilgan qism 0 bo'lsa «alohida» (mijoz to'liq tarifni ko'radi), aks holda «qisman».
 * Taklif §5: `calculation.deliveryMode` kelsa — shu.
 */
export function deliveryModeOf(calculation: CabinetPricing['calculation'] & { deliveryMode?: DeliveryMode | null }): DeliveryMode {
  const explicit = calculation.deliveryMode;
  if (explicit === 'FREE' || explicit === 'SEPARATE' || explicit === 'PARTIAL') return explicit;
  if (calculation.delivery.visibleCenter <= 0) return 'FREE';
  if (calculation.delivery.hidden <= 0) return 'SEPARATE';
  return 'PARTIAL';
}
