/**
 * Fiskal cheklar (FE-44, BE-41, EQ-09: chekni Elchi kuryeri chiqaradi). Backend (b0e9ab7 da ham) chek holatini saqlamaydi va
 * gateway endpointi yo'q — ro'yxat, xulosa va eksport taklif: docs/api-taklif/fe-44-moliya-bonus-cheklar.md §4–§6.
 * Moliya uchun faqat o'qish (qabul mezoni 4): qayta yuborish, tuzatish amallari yo'q.
 */

export type ReceiptStatus = 'ISSUED' | 'PENDING' | 'ERROR' | 'AMOUNT_MISMATCH' | 'NO_RECEIPT';
export const RECEIPT_STATUSES: readonly ReceiptStatus[] = ['ISSUED', 'PENDING', 'ERROR', 'AMOUNT_MISMATCH', 'NO_RECEIPT'];

/** Kim chiqaradi: EQ-09 — Elchi kuryeri; virtual kassa va elektron chek — keyingi variantlar (28-qaror). */
export type ReceiptIssuer = 'ELCHI_COURIER' | 'VIRTUAL_KASSA' | 'ELECTRONIC';
export const RECEIPT_ISSUERS: readonly ReceiptIssuer[] = ['ELCHI_COURIER', 'VIRTUAL_KASSA', 'ELECTRONIC'];

/** Backend `fiscalProblem()` sabablari (elchi-integration parcel.service.ts:110). */
export type FiscalProblemCode = 'FISCAL_CODES_MISSING' | 'PRICE_INVALID' | 'DELIVERY_INVALID' | 'TOTAL_MISMATCH';

export interface ReceiptItem {
  productId: string;
  name: string;
  quantity: number;
  /** Bir dona narxi (`salePrice`), so'm. */
  price: number;
  mxikCode: string | null;
  packageCode: string | null;
}

export interface FiscalReceipt {
  /** Bitta buyurtmaga bitta chek — buyurtma id si. */
  id: string;
  orderId: string;
  /** «L-1155» */
  orderNumber: string;
  status: ReceiptStatus;
  /** Elchi bergan chek raqami; hali yo'q — null. */
  number: string | null;
  issuer: ReceiptIssuer | null;
  issuedAt: string | null;
  deliveredAt: string;
  /** Markazgacha / eshikkacha. */
  deliveryType: 'HUB' | 'DOOR' | null;
  items: ReceiptItem[];
  deliveryAmount: number;
  /** Buyurtma (COD) summasi — muhrlangan. */
  orderAmount: number;
  /** Chekdagi summa (Elchi kuryeri yig'gani); chek yo'q — null. */
  receiptAmount: number | null;
  wholesalerName: string | null;
  wholesalerTin: string | null;
  paymentMethod: 'CASH' | 'CARD' | null;
  fiscalSign: string | null;
  receiptUrl: string | null;
  /** Elchi rad etish sababi (`ERROR`). */
  errorMessage: string | null;
  /** Chek ma'lumoti yetishmaydi (`NO_RECEIPT`) — `fiscalProblem()`. */
  problem: { code: FiscalProblemCode; productId: string | null; message: string } | null;
}

export type ReceiptTab = 'ALL' | ReceiptStatus;

export interface ReceiptFilters {
  /** Toshkent sanasi; null — hamma kun. */
  date: string | null;
  status: ReceiptStatus | null;
  issuer: ReceiptIssuer | null;
  search: string;
}

export interface ReceiptPage {
  items: FiscalReceipt[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  /** Tab sonlari (sana, chiqaruvchi va qidiruv bo'yicha). */
  counts: Record<ReceiptTab, number>;
}

export interface ReceiptSummary {
  date: string | null;
  total: number;
  issued: number;
  pending: number;
  /** Xato, summa farqi va chek yo'q. */
  problems: number;
  deliveredOrders: number;
  ordersAmount: number;
  lastIssuedAt: string | null;
  /** Diqqat talab qiladigan cheklar (yangisi birinchi, ko'pi bilan 5): xato, summa farqi, chek yo'q. */
  attention: FiscalReceipt[];
}

export type Available<T> = { available: true; data: T } | { available: false; status: number };
