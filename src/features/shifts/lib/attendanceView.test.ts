import { describe, expect, it } from 'vitest';
import { translate } from '../../../shared/i18n/useTranslation';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { CSV_BOM } from '../../../shared/lib/csv';
import type { AttendanceDay, AttendanceStatus, AttendanceTotals, TeamAttendance } from '../model/shiftTypes';
import { attendanceDaysCsv, attendanceSummaryCsv } from './attendanceCsv';
import { attendanceCounts, matchesAttendance, parseAttendanceFilter, sortAttendance } from './attendanceView';

/** FE-63: davomat filtri («Kechikkanlar», «Tanaffus oshgan», «Kelmadi»), tartib va CSV (BOM, «;», CRLF). */
const SHIFT = { start: '09:00', end: '18:00', breakMinutes: 60 };

function day(name: string, date: string, status: AttendanceStatus, extra: Partial<AttendanceDay> = {}): AttendanceDay {
  return {
    operatorId: `U-${name}`, name, date, shift: status === 'DAY_OFF' ? null : SHIFT, status, checkInAt: null, checkOutAt: null,
    lateMinutes: 0, breakMinutes: 0, breakCount: 0, breakOverMinutes: 0, earlyLeaveMinutes: 0, workedMinutes: 0, breaks: [], ...extra,
  };
}

const ZERO: AttendanceTotals = {
  shifts: 0, present: 0, onTime: 0, late: 0, lateMinutes: 0, missing: 0, absent: 0, pending: 0, breakMinutes: 0, breakOver: 0,
  breakOverMinutes: 0, earlyLeave: 0, earlyLeaveMinutes: 0, workedMinutes: 0, plannedMinutes: 0,
};

const DAYS = [
  day('Zarina', '2026-12-16', 'LATE', { lateMinutes: 26, checkInAt: '2026-12-16T04:26:00.000Z', workedMinutes: 214 }),
  day('Jamshid', '2026-12-16', 'MISSING', { lateMinutes: 31 }),
  day('Aziza', '2026-12-16', 'ON_TIME', { checkInAt: '2026-12-16T03:58:00.000Z', breakMinutes: 85, breakCount: 2, breakOverMinutes: 25 }),
  day('Bobur', '2026-12-15', 'ABSENT'),
  day('Umida', '2026-12-15', 'LATE', { lateMinutes: 40, checkInAt: '2026-12-15T04:40:00.000Z', checkOutAt: '2026-12-15T12:30:00.000Z', earlyLeaveMinutes: 30 }),
  day('Lola', '2026-12-16', 'DAY_OFF'),
];

describe('FE-63: davomat ko‘rinishi', () => {
  it('filtr: kechikkanlar — kirib kechikkan va hali kirmagan; tanaffus — ruxsatdan oshgan; kelmadi', () => {
    expect(parseAttendanceFilter('late')).toBe('late');
    expect(parseAttendanceFilter('nimadir')).toBe('all');
    expect(DAYS.filter((item) => matchesAttendance(item, 'late')).map((item) => item.name)).toEqual(['Zarina', 'Jamshid', 'Umida']);
    expect(DAYS.filter((item) => matchesAttendance(item, 'breaks')).map((item) => item.name)).toEqual(['Aziza']);
    expect(attendanceCounts(DAYS)).toEqual({ all: 6, late: 3, breaks: 1, absent: 1 });
  });

  it('tartib: sukut — sana (yangisi tepada), keyin holat; kechikkanlar — ko‘pidan ozga', () => {
    expect(sortAttendance(DAYS, 'all').map((item) => item.name)).toEqual(['Jamshid', 'Zarina', 'Aziza', 'Lola', 'Umida', 'Bobur']);
    const late = DAYS.filter((item) => matchesAttendance(item, 'late'));
    expect(sortAttendance(late, 'late').map((item) => `${item.name} ${item.lateMinutes}`)).toEqual(['Umida 40', 'Jamshid 31', 'Zarina 26']);
  });

  it('CSV: BOM, «;», CRLF; operatorlar fayli oxirida serverning jami qatori, kunlar faylida holat matni', () => {
    const t = (key: TranslationKey) => translate('uz', key);
    const data: TeamAttendance = {
      team: { id: 'T-1', supervisorId: 'U-0004', supervisorName: 'Rustam Qodirov' },
      from: '2026-12-15', to: '2026-12-16', graceMinutes: 5, generatedAt: '2026-12-16T07:00:00.000Z',
      items: DAYS,
      operators: [
        { ...ZERO, operatorId: 'U-Zarina', name: 'Zarina', shifts: 2, present: 2, late: 1, lateMinutes: 26, workedMinutes: 694, plannedMinutes: 960 },
        { ...ZERO, operatorId: 'U-Aziza', name: 'Aziza', shifts: 1, present: 1, onTime: 1, breakMinutes: 85, breakOver: 1, breakOverMinutes: 25 },
      ],
      totals: { ...ZERO, shifts: 3, present: 3, late: 1, lateMinutes: 26, breakOver: 1, breakOverMinutes: 25, workedMinutes: 694, plannedMinutes: 1440 },
    };
    const summary = attendanceSummaryCsv(data, t);
    expect(summary.csv.startsWith(CSV_BOM)).toBe(true);
    const lines = summary.csv.slice(1).split('\r\n');
    expect(lines.at(-1)).toBe('');
    expect(lines[0].split(';')).toHaveLength(16);
    expect(lines[1]).toBe('U-Aziza;Aziza;1;1;1;0;0;0;0;85;1;25;0;0;0;0');
    expect(lines[3]).toBe(';Jami;3;3;0;1;26;0;0;0;1;25;0;0;694;1440');
    expect(summary.fileName).toBe('davomat-operatorlar_15.12-16.12.2026.csv');
    expect(summary.rows).toBe(2);

    const days = attendanceDaysCsv(data, t);
    const rows = days.csv.slice(1).split('\r\n');
    expect(rows[0]).toContain('Sana;Operator ID;Operator;Smena boshlanishi');
    expect(rows[1]).toBe('16.12.2026;U-Aziza;Aziza;09:00;18:00;60;O‘z vaqtida;08:58;;0;85;2;25;0;0');
    expect(rows.find((row) => row.includes('Umida'))).toBe('15.12.2026;U-Umida;Umida;09:00;18:00;60;Kechikdi;09:40;17:30;40;0;0;0;30;0');
    expect(rows.find((row) => row.includes('Lola'))).toBe('16.12.2026;U-Lola;Lola;;;;Dam olish;;;0;0;0;0;0;0');
    expect(days.fileName).toBe('davomat-kunlar_15.12-16.12.2026.csv');
  });
});
