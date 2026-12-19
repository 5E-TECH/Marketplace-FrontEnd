import type { StockLot } from './cabinetTypes';

/**
 * Qoldiq sahifasi (optovik-qoldiq, FE-23) — BE-30 da yo'q ma'lumotlar, taklif §9 (docs/api-taklif/fe-23-optovik-kabineti.md):
 * harakatlar jurnali, brak ro'yxati, jarayondagi qaytish va qabul, partiyani qaytarib olish so'rovi.
 */

/** Harakat turi: kirim (qabul), band (buyurtma tasdiqlandi), band bo'shadi, chiqim (Elchi'ga topshirildi), qaytdi, brak, hisobdan chiqarildi. */
export type StockMovementType = 'RECEIVED' | 'RESERVED' | 'RELEASED' | 'SHIPPED' | 'RETURNED' | 'DEFECT' | 'WRITTEN_OFF';
export const STOCK_MOVEMENT_TYPES: readonly StockMovementType[] = ['RECEIVED', 'RESERVED', 'RELEASED', 'SHIPPED', 'RETURNED', 'DEFECT', 'WRITTEN_OFF'];

/** Harakat manbasi: postavka (P-…), buyurtma (L-…), qaytgan posilka (L-…), topshirish akti (T-…), ombor tuzatishi. */
export type StockSourceKind = 'SHIPMENT' | 'ORDER' | 'RETURN' | 'HANDOVER' | 'ADJUSTMENT';

/** Harakat hujjati: qabul akti (P-…), brak akti (BA-…), topshirish akti (T-…). */
export type StockActKind = 'RECEIVING' | 'DEFECT' | 'HANDOVER';

export interface StockMovement {
  id: string;
  /** ISO vaqt. */
  at: string;
  type: StockMovementType;
  productId: string;
  productName: string;
  /** Ishorali: +20 (kirim), +1 (band), −12 (chiqim). */
  quantity: number;
  /** Harakatdan keyingi «Omborda / band». */
  onHand: number;
  reserved: number;
  /** Partiya (postavka raqami) — ma'lum bo'lsa. */
  lotNumber: string | null;
  source: { kind: StockSourceKind; id: string; number: string };
  act: { kind: StockActKind; id: string; number: string } | null;
}

/** Davrdagi harakatlar + Elchi'ga topshirish (chiqim yakunlanganda yoziladi) izohi. */
export interface StockMovementPage {
  items: StockMovement[];
  handover: {
    last: { number: string; at: string; quantity: number; parcels: number } | null;
    /** Bugungi ochiq akt (hali chiqim yozilmagan). */
    openNumber: string | null;
  } | null;
}

/** Brak: qabulda topilgan (postavka) yoki qaytgan posilkadan saralashda. */
export interface StockDefect {
  id: string;
  productId: string;
  productName: string;
  quantity: number;
  origin: 'RECEIVING' | 'RETURN';
  shipmentId: string | null;
  shipmentNumber: string | null;
  /** Qaytgan posilka (buyurtma) raqami — `RETURN` da. */
  orderNumber: string | null;
  /** Brak akti (BA-…) — `RETURN` da; qabuldagi brak postavka aktida. */
  act: { id: string; number: string } | null;
  at: string;
  /** Omborchi izohi: «2 ta shishaning qopqog‘i singan». */
  comment: string | null;
  /** Taklif (fe-41 §4): brak rasmlari (URL, omborchi saralashda olgan); server hali bermaydi — maydon yo'q. */
  photos?: string[];
}

/** Brakni optovikka topshirish akti (OT-…): tayyor — vakil imzolagach brak qoldiqdan chiqadi. */
export interface StockReturnAct {
  id: string;
  number: string;
  readyAt: string;
  quantity: number;
}

export interface StockDefects {
  items: StockDefect[];
  returnAct: StockReturnAct | null;
}

/** Jarayonda: mijoz olmagan posilkalar (omborda saralanmoqda / Elchi'da) va hozir sanalayotgan postavkalar. */
export interface StockInProgress {
  returning: Array<{ productId: string; sorting: number; atCourier: number }>;
  receiving: Array<{ shipmentId: string; number: string; productId: string; productName: string; declared: number; counted: number; defective: number }>;
  /** Bandni ushlab turgan buyurtmalar (sotuvda 0 bannerida — «u ham bandda (L-1232)»). */
  reservedOrders: Array<{ productId: string; orders: string[] }>;
}

/** Partiya + taklif maydoni: muddati yaqin (xabar kuni — [TZ’da yo‘q]). */
export type StockLotView = StockLot & { expiryWarning?: boolean };

export interface LotReturnRequest {
  lotId: string;
  quantity: number;
  comment: string;
}

export interface LotReturnRequestResult {
  id: string;
  lotId: string;
  quantity: number;
  status: 'REQUESTED';
  createdAt: string;
}
