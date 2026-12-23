import { describe, expect, it } from 'vitest';
import { atClock, calcShift, shiftTimes, type StateEvent } from './attendanceRules';

/**
 * FE-63 (OPR-9): smena hisobi — mock «backend»i backend BE-88 `operator-shift-calc.ts` ko'chirmasi bilan hisoblaydi.
 * Misollar backend `operator-shift-calc.spec.ts` dagidek (2026-12-23, Toshkent vaqti) — mock va server bir xil son beradi.
 */
const at = (hour: number, minute = 0, day = 23) => atClock(`2026-12-${day}`, `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`);
const window = { arrivalFrom: at(0), startsAt: at(9), endsAt: at(18) };
const ev = (state: StateEvent['state'], hour: number, minute = 0, day = 23): StateEvent => ({ state, at: at(hour, minute, day) });
const evening = at(20);

describe('FE-63: smena hisobi (backend BE-88 bilan bir xil)', () => {
  it('TC1: smena 09:00, onlayn 09:12, chegara 10 → kechikish 12 daqiqa', () => {
    const r = calcShift(window, [ev('ONLINE', 9, 12)], 10, evening);
    expect(r.arrivedAt).toBe(at(9, 12));
    expect(r).toMatchObject({ late: true, lateMinutes: 12, absent: false, status: 'FINISHED' });
  });

  it('chegara ichida (09:10, chegara 10) — kechikish emas; 09:11 — 11; chegara 15 da 12 daqiqa — kechikish emas', () => {
    expect(calcShift(window, [ev('ONLINE', 9, 10)], 10, evening)).toMatchObject({ late: false, lateMinutes: 0 });
    expect(calcShift(window, [ev('ONLINE', 9, 11)], 10, evening)).toMatchObject({ late: true, lateMinutes: 11 });
    expect(calcShift(window, [ev('ONLINE', 9, 12)], 15, evening).late).toBe(false);
  });

  it('TC2: ikki tanaffus 15 + 20 → jami 35 daqiqa, «Ishda» = smena − tanaffus', () => {
    const r = calcShift(window, [ev('ONLINE', 8, 55), ev('BREAK', 11), ev('ONLINE', 11, 15), ev('BREAK', 14), ev('ONLINE', 14, 20), ev('OFFLINE', 18)], 10, evening);
    expect(r).toMatchObject({ late: false, lateMinutes: 0, breakCount: 2, breakMinutes: 35, onlineMinutes: 9 * 60 - 35 });
  });

  it('smenadan tashqari tanaffus kesiladi; tugamagan tanaffus — hozirgacha', () => {
    const r = calcShift(window, [ev('ONLINE', 8), ev('BREAK', 8, 50), ev('ONLINE', 9, 5), ev('BREAK', 17, 50)], 10, at(18, 30));
    expect(r).toMatchObject({ breakCount: 2, breakMinutes: 15, late: false });
    expect(calcShift(window, [ev('ONLINE', 9), ev('BREAK', 12)], 10, at(12, 7))).toMatchObject({ status: 'ACTIVE', breakMinutes: 7, absent: false });
  });

  it('kelmadi: smena tugadi, «Onlayn» yo‘q; boshqa kungi «Onlayn» hisobga kirmaydi; boshlanmagan — PLANNED', () => {
    const r = calcShift(window, [ev('ONLINE', 10, 0, 22), ev('OFFLINE', 18, 0, 22), ev('BREAK', 9, 30)], 10, evening);
    expect(r).toMatchObject({ arrivedAt: null, absent: true, late: false, lateMinutes: 0 });
    expect(calcShift(window, [], 10, at(8))).toMatchObject({ status: 'PLANNED', absent: false });
    // Davom etayotgan smenada hali kelmagan — kechikish soni yo'q (faqat kelgandan keyin).
    expect(calcShift(window, [], 10, at(9, 40))).toMatchObject({ status: 'ACTIVE', arrivedAt: null, late: false, lateMinutes: 0, absent: false });
  });

  it('kun boshida allaqachon «Onlayn» — kelish kun boshi', () => {
    const r = calcShift(window, [ev('ONLINE', 23, 0, 22)], 10, evening);
    expect(r.arrivedAt).toBe(at(0));
    expect(r.late).toBe(false);
  });

  it('ketma-ket tungi smenalar — oldingi smenadan qolgan «Onlayn» kelish emas (22:45 → 45 daqiqa)', () => {
    const night = { arrivalFrom: at(6), startsAt: at(22), endsAt: at(6, 0, 24) };
    const events = [ev('ONLINE', 22, 0, 22), ev('OFFLINE', 6), ev('ONLINE', 22, 45)];
    const r = calcShift(night, events, 10, at(7, 0, 24));
    expect(r.arrivedAt).toBe(at(22, 45));
    expect(r).toMatchObject({ late: true, lateMinutes: 45 });
    expect(calcShift({ ...night, arrivalFrom: at(0) }, events, 10, at(7, 0, 24)).late).toBe(false);
  });

  it('smena vaqtlari: tungi smena ertasi kunga; 1–16 soatdan tashqari — null (backend 400)', () => {
    expect(shiftTimes('2026-12-23', '09:00', '18:00')).toEqual({ startsAt: at(9), endsAt: at(18) });
    expect(shiftTimes('2026-12-23', '22:00', '06:00')).toEqual({ startsAt: at(22), endsAt: at(6, 0, 24) });
    expect(shiftTimes('2026-12-23', '09:00', '09:30')).toBeNull();
    expect(shiftTimes('2026-12-23', '06:00', '23:00')).toBeNull();
  });
});
