import type { SalesSummary } from '../../../features/wholesalerCabinet/lib/ordersView';
import type { WholesalerOrderDetail, WholesalerOrderLine, WholesalerOrderRow } from '../../../features/wholesalerCabinet/model/orderTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

/** Taklif §2: buyurtma yo'q yoki boshqa optovikniki (borligi bilinmaydi) — yo'lning o'zi yo'qligidan (`NOT_FOUND`) farqi. */
export const ORDER_NOT_FOUND = 'ORDER_NOT_FOUND';

/** «62 × 140 000» yoki «62 × 140 000 + 20 × 60 000» (narx bo'yicha). */
export const formulaOf = (summary: Pick<SalesSummary, 'credited'>) => summary.credited.parts.map((part) => `${formatMoney(part.units)} × ${formatMoney(part.price)}`).join(' + ');

/** Oyna va telefon sahifasi ostidagi qator: «Simsiz quloqchinlar × 1 · Namangan viloyati» (+ yana N ta mahsulot). */
export function orderSubtitle(order: { lines: readonly Pick<WholesalerOrderLine, 'productName' | 'quantity'>[]; regionName: string | null }, t: Translate) {
  const first = order.lines[0];
  const base = t('wo.dialog.sub', { product: first?.productName ?? '', count: formatMoney(first?.quantity ?? 0), region: order.regionName ?? t('wo.dash') });
  return order.lines.length > 1 ? `${base} · ${t('wo.moreLines', { count: order.lines.length - 1 })}` : base;
}

/** Oyna sarlavhasi: server tafsiloti bo'lsa — undan (buyurtmaning hamma o'z qatorlari), bo'lmasa — ro'yxat qatoridan. */
export function orderHead(detail: WholesalerOrderDetail | undefined, row: WholesalerOrderRow | null) {
  if (detail) return { number: detail.orderNumber, status: detail.orderStatus, lines: detail.lines, regionName: detail.regionName };
  return row ? { number: row.orderNumber, status: row.orderStatus, lines: [{ productName: row.productName, quantity: row.quantity }], regionName: row.regionName } : null;
}
