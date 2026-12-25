import { describe, expect, it } from 'vitest';
import type { GradedReturn, ReturnInspection, ReturnParcel } from '../model/returnTypes';
import { actTotals, handoverTotals, lineProgress, matchHandoverScan, scansPayload } from './handoverRules';
import { buildRows, deadlineOf, endOfTashkentDay, gradedFrom, gradeItems, isOverdue, matchReturnScan, receiptCounts, receiptsSummary, tabCounts } from './returnRules';

const parcel = (orderId: string, arrivedAt: string | null, extra: Partial<ReturnParcel> = {}): ReturnParcel => ({
  orderId, status: 'RETURNING', parcelId: null, shipmentId: `ELC${orderId}`, trackingUrl: null, updatedAt: arrivedAt ?? '2026-12-10T08:00:00.000Z',
  items: [{ variantId: '501', productName: 'Simsiz quloqchinlar', sku: 'SQ-501', barcode: '4780012345677', quantity: 1, wholesalerName: 'Namuna Savdo MChJ', lot: 'P-0097', lotNote: null, cell: 'B-02-1', onHand: 128 }],
  reason: 'REFUSED', reasonAt: null, deliveredAt: null, arrivedAt, arrived: arrivedAt !== null, receiptId: 'QQ-0019', qrCodeToken: `QR${orderId}`, scannedBy: null, sortDeadline: null,
  ...extra,
});

const graded = (orderId: string, defective: number): GradedReturn => ({
  orderId, qrCodeToken: `QR${orderId}`, shipmentId: null, productName: 'Elektr choynak', quantity: 1, reason: 'REFUSED', reasonAt: null, arrivedAt: '2026-12-10T06:05:00.000Z', receiptId: 'QQ-0018',
  sellable: 1 - defective, defective, cell: 'C-01-2', defectAct: defective ? 'BA-0042' : null, inspectedBy: 'Otabek N.', inspectedAt: '2026-12-10T07:30:00.000Z',
});

describe('qaytganlar: kun oxiri (Toshkent)', () => {
  it('kun oxiri — Toshkent 23:59:59.999; sortDeadline bo‘lsa — u', () => {
    const arrival = Date.parse('2026-12-10T16:05:00+05:00');
    expect(new Date(endOfTashkentDay(arrival)).toISOString()).toBe('2026-12-10T18:59:59.999Z');
    expect(deadlineOf(parcel('1', '2026-12-10T16:05:00+05:00', { sortDeadline: '2026-12-10T20:00:00+05:00' }))).toBe(Date.parse('2026-12-10T15:00:00Z'));
  });

  it('kecha kelgan saralanmagan — kun oxiri o‘tgan, bugungisi — yo‘q', () => {
    const now = Date.parse('2026-12-11T09:30:00+05:00');
    expect(isOverdue(parcel('1', '2026-12-10T16:05:00+05:00'), now)).toBe(true);
    expect(isOverdue(parcel('2', '2026-12-11T09:10:00+05:00'), now)).toBe(false);
  });
});

describe('qaytganlar: jadval qatorlari', () => {
  it('saralanmagan (kun oxiri o‘tganlari boshida) → saralanganlar; Elchi’dagisi tushmaydi', () => {
    const now = Date.parse('2026-12-11T09:30:00+05:00');
    const rows = buildRows([
      parcel('3', '2026-12-11T09:10:00+05:00'),
      parcel('1', '2026-12-10T16:05:00+05:00'),
      parcel('9', null),
    ], [graded('31', 1), graded('29', 0)], now);
    expect(rows.map((row) => [row.orderId, row.kind, row.overdue])).toEqual([
      ['1', 'UNSORTED', true], ['3', 'UNSORTED', false], ['29', 'SELLABLE', false], ['31', 'DEFECTIVE', false],
    ]);
    expect(tabCounts(rows)).toEqual({ all: 4, unsorted: 2, sellable: 1, defective: 1 });
  });

  it('saralangan posilka saralanmaganlar ro‘yxatidan chiqadi', () => {
    const rows = buildRows([parcel('31', '2026-12-10T06:05:00.000Z')], [graded('31', 1)], Date.parse('2026-12-10T08:00:00Z'));
    expect(rows).toHaveLength(1);
    expect(rows[0].kind).toBe('DEFECTIVE');
  });
});

describe('qaytganlar: saralash so‘rovi va natija', () => {
  it('butun posilka bitta baho bilan', () => {
    expect(gradeItems(parcel('1', null), 'SELLABLE')).toEqual([{ variantId: '501', sellable: 1, defective: 0 }]);
    expect(gradeItems(parcel('1', null), 'DEFECTIVE')).toEqual([{ variantId: '501', sellable: 0, defective: 1 }]);
  });

  it('natijadan qator: brak bo‘lsa — akt raqami, yaroqli bo‘lsa — yacheyka', () => {
    const inspection: ReturnInspection = { orderId: '1044', parcelId: null, items: [{ variantId: '501', sellable: 0, defective: 1 }], comment: null, inspectedBy: '5', inspectedAt: '2026-12-10T11:30:00.000Z', defectAct: null, inspectedByName: null };
    const row = gradedFrom(parcel('1044', '2026-12-10T11:07:00.000Z'), inspection, { inspectedBy: 'Otabek N.', defectAct: 'BA-001044' });
    expect([row.defective, row.defectAct, row.cell, row.inspectedBy]).toEqual([1, 'BA-001044', 'B-02-1', 'Otabek N.']);
  });
});

describe('qaytganlar: skan', () => {
  const parcels = [parcel('1044', '2026-12-10T11:07:00.000Z')];
  it('QR, trek va buyurtma raqami — posilka; tovar shtrix-kodi — alohida; saralangan — yakuniy', () => {
    expect(matchReturnScan('QR1044', parcels, []).kind).toBe('PARCEL');
    expect(matchReturnScan('elc1044', parcels, []).kind).toBe('PARCEL');
    expect(matchReturnScan('L-1044', parcels, []).kind).toBe('PARCEL');
    expect(matchReturnScan('4780012345677', parcels, [])).toEqual({ kind: 'PRODUCT', code: '4780012345677', productName: 'Simsiz quloqchinlar' });
    expect(matchReturnScan('L-1031', parcels, [graded('1031', 1)]).kind).toBe('GRADED');
    // Saralangan posilka ro'yxatdan chiqadi — yorliqdagi QR qayta skanerlansa ham «allaqachon saralangan».
    expect(matchReturnScan('qr1031', parcels, [graded('1031', 1)]).kind).toBe('GRADED');
    expect(matchReturnScan('XYZ', parcels, []).kind).toBe('UNKNOWN');
  });

  it('qabul aktlari: bekor qilingani hisobga kirmaydi, yetishmagan posilka — akt bilan', () => {
    const summary = receiptsSummary([
      { id: 'QQ-0018', status: 'SHORT', arrivedAt: '2026-12-10T06:05:00Z', finishedAt: null, elchiListNo: null, expectedCount: null, courierNote: null, lines: [{ orderId: '1031', productName: '', barcode: null, scannedAt: '2026-12-10T06:05:00Z' }, { orderId: '1081', productName: '', barcode: null, scannedAt: null }] },
      { id: 'QQ-0020', status: 'CANCELLED', arrivedAt: '2026-12-10T09:00:00Z', finishedAt: null, elchiListNo: null, expectedCount: null, courierNote: null, lines: [{ orderId: '1099', productName: '', barcode: null, scannedAt: null }] },
    ]);
    expect(summary).toMatchObject({ visits: 1, expected: 2, scanned: 1, missingCount: 1 });
    expect(summary.missing).toEqual([expect.objectContaining({ orderId: '1081', receiptId: 'QQ-0018' })]);
  });

  it('qabul aktlari (backend): qatorlar faqat skanerlangan, kutilgan son `expectedCount` da — yetishmaydi raqamsiz', () => {
    const line = (orderId: string) => ({ orderId, productName: '', barcode: null, scannedAt: '2026-12-10T06:05:00Z' });
    const short = { id: 'QQ-0021', status: 'SHORT' as const, arrivedAt: '2026-12-10T06:05:00Z', finishedAt: null, elchiListNo: 'ER-1', expectedCount: 4, courierNote: 'bitta qoldi', lines: [line('1'), line('2'), line('3')] };
    const full = { ...short, id: 'QQ-0022', status: 'DONE' as const, expectedCount: null, lines: [line('4')] };
    const over = { ...short, id: 'QQ-0023', status: 'DONE' as const, expectedCount: 1, lines: [line('5'), line('6')] };
    expect(receiptCounts(short)).toEqual({ expected: 4, scanned: 3, missing: 1 });
    expect(receiptCounts(full)).toEqual({ expected: 1, scanned: 1, missing: 0 });
    expect(receiptCounts(over)).toEqual({ expected: 2, scanned: 2, missing: 0 });
    const summary = receiptsSummary([short, full, over]);
    expect(summary).toMatchObject({ visits: 3, expected: 7, scanned: 6, missingCount: 1, missing: [] });
  });
});

describe('optovikka topshirish: skan', () => {
  const extra = { sku: 'SKU-1', pickupDate: null, variantId: '1' };
  const lines = [
    { ...extra, id: 'RCV-98', productName: 'Bolalar termos shishasi', barcode: '4780012345707', lot: 'P-0098', source: 'INBOUND' as const, basis: 'P-0098', basisAt: null, orderId: null, note: null, quantity: 2 },
    { ...extra, id: 'RET-1012', productName: 'Oshxona tarozisi', barcode: '4780012345684', lot: null, source: 'RETURN' as const, basis: 'BA-0041', basisAt: null, orderId: '1012', note: null, quantity: 1 },
    { ...extra, id: 'RET-1060', productName: 'Oshxona tarozisi', barcode: '4780012345684', lot: null, source: 'RETURN' as const, basis: 'BA-0050', basisAt: null, orderId: '1060', note: null, quantity: 1 },
    { ...extra, sku: 'kod siz-1', id: 'RET-1061', productName: 'Kodsiz tovar', barcode: null, lot: null, source: 'RETURN' as const, basis: 'BA-0051', basisAt: null, orderId: '1061', note: null, quantity: 1 },
  ];

  it('aktda yo‘q — bloklanadi, ortig‘i — EXTRA, shtrix-kodsiz qator — SKU bilan', () => {
    expect(matchHandoverScan('4780012345677', lines, {})).toEqual({ kind: 'NOT_IN_ACT', code: '4780012345677' });
    expect(matchHandoverScan(' 4780012345707 ', lines, { '4780012345707': 1 })).toMatchObject({ kind: 'ACCEPTED', scanned: 2, expected: 2 });
    expect(matchHandoverScan('4780012345707', lines, { '4780012345707': 2 })).toMatchObject({ kind: 'EXTRA', scanned: 3, expected: 2 });
    // Shtrix-kodi yo'q qator — SKU bilan (backend kabi bo'shliqsiz, katta harf).
    expect(matchHandoverScan('kodsiz-1', lines, {})).toMatchObject({ kind: 'ACCEPTED', code: 'KODSIZ-1' });
  });

  it('bir xil kodli qatorlar tartib bilan to‘ladi; 5 / 5 da yakunlash ochiladi', () => {
    const counts = { '4780012345707': 2, '4780012345684': 1 };
    expect(lineProgress(lines, counts)).toEqual([2, 1, 0, 0]);
    expect(handoverTotals(lines, counts)).toEqual({ expected: 5, scanned: 3, complete: false });
    expect(handoverTotals(lines, { ...counts, '4780012345684': 2, 'KODSIZ-1': 1 }).complete).toBe(true);
    expect(actTotals(lines)).toEqual({ quantity: 5, products: 3 });
    expect(scansPayload({ a: 2, b: 0 })).toEqual([{ barcode: 'a', quantity: 2 }]);
  });
});
