import { describe, expect, it } from 'vitest';
import type { CabinetSettlement, CabinetSettlementAct } from '../model/cabinetTypes';
import { readMovementPage } from '../api/paymentsApi';
import { formulaText, periodRange, presetOf, salesFormula, signedCount, signedMoney, writtenTotal } from './moneyView';
import { actView, canRespond, payoutOf } from './settlementView';

const settlement = (patch: Partial<CabinetSettlement> = {}): CabinetSettlement => ({
  id: '1', number: 'AS-0001', wholesalerId: '7', periodStart: '2027-01-04', periodEnd: '2027-01-10', returnWindowDays: 10, status: 'READY',
  totalAmount: 1_400_000, storageAmount: 0, storage: [], earlyPaymentAmount: 0, earlyPayments: [], payoutAmount: 1_400_000, exportedTotal: null, debtDeducted: 0,
  carriedDebt: 0, exportedAt: null, itemsCount: 10, createdAt: '2027-01-11T04:00:00.000Z', paidAt: null, paidBy: null,
  ...patch,
});

const dispute = (status: 'OPEN' | 'ANSWERED') => ({
  id: '5', settlementId: '1', settlementNumber: 'AS-0001', wholesalerId: '7', comment: 'Nega kam?', createdBy: '2', createdAt: '2027-01-14T09:37:00.000Z',
  status, answer: status === 'ANSWERED' ? 'Muddat o‘tmagan' : null, answeredBy: null, answeredAt: status === 'ANSWERED' ? '2027-01-14T11:10:00.000Z' : null,
});

const act = (patch: Partial<CabinetSettlementAct> = {}): Pick<CabinetSettlementAct, 'acceptedAt' | 'disputes'> => ({ acceptedAt: null, disputes: [], ...patch });

describe('akt-sverka (BE-33 / BE-46)', () => {
  it('o‘tkaziladigan summa backend PAYOUT bilan bir xil', () => {
    expect(payoutOf(settlement())).toBe(1_400_000);
    expect(payoutOf(settlement({ debtDeducted: 200_000 }))).toBe(1_200_000);
    expect(payoutOf(settlement({ debtDeducted: 2_000_000 }))).toBe(0);
    expect(payoutOf(settlement({ exportedTotal: 1_260_000, debtDeducted: 140_000 }))).toBe(1_260_000);
    // BE-118 / BE-120: saqlash xizmati va erta to'lov ham ayiriladi (backend `payoutAmount`).
    expect(payoutOf(settlement({ debtDeducted: 100_000, storageAmount: 35_000, earlyPaymentAmount: 200_000 }))).toBe(1_065_000);
  });

  it('holat: yakuniy holat ustun, keyin ochiq e’tiroz, bank fayli, qabul, javob', () => {
    expect(actView(settlement(), act())).toBe('READY');
    expect(actView(settlement(), null)).toBe('READY');
    expect(actView(settlement(), act({ acceptedAt: '2027-01-14T09:37:00.000Z' }))).toBe('ACCEPTED');
    expect(actView(settlement(), act({ disputes: [dispute('OPEN')] }))).toBe('DISPUTED');
    expect(actView(settlement(), act({ disputes: [dispute('ANSWERED')] }))).toBe('ANSWERED');
    expect(actView(settlement({ status: 'EXPORTED' }), act({ disputes: [dispute('ANSWERED')] }))).toBe('EXPORTED');
    expect(actView(settlement({ status: 'EXPORTED' }), act({ disputes: [dispute('OPEN')] }))).toBe('DISPUTED');
    expect(actView(settlement({ status: 'PAID' }), act({ disputes: [dispute('OPEN')] }))).toBe('PAID');
    expect(actView(settlement({ status: 'VOID' }), act())).toBe('VOID');
    expect(actView(settlement({ status: 'NETTED' }), act())).toBe('NETTED');
  });

  it('javob: qabul qilingan, ochiq e’tirozli, to‘langan va qaytgan aktga yo‘q', () => {
    expect(canRespond(settlement(), act())).toBe(true);
    expect(canRespond(settlement({ status: 'EXPORTED' }), act())).toBe(true);
    expect(canRespond(settlement(), act({ disputes: [dispute('ANSWERED')] }))).toBe(true);
    expect(canRespond(settlement(), act({ acceptedAt: '2027-01-14T09:37:00.000Z' }))).toBe(false);
    expect(canRespond(settlement(), act({ disputes: [dispute('OPEN')] }))).toBe(false);
    expect(canRespond(settlement({ status: 'PAID' }), act())).toBe(false);
    expect(canRespond(settlement({ status: 'VOID' }), act())).toBe(false);
    expect(canRespond(settlement(), undefined)).toBe(false);
  });
});

describe('pul holati (OPT-3)', () => {
  const money = { held: 2_420_000, payable: 20_080_000, paid: 0, storageFees: 0, earlyPayments: 0 };

  it('jami yozilgan = ushlab turilgan + to‘lanadigan + to‘langan', () => {
    expect(writtenTotal(money)).toBe(22_500_000);
  });

  it('formula — sotilgan × bazaviy narx, yig‘indi mos bo‘lsagina', () => {
    const prices = new Map<string, number | null>([['501', 140_000], ['504', 60_000], ['503', null]]);
    const rows = [{ productId: '504', sold: 46 }, { productId: '501', sold: 141 }, { productId: '503', sold: 0 }];
    const parts = salesFormula(rows, prices, 22_500_000);
    expect(parts).toEqual([{ quantity: 141, price: 140_000 }, { quantity: 46, price: 60_000 }]);
    expect(formulaText(parts ?? [])).toBe('141 × 140 000 + 46 × 60 000 = 22 500 000');
    // Narx o'zgargan (yig'indi mos emas) yoki narx noma'lum — formula yo'q.
    expect(salesFormula(rows, prices, 22_360_000)).toBeNull();
    expect(salesFormula([{ productId: '503', sold: 2 }], prices, 0)).toBeNull();
    expect(salesFormula([], prices, 0)).toBeNull();
  });

  it('ishorali summa U+2212 bilan', () => {
    expect(signedMoney(1_400_000)).toBe('+1 400 000');
    expect(signedMoney(-140_000)).toBe('−140 000');
    expect(signedCount(-1)).toBe('−1');
    expect(signedCount(10)).toBe('10');
  });

  it('davr: bugun, 7 va 30 kun; boshqa oraliq — custom', () => {
    expect(periodRange('today', '2027-01-14')).toEqual({ from: '2027-01-14', to: '2027-01-14' });
    expect(periodRange('week', '2027-01-14')).toEqual({ from: '2027-01-08', to: '2027-01-14' });
    expect(periodRange('month', '2027-01-14')).toEqual({ from: '2026-12-16', to: '2027-01-14' });
    expect(presetOf({ from: '', to: '' }, '2027-01-14')).toBe('');
    expect(presetOf({ from: '2027-01-08', to: '2027-01-14' }, '2027-01-14')).toBe('week');
    expect(presetOf({ from: '2027-01-11', to: '2027-01-14' }, '2027-01-14')).toBe('custom');
  });
});

describe('pul harakatlari javobi (taklif §1)', () => {
  it('qatorlarni o‘qiydi, yo‘q maydonlarga zaxira beradi', () => {
    const page = readMovementPage({
      data: {
        items: [{ id: 'm1', day: '2027-01-14', productId: 501, productName: 'Simsiz quloqchinlar', state: 'REVERSED', quantity: -1, unitPrice: 140_000, amount: -140_000, orders: [{ orderId: '912', orderNumber: 'L-0912', deliveredAt: '2027-01-10T09:30:00.000Z', amount: -140_000 }], reversal: { orderNumber: 'L-0912', deliveredAt: '2027-01-10T09:30:00.000Z', reversedAt: '2027-01-14T06:42:00.000Z', inSettlement: false } }],
        total: 1,
        counts: { ALL: 189, HELD: 19 },
      },
    });
    expect(page.items[0]).toMatchObject({ id: 'm1', productId: '501', entries: 1, elchiPaidAt: null, reconciliation: null, settlementNumber: null });
    expect(page.items[0].reversal).toMatchObject({ stateBefore: 'PAYABLE', elchiPaidAt: null, inSettlement: false });
    expect(page.counts).toEqual({ ALL: 189, HELD: 19, PAYABLE: 0, REVERSED: 0, PAID: 0 });
    expect(page.amount).toBe(-140_000);
  });

  it('noto‘g‘ri javob — tushunarli xato', () => {
    expect(() => readMovementPage({ items: [{ id: 'x', state: 'UNKNOWN', quantity: 1, amount: 1, day: '2027-01-14' }], total: 1 })).toThrow('Pul harakatlari javobi kutilgan formatda emas');
    expect(() => readMovementPage({ rows: [] })).toThrow('Pul harakatlari javobi kutilgan formatda emas');
  });
});
