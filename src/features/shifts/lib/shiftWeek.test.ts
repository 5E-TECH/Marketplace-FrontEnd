import { describe, expect, it } from 'vitest';
import { translate } from '../../../shared/i18n/useTranslation';
import { shiftSlot } from '../api/shiftsApi';
import type { ShiftTime } from '../model/shiftTypes';
import { copyWeekInputs, ddmm, hoursText, mondayOf, parseWeek, shiftInputs, shiftProblem, shiftWorkMinutes, weekDates, weekdayIndex } from './shiftWeek';

/** FE-63: hafta (dushanbadan), smena qoidalari (backend bilan bir xil) va jadvalga yuboriladigan kataklar. */
const DAY: ShiftTime = { start: '09:00', end: '18:00', breakMinutes: 60 };
const EVENING: ShiftTime = { start: '12:00', end: '21:00', breakMinutes: 60 };

describe('FE-63: hafta va smena qoidalari', () => {
  it('hafta dushanbadan; URL dagi noto‘g‘ri sana — joriy hafta', () => {
    expect(weekdayIndex('2026-12-14')).toBe(0);
    expect(weekdayIndex('2026-12-20')).toBe(6);
    expect(mondayOf('2026-12-16')).toBe('2026-12-14');
    expect(mondayOf('2026-12-20')).toBe('2026-12-14');
    expect(weekDates('2026-12-28')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
    expect(parseWeek('2026-12-24', '2026-12-16')).toBe('2026-12-21');
    expect(parseWeek('2026-02-30', '2026-12-16')).toBe('2026-12-14');
    expect(parseWeek('kecha', '2026-12-16')).toBe('2026-12-14');
    expect(parseWeek(null, '2026-12-16')).toBe('2026-12-14');
    expect(ddmm('2026-12-07')).toBe('07.12');
  });

  it('smena: tugash keyin, 1–12 soat, tanaffus smenadan qisqa va 3 soatgacha', () => {
    expect(shiftProblem(DAY)).toBeNull();
    expect(shiftProblem({ start: '18:00', end: '09:00', breakMinutes: 0 })).toBe('order');
    expect(shiftProblem({ start: '09:00', end: '09:00', breakMinutes: 0 })).toBe('order');
    expect(shiftProblem({ start: '09:00', end: '09:45', breakMinutes: 0 })).toBe('length');
    expect(shiftProblem({ start: '08:00', end: '20:15', breakMinutes: 60 })).toBe('length');
    expect(shiftProblem({ start: '09:00', end: '10:00', breakMinutes: 60 })).toBe('break');
    expect(shiftProblem({ start: '08:00', end: '20:00', breakMinutes: 195 })).toBe('break');
    expect(shiftWorkMinutes(DAY)).toBe(480);
    expect(shiftWorkMinutes({ start: '09:00', end: '14:00', breakMinutes: 15 })).toBe(285);
  });

  it('vaqt matni: haftalik soat kunga aylanmaydi («40 soat», «37 soat 30 daq»)', () => {
    const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) => translate('uz', key, params);
    expect(hoursText(t, 2400)).toBe('40 soat');
    expect(hoursText(t, 2250)).toBe('37 soat 30 daq');
    expect(hoursText(t, 26)).toBe('26 daq');
    expect(hoursText(t, -5)).toBe('0 daq');
  });

  it('oynadan saqlash: «du–ju ga ham» — shu kundan jumagacha, o‘tgan kunlarsiz; dam olish — dayOff', () => {
    expect(shiftInputs('U-1', '2026-12-16', DAY, false, '2026-12-16')).toEqual([{ operatorId: 'U-1', date: '2026-12-16', ...DAY }]);
    expect(shiftInputs('U-1', '2026-12-16', DAY, true, '2026-12-16').map((item) => item.date)).toEqual(['2026-12-16', '2026-12-17', '2026-12-18']);
    expect(shiftInputs('U-1', '2026-12-21', null, true, '2026-12-16')).toEqual(
      ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25'].map((date) => ({ operatorId: 'U-1', date, dayOff: true })),
    );
    expect(shiftInputs('U-1', '2026-12-15', DAY, false, '2026-12-16')).toEqual([]);
  });

  it('«O‘tgan haftadan nusxa»: faqat o‘zgaradigan kataklar, bugundan oldingilarsiz; smenasiz kun — dam olish', () => {
    const previous = new Map<string, ShiftTime>([
      [shiftSlot('A', '2026-12-07'), DAY],
      [shiftSlot('A', '2026-12-10'), DAY],
      [shiftSlot('A', '2026-12-11'), EVENING],
      [shiftSlot('B', '2026-12-12'), DAY],
    ]);
    const current = new Map<string, ShiftTime>([
      [shiftSlot('A', '2026-12-17'), DAY],
      [shiftSlot('A', '2026-12-18'), DAY],
      [shiftSlot('B', '2026-12-19'), DAY],
      [shiftSlot('B', '2026-12-20'), EVENING],
    ]);
    const items = copyWeekInputs(previous, current, ['A', 'B'], '2026-12-14', '2026-12-16', shiftSlot);
    expect(items).toEqual([
      // A: 14.12 (dushanba) — o'tgan kun, tegilmaydi; 17.12 bir xil; 18.12 kechki smenaga.
      { operatorId: 'A', date: '2026-12-18', ...EVENING },
      // B: 19.12 bir xil; 20.12 — o'tgan yakshanba smenasiz → dam olish.
      { operatorId: 'B', date: '2026-12-20', dayOff: true },
    ]);
  });
});
