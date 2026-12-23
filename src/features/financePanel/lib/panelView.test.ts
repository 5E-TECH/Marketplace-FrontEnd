import { describe, expect, it } from 'vitest';
import type { RemittanceDay } from '../../financeReconciliation/model/reconciliationTypes';
import type { AccountTypeTotal } from '../../financeAccounts/model/accountTypes';
import type { Withdrawal } from '../../financeWithdrawals/model/withdrawalTypes';
import type { FinancePanel } from '../model/panelTypes';
import { balanceCards, cashFlowView, elchiInflow, openWithdrawalsSummary, periodDays, transfersSummary } from './panelView';

const day = (value: string, patch: Partial<RemittanceDay>): RemittanceDay => ({
  day: value, state: 'MATCHED', orders: 1, diffCount: 0, resolvedCount: 0, matchedCount: 1, pendingCount: 0, collected: 0, elchiFee: 0, refusalFee: 0,
  elchiTotal: 0, systemTotal: 0, openDiff: 0, transferAt: null, systemCollected: null, systemElchiFee: null, systemRefusalFee: 0, notIncludedCount: 0,
  notIncludedCollected: null, notIncludedElchiFee: null, notIncludedExpected: 0, partialCount: 0, partialRemaining: 0, lateCount: 0, lateAmount: 0, releasedCount: 0,
  ...patch,
});

const range = { from: '2026-12-14', to: '2026-12-16' };

describe('moliya paneli: kunlik pul oqimi', () => {
  it('davr kunlari — ikkala uchi bilan, eskisidan yangisiga', () => {
    expect(periodDays(range)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16']);
    expect(periodDays({ from: '2026-12-16', to: '2026-12-16' })).toEqual(['2026-12-16']);
  });

  it('Elchi o‘tkazmasi — faqat o‘tkazma kelgan kunda (`transferAt`), `elchiTotal` aynan', () => {
    expect(elchiInflow({ transferAt: '2026-12-15T11:10:00Z', elchiTotal: 570_000 })).toBe(570_000);
    expect(elchiInflow({ transferAt: null, elchiTotal: -20_000 })).toBe(0);
  });

  it('taklif 404 — kirim real Elchi o‘tkazmalaridan, chiqim va sof oqim yo‘q (null), bo‘sh kunlar 0', () => {
    const view = cashFlowView(range, null, [
      day('2026-12-16', { transferAt: '2026-12-16T11:10:00Z', elchiTotal: 252_000, orders: 2 }),
      day('2026-12-15', { transferAt: null, elchiTotal: -20_000 }),
    ]);
    expect(view.source).toBe('elchi');
    expect(view.days.map((item) => item.inflow)).toEqual([0, 0, 252_000]);
    expect(view.days.every((item) => item.outflow === null && item.net === null)).toBe(true);
    expect(view.days[2].transfer).toEqual({ at: '2026-12-16T11:10:00Z', orders: 2 });
    expect([view.inflow, view.outflow, view.net]).toEqual([252_000, null, null]);
  });

  it('taklif bor — kun qatorlari va jami serverdan (brauzer qayta hisoblamaydi), yetishmagan kun 0', () => {
    const panel: FinancePanel = {
      generatedAt: '2026-12-16T09:37:00Z', from: range.from, to: range.to,
      cashFlow: {
        rows: [{ day: '2026-12-15', inflow: { elchi: 300_000, other: 0 }, outflow: { affiliatePayouts: 99_000, wholesalerPayouts: 50_000, other: 0 }, net: 151_000 }],
        totals: { inflow: { elchi: 300_000, other: 5_000 }, outflow: { affiliatePayouts: 99_000, wholesalerPayouts: 50_000, other: 1_000 }, net: 155_000 },
      },
      withdrawals: { paidCount: 1, paidAmount: 100_000, paidNet: 99_000, medianHours: 3.5 },
    };
    const view = cashFlowView(range, panel, []);
    expect(view.source).toBe('panel');
    expect(view.days.map((item) => [item.inflow, item.outflow, item.net])).toEqual([[0, 0, 0], [300_000, 149_000, 151_000], [0, 0, 0]]);
    expect([view.inflow, view.outflow, view.net]).toEqual([305_000, 150_000, 155_000]);
  });

  it('davrdagi o‘tkazmalar: soni, jami va oxirgisi (o‘tkazmasiz kun sanalmaydi)', () => {
    const summary = transfersSummary([
      day('2026-12-14', { transferAt: '2026-12-14T11:00:00Z', elchiTotal: 100_000 }),
      day('2026-12-16', { transferAt: '2026-12-16T11:00:00Z', elchiTotal: 252_000 }),
      day('2026-12-15', { transferAt: null, elchiTotal: -20_000 }),
    ]);
    expect([summary.count, summary.amount, summary.last?.day]).toEqual([2, 352_000, '2026-12-16']);
  });
});

describe('moliya paneli: qoldiqlar va yechish so‘rovlari', () => {
  it('qoldiq kartalari — sotuvchilar, optoviklar, platforma, qo‘ng‘iroq markazi, soliq (ELCHI va COD kliring yo‘q)', () => {
    const total = (type: AccountTypeTotal['type']): AccountTypeTotal => ({ type, ownerScoped: false, technical: type === 'COD_CLEARING', accountId: '1', accountCount: 1, hold: 1, available: 2, balance: 3, reversed: 0, feeHeld: 0, nightlyDiff: 0 });
    const cards = balanceCards(['PLATFORM_SERVICE', 'CALL_CENTER', 'WHOLESALER', 'AFFILIATE', 'ELCHI', 'TAX', 'COD_CLEARING'].map((type) => total(type as AccountTypeTotal['type'])));
    expect(cards.map((card) => card.type)).toEqual(['AFFILIATE', 'WHOLESALER', 'PLATFORM_SERVICE', 'CALL_CENTER', 'TAX']);
  });

  it('ochiq so‘rovlar: 24 soatdan oshgani (FE-20 qoidasi) va eng eskisi', () => {
    const now = Date.parse('2026-12-16T12:00:00Z');
    const item = (id: string, hoursAgo: number, amount: number) => ({ id, status: 'REQUESTED', amount, netAmount: amount * 0.99, createdAt: new Date(now - hoursAgo * 3_600_000).toISOString() }) as unknown as Withdrawal;
    const summary = openWithdrawalsSummary([item('1', 30, 1_000_000), item('2', 2, 500_000)], now);
    expect(summary).toEqual({ count: 2, amount: 1_500_000, net: 1_485_000, overdue: 1, oldest: new Date(now - 30 * 3_600_000).toISOString() });
    expect(openWithdrawalsSummary([], now)).toEqual({ count: 0, amount: 0, net: 0, overdue: 0, oldest: null });
  });
});
