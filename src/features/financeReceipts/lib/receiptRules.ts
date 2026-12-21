import { buildCsv, type CsvColumn } from '../../../shared/lib/csv';
import type { FiscalProblemCode, FiscalReceipt, ReceiptFilters, ReceiptStatus, ReceiptTab } from '../model/receiptTypes';

/** Chek ma'lumoti tekshiriladigan buyurtma (backend `OrderStatusChangedEvent` dagi kerakli maydonlar). */
export interface FiscalOrder {
  items: ReadonlyArray<{ productId: string; quantity: number; salePrice: number; fiscal: { mxikCode: string | null; packageCode: string | null; wholesalerTin: string | null } | null }>;
  deliveryCost: number;
  codAmount: number;
}

/**
 * Backend `fiscalProblem()` (elchi-integration parcel.service.ts:110) bilan aynan bir xil: MXIK, qadoq kodi yoki optovik
 * STIR i yo'q, narx yoki yetkazish summasi noto'g'ri, chek jami COD ga teng emas — chek maydonlari Elchi'ga yuborilmaydi
 * (posilka chek maydonlarisiz ketadi → «Chek yo'q»). To'liq bo'lsa — null.
 */
export function fiscalProblem(order: FiscalOrder): { code: FiscalProblemCode; productId: string | null; message: string } | null {
  for (const item of order.items) {
    const fiscal = item.fiscal;
    if (!fiscal?.mxikCode || !fiscal.packageCode || !fiscal.wholesalerTin) {
      return { code: 'FISCAL_CODES_MISSING', productId: item.productId, message: `tovar ${item.productId}: MXIK, qadoq kodi yoki optovik STIR i yo‘q` };
    }
    if (!Number.isSafeInteger(item.salePrice) || item.salePrice < 0) {
      return { code: 'PRICE_INVALID', productId: item.productId, message: `tovar ${item.productId}: narx noto‘g‘ri (${item.salePrice})` };
    }
  }
  if (!Number.isSafeInteger(order.deliveryCost) || order.deliveryCost < 0) {
    return { code: 'DELIVERY_INVALID', productId: null, message: `yetkazish summasi noto‘g‘ri (${order.deliveryCost})` };
  }
  const total = order.items.reduce((sum, item) => sum + item.salePrice * item.quantity, order.deliveryCost);
  if (total !== order.codAmount) {
    return { code: 'TOTAL_MISMATCH', productId: null, message: `chek jami ${total} COD ${order.codAmount} ga teng emas` };
  }
  return null;
}

/** Elchi javobi (taklif: elchi-integration chek natijasini saqlaydi). */
export type ElchiReceiptState = { state: 'ISSUED'; amount: number } | { state: 'PENDING' } | { state: 'REJECTED' } | null;

/**
 * Chek holati: ma'lumot yetmagan — `NO_RECEIPT` (chek so'ralmagan); Elchi rad etdi — `ERROR`; chiqdi, lekin summasi
 * buyurtmadan farq qiladi — `AMOUNT_MISMATCH`; chiqdi — `ISSUED`; javob yo'q — `PENDING`.
 */
export function receiptStatus(problem: unknown, elchi: ElchiReceiptState, orderAmount: number): ReceiptStatus {
  if (problem) return 'NO_RECEIPT';
  if (!elchi || elchi.state === 'PENDING') return 'PENDING';
  if (elchi.state === 'REJECTED') return 'ERROR';
  return elchi.amount === orderAmount ? 'ISSUED' : 'AMOUNT_MISMATCH';
}

export const PROBLEM_STATUSES: readonly ReceiptStatus[] = ['ERROR', 'AMOUNT_MISMATCH', 'NO_RECEIPT'];
export const isProblem = (status: ReceiptStatus) => PROBLEM_STATUSES.includes(status);

/** Qidiruv: buyurtma (L-1155, 1155) yoki chek raqami, katta-kichik harfsiz. */
export function matchesSearch(item: Pick<FiscalReceipt, 'orderNumber' | 'orderId' | 'number'>, search: string): boolean {
  const query = search.trim().toLowerCase();
  if (!query) return true;
  return [item.orderNumber, item.orderId, item.number ?? ''].some((value) => value.toLowerCase().includes(query));
}

/** Sana (Toshkent kuni) — yetkazilgan kun bo'yicha. */
export function matchesFilters(item: FiscalReceipt, filters: Omit<ReceiptFilters, 'status'>, dayOf: (iso: string) => string): boolean {
  if (filters.date && dayOf(item.deliveredAt) !== filters.date) return false;
  if (filters.issuer && item.issuer !== filters.issuer) return false;
  return matchesSearch(item, filters.search);
}

export function receiptCounts(items: readonly Pick<FiscalReceipt, 'status'>[]): Record<ReceiptTab, number> {
  const counts: Record<ReceiptTab, number> = { ALL: items.length, ISSUED: 0, PENDING: 0, ERROR: 0, AMOUNT_MISMATCH: 0, NO_RECEIPT: 0 };
  for (const item of items) counts[item.status] += 1;
  return counts;
}

/** Chekdagi summa va buyurtma farqi (chek − buyurtma): `292 000 − 312 000 = −20 000`. */
export const amountDiff = (item: Pick<FiscalReceipt, 'receiptAmount' | 'orderAmount'>) => (item.receiptAmount === null ? null : item.receiptAmount - item.orderAmount);

/** Tovarlar summasi (yetkazishsiz). */
export const goodsAmount = (item: Pick<FiscalReceipt, 'items'>) => item.items.reduce((sum, line) => sum + line.price * line.quantity, 0);

export interface ReceiptCsvLabels {
  receipt: string;
  order: string;
  delivered: string;
  issuer: string;
  goods: string;
  delivery: string;
  orderAmount: string;
  receiptAmount: string;
  wholesaler: string;
  tin: string;
  status: string;
  note: string;
  statusText: (status: ReceiptStatus) => string;
  issuerText: (item: FiscalReceipt) => string;
  noteText: (item: FiscalReceipt) => string;
  dateTime: (iso: string) => string;
}

/** «Eksport — CSV»: ekrandagi filtrdagi cheklar, har maydon alohida ustunda, summa — butun son. */
export function receiptsCsv(items: readonly FiscalReceipt[], labels: ReceiptCsvLabels): string {
  const columns: CsvColumn<FiscalReceipt>[] = [
    { header: labels.receipt, value: (item) => item.number },
    { header: labels.order, value: (item) => item.orderNumber },
    { header: labels.delivered, value: (item) => labels.dateTime(item.deliveredAt) },
    { header: labels.issuer, value: (item) => labels.issuerText(item) },
    { header: labels.goods, value: (item) => goodsAmount(item) },
    { header: labels.delivery, value: (item) => item.deliveryAmount },
    { header: labels.orderAmount, value: (item) => item.orderAmount },
    { header: labels.receiptAmount, value: (item) => item.receiptAmount },
    { header: labels.wholesaler, value: (item) => item.wholesalerName },
    { header: labels.tin, value: (item) => item.wholesalerTin },
    { header: labels.status, value: (item) => labels.statusText(item.status) },
    { header: labels.note, value: (item) => labels.noteText(item) || null },
  ];
  return buildCsv(columns, items);
}
