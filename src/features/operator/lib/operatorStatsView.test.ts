import { describe, expect, it } from 'vitest';
import type { OperatorStatsDay } from '../model/operatorStatsTypes';
import { consistentBase, isOffDay, outcomeBreakdown, percentOf, percentText, periodTotals, shareText } from './operatorStatsView';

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
