import type { MoneyState } from './paymentTypes';

/**
 * Optovik «Buyurtmalar» va «Qaytgan tovar va brak» (FE-41; optovik-buyurtmalar, optovik-qaytganlar). Backendda
 * optovikning buyurtmalar ro'yxati, holat tarixi va brakni topshirish aktlari yo'q — taklif
 * (docs/api-taklif/fe-41-optovik-buyurtmalar.md). Sonlar (KPI, sotuv hisoboti, qaytganlar, brak) — mavjud BE-25/BE-30
 * yo'llaridan: `/wholesaler/products/:id/sales`, `…/returns`, `/wholesaler/stock/*`, `/wholesaler/dashboard`.
 * Mijoz ismi, telefoni va manzili hech qayerda yo'q — faqat viloyat.
 */

/** Buyurtma holati (backend `LeadOrderStatus`, optovikka ko'rinadiganlari). */
export const WHOLESALER_ORDER_STATUSES = [
  'CONFIRMED', 'PICKING', 'PACKED', 'HANDED_TO_ELCHI', 'IN_TRANSIT', 'DELIVERED', 'REMITTED', 'SETTLED',
  'RETURN_REQUESTED', 'REFUSED', 'RETURNING', 'RETURNED_GRADED', 'CANCELLED',
] as const;
export type WholesalerOrderStatus = (typeof WHOLESALER_ORDER_STATUSES)[number];

/** Holat tablari (optovik-buyurtmalar): Omborda, Yo'lda, Yetkazildi, Qaytish, Bekor qilindi. */
export const ORDER_TABS = ['ALL', 'WAREHOUSE', 'TRANSIT', 'DELIVERED', 'RETURN', 'CANCELLED'] as const;
export type OrderTab = (typeof ORDER_TABS)[number];

/** «Qaytish» tabi ichidagi holatlar (jadval izohi: «qaytarish so'raldi 2 · rad etildi 2 · …»). */
export const RETURN_STATUSES = ['RETURN_REQUESTED', 'REFUSED', 'RETURNING', 'RETURNED_GRADED'] as const satisfies readonly WholesalerOrderStatus[];
export type ReturnStatus = (typeof RETURN_STATUSES)[number];

/**
 * «Sizga» ustuni: yetkazilmaguncha — `PENDING` («yetkazilgach yoziladi»), bekor/mijoz olmadi — `NONE` («yozilmaydi»),
 * yetkazilgach — moliya yozuvi holati (ushlab turilgan, to'lanadigan, to'langan, teskari yozildi).
 */
export type OrderMoneyState = 'PENDING' | 'NONE' | MoneyState;
export const ORDER_MONEY_STATES: readonly OrderMoneyState[] = ['PENDING', 'NONE', 'HELD', 'PAYABLE', 'PAID', 'REVERSED'];

export interface WholesalerOrderLine {
  productId: string;
  productName: string;
  quantity: number;
  /** Bazaviy (optovik) narx — yozuv shu narxda. */
  unitPrice: number;
}

/** Saralash natijasi (`RETURNED_GRADED`): yaroqli omborga, brak — akt bilan optovikka. */
export interface WholesalerOrderGrade {
  sellable: number;
  defective: number;
}

export interface WholesalerOrderRow {
  id: string;
  number: string;
  /** Tasdiqlangan vaqt (ISO) — davr filtri shu bo'yicha. */
  confirmedAt: string;
  /** Viloyat (SOATO) va nomi — tuman, ko'cha va mijoz yo'q. */
  regionCode: string | null;
  regionName: string | null;
  /** Faqat shu optovikning tovarlari (ko'p tovarli buyurtmada boshqa optovik qatori ko'rinmaydi). */
  lines: WholesalerOrderLine[];
  status: WholesalerOrderStatus;
  /** Holat o'zgargan vaqt (ISO). */
  statusAt: string;
  grade: WholesalerOrderGrade | null;
  /** Ishorali summa: yetkazilgan — musbat, teskari — manfiy; `PENDING`/`NONE` — 0. */
  money: { state: OrderMoneyState; amount: number };
}

export interface WholesalerOrderPage {
  items: WholesalerOrderRow[];
  total: number;
  page: number;
  limit: number;
  /** Tablar soni — holatdan boshqa filtrlar bilan. */
  counts: Record<OrderTab, number>;
  /** «Qaytish» tabi tarkibi. */
  returnCounts: Record<ReturnStatus, number>;
}

export interface WholesalerOrderParams {
  status: OrderTab;
  search: string;
  productId: string;
  regionCode: string;
  from: string;
  to: string;
  page: number;
  limit: number;
}

/** Holat tarixi qadami (backend `lead_order_status_history` dan, faqat holat va vaqt — kim o'zgartirgani yo'q). */
export interface OrderHistoryStep {
  status: WholesalerOrderStatus;
  at: string;
}

/** Pul yozuvi: sotuv (yetkazilganda) yoki teskari yozuv (mijoz qaytargach). */
export interface OrderMoneyEntry {
  id: string;
  kind: 'SALE' | 'REVERSAL';
  amount: number;
  quantity: number;
  unitPrice: number;
  state: MoneyState;
  at: string;
  /** Kirgan akt-sverka (`AS-…`) — hali kirmagan bo'lsa `null`. */
  settlementNumber: string | null;
}

export interface WholesalerOrderDetail extends WholesalerOrderRow {
  history: OrderHistoryStep[];
  entries: OrderMoneyEntry[];
  /** Keyingi haftalik akt-sverka kuni (`YYYY-MM-DD`). */
  nextSettlementDate: string | null;
  /** Qaytarish muddati (kun) — akt-sverkaga kirish shartidan. */
  returnWindowDays: number | null;
}

// ── Qaytganlar va brak ─────────────────────────────────────────────────────

/** Brakni optovikka topshirish akti (OT-…): tayyor — imzo kutilmoqda; imzolangan — olib ketildi. */
export interface StockReturnActLine {
  defectId: string;
  productId: string;
  productName: string;
  quantity: number;
  origin: 'RECEIVING' | 'RETURN';
  /** Asos hujjati: qabul akti (P-…) yoki brak akti (BA-…). */
  basis: string | null;
  orderNumber: string | null;
}

export interface StockReturnActRow {
  id: string;
  number: string;
  status: 'READY' | 'SIGNED';
  readyAt: string;
  signedAt: string | null;
  quantity: number;
  lines: StockReturnActLine[];
}
