import { http } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetMockDb } from '../../../mocks/db';
import { mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { setMockNow } from '../../../mocks/mockClock';
import { server } from '../../../mocks/node';
import { API, fail } from '../../../mocks/utils';
import { getApiErrorMessage, getApiErrorStatus } from '../../../shared/api/apiError';
import { httpClient } from '../../../shared/api/httpClient';
import type { AttendanceDay, AttendanceTotals } from '../model/shiftTypes';
import { getOwnShifts, getTeamAttendance, getTeamShifts, saveTeamShifts } from './shiftsApi';

/**
 * FE-63 (OPR-9): smena jadvali va davomat — taklif API (BE-88) mocki. Soat — 2026-12-16 (chorshanba) 12:00 Toshkent:
 * TC1 (jadval → operator «Smenam»), TC2 (kechikkanlar), TC3 (kech kirdi → kechikish), validatsiya, rollar va 404.
 */
const NOON = Date.parse('2026-12-16T12:00:00+05:00');
const TODAY = '2026-12-16';

const as = (role: Parameters<typeof mockUserByRole>[0]) => {
  httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(mockUserByRole(role))}`;
};

async function rejected(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('So‘rov rad etilishi kerak edi');
}

function details(error: unknown): Array<{ field: string; error: string }> {
  const data = (error as { response?: { data?: { details?: Array<{ field: string; error: string }> } } }).response?.data;
  return data?.details ?? [];
}

const code = (error: unknown) => (error as { response?: { data?: { errorCode?: string } } }).response?.data?.errorCode ?? null;

const KEYS: Array<keyof AttendanceTotals> = ['shifts', 'present', 'onTime', 'late', 'lateMinutes', 'missing', 'absent', 'pending', 'breakMinutes', 'breakOver', 'breakOverMinutes', 'earlyLeave', 'earlyLeaveMinutes', 'workedMinutes'];

describe('FE-63: smena jadvali va davomat + MSW', () => {
  beforeEach(() => {
    resetMockDb();
    setMockNow(NOON);
    as('SUPERVISOR');
  });
  afterEach(() => {
    delete httpClient.defaults.headers.common.Authorization;
  });

  it('jadval: o‘z jamoasi, haftalik smenalar; keyingi hafta hali bo‘sh', async () => {
    const week = await getTeamShifts('2026-12-14', '2026-12-20');
    if (!week.available) throw new Error('jadval kutilgan');
    expect(week.data.team?.id).toBe('T-1');
    expect(week.data.graceMinutes).toBe(5);
    expect(week.data.items.find((item) => item.operatorId === 'U-0003' && item.date === TODAY)).toMatchObject({ start: '12:00', end: '21:00', breakMinutes: 60 });
    expect(week.data.items.every((item) => item.date >= '2026-12-14' && item.date <= '2026-12-20')).toBe(true);
    expect(week.data.items.some((item) => item.operatorId === 'U-1078')).toBe(false);
    const next = await getTeamShifts('2026-12-21', '2026-12-27');
    expect(next.available && next.data.items).toEqual([]);
  });

  it('TC1: nazoratchi keyingi haftaga smena qo‘ydi → operator o‘z smenasida ko‘rdi; dam olish katakni bo‘shatadi', async () => {
    const saved = await saveTeamShifts([
      { operatorId: 'U-0003', date: '2026-12-21', start: '09:00', end: '18:00', breakMinutes: 60 },
      { operatorId: 'U-0003', date: '2026-12-22', start: '12:00', end: '21:00', breakMinutes: 45 },
      { operatorId: 'U-0003', date: '2026-12-17', dayOff: true },
    ]);
    expect(saved.saved).toBe(2);
    expect(saved.removed).toBe(1);
    expect(saved.items[0]).toMatchObject({ operatorId: 'U-0003', date: '2026-12-21', updatedBy: { id: 'U-0004', name: 'Rustam Qodirov' } });

    as('OPERATOR_LEAD');
    const own = await getOwnShifts('2026-12-16', '2026-12-22');
    if (!own.available) throw new Error('o‘z smenasi kutilgan');
    expect(own.data.items.map((item) => item.date)).toEqual(['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22']);
    const byDate = new Map(own.data.items.map((item) => [item.date, item]));
    expect(byDate.get('2026-12-17')?.status).toBe('DAY_OFF');
    expect(byDate.get('2026-12-21')).toMatchObject({ status: 'PENDING', shift: { start: '09:00', end: '18:00', breakMinutes: 60 } });
    expect(byDate.get('2026-12-22')?.shift).toEqual({ start: '12:00', end: '21:00', breakMinutes: 45 });
  });

  it('TC2: bugun 12:00 — kechikkanlar serverda hisoblangan; jami = qatorlar yig‘indisi', async () => {
    const result = await getTeamAttendance(TODAY, TODAY);
    if (!result.available) throw new Error('davomat kutilgan');
    const late = result.data.items.filter((item) => item.status === 'LATE').map((item) => [item.operatorId, item.lateMinutes]);
    expect(late).toEqual(expect.arrayContaining([['U-1060', 26], ['U-1053', 17], ['U-1061', 14], ['U-1054', 9]]));
    expect(late).toHaveLength(4);
    // 3 daqiqa — chegaradan (5) kam: o'z vaqtida.
    expect(result.data.items.find((item) => item.operatorId === 'U-1066')).toMatchObject({ status: 'ON_TIME', lateMinutes: 0 });
    expect(result.data.items.find((item) => item.operatorId === 'U-0003')?.status).toBe('PENDING');
    const sum = (key: keyof AttendanceTotals, items: ReadonlyArray<AttendanceTotals | AttendanceDay>) => items.reduce((total, item) => total + Number((item as unknown as Record<string, number>)[key] ?? 0), 0);
    for (const key of KEYS) expect(sum(key, result.data.operators)).toBe(result.data.totals[key]);
    expect(result.data.totals.late).toBe(4);
    expect(result.data.totals.lateMinutes).toBe(26 + 17 + 14 + 9);
  });

  it('TC3: smena 11:30 da — operator 12:00 da kirmagan (kechikmoqda 30), «Onlayn» bo‘ldi → kechikish 30 daqiqa', async () => {
    await saveTeamShifts([{ operatorId: 'U-0003', date: TODAY, start: '11:30', end: '20:30', breakMinutes: 60 }]);
    as('OPERATOR_LEAD');
    const before = await getOwnShifts(TODAY, TODAY);
    expect(before.available && before.data.items[0]).toMatchObject({ status: 'MISSING', lateMinutes: 30, checkInAt: null });
    await httpClient.put('/operator/state', { state: 'ONLINE' });
    const after = await getOwnShifts(TODAY, TODAY);
    const late = after.available ? after.data.items[0] : null;
    expect(late).toMatchObject({ status: 'LATE', lateMinutes: 30 });
    expect(late?.checkInAt?.slice(0, 16)).toBe('2026-12-16T07:00');
    expect(after.available && after.data.totals).toMatchObject({ late: 1, lateMinutes: 30, present: 1 });
    as('SUPERVISOR');
    const team = await getTeamAttendance(TODAY, TODAY);
    expect(team.available && team.data.items.find((item) => item.operatorId === 'U-0003')).toMatchObject({ status: 'LATE', lateMinutes: 30 });
  });

  it('validatsiya: class-validator 400 (maydon), o‘tgan kun, tartib, takror; jamoada yo‘q — 404, bloklangan — 409', async () => {
    const format = await rejected(saveTeamShifts([{ operatorId: 'U-0003', date: TODAY, start: '9:00', end: '18:00', breakMinutes: 60 }]));
    expect(getApiErrorStatus(format)).toBe(400);
    expect(details(format)).toEqual(expect.arrayContaining([expect.objectContaining({ field: 'items.0.start' })]));
    const extra = await rejected(httpClient.put('/supervisor/shifts', { items: [{ operatorId: 'U-0003', date: TODAY, dayOff: true, note: 'x' }] }));
    expect(getApiErrorMessage(extra)).toContain('property note should not exist');
    const past = await rejected(saveTeamShifts([{ operatorId: 'U-0003', date: '2026-12-15', dayOff: true }]));
    expect(details(past)[0]?.field).toBe('items.0.date');
    const order = await rejected(saveTeamShifts([{ operatorId: 'U-0003', date: TODAY, start: '18:00', end: '09:00', breakMinutes: 0 }]));
    expect(details(order)[0]?.field).toBe('items.0.end');
    const twice = await rejected(saveTeamShifts([{ operatorId: 'U-0003', date: TODAY, dayOff: true }, { operatorId: 'U-0003', date: TODAY, dayOff: true }]));
    expect(getApiErrorStatus(twice)).toBe(400);
    const stranger = await rejected(saveTeamShifts([{ operatorId: 'U-9999', date: TODAY, dayOff: true }]));
    expect(getApiErrorStatus(stranger)).toBe(404);
    const blocked = await rejected(saveTeamShifts([{ operatorId: 'U-1078', date: '2026-12-17', start: '09:00', end: '18:00', breakMinutes: 60 }]));
    expect(getApiErrorStatus(blocked)).toBe(409);
    expect(code(blocked)).toBe('OPERATOR_NOT_ACTIVE');
    // Hammasi yoki hech biri: xato bo'lsa birinchi qator ham saqlanmaydi.
    await rejected(saveTeamShifts([{ operatorId: 'U-0003', date: '2026-12-23', start: '09:00', end: '18:00', breakMinutes: 60 }, { operatorId: 'U-9999', date: TODAY, dayOff: true }]));
    const week = await getTeamShifts('2026-12-21', '2026-12-27');
    expect(week.available && week.data.items).toEqual([]);
  });

  it('davr: 31 kundan oshmasin, davomat bugungacha, ortiqcha parametr — 400', async () => {
    expect(getApiErrorStatus(await rejected(getTeamShifts('2026-11-01', '2026-12-16')))).toBe(400);
    expect(getApiErrorStatus(await rejected(getTeamAttendance(TODAY, '2026-12-17')))).toBe(400);
    const extra = await rejected(httpClient.get('/supervisor/attendance', { params: { from: TODAY, to: TODAY, operatorId: 'U-0003' } }));
    expect(getApiErrorMessage(extra)).toContain('property operatorId should not exist');
    expect(getApiErrorStatus(await rejected(getTeamShifts('2026-12-16', '2026-12-15')))).toBe(400);
  });

  it('rollar: jadval va davomat — faqat nazoratchi, «Smenam» — faqat operator (403)', async () => {
    as('OPERATOR_LEAD');
    expect(getApiErrorStatus(await rejected(getTeamShifts('2026-12-14', '2026-12-20')))).toBe(403);
    expect(getApiErrorStatus(await rejected(getTeamAttendance(TODAY, TODAY)))).toBe(403);
    as('ADMIN');
    expect(getApiErrorStatus(await rejected(getTeamAttendance(TODAY, TODAY)))).toBe(403);
    expect(getApiErrorStatus(await rejected(saveTeamShifts([{ operatorId: 'U-0003', date: TODAY, dayOff: true }])))).toBe(403);
    as('SUPERVISOR');
    expect(getApiErrorStatus(await rejected(getOwnShifts(TODAY, TODAY)))).toBe(403);
  });

  it('backendda yo‘q (404) — `available: false`, soxta qator yo‘q', async () => {
    server.use(
      http.get(`${API}/supervisor/shifts`, () => fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/supervisor/shifts')),
      http.get(`${API}/supervisor/attendance`, () => fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/supervisor/attendance')),
      http.get(`${API}/operator/shifts`, () => fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/operator/shifts')),
    );
    expect(await getTeamShifts('2026-12-14', '2026-12-20')).toEqual({ available: false });
    expect(await getTeamAttendance(TODAY, TODAY)).toEqual({ available: false });
    as('OPERATOR_LEAD');
    expect(await getOwnShifts(TODAY, TODAY)).toEqual({ available: false });
  });
});
