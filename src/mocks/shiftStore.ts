import type { Shift, ShiftTime } from '../features/shifts/model/shiftTypes';
import type { WorkState } from '../features/staff/model/operatorTypes';
import { addDays, tashkentDate } from '../shared/lib/tashkentTime';
import { atClock, type StateEvent } from './attendanceRules';
import { mockNow } from './mockClock';
import { MOCK_OPERATORS } from './orderStore';
import { seeded } from './utils';

/**
 * Smena jadvali va holat hodisalari (FE-63 mock «backend»i, BE-88 taklifi). Jadval — jamoa T-1 (Rustam Qodirov)
 * operatorlari, oxirgi 9 hafta va joriy hafta (keyingi hafta bo'sh — nazoratchi tuzadi). Hodisalar: o'tgan kunlar —
 * seed bo'yicha (kirish, ikki tanaffus, ketish; ba'zan kechikish, kelmaslik, erta ketish); bugun — operatorlarning
 * joriy holatiga mos («Hozir» yorlig'i bilan bir xil). Dilnoza R. (U-0003) bugun hali kirmagan: uning hodisalari faqat
 * ish joyidagi holat o'zgarishidan yoziladi (`recordMockStateEvent`).
 */

const MINUTE = 60_000;
export const MOCK_GRACE_MINUTES = 5;
const SEED_WEEKS = 9;
const RUSTAM = { id: 'U-0004', name: 'Rustam Qodirov' };

type Pattern = 'MORNING' | 'EVENING' | 'ROTA';
const PATTERN: Record<string, Pattern> = { 'U-0003': 'EVENING', 'U-1055': 'EVENING', 'U-1056': 'ROTA' };
const MORNING: ShiftTime = { start: '09:00', end: '18:00', breakMinutes: 60 };
const EVENING: ShiftTime = { start: '12:00', end: '21:00', breakMinutes: 60 };
const SATURDAY: ShiftTime = { start: '09:00', end: '14:00', breakMinutes: 15 };
/**
 * Bugungi kechikish, daqiqa (TC2 namunasi — 12:00 da «Kechikkanlar»: Zarina H. 26, Jamshid E. 17, Umida S. 14,
 * Lola A. 9; Feruza Y. — 3, chegaradan oshmaydi). Qolganlar — seed bo'yicha o'z vaqtida.
 */
const TODAY_LATE: Record<string, number> = { 'U-1060': 26, 'U-1053': 17, 'U-1061': 14, 'U-1054': 9, 'U-1066': 3 };

/** 0 — yakshanba … 6 — shanba. */
const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
export const mondayOf = (date: string) => addDays(date, -((weekday(date) + 6) % 7));

function patternShift(operatorId: string, date: string): ShiftTime | null {
  const day = weekday(date);
  switch (PATTERN[operatorId] ?? 'MORNING') {
    case 'EVENING':
      return day >= 1 && day <= 5 ? EVENING : null;
    case 'ROTA':
      return [1, 2, 4, 5].includes(day) ? MORNING : day === 6 ? SATURDAY : null;
    default:
      return day >= 1 && day <= 5 ? MORNING : day === 6 ? SATURDAY : null;
  }
}

/** O'tgan kun: kirish (ko'pincha o'z vaqtida), ikki tanaffus, ketish; 4% — kelmagan, 8% — erta ketgan. */
function pastDayEvents(operatorId: string, date: string, shift: ShiftTime | null): StateEvent[] {
  if (!shift) return [];
  const key = `${operatorId}:${date}`;
  if (seeded(`${key}:absent`, 0, 99) < 4) return [];
  const start = atClock(date, shift.start);
  const end = atClock(date, shift.end);
  const roll = seeded(`${key}:late`, 0, 99);
  const late = roll < 70 ? seeded(`${key}:early`, -12, 4) : roll < 92 ? seeded(`${key}:l1`, 6, 18) : seeded(`${key}:l2`, 19, 45);
  const events: StateEvent[] = [{ at: start + late * MINUTE, state: 'ONLINE' }];
  if (end - start >= 6 * 60 * MINUTE) {
    const first = start + seeded(`${key}:b1`, 100, 140) * MINUTE;
    events.push({ at: first, state: 'BREAK' }, { at: first + seeded(`${key}:b1l`, 8, 18) * MINUTE, state: 'ONLINE' });
    const lunch = start + seeded(`${key}:b2`, 210, 250) * MINUTE;
    const length = Math.max(10, seeded(`${key}:b2l`, shift.breakMinutes - 30, shift.breakMinutes + 20));
    events.push({ at: lunch, state: 'BREAK' }, { at: lunch + length * MINUTE, state: 'ONLINE' });
  } else {
    const pause = start + seeded(`${key}:b1`, 110, 150) * MINUTE;
    events.push({ at: pause, state: 'BREAK' }, { at: pause + seeded(`${key}:b1l`, 8, 20) * MINUTE, state: 'ONLINE' });
  }
  const leave = seeded(`${key}:out`, 0, 99) < 8 ? -seeded(`${key}:early-out`, 20, 50) : seeded(`${key}:over`, -3, 15);
  events.push({ at: end + leave * MINUTE, state: 'OFFLINE' });
  return events;
}

/**
 * Bugun: operatorning joriy holati (`MOCK_OPERATORS` — holat va «qachondan») bilan mos. Holat bugun o'zgarmagan
 * (kechadan oflayn) — kirmagan.
 */
function todayEvents(item: (typeof MOCK_OPERATORS)[number], shift: ShiftTime | null, today: string, now: number): StateEvent[] {
  if (item.id === 'U-0003' || item.since === undefined) return [];
  const since = now - item.since * MINUTE;
  const dayStart = atClock(today, '00:00');
  if (since < dayStart) return [];
  const state = item.state ?? 'OFFLINE';
  const key = `${item.id}:${today}`;
  const start = shift ? atClock(today, shift.start) : since - 60 * MINUTE;
  let checkIn = start + (TODAY_LATE[item.id] ?? seeded(`${key}:early`, -10, 2)) * MINUTE;
  if (state === 'ONLINE') {
    if (checkIn >= since - 10 * MINUTE) return [{ at: Math.min(checkIn, since), state: 'ONLINE' }];
    const pause = Math.min(seeded(`${key}:pause`, 12, 30), Math.floor((since - checkIn) / MINUTE) - 5);
    return [{ at: checkIn, state: 'ONLINE' }, { at: since - pause * MINUTE, state: 'BREAK' }, { at: since, state: 'ONLINE' }];
  }
  if (checkIn >= since - 5 * MINUTE) checkIn = Math.max(dayStart, since - 30 * MINUTE);
  return [{ at: checkIn, state: 'ONLINE' }, { at: since, state }];
}

interface Store {
  shifts: Map<string, Shift>;
  events: Map<string, StateEvent[]>;
}

let store: Store | null = null;
const slot = (operatorId: string, date: string) => `${operatorId}|${date}`;

function build(now: number): Store {
  const today = tashkentDate(now);
  const first = addDays(mondayOf(today), -7 * SEED_WEEKS);
  const last = addDays(mondayOf(today), 6);
  const shifts = new Map<string, Shift>();
  const events = new Map<string, StateEvent[]>();
  for (const item of MOCK_OPERATORS) {
    const list: StateEvent[] = [];
    for (let date = first; date <= last; date = addDays(date, 1)) {
      const shift = patternShift(item.id, date);
      if (shift) {
        // Jadval tuzilgan vaqt: o'sha haftadan oldingi juma, 17:00.
        const updatedAt = new Date(atClock(addDays(mondayOf(date), -3), '17:00')).toISOString();
        shifts.set(slot(item.id, date), { operatorId: item.id, date, ...shift, updatedAt, updatedBy: RUSTAM });
      }
      if (date < today) list.push(...pastDayEvents(item.id, date, shift));
      else if (date === today) list.push(...todayEvents(item, shift, today, now));
    }
    events.set(item.id, list.filter((event) => event.at <= now).sort((a, b) => a.at - b.at));
  }
  return { shifts, events };
}

function current(): Store {
  store ??= build(mockNow());
  return store;
}

export function resetMockShifts(): void {
  store = null;
}

export function mockShiftOf(operatorId: string, date: string): Shift | null {
  return current().shifts.get(slot(operatorId, date)) ?? null;
}

export function mockShiftsBetween(operatorIds: ReadonlySet<string>, from: string, to: string): Shift[] {
  return [...current().shifts.values()]
    .filter((shift) => operatorIds.has(shift.operatorId) && shift.date >= from && shift.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date) || a.operatorId.localeCompare(b.operatorId));
}

export function setMockShift(shift: Shift): void {
  current().shifts.set(slot(shift.operatorId, shift.date), shift);
}

export function removeMockShift(operatorId: string, date: string): boolean {
  return current().shifts.delete(slot(operatorId, date));
}

export function mockStateEvents(operatorId: string): readonly StateEvent[] {
  return current().events.get(operatorId) ?? [];
}

/** Holat o'zgardi (operator ish joyida, nazoratchi yoki test): hodisa jurnaliga — davomat shundan hisoblanadi. */
export function recordMockStateEvent(operatorId: string, state: WorkState, at: number = mockNow()): void {
  const list = [...mockStateEvents(operatorId), { at, state }].sort((a, b) => a.at - b.at);
  current().events.set(operatorId, list);
}
