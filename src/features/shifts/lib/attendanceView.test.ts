import { describe, expect, it } from 'vitest';
import type { ShiftDay, ShiftSummary } from '../model/shiftTypes';
import { attendanceCounts, attendanceStatus, matchesAttendance, parseAttendanceFilter, plannedMinutes, shiftTotals, sortAttendance } from './attendanceView';

/** FE-63: davomat ekrani — holat nomi (server maydonlaridan), filtr, tartib va jamoa jami (operatorlar jamining yig'indisi). */
let seq = 1;
function day(name: string, date: string, extra: Partial<ShiftDay> = {}): ShiftDay {
  seq += 1;
  return {
    id: String(seq), operatorId: String(seq), operatorName: name, date, start: '09:00', end: '18:00',
    startsAt: `${date}T04:00:00.000Z`, endsAt: `${date}T13:00:00.000Z`, comment: null, createdBy: null, updatedBy: null, updatedAt: `${date}T00:00:00.000Z`,
    status: 'FINISHED', arrivedAt: null, lateThresholdMinutes: 10, lateMinutes: 0, late: false, absent: false, breakCount: 0, breakMinutes: 0, onlineMinutes: 0,
    ...extra,
  };
}

const DAYS = [
  day('Zarina', '2026-12-16', { status: 'ACTIVE', arrivedAt: '2026-12-16T04:26:00.000Z', late: true, lateMinutes: 26, onlineMinutes: 214 }),
  day('Jamshid', '2026-12-16', { status: 'ACTIVE' }),
  day('Aziza', '2026-12-16', { status: 'ACTIVE', arrivedAt: '2026-12-16T03:58:00.000Z', breakMinutes: 85, breakCount: 2 }),
  day('Bobur', '2026-12-15', { absent: true }),
  day('Umida', '2026-12-15', { arrivedAt: '2026-12-15T04:40:00.000Z', late: true, lateMinutes: 40, breakCount: 1, breakMinutes: 20, onlineMinutes: 470 }),
  day('Lola', '2026-12-17', { status: 'PLANNED' }),
];
const name = (item: ShiftDay) => item.operatorName;

describe('FE-63: davomat ko‘rinishi', () => {
  it('holat: server `absent`/`late`/`arrivedAt` va smena holatidan; chegaradagi kelish — o‘z vaqtida', () => {
    expect(DAYS.map(attendanceStatus)).toEqual(['LATE', 'MISSING', 'ON_TIME', 'ABSENT', 'LATE', 'PENDING']);
    // 10 daqiqa kechikdi, chegara 10 — server `late: false` → «O‘z vaqtida».
    expect(attendanceStatus(day('X', '2026-12-16', { arrivedAt: '2026-12-16T04:10:00.000Z', late: false, lateMinutes: 0 }))).toBe('ON_TIME');
  });

  it('filtr: kechikkanlar, tanaffus, kelmadi; URL dagi noma’lum qiymat — hammasi', () => {
    expect(attendanceCounts(DAYS)).toEqual({ all: 6, late: 2, breaks: 2, absent: 1 });
    expect(DAYS.filter((item) => matchesAttendance(item, 'late')).map(name)).toEqual(['Zarina', 'Umida']);
    expect(DAYS.filter((item) => matchesAttendance(item, 'breaks')).map(name)).toEqual(['Aziza', 'Umida']);
    expect(DAYS.filter((item) => matchesAttendance(item, 'absent')).map(name)).toEqual(['Bobur']);
    expect(parseAttendanceFilter('late')).toBe('late');
    expect(parseAttendanceFilter('breakOver')).toBe('all');
    expect(parseAttendanceFilter(null)).toBe('all');
  });

  it('tartib: yangi sana tepada, keyin holat; «Kechikkanlar» — ko‘pidan; «Tanaffus» — uzunidan', () => {
    expect(sortAttendance(DAYS, 'all').map(name)).toEqual(['Lola', 'Jamshid', 'Zarina', 'Aziza', 'Umida', 'Bobur']);
    expect(sortAttendance(DAYS.filter((item) => item.late), 'late').map(name)).toEqual(['Umida', 'Zarina']);
    expect(sortAttendance(DAYS.filter((item) => item.breakCount), 'breaks').map(name)).toEqual(['Aziza', 'Umida']);
  });

  it('jamoa jami: server jamilarining yig‘indisi; kelgan, kutilayotgan va reja — smenalardan', () => {
    const summaries: ShiftSummary[] = [
      { operatorId: '22', operatorName: 'Dilnoza', shifts: 2, lateCount: 1, lateMinutes: 12, absentCount: 0, breakCount: 2, breakMinutes: 35, onlineMinutes: 505, items: [DAYS[0], DAYS[1]] },
      { operatorId: '29', operatorName: 'Umida', shifts: 2, lateCount: 1, lateMinutes: 40, absentCount: 1, breakCount: 1, breakMinutes: 20, onlineMinutes: 470, items: [DAYS[3], DAYS[4]] },
    ];
    expect(plannedMinutes(DAYS[0])).toBe(540);
    expect(shiftTotals(summaries)).toEqual({
      shifts: 4, arrived: 2, pending: 0, missing: 1, lateCount: 2, lateMinutes: 52, absentCount: 1, breakCount: 3, breakMinutes: 55, onlineMinutes: 975, plannedMinutes: 2160,
    });
  });
});
