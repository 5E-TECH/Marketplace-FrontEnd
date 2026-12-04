import type { CabinetProduct, CabinetShipment, StockLot, StockRow } from '../../../features/wholesalerCabinet/model/cabinetTypes';

/** Karta holati: admin qoralamasi, moderatsiyada, rad, sotuvda (faol) yoki admin to'xtatgan. */
export type CardPhase = 'draft' | 'review' | 'rejected' | 'active' | 'suspended';

export function cardPhase(product: Pick<CabinetProduct, 'status' | 'isBlocked'>): CardPhase {
  if (product.isBlocked) return 'suspended';
  if (product.status === 'REJECTED') return 'rejected';
  if (product.status === 'DRAFT') return 'draft';
  if (product.status === 'ACTIVE' || product.status === 'OUT_OF_STOCK') return 'active';
  return 'review';
}

/** Qoldiq (panel qatori `WholesalerStockRowDto`): tasdiqlanmagan mahsulotda — nollar. */
export interface CardStock {
  available: number;
  onHand: number;
  reserved: number;
  inTransit: number;
  defective: number;
}

export const EMPTY_STOCK: CardStock = { available: 0, onHand: 0, reserved: 0, inTransit: 0, defective: 0 };

export function cardStock(row: StockRow | undefined): CardStock {
  if (!row) return EMPTY_STOCK;
  return { available: row.available, onHand: row.onHand, reserved: row.reserved, inTransit: row.inTransit, defective: row.defective };
}

const AWAITING = new Set(['DECLARED', 'IN_TRANSIT']);
const COMPLETED = new Set(['RECEIVED', 'DISCREPANCY']);
const hasProduct = (shipment: CabinetShipment, productId: string) => shipment.items.some((item) => item.productId === productId);

/** Postavkalardan: birinchi qabul qilingani (yo'l «Ombor»), eng yaqin kutilayotgani va shtrix-kod. */
export function shipmentFacts(shipments: readonly CabinetShipment[], productId: string) {
  const own = shipments.filter((item) => hasProduct(item, productId));
  const received = own.filter((item) => COMPLETED.has(item.status) && item.receivedAt).sort((a, b) => Date.parse(a.receivedAt ?? '') - Date.parse(b.receivedAt ?? ''));
  const awaiting = own.filter((item) => AWAITING.has(item.status)).sort((a, b) => a.expectedAt.localeCompare(b.expectedAt));
  const barcode = own.flatMap((item) => item.items).find((item) => item.productId === productId && item.barcode)?.barcode ?? null;
  return { first: received[0] ?? null, awaiting: awaiting[0] ?? null, barcode };
}

export type StepKey = 'moderation' | 'price' | 'stock' | 'sale';
/** Yo'l belgisi: bajarildi (to'q, ✓), hozirgi (halqa), keyingi (kulrang halqa), to'xtagan (sariq), xato (qizil ×). */
export type StepState = 'done' | 'current' | 'todo' | 'warning' | 'error';

export interface StepInput {
  phase: CardPhase;
  approvedPrice: number | null;
  stock: CardStock;
  everReceived: boolean;
}

/**
 * Moderatsiya yo'li (optovik-mahsulot-karta): Moderatsiya · Narx · Ombor · Sotuv. Sotuvda turgan mahsulotda «Sotuv» —
 * hozirgi bosqich (davom etmoqda); qoldiq 0 bo'lsa — to'xtab turibdi; to'xtatilganda — qizil.
 */
export function stepStates({ phase, approvedPrice, stock, everReceived }: StepInput): Record<StepKey, StepState> {
  if (phase === 'draft' || phase === 'review') return { moderation: 'current', price: 'todo', stock: 'todo', sale: 'todo' };
  if (phase === 'rejected') return { moderation: 'error', price: 'todo', stock: 'todo', sale: 'todo' };
  const price: StepState = approvedPrice !== null ? 'done' : 'current';
  const received = everReceived || stock.onHand > 0;
  if (phase === 'suspended') return { moderation: 'done', price: approvedPrice !== null ? 'done' : 'todo', stock: received ? 'done' : 'todo', sale: 'error' };
  if (price !== 'done') return { moderation: 'done', price, stock: 'todo', sale: 'todo' };
  if (!received) return { moderation: 'done', price, stock: 'current', sale: 'todo' };
  return { moderation: 'done', price, stock: 'done', sale: stock.available > 0 ? 'current' : 'warning' };
}

/** Sotuvdagi mahsulot, qoldig'i tugagan (bir marta qabul qilingan) — «Qoldiq tugagan» va «Sotuvda bor: 0». */
export const soldOut = (phase: CardPhase, stock: CardStock, everReceived: boolean) => phase === 'active' && stock.available === 0 && (everReceived || stock.onHand > 0);

/** Kartadagi «Partiya» qatori: eng yangi, omborda qoldig'i bor partiya. */
export function activeLot(lots: readonly StockLot[]): StockLot | null {
  return [...lots].filter((lot) => lot.onHand > 0).sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt))[0] ?? null;
}

/** Brak qayerdan: eng yangi brakli partiya («P-0098 qabulida»). */
export function defectLot(lots: readonly StockLot[]): StockLot | null {
  return [...lots].filter((lot) => lot.defective > 0).sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt))[0] ?? null;
}

/** Muddati yaqin, sotuvdan chiqarilgan partiya (holatlar 1.5): eng kam kun qolgani. */
export function withdrawnLot(lots: readonly StockLot[]): StockLot | null {
  return [...lots].filter((lot) => lot.status === 'WITHDRAWN' && lot.onHand > 0).sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0))[0] ?? null;
}

/** «Davr» tanlovi: oxirgi 7, 30 va 90 kun (bugun bilan). */
export const SALES_PERIODS = [7, 30, 90] as const;
export type SalesPeriod = (typeof SALES_PERIODS)[number];

export function periodRange(days: SalesPeriod, today: string): { from: string; to: string } {
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - (days - 1));
  return { from: date.toISOString().slice(0, 10), to: today };
}

/** «08.01–14.01.2027» (yil bir xil bo'lsa birinchi sanada yil yo'q). */
export function periodLabel({ from, to }: { from: string; to: string }): string {
  const [fy, fm, fd] = from.split('-');
  const [ty, tm, td] = to.split('-');
  return fy === ty ? `${fd}.${fm}–${td}.${tm}.${ty}` : `${fd}.${fm}.${fy}–${td}.${tm}.${ty}`;
}

/** Og'irlik «0.3 kg», o'lcham «32 × 14 × 17 sm» (mm → sm, keraksiz nolsiz). */
export const kg = (grams: number) => String(Math.round(grams / 10) / 100);
export const cm = (mm: number) => String(Math.round(mm / 10 * 10) / 10);
