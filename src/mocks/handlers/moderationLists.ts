import { http } from 'msw';
import { db } from '../db';
import { API, fail, ok, pageOf } from '../utils';
import { currentMockUser } from './auth';

/**
 * FE-45 — taklif API (docs/api-taklif/fe-45-taqiqlangan.md): taqiqlangan tovarlar, reklama qoidalari, qora ro'yxat va
 * ularning auditi (`GET /admin/audit?entityType=ModerationList|Blacklist`). Backend be908a7 da yo'q — mock taklif bilan
 * aynan bir xil: majburiy sabab (400), takror (409), rollar (ADMIN, SUPERADMIN), har o'zgarish auditda.
 */

const ADMIN = ['ADMIN', 'SUPERADMIN'];
const DAY = 24 * 60 * 60 * 1000;

const guard = (request: Request, cookies: Record<string, string>) => {
  const user = currentMockUser(request, cookies);
  if (!user) return { denied: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan'), user: null };
  if (!ADMIN.includes(user.role)) return { denied: fail(403, 'FORBIDDEN', 'Bu bo‘lim uchun ruxsat yo‘q'), user };
  return { denied: null, user };
};

const fieldError = (field: string, message: string) => fail(400, 'VALIDATION_ERROR', message, undefined, { details: [{ field, error: message }] });
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

// ── Do'kon ──

interface MockBanned {
  id: string; name: string; scope: string | null; basis: string; categoryId: string | null;
  createdAt: string; createdBy: string | null; createdByName: string | null; updatedAt: string | null;
}

interface MockAdRule {
  id: string; code: string | null; title: string; description: string | null; places: string[]; badOnly: boolean; position: number;
  createdAt: string; createdByName: string | null; updatedAt: string | null;
}

export interface MockBlacklistEntry {
  id: string; type: 'PHONE' | 'IP' | 'DEVICE';
  /** Telefon — to'liq E.164 (faqat mock ichida; javobda niqob). */
  value: string;
  source: 'AUTO' | 'MANUAL'; reason: string; evidence: { rejections?: number; leadIds?: string[] };
  createdAt: string; expiresAt: string | null; removedAt: string | null;
  addedBy: string | null; addedByName: string | null; customerName: string | null;
}

interface MockListAudit {
  id: string; createdAt: string; actorId: string | null; actorName: string | null; action: string;
  entityType: 'ModerationList' | 'Blacklist'; entityId: string; meta: Record<string, unknown>;
}

const NODIRA = { id: 'U-0007', name: 'Nodira Karimova' };

function seed(now = Date.now()) {
  const at = (days: number, minutes = 0) => new Date(now - days * DAY - minutes * 60_000).toISOString();
  const banned: MockBanned[] = [
    { id: '1', name: 'Tamaki va elektron sigaretlar', scope: 'Sigaret, qizdiriladigan tamaki, vape va suyuqliklari', basis: 'Reklama to‘g‘risidagi qonun, 18-modda', categoryId: null, createdAt: at(20, 8), createdBy: NODIRA.id, createdByName: NODIRA.name, updatedAt: null },
    { id: '2', name: 'Retsept bo‘yicha beriladigan dori vositalari', scope: 'Antibiotik, gormonal va kuchli ta’sir qiluvchi dorilar', basis: 'Yurist xulosasi, 14.11.2026', categoryId: null, createdAt: at(20, 6), createdBy: NODIRA.id, createdByName: NODIRA.name, updatedAt: null },
    { id: '3', name: 'Qurol va o‘q-dorilar', scope: 'Sovuq qurol, pnevmatika, o‘q-dorilar', basis: 'Yurist xulosasi, 14.11.2026', categoryId: null, createdAt: at(20, 4), createdBy: NODIRA.id, createdByName: NODIRA.name, updatedAt: null },
  ];
  const everywhere = ['PRODUCT', 'CREATIVE', 'LANDING'];
  const rules: MockAdRule[] = [
    { id: '1', code: 'CURE', title: 'Kasallikni davolash va’dasi yo‘q', description: 'Reklamada va sahifada davolash va’dasi taqiqlangan.', places: everywhere, badOnly: false, position: 1, createdAt: at(30), createdByName: null, updatedAt: null },
    { id: '2', code: 'REVIEWS', title: 'Mijoz sharhlari ishlatilmagan', description: 'Reklamada mijoz sharhlaridan foydalanish taqiqlangan.', places: everywhere, badOnly: false, position: 2, createdAt: at(30), createdByName: null, updatedAt: null },
    { id: '3', code: 'DISCOUNT', title: 'Soxta chegirma yo‘q', description: 'Ustidan chizilgan eski narx, o‘ylab topilgan chegirma, «faqat bugun» taymeri yo‘q.', places: everywhere, badOnly: false, position: 3, createdAt: at(30), createdByName: null, updatedAt: null },
    { id: '4', code: 'NOT_MEDICINE', title: '«Dori vositasi emas» yozuvi', description: 'Faqat BAD: yozuv reklamada va sotuvchi sahifasida majburiy.', places: everywhere, badOnly: true, position: 4, createdAt: at(30), createdByName: null, updatedAt: null },
  ];
  const blacklist: MockBlacklistEntry[] = [
    { id: '1', type: 'PHONE', value: '+998901234567', source: 'AUTO', reason: 'Ketma-ket rad etuvchi mijoz: 2 marta rad etgan', evidence: { rejections: 2, leadIds: ['947', '1092'] }, createdAt: at(3, 120), expiresAt: null, removedAt: null, addedBy: null, addedByName: null, customerName: 'Gulchehra' },
    { id: '2', type: 'PHONE', value: '+998935550123', source: 'MANUAL', reason: 'Bir kunda 5 ta lid, hammasi rad etildi — raqobatchi tekshiruvi', evidence: {}, createdAt: at(1, 200), expiresAt: new Date(now + 89 * DAY).toISOString(), removedAt: null, addedBy: NODIRA.id, addedByName: NODIRA.name, customerName: 'Rustam' },
    { id: '3', type: 'IP', value: '185.12.40.7', source: 'MANUAL', reason: 'Spam: 1 soatda shu IP dan 40 ta ariza', evidence: {}, createdAt: at(2, 30), expiresAt: new Date(now + 28 * DAY).toISOString(), removedAt: null, addedBy: NODIRA.id, addedByName: NODIRA.name, customerName: null },
    { id: '4', type: 'DEVICE', value: 'fp-7d3a91c2', source: 'MANUAL', reason: 'Bir qurilmadan 12 ta sahifaga ariza', evidence: {}, createdAt: at(5, 10), expiresAt: null, removedAt: null, addedBy: NODIRA.id, addedByName: NODIRA.name, customerName: null },
    { id: '5', type: 'PHONE', value: '+998977771234', source: 'MANUAL', reason: 'Sinov muddati: 30 kun', evidence: {}, createdAt: at(40), expiresAt: at(10), removedAt: null, addedBy: NODIRA.id, addedByName: NODIRA.name, customerName: 'Oybek' },
  ];
  const audit: MockListAudit[] = [
    ...banned.map((item, index): MockListAudit => ({ id: `ml-${index + 1}`, createdAt: item.createdAt, actorId: NODIRA.id, actorName: NODIRA.name, action: 'moderation.banned.create', entityType: 'ModerationList', entityId: item.id, meta: { name: item.name, reason: 'Yurist ro‘yxati, 14.11.2026' } })),
    ...blacklist.filter((item) => item.source === 'MANUAL').map((item, index): MockListAudit => ({ id: `bl-${index + 1}`, createdAt: item.createdAt, actorId: NODIRA.id, actorName: NODIRA.name, action: 'fraud.blacklist.add', entityType: 'Blacklist', entityId: item.id, meta: { type: item.type, value: masked(item), reason: item.reason } })),
  ];
  return { banned, rules, blacklist, audit, nextId: 100 };
}

let store = seed();

/** e2e: taqiqlangan tovarlar, reklama qoidalari yoki qora ro'yxat endpointi yo'q (real backend be908a7 kabi 404). */
export const mockListsMissing = { banned: false, rules: false, blacklist: false };

/** Testlar uchun: boshlang'ich namuna (404 belgilari ham tiklanadi). */
export function resetMockModerationLists(now = Date.now()): void {
  store = seed(now);
  Object.assign(mockListsMissing, { banned: false, rules: false, blacklist: false });
}

const nextId = () => {
  store.nextId += 1;
  return String(store.nextId);
};

function writeAudit(entityType: MockListAudit['entityType'], entityId: string, action: string, actor: { id: string; name: string }, meta: Record<string, unknown>) {
  store.audit.push({ id: `a-${nextId()}`, createdAt: new Date().toISOString(), actorId: actor.id, actorName: actor.name, action, entityType, entityId, meta });
}

const categoryName = (id: string | null) => (id ? db.categories.find((item) => item.id === id)?.name ?? null : null);
const bannedDto = (item: MockBanned) => ({ ...item, categoryName: categoryName(item.categoryId) });

function masked(entry: Pick<MockBlacklistEntry, 'type' | 'value'>): string {
  return entry.type === 'PHONE' ? `****${entry.value.replace(/\D/g, '').slice(-4)}` : entry.value;
}

const isExpired = (entry: MockBlacklistEntry, now = Date.now()) => entry.expiresAt !== null && Date.parse(entry.expiresAt) <= now;

function blacklistDto(entry: MockBlacklistEntry) {
  const { id, type, source, reason, evidence, createdAt, expiresAt, addedBy, addedByName, customerName } = entry;
  return { id, type, value: masked(entry), source, status: isExpired(entry) ? 'EXPIRED' : 'ACTIVE', reason, evidence, customerName, createdAt, expiresAt, addedBy, addedByName };
}

/**
 * TC5: yangi lid qabul qilinganda — qo'lda qo'shilgan faol yozuv (raqam, IP yoki qurilma) bo'lsa lid «Tekshiruvda»
 * (navbatga emas). Avtomatik yozuv (2 marta rad etgan) — backend kabi faqat belgi, lid navbatga tushadi.
 */
export function mockBlacklistHolds({ phone, ip, deviceId }: { phone?: string | null; ip?: string | null; deviceId?: string | null }): MockBlacklistEntry | null {
  const now = Date.now();
  return store.blacklist.find((entry) => entry.source === 'MANUAL' && !entry.removedAt && !isExpired(entry, now)
    && ((entry.type === 'PHONE' && phone && entry.value === phone) || (entry.type === 'IP' && ip && entry.value === ip) || (entry.type === 'DEVICE' && deviceId && entry.value === deviceId))) ?? null;
}

// ── Tekshiruvlar (taklif DTO) ──

function readBanned(body: Record<string, unknown>, partial: boolean) {
  const name = text(body.name);
  const basis = text(body.basis);
  if ((!partial || body.name !== undefined) && (!name || name.length > 200)) return { error: fieldError('name', 'name 1–200 belgi') };
  if ((!partial || body.basis !== undefined) && (!basis || basis.length > 300)) return { error: fieldError('basis', 'basis 1–300 belgi') };
  if (body.scope !== undefined && body.scope !== null && (typeof body.scope !== 'string' || body.scope.length > 500)) return { error: fieldError('scope', 'scope 500 belgigacha') };
  if (body.categoryId !== undefined && body.categoryId !== null && !db.categories.some((item) => item.id === body.categoryId)) return { error: fail(404, 'NOT_FOUND', 'Toifa topilmadi') };
  return { error: null, name, basis };
}

function readReason(body: Record<string, unknown>) {
  const reason = text(body.reason);
  if (!reason) return { error: fieldError('reason', 'reason — o‘zgartirish sababi majburiy') };
  if (reason.length > 500) return { error: fieldError('reason', 'reason 500 belgigacha') };
  return { error: null, reason };
}

const PLACES = new Set(['PRODUCT', 'CREATIVE', 'LANDING']);

function readRule(body: Record<string, unknown>, partial: boolean) {
  const title = text(body.title);
  if ((!partial || body.title !== undefined) && (!title || title.length > 200)) return { error: fieldError('title', 'title 1–200 belgi') };
  if (body.description !== undefined && body.description !== null && (typeof body.description !== 'string' || body.description.length > 500)) return { error: fieldError('description', 'description 500 belgigacha') };
  if ((!partial || body.places !== undefined) && (!Array.isArray(body.places) || !body.places.length || body.places.some((place) => !PLACES.has(String(place))))) return { error: fieldError('places', 'places: PRODUCT, CREATIVE, LANDING dan kamida bittasi') };
  if (body.badOnly !== undefined && typeof body.badOnly !== 'boolean') return { error: fieldError('badOnly', 'badOnly boolean') };
  return { error: null, title };
}

const PHONE = /^\+998(20|33|50|55|77|88|90|91|93|94|95|97|98|99)\d{7}$/;
const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const IPV6 = /^(?=.*:)[0-9a-f:]{2,39}$/i;
const DEVICE = /^[\w.:-]{4,128}$/;

export const moderationListHandlers = [
  // ── Taqiqlangan tovarlar ──
  http.get(`${API}/admin/moderation/banned-goods`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (mockListsMissing.banned) return fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/admin/moderation/banned-goods');
    return ok({ items: store.banned.map(bannedDto) });
  }),

  http.post(`${API}/admin/moderation/banned-goods`, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied || !user) return denied;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const fields = readBanned(body, false);
    if (fields.error) return fields.error;
    const why = readReason(body);
    if (why.error) return why.error;
    if (store.banned.some((item) => item.name.toLocaleLowerCase('uz') === fields.name.toLocaleLowerCase('uz'))) return fail(409, 'CONFLICT', 'Bunday band ro‘yxatda bor');
    const item: MockBanned = {
      id: nextId(), name: fields.name, scope: text(body.scope) || null, basis: fields.basis, categoryId: (body.categoryId as string | null) ?? null,
      createdAt: new Date().toISOString(), createdBy: user.id, createdByName: user.name, updatedAt: null,
    };
    store.banned.push(item);
    writeAudit('ModerationList', item.id, 'moderation.banned.create', user, { name: item.name, categoryId: item.categoryId, reason: why.reason, after: bannedDto(item) });
    return ok(bannedDto(item), 201);
  }),

  http.patch(`${API}/admin/moderation/banned-goods/:id`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied || !user) return denied;
    const item = store.banned.find((entry) => entry.id === params.id);
    if (!item) return fail(404, 'NOT_FOUND', 'Band topilmadi');
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const fields = readBanned(body, true);
    if (fields.error) return fields.error;
    const why = readReason(body);
    if (why.error) return why.error;
    if (body.name !== undefined && store.banned.some((entry) => entry.id !== item.id && entry.name.toLocaleLowerCase('uz') === fields.name.toLocaleLowerCase('uz'))) return fail(409, 'CONFLICT', 'Bunday band ro‘yxatda bor');
    const before = bannedDto(item);
    if (body.name !== undefined) item.name = fields.name;
    if (body.basis !== undefined) item.basis = fields.basis;
    if (body.scope !== undefined) item.scope = text(body.scope) || null;
    if (body.categoryId !== undefined) item.categoryId = (body.categoryId as string | null) ?? null;
    item.updatedAt = new Date().toISOString();
    writeAudit('ModerationList', item.id, 'moderation.banned.update', user, { name: item.name, reason: why.reason, before, after: bannedDto(item) });
    return ok(bannedDto(item));
  }),

  http.delete(`${API}/admin/moderation/banned-goods/:id`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied || !user) return denied;
    const item = store.banned.find((entry) => entry.id === params.id);
    if (!item) return fail(404, 'NOT_FOUND', 'Band topilmadi');
    const why = readReason((await request.json().catch(() => ({}))) as Record<string, unknown>);
    if (why.error) return why.error;
    store.banned = store.banned.filter((entry) => entry.id !== item.id);
    writeAudit('ModerationList', item.id, 'moderation.banned.delete', user, { name: item.name, reason: why.reason, before: bannedDto(item) });
    return ok({ deleted: true });
  }),

  // ── Reklama qoidalari ──
  http.get(`${API}/admin/moderation/ad-rules`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (mockListsMissing.rules) return fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/admin/moderation/ad-rules');
    return ok({ items: [...store.rules].sort((a, b) => a.position - b.position) });
  }),

  http.post(`${API}/admin/moderation/ad-rules`, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied || !user) return denied;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const fields = readRule(body, false);
    if (fields.error) return fields.error;
    const why = readReason(body);
    if (why.error) return why.error;
    const rule: MockAdRule = {
      id: nextId(), code: null, title: fields.title, description: text(body.description) || null, places: (body.places as string[]).map(String), badOnly: body.badOnly === true,
      position: Math.max(0, ...store.rules.map((item) => item.position)) + 1, createdAt: new Date().toISOString(), createdByName: user.name, updatedAt: null,
    };
    store.rules.push(rule);
    writeAudit('ModerationList', rule.id, 'moderation.adRule.create', user, { title: rule.title, reason: why.reason, after: rule });
    return ok(rule, 201);
  }),

  http.patch(`${API}/admin/moderation/ad-rules/:id`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied || !user) return denied;
    const rule = store.rules.find((entry) => entry.id === params.id);
    if (!rule) return fail(404, 'NOT_FOUND', 'Qoida topilmadi');
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const fields = readRule(body, true);
    if (fields.error) return fields.error;
    const why = readReason(body);
    if (why.error) return why.error;
    const before = { ...rule };
    if (body.title !== undefined) rule.title = fields.title;
    if (body.description !== undefined) rule.description = text(body.description) || null;
    if (body.places !== undefined) rule.places = (body.places as string[]).map(String);
    if (body.badOnly !== undefined) rule.badOnly = body.badOnly === true;
    rule.updatedAt = new Date().toISOString();
    writeAudit('ModerationList', rule.id, 'moderation.adRule.update', user, { title: rule.title, reason: why.reason, before, after: { ...rule } });
    return ok(rule);
  }),

  http.delete(`${API}/admin/moderation/ad-rules/:id`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied || !user) return denied;
    const rule = store.rules.find((entry) => entry.id === params.id);
    if (!rule) return fail(404, 'NOT_FOUND', 'Qoida topilmadi');
    const why = readReason((await request.json().catch(() => ({}))) as Record<string, unknown>);
    if (why.error) return why.error;
    store.rules = store.rules.filter((entry) => entry.id !== rule.id);
    writeAudit('ModerationList', rule.id, 'moderation.adRule.delete', user, { title: rule.title, reason: why.reason, before: rule });
    return ok({ deleted: true });
  }),

  // ── Qora ro'yxat ──
  http.get(`${API}/admin/fraud/blacklist`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (mockListsMissing.blacklist) return fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/admin/fraud/blacklist');
    const url = new URL(request.url);
    const type = url.searchParams.get('type');
    const source = url.searchParams.get('source');
    const status = url.searchParams.get('status');
    const search = (url.searchParams.get('search') ?? '').trim().toLowerCase();
    const digits = search.replace(/\D/g, '');
    const now = Date.now();
    const live = store.blacklist.filter((entry) => !entry.removedAt).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const rows = live.filter((entry) => (!type || entry.type === type) && (!source || entry.source === source)
      && (!status || (status === 'EXPIRED') === isExpired(entry, now))
      && (!search || (entry.type === 'PHONE'
        ? (digits.length > 0 && digits.length <= 4 && entry.value.endsWith(digits)) || (entry.customerName ?? '').toLowerCase().includes(search)
        : entry.value.toLowerCase().includes(search))));
    const active = live.filter((entry) => !isExpired(entry, now));
    const counts = { all: active.length, PHONE: active.filter((entry) => entry.type === 'PHONE').length, IP: active.filter((entry) => entry.type === 'IP').length, DEVICE: active.filter((entry) => entry.type === 'DEVICE').length, expired: live.length - active.length };
    return ok({ ...pageOf(rows.map(blacklistDto), url, 50), counts });
  }),

  http.post(`${API}/admin/fraud/blacklist`, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied || !user) return denied;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const type = body.type;
    if (type !== 'PHONE' && type !== 'IP' && type !== 'DEVICE') return fieldError('type', 'type: PHONE, IP yoki DEVICE');
    const value = text(body.value);
    if (type === 'PHONE' && !PHONE.test(value)) return fieldError('value', 'Telefon +998 va 9 raqam, O‘zbekiston operator kodi bilan');
    if (type === 'IP' && !IPV4.test(value) && !IPV6.test(value)) return fieldError('value', 'IP manzil noto‘g‘ri');
    if (type === 'DEVICE' && !DEVICE.test(value)) return fieldError('value', 'Qurilma identifikatori 4–128 belgi');
    const why = readReason(body);
    if (why.error) return why.error;
    const rawExpires = body.expiresAt ?? null;
    if (rawExpires !== null && (typeof rawExpires !== 'string' || Number.isNaN(Date.parse(rawExpires)) || Date.parse(rawExpires) <= Date.now())) return fieldError('expiresAt', 'expiresAt kelajakdagi sana bo‘lishi kerak');
    const expiresAt = rawExpires;
    if (store.blacklist.some((entry) => !entry.removedAt && !isExpired(entry) && entry.type === type && entry.value === value)) return fail(409, 'CONFLICT', 'Bu qiymat qora ro‘yxatda allaqachon bor');
    const entry: MockBlacklistEntry = {
      id: nextId(), type, value, source: 'MANUAL', reason: why.reason, evidence: {}, createdAt: new Date().toISOString(), expiresAt,
      removedAt: null, addedBy: user.id, addedByName: user.name, customerName: null,
    };
    store.blacklist.push(entry);
    writeAudit('Blacklist', entry.id, 'fraud.blacklist.add', user, { type, value: masked(entry), reason: why.reason, expiresAt: entry.expiresAt });
    return ok(blacklistDto(entry), 201);
  }),

  http.delete(`${API}/admin/fraud/blacklist/:id`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied || !user) return denied;
    const entry = store.blacklist.find((item) => item.id === params.id && !item.removedAt);
    if (!entry) return fail(404, 'NOT_FOUND', 'Yozuv topilmadi');
    const why = readReason((await request.json().catch(() => ({}))) as Record<string, unknown>);
    if (why.error) return why.error;
    entry.removedAt = new Date().toISOString();
    writeAudit('Blacklist', entry.id, 'fraud.blacklist.remove', user, { type: entry.type, value: masked(entry), reason: why.reason });
    return ok({ removed: true });
  }),

  // ── Audit: shu ro'yxatlar (boshqa `entityType` — keyingi handlerga) ──
  http.get(`${API}/admin/audit`, ({ request, cookies }) => {
    const url = new URL(request.url);
    const entityType = url.searchParams.get('entityType');
    if (entityType !== 'ModerationList' && entityType !== 'Blacklist') return undefined;
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const action = url.searchParams.get('action');
    const entityId = url.searchParams.get('entityId');
    const rows = store.audit.filter((entry) => entry.entityType === entityType && (!action || entry.action === action) && (!entityId || entry.entityId === entityId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return ok(pageOf(rows, url, 50));
  }),
];

/** e2e: audit yozuvlari (kriteriy 2 — har qo'shish va o'chirish yozilganini tekshirish). */
export const mockListAudit = () => store.audit;
