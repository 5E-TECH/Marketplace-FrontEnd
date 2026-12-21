import { describe, expect, it } from 'vitest';
import type { OperatorBonusCancellation, OperatorStatsDay } from '../model/operatorStatsTypes';
import { bonusCancellationGroups, cancelledOrdersCount, consistentBase, hasStatsActivity, isOffDay, outcomeBreakdown, percentOf, percentText, periodTotals, salesBonusCounted, shareText } from './operatorStatsView';

const day = (date: string, patch: Partial<OperatorStatsDay> = {}): OperatorStatsDay => ({
  date, workday: null, attempts: 10, confirmed: 3, valid: 7, approveRate: 43, firstCallMedianMinutes: 4, received: 1, refused: 1, open: 1, saleRate: 50, ...patch,
});

describe('operator statistikasi (operator-statistikam)', () => {
  it('natija taqsimoti: javobsizlar bitta qator, yaroqli lid = lidlar − yaroqsiz − dublikat', () => {
    const result = outcomeBreakdown([
      { leadId: 'L-1', outcome: 'CONFIRMED' },
      { leadId: 'L-2', outcome: 'NO_ANSWER' },
      { leadId: 'L-2', outcome: 'BUSY' },
      { leadId: 'L-3', outcome: 'PHONE_OFF' },
      { leadId: 'L-3', outcome: 'INVALID' },
      { leadId: 'L-4', outcome: 'DUPLICATE' },
      { leadId: 'L-5', outcome: 'THINKING' },
    ]);
    expect(result.rows.find((row) => row.key === 'MISSED')?.count).toBe(3);
    expect(result.rows.find((row) => row.key === 'CONFIRMED')?.count).toBe(1);
    expect(result).toMatchObject({ attempts: 7, leads: 5, invalid: 1, duplicates: 1, valid: 3 });
    expect(result.rows.map((row) => row.key)).toEqual(['CONFIRMED', 'MISSED', 'CALL_LATER', 'THINKING', 'REJECTED', 'INVALID', 'DUPLICATE']);
  });

  it('foizlar: backend foizi yaxlitlanadi, ulush maxraji 0 — yo‘q', () => {
    expect(percentText(41.4)).toBe('41%');
    expect(percentText(null)).toBeNull();
    expect(shareText(18, 25)).toBe('72%');
    expect(shareText(0, 0)).toBeNull();
  });

  it('foiz backend formulasi bilan (Math.round(part * 100 / whole)): 29 / 200 — 15, 1 / 8 — 13', () => {
    expect(percentOf(29, 200)).toBe(15);
    expect(shareText(29, 200)).toBe('15%');
    expect(percentOf(1, 8)).toBe(13);
    expect(percentOf(3, 0)).toBeNull();
  });

  it('izoh maxraji faqat backend foizi bilan mos kelsa: 9 / 22 = 41% — 22; boshqa son — yo‘q', () => {
    expect(consistentBase(9, 22, 41)).toBe(22);
    expect(consistentBase(9, 26, 41)).toBeNull();
    expect(consistentBase(9, 22, null)).toBeNull();
    expect(consistentBase(0, 0, null)).toBeNull();
  });

  it('davr yig‘indisi: dam olish va urinishsiz o‘tgan kun, sanoq bir kunda yo‘q bo‘lsa — null', () => {
    const days = [day('2027-01-14', { attempts: 0, confirmed: 0 }), day('2027-01-13'), day('2027-01-12', { workday: false, attempts: 0, confirmed: 0, valid: 0 }), day('2027-01-11', { attempts: 0, confirmed: 0 })];
    const totals = periodTotals(days, '2027-01-14');
    expect(totals).toMatchObject({ attempts: 10, confirmed: 3, workDays: 1 });
    // Bugun hali urinish yo'q — dam olish hisoblanmaydi.
    expect(totals.offDays).toEqual([{ date: '2027-01-12', rest: true }, { date: '2027-01-11', rest: false }]);
    expect(isOffDay(days[0], '2027-01-14')).toBe(false);
    expect(periodTotals([day('2027-01-13'), day('2027-01-12', { received: null })], '2027-01-14').received).toBeNull();
  });
});

describe('BE-51 bonuslari (b0e9ab7: `salesBonus`, `bonusCancellations`)', () => {
  const cancellation = (patch: Partial<OperatorBonusCancellation>): OperatorBonusCancellation => ({
    kind: 'SALE', leadId: '1219', orderId: '90219', amount: 15_000, confirmedAt: '2026-12-17T07:10:00.000Z', cancelledAt: '2026-12-20T09:00:00.000Z',
    reason: 'FRAUD', rule: 'FAKE_CONFIRM', decidedBy: 'Nodira Karimova', ...patch,
  });

  it('sotuv bonusi davrda hisoblanmagan — uchala son 0; bekor qilingan yoki manfiy bo‘lsa — hisoblangan', () => {
    expect(salesBonusCounted({ salesBonus: 0, salesBonusCount: 0, salesBonusCancelled: 0 })).toBe(false);
    expect(salesBonusCounted({ salesBonus: 15_000, salesBonusCount: 1, salesBonusCancelled: 0 })).toBe(true);
    // Yozilgan va shu davrda bekor qilingan: sof 0, lekin hisob bor.
    expect(salesBonusCounted({ salesBonus: 0, salesBonusCount: 0, salesBonusCancelled: 15_000 })).toBe(true);
    expect(salesBonusCounted({ salesBonus: -15_000, salesBonusCount: -1, salesBonusCancelled: 15_000 })).toBe(true);
  });

  it('bir buyurtmaning bir qarordagi sotuv va upsell bonusi — bitta blok, summa qo‘shiladi; tartib backenddagidek', () => {
    const groups = bonusCancellationGroups([
      cancellation({}),
      cancellation({ kind: 'UPSELL', amount: 10_000 }),
      cancellation({ leadId: '1204', reason: 'RETURNED', rule: null, decidedBy: null, confirmedAt: null }),
    ]);
    expect(groups).toEqual([
      { leadId: '1219', confirmedAt: '2026-12-17T07:10:00.000Z', reason: 'FRAUD', rule: 'FAKE_CONFIRM', decidedBy: 'Nodira Karimova', amount: 25_000, kinds: ['SALE', 'UPSELL'] },
      { leadId: '1204', confirmedAt: null, reason: 'RETURNED', rule: null, decidedBy: null, amount: 15_000, kinds: ['SALE'] },
    ]);
  });

  it('bir lid turli sabab bilan — alohida bloklar; buyurtmalar soni — turli lidlar', () => {
    const list = [cancellation({}), cancellation({ kind: 'UPSELL', reason: 'RETURNED', rule: null, decidedBy: null }), cancellation({ leadId: '1300' })];
    expect(bonusCancellationGroups(list)).toHaveLength(3);
    expect(cancelledOrdersCount(list)).toBe(2);
    expect(cancelledOrdersCount([])).toBe(0);
  });

  it('backend bir vaqtdagi upsell qatorini birinchi bersa ham turlar — «sotuv, upsell»', () => {
    const [group] = bonusCancellationGroups([cancellation({ kind: 'UPSELL', amount: 10_000 }), cancellation({})]);
    expect(group.kinds).toEqual(['SALE', 'UPSELL']);
    expect(group.amount).toBe(25_000);
  });

  it('faollik: urinish yoki bonus harakati (urinishsiz kunda yetkazilgan / bekor qilingan bonus ham)', () => {
    const zero = { attempts: 0, salesBonus: 0, salesBonusCount: 0, salesBonusCancelled: 0, upsellBonus: 0, upsellBonusCount: 0, upsellBonusCancelled: 0 };
    expect(hasStatsActivity(zero)).toBe(false);
    expect(hasStatsActivity({ ...zero, attempts: 1 })).toBe(true);
    expect(hasStatsActivity({ ...zero, salesBonus: 15_000, salesBonusCount: 1 })).toBe(true);
    expect(hasStatsActivity({ ...zero, upsellBonus: -10_000, upsellBonusCount: -1, upsellBonusCancelled: 10_000 })).toBe(true);
  });
});
