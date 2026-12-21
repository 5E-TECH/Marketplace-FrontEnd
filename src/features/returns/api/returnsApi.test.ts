import { AxiosError, AxiosHeaders } from 'axios';
import { describe, expect, it } from 'vitest';
import { defectActNumber, parseInspection, parseReceipt, parseReturnParcel, parseWholesalerAct, parseWholesalerBoard, unlessMissing } from './returnsApi';

const httpError = (status: number) => new AxiosError('xato', String(status), undefined, undefined, {
  status, statusText: '', data: {}, headers: {}, config: { headers: new AxiosHeaders() },
});

describe('BE-17 qaytganlar: o‘qish', () => {
  it('posilka: `arrivedAt` maydoni yo‘q (hozirgi backend) — omborda deb olinadi; null — Elchi’da', () => {
    const base = { orderId: '1044', status: 'RETURNING', parcelId: '77', shipmentId: 'ELC1', trackingUrl: null, updatedAt: '2026-12-10T11:00:00.000Z', items: [{ variantId: '501', productName: 'Quloqchin', quantity: 1 }] };
    expect(parseReturnParcel(base)).toMatchObject({ arrived: true, arrivedAt: null, reason: null, items: [{ variantId: '501', quantity: 1, barcode: null, onHand: null }] });
    expect(parseReturnParcel({ ...base, arrivedAt: null }).arrived).toBe(false);
    expect(parseReturnParcel({ ...base, arrivedAt: '2026-12-10T11:07:00.000Z', reason: 'REFUSED' })).toMatchObject({ arrived: true, reason: 'REFUSED' });
    expect(() => parseReturnParcel({ status: 'RETURNING' })).toThrow('Qaytgan posilka noto‘g‘ri formatda');
  });

  it('saralash natijasi (ReturnInspectionDto) — `data` ichida ham', () => {
    const inspection = parseInspection({ data: { orderId: '1044', parcelId: null, items: [{ variantId: '501', sellable: 1, defective: 0 }], comment: null, inspectedBy: '5', inspectedAt: '2026-12-10T11:30:00.000Z' } });
    expect(inspection).toMatchObject({ orderId: '1044', items: [{ variantId: '501', sellable: 1, defective: 0 }], defectAct: null, inspectedByName: null });
  });

  it('backend brak akti raqami: BA- + 6 xona', () => {
    expect(defectActNumber('1044')).toBe('BA-001044');
    expect(defectActNumber('L-77')).toBe('BA-000077');
  });

  it('qabul akti: holat va kelgan vaqt majburiy', () => {
    expect(parseReceipt({ id: 'QQ-0019', status: 'DONE', arrivedAt: '2026-12-10T11:07:00.000Z', lines: [{ orderId: '1044', productName: 'Quloqchin', scannedAt: '2026-12-10T11:07:00.000Z' }] }).lines).toHaveLength(1);
    expect(() => parseReceipt({ id: 'QQ-0019', status: 'X', arrivedAt: '2026-12-10T11:07:00.000Z' })).toThrow('Qabul akti noto‘g‘ri formatda');
  });

  it('optovikka topshirish: bo‘sh guruh tashlanadi, manba asosga qarab', () => {
    const board = parseWholesalerBoard({
      ready: [{ wholesalerId: '7', wholesalerName: 'Namuna Savdo MChJ', lines: [] }],
      acts: [{ id: 'OT-0001', wholesalerId: '7', wholesalerName: 'Namuna Savdo MChJ', status: 'AWAITING_SIGNATURE', createdAt: '2026-12-10T09:30:00.000Z', lines: [{ id: 'BA-0041', productName: 'Tarozi', orderId: '1012', quantity: 1 }] }],
      sortingReturns: 2,
    });
    expect(board.ready).toEqual([]);
    expect(board.acts[0].lines[0]).toMatchObject({ source: 'RETURN', basis: 'BA-0041', barcode: null });
    expect([board.sortingReturns, board.handed, board.upcoming]).toEqual([2, [], []]);
    expect(() => parseWholesalerBoard({ acts: [] })).toThrow('Optovikka topshirish ma’lumoti noto‘g‘ri formatda');
  });

  it('BE-57 akti: qaytarib olish qatori, jamlar, imzoli skan, bekor qilingan holat va `truncated`', () => {
    const line = { id: 'RR-000007', source: 'LOT_RETURN', productName: 'Vitamin', sku: 'VIT-60', barcode: '4780012345678', lot: 'PS-000098', basis: 'RR-000007', basisAt: '2026-12-18T09:15:00.000Z', orderId: null, note: 'Qaytarib olish so‘rovi RR-000007', quantity: 5, pickupDate: '2026-12-20', variantId: '901' };
    const defect = { ...line, id: 'RCV-12', source: 'INBOUND', basis: 'PS-000098', note: null, quantity: 3, pickupDate: null };
    const act = parseWholesalerAct({
      data: {
        id: 'OT-000001', number: 'OT-000001', wholesalerId: '15', wholesalerName: 'Gadget Trade MChJ', status: 'HANDED', createdAt: '2026-12-18T09:15:00.000Z',
        createdBy: 'Jasur T.', handedAt: '2026-12-18T10:00:00.000Z', handedBy: 'Jasur T.', representative: 'Karimov Akmal', proxyNo: '17/12', objection: null, cancelledAt: null,
        totalQuantity: 8, defectQuantity: 3, lotReturnQuantity: 5,
        signedScan: { fileName: 'OT-000001-imzoli.pdf', contentType: 'application/pdf', size: 182044, uploadedAt: '2026-12-18T10:05:00.000Z' },
        lines: [line, defect],
      },
    });
    expect(act).toMatchObject({ number: 'OT-000001', status: 'HANDED', totalQuantity: 8, defectQuantity: 3, lotReturnQuantity: 5 });
    expect(act.lines.map((item) => [item.id, item.source, item.pickupDate, item.sku])).toEqual([['RR-000007', 'LOT_RETURN', '2026-12-20', 'VIT-60'], ['RCV-12', 'INBOUND', null, 'VIT-60']]);
    expect(act.signedScan).toEqual({ fileName: 'OT-000001-imzoli.pdf', contentType: 'application/pdf', size: 182044, uploadedAt: '2026-12-18T10:05:00.000Z' });
    // Jamlar kelmasa — qatorlardan; manba kelmasa — ID dan; noma'lum holat — imzo kutilmoqda emas, bekor qilingan o'qiladi.
    const bare = parseWholesalerAct({ id: 'OT-000002', createdAt: '2026-12-18T09:15:00.000Z', status: 'CANCELLED', cancelledAt: '2026-12-18T09:20:00.000Z', signedScan: null, lines: [{ ...line, source: undefined }, defect] });
    expect(bare).toMatchObject({ number: 'OT-000002', status: 'CANCELLED', totalQuantity: 8, defectQuantity: 3, lotReturnQuantity: 5, signedScan: null });
    expect(bare.lines[0].source).toBe('LOT_RETURN');
    const board = parseWholesalerBoard({ ready: [], acts: [], upcoming: [], sortingReturns: 0, handed: [], truncated: true });
    expect(board.truncated).toBe(true);
  });
});

describe('taklif endpointi yo‘q', () => {
  it('404/405/501 — null (blok yashiriladi), boshqa xato — tashlanadi', async () => {
    await expect(unlessMissing(() => Promise.reject(httpError(404)))).resolves.toBeNull();
    await expect(unlessMissing(() => Promise.reject(httpError(501)))).resolves.toBeNull();
    await expect(unlessMissing(() => Promise.reject(httpError(500)))).rejects.toBeInstanceOf(AxiosError);
    await expect(unlessMissing(() => Promise.resolve(3))).resolves.toBe(3);
  });
});
