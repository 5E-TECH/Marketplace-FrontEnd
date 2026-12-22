import type { WarehouseStockRow } from '../../inbound/model/inboundTypes';

/**
 * «SKU va yacheykalar» (FE-39; ombor-sku, ombor-yacheykalar, hujjat-shtrix-kod). Real: qoldiq va harakatlar
 * (`/admin/inventory/stock|movements`, BE-16/BE-17), kod skani, ko'chirish, SKU yorlig'i PDF, yacheykalar ma'lumotnomasi
 * (BE-59 `/warehouse/sku/*`, `/warehouse/cells`). Taklif (docs/api-taklif/fe-39-ombor-sku.md): yorliq belgisi, muddatsiz
 * partiyalar, tuzatish so'rovi. Alohida faylda: mock ham ishlatadi.
 */

/** SKU qatori: `GET /admin/inventory/stock` + taklif maydonlari (§1): turkum, og'irlik, muddat kuzatiladimi. */
export interface SkuRow extends WarehouseStockRow {
  categoryName: string | null;
  weightKg: number | null;
  /** `null` — server aytmadi (taklif maydoni yo'q): partiyalar bo'yicha aniqlanadi. */
  expiryTracked: boolean | null;
}

/** Yacheykadagi SKU (yacheyka skani `items` yoki qoldiqdagi asosiy yacheyka): `onHand` — shu yacheykadagi dona. */
export interface CellSku {
  variantId: string;
  productName: string;
  barcode: string | null;
  sku: string | null;
  onHand: number;
  /** Shu yacheykadagi partiyalar (muddatli, BE-59 yacheyka skanida); bilinmasa — bo'sh. */
  batches: string[];
}

/** BE-59 `WarehouseCellView` (+ taklif §5 `labelPrintedAt`) va shu yacheykadagi ma'lum SKU lar. */
export interface WarehouseCell {
  /** Ma'lumotnoma ID si (`PATCH /warehouse/cells/{id}`); qoldiqdan olinganda — `null`. */
  id: string | null;
  code: string;
  zone: string | null;
  /** Nofaol yacheykaga ko'chirish va qabul yo'q (BE-59: yacheyka o'chirilmaydi, nofaol qilinadi). */
  isActive: boolean;
  /** Yacheykadagi jami dona (server). */
  quantity: number;
  /** Yacheykadagi SKU soni (server; dona > 0). */
  skuCount: number;
  /** Ma'lumotnomada yaratilgan vaqt; qoldiqdan olinganda — `null`. */
  createdAt: string | null;
  /** Yorliq oxirgi marta chop etilgan vaqt (taklif §5); `null` — chop etilmagan yoki server bilmaydi. */
  labelPrintedAt: string | null;
  /** Ma'lum SKU lar (qoldiqdagi asosiy yacheyka yoki yacheyka skani) — `skuCount` dan kam bo'lishi mumkin. */
  skus: CellSku[];
}

/**
 * Yacheykalar: `server` — BE-59 ma'lumotnoma (`GET /warehouse/cells`); `stock` — server bermadi (404), faqat qoldiqdagi
 * (tovar turgan) yacheykalar — soxta bo'sh yacheyka chizilmaydi. `labels` — server yorliq belgisini beradimi (taklif §5
 * `labelPrintedAt`); bermasa yorliq holati «—».
 */
export interface CellsDirectory {
  source: 'server' | 'stock';
  items: WarehouseCell[];
  labels: boolean;
}

/** BE-59 `WarehouseSkuCellQty`: SKU ning yacheykalar bo'yicha donasi. */
export interface SkuCellQty {
  code: string;
  zone: string | null;
  quantity: number;
  /** Asosiy yacheyka (qabulda yozilgan). */
  primary: boolean;
}

/** BE-59 `WarehouseSkuLot`: muddatli partiya (qoldig'i bor) va uning yacheykasi. */
export interface SkuLot {
  id: string;
  batch: string | null;
  expiryDate: string;
  sellableUntil: string;
  quantity: number;
  cell: string | null;
  blocked: boolean;
}

/** BE-59 `WarehouseSkuView` (kod skani, ko'chirish javobi): qoldiq, joylashuv, partiyalar. */
export interface SkuDetail {
  variantId: string;
  productId: string | null;
  name: string;
  sku: string | null;
  barcode: string | null;
  /** Yig'ish skaneri taniydigan kod (shtrix-kod, bo'lmasa SKU) — server yorlig'ida shu. */
  scanCode: string | null;
  onHand: number;
  reserved: number;
  blocked: number;
  available: number;
  /** Yig'ish ro'yxatidagi yacheyka: asosiyda dona bo'lsa — u, bo'lmasa eng ko'p dona turgani. */
  cell: string | null;
  cells: SkuCellQty[];
  lots: SkuLot[];
}

/** Kod skani (`GET /warehouse/sku/{code}`): SKU, yacheyka, noma'lum (404 `CODE_NOT_FOUND`) yoki bir nechta tovarda (409). */
export type CodeLookup =
  | { kind: 'sku'; code: string; sku: SkuDetail }
  | { kind: 'cell'; code: string; cell: WarehouseCell }
  | { kind: 'unknown'; code: string }
  | { kind: 'ambiguous'; code: string; message: string };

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
 * partiyalar BE-59 kod skanidan (`lots`); `none` — server bermadi va muddatli partiya yo'q.
 */
export interface SkuBatches {
  source: 'server' | 'lots' | 'none';
  items: SkuBatch[];
}

/** BE-16 `StockMovementType` (T2). */
export const MOVEMENT_TYPES = ['INBOUND', 'OUTBOUND', 'RESERVE', 'RELEASE', 'COMMIT', 'ADJUST', 'TRANSFER', 'RETURN', 'DEFECT', 'WRITE_OFF', 'RETURN_TO_SUPPLIER'] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

/**
 * `GET /admin/inventory/movements` qatori + taklif maydonlari (§6): `orderId`, `actorName`. Ko'chirishda yacheykalar
 * sababda («Yacheyka A-01 → B-02», BE-59).
 */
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

/** Yangi yacheykalar (BE-59 `POST /warehouse/cells` — har manzil alohida so'rov). */
export interface NewCellsPayload {
  zone: string;
  codes: string[];
}

/** BE-59 `POST /warehouse/cells` tanasi: kod (katta harfga o'tadi), zona (berilmasa — koddagi birinchi «-» gacha). */
export interface CellCreateBody {
  code: string;
  zone?: string;
}

/** BE-59 `PATCH /warehouse/cells/{id}`: kod, zona, faollik. */
export interface CellUpdatePayload {
  id: string;
  code?: string;
  zone?: string;
  isActive?: boolean;
}

/** BE-59 `POST /warehouse/sku/{variantId}/move`: qaysi yacheykadan, qaysiga, nechta (qoldiq o'zgarmaydi). */
export interface MoveSkuPayload {
  variantId: string;
  fromCell: string;
  toCell: string;
  quantity: number;
}

/** BE-59 SKU yorlig'i o'lchami (`GET /warehouse/settings/sku-label`). */
export interface SkuLabelSize {
  widthMm: number;
  heightMm: number;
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

/** Skan natijasi (ombor-sku 1-bo'lim): SKU, yacheyka, noma'lum kod yoki bir nechta tovardagi shtrix-kod. */
export type ScanResult =
  | { kind: 'sku'; code: string; row: SkuRow }
  | { kind: 'cell'; code: string; cell: WarehouseCell }
  | { kind: 'unknown'; code: string }
  | { kind: 'ambiguous'; code: string; message: string };
