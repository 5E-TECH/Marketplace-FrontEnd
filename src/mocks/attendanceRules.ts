import type { AttendanceBreak, AttendanceDay, AttendanceStatus, AttendanceTotals, ShiftTime } from '../features/shifts/model/shiftTypes';
import type { WorkState } from '../features/staff/model/operatorTypes';

/**
 * Davomat qoidalari (FE-63 taklifi, BE-88 uchun — docs/api-taklif/fe-63-smena-davomat.md §3). Mock backend shu sof
 * funksiyalar bilan hisoblaydi; backend ham aynan shunday hisoblashi taklif qilinadi:
 *  - kun va smena vaqti — Toshkent (UTC+5); tun smenasi yo'q (tugash boshlanishdan keyin);
 *  - kirish — kundagi birinchi «Onlayn» (smena tugashidan oldin); kechikish = kirish − boshlanish (to'liq daqiqa),
 *    chegaradan (`graceMinutes`, sukut 5) oshsa «Kechikdi», aks holda «O‘z vaqtida» va kechikish 0;
 *  - kirmagan: chegara o'tmagan — «Kutilmoqda», o'tgan — «Kechikmoqda» (kechikish hozirgacha o'sadi), smena tugagan —
 *    «Kelmadi»;
 *  - ishlagan va tanaffus — smena oralig'idagi (boshlanish … min(tugash, hozir)) «Onlayn» va «Tanaffus» vaqti; har tanaffus
 *    to'liq daqiqada, jami — tanaffuslar yig'indisi; ruxsatdan oshgani — `breakOverMinutes`;
 *  - ketish — oxirgi «Oflayn» (hozir ishda yoki tanaffusda — yo'q); erta ketish — smena tugaganda operator oflayn bo'lsa
 *    tugash − ketish, chegaradan oshsa.
 */

export interface StateEvent {
  at: number;
  state: WorkState;
}

const MINUTE = 60_000;
const DAY = 86_400_000;

/** Toshkent kuni va «HH:MM» → vaqt (ms). */
export const atClock = (date: string, clock: string) => Date.parse(`${date}T${clock}:00+05:00`);

const minutes = (ms: number) => Math.max(0, Math.floor(ms / MINUTE));
const iso = (ms: number) => new Date(ms).toISOString();

/** `t` paytdagi holat (hodisalar vaqt bo'yicha tartiblangan; birinchi hodisagacha — oflayn). */
export function stateAt(events: readonly StateEvent[], t: number): WorkState {
  let state: WorkState = 'OFFLINE';
  for (const event of events) {
    if (event.at > t) break;
    state = event.state;
  }
  return state;
}

/** [from, to) oralig'ida `state` bo'lgan bo'laklar (bir xil holat ketma-ket kelsa — bitta bo'lak). */
export function intervalsOf(events: readonly StateEvent[], state: WorkState, from: number, to: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  if (to <= from) return out;
  let current = stateAt(events, from);
  let since = from;
  for (const event of events) {
    if (event.at <= from) continue;
    if (event.at >= to) break;
    if (event.state === current) continue;
    if (current === state) out.push([since, event.at]);
    current = event.state;
    since = event.at;
  }
  if (current === state) out.push([since, to]);
  return out;
}

export interface DayInput {
  operatorId: string;
  name: string;
  date: string;
  shift: ShiftTime | null;
  events: readonly StateEvent[];
  now: number;
  graceMinutes: number;
}

/** Operator × kun davomati. */
export function deriveDay({ operatorId, name, date, shift, events, now, graceMinutes }: DayInput): AttendanceDay {
  const day: AttendanceDay = {
    operatorId, name, date, shift, status: shift ? 'PENDING' : 'DAY_OFF', checkInAt: null, checkOutAt: null, lateMinutes: 0,
    breakMinutes: 0, breakCount: 0, breakOverMinutes: 0, earlyLeaveMinutes: 0, workedMinutes: 0, breaks: [],
  };
  const dayStart = atClock(date, '00:00');
  const limit = Math.min(now, dayStart + DAY);
  // Kelajak kun — faqat jadval.
  if (limit <= dayStart) return day;
  const start = shift ? atClock(date, shift.start) : dayStart;
  const end = shift ? atClock(date, shift.end) : dayStart + DAY;

  const online = intervalsOf(events, 'ONLINE', dayStart, Math.min(limit, end));
  const checkIn = online.length ? online[0][0] : null;
  day.checkInAt = checkIn === null ? null : iso(checkIn);
  if (checkIn !== null && stateAt(events, limit) === 'OFFLINE') {
    const away = intervalsOf(events, 'OFFLINE', checkIn, limit).at(-1);
    if (away && away[1] === limit) day.checkOutAt = iso(away[0]);
  }
  if (!shift) return day;

  let status: AttendanceStatus;
  if (checkIn !== null) {
    const late = minutes(checkIn - start);
    status = late > graceMinutes ? 'LATE' : 'ON_TIME';
    day.lateMinutes = status === 'LATE' ? late : 0;
  } else if (now >= end) {
    status = 'ABSENT';
  } else if (now > start && minutes(now - start) > graceMinutes) {
    status = 'MISSING';
    day.lateMinutes = minutes(now - start);
  } else {
    status = 'PENDING';
  }
  day.status = status;

  const windowEnd = Math.min(end, now);
  day.workedMinutes = minutes(intervalsOf(events, 'ONLINE', start, windowEnd).reduce((sum, [from, to]) => sum + to - from, 0));
  const onBreakNow = now < end && stateAt(events, now) === 'BREAK';
  day.breaks = intervalsOf(events, 'BREAK', start, windowEnd).map(([from, to]): AttendanceBreak => ({
    from: iso(from),
    to: onBreakNow && to === windowEnd ? null : iso(to),
    minutes: minutes(to - from),
  }));
  day.breakCount = day.breaks.length;
  day.breakMinutes = day.breaks.reduce((sum, item) => sum + item.minutes, 0);
  day.breakOverMinutes = Math.max(0, day.breakMinutes - shift.breakMinutes);

  if (checkIn !== null && now >= end && stateAt(events, end - 1) === 'OFFLINE') {
    const left = intervalsOf(events, 'OFFLINE', checkIn, end).at(-1);
    const early = left && left[1] === end ? minutes(end - left[0]) : 0;
    day.earlyLeaveMinutes = early > graceMinutes ? early : 0;
  }
  return day;
}

/** Smena davomiyligi tanaffussiz (reja), daqiqa. */
export const plannedMinutes = (shift: ShiftTime) => Math.max(0, minutes(atClock('2000-01-01', shift.end) - atClock('2000-01-01', shift.start)) - shift.breakMinutes);

/** Kunlar jami: sanoq — kunlar, daqiqa — yig'indi (kechikish faqat «Kechikdi» kunlaridan). */
export function totalsOf(days: readonly AttendanceDay[]): AttendanceTotals {
  const count = (status: AttendanceStatus) => days.filter((day) => day.status === status).length;
  const sum = (pick: (day: AttendanceDay) => number) => days.reduce((total, day) => total + pick(day), 0);
  const onTime = count('ON_TIME');
  const late = count('LATE');
  return {
    shifts: days.filter((day) => day.shift).length,
    present: onTime + late,
    onTime,
    late,
    lateMinutes: sum((day) => (day.status === 'LATE' ? day.lateMinutes : 0)),
    missing: count('MISSING'),
    absent: count('ABSENT'),
    pending: count('PENDING'),
    breakMinutes: sum((day) => day.breakMinutes),
    breakOver: days.filter((day) => day.breakOverMinutes > 0).length,
    breakOverMinutes: sum((day) => day.breakOverMinutes),
    earlyLeave: days.filter((day) => day.earlyLeaveMinutes > 0).length,
    earlyLeaveMinutes: sum((day) => day.earlyLeaveMinutes),
    workedMinutes: sum((day) => day.workedMinutes),
    plannedMinutes: sum((day) => (day.shift ? plannedMinutes(day.shift) : 0)),
  };
}
