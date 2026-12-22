import { http, type HttpHandler } from 'msw';
import { currentWeek, isMonday, maxTotalOf, percentOf, sumScores, weekEndOf, weekStart } from '../../features/callEvaluation/lib/evaluationRules';
import {
  COMMENT_LIMITS,
  TEMPLATE_LIMITS,
  WEEKLY_QUOTA,
  type CallEvaluation,
  type EvaluationCriterion,
  type EvaluationTemplate,
  type QuotaRow,
} from '../../features/callEvaluation/model/evaluationTypes';
import type { CallRecord } from '../../features/supervisor/model/supervisorTypes';
import { db } from '../db';
import { MOCK_OPERATORS } from '../orderStore';
import { API, addDays, fail, ok, tashkentDate } from '../utils';
import { mockSupervisorCalls } from './supervisor';
import { extraFields, guard, invalid, rejected } from './staff';

/**
 * Qo'ng'iroq sifatini baholash (FE-64, TEL-12) — TAKLIF (backendda yo'q, BE-89; docs/api-taklif/fe-64-baholash.md).
 * Mock taklif qilingan shartnomani qat'iy NestJS kabi bajaradi (ValidationPipe `forbidNonWhitelisted`, 400 → 404 →
 * 409 tartibi):
 *  - `GET /call-evaluations/template` — SUPERVISOR, ADMIN, SUPERADMIN; `PUT` — ADMIN, SUPERADMIN (ega qarori
 *    2026-12-22: mezon va ballarni admin kiritadi): 1–15 mezon, nom 2–80 (takrorsiz), izoh ≤ 300, ball 1–100 butun,
 *    yig'indi 100; eskirgan `version` — 409 `TEMPLATE_VERSION_CONFLICT`.
 *  - `GET /call-evaluations/quota?week=` — dushanba (Toshkent), kelgusi hafta — 400; operatorlar ro'yxati, maqsad 5.
 *  - `GET /calls/{id}/evaluation` — baho yoki `null`; `POST` — faqat SUPERVISOR: har mezonga bitta ball (0–max),
 *    izoh 3–1000; yozuvsiz — 409 `RECORDING_NOT_READY`, takror — 409 `CALL_ALREADY_EVALUATED`.
 *  - `GET /operator/evaluations?page&limit` — faqat OPERATOR_LEAD, faqat o'ziniki (boshqa parametr — 400).
 * Ssenariy cookie `mockCallEvaluations=missing` — hamma yo'l 404 «Cannot …» (backendda hali yo'q).
 */

const STAFF = ['SUPERVISOR', 'ADMIN', 'SUPERADMIN'];
const ADMIN = ['ADMIN', 'SUPERADMIN'];
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const iso = (at: number) => new Date(at).toISOString();

const CRITERIA: EvaluationCriterion[] = [
  { id: 'c1', title: 'Salomlashish va tanishtirish', description: 'Salom, ism va do‘kon nomi aytildi', maxScore: 10 },
  { id: 'c2', title: 'Yozuv haqida ogohlantirish', description: 'Suhbat yozib olinayotgani boshida aytildi', maxScore: 10 },
  { id: 'c3', title: 'Buyurtmani tasdiqlash', description: 'Mahsulot, narx va yetkazish summasi aniq aytildi', maxScore: 25 },
  { id: 'c4', title: 'Manzil va telefonni tekshirish', description: 'Viloyat, tuman, mo‘ljal va qo‘shimcha raqam so‘raldi', maxScore: 20 },
  { id: 'c5', title: 'Qo‘shimcha tovar taklifi', description: 'Mos tovar taklif qilindi, mijoz majburlanmadi', maxScore: 15 },
  { id: 'c6', title: 'Taqiqlangan va’da berilmadi', description: '«Davolaydi», «umrbod kafolat» kabi va’dalar yo‘q', maxScore: 20 },
];

/** Ball namunalari (mezonlar tartibida): 95, 87, 72, 90, 64, 41. */
const PATTERNS: number[][] = [
  [10, 10, 25, 18, 12, 20],
  [10, 10, 22, 15, 10, 20],
  [10, 0, 20, 12, 10, 20],
  [10, 10, 25, 10, 15, 20],
  [8, 0, 20, 10, 6, 20],
  [6, 0, 15, 10, 10, 0],
];

const COMMENTS = [
  'Yetkazish summasini aniq aytdingiz, mijoz savollariga sabr bilan javob berdingiz. Zo‘r.',
  'Salomlashish va tasdiq yaxshi. Manzilda mo‘ljalni so‘ramadingiz — kuryer adashishi mumkin.',
  'Yozuv haqida ogohlantirish aytilmadi. Keyingi suhbatlarda boshida ayting.',
  'Qo‘shimcha tovarni o‘z vaqtida taklif qildingiz, mijoz rozi bo‘ldi.',
  'Ogohlantirish yo‘q, qo‘shimcha tovar taklifi juda qisqa bo‘ldi.',
  '«Ikki yil kafolat» deb va’da berildi — bunday va’da taqiqlangan. Nazoratchi bilan gaplashing.',
];

const PRODUCTS = ['Simsiz quloqchinlar', 'Oshxona tarozisi', 'Elektr choynak'];
const EVALUATORS = [{ id: 'U-0004', name: 'Rustam Qodirov' }, { id: 'U-0010', name: 'Kamola Yusupova' }];

/** Joriy haftadagi baholar soni (kvota namunasi, TC4): Shohruh va Sabina bajargan, qolganlar yetmaydi. */
const WEEK_PLAN: Record<string, number> = { 'U-1059': 5, 'U-1057': 6, 'U-1062': 4, 'U-0003': 2, 'U-1061': 1, 'U-1060': 3 };
/** O'tgan hafta: kimdir bajargan, kimdir yo'q («Bajarilmadi»). */
const LAST_WEEK_PLAN: Record<string, number> = { 'U-1059': 6, 'U-1057': 5, 'U-1062': 5, 'U-0003': 5, 'U-1061': 3, 'U-1060': 5, 'U-1058': 2, 'U-1066': 4 };

interface Store {
  template: EvaluationTemplate;
  evaluations: CallEvaluation[];
  /** Mock ichki qo'ng'iroqlar (ro'yxatda yo'q, oldingi kunlar) — baho shu id larga ham qo'yilgan. */
  pastCalls: Set<string>;
  seq: number;
}

let store: Store | null = null;

function evaluationOf(input: {
  id: string; call: Pick<CallRecord, 'id' | 'leadId' | 'operatorId' | 'operatorName' | 'requestedAt' | 'durationSeconds'> & { productName?: string | null };
  evaluator: { id: string; name: string }; at: number; criteria: readonly EvaluationCriterion[]; scores: number[]; comment: string; version: number;
}): CallEvaluation {
  const scores = input.criteria.map((criterion, index) => ({ criterionId: criterion.id, title: criterion.title, maxScore: criterion.maxScore, score: Math.min(criterion.maxScore, input.scores[index] ?? 0) }));
  const total = sumScores(scores);
  const maxTotal = maxTotalOf(input.criteria);
  return {
    id: input.id, callId: input.call.id, leadId: input.call.leadId, operatorId: input.call.operatorId, operatorName: input.call.operatorName,
    evaluatorId: input.evaluator.id, evaluatorName: input.evaluator.name, createdAt: iso(input.at), callAt: input.call.requestedAt,
    durationSeconds: input.call.durationSeconds, productName: input.call.productName ?? null, templateVersion: input.version,
    total, maxTotal, percent: percentOf(total, maxTotal), scores, comment: input.comment, week: weekStart(tashkentDate(input.at)),
  };
}

/** Namuna: varaqa (3-versiya, admin 6 kun oldin) va baholar — joriy haftaning boshidan «hozir»gacha, o'tgan hafta va undan oldin. */
function seed(now: number): Store {
  const template: EvaluationTemplate = {
    version: 3, criteria: CRITERIA.map((item) => ({ ...item })), maxTotal: maxTotalOf(CRITERIA), weeklyQuota: WEEKLY_QUOTA,
    updatedAt: iso(now - 6 * DAY - 95 * MINUTE), updatedByName: 'Nodira Karimova',
  };
  const evaluations: CallEvaluation[] = [];
  const pastCalls = new Set<string>();
  let n = 0;
  const weekStartMs = Date.parse(`${currentWeek(now)}T00:00:00+05:00`);
  const listed = mockSupervisorCalls();
  // Ro'yxatdagi tayyor yozuvlardan eskisini baholaymiz: dizayndagi (yangi) qo'ng'iroqlar baholanmagan qoladi (TC1, TC3).
  const readyOf = (operatorId: string) => listed.filter((call) => call.operatorId === operatorId && call.recording === 'READY' && !call.retention.dispute)
    .sort((a, b) => Date.parse(a.requestedAt) - Date.parse(b.requestedAt));
  // Ro'yxatda yo'q (oldingi kunlardagi) qo'ng'iroq: lid raqamlari 9xxx — ro'yxatdagi 1xxx lar bilan to'qnashmaydi.
  const synthetic = (operatorId: string, at: number) => {
    const operator = MOCK_OPERATORS.find((item) => item.id === operatorId);
    const id = String(8001 + n);
    pastCalls.add(id);
    return {
      id, leadId: `L-${(9100 - n).toString()}`, operatorId, operatorName: operator?.name ?? operatorId, requestedAt: iso(at),
      durationSeconds: 90 + ((n * 37) % 150), productName: PRODUCTS[n % PRODUCTS.length],
    };
  };
  const add = (operatorId: string, at: number, call: CallRecord | null) => {
    evaluations.push(evaluationOf({
      id: `EV-${(101 + n).toString()}`, call: call ?? synthetic(operatorId, at - 40 * MINUTE), evaluator: EVALUATORS[n % 3 === 2 ? 1 : 0], at,
      criteria: CRITERIA, scores: PATTERNS[n % PATTERNS.length], comment: COMMENTS[n % COMMENTS.length], version: 3,
    }));
    n += 1;
  };

  // Joriy hafta: ro'yxatdagi qo'ng'iroq — 25 daqiqadan keyin baholangan; bo'lmasa baho vaqti hafta boshidan «hozir»gacha
  // teng bo'laklarda (dushanba tongida ham shu haftada qoladi).
  const span = Math.max(MINUTE, now - weekStartMs - 2 * MINUTE);
  for (const [operatorId, count] of Object.entries(WEEK_PLAN)) {
    const ready = readyOf(operatorId);
    for (let index = 0; index < count; index += 1) {
      const call = ready[index] ?? null;
      const after = call ? Date.parse(call.requestedAt) + 25 * MINUTE : Number.NaN;
      if (call && after < now && after >= weekStartMs) add(operatorId, after, call);
      else add(operatorId, weekStartMs + Math.round((span * (index + 1)) / (count + 1)), null);
    }
  }
  // O'tgan hafta va undan oldingi ikki hafta (Dilnoza R. — operator «Sifat baholarim» tarixi).
  const history: Array<[number, Record<string, number>]> = [[1, LAST_WEEK_PLAN], [2, { 'U-0003': 5, 'U-1059': 5 }], [3, { 'U-0003': 4 }]];
  for (const [weeksAgo, plan] of history) {
    const start = weekStartMs - weeksAgo * 7 * DAY;
    for (const [operatorId, count] of Object.entries(plan)) {
      for (let index = 0; index < count; index += 1) add(operatorId, start + (index + 1) * DAY + (10 + index) * 60 * MINUTE, null);
    }
  }
  return { template, evaluations: evaluations.sort((a, b) => b.createdAt.localeCompare(a.createdAt)), pastCalls, seq: n };
}

const current = (): Store => (store ??= seed(Date.now()));

export function resetMockCallEvaluations(): void {
  store = null;
}

/** E2E: hamma baholarni olib tashlash (operator «Baho yo‘q» holati). */
export function clearMockCallEvaluations(): void {
  current().evaluations = [];
}

const missing = (cookies: Record<string, string>) => cookies.mockCallEvaluations === 'missing';
/** NestJS: yo'l yo'q — `{ statusCode: 404, message: 'Cannot GET /api/v1/…' }` (real backend 72bb464 shunday javob beradi). */
const routeMissing = (request: Request) => fail(404, 'NOT_FOUND', `Cannot ${request.method} ${new URL(request.url).pathname}`);

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isInt = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value);

function audit(actor: { id: string; name: string }, action: string, entityType: string, entityId: string, meta: Record<string, unknown>) {
  db.userAudit.unshift({
    id: `EV-${Date.now().toString(36)}-${db.userAudit.length.toString()}`, createdAt: new Date().toISOString(), actorId: actor.id,
    actorName: actor.name, action, entityType, entityId, meta: { ip: '127.0.0.1', ...meta },
  });
}

/** `PUT` tanasining class-validator xatolari (yig'indi va takror nom — xizmat qoidasi, alohida). */
function templateDtoErrors(body: Record<string, unknown>): Array<{ field: string; error: string }> {
  const errors = extraFields(Object.keys(body), ['version', 'criteria']);
  if (!isInt(body.version) || body.version < 1) errors.push({ field: 'version', error: 'version must be a positive integer' });
  if (!Array.isArray(body.criteria)) {
    errors.push({ field: 'criteria', error: 'criteria must be an array' });
    return errors;
  }
  if (body.criteria.length < TEMPLATE_LIMITS.minCriteria) errors.push({ field: 'criteria', error: 'criteria must contain at least 1 elements' });
  if (body.criteria.length > TEMPLATE_LIMITS.maxCriteria) errors.push({ field: 'criteria', error: `criteria must contain no more than ${TEMPLATE_LIMITS.maxCriteria.toString()} elements` });
  body.criteria.forEach((item: unknown, index) => {
    const path = `criteria.${index.toString()}`;
    if (!isObject(item)) {
      errors.push({ field: path, error: `${path} must be an object` });
      return;
    }
    errors.push(...extraFields(Object.keys(item), ['id', 'title', 'description', 'maxScore']).map((entry) => ({ field: `${path}.${entry.field}`, error: `property ${path}.${entry.field} should not exist` })));
    if (item.id !== undefined && typeof item.id !== 'string') errors.push({ field: `${path}.id`, error: `${path}.id must be a string` });
    const title = typeof item.title === 'string' ? item.title.trim() : null;
    if (title === null || title.length < TEMPLATE_LIMITS.titleMin || title.length > TEMPLATE_LIMITS.titleMax) {
      errors.push({ field: `${path}.title`, error: `Mezon nomi ${TEMPLATE_LIMITS.titleMin.toString()}–${TEMPLATE_LIMITS.titleMax.toString()} belgi bo‘lsin` });
    }
    if (item.description !== undefined && item.description !== null && (typeof item.description !== 'string' || item.description.trim().length > TEMPLATE_LIMITS.descriptionMax)) {
      errors.push({ field: `${path}.description`, error: `Izoh ${TEMPLATE_LIMITS.descriptionMax.toString()} belgidan oshmasin` });
    }
    if (!isInt(item.maxScore) || item.maxScore < TEMPLATE_LIMITS.scoreMin || item.maxScore > TEMPLATE_LIMITS.scoreMax) {
      errors.push({ field: `${path}.maxScore`, error: `Ball ${TEMPLATE_LIMITS.scoreMin.toString()} dan ${TEMPLATE_LIMITS.scoreMax.toString()} gacha butun son bo‘lsin` });
    }
  });
  return errors;
}

function quotaRows(week: string): QuotaRow[] {
  const inWeek = current().evaluations.filter((item) => item.week === week);
  return MOCK_OPERATORS.map((operator) => {
    const own = inWeek.filter((item) => item.operatorId === operator.id);
    const average = own.length ? Math.round(own.reduce((sum, item) => sum + item.percent, 0) / own.length) : null;
    const last = own.reduce<string | null>((latest, item) => (latest === null || item.createdAt > latest ? item.createdAt : latest), null);
    return { operatorId: operator.id, operatorName: operator.name, evaluated: own.length, averagePercent: average, lastEvaluatedAt: last };
  });
}

/** Baho tanasi (class-validator): faqat `templateVersion`, `scores[]`, `comment`. */
function evaluationDtoErrors(body: Record<string, unknown>): Array<{ field: string; error: string }> {
  const errors = extraFields(Object.keys(body), ['templateVersion', 'scores', 'comment']);
  if (!isInt(body.templateVersion) || body.templateVersion < 1) errors.push({ field: 'templateVersion', error: 'templateVersion must be a positive integer' });
  if (!Array.isArray(body.scores) || body.scores.length === 0) errors.push({ field: 'scores', error: 'scores must contain at least 1 elements' });
  else {
    body.scores.forEach((item: unknown, index) => {
      const path = `scores.${index.toString()}`;
      if (!isObject(item)) {
        errors.push({ field: path, error: `${path} must be an object` });
        return;
      }
      errors.push(...extraFields(Object.keys(item), ['criterionId', 'score']).map((entry) => ({ field: `${path}.${entry.field}`, error: `property ${path}.${entry.field} should not exist` })));
      if (typeof item.criterionId !== 'string' || !item.criterionId) errors.push({ field: `${path}.criterionId`, error: `${path}.criterionId must be a string` });
      if (!isInt(item.score) || item.score < 0) errors.push({ field: `${path}.score`, error: `${path}.score must be a non-negative integer` });
    });
  }
  const comment = typeof body.comment === 'string' ? body.comment.trim() : '';
  if (comment.length < COMMENT_LIMITS.min || comment.length > COMMENT_LIMITS.max) {
    errors.push({ field: 'comment', error: `Izoh ${COMMENT_LIMITS.min.toString()}–${COMMENT_LIMITS.max.toString()} belgi bo‘lsin` });
  }
  return errors;
}

export const callEvaluationHandlers: HttpHandler[] = [
  http.get(`${API}/call-evaluations/template`, ({ request, cookies }) => {
    if (missing(cookies)) return routeMissing(request);
    const { denied } = guard(request, cookies, STAFF);
    if (denied) return denied;
    const errors = extraFields(new URL(request.url).searchParams.keys(), []);
    if (errors.length) return rejected(errors);
    return ok(current().template);
  }),

  http.put(`${API}/call-evaluations/template`, async ({ request, cookies }) => {
    if (missing(cookies)) return routeMissing(request);
    const { denied, actor } = guard(request, cookies, ADMIN);
    if (denied) return denied;
    const raw = (await request.json().catch(() => null)) as unknown;
    if (!isObject(raw)) return invalid('body', 'So‘rov tanasi obyekt bo‘lishi kerak');
    const errors = templateDtoErrors(raw);
    if (errors.length) return rejected(errors);
    const items = raw.criteria as Array<{ id?: string; title: string; description?: string | null; maxScore: number }>;
    const state = current();
    const known = new Set(state.template.criteria.map((item) => item.id));
    const unknown = items.findIndex((item) => item.id !== undefined && !known.has(item.id));
    if (unknown >= 0) return invalid(`criteria.${unknown.toString()}.id`, 'Varaqada bunday mezon yo‘q');
    const titles = items.map((item) => item.title.trim().toLocaleLowerCase('uz'));
    if (new Set(titles).size !== titles.length) return invalid('criteria', 'Mezon nomlari takrorlanmasin');
    const total = items.reduce((sum, item) => sum + item.maxScore, 0);
    if (total !== TEMPLATE_LIMITS.total) return invalid('criteria', `Ballar yig‘indisi ${TEMPLATE_LIMITS.total.toString()} bo‘lishi kerak (hozir ${total.toString()})`);
    if (raw.version !== state.template.version) return fail(409, 'TEMPLATE_VERSION_CONFLICT', 'Varaqani boshqa admin o‘zgartirdi — sahifani yangilang');
    const before = state.template;
    let next = Math.max(0, ...before.criteria.map((item) => Number(item.id.replace(/\D/g, '')) || 0));
    const criteria = items.map((item) => ({
      id: item.id ?? `c${(next += 1).toString()}`, title: item.title.trim(), description: item.description?.trim() || null, maxScore: item.maxScore,
    }));
    state.template = { ...before, version: before.version + 1, criteria, maxTotal: total, updatedAt: new Date().toISOString(), updatedByName: actor.name };
    audit(actor, 'call-evaluation.template.update', 'EvaluationTemplate', String(state.template.version), {
      before: before.criteria.map((item) => `${item.title}: ${item.maxScore.toString()}`), after: criteria.map((item) => `${item.title}: ${item.maxScore.toString()}`),
    });
    return ok(state.template);
  }),

  http.get(`${API}/call-evaluations/quota`, ({ request, cookies }) => {
    if (missing(cookies)) return routeMissing(request);
    const { denied } = guard(request, cookies, STAFF);
    if (denied) return denied;
    const url = new URL(request.url);
    const errors = extraFields(url.searchParams.keys(), ['week']);
    if (errors.length) return rejected(errors);
    const now = Date.now();
    const week = url.searchParams.get('week') ?? currentWeek(now);
    if (!isMonday(week)) return invalid('week', 'week — hafta dushanbasi (YYYY-MM-DD) bo‘lishi kerak');
    if (week > currentWeek(now)) return invalid('week', 'Kelgusi hafta uchun kvota yo‘q');
    return ok({ week, weekEnd: weekEndOf(week), target: WEEKLY_QUOTA, operators: quotaRows(week) });
  }),

  http.get(`${API}/calls/:id/evaluation`, ({ request, cookies, params }) => {
    if (missing(cookies)) return routeMissing(request);
    const { denied } = guard(request, cookies, STAFF);
    if (denied) return denied;
    const id = String(params.id);
    const state = current();
    if (!mockSupervisorCalls().some((call) => call.id === id) && !state.pastCalls.has(id)) return fail(404, 'NOT_FOUND', 'Qo‘ng‘iroq topilmadi');
    return ok(state.evaluations.find((item) => item.callId === id) ?? null);
  }),

  http.post(`${API}/calls/:id/evaluation`, async ({ request, cookies, params }) => {
    if (missing(cookies)) return routeMissing(request);
    const { denied, actor } = guard(request, cookies, ['SUPERVISOR']);
    if (denied) return denied;
    const raw = (await request.json().catch(() => null)) as unknown;
    if (!isObject(raw)) return invalid('body', 'So‘rov tanasi obyekt bo‘lishi kerak');
    const errors = evaluationDtoErrors(raw);
    if (errors.length) return rejected(errors);
    const call = mockSupervisorCalls().find((item) => item.id === String(params.id));
    if (!call) return fail(404, 'NOT_FOUND', 'Qo‘ng‘iroq topilmadi');
    if (call.recording !== 'READY') return fail(409, 'RECORDING_NOT_READY', 'Yozuvi tayyor bo‘lmagan qo‘ng‘iroqni baholab bo‘lmaydi');
    const state = current();
    if (state.evaluations.some((item) => item.callId === call.id)) return fail(409, 'CALL_ALREADY_EVALUATED', 'Bu qo‘ng‘iroq allaqachon baholangan');
    if (raw.templateVersion !== state.template.version) return fail(409, 'TEMPLATE_VERSION_CONFLICT', 'Baholash varaqasi o‘zgardi — yangi varaqa bilan baholang');
    const scores = raw.scores as Array<{ criterionId: string; score: number }>;
    const { criteria } = state.template;
    const ids = scores.map((item) => item.criterionId);
    if (new Set(ids).size !== ids.length || ids.length !== criteria.length || criteria.some((criterion) => !ids.includes(criterion.id))) {
      return invalid('scores', 'Har mezonga bitta ball qo‘ying');
    }
    const over = scores.findIndex((item) => item.score > (criteria.find((criterion) => criterion.id === item.criterionId)?.maxScore ?? 0));
    if (over >= 0) {
      const criterion = criteria.find((item) => item.id === scores[over].criterionId);
      return invalid(`scores.${over.toString()}.score`, `«${criterion?.title ?? ''}» uchun ball 0 dan ${(criterion?.maxScore ?? 0).toString()} gacha`);
    }
    const now = Date.now();
    const evaluation = evaluationOf({
      id: `EV-${(101 + state.seq).toString()}`, call, evaluator: { id: actor.id, name: actor.name }, at: now, criteria, version: state.template.version,
      scores: criteria.map((criterion) => scores.find((item) => item.criterionId === criterion.id)?.score ?? 0), comment: String(raw.comment).trim(),
    });
    state.seq += 1;
    state.evaluations = [evaluation, ...state.evaluations];
    audit(actor, 'call.evaluation.create', 'Call', call.id, { leadId: call.leadId, operatorId: call.operatorId, total: evaluation.total, maxTotal: evaluation.maxTotal });
    return ok(evaluation, 201);
  }),

  http.get(`${API}/operator/evaluations`, ({ request, cookies }) => {
    if (missing(cookies)) return routeMissing(request);
    const { denied, actor } = guard(request, cookies, ['OPERATOR_LEAD']);
    if (denied) return denied;
    const url = new URL(request.url);
    const errors = extraFields(url.searchParams.keys(), ['page', 'limit']);
    for (const [field, max] of [['page', null], ['limit', 100]] as const) {
      const value = url.searchParams.get(field);
      if (value !== null && !(/^\d+$/.test(value) && Number(value) >= 1 && (max === null || Number(value) <= max))) {
        errors.push({ field, error: max === null ? `${field} must not be less than 1` : `${field} must not be greater than ${max.toString()}` });
      }
    }
    if (errors.length) return rejected(errors);
    const page = Number(url.searchParams.get('page') ?? 1);
    const limit = Number(url.searchParams.get('limit') ?? 20);
    const own = current().evaluations.filter((item) => item.operatorId === actor.id);
    const now = Date.now();
    const week = currentWeek(now);
    const since = addDays(tashkentDate(now), -29);
    const recent = own.filter((item) => tashkentDate(Date.parse(item.createdAt)) >= since);
    return ok({
      items: own.slice((page - 1) * limit, page * limit), total: own.length, page, limit,
      summary: {
        week, weekEvaluated: own.filter((item) => item.week === week).length, target: WEEKLY_QUOTA,
        averagePercent: recent.length ? Math.round(recent.reduce((sum, item) => sum + item.percent, 0) / recent.length) : null, count30: recent.length,
      },
    });
  }),
];
