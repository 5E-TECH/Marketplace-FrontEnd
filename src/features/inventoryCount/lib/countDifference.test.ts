import { describe, expect, it } from 'vitest';
import { correctionOf, differencePercent, displayStatus, exceedsThreshold, formatPercent, lineDifference, signed, summarize } from './countDifference';

describe('OMB-7: farq 0,5% dan oshsa', () => {
  it('aniq 0,5% — oshmagan, undan ko‘pi — oshgan', () => {
    expect(exceedsThreshold(200, 1)).toBe(false); // 0,5%
    expect(exceedsThreshold(199, 1)).toBe(true); // 0,5025%
    expect(exceedsThreshold(1000, 5)).toBe(false); // 0,5%
    expect(exceedsThreshold(1000, 6)).toBe(true); // 0,6%
    expect(exceedsThreshold(128, 0)).toBe(false);
  });

  it('kichik qoldiqda bitta dona ham chegaradan oshadi', () => {
    expect(exceedsThreshold(28, 1)).toBe(true);
    expect(differencePercent(28, 1)).toBeCloseTo(3.571, 3);
  });

  it('tizimda 0: sanaldi ham 0 — farq yo‘q; sanaldi > 0 — foiz yo‘q, lekin oshgan', () => {
    expect(lineDifference({ expected: 0, counted: 0 })).toEqual({ difference: 0, percent: 0, over: false });
    expect(lineDifference({ expected: 0, counted: 3 })).toEqual({ difference: 3, percent: null, over: true });
  });

  it('sanalmagan yoki tizimdagi son hali yopiq — farq hisoblanmaydi', () => {
    expect(lineDifference({ expected: null, counted: 5 })).toBeNull();
    expect(lineDifference({ expected: 5, counted: null })).toBeNull();
    expect(correctionOf({ expected: 5, counted: null })).toBeNull();
  });

  it('tuzatish taklifi: kam va ortiqcha; farqsiz — yo‘q', () => {
    expect(correctionOf({ expected: 120, counted: 118 })).toEqual({ from: 120, to: 118, delta: -2 });
    expect(correctionOf({ expected: 49, counted: 50 })).toEqual({ from: 49, to: 50, delta: 1 });
    expect(correctionOf({ expected: 49, counted: 49 })).toBeNull();
  });
});

describe('vazifa yig‘indisi', () => {
  it('mutlaq farq: kam va ortiqcha bir-birini yopmaydi', () => {
    const summary = summarize([
      { expected: 100, counted: 101 },
      { expected: 100, counted: 99 },
    ]);
    expect(summary.netDifference).toBe(0);
    expect(summary.absDifference).toBe(2);
    expect(summary.percent).toBe(1);
    expect(summary.overThreshold).toBe(true);
    expect(summary.differenceLines).toBe(2);
  });

  it('qator oshgan, vazifa oshmagan (0,49%)', () => {
    const summary = summarize([
      { expected: 128, counted: 128 },
      { expected: 49, counted: 49 },
      { expected: 28, counted: 27 },
    ]);
    expect(summary.overLines).toBe(1);
    expect(summary.absDifference).toBe(1);
    expect(summary.expectedTotal).toBe(205);
    expect(summary.overThreshold).toBe(false);
    expect(summary.percent).toBeCloseTo(0.4878, 3);
  });

  it('sanash davomida (tizimdagi son yopiq) — faqat jarayon', () => {
    const summary = summarize([
      { expected: null, counted: 4 },
      { expected: null, counted: null },
    ]);
    expect(summary).toMatchObject({ lines: 2, counted: 1, countedTotal: 4, differenceLines: 0, absDifference: 0, percent: 0, overThreshold: false });
  });

  it('hamma qator tizimda 0, lekin topildi — foiz yo‘q, chegaradan oshgan', () => {
    const summary = summarize([{ expected: 0, counted: 2 }]);
    expect(summary.percent).toBeNull();
    expect(summary.overThreshold).toBe(true);
  });
});

describe('ko‘rinish', () => {
  it('holat: tasdiq kutayotgan va oshgan — «Farq > 0,5%»', () => {
    expect(displayStatus('REVIEW', true)).toBe('OVER_THRESHOLD');
    expect(displayStatus('REVIEW', false)).toBe('REVIEW');
    expect(displayStatus('COMPLETED', true)).toBe('COMPLETED');
  });

  it('foiz yozuvi: vergul, 2 xonagacha; chegaradan oshgan 0,5025% — 3 xona', () => {
    expect(formatPercent(0.4878, 'uz')).toBe('0,49%');
    expect(formatPercent(3.5714, 'ru')).toBe('3,57%');
    expect(formatPercent(1, 'en')).toBe('1%');
    expect(formatPercent(100, 'uz')).toBe('100%');
    expect(formatPercent(0, 'uz')).toBe('0%');
    expect(formatPercent((1 / 199) * 100, 'uz', true)).toBe('0,503%');
    expect(formatPercent(0.5, 'uz', false)).toBe('0,5%');
  });

  it('ishorali son', () => {
    expect(signed(-2)).toBe('−2');
    expect(signed(3)).toBe('+3');
    expect(signed(0)).toBe('0');
  });
});
