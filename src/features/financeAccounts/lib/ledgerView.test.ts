import { describe, expect, it } from 'vitest';
import type { BalanceCheck, TrailEntry } from '../model/accountTypes';
import {
  accountFormula,
  ageFromAwaiting,
  bucketFormula,
  bucketSums,
  checkDay,
  duplicateLines,
  entryBucket,
  entryKind,
  entryView,
  money,
  signedMoney,
  trailRows,
  trailSummary,
  typeCheckDiff,
} from './ledgerView';

/** Raqam ichidagi bo'shliq — bo'linmas (qator raqam o'rtasida uzilmaydi), amallar orasida — oddiy. */
const nb = (text: string) => text.replace(/(\d) (?=\d)/g, '$1\u00a0');

describe('ledgerView — yozuv holati', () => {
  it('teskari qilingan asl yozuv oldingi holati bilan, ko\'zgu — «Teskari yozildi»', () => {
    expect(entryView({ state: 'HOLD', stateBeforeReversal: null, reversesEntryId: null })).toBe('HOLD');
    expect(entryView({ state: 'AVAILABLE', stateBeforeReversal: null, reversesEntryId: null })).toBe('AVAILABLE');
    expect(entryView({ state: 'REVERSED', stateBeforeReversal: 'AVAILABLE', reversesEntryId: null })).toBe('AVAILABLE');
    expect(entryView({ state: 'REVERSED', stateBeforeReversal: 'AVAILABLE', reversesEntryId: '35' })).toBe('REVERSED');
    expect(entryBucket({ state: 'REVERSED', stateBeforeReversal: 'AVAILABLE', reversesEntryId: '35' })).toBe('AVAILABLE');
    expect(entryBucket({ state: 'REVERSED', stateBeforeReversal: null, reversesEntryId: null })).toBe('HOLD');
  });

  it('TC6 / MOL-1: qoldiq = yozuvlar yig\'indisi — Davron E. (dizayn): −65 000 mavjud + 130 000 ushlab turilgan', () => {
    const entries = [
      { amount: -65000, state: 'REVERSED' as const, stateBeforeReversal: 'AVAILABLE' as const, reversesEntryId: 'e-1' },
      { amount: 65000, state: 'HOLD' as const, stateBeforeReversal: null, reversesEntryId: null },
      { amount: 65000, state: 'HOLD' as const, stateBeforeReversal: null, reversesEntryId: null },
      { amount: -260000, state: 'AVAILABLE' as const, stateBeforeReversal: null, reversesEntryId: null },
      { amount: 65000, state: 'AVAILABLE' as const, stateBeforeReversal: null, reversesEntryId: null },
      { amount: 65000, state: 'REVERSED' as const, stateBeforeReversal: 'AVAILABLE' as const, reversesEntryId: null },
      { amount: 65000, state: 'AVAILABLE' as const, stateBeforeReversal: null, reversesEntryId: null },
      { amount: 65000, state: 'AVAILABLE' as const, stateBeforeReversal: null, reversesEntryId: null },
    ];
    expect(bucketSums(entries)).toEqual({ hold: 130000, available: -65000, total: 65000 });
  });

  it('formula — dizayn matni bilan bir xil', () => {
    const formula = accountFormula([
      { bucket: 'AVAILABLE', amount: 65000, count: 4 },
      { bucket: 'AVAILABLE', amount: -65000, count: 1 },
      { bucket: 'AVAILABLE', amount: -260000, count: 1 },
      { bucket: 'HOLD', amount: 65000, count: 2 },
    ]);
    expect(formula.text).toBe(nb('4 × 65 000 − 260 000 − 65 000 + 2 × 65 000'));
    expect(formula).toMatchObject({ available: -65000, hold: 130000, total: 65000 });

    const wholesaler = [
      { bucket: 'HOLD' as const, amount: 140000, count: 16 },
      { bucket: 'HOLD' as const, amount: 60000, count: 3 },
      { bucket: 'AVAILABLE' as const, amount: 60000, count: 43 },
      { bucket: 'AVAILABLE' as const, amount: 140000, count: 126 },
      { bucket: 'AVAILABLE' as const, amount: -140000, count: 1 },
    ];
    expect(bucketFormula(wholesaler, 'HOLD')).toEqual({ text: nb('16 × 140 000 + 3 × 60 000'), total: 2420000 });
    expect(bucketFormula(wholesaler, 'AVAILABLE')).toEqual({ text: nb('126 × 140 000 + 43 × 60 000 − 140 000'), total: 20080000 });
    expect(bucketFormula([], 'HOLD')).toBeNull();
    expect(accountFormula([{ bucket: 'HOLD', amount: 65000, count: 1 }]).text).toBe(nb('65 000'));
  });

  it('pul formati: tipografik minus va belgi', () => {
    expect(money(-65000)).toBe(nb('−65 000'));
    expect(signedMoney(65000)).toBe(nb('+65 000'));
    expect(signedMoney(-260000)).toBe(nb('−260 000'));
  });
});

const check = (accounts: BalanceCheck['details']['accounts']): BalanceCheck => ({
  id: '1', startedAt: '2027-01-13T22:00:00.000Z', finishedAt: null, ok: false, diffAbsTotal: 12000,
  details: { accounts, unbalancedJournals: [], grossMismatch: [], openRemittances: [] },
});

describe('ledgerView — kechki tekshiruv', () => {
  it('TC1: farq hisob turi bo\'yicha (kesh − yozuvlar)', () => {
    const result = check([
      { accountId: '3', type: 'CALL_CENTER', ownerId: 'platform', hold: 228000, holdSum: 228000, available: 2028000, availableSum: 2016000, reversedSum: 0 },
      { accountId: '1', type: 'WHOLESALER', ownerId: 'w', hold: 10, holdSum: 10, available: 5, availableSum: 5, reversedSum: 0 },
    ]);
    expect(typeCheckDiff(result, 'CALL_CENTER')).toBe(12000);
    expect(typeCheckDiff(result, 'WHOLESALER')).toBe(0);
    expect(typeCheckDiff(null, 'CALL_CENTER')).toBe(0);
  });

  it('03:00 dagi tekshiruv — oldingi kun «kechasi»', () => {
    expect(checkDay('2027-01-13T22:10:00.000Z')).toEqual({ day: '2027-01-13', night: true });
    expect(checkDay('2027-01-14T09:10:00.000Z')).toEqual({ day: '2027-01-14', night: false });
  });
});

const trail = (overrides: Partial<TrailEntry>): TrailEntry => ({
  id: 'x', journalKind: 'ORDER_DELIVERED', account: 'WHOLESALER', ownerName: 'Namuna Savdo MChJ', streamCode: null, lineKind: 'WHOLESALER_BASE',
  amount: 140000, state: 'AVAILABLE', stateBeforeReversal: null, reversesEntryId: null, createdAt: '2027-01-12T06:30:00.000Z',
  availableAt: '2027-01-13T11:05:00.000Z', reversedAt: null, ...overrides,
});

describe('ledgerView — pul izi', () => {
  it('sotuvchi haqi va ustama ulushi bitta qatorda, Elchi ushlab qolgani jadvalga kirmaydi', () => {
    const { rows, kept } = trailRows([
      trail({ id: '1' }),
      trail({ id: '2', account: 'AFFILIATE', ownerName: 'Jasur T.', lineKind: 'AFFILIATE_FEE', amount: 65000 }),
      trail({ id: '3', account: 'AFFILIATE', ownerName: 'Jasur T.', lineKind: 'AFFILIATE_MARKUP', amount: 21250 }),
      trail({ id: '4', account: 'ELCHI', ownerName: null, journalKind: 'ELCHI_SETTLEMENT', lineKind: 'ELCHI_KEPT', amount: -10000 }),
    ]);
    expect(rows.map((row) => [row.account, row.amount])).toEqual([['WHOLESALER', 140000], ['AFFILIATE', 86250]]);
    expect(rows[1].parts).toEqual([65000, 21250]);
    expect(kept).toHaveLength(1);
    expect(trailSummary(rows)).toEqual({ kind: 'available', done: 2, total: 2 });
  });

  it('TC5: qaytarilgan — asl yozuvlar «Mavjud», teskarilari keyin', () => {
    const { rows } = trailRows([
      trail({ id: '1', state: 'REVERSED', stateBeforeReversal: 'AVAILABLE' }),
      trail({ id: '2', journalKind: 'ORDER_REVERSAL', amount: -140000, state: 'REVERSED', stateBeforeReversal: 'AVAILABLE', reversesEntryId: '1', createdAt: '2027-01-14T06:42:00.000Z' }),
    ]);
    expect(rows.map((row) => [row.mirror, row.view, row.amount])).toEqual([[false, 'AVAILABLE', 140000], [true, 'REVERSED', -140000]]);
    expect(rows[1].reversedAt).toBe('2027-01-14T06:42:00.000Z');
    expect(trailSummary(rows).kind).toBe('reversed');
  });

  it('MOL-2: takroriy asl yozuv sanaladi, teskari yozuv takror emas', () => {
    expect(duplicateLines([trail({ id: '1' }), trail({ id: '2', journalKind: 'ORDER_REVERSAL', reversesEntryId: '1', amount: -140000 })])).toBe(0);
    expect(duplicateLines([trail({ id: '1' }), trail({ id: '2' })])).toBe(1);
  });

  it('yozuv turi', () => {
    expect(entryKind({ journalKind: 'ORDER_REVERSAL', lineKind: 'AFFILIATE_FEE', reversesEntryId: '1' })).toBe('returned');
    expect(entryKind({ journalKind: 'WITHDRAWAL_PAID', lineKind: 'WITHDRAWAL', reversesEntryId: null })).toBe('withdrawal');
    expect(entryKind({ journalKind: 'ORDER_REFUSED', lineKind: 'REFUSAL_FEE', reversesEntryId: null })).toBe('refused');
    expect(entryKind({ journalKind: 'ELCHI_SETTLEMENT', lineKind: 'ELCHI_KEPT', reversesEntryId: null })).toBe('kept');
    expect(entryKind({ journalKind: 'ORDER_DELIVERED', lineKind: 'AFFILIATE_MARKUP', reversesEntryId: null })).toBe('markup');
    expect(entryKind({ journalKind: 'ORDER_DELIVERED', lineKind: 'AFFILIATE_FEE', reversesEntryId: null })).toBe('delivered');
  });
});

describe('ledgerView — Elchi yoshi bo\'yicha (haqiqiy kutilayotgan kunlardan)', () => {
  it('kecha yakunlangani — 1-qator, eskisi — «2 kun va ko\'p» ga yig\'iladi', () => {
    const rows = ageFromAwaiting([
      { day: '2027-01-14', finishedOn: '2027-01-13', missed: false, orders: 11, delivered: 8, refused: 3, collected: 2279000, elchiFee: 320000, refusalFee: 60000, expectedTotal: 1899000, lateCount: 0, lateAmount: 0 },
      { day: '2027-01-12', finishedOn: '2027-01-11', missed: true, orders: 1, delivered: 1, refused: 0, collected: 292000, elchiFee: 40000, refusalFee: 0, expectedTotal: 252000, lateCount: 1, lateAmount: 252000 },
    ], '2027-01-14');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ bucket: 1, finishedOn: '2027-01-13', expected: 1899000 });
    expect(rows[1]).toMatchObject({ bucket: 2, delivered: 1, expected: 252000 });
    expect(ageFromAwaiting(null, '2027-01-14')).toEqual([{ bucket: 2, finishedOn: '2027-01-12', delivered: 0, refused: 0, collected: 0, elchiFee: 0, refusalFee: 0, expected: 0 }]);
  });
});
