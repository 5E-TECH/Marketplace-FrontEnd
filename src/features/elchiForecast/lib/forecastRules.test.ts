import { describe, expect, it } from 'vitest';
import type { ForecastRegion, ForecastSend } from '../model/forecastTypes';
import { busiestRegion, canResend, dailyAverage, sendState, shortDay, weekdayOf } from './forecastRules';

/** FE-79 (ELC-7): Elchi prognozi — bugungi yuborish holati va KPI qoidalari. */
const send = (day: string, status: ForecastSend['status']): ForecastSend => ({
  id: `S-${day}`, day, forecastFrom: day, days: 7, status, trigger: 'SCHEDULE', createdAt: `${day}T13:00:00.000Z`,
  sentAt: status === 'SENT' ? `${day}T13:01:00.000Z` : null, attempts: 1, total: 100, regions: 14, error: null, actorName: null,
});
const region = (code: string, total: number): ForecastRegion => ({ regionCode: code, name: code, parcels: [total], total });
const at = (iso: string) => Date.parse(iso);

describe('FE-79: Elchi prognozi qoidalari', () => {
  it('yuborish holati: bugun yuborildi, xato, navbatda, vaqt kelmagan, kechikdi, hech qachon', () => {
    const noon = at('2026-12-16T12:00:00+05:00');
    const evening = at('2026-12-16T19:00:00+05:00');
    expect(sendState(send('2026-12-16', 'SENT'), '18:00', evening)).toBe('sent');
    expect(sendState(send('2026-12-15', 'FAILED'), '18:00', noon)).toBe('failed');
    expect(sendState(send('2026-12-16', 'PENDING'), '18:00', evening)).toBe('pending');
    expect(sendState(send('2026-12-15', 'SENT'), '18:00', noon)).toBe('waiting');
    expect(sendState(send('2026-12-15', 'SENT'), '18:00', evening)).toBe('late');
    expect(sendState(null, '18:00', noon)).toBe('none');
  });

  it('qayta yuborish — xato, kechikkan yoki yuborilmagan kunda', () => {
    expect(['sent', 'failed', 'pending', 'waiting', 'late', 'none'].filter((state) => canResend(state as Parameters<typeof canResend>[0]))).toEqual(['failed', 'late', 'none']);
  });

  it('eng band viloyat, kuniga o‘rtacha, hafta kuni va qisqa sana', () => {
    expect(busiestRegion([region('1703', 20), region('1726', 46), region('1727', 46)])?.regionCode).toBe('1726');
    expect(busiestRegion([])).toBeNull();
    expect(dailyAverage({ total: 700, dates: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] })).toBe(100);
    expect(dailyAverage({ total: 0, dates: [] })).toBe(0);
    expect(weekdayOf('2026-12-20')).toBe(0);
    expect(weekdayOf('2026-12-21')).toBe(1);
    expect(shortDay('2026-12-22')).toBe('22.12');
  });
});
