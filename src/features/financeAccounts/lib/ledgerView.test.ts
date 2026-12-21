import { describe, expect, it } from 'vitest';
import type { AccountDiff, BalanceCheck, TrailEntry } from '../model/accountTypes';
import {
  checkDay,
  diffTypes,
  duplicateLines,
  entryKind,
  entryView,
  isOwnerId,
  money,
  parseRefKey,
  refKey,
  signedMoney,
  stateBefore,
  stateSums,
  trailRows,
  trailSummary,
  trailView,
  typeCheckDiff,
} from './ledgerView';

/** Raqam ichidagi bo'shliq — bo'linmas (qator raqam o'rtasida uzilmaydi), amallar orasida — oddiy. */
const nb = (text: string) => text.replace(/(\d) (?=\d)/g, '$1\u00a0');

describe('ledgerView — yozuv holati (BE-62 `FinanceAccountEntryDto`)', () => {
  it('ro\'yxatda backend holati: asl va ko\'zgu teskari yozuv — ikkalasi «Teskari»', () => {
    expect(entryView({ state: 'HOLD' })).toBe('HOLD');
    expect(entryView({ state: 'AVAILABLE' })).toBe('AVAILABLE');
    expect(entryView({ state: 'REVERSED' })).toBe('REVERSED');
  });

  it('teskari qilingan asl yozuvning oldingi holati — `availableAt` dan', () => {
    expect(stateBefore({ availableAt: '2027-01-13T11:05:00.000Z' })).toBe('AVAILABLE');
    expect(stateBefore({ availableAt: null })).toBe('HOLD');
  });

  it('TC6 / MOL-1: Davron E. (dizayn) — mavjud −65 000, ushlab turilgan 130 000, teskari juftlik 0', () => {
    const sums = stateSums([
      { amount: 65000, state: 'REVERSED' },
      { amount: -65000, state: 'REVERSED' },
      { amount: 65000, state: 'HOLD' },
      { amount: 65000, state: 'HOLD' },
      { amount: -260000, state: 'AVAILABLE' },
      { amount: 65000, state: 'AVAILABLE' },
      { amount: 65000, state: 'AVAILABLE' },
      { amount: 65000, state: 'AVAILABLE' },
    ]);
    expect(sums).toEqual({ HOLD: 130000, AVAILABLE: -65000, REVERSED: 0, total: 65000 });
  });

  it('pul formati: tipografik minus va belgi', () => {
    expect(money(-65000)).toBe(nb('−65 000'));
    expect(signedMoney(65000)).toBe(nb('+65 000'));
    expect(signedMoney(-260000)).toBe(nb('−260 000'));
  });
});

describe('ledgerView — hisob manzili (`?hisob=`)', () => {
  it('tizim hisobi «-», optovik/sotuvchi — raqam; noto\'g\'ri juftlik — null (backend 400)', () => {
    expect(refKey({ type: 'ELCHI', ownerId: null })).toBe('ELCHI:-');
    expect(refKey({ type: 'AFFILIATE', ownerId: '21' })).toBe('AFFILIATE:21');
    expect(parseRefKey('AFFILIATE:21')).toEqual({ type: 'AFFILIATE', ownerId: '21' });
    expect(parseRefKey('CALL_CENTER:-')).toEqual({ type: 'CALL_CENTER', ownerId: null });
    expect(parseRefKey('CALL_CENTER')).toEqual({ type: 'CALL_CENTER', ownerId: null });
    expect(parseRefKey('AFFILIATE:-')).toBeNull();
    expect(parseRefKey('AFFILIATE:abc')).toBeNull();
    expect(parseRefKey('ELCHI:5')).toBeNull();
    expect(parseRefKey('SELLER:5')).toBeNull();
    expect(parseRefKey(null)).toBeNull();
  });

  it('ega ID si: 1–19 raqam (mock foydalanuvchisi «U-0103» ham)', () => {
    expect(isOwnerId('42')).toBe(true);
    expect(isOwnerId('1'.repeat(20))).toBe(false);
    expect(isOwnerId('U-0103')).toBe(true);
    expect(isOwnerId('Kamola')).toBe(false);
  });
});

const diffRow = (patch: Partial<AccountDiff>): AccountDiff => ({
  accountId: '2', type: 'CALL_CENTER', ownerId: null, hold: 228000, holdSum: 228000, available: 2028000, availableSum: 2016000, reversedSum: 0, diff: 12000, ...patch,
});

const check = (accountDiffs: AccountDiff[]): BalanceCheck => ({
  id: '1', startedAt: '2027-01-13T22:10:00.000Z', finishedAt: '2027-01-13T22:10:42.000Z', ok: accountDiffs.length === 0,
  diffAbsTotal: accountDiffs.reduce((total, row) => total + row.diff, 0), stale: false, accountDiffCount: accountDiffs.length, accountDiffs,
  unbalancedJournalCount: 0, grossMismatchCount: 0, openRemittanceCount: 0,
});

describe('ledgerView — kechki tekshiruv (`check.accountDiffs`)', () => {
  it('TC1: farq hisob turi bo\'yicha (kesh − yozuvlar), ishorasi bilan', () => {
    const result = check([diffRow({}), diffRow({ accountId: '9', type: 'AFFILIATE', ownerId: '21', hold: 0, holdSum: 5000, available: 0, availableSum: 0, diff: 5000 })]);
    expect(typeCheckDiff(result, 'CALL_CENTER')).toBe(12000);
    expect(typeCheckDiff(result, 'AFFILIATE')).toBe(-5000);
    expect(typeCheckDiff(result, 'WHOLESALER')).toBe(0);
    expect(typeCheckDiff(null, 'CALL_CENTER')).toBe(0);
    expect(diffTypes(result, ['AFFILIATE', 'WHOLESALER', 'CALL_CENTER'])).toEqual([{ type: 'AFFILIATE', diff: -5000 }, { type: 'CALL_CENTER', diff: 12000 }]);
  });

  it('ustunlar orasida siljish (ishorali yig\'indi 0) — mutlaq farq', () => {
    expect(typeCheckDiff(check([diffRow({ hold: 10, holdSum: 0, available: 0, availableSum: 10, diff: 20 })]), 'CALL_CENTER')).toBe(20);
  });

  it('03:00 dagi tekshiruv — oldingi kun «kechasi»', () => {
    expect(checkDay('2027-01-13T22:10:00.000Z')).toEqual({ day: '2027-01-13', night: true });
    expect(checkDay('2027-01-14T09:10:00.000Z')).toEqual({ day: '2027-01-14', night: false });
  });
});

const trail = (overrides: Partial<TrailEntry>): TrailEntry => ({
  id: 'x', journalKind: 'ORDER_DELIVERED', account: 'WHOLESALER', ownerId: '1', ownerName: null, streamCode: null, lineKind: 'WHOLESALER_BASE',
  amount: 140000, state: 'AVAILABLE', reversesEntryId: null, createdAt: '2027-01-12T06:30:00.000Z',
  availableAt: '2027-01-13T11:05:00.000Z', reversedAt: null, ...overrides,
});

describe('ledgerView — pul izi', () => {
  it('sotuvchi haqi va ustama ulushi bitta qatorda, Elchi ushlab qolgani jadvalga kirmaydi', () => {
    const { rows, kept } = trailRows([
      trail({ id: '1' }),
      trail({ id: '2', account: 'AFFILIATE', ownerId: '21', lineKind: 'AFFILIATE_FEE', amount: 65000 }),
      trail({ id: '3', account: 'AFFILIATE', ownerId: '21', lineKind: 'AFFILIATE_MARKUP', amount: 21250 }),
      trail({ id: '4', account: 'ELCHI', ownerId: null, journalKind: 'ELCHI_SETTLEMENT', lineKind: 'ELCHI_KEPT', amount: -10000 }),
    ]);
    expect(rows.map((row) => [row.account, row.amount])).toEqual([['WHOLESALER', 140000], ['AFFILIATE', 86250]]);
    expect(rows[1].parts).toEqual([65000, 21250]);
    expect(kept).toHaveLength(1);
    expect(trailSummary(rows)).toEqual({ kind: 'available', done: 2, total: 2 });
  });

  it('TC5: qaytarilgan — asl yozuv oldingi holati («Mavjud»), ko\'zgu «Teskari» keyin', () => {
    expect(trailView({ state: 'REVERSED', reversesEntryId: null, availableAt: '2027-01-13T11:05:00.000Z' })).toBe('AVAILABLE');
    expect(trailView({ state: 'REVERSED', reversesEntryId: null, availableAt: null })).toBe('HOLD');
    const { rows } = trailRows([
      trail({ id: '1', state: 'REVERSED' }),
      trail({ id: '2', journalKind: 'ORDER_REVERSAL', amount: -140000, state: 'REVERSED', reversesEntryId: '1', availableAt: null, createdAt: '2027-01-14T06:42:00.000Z' }),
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
    expect(entryKind({ journalKind: 'ELCHI_SETTLEMENT', lineKind: 'DELIVERY_ROUNDING', reversesEntryId: null })).toBe('rounding');
    expect(entryKind({ journalKind: 'ORDER_DELIVERED', lineKind: 'AFFILIATE_MARKUP', reversesEntryId: null })).toBe('markup');
    expect(entryKind({ journalKind: 'ORDER_DELIVERED', lineKind: 'AFFILIATE_FEE', reversesEntryId: null })).toBe('delivered');
    expect(entryKind({ journalKind: 'WHOLESALER_PAID', lineKind: 'WHOLESALER_PAYOUT', reversesEntryId: null })).toBe('payout');
  });
});
