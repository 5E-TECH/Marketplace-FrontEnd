import { describe, expect, it } from 'vitest';
import { mockLedger, type MockLedger } from './fixtures/financeAccounts';

/**
 * Moliya hisoblari namunasi (FE-42) backend qoidalariga bo'ysunadi: har hisob keshi = yozuvlar yig'indisi (MOL-1),
 * har jurnal yig'indisi 0 (ikki tomonlama yozuv), bitta jurnalda (hisob, asos) takrorlanmaydi (MOL-2), sonlar —
 * dizayn (moliya-hisoblar №221) bilan bir xil.
 */
const NOW = Date.parse('2027-01-14T09:37:00Z'); // 14:37 Toshkent — dizayn lahzasi

const bucket = (entry: MockLedger['entries'][number]) => (entry.state === 'REVERSED' ? entry.stateBeforeReversal ?? 'HOLD' : entry.state);

function sums(ledger: MockLedger, accountId: string) {
  const list = ledger.entries.filter((entry) => entry.accountId === accountId);
  return {
    hold: list.filter((entry) => bucket(entry) === 'HOLD').reduce((total, entry) => total + entry.amount, 0),
    available: list.filter((entry) => bucket(entry) === 'AVAILABLE').reduce((total, entry) => total + entry.amount, 0),
  };
}

const byType = (ledger: MockLedger, type: string) => {
  const ids = ledger.accounts.filter((account) => account.type === type).map((account) => account.id);
  return ids.reduce((total, id) => {
    const balance = ledger.cache.get(id) ?? { hold: 0, available: 0 };
    return { hold: total.hold + balance.hold, available: total.available + balance.available };
  }, { hold: 0, available: 0 });
};

describe('mockLedger — backend qoidalari', () => {
  for (const scenario of [null, 'late'] as const) {
    it(`MOL-1: har hisob keshi = yozuvlar yig'indisi (${scenario ?? 'asosiy'})`, () => {
      const ledger = mockLedger(scenario, NOW);
      for (const account of ledger.accounts) expect(ledger.cache.get(account.id), account.id).toEqual(sums(ledger, account.id));
    });
  }

  it('ikki tomonlama yozuv: har jurnal yig\'indisi 0, hamma yozuvlar yig\'indisi 0', () => {
    const ledger = mockLedger(null, NOW);
    const journals = new Map<string, number>();
    for (const entry of ledger.entries) journals.set(entry.journalId, (journals.get(entry.journalId) ?? 0) + entry.amount);
    for (const [id, total] of journals) expect(total, `jurnal ${id}`).toBe(0);
    expect(ledger.entries.reduce((total, entry) => total + entry.amount, 0)).toBe(0);
  });

  it('MOL-2: bitta jurnalda (hisob, asos) takrorlanmaydi; takroriy webhook yozuv qo\'shmaydi', () => {
    const ledger = mockLedger(null, NOW);
    const keys = ledger.entries.map((entry) => `${entry.journalId}:${entry.accountId}:${entry.lineKind}`);
    expect(new Set(keys).size).toBe(keys.length);
    const duplicated = ledger.orders.find((order) => order.duplicateAt);
    expect(duplicated?.number).toBe('L-1157');
    const lines = ledger.entries.filter((entry) => entry.orderId === duplicated?.id && entry.journalKind === 'ORDER_DELIVERED');
    expect(new Set(lines.map((entry) => entry.journalId)).size).toBe(1);
  });

  it('dizayn sonlari: sotuvchilar, optovik, kol-markaz, Elchi, soliq, platforma', () => {
    const ledger = mockLedger(null, NOW);
    expect(byType(ledger, 'AFFILIATE')).toEqual({ hold: 1_277_500, available: 8_752_500 });
    expect(byType(ledger, 'WHOLESALER')).toEqual({ hold: 2_420_000, available: 20_080_000 });
    expect(byType(ledger, 'CALL_CENTER')).toEqual({ hold: 228_000, available: 2_016_000 });
    expect(byType(ledger, 'TAX')).toEqual({ hold: 0, available: 22_100 });
    expect(byType(ledger, 'ELCHI')).toEqual({ hold: 290_000, available: -10_000 });
  });

  it('TC5 / MOL-4: qaytarilgan L-912 — har asl yozuvga teskari, Davron E. mavjud −65 000', () => {
    const ledger = mockLedger(null, NOW);
    const lines = ledger.entries.filter((entry) => entry.orderId === '912' && entry.journalKind !== 'ELCHI_SETTLEMENT');
    const originals = lines.filter((entry) => !entry.reversesEntryId);
    const mirrors = lines.filter((entry) => entry.reversesEntryId);
    expect(mirrors).toHaveLength(originals.length);
    for (const original of originals) expect(mirrors.find((mirror) => mirror.reversesEntryId === original.id)?.amount).toBe(-original.amount);
    const davron = ledger.accounts.find((account) => account.ownerName === 'Davron Ergashev');
    expect(ledger.cache.get(davron?.id ?? '')).toEqual({ hold: 130_000, available: -65_000 });
  });

  it('TC1: «diff» ssenariysida faqat kol-markaz keshi 12 000 ga ko\'p', () => {
    const ledger = mockLedger('diff', NOW);
    const mismatched = ledger.accounts.filter((account) => {
      const cache = ledger.cache.get(account.id);
      const real = sums(ledger, account.id);
      return cache?.hold !== real.hold || cache.available !== real.available;
    });
    expect(mismatched.map((account) => account.type)).toEqual(['CALL_CENTER']);
    expect((ledger.cache.get(mismatched[0].id)?.available ?? 0) - sums(ledger, mismatched[0].id).available).toBe(12_000);
  });

  it('pilot: hisoblar bor, yozuv yo\'q, tekshiruv hali o\'tmagan', () => {
    const ledger = mockLedger('pilot', NOW);
    expect(ledger.entries).toHaveLength(0);
    expect(ledger.check).toBeNull();
    for (const account of ledger.accounts) expect(ledger.cache.get(account.id)).toEqual({ hold: 0, available: 0 });
  });
});
