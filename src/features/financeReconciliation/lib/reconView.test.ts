import { describe, expect, it } from 'vitest';
import type { AwaitingDay, ElchiCheckItem, RemittanceDay, RemittanceItem } from '../model/reconciliationTypes';
import {
  allOpenLate,
  dayChip,
  dayTotals,
  dayEntries,
  defaultDay,
  elchiStatusKey,
  elchiSub,
  feeDiffers,
  fullDay,
  itemCollected,
  itemExpected,
  itemFee,
  itemLeft,
  ITEMS_PAGE,
  itemSverka,
  itemTransfer,
  kilograms,
  lateCoversOpen,
  lateWarning,
  minusFormula,
  money,
  moneyOrDash,
  nextItemsPage,
  openDiffFormula,
  oursSub,
  panelKind,
  panelReason,
  reasonValues,
  resolverName,
  shortDay,
  signed,
  sortReasons,
  tariffExtra,
  transferTime,
  waitingFormula,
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

/**
 * QA 12-16 (BE-25 14-tur): aralash kun — o'tkazmaga kirmagan posilka (a), MISMATCH (b), kechikkan qisman (c).
 * Raqamlar mock `mixed` ssenariysi (src/mocks/fixtures/financeReconciliation.ts → mixedDay) bilan bir xil.
 */
const mixed = (patch: Partial<RemittanceDay> = {}): RemittanceDay => ({
  day: '2027-01-13', state: 'DIFF', transferAt: '2027-01-13T11:10:00.000Z', orders: 7, diffCount: 1, resolvedCount: 0, matchedCount: 4, pendingCount: 1,
  collected: 1_316_000, elchiFee: 224_000, refusalFee: 20_000, elchiTotal: 992_000, systemTotal: 1_328_000, openDiff: -4_000,
  systemCollected: 1_316_000, systemElchiFee: 220_000, systemRefusalFee: 20_000,
  notIncludedCount: 1, notIncludedCollected: 292_000, notIncludedElchiFee: 40_000, notIncludedExpected: 252_000,
  partialCount: 1, partialRemaining: 332_000, lateCount: 1, lateAmount: 80_000, releasedCount: 3,
  ...patch,
});
const entryOf = (data: RemittanceDay) => ({ kind: 'remittance' as const, day: data.day, data });
const adds = (cells: ReadonlyArray<number | null>) => (cells[0] ?? 0) - (cells[1] ?? 0) - (cells[2] ?? 0) === cells[3];

describe('QA 12-16: aralash kun (kechikkan + farq yoki kechikmagan posilka)', () => {
  it('hamma ochiq posilka kechikkan — panel faqat ogohlantirish, «Qisman»/«Kutilmoqda» tablari yashirin', () => {
    const late = mixed({ diffCount: 0, openDiff: 0, partialCount: 1, pendingCount: 1, lateCount: 2 });
    expect(allOpenLate(late)).toBe(true);
    expect(lateCoversOpen(late)).toBe(true);
    expect(panelKind(entryOf(late))).toBe('late');
    expect(lateWarning(entryOf(late))).toBe(false);
  });

  it('farq bor + kechikkan — kun paneli (farq) va ogohlantirish birga; kechikmagan bor — tablar ko‘rinadi', () => {
    const day = mixed();
    expect(dayChip(entryOf(day))).toBe('late'); // kunlar ustunida — «Kechikkan»
    expect(panelKind(entryOf(day))).toBe('diff');
    expect(lateWarning(entryOf(day))).toBe(true);
    expect(lateCoversOpen(day)).toBe(false); // 1 + 1 ≠ 1
  });

  it('farq bor, ochiqlarning hammasi kechikkan — panel farq bilan, tablar yashirin', () => {
    const day = mixed({ partialCount: 1, pendingCount: 1, lateCount: 2 });
    expect(panelKind(entryOf(day))).toBe('diff');
    expect(lateWarning(entryOf(day))).toBe(true);
    expect(lateCoversOpen(day)).toBe(true);
  });

  it('farqsiz aralash kun — qisman/kutilmoqda paneli va ogohlantirish', () => {
    const day = mixed({ diffCount: 0, openDiff: 0, partialCount: 1, pendingCount: 1, lateCount: 1 });
    expect(panelKind(entryOf(day))).toBe('partial');
    expect(lateWarning(entryOf(day))).toBe(true);
    expect(panelKind(entryOf(mixed({ diffCount: 0, partialCount: 0, pendingCount: 2, lateCount: 1 })))).toBe('pending');
  });

  it('kechikkan yo‘q — ogohlantirish yo‘q, holat o‘zgarmaydi', () => {
    const day = mixed({ lateCount: 0, lateAmount: 0 });
    expect(panelKind(entryOf(day))).toBe('diff');
    expect(lateWarning(entryOf(day))).toBe(false);
    expect(lateCoversOpen(day)).toBe(false);
  });
});

describe('QA 12-16: «Kun jami» (TC3) — o‘tkazmaga kirmaganlar alohida', () => {
  it('Tizim O‘tkazma = systemTotal − notIncludedExpected; har tizim qatori yig‘iladi; Farq = Elchi − o‘tkazmadagi tizim', () => {
    const totals = dayTotals(mixed());
    expect(totals.system).toEqual([1_316_000, 220_000, 20_000, 1_076_000]);
    expect(totals.notIncluded).toEqual({ count: 1, cells: [292_000, 40_000, 0, 252_000] });
    expect(totals.elchi).toEqual([1_316_000, 224_000, 20_000, 992_000]);
    expect(totals.diff).toEqual([0, 4_000, 0, -84_000]);
    expect(adds(totals.system)).toBe(true);
    expect(adds(totals.notIncluded!.cells)).toBe(true);
    expect(totals.system[3]! + totals.notIncluded!.cells[3]!).toBe(1_328_000); // = systemTotal
    // Elchi qatori qisman o'tkazilgan qoldiq (80 000) qadar kam — bu farqqa emas, «Kechikkan» ga tegishli.
    expect(totals.elchi[0]! - totals.elchi[1]! - totals.elchi[2]! - totals.elchi[3]!).toBe(80_000);
    expect(totals.transferPending).toBe(false); // farq bor — qizil
  });

  it('backend integratsiya namunasi (14.01): qisman + kirmagan, farq yo‘q — O‘tkazma farqi «kutilmoqda»', () => {
    const totals = dayTotals(mixed({
      orders: 2, diffCount: 0, matchedCount: 0, pendingCount: 1, collected: 291_000, elchiFee: 40_000, refusalFee: 0, elchiTotal: 123_000,
      systemTotal: 502_000, openDiff: 0, systemCollected: 291_000, systemElchiFee: 40_000, systemRefusalFee: 0,
      notIncludedCount: 1, notIncludedCollected: 291_000, notIncludedElchiFee: 40_000, notIncludedExpected: 251_000, partialCount: 1,
    }));
    expect(totals.system).toEqual([291_000, 40_000, 0, 251_000]);
    expect(totals.notIncluded?.cells).toEqual([291_000, 40_000, 0, 251_000]);
    expect(totals.diff).toEqual([0, 0, 0, -128_000]);
    expect(totals.transferPending).toBe(true);
  });

  it('faqat kirmaganlar kutilmoqda — o‘tkazma farqi yo‘q (kirmaganlar farq emas)', () => {
    const totals = dayTotals(mixed({ diffCount: 0, openDiff: 0, partialCount: 0, pendingCount: 1, elchiFee: 220_000, elchiTotal: 1_076_000 }));
    expect(totals.diff[3]).toBe(0);
    expect(totals.transferPending).toBe(false);
  });

  it('kirmagan posilka yo‘q (notIncludedCount 0) — qator yo‘q, tizim O‘tkazma = systemTotal; fakt yo‘q — «—»', () => {
    const none = mixed({ pendingCount: 0, notIncludedCount: 0, notIncludedCollected: 0, notIncludedElchiFee: 0, notIncludedExpected: 0, systemTotal: 1_076_000 });
    expect(dayTotals(none).notIncluded).toBeNull();
    expect(dayTotals(none).system[3]).toBe(1_076_000);
    const noFact = dayTotals(mixed({ systemCollected: null, notIncludedCollected: null }));
    expect(noFact.system[0]).toBeNull();
    expect(noFact.diff[0]).toBeNull();
    expect(noFact.notIncluded?.cells[0]).toBeNull();
  });
});

describe('QA 12-16: «Ochiq farq» formulasi — faqat MISMATCH qatorlari', () => {
  const mismatch = item({ id: '7100', orderNumber: 'L-1121', elchiFee: 44_000, marketPaidAmount: 248_000, expectedAmount: 252_000, diff: -4_000, matchState: 'MISMATCH', state: 'DIFF' });
  const partial = item({ id: '7099', marketPaidAmount: 90_000, expectedAmount: 170_000, diff: -80_000, matchState: 'PARTIAL', state: 'DIFF' });
  const awaiting = item({ id: 'awaiting-1123', elchiStatus: undefined, collectedFromCustomer: null, elchiFee: null, marketPaidAmount: null, expectedAmount: 252_000, diff: null, matchState: 'PENDING', state: 'PENDING', receivedAt: null, systemCollected: 292_000, systemElchiFee: 40_000 });

  it('formula = openDiff; o‘tkazmaga kirmagan va qisman posilkalar kirmaydi', () => {
    const formula = openDiffFormula(mixed(), [mismatch, partial, awaiting]);
    expect(formula).toEqual({ elchi: 248_000, system: 252_000 });
    expect(formula!.elchi - formula!.system).toBe(mixed().openDiff);
    expect(minusFormula(formula!.elchi, formula!.system)).toBe(`248${NBSP}000 − 252${NBSP}000`);
  });

  it('ro‘yxat to‘liq emas yoki yig‘indi openDiff ga teng emas — formula yo‘q', () => {
    expect(openDiffFormula(mixed({ diffCount: 2 }), [mismatch])).toBeNull();
    expect(openDiffFormula(mixed({ openDiff: -5_000 }), [mismatch])).toBeNull();
    expect(openDiffFormula(mixed(), [])).toBeNull();
  });

  it('rad etilgan farq: Elchi ko‘p ushlagan — manfiylar qavsda', () => {
    const refused = item({ kind: 'REFUSED', collectedFromCustomer: 0, elchiFee: null, marketPaidAmount: null, refusalFee: 25_000, expectedAmount: 20_000, diff: -5_000, matchState: 'MISMATCH', state: 'DIFF' });
    expect(openDiffFormula(mixed({ openDiff: -5_000 }), [refused])).toEqual({ elchi: -25_000, system: -20_000 });
    expect(minusFormula(-25_000, -20_000)).toBe(`−25${NBSP}000 − (−20${NBSP}000)`);
  });

  it('«Keyingi o‘tkazmada» formulasi qoldiqqa teng bo‘lsagina', () => {
    expect(waitingFormula(mixed({ systemTotal: 1_899_000, elchiTotal: 1_600_000 }), 299_000)).toEqual({ system: 1_899_000, elchi: 1_600_000 });
    expect(waitingFormula(mixed({ systemTotal: 1_899_000, elchiTotal: 1_611_000 }), 299_000)).toBeNull();
  });
});

describe('QA 12-16: null summalar va o‘tkazmaga kirmagan qator', () => {
  it('null — «—», 0 emas', () => {
    expect(moneyOrDash(null)).toBe('—');
    expect(moneyOrDash(undefined)).toBe('—');
    expect(moneyOrDash(0)).toBe('0');
    expect(moneyOrDash(-20_000)).toBe(`−20${NBSP}000`);
  });

  it('o‘tkazmaga kirmagan posilka: Yig‘ilgan va Elchi haqi — tizim kutgani; boshqa qatorda null — null', () => {
    const awaiting = item({ id: 'awaiting-1123', collectedFromCustomer: null, elchiFee: null, systemCollected: 292_000, systemElchiFee: 40_000 });
    expect(itemCollected(awaiting)).toBe(292_000);
    expect(itemFee(awaiting)).toBe(40_000);
    const remitted = item({ collectedFromCustomer: null, elchiFee: null, systemCollected: 292_000, systemElchiFee: 40_000 });
    expect(itemCollected(remitted)).toBeNull();
    expect(itemFee(remitted)).toBeNull();
    expect(itemCollected(item())).toBe(292_000);
  });
});

describe('QA 12-16: telefon «Yana 10 ta posilka» — limit 100 dan oshmaydi', () => {
  it('125 posilka: 13 sahifa, har biri `limit` = 10; oxirida tugma yo‘q', () => {
    expect(ITEMS_PAGE).toBeLessThanOrEqual(100);
    const total = 125;
    const pages: Array<{ items: number[]; total: number }> = [];
    let next: number | undefined = 1;
    while (next !== undefined) {
      const start = (next - 1) * ITEMS_PAGE;
      pages.push({ items: Array.from({ length: Math.max(0, Math.min(ITEMS_PAGE, total - start)) }, (_, index) => start + index), total });
      next = nextItemsPage(pages);
    }
    expect(pages).toHaveLength(13);
    expect(pages.flatMap((page) => page.items)).toHaveLength(125);
  });

  it('bo‘sh sahifa yoki jami kamaygan — to‘xtaydi', () => {
    expect(nextItemsPage([])).toBeUndefined();
    expect(nextItemsPage([{ items: [], total: 30 }])).toBeUndefined();
    expect(nextItemsPage([{ items: [1, 2], total: 2 }])).toBeUndefined();
    expect(nextItemsPage([{ items: Array.from({ length: 10 }, (_, index) => index), total: 11 }])).toBe(2);
  });
});
