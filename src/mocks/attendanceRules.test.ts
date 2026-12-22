import { describe, expect, it } from 'vitest';
import type { ShiftTime } from '../features/shifts/model/shiftTypes';
import { atClock, deriveDay, totalsOf, type StateEvent } from './attendanceRules';

/**
 * FE-63 (OPR-9): davomat qoidalari — taklif (BE-88) mock backendi shu bilan hisoblaydi. Toshkent vaqti, chegara 5 daq.
 */
const DATE = '2026-12-16';
const SHIFT: ShiftTime = { start: '09:00', end: '18:00', breakMinutes: 60 };
const at = (clock: string, seconds = 0) => atClock(DATE, clock) + seconds * 1000;
const ev = (clock: string, state: StateEvent['state'], seconds = 0): StateEvent => ({ at: at(clock, seconds), state });
const day = (events: StateEvent[], now: number, shift: ShiftTime | null = SHIFT) =>
  deriveDay({ operatorId: 'U-1', name: 'Dilnoza Rahimova', date: DATE, shift, events, now, graceMinutes: 5 });

describe('FE-63: davomat qoidalari (kechikish, tanaffus, ketish)', () => {
  it('kechikish chegarasi: 09:05:30 — o‘z vaqtida (0), 09:06 — kechikdi 6 daq', () => {
    expect(day([ev('09:05', 'ONLINE', 30)], at('12:00'))).toMatchObject({ status: 'ON_TIME', lateMinutes: 0, checkInAt: new Date(at('09:05', 30)).toISOString() });
    expect(day([ev('09:06', 'ONLINE')], at('12:00'))).toMatchObject({ status: 'LATE', lateMinutes: 6 });
    // Smenadan oldin kirgan — o'z vaqtida, ishlagan vaqt boshlanishdan sanaladi.
    expect(day([ev('08:40', 'ONLINE')], at('10:00'))).toMatchObject({ status: 'ON_TIME', lateMinutes: 0, workedMinutes: 60 });
  });

  it('kirmagan: chegaragacha kutilmoqda, keyin kechikmoqda (hozirgacha), smena tugasa — kelmadi', () => {
    expect(day([], at('08:00'))).toMatchObject({ status: 'PENDING', lateMinutes: 0 });
    expect(day([], at('09:05', 59))).toMatchObject({ status: 'PENDING', lateMinutes: 0 });
    expect(day([], at('09:20'))).toMatchObject({ status: 'MISSING', lateMinutes: 20 });
    expect(day([], at('18:00'))).toMatchObject({ status: 'ABSENT', lateMinutes: 0, workedMinutes: 0 });
    // Smena tugagach kirgan — smenaga kirmagan hisoblanadi.
    expect(day([ev('18:30', 'ONLINE')], at('19:00'))).toMatchObject({ status: 'ABSENT', checkInAt: null });
  });

  it('tanaffuslar smena ichida, ruxsatdan oshgani; ishlagan — faqat «Onlayn»; ketish — oxirgi «Oflayn»', () => {
    const events = [ev('09:02', 'ONLINE'), ev('11:00', 'BREAK'), ev('11:15', 'ONLINE'), ev('13:00', 'BREAK'), ev('14:10', 'ONLINE'), ev('18:05', 'OFFLINE')];
    const result = day(events, at('20:00'));
    expect(result).toMatchObject({ status: 'ON_TIME', breakCount: 2, breakMinutes: 85, breakOverMinutes: 25, earlyLeaveMinutes: 0, workedMinutes: 9 * 60 - 2 - 85 });
    expect(result.breaks).toEqual([
      { from: new Date(at('11:00')).toISOString(), to: new Date(at('11:15')).toISOString(), minutes: 15 },
      { from: new Date(at('13:00')).toISOString(), to: new Date(at('14:10')).toISOString(), minutes: 70 },
    ]);
    expect(result.checkOutAt).toBe(new Date(at('18:05')).toISOString());
  });

  it('davom etayotgan tanaffus: oxiri yo‘q, daqiqasi hozirgacha; ishda yoki tanaffusda — ketish yo‘q', () => {
    const result = day([ev('09:00', 'ONLINE'), ev('13:00', 'BREAK')], at('13:30', 40));
    expect(result.breaks).toEqual([{ from: new Date(at('13:00')).toISOString(), to: null, minutes: 30 }]);
    expect(result).toMatchObject({ breakMinutes: 30, breakOverMinutes: 0, checkOutAt: null, workedMinutes: 240 });
  });

  it('erta ketish: 17:30 da oflayn — 30 daq; 17:57 — chegarada (0); qaytib kelsa — yo‘q', () => {
    expect(day([ev('09:00', 'ONLINE'), ev('17:30', 'OFFLINE')], at('19:00'))).toMatchObject({ earlyLeaveMinutes: 30, checkOutAt: new Date(at('17:30')).toISOString() });
    expect(day([ev('09:00', 'ONLINE'), ev('17:57', 'OFFLINE')], at('19:00'))).toMatchObject({ earlyLeaveMinutes: 0 });
    expect(day([ev('09:00', 'ONLINE'), ev('17:00', 'OFFLINE'), ev('17:20', 'ONLINE'), ev('18:10', 'OFFLINE')], at('19:00')))
      .toMatchObject({ earlyLeaveMinutes: 0, checkOutAt: new Date(at('18:10')).toISOString(), workedMinutes: 9 * 60 - 20 });
  });

  it('smenadan oldingi tanaffus kesiladi; dam olish kuni — holat DAY_OFF, kirgan bo‘lsa vaqti ko‘rinadi; kelajak — faqat jadval', () => {
    const early = day([ev('08:30', 'ONLINE'), ev('08:50', 'BREAK'), ev('09:10', 'ONLINE')], at('10:00'));
    expect(early).toMatchObject({ status: 'ON_TIME', breakMinutes: 10, workedMinutes: 50 });
    expect(day([ev('10:00', 'ONLINE')], at('12:00'), null)).toMatchObject({ status: 'DAY_OFF', checkInAt: new Date(at('10:00')).toISOString(), workedMinutes: 0 });
    expect(day([], atClock('2026-12-15', '12:00'))).toMatchObject({ status: 'PENDING', checkInAt: null, workedMinutes: 0 });
  });

  it('jami: kechikish faqat «Kechikdi» kunlaridan, reja — smena tanaffussiz', () => {
    const late = day([ev('09:17', 'ONLINE'), ev('18:00', 'OFFLINE')], at('20:00'));
    const missing = day([], at('09:40'));
    const off = day([], at('20:00'), null);
    const totals = totalsOf([late, missing, off]);
    expect(totals).toMatchObject({ shifts: 2, present: 1, late: 1, lateMinutes: 17, missing: 1, absent: 0, plannedMinutes: 2 * 480, workedMinutes: late.workedMinutes });
  });
});
