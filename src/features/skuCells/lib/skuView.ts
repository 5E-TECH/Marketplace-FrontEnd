import type { InboundShipment, StockLot } from '../../inbound/model/inboundTypes';
import { normalizeBarcode } from '../../inbound/lib/scanRules';
import type { CellsDirectory, MovementType, ScanResult, SkuBatch, SkuRow, StockMovement, WarehouseCell } from '../model/skuCellsTypes';
import { compareCells, normalizeCell } from './cellAddress';

/**
 * «SKU va yacheykalar» hisob-kitobi (FE-39): skan natijasi, yacheykalar, partiyalar, kutilayotgan kirim, harakat
 * belgilari. Hamma son — serverdan (qoldiq, partiya, harakat); bu yerda faqat tanlash va guruhlash.
 */

/** Skan qilinadigan kod: shtrix-kod, bo'lmasa SKU (yorliqda ham shu). */
export const skuCodeOf = (row: Pick<SkuRow, 'barcode' | 'sku' | 'variantId'>) => row.barcode ?? row.sku ?? row.variantId;

/** Tovar kodi: shtrix-kod aniq yoki SKU (katta-kichik harf farqsiz). */
export function findSkuByCode(rows: readonly SkuRow[], raw: string): SkuRow | null {
  const code = normalizeBarcode(raw);
  if (!code) return null;
  const upper = code.toUpperCase();
  return rows.find((row) => row.barcode === code) ?? rows.find((row) => row.sku?.toUpperCase() === upper) ?? null;
}

/** Qoldiqdagi yacheykalar (ma'lumotnoma 404 bo'lsa): faqat tovar turgan yacheykalar, soxta bo'sh yacheykasiz. */
export function cellsFromStock(rows: readonly SkuRow[]): WarehouseCell[] {
  const byCode = new Map<string, WarehouseCell>();
  rows.forEach((row) => {
    if (!row.cell) return;
    const code = normalizeCell(row.cell);
    const cell = byCode.get(code) ?? { code, createdAt: null, labelPrintedAt: null, skus: [] };
    // Qoldig'i 0 SKU yacheykani band qilmaydi (server ma'lumotnomasi kabi, §2): yacheyka bo'sh bo'lib ko'rinadi.
    if (row.onHand > 0) cell.skus.push({ variantId: row.variantId, productName: row.name, barcode: row.barcode, sku: row.sku, onHand: row.onHand });
    byCode.set(code, cell);
  });
  return [...byCode.values()].sort((a, b) => compareCells(a.code, b.code));
}

export function findCell(directory: CellsDirectory | undefined, raw: string): WarehouseCell | null {
  if (!directory) return null;
  const code = normalizeCell(raw);
  return directory.items.find((cell) => cell.code === code) ?? null;
}

/** Skan: avval tovar kodi, keyin yacheyka yorlig'i; topilmasa — noma'lum (ma'lumot o'zgarmaydi). */
export function resolveScan(raw: string, rows: readonly SkuRow[], directory: CellsDirectory | undefined): ScanResult {
  const code = normalizeBarcode(raw);
  const row = findSkuByCode(rows, code);
  if (row) return { kind: 'sku', code, row };
  const cell = findCell(directory, code);
  if (cell) return { kind: 'cell', code: cell.code, cell };
  return { kind: 'unknown', code };
}

/** Yacheykadagi tovar soni (hamma SKU). */
export const cellQuantity = (cell: WarehouseCell) => cell.skus.reduce((sum, sku) => sum + sku.onHand, 0);
export const isCellOccupied = (cell: WarehouseCell) => cell.skus.length > 0;

/** Ko'chirish uchun tanlanadigan bo'sh yacheykalar: yorlig'i chop etilganlari (yorliqsizini skaner topolmaydi). */
export function freeLabelledCells(directory: CellsDirectory | undefined, except?: string | null): WarehouseCell[] {
  if (!directory || directory.source !== 'server') return [];
  return directory.items.filter((cell) => !isCellOccupied(cell) && cell.labelPrintedAt && cell.code !== except);
}

/** Muddatli partiyalar real `lots` dan (taklif endpointi bo'lmasa). */
export function batchesFromLots(lots: readonly StockLot[], variantId: string): SkuBatch[] {
  return lots
    .filter((lot) => lot.variantId === variantId)
    .map((lot) => ({
      batch: lot.batch ?? '',
      receivedAt: null,
      quantity: lot.quantity,
      expiryDate: lot.expiryDate,
      sellableUntil: lot.sellableUntil,
      blocked: lot.blocked,
      state: lot.quantity > 0 ? 'IN_STOCK' as const : 'EMPTY' as const,
      lotId: lot.id,
    }))
    // Kelgan tartibda (partiya ID si — qabul tartibi), server partiyalari (§7) kabi.
    .sort((a, b) => Number(a.lotId) - Number(b.lotId));
}

/** Partiya sotuvdan chiqqanmi: server `blocked` yoki sotuv oxiri bugundan oldin (BE-17: `sellable_until < bugun`). */
export const isBatchBlocked = (batch: SkuBatch, today: string) =>
  batch.blocked || Boolean(batch.sellableUntil && batch.sellableUntil < today);

/**
 * Muddat kuzatiladimi: server aytgan bo'lsa shu; aytmasa — muddatli partiyasi bo'lsa «ha», bo'lmasa noma'lum (`null`):
 * muddatsiz partiyadan «kuzatilmaydi» degan xulosa chiqarilmaydi.
 */
export function isExpiryTracked(row: SkuRow, batches: readonly SkuBatch[] | undefined): boolean | null {
  if (row.expiryTracked !== null) return row.expiryTracked;
  return batches?.some((batch) => batch.expiryDate) ? true : null;
}

export type SkuChip = 'zero' | 'expirySoon' | 'noExpiry' | null;

/** Karta belgisi: mavjud 0 → muddati yaqin → muddat kuzatilmaydi. */
export function skuChip(row: SkuRow, batches: readonly SkuBatch[] | undefined, today: string): SkuChip {
  if (row.available <= 0) return 'zero';
  if (batches?.some((batch) => batch.quantity > 0 && isBatchBlocked(batch, today))) return 'expirySoon';
  return isExpiryTracked(row, batches) === false ? 'noExpiry' : null;
}

export interface IncomingShipment {
  id: string;
  number: string;
  quantity: number;
  expectedAt: string;
  status: InboundShipment['status'];
}

/** Kutilayotgan (e'lon qilingan va yo'ldagi) postavkalarda shu SKU — eng yaqini tepada. */
export function incomingFor(variantId: string, shipments: readonly InboundShipment[]): IncomingShipment[] {
  return shipments.flatMap((shipment) => {
    const quantity = shipment.items.filter((item) => item.variantId === variantId).reduce((sum, item) => sum + item.declared, 0);
    return quantity > 0 ? [{ id: shipment.id, number: shipment.number, quantity, expectedAt: shipment.expectedAt, status: shipment.status }] : [];
  });
}

/** Mavjudi 0 bo'lgan SKU lar uchun eng yaqin kirim (Hamma SKU jadvali, «P-0113 bugun keladi»). */
export function nextIncomingByVariant(shipments: readonly InboundShipment[]): Map<string, IncomingShipment> {
  const result = new Map<string, IncomingShipment>();
  shipments.forEach((shipment) => {
    shipment.items.forEach((item) => {
      if (!item.variantId || result.has(item.variantId)) return;
      result.set(item.variantId, { id: shipment.id, number: shipment.number, quantity: item.declared, expectedAt: shipment.expectedAt, status: shipment.status });
    });
  });
  return result;
}

/** Harakat belgisi: miqdor server yuborganicha (band +1, bandni bo'shatish −1). */
export const signedQuantity = (value: number) => (value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : '0');

/** Harakatdan keyingi «mavjud»: omborda − band (sotuvdan chiqqan partiya harakatda yo'q). */
export const availableAfter = (movement: StockMovement) => Math.max(0, movement.onHandAfter - movement.reservedAfter);

/** Tur filtri ro'yxati (BE-16 T2): `OUTBOUND` backendda yozilmaydi — chiqim `COMMIT`. */
export const MOVEMENT_FILTER_TYPES: readonly MovementType[] = [
  'INBOUND', 'RESERVE', 'RELEASE', 'COMMIT', 'RETURN', 'DEFECT', 'RETURN_TO_SUPPLIER', 'WRITE_OFF', 'ADJUST', 'TRANSFER',
];

const csvCell = (value: string | number) => {
  const text = String(value);
  return /[",;\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** CSV (Excel uchun `;` ajratgich, UTF-8 BOM) — ekrandagi ustunlar. */
export function movementsCsv(header: readonly string[], rows: readonly (readonly (string | number)[])[]): string {
  return `\uFEFF${[header, ...rows].map((row) => row.map(csvCell).join(';')).join('\r\n')}\r\n`;
}
