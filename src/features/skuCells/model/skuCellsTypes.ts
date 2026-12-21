import type { WarehouseStockRow } from '../../inbound/model/inboundTypes';

/**
 * «SKU va yacheykalar» (FE-39; ombor-sku, ombor-yacheykalar, hujjat-shtrix-kod). Real: qoldiq, harakatlar, partiyalar
 * (`/admin/inventory/stock|movements|lots`, BE-16/BE-17). Taklif (BE-59, docs/api-taklif/fe-39-ombor-sku.md):
 * yacheykalar ma'lumotnomasi, ko'chirish, SKU partiyalari, tuzatish so'rovi. Alohida faylda: mock ham ishlatadi.
 */

/** SKU qatori: `GET /admin/inventory/stock` + taklif maydonlari (§1): turkum, og'irlik, muddat kuzatiladimi. */
export interface SkuRow extends WarehouseStockRow {
  categoryName: string | null;
  weightKg: number | null;
  /** `null` — server aytmadi (taklif maydoni yo'q): partiyalar bo'yicha aniqlanadi. */
  expiryTracked: boolean | null;
}

/** Yacheykadagi SKU (ma'lumotnoma javobida yoki qoldiqdan). */
export interface CellSku {
  variantId: string;
  productName: string;
  barcode: string | null;
  sku: string | null;
  onHand: number;
}

export interface WarehouseCell {
  code: string;
  /** Ma'lumotnomada yaratilgan vaqt; qoldiqdan olinganda — `null`. */
  createdAt: string | null;
  /** Yorliq oxirgi marta chop etilgan vaqt; `null` — chop etilmagan (yoki server bilmaydi). */
  labelPrintedAt: string | null;
  skus: CellSku[];
}

/**
 * Yacheykalar: `server` — ma'lumotnoma (taklif `GET /warehouse/cells`); `stock` — server hali bermaydi (404), faqat
 * qoldiqdagi (tovar turgan) yacheykalar ko'rsatiladi — soxta bo'sh yacheyka chizilmaydi.
 */
export interface CellsDirectory {
  source: 'server' | 'stock';
  items: WarehouseCell[];
}

export type BatchState = 'IN_STOCK' | 'EMPTY' | 'RECEIVING';

export interface SkuBatch {
  /** Partiya raqami («P-0097», «P-0120-2»). */
  batch: string;
  /** Kelgan vaqt (ISO yoki `YYYY-MM-DD`; ekranda Toshkent sanasi); qabuldagi — kutilgan kun. */
  receivedAt: string | null;
  quantity: number;
  expiryDate: string | null;
  /** Muddat − 60 kun; shundan keyin sotilmaydi. */
  sellableUntil: string | null;
  blocked: boolean;
  state: BatchState;
  /** Hisobdan chiqarishda (`lotId`) — muddatli partiya. */
  lotId: string | null;
}

/**
 * SKU partiyalari: `server` — taklif `GET /warehouse/skus/{variantId}/batches`; `lots` — server bermadi, muddatli
 * partiyalar real `GET /admin/inventory/lots` dan; `none` — server bermadi va muddatli partiya yo'q.
 */
export interface SkuBatches {
  source: 'server' | 'lots' | 'none';
  items: SkuBatch[];
}

/** BE-16 `StockMovementType` (T2). */
export const MOVEMENT_TYPES = ['INBOUND', 'OUTBOUND', 'RESERVE', 'RELEASE', 'COMMIT', 'ADJUST', 'TRANSFER', 'RETURN', 'DEFECT', 'WRITE_OFF', 'RETURN_TO_SUPPLIER'] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

/** `GET /admin/inventory/movements` qatori + taklif maydonlari (§6): `orderId`, `actorName`, yacheyka ko'chishi. */
export interface StockMovement {
  id: string;
  type: MovementType | null;
  /** Server yuborgan tur (noma'lum tur ham ko'rinadi). */
  rawType: string;
  quantity: number;
  onHandAfter: number;
  reservedAfter: number;
  referenceType: string | null;
  referenceId: string | null;
  reason: string | null;
  actorId: string | null;
  actorName: string | null;
  orderId: string | null;
  fromCell: string | null;
  toCell: string | null;
  createdAt: string;
}

export interface MovementPage {
  items: StockMovement[];
  total: number;
  page: number;
  limit: number;
}

export interface MovementParams {
  variantId: string;
  dateFrom?: string;
  dateTo?: string;
  type?: MovementType;
  page: number;
  limit: number;
}

export interface NewCellsPayload {
  zone: string;
  rack: number;
  levelFrom: number;
  levelTo: number;
}

export interface MoveSkuPayload {
  variantId: string;
  toCell: string;
  comment?: string;
}

export type AdjustKind = 'CORRECTION' | 'WRITE_OFF';

/** Tuzatish yoki hisobdan chiqarish so'rovi — admin tasdiqlaydi (taklif §8). */
export interface AdjustRequestPayload {
  variantId: string;
  kind: AdjustKind;
  /** Tuzatish — haqiqiy son; hisobdan chiqarish — chiqariladigan dona. */
  quantity: number;
  batch: string | null;
  lotId: string | null;
  reason: string;
}

/** Skan natijasi (ombor-sku 1-bo'lim): SKU, yacheyka yoki noma'lum kod. */
export type ScanResult =
  | { kind: 'sku'; code: string; row: SkuRow }
  | { kind: 'cell'; code: string; cell: WarehouseCell }
  | { kind: 'unknown'; code: string };
