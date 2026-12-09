import { describe, expect, it } from 'vitest';
import { dayClock, fullDayClock, holdDay, lastHourlyCheck, periodLabel, periodRange, relativeDayClock, shortDay } from './fraudTime';

const NOW = Date.parse('2027-01-14T09:37:00Z'); // Toshkent: 14.01.2027, 14:37

describe('firibgarlik: vaqt matnlari (Toshkent)', () => {
  it('«14.01», «14.01, 12:40», «14.01.2027, 10:41»', () => {
    expect(shortDay('2027-01-14T07:40:00Z')).toBe('14.01');
    expect(dayClock('2027-01-14T07:40:00Z')).toBe('14.01, 12:40');
    expect(fullDayClock('2027-01-14T05:41:00Z')).toBe('14.01.2027, 10:41');
    expect(dayClock(null)).toBe('—');
    expect(fullDayClock('xato')).toBe('—');
  });

  it('bugun — «bugun, 14:20», kecha — «13.01, 18:00»; Toshkent yarim tuni UTC 19:00', () => {
    const today = (clock: string) => `bugun, ${clock}`;
    expect(relativeDayClock('2027-01-14T09:20:00Z', today, NOW)).toBe('bugun, 14:20');
    expect(relativeDayClock('2027-01-13T13:00:00Z', today, NOW)).toBe('13.01, 18:00');
    expect(relativeDayClock('2027-01-13T19:30:00Z', today, NOW)).toBe('bugun, 00:30');
  });
});

describe('firibgarlik: davr va ushlov muddati', () => {
  it('7 kun — «08.01–14.01.2027», «Hammasi» — parametrsiz, yil almashsa ikkala yil', () => {
    const week = periodRange('7', NOW);
    expect(week).toEqual({ from: '2027-01-08', to: '2027-01-14' });
    expect(periodLabel(week!)).toBe('08.01–14.01.2027');
    expect(periodRange('all', NOW)).toBeNull();
    expect(periodLabel(periodRange('30', NOW)!)).toBe('16.12.2026–14.01.2027');
  });

  it('ushlov kuni: shu kuni 1-kun, 11.02 da 28-kun, 14.02 da 31-kun', () => {
    const heldAt = '2027-01-14T05:41:00Z';
    expect(holdDay(heldAt, NOW)).toBe(1);
    expect(holdDay(heldAt, Date.parse('2027-02-11T09:00:00Z'))).toBe(28);
    expect(holdDay(heldAt, Date.parse('2027-02-14T09:00:00Z'))).toBe(31);
  });

  it('soatlik tekshiruv — joriy soat boshi', () => {
    expect(new Date(lastHourlyCheck(NOW)).toISOString()).toBe('2027-01-14T09:00:00.000Z');
  });
});
