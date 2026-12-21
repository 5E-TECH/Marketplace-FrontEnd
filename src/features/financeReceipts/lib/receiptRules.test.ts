import { describe, expect, it } from 'vitest';
import type { FiscalReceipt } from '../model/receiptTypes';
import { amountDiff, fiscalProblem, goodsAmount, matchesFilters, receiptCounts, receiptsCsv, receiptStatus, type FiscalOrder } from './receiptRules';

const fiscal = { mxikCode: '08517001001000000', packageCode: '1511287', wholesalerTin: '307418562' };
const order = (patch: Partial<FiscalOrder> = {}): FiscalOrder => ({
  items: [{ productId: '501', quantity: 1, salePrice: 262_000, fiscal }],
  deliveryCost: 30_000,
  codAmount: 292_000,
  ...patch,
});

const receipt = (patch: Partial<FiscalReceipt> = {}): FiscalReceipt => ({
  id: '1', orderId: '60001', orderNumber: 'L-1101', status: 'ISSUED', number: 'CH-0001', issuer: 'ELCHI_COURIER',
  issuedAt: '2026-12-19T07:02:00.000Z', deliveredAt: '2026-12-19T07:00:00.000Z', deliveryType: 'HUB',
  items: [{ productId: '501', name: 'Simsiz quloqchinlar', quantity: 1, price: 262_000, mxikCode: fiscal.mxikCode, packageCode: fiscal.packageCode }],
  deliveryAmount: 30_000, orderAmount: 292_000, receiptAmount: 292_000, wholesalerName: 'Namuna Savdo MChJ', wholesalerTin: fiscal.wholesalerTin,
  paymentMethod: 'CASH', fiscalSign: '1234567890', receiptUrl: null, errorMessage: null, problem: null,
  ...patch,
});

describe('fiscalProblem — backend parcel.service.ts:110 bilan bir xil (TC5: «chek yo‘q»)', () => {
  it('to‘liq ma’lumot — muammo yo‘q', () => {
    expect(fiscalProblem(order())).toBeNull();
  });

  it('MXIK, qadoq kodi yoki optovik STIR yo‘q — FISCAL_CODES_MISSING (qaysi tovar)', () => {
    for (const missing of [{ mxikCode: null }, { packageCode: null }, { wholesalerTin: null }]) {
      const problem = fiscalProblem(order({ items: [{ productId: '503', quantity: 1, salePrice: 262_000, fiscal: { ...fiscal, ...missing } }] }));
      expect(problem).toMatchObject({ code: 'FISCAL_CODES_MISSING', productId: '503' });
    }
    expect(fiscalProblem(order({ items: [{ productId: '503', quantity: 1, salePrice: 262_000, fiscal: null }] }))?.code).toBe('FISCAL_CODES_MISSING');
  });

  it('narx, yetkazish va jami tekshiruvi', () => {
    expect(fiscalProblem(order({ items: [{ productId: '501', quantity: 1, salePrice: -1, fiscal }] }))?.code).toBe('PRICE_INVALID');
    expect(fiscalProblem(order({ deliveryCost: 1.5 }))?.code).toBe('DELIVERY_INVALID');
    expect(fiscalProblem(order({ codAmount: 312_000 }))?.code).toBe('TOTAL_MISMATCH');
  });
});

describe('chek holati va hisoblar', () => {
  it('holat: ma’lumot yetmagan → NO_RECEIPT; javob yo‘q → PENDING; rad → ERROR; summa farqi → AMOUNT_MISMATCH', () => {
    expect(receiptStatus({ code: 'FISCAL_CODES_MISSING' }, { state: 'ISSUED', amount: 292_000 }, 292_000)).toBe('NO_RECEIPT');
    expect(receiptStatus(null, null, 292_000)).toBe('PENDING');
    expect(receiptStatus(null, { state: 'PENDING' }, 292_000)).toBe('PENDING');
    expect(receiptStatus(null, { state: 'REJECTED' }, 292_000)).toBe('ERROR');
    expect(receiptStatus(null, { state: 'ISSUED', amount: 292_000 }, 312_000)).toBe('AMOUNT_MISMATCH');
    expect(receiptStatus(null, { state: 'ISSUED', amount: 292_000 }, 292_000)).toBe('ISSUED');
  });

  it('tab sonlari, farq va tovar summasi', () => {
    const items = [receipt(), receipt({ status: 'ERROR' }), receipt({ status: 'NO_RECEIPT' }), receipt({ status: 'ISSUED' })];
    expect(receiptCounts(items)).toEqual({ ALL: 4, ISSUED: 2, PENDING: 0, ERROR: 1, AMOUNT_MISMATCH: 0, NO_RECEIPT: 1 });
    expect(amountDiff(receipt({ receiptAmount: 292_000, orderAmount: 312_000 }))).toBe(-20_000);
    expect(amountDiff(receipt({ receiptAmount: null }))).toBeNull();
    expect(goodsAmount(receipt())).toBe(262_000);
  });

  it('filtr: Toshkent kuni, chiqaruvchi va qidiruv (buyurtma yoki chek raqami)', () => {
    const dayOf = (iso: string) => new Date(Date.parse(iso) + 5 * 3_600_000).toISOString().slice(0, 10);
    const item = receipt({ deliveredAt: '2026-12-18T19:30:00.000Z' }); // 19.12 00:30 Toshkent
    expect(matchesFilters(item, { date: '2026-12-19', issuer: null, search: '' }, dayOf)).toBe(true);
    expect(matchesFilters(item, { date: '2026-12-18', issuer: null, search: '' }, dayOf)).toBe(false);
    expect(matchesFilters(item, { date: null, issuer: 'VIRTUAL_KASSA', search: '' }, dayOf)).toBe(false);
    expect(matchesFilters(item, { date: null, issuer: null, search: 'ch-0001' }, dayOf)).toBe(true);
    expect(matchesFilters(item, { date: null, issuer: null, search: '1101' }, dayOf)).toBe(true);
    expect(matchesFilters(item, { date: null, issuer: null, search: 'L-9999' }, dayOf)).toBe(false);
  });

  it('CSV: har chek — bitta qator, summalar butun son', () => {
    const csv = receiptsCsv([receipt(), receipt({ id: '2', orderNumber: 'L-1102', status: 'AMOUNT_MISMATCH', receiptAmount: 292_000, orderAmount: 312_000, deliveryAmount: 50_000 })], {
      receipt: 'Chek', order: 'Buyurtma', delivered: 'Yetkazildi', issuer: 'Chiqaruvchi', goods: 'Tovar', delivery: 'Yetkazish',
      orderAmount: 'Buyurtma summasi', receiptAmount: 'Chekdagi summa', wholesaler: 'Optovik', tin: 'STIR', status: 'Holat', note: 'Izoh',
      statusText: (status) => status, issuerText: (item) => item.issuer ?? '', noteText: () => '', dateTime: (iso) => iso.slice(0, 10),
    });
    const lines = csv.slice(1).trim().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[2].split(';')).toEqual(['CH-0001', 'L-1102', '2026-12-19', 'ELCHI_COURIER', '262000', '50000', '312000', '292000', 'Namuna Savdo MChJ', '307418562', 'AMOUNT_MISMATCH', '']);
  });
});
