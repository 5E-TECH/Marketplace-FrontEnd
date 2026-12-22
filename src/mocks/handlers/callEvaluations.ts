import { http, type HttpHandler } from 'msw';
import { currentWeek, weekEndOf, weekStart } from '../../features/callEvaluation/lib/evaluationRules';
import {
  WEEKLY_QUOTA,
  type CallReview,
  type QualityStats,
  type QuotaRow,
  type ReviewCriterion,
  type ReviewQuota,
  type ReviewScore,
  type ReviewTemplate,
} from '../../features/callEvaluation/model/evaluationTypes';
import type { CallRecord } from '../../features/supervisor/model/supervisorTypes';
import { db } from '../db';
import { MOCK_OPERATORS } from '../orderStore';
import { API, addDays, fail, ok, tashkentDate } from '../utils';
import { guard } from './staff';
import { mockSupervisorCalls } from './supervisor';

/**
 * Qo'ng'iroq sifatini baholash (FE-64, TEL-12) — backend BE-89 (lead-service `call-review`, api-gateway
 * `call-reviews.controller.ts`). Mock backend kabi ishlaydi: rol 403 → `:id` (ParseLeadIdPipe, satr 400) → DTO
 * (class-validator: ruxsatsiz maydon birinchi, maydon ichida dekoratorlar teskari tartibda, ichki xabarlar
 * `criteria.0.` prefiksi bilan) → xizmat qoidalari (satr 400, 404, 403, 409).
 *  - `GET /call-reviews/template` — SUPERVISOR, ADMIN, SUPERADMIN; varaqa yo'q — 404 `CALL_REVIEW_TEMPLATE_MISSING`.
 *  - `GET /admin/call-review-template/versions`, `PUT /admin/call-review-template` — ADMIN, SUPERADMIN; har saqlash —
 *    yangi versiya (versiya to'qnashuvi yo'q), audit `call_review.template.update`.
 *  - `POST /calls/{id}/review` — SUPERVISOR, ADMIN, SUPERADMIN; o'z qo'ng'irog'i 403, faqat ANSWERED + yozuv, varaqa
 *    o'zgargan — 409 `CALL_REVIEW_TEMPLATE_CHANGED`, takror — 409 `CALL_REVIEW_EXISTS`; audit `call.review.create`.
 *  - `GET /call-reviews?operatorId&week&page&limit`, `GET /call-reviews/quota?week&operatorId` — nazoratchi, admin.
 *  - `GET /call-reviews/{id}` — operator ham, faqat o'ziniki (boshqasi va yo'q — 403).
 *  - `GET /operator/call-reviews?week&page&limit` — OPERATOR_LEAD, SUPERVISOR (o'z baholari).
 *  - `GET /operator/stats` → `qualityScore`, `qualityReviews` (`mockQualityStats`, operator mocklari qo'shadi).
 * Mock foydalanuvchi id lari `U-0003` ko'rinishida — bigint tekshiruvida ular ham qabul qilinadi (adminSellers.ts kabi).
 * Ssenariy cookie `mockCallEvaluations=missing` — eski server: hamma yo'l 404 «Cannot …», statistikada sifat yo'q.
 */

const REVIEWERS = ['SUPERVISOR', 'ADMIN', 'SUPERADMIN'];
const ADMINS = ['ADMIN', 'SUPERADMIN'];
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const iso = (at: number) => new Date(at).toISOString();

const KEY = /^[a-z][a-z0-9_]{0,39}$/;
const KEY_MESSAGE = 'Kalit: lotin kichik harf bilan boshlanadi, 1–40 belgi (a-z0-9_)';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const BIGINT = /^[1-9]\d{0,18}$/;

const criterion = (key: string, title: string, weight: number, maxScore: number): ReviewCriterion => ({ key, title, weight, maxScore });

/** Varaqa versiyalari (eskisidan yangisiga). 3-versiya — hozirgi: og'irliklar yig'indisi 100. */
const VERSIONS: Array<{ daysAgo: number; criteria: ReviewCriterion[] }> = [
  {
    daysAgo: 48,
    criteria: [
      criterion('greeting', 'Salomlashish va tanishtirish', 20, 5),
      criterion('order_confirm', 'Buyurtmani tasdiqlash', 40, 10),
      criterion('address_check', 'Manzil va telefonni tekshirish', 40, 10),
    ],
  },
  {
    daysAgo: 27,
    criteria: [
      criterion('greeting', 'Salomlashish va tanishtirish', 15, 5),
      criterion('recording_notice', 'Yozuv haqida ogohlantirish', 10, 5),
      criterion('order_confirm', 'Buyurtmani tasdiqlash', 30, 10),
      criterion('address_check', 'Manzil va telefonni tekshirish', 25, 10),
      criterion('upsell', 'Qo‘shimcha tovar taklifi', 20, 5),
    ],
  },
  {
    daysAgo: 6,
    criteria: [
      criterion('greeting', 'Salomlashish va tanishtirish', 10, 5),
      criterion('recording_notice', 'Yozuv haqida ogohlantirish', 10, 5),
      criterion('order_confirm', 'Buyurtmani tasdiqlash', 25, 10),
      criterion('address_check', 'Manzil va telefonni tekshirish', 20, 10),
      criterion('upsell', 'Qo‘shimcha tovar taklifi', 15, 5),
      criterion('no_false_promises', 'Taqiqlangan va’da berilmadi', 20, 5),
    ],
  },
];

/** 3-versiya ballari (mezonlar tartibida): umumiy ball 95, 85.5, 71, 90, 64, 40. */
const PATTERNS: number[][] = [
  [5, 5, 10, 9, 4, 5],
  [5, 5, 9, 7, 3, 5],
  [5, 0, 8, 6, 3, 5],
  [5, 5, 10, 5, 5, 5],
  [4, 0, 8, 5, 2, 5],
  [3, 0, 6, 5, 3, 0],
];

/** Izohlar; `null` — izoh yozilmagan (backend: izoh ixtiyoriy). */
const COMMENTS: Array<string | null> = [
  'Yetkazish summasini aniq aytdingiz, mijoz savollariga sabr bilan javob berdingiz. Zo‘r.',
  'Salomlashish va tasdiq yaxshi. Manzilda mo‘ljalni so‘ramadingiz — kuryer adashishi mumkin.',
  'Yozuv haqida ogohlantirish aytilmadi. Keyingi suhbatlarda boshida ayting.',
  null,
  'Ogohlantirish yo‘q, qo‘shimcha tovar taklifi juda qisqa bo‘ldi.',
  '«Ikki yil kafolat» deb va’da berildi — bunday va’da taqiqlangan. Nazoratchi bilan gaplashing.',
];

/** Baholovchilar: nazoratchi Rustam Q. va admin Nodira K. (backend: admin ham baholaydi). */
const REVIEWER_IDS = ['U-0004', 'U-0007'];
/** Varaqani kiritgan admin — Nodira K. */
const TEMPLATE_AUTHOR = 'U-0007';

/** Joriy haftadagi baholar soni (kvota namunasi, TC4): Shohruh va Sabina bajargan, qolganlar yetmaydi. */
const WEEK_PLAN: Record<string, number> = { 'U-1059': 5, 'U-1057': 6, 'U-1062': 4, 'U-0003': 2, 'U-1061': 1, 'U-1060': 3 };
/** O'tgan hafta: kimdir bajargan, kimdir yo'q («Bajarilmadi»). */
const LAST_WEEK_PLAN: Record<string, number> = { 'U-1059': 6, 'U-1057': 5, 'U-1062': 5, 'U-0003': 5, 'U-1061': 3, 'U-1060': 5, 'U-1058': 2, 'U-1066': 4 };
/** Namuna necha hafta orqaga boradi (undan oldingi haftalarda suhbat ham, baho ham yo'q). */
const HISTORY_WEEKS = 3;

/** Ro'yxatda yo'q (oldingi kunlardagi) suhbat bo'lgan qo'ng'iroq — baho shularga ham qo'yilgan. */
interface PastCall {
  id: string;
  leadId: string;
  operatorId: string;
  requestedAt: string;
}

interface Store {
  /** Versiya o'sishi tartibida; oxirgisi — hozirgi. */
  templates: ReviewTemplate[];
  /** Yangisi birinchi (`created_at DESC, id DESC`). */
  reviews: CallReview[];
  pastCalls: Map<string, PastCall>;
  seq: number;
}

let store: Store | null = null;

const isBigint = (value: unknown): value is string => typeof value === 'string' && (BIGINT.test(value) || /^U-\d{4}$/.test(value));
const idNumber = (id: string) => Number(id.replace(/\D/g, '')) || 0;
const round2 = (value: number) => Math.round(value * 100) / 100;

/** Backend `scoreReview`: har mezonga bitta ball (0..maxScore), natija varaqa tartibida; xato — satr (400). */
function scoreReview(criteria: readonly ReviewCriterion[], scores: ReadonlyArray<{ key: string; score: number }>): { scores: ReviewScore[]; total: number } | string {
  const given = new Map<string, number>();
  for (const item of scores) {
    if (given.has(item.key)) return `Ball takrorlangan: ${item.key}`;
    given.set(item.key, item.score);
  }
  for (const key of given.keys()) if (!criteria.some((item) => item.key === key)) return `Varaqada bunday mezon yo‘q: ${key}`;
  let weighted = 0;
  let weights = 0;
  const result: ReviewScore[] = [];
  for (const item of criteria) {
    const score = given.get(item.key);
    if (score === undefined) return `«${item.title}» mezoniga ball qo‘yilmagan`;
    if (!Number.isInteger(score) || score < 0 || score > item.maxScore) return `«${item.title}» balli 0–${item.maxScore.toString()} butun son`;
    weighted += (score / item.maxScore) * item.weight;
    weights += item.weight;
    result.push({ ...item, score });
  }
  return { scores: result, total: Math.round((weighted / weights) * 100 * 100) / 100 };
}

function templateOf(index: number, now: number): ReviewTemplate {
  const { daysAgo, criteria } = VERSIONS[index];
  return {
    id: String(index + 1), version: index + 1, criteria: criteria.map((item) => ({ ...item })), totalWeight: criteria.reduce((sum, item) => sum + item.weight, 0),
    current: false, createdBy: TEMPLATE_AUTHOR, createdAt: iso(now - daysAgo * DAY - 95 * MINUTE),
  };
}

/** Namuna: varaqa (3 versiya) va baholar — joriy haftaning boshidan «hozir»gacha, o'tgan hafta va undan oldin. */
function seed(now: number): Store {
  const templates = VERSIONS.map((_, index) => templateOf(index, now));
  const template = templates[templates.length - 1];
  const reviews: CallReview[] = [];
  const pastCalls = new Map<string, PastCall>();
  let n = 0;
  const weekStartMs = Date.parse(`${currentWeek(now)}T00:00:00+05:00`);
  const listed = mockSupervisorCalls();
  // Ro'yxatdagi tayyor yozuvlardan eskisini baholaymiz: dizayndagi (yangi) qo'ng'iroqlar baholanmagan qoladi (TC1, TC3).
  const readyOf = (operatorId: string) => listed.filter((call) => call.operatorId === operatorId && call.recording === 'READY' && call.endReason === 'ANSWERED' && !call.retention.dispute)
    .sort((a, b) => Date.parse(a.requestedAt) - Date.parse(b.requestedAt));
  // Ro'yxatda yo'q qo'ng'iroq: id 8001+, lid raqamlari 9xxx — ro'yxatdagi 1xxx lar bilan to'qnashmaydi.
  const synthetic = (operatorId: string, at: number): PastCall => {
    const call = { id: String(8001 + n), leadId: `L-${(9100 - n).toString()}`, operatorId, requestedAt: iso(at) };
    pastCalls.set(call.id, call);
    return call;
  };
  const add = (operatorId: string, at: number, call: Pick<CallRecord, 'id' | 'leadId' | 'operatorId' | 'requestedAt'> | null) => {
    const target = call ?? synthetic(operatorId, at - 40 * MINUTE);
    const scored = scoreReview(template.criteria, template.criteria.map((item, index) => ({ key: item.key, score: PATTERNS[n % PATTERNS.length][index] })));
    if (typeof scored === 'string') throw new Error(scored);
    reviews.push({
      id: String(5001 + n), callId: target.id, leadId: target.leadId, operatorId, reviewerId: REVIEWER_IDS[n % 3 === 2 ? 1 : 0],
      templateId: template.id, templateVersion: template.version, scores: scored.scores, total: scored.total, comment: COMMENTS[n % COMMENTS.length],
      weekStart: weekStart(tashkentDate(at)), createdAt: iso(at), callAt: target.requestedAt,
    });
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
  reviews.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || idNumber(b.id) - idNumber(a.id));
  return { templates, reviews, pastCalls, seq: n };
}

const current = (): Store => (store ??= seed(Date.now()));

export function resetMockCallEvaluations(): void {
  store = null;
}

/** E2E: hamma baholarni olib tashlash (operator «Hali baho yo‘q» holati). */
export function clearMockCallEvaluations(): void {
  current().reviews = [];
}

/** E2E: varaqa hali kiritilmagan (baza bo'sh: baholar ham yo'q — baho varaqasiz bo'lmaydi). */
export function clearMockReviewTemplates(): void {
  const state = current();
  state.templates = [];
  state.reviews = [];
}

const missing = (cookies: Record<string, string>) => cookies.mockCallEvaluations === 'missing';
/** NestJS: yo'l yo'q — `{ statusCode: 404, message: 'Cannot GET /api/v1/…' }` (BE-89 dan oldingi server). */
const routeMissing = (request: Request) => fail(404, 'NOT_FOUND', `Cannot ${request.method} ${new URL(request.url).pathname}`);

/** Backend `exceptionFactory`: `details[].field` — «property X …» dagi X, bo'lmasa birinchi so'z (nuqtasiz), aks holda ''. */
function fieldOf(message: string): string {
  const property = /^property\s+(\S+)\s+/.exec(message);
  if (property) return property[1];
  const word = /^([A-Za-z_$][\w$]*)\s+/.exec(message);
  return word ? word[1] : '';
}

/** `ValidationPipe` xatosi: `message` — massiv, `details` — har xabar. */
const rejected = (messages: readonly string[]) => fail(400, 'VALIDATION_ERROR', [...messages], undefined, { details: messages.map((error) => ({ field: fieldOf(error), error })) });
/** Xizmat qoidasi (`BadRequestException('…')`): `message` — satr, `details` yo'q. */
const badRequest = (message: string) => fail(400, 'VALIDATION_ERROR', message);

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isInt = (value: unknown) => typeof value === 'number' && Number.isInteger(value);
const num = (value: unknown) => typeof value === 'number';

/** Ruxsatsiz maydonlar («property X should not exist») — kalitlar tartibida. */
const unknownKeys = (keys: Iterable<string>, allowed: readonly string[], prefix = '') =>
  [...new Set(keys)].filter((key) => !allowed.includes(key)).map((key) => `${prefix}property ${key} should not exist`);

/** `@IsString() @MinLength(a) @MaxLength(b)` — xabarlar teskari tartibda. */
function textErrors(name: string, value: unknown, min: number | null, max: number): string[] {
  const errors: string[] = [];
  const text = typeof value === 'string';
  if (!text || value.length > max) errors.push(`${name} must be shorter than or equal to ${max.toString()} characters`);
  if (min !== null && (!text || value.length < min)) errors.push(`${name} must be longer than or equal to ${min.toString()} characters`);
  if (!text) errors.push(`${name} must be a string`);
  return errors;
}

/** `@IsInt() @Min(a) @Max(b)` — xabarlar teskari tartibda. */
function intErrors(name: string, value: unknown, min: number, max: number): string[] {
  const errors: string[] = [];
  if (!num(value) || !(value <= max)) errors.push(`${name} must not be greater than ${max.toString()}`);
  if (!num(value) || !(value >= min)) errors.push(`${name} must not be less than ${min.toString()}`);
  if (!isInt(value)) errors.push(`${name} must be an integer number`);
  return errors;
}

/** `@IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ValidateNested({ each: true })` va har element (prefiks bilan). */
function arrayErrors(name: string, value: unknown, item: (entry: Record<string, unknown>, prefix: string) => string[]): string[] {
  if (value === undefined) return [`${name} must contain no more than 20 elements`, `${name} must contain at least 1 elements`, `${name} must be an array`];
  const errors: string[] = [];
  const list = Array.isArray(value) ? value : null;
  if (!list || list.length > 20) errors.push(`${name} must contain no more than 20 elements`);
  if (!list || list.length < 1) errors.push(`${name} must contain at least 1 elements`);
  if (!list) errors.push(`${name} must be an array`);
  if (!list) {
    if (!isObject(value)) errors.push(`each value in nested property ${name} must be either object or array`);
    return errors;
  }
  list.forEach((entry: unknown, index) => {
    if (!isObject(entry)) errors.push(`${name}.each value in nested property ${name} must be either object or array`);
    else errors.push(...item(entry, `${name}.${index.toString()}.`));
  });
  return errors;
}

/** `SetCallReviewTemplateDto`. */
function templateDtoErrors(body: Record<string, unknown>): string[] {
  return [
    ...unknownKeys(Object.keys(body), ['criteria']),
    ...arrayErrors('criteria', body.criteria, (entry, prefix) => [
      ...unknownKeys(Object.keys(entry), ['key', 'title', 'weight', 'maxScore'], prefix),
      ...(typeof entry.key === 'string' && KEY.test(entry.key) ? [] : [KEY_MESSAGE, ...(typeof entry.key === 'string' ? [] : ['key must be a string'])]),
      ...textErrors('title', entry.title, 2, 120),
      ...intErrors('weight', entry.weight, 1, 100),
      ...intErrors('maxScore', entry.maxScore, 1, 10),
    ].map((message) => (message.startsWith(prefix) ? message : `${prefix}${message}`))),
  ];
}

/** `CreateCallReviewDto`. */
function reviewDtoErrors(body: Record<string, unknown>): string[] {
  return [
    ...unknownKeys(Object.keys(body), ['templateId', 'scores', 'comment']),
    ...(isBigint(body.templateId) ? [] : ['templateId musbat son bo‘lishi kerak']),
    ...arrayErrors('scores', body.scores, (entry, prefix) => [
      ...unknownKeys(Object.keys(entry), ['key', 'score'], prefix),
      ...(typeof entry.key === 'string' && KEY.test(entry.key) ? [] : [`key must match ${KEY.toString()} regular expression`, ...(typeof entry.key === 'string' ? [] : ['key must be a string'])]),
      ...intErrors('score', entry.score, 0, 10),
    ].map((message) => (message.startsWith(prefix) ? message : `${prefix}${message}`))),
    ...(body.comment === undefined || body.comment === null ? [] : textErrors('comment', body.comment, null, 1000)),
  ];
}

/** So'rov parametrlari: `@Type(() => Number) @IsInt() @Min(1) @Max(max)`. */
const numberParam = (name: string, value: string | null, max: number) => (value === null ? [] : intErrors(name, Number(value), 1, max));

/** `CallReviewListQueryDto` / `OperatorCallReviewListQueryDto` / `CallReviewQuotaQueryDto` — DTO tartibida. */
function queryErrors(params: URLSearchParams, fields: ReadonlyArray<'operatorId' | 'week' | 'page' | 'limit'>): string[] {
  const errors = unknownKeys(params.keys(), fields);
  for (const field of fields) {
    const value = params.get(field);
    if (value === null) continue;
    if (field === 'operatorId' && !isBigint(value)) errors.push('operatorId musbat son bo‘lishi kerak');
    if (field === 'week' && !DATE.test(value)) errors.push('week — YYYY-MM-DD');
    if (field === 'page') errors.push(...numberParam('page', value, 100_000));
    if (field === 'limit') errors.push(...numberParam('limit', value, 100));
  }
  return errors;
}

/** Backend `weekOfDay`: kun tushgan Toshkent haftasining dushanbasi; mavjud bo'lmagan sana — null (400 «… sana»). */
function weekOfDay(day: string): string | null {
  const at = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== day ? null : weekStart(day);
}

function audit(actor: { id: string; name: string }, action: string, entityType: string, entityId: string, meta: Record<string, unknown>) {
  db.userAudit.unshift({
    id: `CR-${Date.now().toString(36)}-${db.userAudit.length.toString()}`, createdAt: new Date().toISOString(), actorId: actor.id,
    actorName: actor.name, action, entityType, entityId, meta: { ...meta, ip: '127.0.0.1' },
  });
}

const currentTemplate = () => current().templates.at(-1) ?? null;
const withCurrent = (template: ReviewTemplate, isCurrent: boolean): ReviewTemplate => ({ ...template, current: isCurrent });
const templateMissing = (status: 404 | 409) => fail(status, 'CALL_REVIEW_TEMPLATE_MISSING', 'Baholash varaqasi hali kiritilmagan — admin kiritadi');

/** Qo'ng'iroq (ro'yxatdagi yoki namunadagi o'tgan) — backend `lead.call` qatori o'rnida. */
function callOf(id: string): { id: string; leadId: string; operatorId: string; requestedAt: string; reviewable: boolean } | null {
  const listed = mockSupervisorCalls().find((call) => call.id === id);
  if (listed) return { ...listed, reviewable: listed.endReason === 'ANSWERED' && listed.recording === 'READY' };
  const past = current().pastCalls.get(id);
  return past ? { ...past, reviewable: true } : null;
}

/** Operator haftada nechta suhbat qildi: ro'yxatdagi + namunadagi qo'ng'iroqlar va baholanmagan «fon» suhbatlar. */
function answeredCalls(operatorId: string, week: string, now: number): number {
  const inWeek = (at: string) => weekStart(tashkentDate(Date.parse(at))) === week;
  const listed = mockSupervisorCalls().filter((call) => call.operatorId === operatorId && call.endReason === 'ANSWERED' && inWeek(call.requestedAt)).length;
  const past = [...current().pastCalls.values()].filter((call) => call.operatorId === operatorId && inWeek(call.requestedAt)).length;
  const thisWeek = currentWeek(now);
  const weeksAgo = Math.round((Date.parse(thisWeek) - Date.parse(week)) / (7 * DAY));
  const index = MOCK_OPERATORS.findIndex((item) => item.id === operatorId);
  const background = index < 0 || weeksAgo < 0 || weeksAgo > HISTORY_WEEKS ? 0 : weeksAgo === 0 ? 3 + ((index * 5) % 7) : 14 + ((index * 7) % 13);
  return listed + past + background;
}

/** Backend `quotaOf`: shu haftada suhbat bo'lgan yoki bahosi bor operatorlar; avval bajarilmaganlar, keyin operator raqami. */
function quotaOf(week: string, operatorId: string | null, now: number): ReviewQuota {
  const closed = now >= Date.parse(`${addDays(week, 7)}T00:00:00+05:00`);
  const reviews = current().reviews.filter((item) => item.weekStart === week);
  const ids = new Set<string>([...MOCK_OPERATORS.map((item) => item.id), ...reviews.map((item) => item.operatorId)]);
  const operators: QuotaRow[] = [];
  for (const id of ids) {
    if (operatorId && id !== operatorId) continue;
    const own = reviews.filter((item) => item.operatorId === id);
    const answered = answeredCalls(id, week, now);
    if (!own.length && !answered) continue;
    const done = own.length >= WEEKLY_QUOTA;
    operators.push({
      operatorId: id, reviews: own.length, required: WEEKLY_QUOTA, done, missing: Math.max(0, WEEKLY_QUOTA - own.length),
      averageScore: own.length ? round2(own.reduce((sum, item) => sum + item.total, 0) / own.length) : null, answeredCalls: answered, warning: closed && !done,
    });
  }
  operators.sort((a, b) => Number(a.done) - Number(b.done) || idNumber(a.operatorId) - idNumber(b.operatorId));
  return { weekStart: week, weekEnd: weekEndOf(week), required: WEEKLY_QUOTA, closed, operators, operatorsTotal: operators.length, operatorsDone: operators.filter((item) => item.done).length };
}

/** Backend `list`: yangisi birinchi; sahifa va limit — `Math.trunc`, chegaralangan. */
function pageOf(params: URLSearchParams, operatorId: string | null) {
  const page = Math.max(1, Math.trunc(Number(params.get('page'))) || 1);
  const limit = Math.min(100, Math.max(1, Math.trunc(Number(params.get('limit'))) || 20));
  const week = params.get('week');
  const items = current().reviews.filter((item) => (!operatorId || item.operatorId === operatorId) && (!week || item.weekStart === weekStart(week)));
  return { items: items.slice((page - 1) * limit, page * limit), total: items.length, page, limit, totalPages: Math.ceil(items.length / limit) };
}

/**
 * `GET /operator/stats` sifat qismi (backend `CallReviewRating`): davrda (Toshkent kunlari `from`–`to`) yozilgan baholar
 * o'rtachasi (2 xona) va soni. Eski server (`missing`) — maydonlar yo'q.
 */
export function mockQualityStats(cookies: Record<string, string>, operatorId: string, from: string | null, to: string | null): Partial<QualityStats> {
  if (missing(cookies) || !from || !to) return {};
  const own = current().reviews.filter((item) => {
    const day = tashkentDate(Date.parse(item.createdAt));
    return item.operatorId === operatorId && day >= from && day <= to;
  });
  return { qualityScore: own.length ? round2(own.reduce((sum, item) => sum + item.total, 0) / own.length) : null, qualityReviews: own.length };
}

export const callEvaluationHandlers: HttpHandler[] = [
  http.get(`${API}/call-reviews/template`, ({ request, cookies }) => {
    if (missing(cookies)) return routeMissing(request);
    const { denied } = guard(request, cookies, REVIEWERS);
    if (denied) return denied;
    const template = currentTemplate();
    return template ? ok(withCurrent(template, true)) : templateMissing(404);
  }),

  http.get(`${API}/admin/call-review-template/versions`, ({ request, cookies }) => {
    if (missing(cookies)) return routeMissing(request);
    const { denied } = guard(request, cookies, ADMINS);
    if (denied) return denied;
    return ok([...current().templates].reverse().map((item, index) => withCurrent(item, index === 0)));
  }),

  http.put(`${API}/admin/call-review-template`, async ({ request, cookies }) => {
    if (missing(cookies)) return routeMissing(request);
    const { denied, actor } = guard(request, cookies, ADMINS);
    if (denied) return denied;
    const raw = (await request.json().catch(() => null)) as unknown;
    const body = isObject(raw) ? raw : {};
    const errors = templateDtoErrors(body);
    if (errors.length) return rejected(errors);
    // Backend `normalizeCriteria`: kalit takrori, qirqilgan nom uzunligi (DTO dan keyin).
    const keys = new Set<string>();
    const criteria: ReviewCriterion[] = [];
    for (const item of body.criteria as ReviewCriterion[]) {
      if (keys.has(item.key)) return badRequest(`Mezon kaliti takrorlangan: ${item.key}`);
      keys.add(item.key);
      const title = item.title.trim();
      if (title.length < 2 || title.length > 120) return badRequest(`«${item.key}» nomi 2–120 belgi`);
      criteria.push({ key: item.key, title, weight: item.weight, maxScore: item.maxScore });
    }
    const state = current();
    const last = state.templates.at(-1);
    const saved: ReviewTemplate = {
      id: String(Math.max(0, ...state.templates.map((item) => Number(item.id))) + 1), version: (last?.version ?? 0) + 1, criteria,
      totalWeight: criteria.reduce((sum, item) => sum + item.weight, 0), current: true, createdBy: actor.id, createdAt: new Date().toISOString(),
    };
    state.templates = [...state.templates, saved];
    audit(actor, 'call_review.template.update', 'CallReviewTemplate', saved.id, { version: saved.version, criteria: saved.criteria });
    return ok(saved);
  }),

  http.get(`${API}/call-reviews/quota`, ({ request, cookies }) => {
    if (missing(cookies)) return routeMissing(request);
    const { denied } = guard(request, cookies, REVIEWERS);
    if (denied) return denied;
    const params = new URL(request.url).searchParams;
    const errors = queryErrors(params, ['week', 'operatorId']);
    if (errors.length) return rejected(errors);
    const now = Date.now();
    const day = params.get('week');
    const week = day ? weekOfDay(day) : currentWeek(now);
    if (!week) return badRequest('week — YYYY-MM-DD sana');
    return ok(quotaOf(week, params.get('operatorId'), now));
  }),

  http.get(`${API}/call-reviews`, ({ request, cookies }) => {
    if (missing(cookies)) return routeMissing(request);
    const { denied } = guard(request, cookies, REVIEWERS);
    if (denied) return denied;
    const params = new URL(request.url).searchParams;
    const errors = queryErrors(params, ['operatorId', 'week', 'page', 'limit']);
    if (errors.length) return rejected(errors);
    const day = params.get('week');
    if (day && !weekOfDay(day)) return badRequest('week — YYYY-MM-DD sana');
    return ok(pageOf(params, params.get('operatorId')));
  }),

  http.get(`${API}/call-reviews/:id`, ({ request, cookies, params }) => {
    if (missing(cookies)) return routeMissing(request);
    const { denied, actor } = guard(request, cookies, ['OPERATOR_LEAD', ...REVIEWERS]);
    if (denied) return denied;
    const id = String(params.id);
    if (!isBigint(id)) return badRequest('id musbat son bo‘lishi kerak');
    const review = current().reviews.find((item) => item.id === id);
    // Operatorga yo'q va boshqaniki bir xil (403) — boshqa baholar borligi bilinmasin.
    if (actor.role === 'OPERATOR_LEAD' && review?.operatorId !== actor.id) return fail(403, 'FORBIDDEN', 'Faqat o‘z baholaringizni ko‘ra olasiz');
    return review ? ok(review) : fail(404, 'NOT_FOUND', 'Baho topilmadi');
  }),

  http.post(`${API}/calls/:id/review`, async ({ request, cookies, params }) => {
    if (missing(cookies)) return routeMissing(request);
    const { denied, actor } = guard(request, cookies, REVIEWERS);
    if (denied) return denied;
    const callId = String(params.id);
    if (!isBigint(callId)) return badRequest('id musbat son bo‘lishi kerak');
    const raw = (await request.json().catch(() => null)) as unknown;
    const body = isObject(raw) ? raw : {};
    const errors = reviewDtoErrors(body);
    if (errors.length) return rejected(errors);
    const call = callOf(callId);
    if (!call) return fail(404, 'NOT_FOUND', 'Qo‘ng‘iroq topilmadi');
    if (call.operatorId === actor.id) return fail(403, 'FORBIDDEN', 'O‘z qo‘ng‘irog‘ingizni baholay olmaysiz');
    if (!call.reviewable) return fail(409, 'CALL_NOT_REVIEWABLE', 'Faqat suhbat bo‘lgan va yozuvi saqlangan qo‘ng‘iroq baholanadi');
    const template = currentTemplate();
    if (!template) return templateMissing(409);
    if (body.templateId !== template.id) return fail(409, 'CALL_REVIEW_TEMPLATE_CHANGED', 'Varaqa o‘zgargan — yangi varaqani ochib, qaytadan baholang');
    const scored = scoreReview(template.criteria, body.scores as Array<{ key: string; score: number }>);
    if (typeof scored === 'string') return badRequest(scored);
    const state = current();
    if (state.reviews.some((item) => item.callId === call.id)) return fail(409, 'CALL_REVIEW_EXISTS', 'Bu qo‘ng‘iroq allaqachon baholangan');
    const now = Date.now();
    const comment = typeof body.comment === 'string' ? body.comment.trim() || null : null;
    const review: CallReview = {
      id: String(5001 + state.seq), callId: call.id, leadId: call.leadId, operatorId: call.operatorId, reviewerId: actor.id, templateId: template.id,
      templateVersion: template.version, scores: scored.scores, total: scored.total, comment, weekStart: currentWeek(now), createdAt: iso(now), callAt: call.requestedAt,
    };
    state.seq += 1;
    state.reviews = [review, ...state.reviews];
    audit(actor, 'call.review.create', 'Call', call.id, { reviewId: review.id, operatorId: review.operatorId, templateVersion: review.templateVersion, total: review.total });
    return ok(review, 201);
  }),

  http.get(`${API}/operator/call-reviews`, ({ request, cookies }) => {
    if (missing(cookies)) return routeMissing(request);
    const { denied, actor } = guard(request, cookies, ['OPERATOR_LEAD', 'SUPERVISOR']);
    if (denied) return denied;
    const params = new URL(request.url).searchParams;
    const errors = queryErrors(params, ['week', 'page', 'limit']);
    if (errors.length) return rejected(errors);
    const day = params.get('week');
    if (day && !weekOfDay(day)) return badRequest('week — YYYY-MM-DD sana');
    return ok(pageOf(params, actor.id));
  }),
];
