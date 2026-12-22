import { db } from '../db';
import type { MockSku } from '../fixtures/inbound';
import type { MockCell } from '../fixtures/skuCells';

/**
 * Ombor yacheykalari bo'yicha joylashish (BE-59, `apps/inventory-service/src/warehouse-cells.ts`): `stock.cell` —
 * SKU ning asosiy yacheykasi, `stock_cell` — boshqa yacheykalardagi dona. Qabul (FE-16), «SKU va yacheykalar» (FE-39)
 * va yig'ish (FE-17) mocklari bir qoidadan foydalanadi.
 */
const inbound = () => db.inbound;

export const findCell = (code: string) => inbound().cells.find((cell) => cell.code.toUpperCase() === code.trim().toUpperCase());
/** BE-17 qabulidan keyin `stock` qatori bor (qoldiq 0 bo'lsa ham). */
export const hasStock = (sku: MockSku) => sku.cell !== null || sku.onHand > 0;

/**
 * Joylashish (BE-59 `PLACEMENT_SQL`): asosiy yacheyka (`stock.cell`, ma'lumotnomada bo'lsa) — qoldiq minus boshqa
 * yacheykalar; boshqa yacheykalar (`stock_cell`) `cell_id` tartibida qoldiqdan oshmaydi.
 */
export function placementsOf(sku: MockSku) {
  const others = inbound().placements.filter((row) => row.variantId === sku.variantId).sort((a, b) => Number(a.cellId) - Number(b.cellId));
  const rows: Array<{ cell: MockCell; quantity: number; primary: boolean }> = [];
  const primary = sku.cell ? findCell(sku.cell) : undefined;
  if (primary) rows.push({ cell: primary, quantity: Math.max(0, sku.onHand - others.reduce((sum, row) => sum + row.quantity, 0)), primary: true });
  let before = 0;
  others.forEach((row) => {
    const cell = inbound().cells.find((item) => item.id === row.cellId);
    if (cell) rows.push({ cell, quantity: Math.max(0, Math.min(row.quantity, sku.onHand - before)), primary: false });
    before += row.quantity;
  });
  return rows.filter((row) => row.quantity > 0 || row.primary);
}

/** `trimPlacements`: boshqa yacheykalardagi dona jami qoldiqdan oshsa — kesiladi (0 — qator o'chadi). */
export function trimPlacements(sku: MockSku) {
  let left = sku.onHand;
  inbound().placements
    .filter((row) => row.variantId === sku.variantId)
    .sort((a, b) => Number(a.cellId) - Number(b.cellId))
    .forEach((row) => {
      const quantity = Math.max(0, Math.min(row.quantity, left));
      left -= quantity;
      setPlacement(sku.variantId, row.cellId, quantity);
    });
  return inbound().placements.filter((row) => row.variantId === sku.variantId);
}

export function setPlacement(variantId: string, cellId: string, quantity: number) {
  const index = inbound().placements.findIndex((row) => row.variantId === variantId && row.cellId === cellId);
  if (quantity <= 0) {
    if (index >= 0) inbound().placements.splice(index, 1);
    return;
  }
  if (index >= 0) inbound().placements[index].quantity = quantity;
  else inbound().placements.push({ variantId, cellId, quantity });
}

/**
 * BE-17 qabuli + BE-59: yozilgan yacheyka ma'lumotnomaga bog'lanadi (yo'q bo'lsa — yaratiladi, zona — kod prefiksi;
 * nofaol — 400), asosiy yacheyka o'zgarsa eski asosiydagi dona o'sha yacheykada qoladi. Xato matni — `null`.
 */
export function receiveIntoCell(sku: MockSku, value: string): string | null {
  const code = value.trim().toUpperCase();
  let cell = findCell(code);
  if (!cell) {
    const now = new Date().toISOString();
    cell = {
      id: String(Math.max(0, ...inbound().cells.map((item) => Number(item.id))) + 1), code, zone: code.split('-')[0] || null, isActive: true,
      createdAt: now, updatedAt: now, labelPrintedAt: null,
    };
    inbound().cells.push(cell);
  }
  if (!cell.isActive) return `Yacheyka ${cell.code} faol emas — boshqa yacheyka tanlang`;
  const previous = sku.cell?.trim() ?? '';
  if (previous.toUpperCase() !== cell.code.toUpperCase()) {
    const others = trimPlacements(sku);
    const remainder = sku.onHand - others.reduce((sum, row) => sum + row.quantity, 0);
    const old = previous ? findCell(previous) : undefined;
    if (old && remainder > 0) setPlacement(sku.variantId, old.id, (others.find((row) => row.cellId === old.id)?.quantity ?? 0) + remainder);
    setPlacement(sku.variantId, cell.id, 0);
  }
  sku.cell = cell.code;
  return null;
}

/** Yig'ish ro'yxati bilan bir xil: asosiy yacheykada dona bo'lsa — u, bo'lmasa eng ko'p dona turgan yacheyka. */
export function mainCell(cells: Array<{ code: string; quantity: number; primary: boolean }>, fallback: string | null) {
  const stocked = cells.filter((cell) => cell.quantity > 0).sort((a, b) => Number(b.primary) - Number(a.primary) || b.quantity - a.quantity);
  return stocked[0]?.code ?? cells.find((cell) => cell.primary)?.code ?? fallback;
}

/** Yig'ish (BE-19) uchun asosiy yacheyka — BE-59 bilan bir qoida. */
export function mainCellOf(sku: MockSku) {
  return mainCell(placementsOf(sku).map((row) => ({ code: row.cell.code, quantity: row.quantity, primary: row.primary })), sku.cell);
}
