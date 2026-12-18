import { describe, expect, it } from 'vitest';
import type { AwaitingDay, ElchiCheckItem, RemittanceDay, RemittanceItem } from '../model/reconciliationTypes';
import {
  dayChip,
  dayEntries,
  defaultDay,
  elchiStatusKey,
  elchiSub,
  feeDiffers,
  fullDay,
  itemExpected,
  itemLeft,
  itemSverka,
  itemTransfer,
  kilograms,
  money,
  oursSub,
  panelReason,
  reasonValues,
  resolverName,
  shortDay,
  signed,
  sortReasons,
  tariffExtra,
  transferTime,
} from './reconView';

const NBSP = '\u00a0';

const day = (patch: Partial<RemittanceDay> = {}): RemittanceDay => ({
  day: '2027-01-13', state: 'MATCHED', orders: 16, diffCount: 0, resolvedCount: 0, matchedCount: 16, pendingCount: 0,
  collected: 3_303_000, elchiFee: 504_000, refusalFee: 80_000, elchiTotal: 2_719_000, systemTotal: 2_719_000, openDiff: 0,
  transferAt: null, systemCollected: null, systemElchiFee: null, systemRefusalFee: 80_000, notIncludedCount: 0, notIncludedCollected: null,
  notIncludedElchiFee: null, notIncludedExpected: 0, partialCount: 0, partialRemaining: 0, lateCount: 0, lateAmount: 0, releasedCount: 0,
  ...patch,
});

const awaitingDay = (patch: Partial<AwaitingDay> = {}): AwaitingDay => ({
  day: '2027-01-14', finishedOn: '2027-01-13', orders: 11, delivered: 8, refused: 3,
  collected: 2_279_000, elchiFee: 320_000, refusalFee: 60_000, expectedTotal: 1_899_000, missed: false, lateCount: 0, lateAmount: 0,
  ...patch,
});

const item = (patch: Partial<RemittanceItem> = {}): RemittanceItem => ({
  id: '1', orderId: '1049', orderNumber: 'L-1049', shipmentId: 'E-1049', elchiStatus: 'paid', kind: 'DELIVERED',
  collectedFromCustomer: 292_000, elchiFee: 40_000, marketPaidAmount: 252_000, refusalFee: null, expectedAmount: 252_000,
  diff: 0, matchState: 'MATCHED', state: 'MATCHED', receivedAt: '2027-01-13T11:05:00.000Z', resolution: null,
  productName: null, deliveryMode: null, finishedAt: null, systemCollected: null, systemElchiFee: null, systemRefusalFee: null,
  weightGrams: null, lateDays: null,
  ...patch,
});

const checkItem = (patch: Partial<ElchiCheckItem> = {}): ElchiCheckItem => ({
  id: '9', runId: '41', orderId: '1081', orderNumber: 'L-1081', shipmentId: 'E-59081', productName: null, state: 'DIFF', reasons: [],
  orderStatus: 'DELIVERED', elchiStatus: 'sold', codAmount: 210_000, elchiCollected: null, elchiFee: null, elchiMarketPaid: null,
  elchiExtraCost: null, recordedCollected: null, recordedFee: null, recordedMarketPaid: null, recordedRefusalFee: null,
  error: null, resolution: null, checkedAt: '2027-01-14T05:00:00.000Z',
  ...patch,
});

describe('summa va sana yozuvi (moliya-sverka)', () => {
  it('manfiy — tipografik minus, farq — ishora bilan, guruhlar orasida NBSP', () => {
    expect(money(2_719_000)).toBe(`2${NBSP}719${NBSP}000`);
    expect(money(-20_000)).toBe(`−20${NBSP}000`);
    expect(signed(4_000)).toBe(`+4${NBSP}000`);
    expect(signed(-4_000)).toBe(`−4${NBSP}000`);
    expect(signed(0)).toBe('0');
  });

  it('«13.01» va «13.01.2027»', () => {
    expect(shortDay('2027-01-13')).toBe('13.01');
    expect(fullDay('2027-01-13')).toBe('13.01.2027');
  });
});

describe('kunlar ustuni', () => {
  it('o‘tkazma va kutilayotgan kunlar birlashadi, yangisi birinchi; bir kun — bir qator', () => {
    const entries = dayEntries([day({ day: '2027-01-12' }), day({ day: '2027-01-13' })], [awaitingDay(), awaitingDay({ day: '2027-01-13' })]);
    expect(entries.map((entry) => [entry.day, entry.kind])).toEqual([
      ['2027-01-14', 'awaiting'],
      ['2027-01-13', 'remittance'],
      ['2027-01-12', 'remittance'],
    ]);
    expect(defaultDay(entries)).toBe('2027-01-13');
    expect(defaultDay(dayEntries([], [awaitingDay()]))).toBe('2027-01-14');
    expect(defaultDay([])).toBeNull();
  });

  it('holat tartibi: kechikkan > farq bor > qisman > kutilmoqda > hal qilindi > mos', () => {
    const chip = (patch: Partial<RemittanceDay>) => dayChip({ kind: 'remittance', day: '2027-01-13', data: day(patch) });
    expect(chip({ lateCount: 2, diffCount: 1, partialCount: 1 })).toBe('late');
    expect(chip({ diffCount: 1, partialCount: 1, state: 'DIFF' })).toBe('diff');
    expect(chip({ partialCount: 1, pendingCount: 1 })).toBe('partial');
    expect(chip({ pendingCount: 1, resolvedCount: 1 })).toBe('pending');
    expect(chip({ resolvedCount: 1 })).toBe('resolved');
    expect(chip({})).toBe('matched');
    expect(dayChip({ kind: 'awaiting', day: '2027-01-14', data: awaitingDay() })).toBe('awaiting');
    expect(dayChip({ kind: 'awaiting', day: '2027-01-15', data: awaitingDay({ missed: true }) })).toBe('missed');
  });

  it('sarlavha sababi: farq to‘liq Elchi haqidan bo‘lsa — «ortiqcha haq», aks holda kam yoki ko‘p', () => {
    expect(panelReason(day({ openDiff: -4_000, elchiFee: 504_000, systemElchiFee: 500_000 }))).toBe('fee');
    expect(panelReason(day({ openDiff: -4_000, elchiFee: 504_000 }))).toBe('less');
    expect(panelReason(day({ openDiff: 6_000 }))).toBe('more');
  });

  it('o‘tkazma vaqti: taklif `transferAt`, bo‘lmasa posilkalardagi eng kech `receivedAt`', () => {
    expect(transferTime(day({ transferAt: '2027-01-13T11:05:00.000Z' }), [])).toBe('2027-01-13T11:05:00.000Z');
    expect(transferTime(day(), [item({ receivedAt: '2027-01-13T09:00:00.000Z' }), item({ receivedAt: '2027-01-13T11:20:00.000Z' })])).toBe('2027-01-13T11:20:00.000Z');
    expect(transferTime(day(), [])).toBeNull();
  });

  it('QA 12-16: o‘tkazmaga kirmagan posilka — `receivedAt`, `elchiStatus` null bo‘lsa vaqt va holat bo‘sh («—»), yiqilmaydi', () => {
    const awaiting = item({
      id: 'awaiting-1110', elchiStatus: null, receivedAt: null, marketPaidAmount: null, diff: null, matchState: 'PENDING', state: 'PENDING',
    });
    expect(transferTime(day(), [awaiting])).toBeNull();
    expect(transferTime(day(), [awaiting, item({ receivedAt: '2027-01-13T11:20:00.000Z' })])).toBe('2027-01-13T11:20:00.000Z');
    expect(elchiStatusKey(awaiting.elchiStatus)).toBeNull();
    expect(itemTransfer(awaiting)).toBeNull();
    expect(itemSverka(awaiting)).toBe('pending');
  });
});

describe('posilka qatori', () => {
  it('holat: kechikkan > hal qilindi > mos > kutilmoqda > qisman > farq', () => {
    expect(itemSverka(item({ state: 'DIFF', matchState: 'PARTIAL', lateDays: 3 }))).toBe('late');
    expect(itemSverka(item({ state: 'RESOLVED', matchState: 'MISMATCH' }))).toBe('resolved');
    expect(itemSverka(item())).toBe('matched');
    expect(itemSverka(item({ state: 'PENDING', matchState: 'PENDING' }))).toBe('pending');
    expect(itemSverka(item({ state: 'DIFF', matchState: 'PARTIAL' }))).toBe('partial');
    expect(itemSverka(item({ state: 'DIFF', matchState: 'MISMATCH' }))).toBe('diff');
  });

  it('o‘tkazma ustuni: rad etilgan — manfiy rad to‘lovi; qisman qoldiq', () => {
    const refused = item({ kind: 'REFUSED', collectedFromCustomer: 0, elchiFee: null, marketPaidAmount: null, refusalFee: 20_000, expectedAmount: 20_000 });
    expect(itemTransfer(refused)).toBe(-20_000);
    expect(itemExpected(refused)).toBe(-20_000);
    expect(itemTransfer(item({ marketPaidAmount: 248_000 }))).toBe(248_000);
    expect(itemExpected(item({ expectedAmount: null }))).toBeNull();
    expect(itemLeft(item({ marketPaidAmount: 123_000, expectedAmount: 252_000 }))).toBe(129_000);
    expect(itemLeft(item({ marketPaidAmount: 260_000 }))).toBe(0);
  });

  it('Elchi haqi farqi — faqat tizim haqi (taklif) kelganda', () => {
    expect(feeDiffers(item({ elchiFee: 44_000, systemElchiFee: 40_000 }))).toBe(true);
    expect(feeDiffers(item({ elchiFee: 40_000, systemElchiFee: 40_000 }))).toBe(false);
    expect(feeDiffers(item({ elchiFee: 44_000 }))).toBe(false);
  });

  it('kim yopgani: `byName`, o‘zi bo‘lsa o‘z ismi, aks holda null', () => {
    const me = { id: 'U-6', name: 'Gulnora Saidova' };
    expect(resolverName({ by: 'U-1', byName: 'Gulnora S.' }, me)).toBe('Gulnora S.');
    expect(resolverName({ by: 'U-6' }, me)).toBe('Gulnora Saidova');
    expect(resolverName({ by: 'U-1' }, me)).toBeNull();
    expect(resolverName({ by: 'U-1' }, null)).toBeNull();
  });
});

describe('Elchi bilan tekshiruv farqlari', () => {
  it('sabablar dizayn tartibida', () => {
    expect(sortReasons(['REFUSAL_FEE', 'STATUS', 'NO_REMITTANCE', 'FEE'])).toEqual(['STATUS', 'NO_REMITTANCE', 'FEE', 'REFUSAL_FEE']);
  });

  it('Elchi holati kaliti', () => {
    expect(elchiStatusKey('on the road')).toBe('on_the_road');
    expect(elchiStatusKey('Cancelled (sent)')).toBe('cancelled_sent');
    expect(elchiStatusKey('  ')).toBeNull();
    expect(elchiStatusKey(null)).toBeNull();
  });

  it('«Bizda» va «Elchi’da» pastki yozuvlari', () => {
    const refusal = checkItem({ reasons: ['REFUSAL_FEE'], orderStatus: 'RETURNING', elchiStatus: 'cancelled', elchiExtraCost: 20_000 });
    expect(oursSub(refusal)).toEqual({ key: 'frc.side.refusalNone' });
    expect(elchiSub(refusal)).toEqual({ key: 'frc.side.refusal', amount: 20_000 });
    expect(reasonValues(refusal, 'REFUSAL_FEE')).toEqual({ elchi: 20_000, ours: null });

    const extra = checkItem({ reasons: ['EXTRA_COST'], elchiExtraCost: 15_000 });
    expect(oursSub(extra)).toEqual({ key: 'frc.side.transferNone' });
    expect(elchiSub(extra)).toEqual({ key: 'frc.side.extra', amount: 15_000 });
    expect(reasonValues(extra, 'EXTRA_COST')).toBeNull();

    const noRecord = checkItem({ reasons: ['NO_REMITTANCE', 'STATUS'], elchiStatus: 'paid', elchiMarketPaid: 170_000 });
    expect(oursSub(noRecord)).toEqual({ key: 'frc.side.noRecord' });
    expect(elchiSub(noRecord)).toEqual({ key: 'frc.side.paid', amount: 170_000 });

    const failed = checkItem({ state: 'FAILED', elchiStatus: null, error: 'timeout' });
    expect(oursSub(failed)).toBeNull();
    expect(elchiSub(failed)).toEqual({ key: 'frc.side.noAnswer' });
  });
});

describe('tarif izohi', () => {
  const tariff = { center: 40_000, door: 60_000, baseWeightGrams: 3_000, perExtraKg: 4_000, refusalFee: 20_000 };

  it('har boshlangan ortiqcha kg uchun qo‘shimcha haq', () => {
    expect(tariffExtra(tariff, 300)).toBe(0);
    expect(tariffExtra(tariff, 3_000)).toBe(0);
    expect(tariffExtra(tariff, 3_001)).toBe(4_000);
    expect(tariffExtra(tariff, 5_200)).toBe(12_000);
    expect(tariffExtra({ ...tariff, perExtraKg: null }, 5_200)).toBeNull();
  });

  it('kg — bitta kasr bilan', () => {
    expect(kilograms(300)).toBe('0.3');
    expect(kilograms(3_000)).toBe('3');
    expect(kilograms(1_250)).toBe('1.3');
  });
});
