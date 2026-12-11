import { describe, expect, it } from 'vitest';
import type { FinanceRow, MetricsRow } from '../model/metricsTypes';
import { DASH, barWidth, hoursParts, nameInitials, num, pct, share, signed } from './format';
import { INDICATOR_ORDER, TARGETS_6, countOnTarget, dailySalesValue, indicatorStatus, indicatorValue } from './indicators';

/** FE-22: 12 ko'rsatkich (TZ 9) — qiymat serverdan, frontend faqat maqsad bilan solishtiradi. */
const totals = {
  key: 'TOTAL', clicks: 562, leads: 193, invalid: 15, duplicates: 8, validLeads: 170, noContact: 7, attempts: null, confirmed: 72, delivered: 11, refused: 2,
  validLeadRate: 88, approveRate: 42, saleRate: 85, lostLeadRate: 4, firstCallMedianMinutes: 5, averageCheck: 249_364, affiliateIncome: 736_250, epc: 1310,
} as MetricsRow;
const finance = { key: 'TOTAL', contributionPerSale: null, platformShare: 736_250, reconciliationDiff: -4000, withdrawalMedianHours: 5.12 } as FinanceRow;

describe('indicatorValue', () => {
  it('qiymatlar BE-46 jamidan o‘zgarmay olinadi', () => {
    const values = INDICATOR_ORDER.map((id) => indicatorValue(id, totals, finance, '2027-01-14', '2027-01-14'));
    expect(values).toEqual([11, 5, 88, 42, 85, 4, null, 249_364, 1310, null, -4000, 5.12]);
  });

  it('moliya qismi yo‘q — moliya ko‘rsatkichlari null', () => {
    expect(indicatorValue('reconciliationDiff', totals, null, '2027-01-14', '2027-01-14')).toBeNull();
    expect(indicatorValue('withdrawalTime', totals, null, '2027-01-14', '2027-01-14')).toBeNull();
  });

  it('kunlik sotuv: davrda kuniga o‘rtacha', () => {
    expect(dailySalesValue({ delivered: 84 }, '2027-01-08', '2027-01-14')).toBe(12);
    expect(dailySalesValue({ delivered: 11 }, '2027-01-14', '2027-01-14')).toBe(11);
  });
});

describe('indicatorStatus', () => {
  it('maqsad bilan solishtirish (12-oy)', () => {
    expect(indicatorStatus('validRate', 88)).toBe('ok');
    expect(indicatorStatus('approveRate', 42)).toBe('low');
    expect(indicatorStatus('firstCall', 5)).toBe('ok');
    expect(indicatorStatus('lostRate', 12)).toBe('low');
    expect(indicatorStatus('reconciliationDiff', -4000)).toBe('diff');
    expect(indicatorStatus('reconciliationDiff', 0)).toBe('ok');
    expect(indicatorStatus('upsellRate', null)).toBe('stage2');
    expect(indicatorStatus('averageCheck', null)).toBe('none');
    expect(indicatorStatus('contribution', null)).toBeNull();
    expect(indicatorStatus('epc', 1310)).toBeNull();
  });

  it('6-oy maqsadlari (nazoratchi paneli)', () => {
    expect(indicatorStatus('approveRate', 42, TARGETS_6)).toBe('low');
    expect(indicatorStatus('approveRate', 45, TARGETS_6)).toBe('ok');
    expect(indicatorStatus('firstCall', 9, TARGETS_6)).toBe('ok');
  });

  it('maqsaddagilar soni — faqat «ok»', () => {
    expect(countOnTarget(['ok', 'low', 'ok', null, 'stage2', 'diff', 'none'])).toBe(2);
  });
});

describe('format', () => {
  it('son, foiz, minus (U+2212) va bo‘sh qiymat', () => {
    expect(num(4250)).toBe('4 250');
    expect(num(null)).toBe(DASH);
    expect(pct(41.6)).toBe('42%');
    expect(pct(undefined)).toBe(DASH);
    expect(signed(-4000)).toBe('−4 000');
    expect(signed(1500)).toBe('1 500');
  });

  it('ulush, chiziq va soat bo‘laklari', () => {
    expect(share(72, 170)).toBe(42);
    expect(share(1, 0)).toBeNull();
    expect(barWidth(150, 100)).toBe(100);
    expect(barWidth(5, 0)).toBe(0);
    expect(hoursParts(5.12)).toEqual({ hours: 5, minutes: 7 });
    expect(nameInitials('Dilnoza R.')).toBe('DR');
  });
});
