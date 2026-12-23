import { http } from 'msw';
import type { CallReport, CallReportRow, CallStats, PhoneNumber, PhoneNumberSetting, PhoneNumberStatus, ReportNumberState } from '../../features/telephony/model/telephonyTypes';
import { db } from '../db';
import { MOCK_OPERATORS } from '../orderStore';
import { API, addDays, fail, ok, tashkentDate } from '../utils';
import { extraFields, guard, rejected } from './staff';
import { mockSupervisorCalls } from './supervisor';

/**
 * Telefoniya (FE-68) — backend BE-93 (dev 5b740fc) aynan: `GET /calls/report` (SUPERVISOR, ADMIN, SUPERADMIN), raqamlar
 * to'plami `GET|POST /admin/phone-numbers`, `PATCH|DELETE /admin/phone-numbers/{id}` (ADMIN, SUPERADMIN) va tekshiruv
 * sozlamasi `GET|PUT /admin/settings/phone-numbers` (o'qish ADMIN, SUPERADMIN; o'zgartirish SUPERADMIN). Validatsiya
 * xabarlari, 404/409 kodlari, audit amallari (`telephony.number.*`, `entityType=PhoneNumber`) va ko'rsatkichlar ta'rifi
 * (`call-stats.ts`: javob foizi maxraji — mijozgacha yetgan, 0,1 gacha pastga) backenddagidek.
 * Hisobot qo'ng'iroqlari: bugungi — FE-11 «Qo‘ng‘iroq yozuvlari» mocki (`GET /calls` bilan bir xil), oldingi kunlar —
 * shu yerdagi tarix (FE-11 ro'yxati faqat bugungi namunani ko'rsatadi).
 * Taklif (docs/api-taklif/fe-68-telefoniya.md §1): hisobotda `numberCheck` va `rows[].numberState` — real server
 * bermaydi, ekran ularsiz ishlaydi.
 */

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const REPORT_ROLES = ['SUPERVISOR', 'ADMIN', 'SUPERADMIN'];
const ADMIN = ['ADMIN', 'SUPERADMIN'];
/** Backend `CALL_REPORT_MAX_DAYS`, `CALL_REPORT_DEFAULT_DAYS`. */
const MAX_DAYS = 366;
const DEFAULT_DAYS = 7;
const PROVIDER_CHOSEN = 'Raqamni provayder tanlagan';
const PHONE = /^\+998\d{9}$/;
const ID = /^[1-9]\d{0,18}$/;
const GROUPS = ['NUMBER', 'DAY', 'OPERATOR', 'CHANNEL'] as const;
type Group = (typeof GROUPS)[number];
const LIMITS = { minAnswerPercent: { min: 0, max: 90 }, windowDays: { min: 1, max: 90 }, minCalls: { min: 1, max: 10_000 } } as const;
type SettingKey = keyof typeof LIMITS;
const SETTING_KEYS = Object.keys(LIMITS) as SettingKey[];

/** `lead.call` (hisobot uchun kerakli ustunlar). */
interface MockTelCall {
  id: string;
  platformNumber: string | null;
  operatorId: string;
  operatorName: string;
  channel: 'OFFICE' | 'APP_VOIP' | 'APP_BRIDGE';
  requestedAt: number;
  answeredAt: number | null;
  endReason: string | null;
  durationSeconds: number | null;
}

/** `lead.phone_number`. */
interface MockPhoneNumber {
  id: string;
  number: string;
  provider: string | null;
  status: PhoneNumberStatus;
  spam: { at: number; source: 'AUTO' | 'ADMIN'; reason: string | null } | null;
  statsFrom: number;
  lastUsedAt: number | null;
  checked: { at: number; reached: number; answered: number } | null;
  replacedById: string | null;
  replaceRequestedAt: number | null;
  replaceError: string | null;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

interface TelephonyStore {
  now: number;
  history: MockTelCall[];
  numbers: MockPhoneNumber[];
  setting: { minAnswerPercent: number; windowDays: number; minCalls: number; updatedBy: string | null; updatedAt: number };
  replacementEnabled: boolean;
}

/** Takrorlanadigan tasodif (mulberry32): har yuklanishda bir xil tarix. */
function prng(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const dayStart = (day: string) => Date.parse(`${day}T00:00:00+05:00`);
/** Kunlik tekshiruv vaqti (backend: Toshkent 04:40). */
const checkTime = (day: string) => dayStart(day) + (4 * 60 + 40) * MINUTE;
/** `at` dan oldingi oxirgi kunlik tekshiruv. */
function lastCheckBefore(at: number): number {
  const today = checkTime(tashkentDate(at));
  return today <= at ? today : checkTime(addDays(tashkentDate(at), -1));
}

/**
 * Raqamlar profili: kuniga qo'ng'iroq, javob ehtimoli, necha kun oldindan necha kun oldingacha ishlatilgan. `null` —
 * raqamni provayder tanlagan (to'plamda ishlatiladigan raqam qolmagan paytlar).
 */
const PROFILES: ReadonlyArray<{ number: string | null; perDay: number; answer: number; from: number; to: number }> = [
  { number: '+998712000000', perDay: 14, answer: 0.62, from: 60, to: 1 },
  { number: '+998712000001', perDay: 12, answer: 0.58, from: 45, to: 1 },
  { number: '+998712000002', perDay: 16, answer: 0.18, from: 40, to: 3 },
  { number: '+998712000003', perDay: 10, answer: 0.5, from: 60, to: 21 },
  { number: '+998712000004', perDay: 12, answer: 0.21, from: 60, to: 11 },
  { number: '+998712000005', perDay: 13, answer: 0.6, from: 10, to: 1 },
  { number: '+998712000006', perDay: 11, answer: 0.24, from: 30, to: 1 },
  { number: null, perDay: 1, answer: 0.5, from: 60, to: 1 },
];
/** Bugungi (FE-11 namunasi) qo'ng'iroqlar navbat bilan shu raqamlardan chiqqan. */
const TODAY_NUMBERS = ['+998712000000', '+998712000001', '+998712000005', '+998712000006'];

function historyFrom(now: number): MockTelCall[] {
  const today = tashkentDate(now);
  const OPERATORS = MOCK_OPERATORS.slice(0, 10);
  const calls: MockTelCall[] = [];
  PROFILES.forEach((profile, index) => {
    const random = prng(1000 + index * 7919);
    for (let ago = profile.from; ago >= profile.to; ago -= 1) {
      const start = dayStart(addDays(today, -ago)) + 9 * 60 * MINUTE;
      for (let slot = 0; slot < profile.perDay; slot += 1) {
        const requestedAt = start + Math.round((slot * 10 * 60 * MINUTE) / profile.perDay + random() * 5 * MINUTE);
        const roll = random();
        const operator = OPERATORS[(calls.length + slot) % OPERATORS.length];
        const notReached = roll > 0.95;
        const answered = !notReached && random() < profile.answer;
        const miss = random();
        const endReason = notReached ? (['OPERATOR_NO_ANSWER', 'CANCELLED', 'FAILED'] as const)[Math.floor(miss * 3)]
          : answered ? 'ANSWERED' : miss < 0.6 ? 'NO_ANSWER' : miss < 0.8 ? 'BUSY' : 'UNREACHABLE';
        calls.push({
          id: `TH-${index}-${ago}-${slot}`,
          platformNumber: profile.number,
          operatorId: operator.id,
          operatorName: operator.name,
          channel: slot % 7 === 3 ? 'APP_BRIDGE' : 'OFFICE',
          requestedAt,
          answeredAt: answered ? requestedAt + 9_000 : null,
          endReason,
          durationSeconds: answered ? 35 + Math.round(random() * 180) : null,
        });
      }
    }
  });
  return calls;
}

/** Bugungi qo'ng'iroqlar — FE-11 mockidagi `GET /calls` qatorlari (javob, sabab, davomiylik o'sha yerdan). */
function todayCalls(): MockTelCall[] {
  return mockSupervisorCalls().map((call, index) => ({
    id: call.id,
    platformNumber: TODAY_NUMBERS[index % TODAY_NUMBERS.length],
    operatorId: call.operatorId,
    operatorName: call.operatorName ?? call.operatorId,
    channel: call.channel,
    requestedAt: Date.parse(call.requestedAt),
    answeredAt: call.answeredAt ? Date.parse(call.answeredAt) : null,
    endReason: call.endReason,
    durationSeconds: call.durationSeconds,
  }));
}

const allCalls = (): MockTelCall[] => [...current().history, ...todayCalls()];

/** Backend `percent`: 0,1 aniqlikda pastga; maxraj 0 — null. */
const percent = (part: number, whole: number): number | null => (whole > 0 ? Math.floor((part * 1000) / whole) / 10 : null);

/** Backend `CALL_STATS_COLUMNS` + `callStats` aynan. */
export function mockCallStats(calls: readonly Pick<MockTelCall, 'answeredAt' | 'endReason' | 'durationSeconds'>[]): CallStats {
  let answered = 0; let noAnswer = 0; let busy = 0; let unreachable = 0; let open = 0; let durationSum = 0; let durationCount = 0;
  for (const call of calls) {
    if (call.answeredAt !== null) {
      answered += 1;
      if (call.durationSeconds !== null) { durationSum += call.durationSeconds; durationCount += 1; }
    } else if (call.endReason === 'NO_ANSWER') noAnswer += 1;
    else if (call.endReason === 'BUSY') busy += 1;
    else if (call.endReason === 'UNREACHABLE') unreachable += 1;
    else if (call.endReason === null) open += 1;
  }
  const reached = answered + noAnswer + busy + unreachable;
  return {
    calls: calls.length, reached, answered, noAnswer, busy, unreachable, notReached: calls.length - reached - open, open,
    answerRate: percent(answered, reached),
    averageDurationSeconds: durationCount ? Math.round(durationSum / durationCount) : null,
  };
}

/** Raqamning joriy ko'rsatkichlari (backend `PhoneNumberService.rows`): sozlamadagi davr, qo'shilgan/spam olingan paytdan. */
function numberStats(row: MockPhoneNumber, at: number, windowDays = current().setting.windowDays): CallStats {
  const since = Math.max(row.statsFrom, at - windowDays * DAY);
  return mockCallStats(allCalls().filter((call) => call.platformNumber === row.number && call.requestedAt <= at && call.requestedAt >= since
    && (row.status !== 'REPLACED' || call.requestedAt <= row.updatedAt)));
}

function seedNumbers(now: number, history: readonly MockTelCall[]): MockPhoneNumber[] {
  const today = tashkentDate(now);
  const at = (ago: number, minutes: number) => dayStart(addDays(today, -ago)) + minutes * MINUTE;
  const lastUsed = (number: string) => history.filter((call) => call.platformNumber === number).reduce<number | null>((max, call) => Math.max(max ?? 0, call.requestedAt), null);
  const base = (id: string, number: string, createdAgo: number): MockPhoneNumber => ({
    id, number, provider: null, status: 'ACTIVE', spam: null, statsFrom: at(createdAgo, 8 * 60), lastUsedAt: lastUsed(number), checked: null,
    replacedById: null, replaceRequestedAt: null, replaceError: null, createdAt: at(createdAgo, 8 * 60), updatedAt: at(createdAgo, 8 * 60), deletedAt: null,
  });
  return [
    base('1', '+998712000000', 60),
    base('2', '+998712000001', 45),
    { ...base('3', '+998712000002', 40), updatedAt: at(1, 4 * 60 + 41), replaceError: 'Provayder javob bermadi (kutish vaqti tugadi)' },
    { ...base('4', '+998712000003', 60), status: 'INACTIVE', updatedAt: at(20, 10 * 60) },
    { ...base('5', '+998712000004', 60), status: 'REPLACED', replacedById: '6', updatedAt: at(10, 4 * 60 + 41) },
    { ...base('6', '+998712000005', 10), createdAt: at(10, 4 * 60 + 41), statsFrom: at(10, 4 * 60 + 41), updatedAt: at(10, 4 * 60 + 41) },
    base('7', '+998712000006', 30),
  ];
}

let store: TelephonyStore | null = null;

function current(): TelephonyStore {
  if (store) return store;
  const now = Date.now();
  const today = tashkentDate(now);
  const history = historyFrom(now);
  store = {
    now, history, numbers: [], replacementEnabled: true,
    setting: { minAnswerPercent: 30, windowDays: 7, minCalls: 50, updatedBy: null, updatedAt: dayStart(addDays(today, -60)) },
  };
  store.numbers = seedNumbers(now, history);
  seedChecks(store);
  return store;
}

/** Kunlik tekshiruv natijalari va tizim auditi (backend `PhoneNumberCheckService`): spam, almashtirildi, almashtirilmadi. */
function seedChecks(state: TelephonyStore): void {
  const today = tashkentDate(state.now);
  const { minAnswerPercent, windowDays, minCalls } = state.setting;
  const byNumber = (number: string) => state.numbers.find((row) => row.number === number)!;
  const reasonOf = (stats: CallStats) => `Javob foizi ${String(stats.answerRate)}% (chegara ${String(minAnswerPercent)}%), oxirgi ${String(windowDays)} kunda ${String(stats.reached)} qo‘ng‘iroq`;
  const system: Array<{ at: number; action: string; entityId: string; meta: Record<string, unknown> }> = [];
  const spam = (row: MockPhoneNumber, ago: number) => {
    const at = checkTime(addDays(today, -ago));
    const stats = numberStats(row, at, windowDays);
    row.spam = { at, source: 'AUTO', reason: reasonOf(stats) };
    row.checked = { at, reached: stats.reached, answered: stats.answered };
    system.push({ at, action: 'telephony.number.spam', entityId: row.id, meta: { number: row.number, answerRate: stats.answerRate, reached: stats.reached, answered: stats.answered, minAnswerPercent, windowDays, minCalls } });
  };
  // +998 71 200-00-04: 10 kun oldin spam → provayder yangi raqam berdi (+998 71 200-00-05).
  const replaced = byNumber('+998712000004');
  spam(replaced, 10);
  system.push({ at: replaced.updatedAt, action: 'telephony.number.replaced', entityId: replaced.id, meta: { number: replaced.number, newNumber: '+998712000005', provider: null, reason: replaced.spam?.reason ?? null } });
  // +998 71 200-00-02: 2 kun oldin spam, provayder ikki marta javob bermadi.
  const failed = byNumber('+998712000002');
  spam(failed, 2);
  for (const ago of [2, 1]) system.push({ at: checkTime(addDays(today, -ago)) + MINUTE, action: 'telephony.number.replace-failed', entityId: failed.id, meta: { number: failed.number, newNumber: null, error: failed.replaceError, reason: failed.spam?.reason ?? null } });
  // Ishlatiladigan raqamlar — oxirgi tekshiruv (bugun yoki kecha 04:40).
  const lastCheck = lastCheckBefore(state.now);
  for (const row of state.numbers.filter((item) => item.status === 'ACTIVE' && !item.spam)) {
    const stats = numberStats(row, lastCheck, windowDays);
    row.checked = { at: lastCheck, reached: stats.reached, answered: stats.answered };
  }
  const off = byNumber('+998712000003');
  const offCheck = lastCheckBefore(off.updatedAt);
  const offStats = numberStats(off, offCheck, windowDays);
  off.checked = { at: offCheck, reached: offStats.reached, answered: offStats.answered };

  const iso = (value: number) => new Date(value).toISOString();
  const entries = [
    ...system.map((item, index) => ({ id: `PN-sys-${String(index)}`, createdAt: iso(item.at), actorId: null, actorName: null, action: item.action, entityType: 'PhoneNumber', entityId: item.entityId, meta: item.meta })),
    {
      id: 'PN-seed-add', createdAt: iso(byNumber('+998712000006').createdAt), actorId: 'U-0007', actorName: 'Nodira Karimova', action: 'telephony.number.add', entityType: 'PhoneNumber', entityId: '7',
      meta: { after: { number: '+998712000006', provider: null, status: 'ACTIVE', spam: null }, ip: '127.0.0.1' },
    },
    {
      id: 'PN-seed-off', createdAt: iso(off.updatedAt), actorId: 'U-0007', actorName: 'Nodira Karimova', action: 'telephony.number.update', entityType: 'PhoneNumber', entityId: off.id,
      meta: { before: { number: off.number, provider: null, status: 'ACTIVE', spam: null }, after: { number: off.number, provider: null, status: 'INACTIVE', spam: null }, reason: 'Provayder shartnomasi tugadi', ip: '127.0.0.1' },
    },
  ];
  db.userAudit.push(...entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
}

export function resetMockTelephony(): void {
  store = null;
}

// ── e2e yordamchilari («baza» holati) ──

/** e2e: to'plamdagi raqamlar (o'chirilganlari bilan) — UI va «baza» solishtiriladi. */
export const mockPhoneNumberRows = (): readonly Readonly<MockPhoneNumber>[] => current().numbers;
/** e2e: tekshiruv sozlamasi. */
export const mockPhoneNumberSetting = () => ({ ...current().setting });
/** e2e: provayderda almashtirish ulanganmi (real backend hozir — yo'q). */
export function setMockPhoneNumberReplacement(enabled: boolean): void {
  current().replacementEnabled = enabled;
}
/** e2e: hisobot «bazadan» — backend so'rovi bilan bir xil hisob (davr — Toshkent kunlari). */
export function mockCallReport(from: string, to: string, groupBy: Group = 'NUMBER'): CallReport {
  return buildReport(from, to, groupBy, null, null);
}

// ── javob shakllari ──

const iso = (value: number | null) => (value === null ? null : new Date(value).toISOString());
const usable = (row: MockPhoneNumber) => row.status === 'ACTIVE' && !row.spam && row.deletedAt === null;

function numberView(row: MockPhoneNumber): PhoneNumber {
  const now = Date.now();
  const checked = row.checked;
  return {
    id: row.id,
    number: row.number,
    provider: row.provider,
    status: row.status,
    usable: usable(row),
    spam: row.spam ? { at: new Date(row.spam.at).toISOString(), source: row.spam.source, reason: row.spam.reason } : null,
    stats: numberStats(row, now),
    lastCheck: checked ? { at: new Date(checked.at).toISOString(), reached: checked.reached, answerRate: percent(checked.answered, checked.reached) } : null,
    lastUsedAt: iso(row.lastUsedAt),
    replacedBy: row.replacedById ? current().numbers.find((item) => item.id === row.replacedById)?.number ?? null : null,
    replaceError: row.replaceError,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

/** Audit — holat, ko'rsatkichlarsiz (backend `auditView`). */
const auditView = (dto: PhoneNumber) => ({ number: dto.number, provider: dto.provider, status: dto.status, spam: dto.spam && { source: dto.spam.source, reason: dto.spam.reason } });

function settingView(): PhoneNumberSetting {
  const { minAnswerPercent, windowDays, minCalls, updatedBy, updatedAt } = current().setting;
  return { minAnswerPercent, windowDays, minCalls, updatedBy, updatedAt: new Date(updatedAt).toISOString() };
}

function writeAudit(actor: { id: string; name: string }, action: string, entityId: string, meta: Record<string, unknown>): void {
  db.userAudit.unshift({
    id: `PN-${Date.now().toString(36)}-${db.userAudit.length.toString()}`, createdAt: new Date().toISOString(),
    actorId: actor.id, actorName: actor.name, action, entityType: 'PhoneNumber', entityId, meta: { ...meta, ip: '127.0.0.1' },
  });
}

/** Hisobotdagi raqamning to'plamdagi holati (taklif §1): avval amaldagi qator, bo'lmasa — oxirgisi. */
function reportNumberState(number: string | null): ReportNumberState | null {
  if (!number) return null;
  const rows = current().numbers.filter((row) => row.number === number);
  const row = rows.find((item) => item.deletedAt === null && item.status !== 'REPLACED') ?? rows.at(-1);
  if (!row) return null;
  return {
    status: row.status,
    deleted: row.deletedAt !== null,
    spam: row.spam ? { source: row.spam.source, at: new Date(row.spam.at).toISOString() } : null,
    replacedBy: row.replacedById ? current().numbers.find((item) => item.id === row.replacedById)?.number ?? null : null,
  };
}

const KEY: Record<Group, (call: MockTelCall) => string | null> = {
  NUMBER: (call) => call.platformNumber,
  DAY: (call) => tashkentDate(call.requestedAt),
  OPERATOR: (call) => call.operatorId,
  CHANNEL: (call) => call.channel,
};

function buildReport(from: string, to: string, groupBy: Group, operatorId: string | null, number: string | null): CallReport {
  const start = dayStart(from);
  const end = dayStart(addDays(to, 1));
  const calls = allCalls().filter((call) => call.requestedAt >= start && call.requestedAt < end
    && (!operatorId || call.operatorId === operatorId) && (!number || call.platformNumber === number));
  const groups = new Map<string | null, MockTelCall[]>();
  for (const call of calls) {
    const key = KEY[groupBy](call);
    groups.set(key, [...(groups.get(key) ?? []), call]);
  }
  const names = new Map(calls.map((call) => [call.operatorId, call.operatorName]));
  const label = (key: string | null) => (groupBy === 'OPERATOR' ? names.get(String(key)) ?? `#${String(key)}` : key ?? PROVIDER_CHOSEN);
  const rows: CallReportRow[] = [...groups.entries()].map(([key, items]) => ({
    key, label: label(key), ...mockCallStats(items),
    ...(groupBy === 'NUMBER' ? { numberState: reportNumberState(key) } : {}),
  }));
  // Backend ORDER BY: DAY — kun tartibida; boshqalari — ko'p qo'ng'iroqdan kamiga, so'ng kalit (NULL — oxirida).
  const byKey = (a: CallReportRow, b: CallReportRow) => (a.key === null ? 1 : b.key === null ? -1 : a.key.localeCompare(b.key));
  rows.sort((a, b) => (groupBy === 'DAY' ? 0 : b.calls - a.calls) || byKey(a, b));
  const { minAnswerPercent, windowDays, minCalls } = current().setting;
  return { from, to, groupBy, totals: mockCallStats(calls), rows, numberCheck: { minAnswerPercent, windowDays, minCalls } };
}

/** `class-validator` `IsDateString({strict})` — haqiqiy sana. */
const isDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}/.test(value)) return false;
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value.slice(0, 10) && /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?$/.test(value);
};
/** Backend `toPhone`: bo'shliq, qavs, «+», «-» olib tashlanadi; faqat raqam bo'lsa — `+` bilan. */
const toPhone = (value: unknown): unknown => {
  if (typeof value !== 'string') return value;
  const digits = value.trim().replace(/[\s()+-]/g, '');
  return /^\d+$/.test(digits) ? `+${digits}` : value;
};
const asBody = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {});
/** Backend `trimmed`: yarim emoji (yolg'iz surrogat) olib tashlanadi, bo'shliqlar kesiladi. */
const trimmed = (value: unknown): unknown => (typeof value === 'string' ? value.replace(/\p{Cs}/gu, '').trim() : value);

/** Backend `lock`: raqam yo'q (yoki o'chirilgan) — 404; almashtirilgan — 409; provayderda almashtirilmoqda — 409. */
function locked(id: string): { row: MockPhoneNumber } | { error: Response } {
  const row = current().numbers.find((item) => item.id === id && item.deletedAt === null);
  if (!row) return { error: fail(404, 'NOT_FOUND', 'Raqam topilmadi') };
  if (row.status === 'REPLACED') return { error: fail(409, 'PHONE_NUMBER_REPLACED', 'Almashtirilgan raqam o‘zgartirilmaydi') };
  if (row.replaceRequestedAt !== null && row.replaceRequestedAt > Date.now() - 2 * DAY) {
    return { error: fail(409, 'PHONE_NUMBER_REPLACING', 'Raqam provayderda almashtirilmoqda, natijasi hali aniq emas — keyinroq qayta urinib ko‘ring') };
  }
  return { row };
}

export const telephonyNumbersHandlers = [
  // Tizim auditi (kunlik tekshiruv) do'kon yaratilganda yoziladi: audit so'rovi birinchi kelsa ham u jurnalda bo'lsin.
  // Javobni umumiy `GET /admin/audit` (admin.ts) beradi.
  http.get(`${API}/admin/audit`, ({ request }) => {
    if (new URL(request.url).searchParams.get('entityType') === 'PhoneNumber') current();
    return undefined;
  }),

  http.get(`${API}/calls/report`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, REPORT_ROLES);
    if (denied) return denied;
    const params = new URL(request.url).searchParams;
    const value = (key: string) => {
      const raw = params.get(key);
      return raw === null || raw === '' ? undefined : raw;
    };
    const errors = extraFields(params.keys(), ['from', 'to', 'groupBy', 'operatorId', 'number']);
    for (const key of ['from', 'to'] as const) {
      const raw = value(key);
      if (raw === undefined) continue;
      if (!isDate(raw)) errors.push({ field: key, error: `${key} must be a valid ISO 8601 date string` });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) errors.push({ field: key, error: `${key} YYYY-MM-DD` });
    }
    const groupBy = value('groupBy') ?? 'NUMBER';
    if (!(GROUPS as readonly string[]).includes(groupBy)) errors.push({ field: 'groupBy', error: `groupBy must be one of the following values: ${GROUPS.join(', ')}` });
    const operatorId = value('operatorId') ?? null;
    if (operatorId !== null && !ID.test(operatorId)) errors.push({ field: 'operatorId', error: 'operatorId musbat son bo‘lishi kerak' });
    const number = value('number') === undefined ? null : String(toPhone(value('number')));
    if (number !== null && !PHONE.test(number)) errors.push({ field: 'number', error: 'number +998XXXXXXXXX' });
    if (errors.length) return rejected(errors);
    const to = value('to') ?? tashkentDate();
    const from = value('from') ?? new Date(Date.parse(to) - (DEFAULT_DAYS - 1) * DAY).toISOString().slice(0, 10);
    if (from > to) return fail(400, 'VALIDATION_ERROR', 'from to dan katta');
    if ((Date.parse(to) - Date.parse(from)) / DAY + 1 > MAX_DAYS) return fail(400, 'VALIDATION_ERROR', `Davr ko‘pi bilan ${String(MAX_DAYS)} kun`);
    return ok(buildReport(from, to, groupBy as Group, operatorId, number));
  }),

  http.get(`${API}/admin/phone-numbers`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, ADMIN);
    if (denied) return denied;
    const params = new URL(request.url).searchParams;
    const errors = extraFields(params.keys(), ['replaced']);
    const replaced = params.get('replaced') || undefined;
    if (replaced !== undefined && replaced !== 'true' && replaced !== 'false') errors.push({ field: 'replaced', error: 'replaced must be one of the following values: true, false' });
    if (errors.length) return rejected(errors);
    const items = current().numbers.filter((row) => row.deletedAt === null && (replaced === 'true' || row.status !== 'REPLACED'))
      .sort((a, b) => Number(a.id) - Number(b.id)).map(numberView);
    return ok({ items, usable: items.filter((item) => item.usable).length, replacementEnabled: current().replacementEnabled });
  }),

  http.post(`${API}/admin/phone-numbers`, async ({ request, cookies }) => {
    const { actor, denied } = guard(request, cookies, ADMIN);
    if (denied) return denied;
    const body = asBody(await request.json().catch(() => ({})));
    const errors = extraFields(Object.keys(body), ['number', 'provider']);
    const number = toPhone(body.number);
    if (typeof number !== 'string' || !PHONE.test(number)) errors.push({ field: 'number', error: 'number +998XXXXXXXXX ko‘rinishida' });
    const provider = trimmed(body.provider);
    if (provider !== undefined && provider !== null) {
      if (typeof provider !== 'string') errors.push({ field: 'provider', error: 'provider must be a string' });
      else if (provider.length < 1) errors.push({ field: 'provider', error: 'provider must be longer than or equal to 1 characters' });
      else if (provider.length > 50) errors.push({ field: 'provider', error: 'provider must be shorter than or equal to 50 characters' });
    }
    if (errors.length) return rejected(errors);
    const state = current();
    if (state.numbers.some((row) => row.number === number && row.deletedAt === null && row.status !== 'REPLACED')) {
      return fail(409, 'PHONE_NUMBER_EXISTS', 'Bu raqam to‘plamda bor');
    }
    const now = Date.now();
    const row: MockPhoneNumber = {
      id: String(state.numbers.reduce((max, item) => Math.max(max, Number(item.id)), 0) + 1), number: number as string,
      provider: (provider as string | undefined) || null, status: 'ACTIVE', spam: null, statsFrom: now, lastUsedAt: null, checked: null,
      replacedById: null, replaceRequestedAt: null, replaceError: null, createdAt: now, updatedAt: now, deletedAt: null,
    };
    state.numbers.push(row);
    const dto = numberView(row);
    writeAudit(actor, 'telephony.number.add', row.id, { after: auditView(dto) });
    return ok(dto, 201);
  }),

  http.patch(`${API}/admin/phone-numbers/:id`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies, ADMIN);
    if (denied) return denied;
    const id = String(params.id);
    if (!ID.test(id)) return fail(400, 'VALIDATION_ERROR', 'id musbat son bo‘lishi kerak');
    const body = asBody(await request.json().catch(() => ({})));
    const errors = extraFields(Object.keys(body), ['status', 'spam', 'reason']);
    if ('status' in body && body.status !== undefined && body.status !== 'ACTIVE' && body.status !== 'INACTIVE') {
      errors.push({ field: 'status', error: 'status must be one of the following values: ACTIVE, INACTIVE' });
    }
    if ('spam' in body && body.spam !== undefined && typeof body.spam !== 'boolean') errors.push({ field: 'spam', error: 'spam must be a boolean value' });
    const reason = trimmed(body.reason);
    if (reason !== undefined && reason !== null) {
      if (typeof reason !== 'string') errors.push({ field: 'reason', error: 'reason must be a string' });
      else if (reason.length < 3) errors.push({ field: 'reason', error: 'reason must be longer than or equal to 3 characters' });
      else if (reason.length > 300) errors.push({ field: 'reason', error: 'reason must be shorter than or equal to 300 characters' });
    }
    if (errors.length) return rejected(errors);
    if (body.status === undefined && body.spam === undefined) return rejected([{ field: 'status', error: 'status yoki spam berilishi kerak' }]);
    const found = locked(id);
    if ('error' in found) return found.error;
    const { row } = found;
    const before = numberView(row);
    const now = Date.now();
    const text = typeof reason === 'string' && reason ? reason : null;
    if (body.status === 'ACTIVE' || body.status === 'INACTIVE') row.status = body.status;
    if (body.spam === true && !row.spam) row.spam = { at: now, source: 'ADMIN', reason: text };
    // Belgi bor, admin sababini yozdi — sabab adminniki bo'ladi (belgi vaqti o'zgarmaydi).
    else if (body.spam === true && row.spam && text) row.spam = { ...row.spam, source: 'ADMIN', reason: text };
    if (body.spam === false && row.spam) {
      Object.assign(row, { spam: null, replaceError: null, replaceRequestedAt: null, statsFrom: now });
    }
    row.updatedAt = now;
    const after = numberView(row);
    writeAudit(actor, 'telephony.number.update', id, { before: auditView(before), after: auditView(after), reason: text });
    return ok(after);
  }),

  http.delete(`${API}/admin/phone-numbers/:id`, ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies, ADMIN);
    if (denied) return denied;
    const id = String(params.id);
    if (!ID.test(id)) return fail(400, 'VALIDATION_ERROR', 'id musbat son bo‘lishi kerak');
    const found = locked(id);
    if ('error' in found) return found.error;
    const deleted = numberView(found.row);
    found.row.deletedAt = Date.now();
    found.row.updatedAt = Date.now();
    writeAudit(actor, 'telephony.number.delete', id, { before: auditView(deleted) });
    return ok({ deleted: true });
  }),

  http.get(`${API}/admin/settings/phone-numbers`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, ADMIN);
    if (denied) return denied;
    return ok(settingView());
  }),

  http.put(`${API}/admin/settings/phone-numbers`, async ({ request, cookies }) => {
    const { actor, denied } = guard(request, cookies, ['SUPERADMIN']);
    if (denied) return denied;
    const body = asBody(await request.json().catch(() => ({})));
    const errors = extraFields(Object.keys(body), SETTING_KEYS);
    // `@IsInt @Min @Max` (`@Type(Number)` yo'q): son bo'lmasa uchala xabar, tartib — Max, Min, IsInt.
    for (const key of SETTING_KEYS) {
      const { min, max } = LIMITS[key];
      const value = body[key];
      const number = typeof value === 'number' ? value : null;
      if (number === null || number > max) errors.push({ field: key, error: `${key} must not be greater than ${String(max)}` });
      if (number === null || number < min) errors.push({ field: key, error: `${key} must not be less than ${String(min)}` });
      if (number === null || !Number.isInteger(number)) errors.push({ field: key, error: `${key} must be an integer number` });
    }
    if (errors.length) return rejected(errors);
    const state = current();
    const before = settingView();
    state.setting = { minAnswerPercent: body.minAnswerPercent as number, windowDays: body.windowDays as number, minCalls: body.minCalls as number, updatedBy: actor.id, updatedAt: Date.now() };
    const after = settingView();
    const view = ({ minAnswerPercent, windowDays, minCalls }: PhoneNumberSetting) => ({ minAnswerPercent, windowDays, minCalls });
    db.userAudit.unshift({
      id: `PN-${Date.now().toString(36)}-${db.userAudit.length.toString()}`, createdAt: new Date().toISOString(), actorId: actor.id, actorName: actor.name,
      action: 'telephony.number.settings.update', entityType: 'PhoneNumber', entityId: 'settings', meta: { before: view(before), after: view(after), ip: '127.0.0.1' },
    });
    return ok(after);
  }),
];
