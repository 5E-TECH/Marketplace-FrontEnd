import type { WorkState } from '../features/staff/model/operatorTypes';
import { addDays, tashkentDate } from '../shared/lib/tashkentTime';
import { atClock, shiftTimes, type StateEvent } from './attendanceRules';
import { mockNow } from './mockClock';
import { MOCK_OPERATORS } from './orderStore';
import { seeded } from './utils';

/**
 * Smena jadvali va holat jurnali (FE-63 mock «backend»i, BE-88: `lead.operator_shift`, `lead.operator_state_log`).
 * Jadval — jamoa T-1 (Rustam Qodirov) operatorlari, oxirgi 9 hafta va joriy hafta (keyingi hafta bo'sh — nazoratchi
 * tuzadi). Jurnal: o'tgan kunlar — seed bo'yicha (kelish, ikki tanaffus, ketish; ba'zan kechikish va kelmaslik); bugun —
 * operatorlarning joriy holatiga mos («Hozir» yorlig'i bilan bir xil). Dilnoza R. (U-0003) bugun hali kelmagan: uning
 * yozuvlari faqat ish joyidagi holat o'zgarishidan (`recordMockStateEvent`). Smena ID — raqam (backend BIGINT).
 */

const MINUTE = 60_000;
const SEED_WEEKS = 9;
const RUSTAM = 'U-0004';

export interface MockShift {
  id: string;
  operatorId: string;
  date: string;
  startsAt: number;
  endsAt: number;
  comment: string | null;
  createdBy: string | null;
  updatedBy: string | null;
  updatedAt: number;
}

type Pattern = 'MORNING' | 'EVENING' | 'ROTA';
const PATTERN: Record<string, Pattern> = { 'U-0003': 'EVENING', 'U-1055': 'EVENING', 'U-1056': 'ROTA' };
type Window = readonly [start: string, end: string];
const MORNING: Window = ['09:00', '18:00'];
const EVENING: Window = ['12:00', '21:00'];
const SATURDAY: Window = ['09:00', '14:00'];
/**
 * Bugungi kelish, smena boshidan daqiqa (TC2 namunasi, chegara 10 — 12:00 da «Kechikkanlar»: Zarina H. 26, Jamshid E.
 * 17, Umida S. 12; Lola A. — aynan 10, Feruza Y. — 3: chegaradan oshmaydi). Qolganlar — seed bo'yicha o'z vaqtida.
 */
const TODAY_LATE: Record<string, number> = { 'U-1060': 26, 'U-1053': 17, 'U-1061': 12, 'U-1054': 10, 'U-1066': 3 };

/** 0 — yakshanba … 6 — shanba. */
const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
const mondayOf = (date: string) => addDays(date, -((weekday(date) + 6) % 7));

function patternShift(operatorId: string, date: string): Window | null {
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

/** O'tgan kun: kelish (ko'pincha o'z vaqtida), ikki tanaffus, ketish; 4% — kelmagan. */
function pastDayEvents(operatorId: string, date: string, shift: Window | null): StateEvent[] {
  if (!shift) return [];
  const key = `${operatorId}:${date}`;
  if (seeded(`${key}:absent`, 0, 99) < 4) return [];
  const start = atClock(date, shift[0]);
  const end = atClock(date, shift[1]);
  const roll = seeded(`${key}:late`, 0, 99);
  const late = roll < 70 ? seeded(`${key}:early`, -12, 4) : roll < 92 ? seeded(`${key}:l1`, 6, 18) : seeded(`${key}:l2`, 19, 45);
  const events: StateEvent[] = [{ at: start + late * MINUTE, state: 'ONLINE' }];
  if (end - start >= 6 * 60 * MINUTE) {
    const first = start + seeded(`${key}:b1`, 100, 140) * MINUTE;
    events.push({ at: first, state: 'BREAK' }, { at: first + seeded(`${key}:b1l`, 8, 18) * MINUTE, state: 'ONLINE' });
    const lunch = start + seeded(`${key}:b2`, 210, 250) * MINUTE;
    events.push({ at: lunch, state: 'BREAK' }, { at: lunch + seeded(`${key}:b2l`, 30, 80) * MINUTE, state: 'ONLINE' });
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
 * (kechadan oflayn) — kelmagan.
 */
function todayEvents(item: (typeof MOCK_OPERATORS)[number], shift: Window | null, today: string, now: number): StateEvent[] {
  if (item.id === 'U-0003' || item.since === undefined) return [];
  const since = now - item.since * MINUTE;
  const dayStart = atClock(today, '00:00');
  if (since < dayStart) return [];
  const state = item.state ?? 'OFFLINE';
  const key = `${item.id}:${today}`;
  const start = shift ? atClock(today, shift[0]) : since - 60 * MINUTE;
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
  shifts: Map<string, MockShift>;
  events: Map<string, StateEvent[]>;
  seq: number;
}

let store: Store | null = null;

function build(now: number): Store {
  const today = tashkentDate(now);
  const first = addDays(mondayOf(today), -7 * SEED_WEEKS);
  const last = addDays(mondayOf(today), 6);
  const shifts = new Map<string, MockShift>();
  const events = new Map<string, StateEvent[]>();
  let seq = 1000;
  for (const item of MOCK_OPERATORS) {
    const list: StateEvent[] = [];
    for (let date = first; date <= last; date = addDays(date, 1)) {
      const window = patternShift(item.id, date);
      const times = window ? shiftTimes(date, window[0], window[1]) : null;
      if (times) {
        // Jadval tuzilgan vaqt: o'sha haftadan oldingi juma, 17:00.
        const updatedAt = atClock(addDays(mondayOf(date), -3), '17:00');
        seq += 1;
        shifts.set(String(seq), { id: String(seq), operatorId: item.id, date, ...times, comment: null, createdBy: RUSTAM, updatedBy: RUSTAM, updatedAt });
      }
      if (date < today) list.push(...pastDayEvents(item.id, date, window));
      else if (date === today) list.push(...todayEvents(item, window, today, now));
    }
    events.set(item.id, list.filter((event) => event.at <= now).sort((a, b) => a.at - b.at));
  }
  return { shifts, events, seq };
}

function current(): Store {
  store ??= build(mockNow());
  return store;
}

export function resetMockShifts(): void {
  store = null;
}

/** Backend tartibi: sana, boshlanish, ID. `operators` — null: hammasi. */
export function mockShiftsBetween(operators: readonly string[] | null, from: string, to: string): MockShift[] {
  const allowed = operators ? new Set(operators) : null;
  return [...current().shifts.values()]
    .filter((shift) => (!allowed || allowed.has(shift.operatorId)) && shift.date >= from && shift.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date) || a.startsAt - b.startsAt || Number(a.id) - Number(b.id));
}

export const mockShiftById = (id: string): MockShift | null => current().shifts.get(id) ?? null;

/** Shu operatorning `[startsAt, endsAt)` bilan kesishgan boshqa smenasi (backend `saveChecked`). */
export function mockShiftOverlap(operatorId: string, startsAt: number, endsAt: number, exceptId: string | null): MockShift | null {
  return [...current().shifts.values()].find((shift) => shift.operatorId === operatorId && shift.id !== exceptId && shift.startsAt < endsAt && shift.endsAt > startsAt) ?? null;
}

/** Bir operatorga bir kunda bitta smena (`uq_lead_operator_shift_day`). */
export function mockShiftDayTaken(operatorId: string, date: string, exceptId: string | null): boolean {
  return [...current().shifts.values()].some((shift) => shift.operatorId === operatorId && shift.date === date && shift.id !== exceptId);
}

export function saveMockShift(input: Omit<MockShift, 'id'> & { id?: string }): MockShift {
  const data = current();
  const id = input.id ?? String((data.seq += 1));
  const row: MockShift = { ...input, id };
  data.shifts.set(id, row);
  return row;
}

export function removeMockShift(id: string): MockShift | null {
  const row = mockShiftById(id);
  if (row) current().shifts.delete(id);
  return row;
}

export function mockStateEvents(operatorId: string): readonly StateEvent[] {
  return current().events.get(operatorId) ?? [];
}

/** Holat o'zgardi (operator ish joyida, nazoratchi yoki test): jurnalga — smena hisobi shundan (BE-88 `operator_state_log`). */
export function recordMockStateEvent(operatorId: string, state: WorkState, at: number = mockNow()): void {
  const list = [...mockStateEvents(operatorId), { at, state }].sort((a, b) => a.at - b.at);
  current().events.set(operatorId, list);
}
