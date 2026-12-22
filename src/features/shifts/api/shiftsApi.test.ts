import { http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetMockDb } from '../../../mocks/db';
import { mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { server } from '../../../mocks/node';
import { API, fail } from '../../../mocks/utils';
import { getApiErrorMessage, getApiErrorStatus } from '../../../shared/api/apiError';
import { httpClient } from '../../../shared/api/httpClient';
import { saveLeadSetting } from '../../platformSettings/api/platformSettingsApi';
import { planShiftOps } from '../lib/shiftWeek';
import type { Shift, ShiftReport } from '../model/shiftTypes';
import { applyShiftPlan, createShift, deleteShift, getOwnShiftReport, getTeamShiftReport, getTeamShifts, updateShift } from './shiftsApi';

/**
 * FE-63 (OPR-9): smena jadvali va davomat — backend BE-88 mocki (xabarlar, tartib va hisob — backenddagidek). Soat —
 * 2026-12-16 (chorshanba) 12:00 Toshkent: TC1 (jadval → operator «Smenam»), TC2 (kechikkanlar), TC3 (kech keldi →
 * kechikish), validatsiya, rollar, chegara sozlamasi va 404.
 */
const NOON = Date.parse('2026-12-16T12:00:00+05:00');
const TODAY = '2026-12-16';
const DILNOZA = 'U-0003';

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

const body = (error: unknown) => (error as { response?: { data?: { message?: unknown; errorCode?: string } } }).response?.data ?? {};

const available = <T,>(result: { available: true; data: T } | { available: false }): T => {
  if (!result.available) throw new Error('server javobi kutilgan');
  return result.data;
};

const days = (report: ShiftReport) => report.operators.flatMap((summary) => summary.items);

describe('FE-63: smena jadvali va davomat + MSW (BE-88)', () => {
  // Faqat `Date` soxta: shift mocki va sozlamalar mocki (kechikish chegarasi tarixi) bir xil «hozir» ni ko'radi.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOON);
    resetMockDb();
    as('SUPERVISOR');
  });
  afterEach(() => {
    vi.useRealTimers();
    delete httpClient.defaults.headers.common.Authorization;
  });

  it('jadval: o‘z jamoasi, haftalik smenalar (sana, boshlanish tartibida); keyingi hafta hali bo‘sh', async () => {
    const week = available(await getTeamShifts('2026-12-14', '2026-12-20'));
    expect(week.find((item) => item.operatorId === DILNOZA && item.date === TODAY)).toMatchObject({
      start: '12:00', end: '21:00', startsAt: '2026-12-16T07:00:00.000Z', endsAt: '2026-12-16T16:00:00.000Z', operatorName: 'Dilnoza Rahimova', comment: null,
    });
    expect(week.every((item) => item.date >= '2026-12-14' && item.date <= '2026-12-20')).toBe(true);
    expect(week.map((item) => item.date)).toEqual([...week.map((item) => item.date)].sort());
    expect(available(await getTeamShifts('2026-12-21', '2026-12-27'))).toEqual([]);
  });

  it('TC1: nazoratchi keyingi haftaga smena qo‘ydi (du–ju) → operator «Smenam» da ko‘rdi; o‘zgartirish va o‘chirish', async () => {
    const existing = (): Shift | null => null;
    const result = await applyShiftPlan(planShiftOps({ operatorId: DILNOZA, date: '2026-12-21', value: { start: '09:00', end: '18:00' }, comment: 'yangi jadval', applyWeekdays: true, existing }));
    expect(result).toEqual({ created: 5, updated: 0, removed: 0, failed: [] });
    const week = available(await getTeamShifts('2026-12-21', '2026-12-27'));
    expect(week.map((item) => [item.date, item.start, item.end, item.comment])).toEqual(
      ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25'].map((date) => [date, '09:00', '18:00', 'yangi jadval']),
    );
    expect(week[0]).toMatchObject({ createdBy: 'user:U-0004', updatedBy: 'user:U-0004', updatedAt: new Date(NOON).toISOString() });

    const tuesday = week[1];
    expect(await updateShift(tuesday.id, { start: '22:00', end: '06:00', comment: null })).toMatchObject({ start: '22:00', end: '06:00', endsAt: '2026-12-23T01:00:00.000Z', comment: null });
    expect(await deleteShift(week[4].id)).toEqual({ id: week[4].id, deleted: true });

    as('OPERATOR_LEAD');
    const own = available(await getOwnShiftReport('2026-12-21', '2026-12-27'));
    expect(own.operators).toHaveLength(1);
    expect(own.operators[0]).toMatchObject({ operatorId: DILNOZA, operatorName: 'Dilnoza Rahimova', shifts: 4, lateCount: 0, absentCount: 0 });
    expect(days(own).map((item) => [item.date, item.start, item.end, item.status])).toEqual([
      ['2026-12-21', '09:00', '18:00', 'PLANNED'],
      ['2026-12-22', '22:00', '06:00', 'PLANNED'],
      ['2026-12-23', '09:00', '18:00', 'PLANNED'],
      ['2026-12-24', '09:00', '18:00', 'PLANNED'],
    ]);
  });

  it('TC2: bugun 12:00 — kechikkanlar serverda (chegara 10: 26, 17, 12; aynan 10 va 3 — o‘z vaqtida); jami = smenalar yig‘indisi', async () => {
    const report = available(await getTeamShiftReport(TODAY, TODAY));
    expect(report).toMatchObject({ from: TODAY, to: TODAY, lateThresholdMinutes: 10 });
    const items = days(report);
    expect(items.filter((item) => item.late).map((item) => [item.operatorId, item.lateMinutes])).toEqual([['U-1053', 17], ['U-1060', 26], ['U-1061', 12]]);
    expect(items.find((item) => item.operatorId === 'U-1054')).toMatchObject({ late: false, lateMinutes: 0, lateThresholdMinutes: 10 });
    expect(items.find((item) => item.operatorId === 'U-1066')).toMatchObject({ late: false, lateMinutes: 0 });
    // Dilnoza — smena 12:00 da boshlandi, hali kelmagan: kechikish soni yo'q, kelmadi ham emas.
    expect(items.find((item) => item.operatorId === DILNOZA)).toMatchObject({ status: 'ACTIVE', arrivedAt: null, late: false, absent: false });
    for (const summary of report.operators) {
      const sum = (key: 'lateMinutes' | 'breakCount' | 'breakMinutes' | 'onlineMinutes') => summary.items.reduce((total, item) => total + item[key], 0);
      expect(summary).toMatchObject({
        shifts: summary.items.length,
        lateCount: summary.items.filter((item) => item.late).length,
        absentCount: summary.items.filter((item) => item.absent).length,
        lateMinutes: sum('lateMinutes'),
        breakCount: sum('breakCount'),
        breakMinutes: sum('breakMinutes'),
        onlineMinutes: sum('onlineMinutes'),
      });
    }
    // Operatorlar ID bo'yicha (backend: son).
    expect(report.operators.map((item) => item.operatorId)).toEqual([...report.operators.map((item) => item.operatorId)].sort());
  });

  it('TC3: smena 11:30 da — operator 12:00 da «Onlayn» bo‘ldi → kechikish 30 daqiqa; tanaffus hisobda', async () => {
    const today = available(await getTeamShifts(TODAY, TODAY)).find((item) => item.operatorId === DILNOZA);
    await updateShift(today?.id ?? '', { start: '11:30', end: '20:30' });
    as('OPERATOR_LEAD');
    const before = days(available(await getOwnShiftReport(TODAY, TODAY)))[0];
    expect(before).toMatchObject({ status: 'ACTIVE', arrivedAt: null, late: false, lateMinutes: 0 });
    await httpClient.put('/operator/state', { state: 'ONLINE' });
    vi.setSystemTime(NOON + 20 * 60_000);
    await httpClient.put('/operator/state', { state: 'BREAK' });
    vi.setSystemTime(NOON + 35 * 60_000);
    await httpClient.put('/operator/state', { state: 'ONLINE' });
    vi.setSystemTime(NOON + 60 * 60_000);
    const after = available(await getOwnShiftReport(TODAY, TODAY));
    expect(days(after)[0]).toMatchObject({ arrivedAt: '2026-12-16T07:00:00.000Z', late: true, lateMinutes: 30, breakCount: 1, breakMinutes: 15, onlineMinutes: 45 });
    expect(after.operators[0]).toMatchObject({ lateCount: 1, lateMinutes: 30, breakCount: 1, breakMinutes: 15 });
    as('SUPERVISOR');
    const team = days(available(await getTeamShiftReport(TODAY, TODAY))).find((item) => item.operatorId === DILNOZA);
    expect(team).toMatchObject({ late: true, lateMinutes: 30, breakMinutes: 15 });
  });

  it('chegara sozlamasi: superadmin o‘zgartirdi — hisobot tepasida yangi qiymat, boshlangan smenada eskisi (smena boshidagi)', async () => {
    as('SUPERADMIN');
    await saveLeadSetting('late_threshold_minutes', { value: 30, comment: 'Smena kechikishi 30 daqiqa' });
    as('SUPERVISOR');
    const report = available(await getTeamShiftReport(TODAY, TODAY));
    expect(report.lateThresholdMinutes).toBe(30);
    expect(days(report).find((item) => item.operatorId === 'U-1060')).toMatchObject({ lateThresholdMinutes: 10, late: true, lateMinutes: 26 });
    // Keyingi hafta hali bo'sh: yangi smena yangi chegara bilan hisoblanadi.
    const created = await createShift({ operatorId: DILNOZA, date: '2026-12-21', start: '09:00', end: '18:00' });
    expect(created.comment).toBeNull();
    const monday = days(available(await getTeamShiftReport('2026-12-21', '2026-12-21'))).find((item) => item.operatorId === DILNOZA);
    expect(monday).toMatchObject({ lateThresholdMinutes: 30, status: 'PLANNED' });
  });

  it('validatsiya: class-validator 400 (ortiqcha maydon, keyin e’lon tartibi), 1–16 soat, 409 kesishish va «shu kunga bor», 404', async () => {
    const extra = await rejected(createShift({ operatorId: DILNOZA, date: '2026-12-17', start: '9:00', end: '18:00', note: 'x' } as never));
    expect(getApiErrorStatus(extra)).toBe(400);
    expect(body(extra).message).toEqual(['property note should not exist', 'start HH:mm vaqt']);
    const all = await rejected(createShift({ operatorId: '0', date: '17.12.2026', start: '25:00', end: '', comment: 'x'.repeat(301) }));
    expect(body(all).message).toEqual(['operatorId musbat butun son', 'date YYYY-MM-DD sana', 'start HH:mm vaqt', 'end HH:mm vaqt', 'comment must be shorter than or equal to 300 characters']);
    expect(getApiErrorMessage(await rejected(createShift({ operatorId: DILNOZA, date: '2026-02-30', start: '09:00', end: '18:00' })))).toBe('date YYYY-MM-DD sana bo‘lishi kerak');
    expect(getApiErrorMessage(await rejected(createShift({ operatorId: DILNOZA, date: '2026-12-21', start: '09:00', end: '09:30' })))).toBe('Smena davomiyligi 1–16 soat bo‘lishi kerak');
    expect(getApiErrorMessage(await rejected(createShift({ operatorId: DILNOZA, date: '2026-12-21', start: '06:00', end: '23:00' })))).toBe('Smena davomiyligi 1–16 soat bo‘lishi kerak');
    // Bugun 12:00–21:00 bor: ertangi 03:00–11:00 kesishmaydi; bugungi ikkinchi smena — 409.
    const twice = await rejected(createShift({ operatorId: DILNOZA, date: TODAY, start: '22:00', end: '23:00' }));
    expect(getApiErrorStatus(twice)).toBe(409);
    expect(body(twice)).toMatchObject({ errorCode: 'CONFLICT', message: 'Bu operatorga shu kunga smena allaqachon bor' });
    // Vaqt kesishishi «shu kunga bor» dan oldin tekshiriladi; tungi smena ertangi smenaga ham tegadi.
    const overlap = await rejected(createShift({ operatorId: DILNOZA, date: '2026-12-15', start: '20:00', end: '04:00' }));
    expect(body(overlap)).toMatchObject({ errorCode: 'CONFLICT', message: 'Smena shu operatorning 2026-12-15 kungi smenasi bilan vaqt bo‘yicha kesishadi' });
    const night = await rejected(createShift({ operatorId: DILNOZA, date: '2026-12-14', start: '22:00', end: '13:00' }));
    expect(getApiErrorMessage(night)).toBe('Smena shu operatorning 2026-12-15 kungi smenasi bilan vaqt bo‘yicha kesishadi');
    expect(getApiErrorStatus(await rejected(updateShift('999999', { start: '10:00' })))).toBe(404);
    expect(getApiErrorMessage(await rejected(updateShift('abc', { start: '10:00' })))).toBe('id musbat son bo‘lishi kerak');
    expect(getApiErrorMessage(await rejected(deleteShift('999999')))).toBe('Smena topilmadi');
  });

  it('davr: haqiqiy sana, from ≤ to, ko‘pi bilan 62 kun; ortiqcha parametr — 400', async () => {
    expect(getApiErrorMessage(await rejected(getTeamShiftReport('2026-10-01', '2026-12-16')))).toBe('Davr 62 kundan oshmasin');
    expect(available(await getTeamShiftReport('2026-10-16', '2026-12-16')).from).toBe('2026-10-16');
    expect(getApiErrorMessage(await rejected(getTeamShifts(TODAY, '2026-12-15')))).toBe('from to dan keyin bo‘lmasin');
    expect(getApiErrorMessage(await rejected(getTeamShifts('2026-02-30', '2026-03-01')))).toBe('from YYYY-MM-DD sana bo‘lishi kerak');
    const extra = await rejected(httpClient.get('/supervisor/shifts/report', { params: { from: TODAY, to: TODAY, team: 'T-1' } }));
    expect(body(extra).message).toEqual(['property team should not exist']);
  });

  it('rollar va doira: operator — faqat o‘zi (boshqasi 403); nazoratchi — o‘z jamoasi; admin — hammasi', async () => {
    as('OPERATOR_LEAD');
    expect(getApiErrorStatus(await rejected(getTeamShifts('2026-12-14', '2026-12-20')))).toBe(403);
    expect(getApiErrorStatus(await rejected(getTeamShiftReport(TODAY, TODAY)))).toBe(403);
    const other = await rejected(httpClient.get('/operator/shifts/report', { params: { from: TODAY, to: TODAY, operatorId: 'U-1060' } }));
    expect(getApiErrorStatus(other)).toBe(403);
    expect(getApiErrorMessage(other)).toBe('Operator faqat o‘z smenasi va hisobotini ko‘radi (operator ID tokendan)');
    as('SUPERVISOR');
    expect(getApiErrorStatus(await rejected(getOwnShiftReport(TODAY, TODAY)))).toBe(403);
    const stranger = await rejected(createShift({ operatorId: 'U-0001', date: '2026-12-21', start: '09:00', end: '18:00' }));
    expect(getApiErrorStatus(stranger)).toBe(403);
    expect(getApiErrorMessage(stranger)).toBe('Bu operator smenasi sizga ochiq emas');
    as('ADMIN');
    expect(available(await getTeamShiftReport(TODAY, TODAY)).operators.length).toBeGreaterThan(0);
    expect(await createShift({ operatorId: DILNOZA, date: '2026-12-21', start: '09:00', end: '18:00' })).toMatchObject({ createdBy: 'user:U-0007' });
  });

  it('CSV: BOM, «;», har smena qatori va operator «Jami»; fayl nomi davr bilan', async () => {
    // Baytlar bo'yicha o'qiladi: matn sifatida axios BOM ni olib tashlaydi.
    const response = await httpClient.get<ArrayBuffer>('/supervisor/shifts/report/csv', { params: { from: TODAY, to: TODAY }, responseType: 'arraybuffer' });
    expect(String(response.headers['content-disposition'])).toContain('operator-shifts_2026-12-16_2026-12-16.csv');
    const lines = new TextDecoder('utf-8', { ignoreBOM: true }).decode(response.data).split('\r\n');
    expect(lines[0]).toBe('\uFEFFOperator ID;Operator;Sana;Smena boshi;Smena oxiri;Holat;Kelish;Chegara, daq;Kechikish, daq;Kelmadi;Tanaffuslar;Tanaffus, daq;Ishda, daq');
    const zarina = lines.find((line) => line.startsWith('U-1060;Zarina'));
    expect(zarina?.split(';').slice(2, 9)).toEqual([TODAY, '09:00', '18:00', 'Davom etmoqda', '09:26', '10', '26']);
    expect(lines.some((line) => line.startsWith('U-1060;Jami;1 smena;'))).toBe(true);
  });

  it('backendda yo‘q (404) — `available: false`, soxta qator yo‘q', async () => {
    server.use(
      http.get(`${API}/supervisor/shifts`, () => fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/supervisor/shifts')),
      http.get(`${API}/supervisor/shifts/report`, () => fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/supervisor/shifts/report')),
      http.get(`${API}/operator/shifts/report`, () => fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/operator/shifts/report')),
    );
    expect(await getTeamShifts('2026-12-14', '2026-12-20')).toEqual({ available: false });
    expect(await getTeamShiftReport(TODAY, TODAY)).toEqual({ available: false });
    as('OPERATOR_LEAD');
    expect(await getOwnShiftReport(TODAY, TODAY)).toEqual({ available: false });
  });
});
