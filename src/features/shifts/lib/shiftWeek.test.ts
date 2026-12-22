import { describe, expect, it } from 'vitest';
import { translate } from '../../../shared/i18n/useTranslation';
import { shiftSlot } from '../api/shiftsApi';
import type { Shift, ShiftTime } from '../model/shiftTypes';
import { copyWeekOps, ddmm, hoursText, isOvernight, mondayOf, parseWeek, planShiftOps, shiftLength, shiftProblem, weekDates, weekdayIndex } from './shiftWeek';

/** FE-63: hafta (dushanbadan), smena qoidalari (backend BE-88 bilan bir xil) va jadvalga yuboriladigan so'rovlar. */
const DAY: ShiftTime = { start: '09:00', end: '18:00' };
const EVENING: ShiftTime = { start: '12:00', end: '21:00' };

let seq = 100;
const shift = (operatorId: string, date: string, time: ShiftTime, comment: string | null = null): Shift => ({
  id: String((seq += 1)),
  operatorId,
  operatorName: null,
  date,
  ...time,
  startsAt: `${date}T04:00:00.000Z`,
  endsAt: `${date}T13:00:00.000Z`,
  comment,
  createdBy: 'user:28',
  updatedBy: 'user:28',
  updatedAt: '2026-12-12T12:00:00.000Z',
});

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

  it('smena: 1–16 soat; tugash ≤ boshlanish — tungi smena (ertasi kuni tugaydi)', () => {
    expect(shiftProblem(DAY)).toBeNull();
    expect(shiftLength(DAY)).toBe(540);
    expect(isOvernight(DAY)).toBe(false);
    expect(shiftProblem({ start: '22:00', end: '06:00' })).toBeNull();
    expect(shiftLength({ start: '22:00', end: '06:00' })).toBe(480);
    expect(isOvernight({ start: '22:00', end: '06:00' })).toBe(true);
    expect(shiftProblem({ start: '09:00', end: '09:45' })).toBe('length');
    expect(shiftProblem({ start: '06:00', end: '23:00' })).toBe('length');
    // tugash = boshlanish — 24 soat (tungi), 16 dan oshadi
    expect(shiftProblem({ start: '09:00', end: '09:00' })).toBe('length');
    expect(shiftProblem({ start: '08:00', end: '00:00' })).toBeNull();
  });

  it('vaqt matni: haftalik soat kunga aylanmaydi («40 soat», «37 soat 30 daq»)', () => {
    const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) => translate('uz', key, params);
    expect(hoursText(t, 2400)).toBe('40 soat');
    expect(hoursText(t, 2250)).toBe('37 soat 30 daq');
    expect(hoursText(t, 26)).toBe('26 daq');
    expect(hoursText(t, -5)).toBe('0 daq');
  });

  it('oynadan saqlash: yangi kun — POST, bor smena — faqat o‘zgargan maydon (PATCH), dam olish — DELETE', () => {
    const existing = new Map<string, Shift>([
      ['2026-12-17', shift('22', '2026-12-17', DAY)],
      ['2026-12-18', shift('22', '2026-12-18', EVENING, 'kechki navbat')],
    ]);
    const find = (date: string) => existing.get(date) ?? null;
    expect(planShiftOps({ operatorId: '22', date: '2026-12-16', value: DAY, comment: '  ', applyWeekdays: false, existing: find }))
      .toEqual([{ kind: 'create', body: { operatorId: '22', date: '2026-12-16', start: '09:00', end: '18:00' } }]);
    // «du–ju ga ham»: shu kundan jumagacha; 17.12 — o'zgarmagan (yuborilmaydi), 18.12 — boshlanish va izoh.
    const ops = planShiftOps({ operatorId: '22', date: '2026-12-16', value: DAY, comment: '', applyWeekdays: true, existing: find });
    expect(ops).toEqual([
      { kind: 'update', id: existing.get('2026-12-18')?.id, date: '2026-12-18', body: { start: '09:00', end: '18:00', comment: null } },
      { kind: 'create', body: { operatorId: '22', date: '2026-12-16', start: '09:00', end: '18:00' } },
    ]);
    expect(planShiftOps({ operatorId: '22', date: '2026-12-18', value: EVENING, comment: ' kechki navbat ', applyWeekdays: false, existing: find })).toEqual([]);
    expect(planShiftOps({ operatorId: '22', date: '2026-12-17', value: DAY, comment: 'yangi izoh', applyWeekdays: false, existing: find }))
      .toEqual([{ kind: 'update', id: existing.get('2026-12-17')?.id, date: '2026-12-17', body: { comment: 'yangi izoh' } }]);
    expect(planShiftOps({ operatorId: '22', date: '2026-12-14', value: null, comment: '', applyWeekdays: true, existing: find }).map((op) => [op.kind, op.kind === 'create' ? op.body.date : op.date]))
      .toEqual([['delete', '2026-12-17'], ['delete', '2026-12-18']]);
  });

  it('«O‘tgan haftadan nusxa»: faqat o‘zgaradigan kataklar, bugundan oldingilarsiz; smenasiz kun — o‘chiriladi', () => {
    const previous = new Map<string, Shift>([
      [shiftSlot('A', '2026-12-07'), shift('A', '2026-12-07', DAY)],
      [shiftSlot('A', '2026-12-10'), shift('A', '2026-12-10', DAY)],
      [shiftSlot('A', '2026-12-11'), shift('A', '2026-12-11', EVENING, 'izoh ko‘chmaydi')],
      [shiftSlot('B', '2026-12-12'), shift('B', '2026-12-12', DAY)],
    ]);
    const a18 = shift('A', '2026-12-18', DAY);
    const b20 = shift('B', '2026-12-20', EVENING);
    const current = new Map<string, Shift>([
      [shiftSlot('A', '2026-12-17'), shift('A', '2026-12-17', DAY)],
      [shiftSlot('A', '2026-12-18'), a18],
      [shiftSlot('B', '2026-12-19'), shift('B', '2026-12-19', DAY)],
      [shiftSlot('B', '2026-12-20'), b20],
    ]);
    expect(copyWeekOps(previous, current, ['A', 'B'], '2026-12-14', '2026-12-16', shiftSlot)).toEqual([
      // B: 20.12 — o'tgan yakshanba smenasiz → o'chiriladi (avval o'chirish).
      { kind: 'delete', id: b20.id, date: '2026-12-20' },
      // A: 14.12 (dushanba) — o'tgan kun, tegilmaydi; 17.12 bir xil; 18.12 kechki smenaga.
      { kind: 'update', id: a18.id, date: '2026-12-18', body: { start: '12:00', end: '21:00' } },
    ]);
  });
});
