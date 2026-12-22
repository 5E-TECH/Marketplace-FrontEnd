import type { InboundShipment } from '../../inbound/model/inboundTypes';
import { normalizeBarcode } from '../../inbound/lib/scanRules';
import type { CellSku, CellsDirectory, CodeLookup, MovementType, ScanResult, SkuBatch, SkuDetail, SkuLot, SkuRow, StockMovement, WarehouseCell } from '../model/skuCellsTypes';
import { compareCells, normalizeCell, parseCell } from './cellAddress';

/**
 * «SKU va yacheykalar» hisob-kitobi (FE-39): skan natijasi, yacheykalar, partiyalar, kutilayotgan kirim, harakat
 * belgilari. Hamma son — serverdan (qoldiq, yacheyka donasi, partiya, harakat); bu yerda faqat tanlash va guruhlash.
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

/** Qoldiqdagi asosiy yacheykasi shu kod bo'lgan, qoldig'i bor SKU lar (ma'lumotnomada SKU nomlari yo'q). */
function stockSkusAt(rows: readonly SkuRow[], code: string) {
  return rows
    .filter((row) => row.cell && normalizeCell(row.cell) === code && row.onHand > 0)
    .map((row) => ({ variantId: row.variantId, productName: row.name, barcode: row.barcode, sku: row.sku, onHand: row.onHand, batches: [] }));
}

/** Qoldiqdagi yacheykalar (ma'lumotnoma 404 bo'lsa): faqat tovar turgan yacheykalar, soxta bo'sh yacheykasiz. */
export function cellsFromStock(rows: readonly SkuRow[]): WarehouseCell[] {
  const codes = [...new Set(rows.filter((row) => row.cell).map((row) => normalizeCell(row.cell ?? '')))];
  return codes.map((code) => {
    // Qoldig'i 0 SKU yacheykani band qilmaydi (server ma'lumotnomasi kabi): yacheyka bo'sh bo'lib ko'rinadi.
    const skus = stockSkusAt(rows, code);
    const quantity = skus.reduce((sum, sku) => sum + sku.onHand, 0);
    return { id: null, code, zone: parseCell(code)?.zone ?? null, isActive: true, quantity, skuCount: skus.length, createdAt: null, labelPrintedAt: null, skus };
  }).sort((a, b) => compareCells(a.code, b.code));
}

/**
 * Server ma'lumotnomasidagi (BE-59: faqat jami dona va SKU soni) yacheykaga tovar nomlari — qoldiqdagi asosiy yacheykadan,
 * faqat SKU soni va jami dona to'liq mos kelsa. Mos kelmasa (tovar yacheykalar orasida ko'chirilgan) — bo'sh qoladi, nomlar
 * yacheyka skanidan olinadi (`cellsNeedingItems` → `GET /warehouse/sku/{code}?type=cell`, `withCellItems`).
 */
export function withStockSkus(cells: readonly WarehouseCell[], rows: readonly SkuRow[] | undefined): WarehouseCell[] {
  if (!rows) return [...cells];
  return cells.map((cell) => {
    if (cell.quantity <= 0) return cell;
    const skus = stockSkusAt(rows, normalizeCell(cell.code));
    const matches = skus.length === cell.skuCount && skus.reduce((sum, sku) => sum + sku.onHand, 0) === cell.quantity;
    return matches ? { ...cell, skus } : cell;
  });
}

/** Tovar nomlari qoldiqdan chiqmagan, donasi bor yacheykalar (ko'pi bilan `limit` ta — har biriga bitta skan so'rovi). */
export const cellsNeedingItems = (cells: readonly WarehouseCell[], limit = 50) =>
  cells.filter((cell) => cell.id !== null && cell.quantity > 0 && cell.skus.length === 0).slice(0, limit).map((cell) => cell.code);

/** Server yacheyka tovarlari (BE-59 `items`) — shtrix-kod yo'q, qoldiq qatoridan qo'shiladi. */
export function withRowBarcodes(skus: readonly CellSku[], rows: readonly SkuRow[]): CellSku[] {
  return skus.map((sku) => ({ ...sku, barcode: sku.barcode ?? rows.find((row) => row.variantId === sku.variantId)?.barcode ?? null }));
}

/** Yacheyka skanidan olingan tovarlar ma'lumotnoma qatorlariga. */
export function withCellItems(cells: readonly WarehouseCell[], found: ReadonlyMap<string, readonly CellSku[]>, rows: readonly SkuRow[]): WarehouseCell[] {
  if (!found.size) return [...cells];
  return cells.map((cell) => {
    const skus = found.get(cell.code);
    return skus ? { ...cell, skus: withRowBarcodes(skus, rows) } : cell;
  });
}

export function findCell(directory: CellsDirectory | undefined, raw: string): WarehouseCell | null {
  if (!directory) return null;
  const code = normalizeCell(raw);
  return directory.items.find((cell) => normalizeCell(cell.code) === code) ?? null;
}

/** Skan (server bilan bir xil tartib, BE-59): avval yacheyka yorlig'i, keyin tovar kodi; topilmasa — noma'lum. */
export function resolveScan(raw: string, rows: readonly SkuRow[], directory: CellsDirectory | undefined): ScanResult {
  const code = normalizeBarcode(raw);
  const cell = findCell(directory, code);
  if (cell) return { kind: 'cell', code: cell.code, cell };
  const row = findSkuByCode(rows, code);
  if (row) return { kind: 'sku', code, row };
  return { kind: 'unknown', code };
}

/** Server topmagan qoldiqdagi SKU (qoldiq ro'yxatida yo'q, masalan, hali kelmagan) — kod skani javobidan qator. */
export function rowFromDetail(detail: SkuDetail): SkuRow {
  return {
    variantId: detail.variantId, productId: detail.productId, name: detail.name, wholesalerId: null, wholesalerName: null, sku: detail.sku,
    barcode: detail.barcode, cell: detail.cells.find((item) => item.primary)?.code ?? detail.cell, onHand: detail.onHand, reserved: detail.reserved, available: detail.available, blocked: detail.blocked,
    defect: 0, reservedToday: 0, reservedTomorrow: 0, categoryName: null, weightKg: null, expiryTracked: null,
  };
}

/**
 * Skan natijasi: server (BE-59 kod skani) bor bo'lsa — u; kutilayotganda — qoldiq va ma'lumotnomadan darhol topilgani
 * (TC1: karta 1 s ichida); server bermasa (eski backend) yoki tarmoq xatosida — faqat mahalliy natija.
 */
export function mergeScan(local: ScanResult | null, server: CodeLookup | null | undefined, rows: readonly SkuRow[], directory: CellsDirectory | undefined): ScanResult | null {
  if (server === undefined) return local && local.kind !== 'unknown' ? local : null;
  if (server === null) return local;
  if (server.kind === 'sku') return { kind: 'sku', code: server.code, row: rows.find((row) => row.variantId === server.sku.variantId) ?? rowFromDetail(server.sku) };
  if (server.kind === 'cell') {
    const known = findCell(directory, server.cell.code);
    const skus = withRowBarcodes(server.cell.skus, rows);
    return { kind: 'cell', code: server.cell.code, cell: { ...server.cell, labelPrintedAt: server.cell.labelPrintedAt ?? known?.labelPrintedAt ?? null, skus } };
  }
  return server;
}

/** Yacheykadagi tovar soni (hamma SKU, server). */
export const cellQuantity = (cell: WarehouseCell) => cell.quantity;
export const isCellOccupied = (cell: WarehouseCell) => cell.quantity > 0;

/** Yorliq talab qilinadimi: server belgini bersa — faqat chop etilgani (yorliqsizini skaner topolmaydi). */
const labelled = (directory: CellsDirectory, cell: WarehouseCell) => !directory.labels || Boolean(cell.labelPrintedAt);

/** Ko'chirish uchun tanlanadigan bo'sh yacheykalar: faol, bo'sh, (belgi bo'lsa) yorlig'i chop etilgan. */
export function freeLabelledCells(directory: CellsDirectory | undefined, except?: string | null): WarehouseCell[] {
  if (!directory || directory.source !== 'server') return [];
  return directory.items.filter((cell) => cell.isActive && !isCellOccupied(cell) && labelled(directory, cell) && cell.code !== except);
}

/** FE-16 qabul: yangi SKU uchun tavsiya — faol, bo'sh, (belgi bo'lsa) yorlig'i chop etilgan yacheykalar. */
export function receivingCellOptions(directory: CellsDirectory | null | undefined): string[] {
  if (!directory || directory.source !== 'server') return [];
  return directory.items.filter((cell) => cell.isActive && !isCellOccupied(cell) && labelled(directory, cell)).map((cell) => cell.code);
}

/** SKU ning dona turgan yacheykalari: yig'ish ro'yxatidagi (asosiy) birinchi, keyin donasi ko'pi. */
export function stockedCells(detail: SkuDetail | undefined, row: SkuRow): { code: string; quantity: number }[] {
  if (detail) {
    return detail.cells
      .filter((cell) => cell.quantity > 0)
      .sort((a, b) => Number(b.code === detail.cell) - Number(a.code === detail.cell) || b.quantity - a.quantity)
      .map((cell) => ({ code: cell.code, quantity: cell.quantity }));
  }
  return row.cell && row.onHand > 0 ? [{ code: row.cell, quantity: row.onHand }] : [];
}

/** Muddatli partiyalar BE-59 kod skanidan (taklif partiyalar endpointi bo'lmasa). */
export function batchesFromLots(lots: readonly SkuLot[]): SkuBatch[] {
  return lots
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
