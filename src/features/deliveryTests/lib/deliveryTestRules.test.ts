import { describe, expect, it } from 'vitest';
import type { DeliveryTest, DeliveryTestDifference, DeliveryTestReport } from '../model/deliveryTestTypes';
import {
  differenceText,
  formProblems,
  intervalText,
  leader,
  moneyText,
  periodDays,
  pickDefaultTest,
  pValueText,
  reportOutcome,
  shareText,
  splitPreview,
} from './deliveryTestRules';

/** FE-79 (NRX-11): A/B sinovi ekran qoidalari — hisob serverda, bu yerda faqat tanlash, tekshiruv va son yozuvi. */
const test = (id: string, state: DeliveryTest['state']): DeliveryTest => ({
  id, productId: '501', modeA: 'PARTIAL', modeB: 'FREE', startsAt: '2026-12-06T00:00:00+05:00', endsAt: '2027-01-03T00:00:00+05:00',
  stoppedAt: null, state, pagesA: 1, pagesB: 1, createdAt: '2026-12-05T23:00:00+05:00',
});
const diff = (verdict: DeliveryTestDifference['verdict'], difference: number | null): DeliveryTestDifference => ({
  difference, ciLow: null, ciHigh: null, z: null, pValue: null, verdict,
});
const report = (leads: [number, number], verdicts: Array<DeliveryTestDifference['verdict']>): DeliveryTestReport => ({
  test: test('3', 'RUNNING'),
  arms: [
    { arm: 'A', mode: 'PARTIAL', pages: 1, leads: leads[0], confirmed: 0, confirmRate: null, delivered: 0, refused: 0, saleRate: null, platformResult: 0, platformResultPerLead: null },
    { arm: 'B', mode: 'FREE', pages: 1, leads: leads[1], confirmed: 0, confirmRate: null, delivered: 0, refused: 0, saleRate: null, platformResult: 0, platformResultPerLead: null },
  ],
  comparison: { confirmRate: diff(verdicts[0], 0.1), saleRate: diff(verdicts[1], null), platformResultPerLead: diff(verdicts[2], null) },
  balanced: true,
  generatedAt: '2026-12-16T07:00:00.000Z',
});

describe('FE-79: A/B sinovi qoidalari', () => {
  it('TC4: sahifalar navbat bilan bo‘linadi — guruhlar farqi ko‘pi bilan 1', () => {
    expect(splitPreview(0)).toEqual({ a: 0, b: 0 });
    expect(splitPreview(2)).toEqual({ a: 1, b: 1 });
    expect(splitPreview(5)).toEqual({ a: 3, b: 2 });
    for (let n = 0; n < 20; n += 1) {
      const { a, b } = splitPreview(n);
      expect(a + b).toBe(n);
      expect(Math.abs(a - b)).toBeLessThanOrEqual(1);
    }
  });

  it('sukut hisobot: ishlayotgan → rejalashtirilgan → eng yangisi', () => {
    expect(pickDefaultTest([])).toBeNull();
    expect(pickDefaultTest([test('5', 'FINISHED'), test('4', 'SCHEDULED'), test('3', 'RUNNING')])?.id).toBe('3');
    expect(pickDefaultTest([test('5', 'FINISHED'), test('4', 'SCHEDULED')])?.id).toBe('4');
    expect(pickDefaultTest([test('5', 'STOPPED'), test('4', 'FINISHED')])?.id).toBe('5');
  });

  it('hisobot holati: lidsiz, «yetarli emas», ishonchli farq; yaxshiroq guruh ishoradan', () => {
    expect(reportOutcome(report([0, 0], ['INSUFFICIENT', 'INSUFFICIENT', 'INSUFFICIENT']))).toBe('noLeads');
    expect(reportOutcome(report([10, 12], ['INSUFFICIENT', 'INSUFFICIENT', 'INSUFFICIENT']))).toBe('insufficient');
    expect(reportOutcome(report([500, 500], ['SIGNIFICANT', 'INSUFFICIENT', 'INSUFFICIENT']))).toBe('significant');
    expect(leader(diff('SIGNIFICANT', 0.1))).toBe('A');
    expect(leader(diff('SIGNIFICANT', -340))).toBe('B');
    expect(leader(diff('INSUFFICIENT', 0.1))).toBeNull();
    expect(leader(diff('SIGNIFICANT', null))).toBeNull();
  });

  it('son yozuvi: ulush, so‘m, farq (f.p. / so‘m, ishora bilan), oraliq va p-qiymat', () => {
    expect(shareText(50)).toBe('50%');
    expect(shareText(81.8)).toBe('81,8%');
    expect(shareText(null)).toBe('—');
    expect(moneyText(7200)).toBe('7 200');
    expect(moneyText(-340)).toBe('\u2212340');
    expect(differenceText('confirmRate', 0.1)).toBe('+10');
    expect(differenceText('confirmRate', -0.0614)).toBe('\u22126,1');
    expect(differenceText('saleRate', 0)).toBe('0');
    expect(differenceText('platformResultPerLead', -1200)).toBe('\u22121 200');
    expect(differenceText('platformResultPerLead', null)).toBe('—');
    expect(intervalText('confirmRate', 0.0383, 0.1617)).toBe('+3,8 … +16,2');
    expect(intervalText('confirmRate', null, 0.1)).toBe('—');
    expect(pValueText(0.00153)).toBe('0,0015');
    expect(pValueText(0.00001)).toBe('< 0,0001');
    expect(pValueText(null)).toBe('—');
  });

  it('boshlash oynasi tekshiruvi backend bilan bir xil', () => {
    const now = Date.parse('2026-12-16T12:00:00+05:00');
    const base = { productId: '501', modeA: 'PARTIAL', modeB: 'FREE', startsAt: '2026-12-16T12:00:00+05:00', endsAt: '2026-12-30T00:00:00+05:00', now } as const;
    expect(formProblems(base)).toEqual([]);
    expect(formProblems({ ...base, productId: '' })).toEqual(['product']);
    expect(formProblems({ ...base, modeB: 'PARTIAL' })).toEqual(['sameModes']);
    // O'tgan boshlanish hozirga suriladi — tugash hozirdan oldin bo'lsa ham xato.
    expect(formProblems({ ...base, startsAt: '2026-12-01T00:00:00+05:00', endsAt: '2026-12-10T00:00:00+05:00' })).toEqual(['endBeforeStart']);
    expect(formProblems({ ...base, endsAt: base.startsAt })).toEqual(['endBeforeStart']);
    expect(formProblems({ ...base, endsAt: null })).toEqual(['endMissing']);
    expect(periodDays('2026-12-16T00:00:00+05:00', '2026-12-30T00:00:00+05:00')).toBe(14);
    expect(periodDays('2026-12-16T12:00:00+05:00', '2026-12-30T00:00:00+05:00')).toBe(14);
    expect(periodDays('2026-12-30T00:00:00+05:00', '2026-12-16T00:00:00+05:00')).toBe(0);
  });
});
