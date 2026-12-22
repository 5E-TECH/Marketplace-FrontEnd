import { describe, expect, it } from 'vitest';
import type { ForecastDay, ForecastDispatch, ForecastRegion } from '../model/forecastTypes';
import { busiestRegion, canRetry, dailyAverage, dispatchState, forecastTotal, fullDay, pendingOf, regionRows, shortDay, weekdayOf, type DispatchState } from './forecastRules';

/** FE-79 (ELC-7): Elchi prognozi — oxirgi yuborish holati, viloyat qatorlari va KPI qoidalari (BE-101 shakli). */
const dispatch = (date: string, status: ForecastDispatch['status']): ForecastDispatch => ({
  date, status, channel: 'off', attempts: 0, lastError: null, lastAttemptAt: null, nextAttemptAt: null, sentAt: null, reference: null,
  alertedAt: null, nextDayTotal: 13, createdAt: `${date}T13:50:00.000Z`,
  forecast: { key: `elchi-forecast:${date}`, asOfDate: date, generatedAt: `${date}T13:50:00.000Z`, method: 'PENDING_PLUS_WEEKDAY_AVG_4W', weeks: 4, days: [] },
});
const region = (code: string, forecast: number, pending = 0, name: string | null = code): ForecastRegion => ({ regionSoato: code, regionName: name, pending, average: forecast - pending, forecast });
const day = (date: string, regions: ForecastRegion[]): ForecastDay => ({ date, total: regions.reduce((sum, item) => sum + item.forecast, 0), regions });

describe('FE-79: Elchi prognozi qoidalari', () => {
  it('yuborish holati: bugun yuborildi / kanal o‘chiq, xato (har qanday kun), urinish kutilmoqda, bugungisi hali yo‘q, tarix bo‘sh', () => {
    const today = '2026-12-22';
    expect(dispatchState(dispatch(today, 'SENT'), today)).toBe('sent');
    expect(dispatchState(dispatch(today, 'SKIPPED'), today)).toBe('skipped');
    expect(dispatchState(dispatch('2026-12-21', 'FAILED'), today)).toBe('failed');
    expect(dispatchState(dispatch(today, 'PENDING'), today)).toBe('pending');
    expect(dispatchState(dispatch('2026-12-21', 'SENT'), today)).toBe('waiting');
    expect(dispatchState(dispatch('2026-12-21', 'SKIPPED'), today)).toBe('waiting');
    expect(dispatchState(null, today)).toBe('none');
    expect(dispatchState(undefined, today)).toBe('none');
  });

  it('qo‘lda qayta yuborish — faqat yuborilmagan (FAILED) kunda', () => {
    const states: DispatchState[] = ['sent', 'skipped', 'pending', 'failed', 'waiting', 'none'];
    expect(states.filter(canRetry)).toEqual(['failed']);
  });

  it('viloyat qatorlari: kunlar bo‘yicha yig‘iladi, ko‘pidan ozga; biror kunda yo‘q viloyat — bo‘sh katak; nomsiz viloyat — null', () => {
    const days = [
      day('2026-12-23', [region('1703', 3, 3, 'Andijon viloyati'), region('1726', 3, 2, 'Toshkent shahri'), region('1730', 7, 4, null)]),
      day('2026-12-24', [region('1703', 0), region('1726', 1), region('1730', 0, 0, 'Farg‘ona viloyati')]),
      day('2026-12-25', [region('1726', 2), region('1730', 0)]),
    ];
    const rows = regionRows(days);
    expect(rows.map((row) => [row.regionSoato, row.total])).toEqual([['1730', 7], ['1726', 6], ['1703', 3]]);
    expect(rows[0].regionName).toBe('Farg‘ona viloyati');
    expect(rows[2].cells.map((cell) => cell?.forecast ?? null)).toEqual([3, 0, null]);
    expect(forecastTotal({ days })).toBe(16);
    expect(pendingOf(days[0])).toBe(9);
    expect(pendingOf(undefined)).toBe(0);
    expect(busiestRegion(rows)?.regionSoato).toBe('1730');
    expect(busiestRegion(regionRows([day('2026-12-23', [region('1703', 0)])]))).toBeNull();
    expect(regionRows([])).toEqual([]);
  });

  it('kuniga o‘rtacha, hafta kuni va sanalar', () => {
    expect(dailyAverage(16, 3)).toBe(5);
    expect(dailyAverage(0, 0)).toBe(0);
    expect(weekdayOf('2026-12-20')).toBe(0);
    expect(weekdayOf('2026-12-23')).toBe(3);
    expect(shortDay('2026-12-22')).toBe('22.12');
    expect(fullDay('2026-12-22')).toBe('22.12.2026');
  });
});
