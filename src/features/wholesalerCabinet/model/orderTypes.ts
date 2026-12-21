import type { MoneyState } from './paymentTypes';

/**
 * Optovik «Buyurtmalar» va «Qaytgan tovar va brak» (FE-41; optovik-buyurtmalar, optovik-qaytganlar). Backend BE-61
 * (dev b0e9ab7): `GET /wholesaler/orders` (qator — buyurtmadagi optovikning bitta mahsuloti, yorliqlar soni va donasi)
 * va `GET /wholesaler/returns` (mijoz olmagan / mijoz qaytargan posilkalar, saralash natijasi, OT-aktlar). Buyurtma holat
 * tarixi va pul yozuvlari (`GET /wholesaler/orders/{id}`) — hali taklif (docs/api-taklif/fe-41-optovik-buyurtmalar.md §2).
 * Mijoz ismi, telefoni va manzili hech qayerda yo'q — faqat viloyat nomi.
 */

/** Buyurtma holati (backend `LeadOrderStatus`, optovikka ko'rinadiganlari). */
export const WHOLESALER_ORDER_STATUSES = [
  'CONFIRMED', 'PICKING', 'PACKED', 'HANDED_TO_ELCHI', 'IN_TRANSIT', 'DELIVERED', 'REMITTED', 'SETTLED',
  'RETURN_REQUESTED', 'REFUSED', 'RETURNING', 'RETURNED_GRADED', 'CANCELLED',
] as const;
export type WholesalerOrderStatus = (typeof WHOLESALER_ORDER_STATUSES)[number];

/**
 * Yorliqlar — backend `WholesalerOrderTab`: Omborda, Yo'lda, Yetkazildi (qaytarish so'ralgani ham), Mijoz olmadi
 * (Elchi'da, qaytmoqda yoki saralangan), Mijoz qaytardi (yetkazilgandan keyin, pul teskari yozilgan), Bekor qilindi.
 * `ALL` — frontend «Hammasi» (`status` yuborilmaydi).
 */
export const ORDER_TAB_STATUSES = ['WAREHOUSE', 'TRANSIT', 'DELIVERED', 'REFUSED', 'RETURNED', 'CANCELLED'] as const;
export type OrderTabStatus = (typeof ORDER_TAB_STATUSES)[number];
export const ORDER_TABS = ['ALL', ...ORDER_TAB_STATUSES] as const;
export type OrderTab = (typeof ORDER_TABS)[number];
export type OrderCounts = Record<OrderTab, number>;

/** `WholesalerOrderRowDto`: buyurtmadagi optovikning bitta mahsuloti (upsell bilan aralashda faqat o'z tovari). */
export interface WholesalerOrderRow {
  orderId: string;
  orderNumber: string;
  /** Buyurtma sanasi (liddan buyurtma yaratilgan — tasdiqlangan vaqt); davr filtri shu bo'yicha. */
  createdAt: string;
  productId: string;
  productName: string;
  quantity: number;
  /** Viloyat nomi (tuman, manzil va mijoz yo'q); geo javob bermasa — null. */
  regionName: string | null;
  /** Yorliq (hozirgi holat guruhi). */
  status: OrderTabStatus;
  /** Aniq holat (T5) — yorliq ichidagi belgi. */
  orderStatus: WholesalerOrderStatus;
  /** Optovikka summa: bazaviy narx × dona (moliya formulasi); narx nusxasi yo'q eski qatorda — null. */
  amount: number | null;
}

export interface WholesalerOrderPage {
  items: WholesalerOrderRow[];
  /** Tanlangan yorliqdagi qatorlar. */
  total: number;
  page: number;
  limit: number;
  /** Qatorlar soni yorliq bo'yicha (yorliq filtrisiz; davr va mahsulot bo'yicha). */
  counts: OrderCounts;
  /** Dona yorliq bo'yicha; filtrsiz `units.DELIVERED` = panel `stockTotals.sold`. */
  units: OrderCounts;
}

/** `GET /wholesaler/orders` so'rovi — backend faqat shularni qabul qiladi (boshqa parametr — 400). */
export interface WholesalerOrderParams {
  status: OrderTab;
  productId: string;
  from: string;
  to: string;
  page: number;
  limit: number;
}

/** Backend chegarasi: `limit` 1…100. */
export const ORDERS_MAX_LIMIT = 100;

/** Holat tarixi qadami (backend `order_status_history` dan, faqat holat va vaqt — kim o'zgartirgani yo'q). */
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

/** Buyurtmadagi optovikning mahsulot qatori (taklif §2). */
export interface WholesalerOrderLine {
  productId: string;
  productName: string;
  quantity: number;
  /** Bazaviy (optovik) narx — yozuv shu narxda. */
  unitPrice: number;
}

/**
 * Taklif §2: buyurtma — ro'yxat qatori maydonlari (buyurtma darajasida) + o'z qatorlari, holat o'zgargan vaqt, holat
 * tarixi va pul yozuvlari.
 */
export interface WholesalerOrderDetail {
  orderId: string;
  orderNumber: string;
  createdAt: string;
  regionName: string | null;
  status: OrderTabStatus;
  orderStatus: WholesalerOrderStatus;
  /** Holat o'zgargan vaqt (ISO). */
  statusAt: string;
  lines: WholesalerOrderLine[];
  history: OrderHistoryStep[];
  entries: OrderMoneyEntry[];
  /** Keyingi haftalik akt-sverka kuni (`YYYY-MM-DD`). */
  nextSettlementDate: string | null;
  /** Qaytarish muddati (kun) — akt-sverkaga kirish shartidan. */
  returnWindowDays: number | null;
}

/**
 * «Sizga» holati: yetkazilmaguncha — `PENDING` («yetkazilgach yoziladi»), bekor/mijoz olmadi — `NONE` («yozilmaydi»),
 * yetkazilgach — moliya yozuvi holati (oynada, yozuvlardan).
 */
export type OrderMoneyState = 'PENDING' | 'NONE' | MoneyState;

// ── Qaytganlar ─────────────────────────────────────────────────────────────

/** `REFUSED` — mijoz olmagan posilka, `CUSTOMER_RETURN` — yetkazilgandan keyin mijoz qaytargani. */
export const RETURN_KINDS = ['REFUSED', 'CUSTOMER_RETURN'] as const;
export type ReturnKind = (typeof RETURN_KINDS)[number];
/** `AT_COURIER` — posilka Elchi'da, `SORTING` — omborda saralanmoqda, `SORTED` — saralandi. */
export const RETURN_STAGES = ['AT_COURIER', 'SORTING', 'SORTED'] as const;
export type ReturnStage = (typeof RETURN_STAGES)[number];

/** `WholesalerReturnSortingDto`: saralash natijasi (faqat `SORTED` da). */
export interface WholesalerReturnSorting {
  /** Yaroqli — omborga qaytdi, yana sotuvda. */
  restocked: number;
  defective: number;
  sortedAt: string;
  /** Brak akti (BA-…) — PDF `GET /wholesaler/stock/acts/{defectAct}.pdf`. */
  defectAct: string | null;
  /** Shu brakdan optovikka topshirilgani (topshirilgan OT-akt bilan). */
  handedToWholesaler: number;
  /** Shu brak kirgan OT-akt (imzo kutayotgan yoki topshirilgan). */
  returnAct: string | null;
}

/** `WholesalerReturnRowDto`: qaytish yo'lidagi buyurtmadagi optovikning bitta mahsuloti. */
export interface WholesalerReturnRow {
  orderId: string;
  orderNumber: string;
  kind: ReturnKind;
  stage: ReturnStage;
  /** Qaytish yo'liga kirgan vaqt (mijoz olmagani yoki mijoz qaytarishi tasdiqlangani). */
  returnedAt: string;
  productId: string;
  productName: string;
  quantity: number;
  regionName: string | null;
  /** `CUSTOMER_RETURN` — teskari yoziladigan bazaviy summa; `REFUSED` — null. */
  amount: number | null;
  sorting: WholesalerReturnSorting | null;
}

/** `WholesalerCabinetReturnActDto`: optovikka topshirish akti (OT-…, BE-57). */
export interface WholesalerReturnAct {
  id: string;
  number: string;
  /** `AWAITING_SIGNATURE` — vakil imzosi kutilmoqda; `HANDED` — topshirildi («olib ketildi»). */
  status: 'AWAITING_SIGNATURE' | 'HANDED';
  createdAt: string;
  handedAt: string | null;
  quantity: number;
  /** Shundan brak. */
  defective: number;
  /** Shundan qaytarib olish so'rovi (sotuvdagi partiya). */
  lotReturn: number;
  /** Akt qatorlari soni. */
  lines: number;
  /** Imzolangan skan yuklangan. */
  signed: boolean;
}

export type ReturnCounts = Record<'ALL' | ReturnKind, number>;

export interface WholesalerReturnsPage {
  items: WholesalerReturnRow[];
  total: number;
  page: number;
  limit: number;
  /** Tur bo'yicha qatorlar (tur filtrisiz; davr va mahsulot bo'yicha). */
  counts: ReturnCounts;
  /** OT-aktlar — imzo kutayotgan va topshirilgan, yangisi tepada, 50 tagacha; filtrlarga bog'liq emas. */
  acts: WholesalerReturnAct[];
}

export interface WholesalerReturnParams {
  kind: 'ALL' | ReturnKind;
  productId: string;
  page: number;
  limit: number;
}
