import { describe, expect, it } from 'vitest';
import type { AwaitingDay, RemittanceDay, RemittanceItem } from '../../financeReconciliation/model/reconciliationTypes';
import type { ElchiBalance, ElchiParcel } from '../model/accountTypes';
import { ageDays, elchiAccountLines, lastTransfer, lateFromItem, lateFromParcel, missedDay, monthOf, openDiff, todayTransfer } from './elchiView';

const TODAY = '2027-01-14';

const item = (patch: Partial<RemittanceItem>): RemittanceItem => ({
  id: 'awaiting-1086', orderId: '1086', orderNumber: 'L-1086', productName: 'Simsiz quloqchinlar', deliveryMode: 'CENTER', kind: 'DELIVERED',
  finishedAt: '2027-01-13T05:12:00.000Z', systemCollected: 292_000, systemElchiFee: 40_000, systemRefusalFee: 0, expectedAmount: 252_000,
  marketPaidAmount: null, lateDays: null,
  ...patch,
} as RemittanceItem);

const awaitingDay = (patch: Partial<AwaitingDay>): AwaitingDay => ({
  day: TODAY, finishedOn: '2027-01-13', missed: false, orders: 11, delivered: 8, refused: 3, collected: 2_276_000, elchiFee: 317_000,
  refusalFee: 60_000, expectedTotal: 1_899_000, lateCount: 0, lateAmount: 0,
  ...patch,
});

const remittanceDay = (patch: Partial<RemittanceDay>): RemittanceDay => ({
  day: '2027-01-13', state: 'MATCHED', orders: 16, diffCount: 0, openDiff: 0, transferAt: '2027-01-13T11:05:00.000Z', partialRemaining: 0,
  ...patch,
} as RemittanceDay);

const parcel = (patch: Partial<ElchiParcel>): ElchiParcel => ({
  orderId: '1108', orderNumber: 'L-1108', shipmentId: 'EL-1108', productName: 'Simsiz quloqchinlar', deliveryMode: 'CENTER', state: 'PARTIAL',
  remittanceItemId: '6108', finishedAt: '2027-01-11T09:05:00.000Z', finishedOn: '2027-01-11', ageDays: 3, bucket: 'D3_7', sverkaDay: '2027-01-12',
  lateDays: 3, expectedAmount: 252_000, paidAmount: 123_000, remaining: 129_000, systemCollected: 292_000, systemElchiFee: 40_000,
  ...patch,
});

const balance = (lines: ElchiBalance['lines']): ElchiBalance => ({ accountId: '3', hold: 290_000, available: -10_000, reversed: 0, balance: 280_000, lines, ok: true });

describe('elchiView — ELCHI hisobi qatorlari (`balance.lines`)', () => {
  it('yashirin yetkazish va rad to\'lovi — faqat ushlab turilganlari; har buyurtmaga — teng bo\'lsa', () => {
    const lines = elchiAccountLines(balance([
      { lineKind: 'HIDDEN_DELIVERY', state: 'HOLD', orders: 19, amount: 190_000 },
      { lineKind: 'HIDDEN_DELIVERY', state: 'AVAILABLE', orders: 300, amount: 3_000_000 },
      { lineKind: 'REFUSAL_FEE', state: 'HOLD', orders: 5, amount: 100_000 },
      { lineKind: 'ELCHI_KEPT', state: 'AVAILABLE', orders: 310, amount: -3_010_000 },
    ]));
    expect(lines).toEqual({ hidden: { orders: 19, amount: 190_000 }, refusal: { orders: 5, amount: 100_000 }, perOrder: 10_000 });
    expect(elchiAccountLines(balance([{ lineKind: 'HIDDEN_DELIVERY', state: 'HOLD', orders: 3, amount: 25_000 }])).perOrder).toBeNull();
    expect(elchiAccountLines(balance([])).perOrder).toBeNull();
  });
});

describe('elchiView — o\'tkazmalar (FE-19 kunlari)', () => {
  it('bugungi o\'tkazma: kelgan bo\'lsa — kelgani, aks holda kutilayotgan kun', () => {
    const waiting = awaitingDay({});
    expect(todayTransfer([remittanceDay({})], [waiting], TODAY)).toEqual({ kind: 'awaiting', data: waiting });
    const arrived = remittanceDay({ day: TODAY });
    expect(todayTransfer([arrived], [waiting], TODAY)).toEqual({ kind: 'arrived', data: arrived });
  });

  it('oxirgi o\'tkazma, ochiq farq va kelmagan kun', () => {
    expect(lastTransfer([remittanceDay({ day: '2027-01-12' }), remittanceDay({}), remittanceDay({ day: TODAY, transferAt: null })])?.day).toBe('2027-01-13');
    expect(openDiff([remittanceDay({ diffCount: 1, openDiff: -4_000 }), remittanceDay({ day: '2027-01-12' })])).toMatchObject({ amount: -4_000 });
    expect(missedDay([awaitingDay({ day: '2027-01-13', missed: true }), awaitingDay({})])?.day).toBe('2027-01-13');
  });

  it('yosh (Toshkent kalendar kuni) va oy', () => {
    expect(ageDays('2027-01-13T20:00:00.000Z', TODAY)).toBe(0);
    expect(ageDays('2027-01-11T05:00:00.000Z', TODAY)).toBe(3);
    expect(monthOf(TODAY)).toBe('2027-01');
  });
});

describe('elchiView — kechikkan ogohlantirishi', () => {
  it('backend posilkasi: qisman kelgan — qoldig\'i, kechikish kuni', () => {
    expect(lateFromParcel(parcel({}))).toEqual({ orderNumber: 'L-1108', remaining: 129_000, partial: true, days: 3 });
    expect(lateFromParcel(parcel({ orderNumber: null, orderId: '1110', paidAmount: 0, remaining: 252_000, state: 'PENDING' }))).toMatchObject({ remaining: 252_000, partial: false });
  });

  it('FE-19 qatori (Elchi hisobi ochilmasa): qisman kelgan bo\'lsa — qoldig\'i', () => {
    expect(lateFromItem(item({ orderNumber: 'L-1108', expectedAmount: 280_000, marketPaidAmount: 123_000, lateDays: 3 }))).toEqual({ orderNumber: 'L-1108', remaining: 157_000, partial: true, days: 3 });
  });
});
