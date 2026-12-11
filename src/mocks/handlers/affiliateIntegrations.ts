import { http } from 'msw';
import type { components } from '../../generated/api-types';
import { db } from '../db';
import { postbackRequestUrl, type MockApiKey, type MockCapiDelivery, type MockPostback } from '../fixtures/integrations';
import { findMockUserById } from '../fixtures/users';
import { API, fail, ok, pageOf, seeded, tashkentDate } from '../utils';
import { streamsOf } from './affiliate';
import { currentMockUser } from './auth';

type Schemas = components['schemas'];

/**
 * Sotuvchi integratsiyalari (FE-28): BE-14 postback jurnali, BE-31 Meta CAPI jurnali, BE-43 lid API kalitlari va
 * `POST /partner/leads`. Sotuvchi ID si so'rovda yo'q — tokendan; boshqa sotuvchining sahifasi bo'yicha so'rov bo'sh
 * ro'yxat qaytaradi (backenddagidek, karta TC6). Taklif (docs/api-taklif/fe-28-postback-api.md): jurnal filtrlari va
 * `summary`, qator tafsiloti, «Qayta yuborish», «Sinov postback», kalit nomi va oxirgi 4 belgisi.
 */

const guard = (request: Request, cookies: Record<string, string>) => {
  const user = currentMockUser(request, cookies);
  if (!user) return { denied: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan'), user: null };
  if (user.role !== 'AFFILIATE') return { denied: fail(403, 'FORBIDDEN', 'Bu bo‘lim sotuvchi uchun'), user: null };
  return { denied: null, user };
};

const MINUTE = 60_000;
const RETRY_MINUTES = [1, 2, 4, 8];
const VIEWS = ['PENDING', 'SENT', 'FAILED', 'SKIPPED'] as const;

/** Postback qatori → backend `AffiliatePostbackDto` (+ taklif: `test` hodisasi lidsiz §1, `lastError` §4). */
function postbackDto(row: MockPostback) {
  return {
    id: row.id, leadId: row.leadId, streamCode: row.streamCode, event: row.event, status: row.status, attempts: row.attempts,
    responseCode: row.responseCode, deliveredAt: row.deliveredAt, nextAttemptAt: row.nextAttemptAt, createdAt: row.createdAt,
    lastError: row.status === 'SENT' ? null : row.attemptLog.at(-1)?.error ?? null,
  };
}

function capiDto(row: MockCapiDelivery): Schemas['AffiliateCapiDeliveryDto'] {
  return {
    id: row.id, leadId: row.leadId, streamCode: row.streamCode, event: row.event, status: row.status, attempts: row.attempts,
    responseCode: row.responseCode, lastError: row.lastError, value: row.value, deliveredAt: row.deliveredAt,
    nextAttemptAt: row.nextAttemptAt, createdAt: row.createdAt,
  };
}

type JournalRow = Pick<MockPostback, 'streamId' | 'status' | 'attempts' | 'createdAt' | 'leadId'> & { event: string };

/** Jurnal: o'z sahifalari, so'ng taklif filtrlari (§5); `summary` — holat filtrisiz sanoq. */
function journal<T extends JournalRow>(rows: readonly T[], request: Request, cookies: Record<string, string>, toDto: (row: T) => unknown) {
  const { denied, user } = guard(request, cookies);
  if (denied) return denied;
  const url = new URL(request.url);
  const params = url.searchParams;
  const status = params.get('status');
  if (status && !(VIEWS as readonly string[]).includes(status)) return fail(400, 'VALIDATION_ERROR', 'status noto‘g‘ri', undefined, { message: ['status must be one of the following values: PENDING, SENT, FAILED, SKIPPED'], details: [{ field: 'status', error: 'status noto‘g‘ri' }] });
  const own = new Set(streamsOf(user).map((stream) => stream.id));
  const streamId = params.get('streamId');
  const from = params.get('from');
  const to = params.get('to');
  const event = params.get('event');
  const leadId = params.get('leadId');
  const scoped = rows
    .filter((row) => own.has(row.streamId) && (!streamId || row.streamId === streamId))
    .filter((row) => !event || row.event === event)
    .filter((row) => !leadId || row.leadId === leadId)
    .filter((row) => {
      const day = tashkentDate(Date.parse(row.createdAt));
      return (!from || day >= from) && (!to || day <= to);
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const view = (row: T) => (row.status === 'FAILED' && row.attempts === 0 ? 'SKIPPED' : row.status);
  const filtered = scoped.filter((row) => !status || view(row) === status);
  const summary = { SENT: 0, PENDING: 0, FAILED: 0 };
  for (const row of scoped) summary[row.status] += 1;
  const page = pageOf(filtered, url);
  return ok({ ...page, items: page.items.map(toDto), summary });
}

/** Imzo namunasi: haqiqiy HMAC backendda; mock — urug'li 64 belgili hex. */
const fakeSignature = (seed: string) => Array.from({ length: 8 }, (_, index) => seeded(`${seed}:${index}`, 0x10000000, 0x7fffffff).toString(16)).join('');

function postbackDetail(row: MockPostback) {
  const last = row.attemptLog.at(-1);
  const ts = String(Math.floor(Date.parse(last?.at ?? row.createdAt) / 1000));
  return {
    attempts: row.attemptLog.map((attempt, index) => ({ number: index + 1, ...attempt })),
    request: row.url
      ? {
          method: 'GET',
          url: row.url,
          headers: { 'User-Agent': 'Elchi-Postback/1.0', 'X-Elchi-Timestamp': ts, 'X-Elchi-Signature': `sha256=${fakeSignature(`${row.id}:${ts}`)}` },
          body: null,
        }
      : null,
    response: last ? { status: last.responseCode, body: row.responseBody } : null,
  };
}

function capiDetail(row: MockCapiDelivery, pixelId: string | null) {
  const last = row.attemptLog.at(-1);
  const body = {
    data: [{
      event_name: row.event === 'PURCHASE' ? 'Purchase' : 'Lead',
      event_time: Math.floor(Date.parse(row.createdAt) / 1000),
      event_id: row.leadId,
      action_source: 'website',
      user_data: { ph: ['5f1a…(xesh)'] },
      ...(row.value !== null ? { custom_data: { currency: 'UZS', value: row.value } } : {}),
    }],
  };
  return {
    attempts: row.attemptLog.map((attempt, index) => ({ number: index + 1, ...attempt })),
    request: { method: 'POST', url: `https://graph.facebook.com/v21.0/${pixelId ?? '{piksel}'}/events`, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body, null, 2) },
    response: last
      ? { status: last.responseCode, body: row.lastError ? JSON.stringify({ error: { code: Number(row.lastError.split(':')[0]) || null, message: row.lastError.replace(/^\d+:\s*/, '') } }) : '{"events_received":1}' }
      : null,
  };
}

let nextPostbackId = 9000;
let nextCapiId = 9500;
let nextLeadId = 7200;

/** Treker javobi (mock): manzilda «xato» yoki «fail» — 503 va navbat, `.invalid` domen — javob yo'q; aks holda 200. */
function trackerAnswer(url: string): { code: number | null; body: string | null } {
  const host = (() => {
    try {
      return new URL(url).hostname;
    } catch {
      return '';
    }
  })();
  if (host.endsWith('.invalid')) return { code: null, body: null };
  if (/xato|fail/i.test(url)) return { code: 503, body: 'Service Unavailable' };
  return { code: 200, body: 'OK' };
}

/** Hodisa → postback qatori: birinchi urinish darhol; o'tmasa — navbat (1 daqiqadan keyin). */
function sendPostback(stream: Schemas['AffiliateStreamDto'], event: MockPostback['event'], leadId: string | null): MockPostback {
  const now = Date.now();
  nextPostbackId += 1;
  if (!stream.postbackUrl) {
    const skipped: MockPostback = {
      id: String(nextPostbackId), streamId: stream.id, streamCode: stream.code, leadId, event, status: 'FAILED', attempts: 0, responseCode: null,
      deliveredAt: null, nextAttemptAt: null, createdAt: new Date(now).toISOString(), url: null, responseBody: null, attemptLog: [],
    };
    db.postbacks.unshift(skipped);
    return skipped;
  }
  const url = postbackRequestUrl(stream.postbackUrl, event, leadId, stream.sub1);
  const answer = trackerAnswer(url);
  const at = new Date(now + 1_000).toISOString();
  const okAnswer = answer.code !== null && answer.code >= 200 && answer.code < 300;
  const row: MockPostback = {
    id: String(nextPostbackId), streamId: stream.id, streamCode: stream.code, leadId, event,
    status: okAnswer ? 'SENT' : 'PENDING', attempts: 1, responseCode: answer.code,
    deliveredAt: okAnswer ? at : null, nextAttemptAt: okAnswer ? null : new Date(now + RETRY_MINUTES[0] * MINUTE).toISOString(),
    createdAt: new Date(now).toISOString(), url, responseBody: answer.body,
    attemptLog: [{ at, responseCode: answer.code, error: okAnswer ? null : answer.code === null ? 'Javob kelmadi (10 soniya)' : answer.body }],
  };
  db.postbacks.unshift(row);
  return row;
}

/** Meta CAPI (BE-31): token «xato» / «invalid» — 190, darhol FAILED; aks holda 200. Piksel yoki token yo'q — yuborilmaydi. */
function sendCapi(stream: Schemas['AffiliateStreamDto'], event: MockCapiDelivery['event'], leadId: string, value: number | null): void {
  const token = db.streamSecrets[stream.id]?.capiToken;
  if (!stream.metaPixelId || !stream.hasCapiToken || !token) return;
  const now = Date.now();
  const bad = /xato|invalid/i.test(token);
  const at = new Date(now + 1_000).toISOString();
  nextCapiId += 1;
  db.capiDeliveries.unshift({
    id: String(nextCapiId), streamId: stream.id, streamCode: stream.code, leadId, event,
    status: bad ? 'FAILED' : 'SENT', attempts: 1, responseCode: bad ? 400 : 200,
    lastError: bad ? '190: Invalid OAuth access token.' : null, value,
    deliveredAt: bad ? null : at, nextAttemptAt: null, createdAt: new Date(now).toISOString(),
    attemptLog: [{ at, responseCode: bad ? 400 : 200, error: bad ? '190: Invalid OAuth access token.' : null }],
  });
}

/** Kalit ro'yxatdagi ko'rinishi: to'liq kalitsiz (backendda faqat xeshi) + taklif (§6): nom, oxirgi 4 belgi. */
function keyDto(key: MockApiKey) {
  return {
    id: key.id, prefix: key.prefix, rateLimitPerMinute: key.rateLimitPerMinute, createdAt: key.createdAt, lastUsedAt: key.lastUsedAt,
    revokedAt: key.revokedAt, name: key.name, last4: key.last4, throttledToday: key.throttledToday, lastThrottledAt: key.lastThrottledAt,
  };
}

const KEY_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const newKey = () => `elk_${Array.from({ length: 32 }, () => KEY_ALPHABET[Math.floor(Math.random() * KEY_ALPHABET.length)]).join('')}`;

/** Kalit bo'yicha daqiqalik oyna (BE-43): birinchi so'rovdan bir daqiqa. */
const windows = new Map<string, { start: number; count: number }>();

const PHONE = /^\+998(33|50|55|77|88|90|91|93|94|95|97|98|99|20)\d{7}$/;
const ADDRESS_FIELDS = ['regionSoato', 'districtSoato', 'addressLine', 'whereDeliver'] as const;
const PARTNER_FIELDS = new Set(['code', 'name', 'phone', ...ADDRESS_FIELDS, 'sub1', 'sub2', 'sub3', 'sub4', 'sub5']);

const fieldError = (field: string, message: string) => fail(400, 'VALIDATION_ERROR', message, undefined, { message: [message], details: [{ field, error: message }] });

export const affiliateIntegrationHandlers = [
  http.get(`${API}/affiliate/postbacks`, ({ request, cookies }) => journal(db.postbacks, request, cookies, postbackDto)),

  http.get(`${API}/affiliate/capi-deliveries`, ({ request, cookies }) => journal(db.capiDeliveries, request, cookies, capiDto)),

  // Taklif §2: qator tafsiloti — urinishlar, so'rov va javob.
  http.get(`${API}/affiliate/postbacks/:id`, ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const own = new Set(streamsOf(user).map((stream) => stream.id));
    const row = db.postbacks.find((item) => item.id === params.id && own.has(item.streamId));
    if (!row) return fail(404, 'NOT_FOUND', 'Yozuv topilmadi');
    return ok(postbackDetail(row));
  }),

  http.get(`${API}/affiliate/capi-deliveries/:id`, ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const streams = streamsOf(user);
    const row = db.capiDeliveries.find((item) => item.id === params.id && streams.some((stream) => stream.id === item.streamId));
    if (!row) return fail(404, 'NOT_FOUND', 'Yozuv topilmadi');
    return ok(capiDetail(row, streams.find((stream) => stream.id === row.streamId)?.metaPixelId ?? null));
  }),

  // Taklif §3: «Qayta yuborish» — faqat «Xato» (5 urinish o'tgan) postback; yangi 5 urinish bilan navbatga.
  http.post(`${API}/affiliate/postbacks/:id/retry`, ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const own = new Set(streamsOf(user).map((stream) => stream.id));
    const row = db.postbacks.find((item) => item.id === params.id && own.has(item.streamId));
    if (!row) return fail(404, 'NOT_FOUND', 'Yozuv topilmadi');
    if (row.status !== 'FAILED' || row.attempts === 0 || row.event === 'test') return fail(409, 'CONFLICT', 'Faqat «Xato» holatidagi yozuv qayta yuboriladi');
    Object.assign(row, { status: 'PENDING', attempts: 0, nextAttemptAt: new Date(Date.now() + 5_000).toISOString() });
    return ok(postbackDto(row));
  }),

  // Taklif §1: «Sinov postback» — «test» hodisasi lidsiz, darhol bir urinish; natija jurnalga yoziladi.
  http.post(`${API}/affiliate/streams/:id/postback-test`, ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const stream = streamsOf(user).find((item) => item.id === params.id);
    if (!stream) return fail(404, 'NOT_FOUND', 'Sahifa bu sotuvchiniki emas');
    if (!stream.postbackUrl) return fail(409, 'CONFLICT', 'Postback manzili saqlanmagan');
    const row = sendPostback(stream, 'test', null);
    return ok({ ...postbackDto(row), url: row.url, responseBody: row.responseBody });
  }),

  http.get(`${API}/affiliate/api-keys`, ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const rows = db.apiKeys.filter((key) => key.ownerId === user?.id).sort((a, b) => Number(b.id) - Number(a.id));
    return ok(rows.map(keyDto));
  }),

  // BE-43: to'liq kalit faqat shu javobda. Nom — taklif (§6).
  http.post(`${API}/affiliate/api-keys`, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied || !user) return denied;
    const body = (await request.json().catch(() => ({}))) as { name?: unknown };
    const key = newKey();
    const created: MockApiKey = {
      id: String(Math.max(0, ...db.apiKeys.map((item) => Number(item.id))) + 1), ownerId: user.id, key, prefix: key.slice(0, 8),
      last4: key.slice(-4), name: typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 60) : null,
      rateLimitPerMinute: 60, createdAt: new Date().toISOString(), lastUsedAt: null, revokedAt: null, throttledToday: null, lastThrottledAt: null,
    };
    db.apiKeys.unshift(created);
    return ok({ ...keyDto(created), key }, 201);
  }),

  http.delete(`${API}/affiliate/api-keys/:id`, ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const key = db.apiKeys.find((item) => item.id === params.id && item.ownerId === user?.id);
    if (!key) return fail(404, 'NOT_FOUND', 'Kalit topilmadi');
    key.revokedAt ??= new Date().toISOString();
    return ok(keyDto(key));
  }),

  // BE-43 hamkor lid API: kalit, daqiqalik chegara, sahifa egasi, maydonlar; lid yozilgach postback va CAPI navbatga.
  http.post(`${API}/partner/leads`, async ({ request }) => {
    const raw = request.headers.get('x-api-key');
    if (!raw) return fail(401, 'UNAUTHENTICATED', 'X-Api-Key sarlavhasi kerak');
    const key = db.apiKeys.find((item) => item.key === raw && !item.revokedAt);
    if (!key) return fail(401, 'UNAUTHENTICATED', 'Kalit noto‘g‘ri yoki bekor qilingan');
    const now = Date.now();
    const window = windows.get(key.id);
    if (!window || now - window.start >= MINUTE) windows.set(key.id, { start: now, count: 1 });
    else if (window.count >= key.rateLimitPerMinute) {
      key.throttledToday = (key.throttledToday ?? 0) + 1;
      key.lastThrottledAt = new Date(now).toISOString();
      return fail(429, 'RATE_LIMITED', `Daqiqasiga ${key.rateLimitPerMinute} tadan ortiq so‘rov`);
    } else window.count += 1;
    key.lastUsedAt = new Date(now).toISOString();

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const extra = Object.keys(body).find((field) => !PARTNER_FIELDS.has(field));
    if (extra) return fieldError(extra, `property ${extra} should not exist`);
    if (typeof body.code !== 'string' || !body.code.trim() || body.code.length > 32) return fieldError('code', 'code must be shorter than or equal to 32 characters');
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 100) return fieldError('name', 'name must be shorter than or equal to 100 characters');
    if (typeof body.phone !== 'string' || !PHONE.test(body.phone)) return fieldError('phone', 'phone +998 va 9 raqam, O‘zbekiston operator kodi bilan');
    const given = ADDRESS_FIELDS.filter((field) => body[field] !== undefined);
    if (given.length > 0 && given.length < ADDRESS_FIELDS.length) return fieldError(ADDRESS_FIELDS.find((field) => body[field] === undefined) ?? 'addressLine', 'Manzil to‘rt maydoni birga yuboriladi');

    const stream = [...db.streams, ...db.otherStreams].find((item) => item.code === body.code);
    if (!stream) return fail(404, 'NOT_FOUND', 'Bunday sotuvchi sahifasi yo‘q');
    const owner = findMockUserById(key.ownerId);
    if (!owner || !streamsOf(owner).some((item) => item.id === stream.id)) return fail(403, 'FORBIDDEN', 'Sahifa bu kalit egasiniki emas');
    if (stream.status === 'STOPPED') return fail(409, 'LANDING_NOT_OPEN', 'Sahifa hozir ariza qabul qilmaydi');

    const idem = request.headers.get('idempotency-key');
    const idemKey = idem ? `${key.id}:${idem.slice(0, 100)}` : null;
    const known = idemKey ? db.partnerIdempotency.get(idemKey) : undefined;
    if (known) return ok({ leadId: known, duplicate: false }, 201);

    nextLeadId += 1;
    const leadId = String(nextLeadId);
    if (idemKey) db.partnerIdempotency.set(idemKey, leadId);
    sendPostback(stream, 'lead', leadId);
    sendCapi(stream, 'LEAD', leadId, null);
    const created: Schemas['LeadCreatedDto'] = { leadId, duplicate: false };
    return ok(created, 201);
  }),
];

/** Testlar uchun: hisoblagichlar va daqiqalik oynalar boshlang'ich holatga. */
export function resetMockIntegrations(): void {
  nextPostbackId = 9000;
  nextCapiId = 9500;
  nextLeadId = 7200;
  windows.clear();
}

