import { describe, expect, it } from 'vitest';
import type { AwaitingDay, RemittanceDay, RemittanceItem } from '../../financeReconciliation/model/reconciliationTypes';
import { derivedAtElchi, lateFromItem, missedDay, openDiff, parcelFromAwaiting, parcelsPage, todayTransfer } from './elchiView';
import { ageFromAwaiting, ageTotal } from './ledgerView';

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

describe('elchiView — haqiqiy kutilayotgan posilkalardan', () => {
  it('yetkazilgan posilka: kutiladi = yig\'ilgan − Elchi haqi, yoshi 1 kun', () => {
    expect(parcelFromAwaiting(item({}), TODAY)).toMatchObject({
      orderNumber: 'L-1086', kind: 'DELIVERED', ageDays: 1, collected: 292_000, elchiFee: 40_000, refusalFee: 0, expected: 252_000, state: 'PENDING',
    });
  });

  it('rad etilgan posilka: backend `expectedAmount` — rad to\'lovi (musbat), kutiladi manfiy', () => {
    const parcel = parcelFromAwaiting(item({ orderId: '1101', orderNumber: 'L-1101', kind: 'REFUSED', systemCollected: 0, systemElchiFee: 0, systemRefusalFee: 20_000, expectedAmount: 20_000 }), TODAY);
    expect(parcel).toMatchObject({ kind: 'REFUSED', collected: 0, elchiFee: 0, refusalFee: 20_000, expected: -20_000 });
  });

  it('yakunlanmagan qator chiqmaydi; kechikkan — «LATE»', () => {
    expect(parcelFromAwaiting(item({ finishedAt: null }), TODAY)).toBeNull();
    expect(parcelFromAwaiting(item({ lateDays: 3, finishedAt: '2027-01-11T05:00:00.000Z' }), TODAY)).toMatchObject({ state: 'LATE', ageDays: 3 });
  });

  it('sahifa: tab, qidiruv, mahsulot, eskisi tepada, sonlar filtrdan keyin', () => {
    const rows = [
      parcelFromAwaiting(item({ orderId: '1099', orderNumber: 'L-1099', finishedAt: '2027-01-13T07:44:00.000Z' }), TODAY),
      parcelFromAwaiting(item({}), TODAY),
      parcelFromAwaiting(item({ orderId: '1101', orderNumber: 'L-1101', kind: 'REFUSED', systemRefusalFee: 20_000, expectedAmount: 20_000, finishedAt: '2027-01-13T12:05:00.000Z' }), TODAY),
      parcelFromAwaiting(item({ orderId: '1110', orderNumber: 'L-1110', productName: 'Bolalar termos shishasi', finishedAt: '2027-01-13T11:30:00.000Z' }), TODAY),
    ].filter((row) => row !== null);
    const all = parcelsPage(rows, { tab: 'ALL', page: 1, limit: 10 });
    expect(all.items.map((row) => row.orderNumber)).toEqual(['L-1086', 'L-1099', 'L-1110', 'L-1101']);
    expect(all.counts).toEqual({ ALL: 4, DELIVERED: 3, REFUSED: 1, LATE: 0 });
    expect(all.products.map((product) => product.name)).toEqual(['Bolalar termos shishasi', 'Simsiz quloqchinlar']);
    expect(parcelsPage(rows, { tab: 'REFUSED', page: 1, limit: 10 }).items.map((row) => row.orderNumber)).toEqual(['L-1101']);
    expect(parcelsPage(rows, { tab: 'ALL', search: '1110', page: 1, limit: 10 }).total).toBe(1);
    expect(parcelsPage(rows, { tab: 'ALL', productId: 'Bolalar termos shishasi', page: 1, limit: 10 }).counts.ALL).toBe(1);
    expect(parcelsPage(rows, { tab: 'ALL', page: 2, limit: 3 }).items).toHaveLength(1);
  });
});

describe('elchiView — Elchi’dagi pul va o\'tkazmalar', () => {
  it('Elchi’dagi pul = kutilayotgan kunlar + qisman o\'tkazma qoldig\'i', () => {
    const atElchi = derivedAtElchi([awaitingDay({})], [remittanceDay({ partialRemaining: 157_000 })]);
    expect(atElchi).toMatchObject({ amount: 1_899_000 + 157_000, parcels: 11, delivered: 8, refused: 3, partial: 157_000 });
  });

  it('bugungi o\'tkazma: kelgan bo\'lsa — kelgani, aks holda kutilayotgan kun', () => {
    const waiting = awaitingDay({});
    expect(todayTransfer([remittanceDay({})], [waiting], TODAY)).toEqual({ kind: 'awaiting', data: waiting });
    const arrived = remittanceDay({ day: TODAY });
    expect(todayTransfer([arrived], [waiting], TODAY)).toEqual({ kind: 'arrived', data: arrived });
  });

  it('ochiq farq va kelmagan kun', () => {
    expect(openDiff([remittanceDay({ diffCount: 1, openDiff: -4_000 }), remittanceDay({ day: '2027-01-12' })])).toMatchObject({ amount: -4_000 });
    expect(missedDay([awaitingDay({ day: '2027-01-13', missed: true }), awaitingDay({})])?.day).toBe('2027-01-13');
  });

  it('kechikkan qator: qisman kelgan bo\'lsa — qoldig\'i', () => {
    expect(lateFromItem(item({ orderNumber: 'L-1108', expectedAmount: 280_000, marketPaidAmount: 123_000, lateDays: 3 }))).toEqual({ orderNumber: 'L-1108', remaining: 157_000, partial: true, days: 3 });
  });
});

describe('elchiView — Elchi fakti hali yo\'q (haqiqiy backend: collected/elchiFee null)', () => {
  it('posilka: yig\'ilgan va Elchi haqi «—» (null), kutiladi — backend `expectedAmount`', () => {
    const parcel = parcelFromAwaiting(item({ systemCollected: null, systemElchiFee: null, collectedFromCustomer: null, elchiFee: null, expectedAmount: 251_000, lateDays: 17 }), TODAY);
    expect(parcel).toMatchObject({ collected: null, elchiFee: null, expected: 251_000, state: 'LATE' });
  });

  it('yoshi bo\'yicha: fakt yo\'q kun — yig\'ilgan/haq null, jami ham null; kutiladi yig\'iladi', () => {
    const rows = ageFromAwaiting([
      awaitingDay({ day: '2027-01-12', finishedOn: '2027-01-11', orders: 2, delivered: 2, refused: 0, collected: null, elchiFee: null, refusalFee: 0, expectedTotal: 502_000 }),
      awaitingDay({ day: '2027-01-11', finishedOn: '2027-01-10', orders: 1, delivered: 1, refused: 0, collected: 292_000, elchiFee: 40_000, refusalFee: 0, expectedTotal: 252_000 }),
    ], TODAY);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ bucket: 2, delivered: 3, collected: null, elchiFee: null, expected: 754_000 });
    expect(ageTotal(rows)).toMatchObject({ collected: null, elchiFee: null, expected: 754_000 });
  });
});
