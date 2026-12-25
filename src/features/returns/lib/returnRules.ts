import { normalizeBarcode } from '../../inbound/lib/scanRules';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentDate } from '../../../shared/lib/tashkentTime';
import type { GradedReturn, ReturnInspection, ReturnParcel, ReturnReceipt } from '../model/returnTypes';

/**
 * Qaytganlarni saralash qoidalari (OMB-6, ELC-3): qaytgan kuni saralanadi; saralanmagani ro'yxatda qoladi (ertaga ham —
 * ro'yxat boshida); «Qaytib keldi» — yakuniy holat, baho o'zgarmaydi.
 */
export type ReturnGrade = 'SELLABLE' | 'DEFECTIVE';
export type RowKind = 'UNSORTED' | 'SELLABLE' | 'DEFECTIVE';
export type ReturnTab = 'all' | 'unsorted' | 'sellable' | 'defective';

const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Toshkent kunining oxiri (23:59:59.999) — `sortDeadline` kelmasa saralash muddati shu. */
export function endOfTashkentDay(time: number): number {
  const start = Date.parse(`${tashkentDate(time)}T00:00:00Z`) - TASHKENT_OFFSET_MS;
  return start + DAY_MS - 1;
}

/** Posilka omborga kelgan payt: qabul skani (taklif), bo'lmasa — «Qaytmoqda» bo'lgan payt (BE-17 `updatedAt`). */
export const arrivalOf = (parcel: Pick<ReturnParcel, 'arrivedAt' | 'updatedAt'>) => parcel.arrivedAt ?? parcel.updatedAt;

export function deadlineOf(parcel: Pick<ReturnParcel, 'arrivedAt' | 'updatedAt' | 'sortDeadline'>): number {
  if (parcel.sortDeadline) return Date.parse(parcel.sortDeadline);
  const arrival = Date.parse(arrivalOf(parcel));
  return Number.isNaN(arrival) ? Number.POSITIVE_INFINITY : endOfTashkentDay(arrival);
}

/** Kun oxiri o'tdi — saralanmagan posilka alohida (qizil) ko'rinadi. */
export const isOverdue = (parcel: Pick<ReturnParcel, 'arrivedAt' | 'updatedAt' | 'sortDeadline'>, now: number) => now > deadlineOf(parcel);

export interface ReturnRow {
  orderId: string;
  kind: RowKind;
  productName: string;
  quantity: number;
  reason: ReturnParcel['reason'];
  reasonAt: string | null;
  arrivedAt: string | null;
  receiptId: string | null;
  overdue: boolean;
  parcel: ReturnParcel | null;
  graded: GradedReturn | null;
}

const quantityOf = (parcel: ReturnParcel) => parcel.items.reduce((sum, item) => sum + item.quantity, 0);
const productOf = (parcel: ReturnParcel) => parcel.items.map((item) => item.productName).filter(Boolean).join(', ');
const time = (value: string | null) => (value ? Date.parse(value) : 0) || 0;

/**
 * Jadval qatorlari: avval saralanmaganlar (kun oxiri o'tganlari boshida), keyin saralanganlar — kelish vaqti bo'yicha.
 * Omborga hali kelmagan (Elchi'da qaytmoqda) posilka jadvalga tushmaydi.
 */
export function buildRows(parcels: readonly ReturnParcel[], graded: readonly GradedReturn[], now: number): ReturnRow[] {
  const gradedIds = new Set(graded.map((row) => row.orderId));
  const unsorted = parcels
    .filter((parcel) => parcel.arrived && !gradedIds.has(parcel.orderId))
    .map<ReturnRow>((parcel) => ({
      orderId: parcel.orderId,
      kind: 'UNSORTED',
      productName: productOf(parcel),
      quantity: quantityOf(parcel),
      reason: parcel.reason,
      reasonAt: parcel.reasonAt,
      arrivedAt: parcel.arrivedAt ?? (parcel.updatedAt || null),
      receiptId: parcel.receiptId,
      overdue: isOverdue(parcel, now),
      parcel,
      graded: null,
    }))
    .sort((a, b) => Number(b.overdue) - Number(a.overdue) || time(a.arrivedAt) - time(b.arrivedAt) || a.orderId.localeCompare(b.orderId));
  const done = graded
    .map<ReturnRow>((row) => ({
      orderId: row.orderId,
      kind: row.defective > 0 ? 'DEFECTIVE' : 'SELLABLE',
      productName: row.productName,
      quantity: row.quantity,
      reason: row.reason,
      reasonAt: row.reasonAt,
      arrivedAt: row.arrivedAt,
      receiptId: row.receiptId,
      overdue: false,
      parcel: null,
      graded: row,
    }))
    .sort((a, b) => time(a.arrivedAt) - time(b.arrivedAt) || a.orderId.localeCompare(b.orderId));
  return [...unsorted, ...done];
}

export function tabCounts(rows: readonly ReturnRow[]): Record<ReturnTab, number> {
  return {
    all: rows.length,
    unsorted: rows.filter((row) => row.kind === 'UNSORTED').length,
    sellable: rows.filter((row) => row.kind === 'SELLABLE').length,
    defective: rows.filter((row) => row.kind === 'DEFECTIVE').length,
  };
}

export const rowsOfTab = (rows: readonly ReturnRow[], tab: ReturnTab) =>
  tab === 'all' ? rows : rows.filter((row) => row.kind === (tab === 'unsorted' ? 'UNSORTED' : tab === 'sellable' ? 'SELLABLE' : 'DEFECTIVE'));

/** Saralash so'rovi: butun posilka bitta baho bilan (dizayn: «Sotuvga yaroqli» yoki «Brak»). */
export function gradeItems(parcel: ReturnParcel, grade: ReturnGrade): Array<{ variantId: string; sellable: number; defective: number }> {
  return parcel.items.map((item) => ({
    variantId: item.variantId,
    sellable: grade === 'SELLABLE' ? item.quantity : 0,
    defective: grade === 'DEFECTIVE' ? item.quantity : 0,
  }));
}

/** Saralash natijasidan jadval qatori (taklif ro'yxati kelmasa — shu qurilmada saqlanadi). */
export function gradedFrom(parcel: ReturnParcel, inspection: ReturnInspection, extra: { inspectedBy: string | null; defectAct: string | null }): GradedReturn {
  const sellable = inspection.items.reduce((sum, item) => sum + item.sellable, 0);
  const defective = inspection.items.reduce((sum, item) => sum + item.defective, 0);
  return {
    orderId: parcel.orderId,
    qrCodeToken: parcel.qrCodeToken,
    shipmentId: parcel.shipmentId,
    productName: productOf(parcel),
    quantity: quantityOf(parcel),
    reason: parcel.reason,
    reasonAt: parcel.reasonAt,
    arrivedAt: parcel.arrivedAt ?? (parcel.updatedAt || null),
    receiptId: parcel.receiptId,
    sellable,
    defective,
    cell: parcel.items[0]?.cell ?? null,
    defectAct: defective > 0 ? extra.defectAct : null,
    inspectedBy: extra.inspectedBy,
    inspectedAt: inspection.inspectedAt || new Date().toISOString(),
  };
}

export type ScanMatch =
  | { kind: 'PARCEL'; parcel: ReturnParcel }
  | { kind: 'GRADED'; row: GradedReturn }
  | { kind: 'PRODUCT'; code: string; productName: string }
  | { kind: 'UNKNOWN'; code: string };

const sameCode = (code: string, value: string | null | undefined) => Boolean(value) && normalizeBarcode(String(value)).toUpperCase() === code;

/**
 * Skan: yorliqdagi QR (taklif `qrCodeToken`), Elchi treki (`shipmentId`) yoki buyurtma raqami («L-1044» / «1044»).
 * Tovar qutisidagi shtrix-kod — alohida ogohlantirish (posilka yorlig'i emas).
 */
export function matchReturnScan(raw: string, parcels: readonly ReturnParcel[], graded: readonly GradedReturn[]): ScanMatch {
  const code = normalizeBarcode(raw).toUpperCase();
  const byOrder = (orderId: string) => sameCode(code, orderId) || sameCode(code, leadNumber(orderId));
  const parcel = parcels.find((item) => sameCode(code, item.qrCodeToken) || sameCode(code, item.shipmentId) || byOrder(item.orderId));
  const done = graded.find((row) => sameCode(code, row.qrCodeToken) || sameCode(code, row.shipmentId) || byOrder(row.orderId));
  if (done && (!parcel || done.orderId === parcel.orderId)) return { kind: 'GRADED', row: done };
  if (parcel) return { kind: 'PARCEL', parcel };
  const product = parcels.flatMap((item) => item.items).find((item) => sameCode(code, item.barcode) || sameCode(code, item.sku));
  if (product) return { kind: 'PRODUCT', code: raw, productName: product.productName };
  return { kind: 'UNKNOWN', code: raw };
}

/**
 * Qabul akti hisobi: kuryer ro'yxatida, skanerlangan, yetishmaydi. Backend qatorlari — faqat skanerlanganlar, kutilgan son
 * `expectedCount` da (berilmasa — skanerlanganlar soni, akt to'liq); ko'p skanerlansa ham yetishmaydi manfiy bo'lmaydi.
 */
export function receiptCounts(receipt: Pick<ReturnReceipt, 'lines' | 'expectedCount'>) {
  const scanned = receipt.lines.filter((line) => line.scannedAt).length;
  const expected = Math.max(receipt.expectedCount ?? 0, receipt.lines.length);
  return { expected, scanned, missing: expected - scanned };
}

export function receiptsSummary(receipts: readonly ReturnReceipt[]) {
  const visits = receipts.filter((item) => item.status !== 'CANCELLED');
  const totals = visits.reduce((sum, item) => {
    const counts = receiptCounts(item);
    return { expected: sum.expected + counts.expected, scanned: sum.scanned + counts.scanned };
  }, { expected: 0, scanned: 0 });
  const finished = visits.filter((item) => item.status !== 'OPEN');
  // Nomi ma'lum kelmaganlar (qatorda `scannedAt: null`) va jami yetishmaydi (`expectedCount` bo'yicha, raqamsiz ham).
  const missing = finished.flatMap((item) => item.lines.filter((line) => !line.scannedAt).map((line) => ({ ...line, receiptId: item.id })));
  const missingCount = finished.reduce((sum, item) => sum + receiptCounts(item).missing, 0);
  return { visits: visits.length, ...totals, missing, missingCount };
}
