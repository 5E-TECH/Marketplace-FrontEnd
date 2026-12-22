/**
 * Optovik «Sotuv tahlili» (optovik-sotuv-tahlili №252, TZ 6.9 OPT-5) va «Sekin sotilayotgan tovar» (optovik-sekin №253,
 * TZ 6.6 OMB-8) — backend BE-99 `GET /wholesaler/analytics` va BE-98 `GET /wholesaler/stock/stale-lots` javoblari
 * (`WholesalerAnalytics*Dto`, `WholesalerStaleLot*Dto`). Maydonlar `contractAssertions.ts` da DTO bilan solishtiriladi.
 */

/** Operator rad sabablari (`LeadRejectReason`) va «mijoz posilkani olmadi» — doim shu beshta qator, shu tartibda. */
export const REJECT_REASON_KEYS = ['TOO_EXPENSIVE', 'NOT_NEEDED', 'BOUGHT_ELSEWHERE', 'OTHER', 'ELCHI_REFUSED'] as const;
export type RejectReasonKey = (typeof REJECT_REASON_KEYS)[number];
export type RejectSource = 'OPERATOR' | 'ELCHI';

/** Jami — mahsulot kartasi «Sotuv» (`GET /wholesaler/products/{id}/sales`) bilan bir hisob. */
export interface AnalyticsTotal {
  orders: number;
  delivered: number;
  refused: number;
  /** delivered × 100 ÷ (delivered + refused), yaxlitlangan; maxraj 0 — null. */
  saleRate: number | null;
  inProgress: { warehouse: number; transit: number };
  cancelled: number;
}

/** Viloyat qatori (faqat buyurtmasi borlari, ko'p buyurtmali tepada) — yig'indisi `total`. */
export interface AnalyticsRegion {
  regionSoato: string | null;
  /** Elchi hududlar keshidan; olinmasa — null (sonlar baribir bor). */
  regionName: string | null;
  orders: number;
  delivered: number;
  refused: number;
  saleRate: number | null;
}

export interface AnalyticsRejectReason {
  reason: RejectReasonKey;
  source: RejectSource;
  count: number;
  /** Butun foiz, qatorlar yig'indisi aniq 100; rad umuman yo'q — null. */
  share: number | null;
}

export interface AnalyticsRejects {
  total: number;
  operator: number;
  /** Mijoz posilkani olmadi — `total.refused` bilan bir son. */
  elchi: number;
  items: AnalyticsRejectReason[];
}

/** Toshkent haftasi (dushanba–yakshanba), chetlari davr bilan kesilgan; bo'sh hafta ham keladi. */
export interface AnalyticsWeek {
  /** Haftaning dushanbasi (kalit). */
  week: string;
  from: string;
  to: string;
  orders: number;
  delivered: number;
  refused: number;
  saleRate: number | null;
}

export interface WholesalerAnalytics {
  from: string;
  to: string;
  productId: string | null;
  /** Sonlar shu vaqtdagi holat (haftalik kesh). */
  generatedAt: string;
  /** Keyingi yangilanish — keyingi dushanba 00:00 (Toshkent). */
  refreshAt: string;
  total: AnalyticsTotal;
  regions: AnalyticsRegion[];
  rejectReasons: AnalyticsRejects;
  weeks: AnalyticsWeek[];
}

export interface AnalyticsParams {
  /** `YYYY-MM-DD` (Toshkent), ikkalasi ham kiradi; ko'pi bilan 366 kun. */
  from: string;
  to: string;
  productId?: string;
}

/** Partiyadagi ochiq qaytarib olish so'rovi (`REQUESTED` — admin ko'rmoqda, `SCHEDULED` — olib ketish kuni belgilangan). */
export interface StaleLotReturnRequest {
  id: string;
  quantity: number;
  status: 'REQUESTED' | 'SCHEDULED' | 'DONE' | 'CANCELLED' | 'REJECTED';
  createdAt: string;
  pickupDate: string | null;
}

/** 90 kundan beri sotilmagan partiya (`GET /wholesaler/stock/lots` qatori, faqat `ON_SALE` va qoldiqli). */
export interface StaleLot {
  /** Postavka qatori — «Qaytarib olish» `POST /wholesaler/stock/lots/{id}/return-request`. */
  id: string;
  number: string;
  stockLotId: string | null;
  batch: string | null;
  productId: string;
  productName: string;
  sku: string;
  variantId: string;
  receivedAt: string;
  /** SKU ning oxirgi sotuvi (Elchi'ga topshirish), hamma partiyalari bo'yicha; hali sotilmagan — null. */
  lastSaleAt: string | null;
  daysWithoutSale: number;
  onHand: number;
  expiryDate: string | null;
  /** Partiya kirgan oxirgi haftalik xabar; hali bo'lmagan — null. */
  notifiedAt: string | null;
  returnRequest: StaleLotReturnRequest | null;
}

export interface StaleLots {
  /** Necha kun sotuvsiz — ro'yxatga kiradi (90). */
  staleDays: number;
  items: StaleLot[];
}
