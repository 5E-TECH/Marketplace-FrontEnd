import { addDays, tashkentDate } from '../../../shared/lib/tashkentTime';
import type { CabinetShipment, StockRow, StockTotals } from '../model/cabinetTypes';

/** Qoldiq ko'rsatkichlari (BE-30 `WholesalerStockTotalsDto`) — mahsulot qatori va jami uchun bir xil. */
export const STOCK_FIELDS = ['onHand', 'reserved', 'available', 'inTransit', 'outForDelivery', 'sold', 'returned', 'defective'] as const satisfies readonly (keyof StockTotals)[];

export const EMPTY_TOTALS: StockTotals = { onHand: 0, reserved: 0, available: 0, inTransit: 0, outForDelivery: 0, sold: 0, returned: 0, defective: 0 };

/** Panel qatorlari variant bo'yicha keladi — mahsulot bo'yicha yig'iladi (optovik-bosh «Mahsulotlar bo'yicha»). */
export function stockByProduct(rows: readonly StockRow[]): Map<string, StockTotals> {
  const result = new Map<string, StockTotals>();
  for (const row of rows) {
    const current = result.get(row.productId) ?? { ...EMPTY_TOTALS };
    for (const field of STOCK_FIELDS) current[field] += Number(row[field]) || 0;
    result.set(row.productId, current);
  }
  return result;
}

/** Mahsulotda ombor harakati bo'lganmi (kelgan, sotilgan, yo'lda…) — bo'lmasa qatorlar nol. */
export const hasMovement = (totals: StockTotals | undefined) => Boolean(totals && STOCK_FIELDS.some((field) => totals[field] > 0));

/**
 * «… sotuvga qolmadi» (optovik-bosh): sotuvdagi mahsulotning «Tayyor» qoldig'i tugagan, lekin u avval omborda
 * bo'lgan. Hali kelmagan tovar uchun banner chiqmaydi — u «Birinchi qadamlar»da.
 */
export const ranOut = (totals: StockTotals) => totals.available <= 0 && totals.onHand + totals.sold + totals.outForDelivery + totals.returned + totals.defective > 0;

/** Qatorlar yig'indisi — `stockTotals` kelmasa yoki filtrlangan qatorlar uchun. */
export function sumTotals(rows: Iterable<StockTotals>): StockTotals {
  const total = { ...EMPTY_TOTALS };
  for (const row of rows) for (const field of STOCK_FIELDS) total[field] += row[field];
  return total;
}

/** Ombor kutayotgan postavkalar («Omborga kelmoqda»): e'lon qilingan yoki yo'lda. */
export const isIncoming = (shipment: CabinetShipment) => shipment.status === 'DECLARED' || shipment.status === 'IN_TRANSIT';

/** Mahsulot bo'yicha kelayotgan eng yaqin postavka — «P-0113 bilan 60 dona kelmoqda». */
export function incomingFor(productId: string, shipments: readonly CabinetShipment[]): { shipment: CabinetShipment; quantity: number } | null {
  const candidates = shipments
    .filter(isIncoming)
    .map((shipment) => ({ shipment, quantity: shipment.items.filter((item) => item.productId === productId).reduce((sum, item) => sum + item.declared, 0) }))
    .filter((entry) => entry.quantity > 0)
    .sort((a, b) => a.shipment.expectedAt.localeCompare(b.shipment.expectedAt));
  return candidates[0] ?? null;
}

/**
 * Keyingi akt-sverka — har dushanba 09:00 (Toshkent, BE-33 cron). Dushanba 09:00 dan oldin — shu kun.
 * `YYYY-MM-DD` qaytadi.
 */
export function nextSettlementDay(now = Date.now()): string {
  const today = tashkentDate(now);
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  const hour = new Date(now + 5 * 60 * 60 * 1000).getUTCHours();
  if (weekday === 1 && hour < 9) return today;
  const ahead = (8 - weekday) % 7 || 7;
  return addDays(today, ahead);
}

/** `2027-01-18` → «18.01.2027». */
export function dayLabel(isoDate: string): string {
  const [year, month, day] = isoDate.slice(0, 10).split('-');
  return year && month && day ? `${day}.${month}.${year}` : isoDate;
}

/** Akt davri: «04.01–10.01.2027» (bir yil) yoki «28.12.2026–03.01.2027». */
export function periodLabel(start: string, end: string): string {
  const from = dayLabel(start);
  const to = dayLabel(end);
  return from.slice(6) === to.slice(6) ? `${from.slice(0, 5)}–${to}` : `${from}–${to}`;
}

/** Hisob raqamining oxirgi 4 raqami — «hisob ···· 9001». */
export const accountTail = (account: string | null | undefined) => (account ? account.replace(/\D/g, '').slice(-4) : '');
