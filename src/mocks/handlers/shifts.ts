import { http, HttpResponse } from 'msw';
import type { ShiftDay, ShiftReport, ShiftSummary } from '../../features/shifts/model/shiftTypes';
import { calcShift, shiftTimes, tashkentDayStart } from '../attendanceRules';
import { db } from '../db';
import { allMockAccounts, type MockAccount } from '../fixtures/users';
import { mockNow } from '../mockClock';
import {
  mockShiftById,
  mockShiftDayTaken,
  mockShiftOverlap,
  mockShiftsBetween,
  mockStateEvents,
  removeMockShift,
  saveMockShift,
  type MockShift,
} from '../shiftStore';
import { addDays, API, fail, ok } from '../utils';
import { mockLeadRuleAt } from './platformSettings';
import { extraFields, guard, rejected } from './staff';

/**
 * Smena jadvali va ish vaqti hisoboti (FE-63, OPR-9) — backend BE-88 bilan bir xil mock
 * (`apps/api-gateway/src/leads/operator-shifts.controller.ts`, `apps/lead-service/src/operator-shift.service.ts`):
 *  - gateway: `ValidationPipe` (whitelist + forbidNonWhitelisted) — avval ortiqcha maydonlar («property X should not
 *    exist»), keyin DTO maydonlari e'lon tartibida, hammasi bitta 400 da (`message` massiv, `details`); `:id` —
 *    `ParseLeadIdPipe` («id musbat son bo‘lishi kerak»); rol — 403 «Bu amal uchun ruxsat yetarli emas»;
 *  - servis: haqiqiy sana, davr ≤ 62 kun, smena 1–16 soat (400, xabar — satr), doiradan tashqari operator — 403,
 *    smena topilmadi — 404, vaqt kesishadi yoki shu kunga bor — 409;
 *  - doira: SUPERVISOR — o'z jamoasi (jamoa yo'q — bo'sh), ADMIN/SUPERADMIN — hammasi; operator — faqat o'zi
 *    (`operatorId` boshqasi — 403).
 * Hisob — `attendanceRules.ts` (backend `operator-shift-calc.ts` ko'chirmasi), chegara — lid sozlamasi
 * `late_threshold_minutes` smena boshida (`mockLeadRuleAt`). Ssenariy cookie `mockShifts`: `missing` — hamma yo'l 404
 * (eski server), `error` — o'qish 500.
 */

const SUPERVISOR_ROLES = ['SUPERVISOR', 'ADMIN', 'SUPERADMIN'];
const OPERATOR_ROLES = ['OPERATOR_LEAD'];
const MAX_PERIOD_DAYS = 62;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Backend: `^[1-9]\d{0,18}$`. Mock foydalanuvchi ID lari «U-0003» ko'rinishida — ular ham qabul qilinadi. */
const OPERATOR_ID = /^([1-9]\d{0,18}|U-\d{4,})$/;
const SHIFT_ID = /^[1-9]\d{0,18}$/;
const DAY_MS = 86_400_000;
const CREATE_KEYS = ['operatorId', 'date', 'start', 'end', 'comment'];
const UPDATE_KEYS = ['date', 'start', 'end', 'comment'];

const DUPLICATE = 'Bu operatorga shu kunga smena allaqachon bor';
const NOT_FOUND = 'Smena topilmadi';
const OUT_OF_SCOPE = 'Bu operator smenasi sizga ochiq emas';
const OTHER_OPERATOR = 'Operator faqat o‘z smenasi va hisobotini ko‘radi (operator ID tokendan)';
const API_CLIENT_ONLY = 'Eksport faqat panel orqali: X-Requested-With sarlavhasi kerak';

type Problem = { field: string; error: string };
type Scope = readonly string[] | null;

const scenario = (cookies: Record<string, string>) => cookies.mockShifts ?? '';
const missing = (method: string, path: string) => fail(404, 'NOT_FOUND', `Cannot ${method} /api/v1${path}`);
const serverError = () => fail(500, 'INTERNAL_ERROR', 'Ichki xatolik — keyinroq urinib ko‘ring');
const badRequest = (message: string) => fail(400, 'VALIDATION_ERROR', message);

/** Haqiqiy kalendar sanasi (`2026-02-30` emas) — servis `checkDate`. */
function realDate(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** `OperatorShiftQueryDto`: avval ortiqcha parametrlar, keyin o'z maydoni `operatorId`, keyin meros `from`, `to`. */
function queryProblems(url: URL): Problem[] {
  const params = url.searchParams;
  const problems: Problem[] = extraFields(params.keys(), ['from', 'to', 'operatorId']);
  const operatorId = params.get('operatorId');
  if (operatorId !== null && !OPERATOR_ID.test(operatorId)) problems.push({ field: 'operatorId', error: 'operatorId musbat butun son' });
  if (!DATE.test(params.get('from') ?? '')) problems.push({ field: 'from', error: 'from YYYY-MM-DD sana' });
  if (!DATE.test(params.get('to') ?? '')) problems.push({ field: 'to', error: 'to YYYY-MM-DD sana' });
  return problems;
}

/** Servis `checkPeriod`: ikkala sana haqiqiy, `from ≤ to`, ko'pi bilan 62 kun (xabar — satr). */
function periodOf(url: URL): { from: string; to: string } | Response {
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  if (!realDate(from)) return badRequest('from YYYY-MM-DD sana bo‘lishi kerak');
  if (!realDate(to)) return badRequest('to YYYY-MM-DD sana bo‘lishi kerak');
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS + 1;
  if (days < 1) return badRequest('from to dan keyin bo‘lmasin');
  if (days > MAX_PERIOD_DAYS) return badRequest(`Davr ${MAX_PERIOD_DAYS} kundan oshmasin`);
  return { from, to };
}

/** `comment`: `@IsOptional` (null — o'tkaziladi), `@Transform(trim)`, `@IsString`, `@MaxLength(300)` (pastdagisi birinchi). */
function commentProblems(value: unknown): Problem[] {
  if (value === undefined || value === null) return [];
  const text = typeof value === 'string' ? value.trim() : value;
  const problems: Problem[] = [];
  if (!(typeof text === 'string' && text.length <= 300)) problems.push({ field: 'comment', error: 'comment must be shorter than or equal to 300 characters' });
  if (typeof text !== 'string') problems.push({ field: 'comment', error: 'comment must be a string' });
  return problems;
}

const matches = (value: unknown, pattern: RegExp) => typeof value === 'string' && pattern.test(value);

/** `CreateOperatorShiftDto` / `UpdateOperatorShiftDto` — e'lon tartibida. */
function bodyProblems(body: Record<string, unknown>, create: boolean): Problem[] {
  const problems: Problem[] = extraFields(Object.keys(body), create ? CREATE_KEYS : UPDATE_KEYS);
  const optional = (key: string) => !create && (body[key] === undefined || body[key] === null);
  if (create && !matches(body.operatorId, OPERATOR_ID)) problems.push({ field: 'operatorId', error: 'operatorId musbat butun son' });
  if (!optional('date') && !matches(body.date, DATE)) problems.push({ field: 'date', error: 'date YYYY-MM-DD sana' });
  if (!optional('start') && !matches(body.start, TIME)) problems.push({ field: 'start', error: 'start HH:mm vaqt' });
  if (!optional('end') && !matches(body.end, TIME)) problems.push({ field: 'end', error: 'end HH:mm vaqt' });
  problems.push(...commentProblems(body.comment));
  return problems;
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const body = (await request.json().catch(() => null)) as unknown;
  return typeof body === 'object' && body !== null && !Array.isArray(body) ? body as Record<string, unknown> : {};
}

const accountOf = (id: string) => allMockAccounts().find((account) => account.id === id) ?? null;
const nameOf = (id: string) => accountOf(id)?.name ?? null;

/** Nazoratchi doirasi — hozirgi jamoasi operatorlari (BE-55); ADMIN, SUPERADMIN — null (hammasi). */
function scopeOf(actor: MockAccount): Scope {
  if (actor.role !== 'SUPERVISOR') return null;
  const team = db.teams.find((item) => item.supervisorId === actor.id);
  if (!team) return [];
  return allMockAccounts().filter((account) => account.role === 'OPERATOR_LEAD' && !account.isDeleted && account.staff?.teamId === team.id).map((account) => account.id);
}

const inScope = (scope: Scope, operatorId: string) => !scope || scope.includes(operatorId);

/** Doira va ixtiyoriy `operatorId` dan so'raladigan operatorlar (null — hammasi); doiradan tashqari — 403. */
function operatorsOf(scope: Scope, operatorId: string | null): string[] | null | Response {
  if (operatorId) return inScope(scope, operatorId) ? [operatorId] : fail(403, 'FORBIDDEN', OUT_OF_SCOPE);
  return scope ? [...scope] : null;
}

const hhmm = (at: number) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(at));
const iso = (at: number) => new Date(at).toISOString();

function view(row: MockShift) {
  return {
    id: row.id,
    operatorId: row.operatorId,
    operatorName: nameOf(row.operatorId),
    date: row.date,
    start: hhmm(row.startsAt),
    end: hhmm(row.endsAt),
    startsAt: iso(row.startsAt),
    endsAt: iso(row.endsAt),
    comment: row.comment,
    createdBy: row.createdBy ? `user:${row.createdBy}` : null,
    updatedBy: row.updatedBy ? `user:${row.updatedBy}` : null,
    updatedAt: iso(row.updatedAt),
  };
}

/** Saqlash: avval vaqt kesishishi (409, kun bilan), keyin bir kunda bitta smena (409). */
function conflictOf(row: Omit<MockShift, 'id'> & { id?: string }): Response | null {
  const overlap = mockShiftOverlap(row.operatorId, row.startsAt, row.endsAt, row.id ?? null);
  if (overlap) return fail(409, 'CONFLICT', `Smena shu operatorning ${overlap.date} kungi smenasi bilan vaqt bo‘yicha kesishadi`);
  if (mockShiftDayTaken(row.operatorId, row.date, row.id ?? null)) return fail(409, 'CONFLICT', DUPLICATE);
  return null;
}

const LATE_KEY = 'late_threshold_minutes';

/** Backend `report`: oldingi kun ham o'qiladi — tungi smena tugashi keyingi smena kelish oynasining boshi. */
function buildReport(period: { from: string; to: string }, operators: string[] | null, now: number): ShiftReport {
  const base = { ...period, lateThresholdMinutes: mockLeadRuleAt(LATE_KEY, now) };
  if (operators && !operators.length) return { ...base, operators: [] };
  const all = mockShiftsBetween(operators, addDays(period.from, -1), period.to);
  const rows = all.filter((row) => row.date >= period.from);
  const previousEnd = new Map<string, number>();
  const lastEnd = new Map<string, number>();
  for (const row of [...all].sort((a, b) => a.startsAt - b.startsAt)) {
    const prev = lastEnd.get(row.operatorId);
    if (prev !== undefined) previousEnd.set(row.id, prev);
    lastEnd.set(row.operatorId, row.endsAt);
  }
  const byOperator = new Map<string, ShiftSummary>();
  for (const row of rows) {
    const threshold = mockLeadRuleAt(LATE_KEY, row.startsAt);
    const calc = calcShift(
      { arrivalFrom: Math.max(tashkentDayStart(row.date), previousEnd.get(row.id) ?? 0), startsAt: row.startsAt, endsAt: row.endsAt },
      mockStateEvents(row.operatorId),
      threshold,
      now,
    );
    const day: ShiftDay = { ...view(row), ...calc, arrivedAt: calc.arrivedAt === null ? null : iso(calc.arrivedAt), lateThresholdMinutes: threshold };
    const summary = byOperator.get(row.operatorId) ?? {
      operatorId: row.operatorId, operatorName: nameOf(row.operatorId), shifts: 0, lateCount: 0, lateMinutes: 0, absentCount: 0, breakCount: 0, breakMinutes: 0, onlineMinutes: 0, items: [],
    };
    summary.shifts += 1;
    summary.lateCount += day.late ? 1 : 0;
    summary.lateMinutes += day.lateMinutes;
    summary.absentCount += day.absent ? 1 : 0;
    summary.breakCount += day.breakCount;
    summary.breakMinutes += day.breakMinutes;
    summary.onlineMinutes += day.onlineMinutes;
    summary.items.push(day);
    byOperator.set(row.operatorId, summary);
  }
  // Backend: operator ID bo'yicha (son). Mock ID «U-0003» — raqam qismi bo'yicha.
  const idNumber = (id: string) => Number(id.replace(/\D/g, ''));
  return { ...base, operators: [...byOperator.values()].sort((a, b) => idNumber(a.operatorId) - idNumber(b.operatorId)) };
}

const FORMULA_START = /(^|[,;\t\r\n])([ \t"]*)(?=[=+\-@])/g;
/** Backend `csvCell`: formula sifatida ochilmasin, «;», qo'shtirnoq va qator ko'chishi — qo'shtirnoqda. */
function csvCell(value: string): string {
  let text = value.replace(FORMULA_START, "$1$2'");
  if (/^[\t\r]/.test(text)) text = `'${text}`;
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
const STATUS_LABEL: Record<string, string> = { PLANNED: 'Rejada', ACTIVE: 'Davom etmoqda', FINISHED: 'Tugagan' };

/** Backend `operatorShiftCsv` (UTF-8 BOM, «;», CRLF) — har smena bir qator, har operator oxirida «Jami». */
function reportCsv(report: ShiftReport): string {
  const header = ['Operator ID', 'Operator', 'Sana', 'Smena boshi', 'Smena oxiri', 'Holat', 'Kelish', 'Chegara, daq', 'Kechikish, daq', 'Kelmadi', 'Tanaffuslar', 'Tanaffus, daq', 'Ishda, daq'];
  const lines = [header.join(';')];
  for (const op of report.operators) {
    for (const x of op.items) {
      lines.push([
        csvCell(op.operatorId), csvCell(op.operatorName ?? ''), csvCell(x.date), csvCell(x.start), csvCell(x.end), csvCell(STATUS_LABEL[x.status] ?? x.status),
        csvCell(x.arrivedAt ? hhmm(Date.parse(x.arrivedAt)) : ''), x.lateThresholdMinutes, x.lateMinutes, x.absent ? 'ha' : '', x.breakCount, x.breakMinutes, x.onlineMinutes,
      ].join(';'));
    }
    lines.push([csvCell(op.operatorId), 'Jami', csvCell(`${op.shifts} smena`), '', '', '', '', '', op.lateMinutes, op.absentCount, op.breakCount, op.breakMinutes, op.onlineMinutes].join(';'));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

type Query = { denied: Response; actor?: undefined; url?: undefined } | { denied?: undefined; actor: MockAccount; url: URL };

/** So'rov: rol (403), keyin `ValidationPipe` (400). */
function readQuery(request: Request, cookies: Record<string, string>, roles: readonly string[]): Query {
  const { actor, denied } = guard(request, cookies, roles);
  if (denied) return { denied };
  const url = new URL(request.url);
  const problems = queryProblems(url);
  if (problems.length) return { denied: rejected(problems) };
  return { actor, url };
}

export const shiftsHandlers = [
  http.get(`${API}/supervisor/shifts/report/csv`, ({ request, cookies }) => {
    if (scenario(cookies) === 'missing') return missing('GET', '/supervisor/shifts/report/csv');
    const query = readQuery(request, cookies, SUPERVISOR_ROLES);
    if (query.denied) return query.denied;
    if (!request.headers.get('authorization') && request.headers.get('x-requested-with')?.toLowerCase() !== 'xmlhttprequest') return fail(403, 'FORBIDDEN', API_CLIENT_ONLY);
    if (scenario(cookies) === 'error') return serverError();
    const period = periodOf(query.url);
    if (period instanceof Response) return period;
    const operators = operatorsOf(scopeOf(query.actor), query.url.searchParams.get('operatorId'));
    if (operators instanceof Response) return operators;
    return new HttpResponse(reportCsv(buildReport(period, operators, mockNow())), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="operator-shifts_${period.from}_${period.to}.csv"`,
        'Cache-Control': 'private, no-store',
      },
    });
  }),

  http.get(`${API}/supervisor/shifts/report`, ({ request, cookies }) => {
    if (scenario(cookies) === 'missing') return missing('GET', '/supervisor/shifts/report');
    const query = readQuery(request, cookies, SUPERVISOR_ROLES);
    if (query.denied) return query.denied;
    if (scenario(cookies) === 'error') return serverError();
    const period = periodOf(query.url);
    if (period instanceof Response) return period;
    const operators = operatorsOf(scopeOf(query.actor), query.url.searchParams.get('operatorId'));
    if (operators instanceof Response) return operators;
    return ok(buildReport(period, operators, mockNow()));
  }),

  http.get(`${API}/supervisor/shifts`, ({ request, cookies }) => {
    if (scenario(cookies) === 'missing') return missing('GET', '/supervisor/shifts');
    const query = readQuery(request, cookies, SUPERVISOR_ROLES);
    if (query.denied) return query.denied;
    if (scenario(cookies) === 'error') return serverError();
    const period = periodOf(query.url);
    if (period instanceof Response) return period;
    const operators = operatorsOf(scopeOf(query.actor), query.url.searchParams.get('operatorId'));
    if (operators instanceof Response) return operators;
    if (operators && !operators.length) return ok([]);
    return ok(mockShiftsBetween(operators, period.from, period.to).map(view));
  }),

  http.post(`${API}/supervisor/shifts`, async ({ request, cookies }) => {
    if (scenario(cookies) === 'missing') return missing('POST', '/supervisor/shifts');
    const { actor, denied } = guard(request, cookies, SUPERVISOR_ROLES);
    if (denied) return denied;
    const body = await readBody(request);
    const problems = bodyProblems(body, true);
    if (problems.length) return rejected(problems);
    const operatorId = String(body.operatorId);
    if (!inScope(scopeOf(actor), operatorId)) return fail(403, 'FORBIDDEN', OUT_OF_SCOPE);
    if (!realDate(body.date)) return badRequest('date YYYY-MM-DD sana bo‘lishi kerak');
    const times = shiftTimes(body.date, String(body.start), String(body.end));
    if (!times) return badRequest('Smena davomiyligi 1–16 soat bo‘lishi kerak');
    const now = mockNow();
    const comment = typeof body.comment === 'string' ? body.comment.trim() || null : null;
    const row = { operatorId, date: body.date, ...times, comment, createdBy: actor.id, updatedBy: actor.id, updatedAt: now };
    const conflict = conflictOf(row);
    if (conflict) return conflict;
    // Nest `@Post()` — 201.
    return ok(view(saveMockShift(row)), 201);
  }),

  http.patch(`${API}/supervisor/shifts/:id`, async ({ request, cookies, params }) => {
    if (scenario(cookies) === 'missing') return missing('PATCH', `/supervisor/shifts/${String(params.id)}`);
    const { actor, denied } = guard(request, cookies, SUPERVISOR_ROLES);
    if (denied) return denied;
    const id = String(params.id);
    if (!SHIFT_ID.test(id)) return badRequest('id musbat son bo‘lishi kerak');
    const body = await readBody(request);
    const problems = bodyProblems(body, false);
    if (problems.length) return rejected(problems);
    const current = mockShiftById(id);
    if (!current) return fail(404, 'NOT_FOUND', NOT_FOUND);
    if (!inScope(scopeOf(actor), current.operatorId)) return fail(403, 'FORBIDDEN', OUT_OF_SCOPE);
    if (body.date !== undefined && !realDate(body.date)) return badRequest('date YYYY-MM-DD sana bo‘lishi kerak');
    const date = typeof body.date === 'string' ? body.date : current.date;
    const start = typeof body.start === 'string' ? body.start : hhmm(current.startsAt);
    const end = typeof body.end === 'string' ? body.end : hhmm(current.endsAt);
    const times = shiftTimes(date, start, end);
    if (!times) return badRequest('Smena davomiyligi 1–16 soat bo‘lishi kerak');
    const comment = body.comment === undefined ? current.comment : typeof body.comment === 'string' ? body.comment.trim() || null : null;
    const row: MockShift = { ...current, date, ...times, comment, updatedBy: actor.id, updatedAt: mockNow() };
    const conflict = conflictOf(row);
    if (conflict) return conflict;
    return ok(view(saveMockShift(row)));
  }),

  http.delete(`${API}/supervisor/shifts/:id`, ({ request, cookies, params }) => {
    if (scenario(cookies) === 'missing') return missing('DELETE', `/supervisor/shifts/${String(params.id)}`);
    const { actor, denied } = guard(request, cookies, SUPERVISOR_ROLES);
    if (denied) return denied;
    const id = String(params.id);
    if (!SHIFT_ID.test(id)) return badRequest('id musbat son bo‘lishi kerak');
    const current = mockShiftById(id);
    if (!current) return fail(404, 'NOT_FOUND', NOT_FOUND);
    if (!inScope(scopeOf(actor), current.operatorId)) return fail(403, 'FORBIDDEN', OUT_OF_SCOPE);
    removeMockShift(id);
    return ok({ id, deleted: true });
  }),

  http.get(`${API}/operator/shifts/report`, ({ request, cookies }) => {
    if (scenario(cookies) === 'missing') return missing('GET', '/operator/shifts/report');
    const query = readQuery(request, cookies, OPERATOR_ROLES);
    if (query.denied) return query.denied;
    const operatorId = query.url.searchParams.get('operatorId');
    if (operatorId && operatorId !== query.actor.id) return fail(403, 'FORBIDDEN', OTHER_OPERATOR);
    if (scenario(cookies) === 'error') return serverError();
    const period = periodOf(query.url);
    if (period instanceof Response) return period;
    return ok(buildReport(period, [query.actor.id], mockNow()));
  }),

  http.get(`${API}/operator/shifts`, ({ request, cookies }) => {
    if (scenario(cookies) === 'missing') return missing('GET', '/operator/shifts');
    const query = readQuery(request, cookies, OPERATOR_ROLES);
    if (query.denied) return query.denied;
    const operatorId = query.url.searchParams.get('operatorId');
    if (operatorId && operatorId !== query.actor.id) return fail(403, 'FORBIDDEN', OTHER_OPERATOR);
    if (scenario(cookies) === 'error') return serverError();
    const period = periodOf(query.url);
    if (period instanceof Response) return period;
    return ok(mockShiftsBetween([query.actor.id], period.from, period.to).map(view));
  }),
];
