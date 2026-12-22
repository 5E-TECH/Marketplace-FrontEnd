import { http } from 'msw';
import type { AttendanceDay, Shift, ShiftTeamRef } from '../../features/shifts/model/shiftTypes';
import { deriveDay, totalsOf } from '../attendanceRules';
import { db } from '../db';
import { allMockAccounts, type MockAccount } from '../fixtures/users';
import { mockNow } from '../mockClock';
import { MOCK_GRACE_MINUTES, mockShiftOf, mockShiftsBetween, mockStateEvents, removeMockShift, setMockShift } from '../shiftStore';
import { addDays, API, fail, ok, tashkentDate } from '../utils';
import { extraFields, guard, invalid, rejected } from './staff';

/**
 * Smena jadvali va davomat (FE-63, OPR-9) — TAKLIF (backendda yo'q, BE-88; docs/api-taklif/fe-63-smena-davomat.md).
 * Mock qat'iy NestJS backenddek: `forbidNonWhitelisted` (ortiqcha maydon — 400 «property X should not exist»),
 * class-validator xatolari bitta 400 da (`message` massiv, `details`), noto'g'ri rol — 403.
 *  - `GET /supervisor/shifts?from&to` (SUPERVISOR) — o'z jamoasi jadvali, davr ≤ 31 kun; jamoa yo'q — `team: null`.
 *  - `PUT /supervisor/shifts` `{ items }` (SUPERVISOR) — 1..500 katak: smena yoki `dayOff: true`; o'tgan kun — 400,
 *    jamoada yo'q operator — 404, nofaol yoki bloklangan — 409, jamoa yo'q — 409. Hammasi yoki hech biri.
 *  - `GET /supervisor/attendance?from&to` (SUPERVISOR) — bugungacha, ≤ 31 kun: kunlar, operatorlar jami, jamoa jami.
 *  - `GET /operator/shifts?from&to` (OPERATOR_LEAD) — o'z kunlari (har kun bitta qator, kelajak ham), ≤ 31 kun.
 * Ssenariy cookie `mockShifts`: `missing` — hamma yo'l 404 (server hali bermaydi), `error` — o'qish 500.
 */

const SUPERVISOR = ['SUPERVISOR'];
const OPERATOR = ['OPERATOR_LEAD'];
const MAX_DAYS = 31;
const MAX_ITEMS = 500;
const AHEAD_DAYS = 62;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const ITEM_KEYS = ['operatorId', 'date', 'start', 'end', 'breakMinutes', 'dayOff'] as const;

const scenario = (cookies: Record<string, string>) => cookies.mockShifts ?? '';
const missing = (method: string, path: string) => fail(404, 'NOT_FOUND', `Cannot ${method} /api/v1${path}`);
const serverError = () => fail(500, 'INTERNAL_ERROR', 'Ichki xatolik — keyinroq urinib ko‘ring');

function validDay(value: string | null): value is string {
  if (!value || !DAY_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
const clockMinutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));

/** `?from&to`: faqat shu ikki parametr, haqiqiy sana, from ≤ to, ≤ 31 kun; `untilToday` — kelajak yo'q (davomat). */
function readPeriod(url: URL, untilToday = false): { from: string; to: string } | Response {
  const extra = extraFields(url.searchParams.keys(), ['from', 'to']);
  if (extra.length) return rejected(extra);
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  if (!validDay(from)) return invalid('from', 'from YYYY-MM-DD sana');
  if (!validDay(to)) return invalid('to', 'to YYYY-MM-DD sana');
  if (from > to) return invalid('from', 'from to dan katta bo‘lmasin');
  if (daysBetween(from, to) > MAX_DAYS) return invalid('to', `Davr ${MAX_DAYS} kundan oshmasin`);
  if (untilToday && to > tashkentDate(mockNow())) return invalid('to', 'Davomat bugungacha — kelajak kun yo‘q');
  return { from, to };
}

function teamOf(actor: MockAccount): ShiftTeamRef | null {
  const team = db.teams.find((item) => item.supervisorId === actor.id);
  return team ? { id: team.id, supervisorId: actor.id, supervisorName: actor.name } : null;
}

const membersOf = (teamId: string) => allMockAccounts()
  .filter((account) => account.role === 'OPERATOR_LEAD' && !account.isDeleted && account.staff?.teamId === teamId)
  .sort((a, b) => a.name.localeCompare(b.name, 'uz'));
const canWork = (account: MockAccount) => !account.isBlocked && account.isActive && !account.staff?.inactive;

function daysOf(account: MockAccount, from: string, to: string, withDayOff: boolean): AttendanceDay[] {
  const now = mockNow();
  const events = mockStateEvents(account.id);
  const rows: AttendanceDay[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const shift = mockShiftOf(account.id, date);
    const day = deriveDay({
      operatorId: account.id, name: account.name, date, events, now, graceMinutes: MOCK_GRACE_MINUTES,
      shift: shift ? { start: shift.start, end: shift.end, breakMinutes: shift.breakMinutes } : null,
    });
    if (withDayOff || shift || day.checkInAt) rows.push(day);
  }
  return rows;
}

type Problem = { field: string; error: string };

/** class-validator qismi: har katak maydonlari (hammasi bitta 400 da). */
function itemProblems(items: unknown[]): Problem[] {
  const problems: Problem[] = [];
  items.forEach((raw, index) => {
    const at = (field: string) => `items.${index}.${field}`;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      problems.push({ field: `items.${index}`, error: `items.${index} obyekt bo‘lishi kerak` });
      return;
    }
    const item = raw as Record<string, unknown>;
    for (const extra of extraFields(Object.keys(item), ITEM_KEYS)) problems.push({ field: at(extra.field), error: `${at('')}${extra.error}` });
    if (typeof item.operatorId !== 'string' || !item.operatorId.trim()) problems.push({ field: at('operatorId'), error: `${at('operatorId')} bo‘sh bo‘lmasin` });
    if (typeof item.date !== 'string' || !validDay(item.date)) problems.push({ field: at('date'), error: `${at('date')} YYYY-MM-DD sana` });
    if ('dayOff' in item) {
      if (item.dayOff !== true) problems.push({ field: at('dayOff'), error: `${at('dayOff')} faqat true` });
      else if ('start' in item || 'end' in item || 'breakMinutes' in item) problems.push({ field: at('dayOff'), error: `${at('dayOff')} bilan start, end va breakMinutes yuborilmaydi` });
      return;
    }
    if (typeof item.start !== 'string' || !CLOCK.test(item.start)) problems.push({ field: at('start'), error: `${at('start')} HH:MM vaqt` });
    if (typeof item.end !== 'string' || !CLOCK.test(item.end)) problems.push({ field: at('end'), error: `${at('end')} HH:MM vaqt` });
    if (typeof item.breakMinutes !== 'number' || !Number.isInteger(item.breakMinutes) || item.breakMinutes < 0 || item.breakMinutes > 180) {
      problems.push({ field: at('breakMinutes'), error: `${at('breakMinutes')} 0–180 butun son` });
    }
  });
  return problems;
}

export const shiftsHandlers = [
  http.get(`${API}/supervisor/shifts`, ({ request, cookies }) => {
    if (scenario(cookies) === 'missing') return missing('GET', '/supervisor/shifts');
    const { actor, denied } = guard(request, cookies, SUPERVISOR);
    if (denied) return denied;
    if (scenario(cookies) === 'error') return serverError();
    const period = readPeriod(new URL(request.url));
    if (period instanceof Response) return period;
    const team = teamOf(actor);
    const ids = new Set(team ? membersOf(team.id).map((account) => account.id) : []);
    return ok({ team, ...period, graceMinutes: MOCK_GRACE_MINUTES, items: team ? mockShiftsBetween(ids, period.from, period.to) : [] });
  }),

  http.put(`${API}/supervisor/shifts`, async ({ request, cookies }) => {
    if (scenario(cookies) === 'missing') return missing('PUT', '/supervisor/shifts');
    const { actor, denied } = guard(request, cookies, SUPERVISOR);
    if (denied) return denied;
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object' || Array.isArray(body)) return invalid('items', 'items massiv bo‘lishi kerak');
    const extra = extraFields(Object.keys(body), ['items']);
    if (extra.length) return rejected(extra);
    if (!Array.isArray(body.items)) return invalid('items', 'items massiv bo‘lishi kerak');
    if (!body.items.length) return invalid('items', 'items kamida 1 ta');
    if (body.items.length > MAX_ITEMS) return invalid('items', `items ko‘pi bilan ${MAX_ITEMS} ta`);
    const problems = itemProblems(body.items);
    if (problems.length) return rejected(problems);
    const items = body.items as Array<Record<string, unknown> & { operatorId: string; date: string }>;

    // Biznes qoidalari (servis): sana oralig'i, vaqt tartibi, takror katak.
    const today = tashkentDate(mockNow());
    const seen = new Set<string>();
    for (const [index, item] of items.entries()) {
      const key = `${item.operatorId}|${item.date}`;
      if (seen.has(key)) return invalid(`items.${index}`, 'Bir operator va kun ikki marta berilgan');
      seen.add(key);
      if (item.date < today) return invalid(`items.${index}.date`, 'O‘tgan kun jadvalini o‘zgartirib bo‘lmaydi');
      if (item.date > addDays(today, AHEAD_DAYS)) return invalid(`items.${index}.date`, `Jadval ko‘pi bilan ${AHEAD_DAYS} kun oldinga tuziladi`);
      if (item.dayOff === true) continue;
      const length = clockMinutes(String(item.end)) - clockMinutes(String(item.start));
      if (length <= 0) return invalid(`items.${index}.end`, 'Tugash boshlanishdan keyin bo‘lsin (tun smenasi yo‘q)');
      if (length < 60 || length > 720) return invalid(`items.${index}.end`, 'Smena 1 soatdan 12 soatgacha bo‘lsin');
      if (Number(item.breakMinutes) >= length) return invalid(`items.${index}.breakMinutes`, 'Tanaffus smenadan qisqa bo‘lsin');
    }
    const team = teamOf(actor);
    if (!team) return fail(409, 'TEAM_REQUIRED', 'Sizga jamoa biriktirilmagan — admin jamoa yaratadi');
    const members = new Map(membersOf(team.id).map((account) => [account.id, account]));
    for (const item of items) {
      const member = members.get(item.operatorId);
      if (!member) return fail(404, 'NOT_FOUND', 'Operator jamoangizda topilmadi', undefined, { operatorId: item.operatorId });
      if (!canWork(member)) return fail(409, 'OPERATOR_NOT_ACTIVE', 'Operator nofaol yoki bloklangan — jadvalga qo‘yilmaydi', undefined, { operatorId: item.operatorId });
    }

    const updatedAt = new Date(mockNow()).toISOString();
    const saved: Shift[] = [];
    let removed = 0;
    for (const item of items) {
      if (item.dayOff === true) {
        if (removeMockShift(item.operatorId, item.date)) removed += 1;
        continue;
      }
      const shift: Shift = {
        operatorId: item.operatorId, date: item.date, start: String(item.start), end: String(item.end), breakMinutes: Number(item.breakMinutes),
        updatedAt, updatedBy: { id: actor.id, name: actor.name },
      };
      setMockShift(shift);
      saved.push(shift);
    }
    return ok({ saved: saved.length, removed, items: saved });
  }),

  http.get(`${API}/supervisor/attendance`, ({ request, cookies }) => {
    if (scenario(cookies) === 'missing') return missing('GET', '/supervisor/attendance');
    const { actor, denied } = guard(request, cookies, SUPERVISOR);
    if (denied) return denied;
    if (scenario(cookies) === 'error') return serverError();
    const period = readPeriod(new URL(request.url), true);
    if (period instanceof Response) return period;
    const team = teamOf(actor);
    const members = team ? membersOf(team.id) : [];
    const byOperator = members.map((account) => ({ account, days: daysOf(account, period.from, period.to, false) }))
      .filter(({ account, days }) => canWork(account) || days.length > 0);
    const items = byOperator.flatMap(({ days }) => days)
      .sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name, 'uz'));
    return ok({
      team, ...period, graceMinutes: MOCK_GRACE_MINUTES, generatedAt: new Date(mockNow()).toISOString(), items,
      operators: byOperator.map(({ account, days }) => ({ operatorId: account.id, name: account.name, ...totalsOf(days) })),
      totals: totalsOf(items),
    });
  }),

  http.get(`${API}/operator/shifts`, ({ request, cookies }) => {
    if (scenario(cookies) === 'missing') return missing('GET', '/operator/shifts');
    const { actor, denied } = guard(request, cookies, OPERATOR);
    if (denied) return denied;
    if (scenario(cookies) === 'error') return serverError();
    const period = readPeriod(new URL(request.url));
    if (period instanceof Response) return period;
    const items = daysOf(actor, period.from, period.to, true);
    return ok({ ...period, graceMinutes: MOCK_GRACE_MINUTES, generatedAt: new Date(mockNow()).toISOString(), items, totals: totalsOf(items) });
  }),
];
