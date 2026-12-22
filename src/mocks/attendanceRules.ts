import type { ShiftStatus } from '../features/shifts/model/shiftTypes';
import type { WorkState } from '../features/staff/model/operatorTypes';
import { addDays } from '../shared/lib/tashkentTime';

/**
 * Smena hisobi — backend BE-88 ning aynan ko'chirmasi (`apps/lead-service/src/operator-shift-calc.ts`, `shiftTimes`):
 * mock «backend»i shu sof funksiyalar bilan hisoblaydi.
 *  - Smena lahzalari: Toshkent (UTC+5); tugash ≤ boshlanish — ertasi kuni (tungi smena); davomiyligi 1–16 soat.
 *  - Kelish — kelish oynasidagi (`max(kun boshi 00:00, oldingi smena tugashi)` … smena oxiri) birinchi «Onlayn» lahzasi;
 *    oyna boshida allaqachon «Onlayn» bo'lsa — oyna boshi.
 *  - Kechikish = kelish − smena boshi (butun daqiqa, pastga), faqat chegaradan OSHSA; oshsa — to'liq farq.
 *  - Tanaffus — smena oralig'idagi «Tanaffus» bo'laklari (chetlari kesiladi; tugamagan — hozirgacha); soni — bo'laklar,
 *    daqiqasi — yig'indi millisekunddan yaxlitlanadi. «Ishda» — shu oraliqdagi «Onlayn» vaqti.
 *  - Holat: `PLANNED` (boshlanmagan), `ACTIVE` (davom etmoqda), `FINISHED`; «Kelmadi» — tugagan va kelish yo'q.
 */

export interface StateEvent {
  at: number;
  state: WorkState;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Toshkent kuni va «HH:mm» → lahza (ms). */
export const atClock = (date: string, clock: string) => Date.parse(`${date}T${clock}:00+05:00`);
export const tashkentDayStart = (date: string) => atClock(date, '00:00');

const minuteOf = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));

/** Backend `shiftTimes`: lahzalar; davomiylik 1–16 soatdan tashqari — `null` (400). */
export function shiftTimes(date: string, start: string, end: string): { startsAt: number; endsAt: number } | null {
  const overnight = minuteOf(end) <= minuteOf(start);
  const startsAt = atClock(date, start);
  const endsAt = atClock(overnight ? addDays(date, 1) : date, end);
  const length = endsAt - startsAt;
  return length < HOUR || length > 16 * HOUR ? null : { startsAt, endsAt };
}

interface Segment {
  state: WorkState;
  from: number;
  to: number;
}

/** Holat oraliqlari: har voqeadan keyingisigacha (oxirgisi — `now` gacha). Birinchi voqeagacha — oflayn. */
export function stateSegments(events: readonly StateEvent[], now: number): Segment[] {
  const sorted = [...events].sort((a, b) => a.at - b.at);
  const result: Segment[] = [];
  sorted.forEach((event, index) => {
    const from = event.at;
    const to = Math.min(sorted[index + 1]?.at ?? now, now);
    if (to <= from) return;
    const last = result[result.length - 1];
    // bir xil holat ketma-ket kelsa (takror yozuv) — bitta oraliq
    if (last && last.state === event.state && last.to === from) last.to = to;
    else result.push({ state: event.state, from, to });
  });
  return result;
}

const overlap = (segment: Segment, from: number, to: number) => Math.max(0, Math.min(segment.to, to) - Math.max(segment.from, from));

export interface ShiftWindow {
  arrivalFrom: number;
  startsAt: number;
  endsAt: number;
}

export interface ShiftCalc {
  status: ShiftStatus;
  arrivedAt: number | null;
  lateMinutes: number;
  late: boolean;
  absent: boolean;
  breakCount: number;
  breakMinutes: number;
  onlineMinutes: number;
}

export function calcShift(window: ShiftWindow, events: readonly StateEvent[], thresholdMinutes: number, now: number): ShiftCalc {
  const { startsAt: start, endsAt: end } = window;
  const status: ShiftStatus = now < start ? 'PLANNED' : now < end ? 'ACTIVE' : 'FINISHED';
  const segments = stateSegments(events, now);
  const from = window.arrivalFrom;
  const arrival = segments.find((segment) => segment.state === 'ONLINE' && overlap(segment, from, end) > 0);
  const arrivedAt = arrival ? Math.max(arrival.from, from) : null;
  const diff = arrivedAt !== null ? Math.floor((arrivedAt - start) / MINUTE) : 0;
  const late = arrivedAt !== null && diff > thresholdMinutes;
  const within = (state: WorkState) => segments.filter((segment) => segment.state === state).map((segment) => overlap(segment, start, end)).filter((ms) => ms > 0);
  const breaks = within('BREAK');
  const sum = (list: number[]) => Math.round(list.reduce((a, b) => a + b, 0) / MINUTE);
  return {
    status,
    arrivedAt,
    lateMinutes: late ? diff : 0,
    late,
    absent: status === 'FINISHED' && arrivedAt === null,
    breakCount: breaks.length,
    breakMinutes: sum(breaks),
    onlineMinutes: sum(within('ONLINE')),
  };
}
