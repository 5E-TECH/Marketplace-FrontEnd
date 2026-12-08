import { describe, expect, it } from 'vitest';
import { countdown, countdownTone, minutesSince, untilParts, waitChart } from './queueFormat';

describe('queueFormat', () => {
  it('bron qoldig‘i: mm:ss, manfiy — 00:00; 1 daqiqadan kam qizil, 3 daqiqadan kam sariq', () => {
    expect(countdown(18_400)).toBe('00:18');
    expect(countdown(138_000)).toBe('02:18');
    expect(countdown(-5_000)).toBe('00:00');
    expect(countdownTone(18_000)).toBe('danger');
    expect(countdownTone(138_000)).toBe('warning');
    expect(countdownTone(318_000)).toBeNull();
  });

  it('rejalashtirilgan vaqtgacha yuqoriga, o‘tgani pastga yaxlitlanadi (dizayn: 14:37:42 holati)', () => {
    const now = Date.parse('2027-01-14T09:37:42Z');
    expect(untilParts(Date.parse('2027-01-14T09:40:00Z'), now)).toEqual({ hours: 0, minutes: 3 });
    expect(untilParts(Date.parse('2027-01-14T10:45:00Z'), now)).toEqual({ hours: 1, minutes: 8 });
    expect(minutesSince(Date.parse('2027-01-14T09:30:00Z'), now)).toBe(7);
  });

  it('nuqtali chiziq: o‘q kamida 40 daq, bir daqiqadagilar navbat tartibida ustma-ust, 10+ qizil', () => {
    const chart = waitChart([
      { id: 'L-1288', minutes: 0 },
      { id: 'L-1287', minutes: 1 },
      { id: 'L-1286', minutes: 1 },
      { id: 'L-1285', minutes: 1 },
      { id: 'L-1282', minutes: 12 },
      { id: 'L-1277', minutes: 39 },
    ]);
    expect(chart.max).toBe(40);
    expect(chart.ticks).toEqual([0, 10, 20, 30, 40]);
    expect(chart.height).toBe(3);
    expect(chart.dots.filter((dot) => dot.minutes === 1).map((dot) => [dot.id, dot.stack])).toEqual([['L-1287', 0], ['L-1286', 1], ['L-1285', 2]]);
    expect(chart.dots.filter((dot) => dot.red).map((dot) => dot.id)).toEqual(['L-1282', 'L-1277']);
    expect(waitChart([{ id: 'L-1', minutes: 54 }]).max).toBe(60);
    expect(waitChart([]).height).toBe(0);
  });
});
