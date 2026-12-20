import { http } from 'msw';
import { db } from '../db';
import { API, fail, ok } from '../utils';
import { currentMockUser } from './auth';

/**
 * FE-45 — backend BE-64 (b0e9ab7) bilan bir xil: `/admin/moderation/banned`, `/admin/moderation/checklist`,
 * `GET /affiliate/ad-rules`, `GET /admin/fraud/blacklist`, `POST /admin/fraud/blacklist/{leadId}/release` va ularning auditi
 * (`GET /admin/audit?entityType=BannedItem|ModerationCheckItem`, `?action=lead.blacklist.release`). Xabarlar, kodlar va
 * DTO — backenddagidek (`moderation-rules.dto.ts`, `moderation-rules.service.ts`, `lead-blacklist.dto.ts`,
 * `blacklist.service.ts`): ortiqcha maydon 400, bo'sh maydon 400, takror 409, tizim bandi 409.
 */

const ADMIN = ['ADMIN', 'SUPERADMIN'];
const DAY = 24 * 60 * 60 * 1000;
const BIGINT_ID = /^[1-9]\d{0,18}$/;
const PHONE_UZ = /^\+998\d{9}$/;
/** BE-65 `blacklist_rejections` sukut qiymati. */
const BLACKLIST_REJECTIONS = 2;

type Role = 'ADMIN' | 'AFFILIATE';

const guard = (request: Request, cookies: Record<string, string>, role: Role = 'ADMIN') => {
  const user = currentMockUser(request, cookies);
  if (!user) return { denied: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan'), user: null };
  const allowed = role === 'ADMIN' ? ADMIN.includes(user.role) : user.role === 'AFFILIATE';
  if (!allowed) return { denied: fail(403, 'FORBIDDEN', 'Bu bo‘lim uchun ruxsat yo‘q'), user };
  return { denied: null, user };
};

/** NestJS ValidationPipe: `message` — massiv, `details[]` — har xato. */
const rejected = (errors: Array<[field: string, error: string]>) => fail(400, 'VALIDATION_ERROR', errors.map(([, error]) => error), undefined, { details: errors.map(([field, error]) => ({ field, error })) });
/** `forbidNonWhitelisted`: ruxsat etilmagan maydon yoki parametr. */
const extra = (keys: Iterable<string>, allowed: readonly string[]): Array<[string, string]> => [...keys].filter((key) => !allowed.includes(key)).map((key) => [key, `property ${key} should not exist`]);
/** Biznes 400 (RPC): matn va `details` bilan. */
const businessError = (message: string, details?: Array<Record<string, string>>) => fail(400, 'VALIDATION_ERROR', message, undefined, details ? { details } : undefined);
const idError = () => fail(400, 'VALIDATION_ERROR', 'id musbat son bo‘lishi kerak');

/** `toPlainText`: teglarsiz, bo'shliqlar qisqartirilgan. */
const plain = (value: string) => value.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

/**
 * `@Transform(toPlainText) @IsString() @IsNotEmpty({message}) @MaxLength(max)` — class-validator xabarlari dekorator
 * tartibining teskarisida.
 */
function textErrors(field: string, value: unknown, emptyMessage: string, max: number): Array<[string, string]> {
  const tooLong: [string, string] = [field, `${field} must be shorter than or equal to ${max} characters`];
  if (typeof value !== 'string') return [tooLong, [field, emptyMessage], [field, `${field} must be a string`]];
  const text = plain(value);
  if (!text) return [[field, emptyMessage]];
  return text.length > max ? [tooLong] : [];
}

async function jsonBody(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => ({}));
  return body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : {};
}

// ── Do'kon ──

interface MockBanned {
  id: string; name: string; reason: string; sourceDocument: string; categoryId: string | null;
  isDeleted: boolean; deletedAt: string | null; createdAt: string; updatedAt: string;
}

interface MockCheck {
  id: string; code: 'NOT_MEDICINE' | null; title: string; description: string | null; scope: 'ALL' | 'BAD'; sortOrder: number;
  isDeleted: boolean; createdAt: string; updatedAt: string;
}

/** Rad etilgan asosiy lid (qora ro'yxat hisobi: raqamning rad etishlari ≥ 2). */
interface MockRejection { leadId: string; phone: string; customerName: string; rejectedAt: string }

interface MockRelease { id: string; phone: string; leadId: string; leadIds: string[]; rejections: number; reason: string; actorId: string; createdAt: string }

interface MockAudit {
  id: string; createdAt: string; actorId: string | null; actorName: string | null; action: string;
  entityType: string; entityId: string; meta: Record<string, unknown>;
}

const NODIRA = { id: 'U-0007', name: 'Nodira Karimova' };

function seed(now = Date.now()) {
  const at = (days: number, minutes = 0) => new Date(now - days * DAY - minutes * 60_000).toISOString();
  const banned: MockBanned[] = [
    { id: '1', name: 'Qurol va o‘q-dorilar', reason: 'Sovuq qurol, pnevmatika va o‘q-dorilar faqat litsenziya bilan sotiladi', sourceDocument: 'Yurist xulosasi, 14.11.2026', categoryId: null, isDeleted: false, deletedAt: null, createdAt: at(20, 4), updatedAt: at(20, 4) },
    { id: '2', name: 'Retsept bo‘yicha beriladigan dori vositalari', reason: 'Antibiotik, gormonal va kuchli ta’sir qiluvchi dorilar faqat dorixonada', sourceDocument: 'Yurist xulosasi, 14.11.2026', categoryId: null, isDeleted: false, deletedAt: null, createdAt: at(20, 6), updatedAt: at(20, 6) },
    { id: '3', name: 'Tamaki va elektron sigaretlar', reason: 'Sigaret, qizdiriladigan tamaki, vape va suyuqliklari reklamasi taqiqlangan', sourceDocument: 'Reklama to‘g‘risidagi qonun, 18-modda', categoryId: null, isDeleted: false, deletedAt: null, createdAt: at(20, 8), updatedAt: at(20, 8) },
  ];
  // Migratsiyadagi tizim bandi (NOT_MEDICINE) va admin kiritgan reklama talablari.
  const checks: MockCheck[] = [
    { id: '1', code: 'NOT_MEDICINE', title: '«Dori vositasi emas» yozuvi bor', description: 'BAD mahsulot sahifasi va reklamasida «Dori vositasi emas» yozuvi bo‘lishi shart', scope: 'BAD', sortOrder: 0, isDeleted: false, createdAt: at(30), updatedAt: at(30) },
    { id: '2', code: null, title: 'Kasallikni davolash va’dasi yo‘q', description: 'Reklamada va sahifada davolash va’dasi taqiqlangan.', scope: 'ALL', sortOrder: 1, isDeleted: false, createdAt: at(20, 2), updatedAt: at(20, 2) },
    { id: '3', code: null, title: 'Mijoz sharhlari ishlatilmagan', description: 'Reklamada mijoz sharhlaridan foydalanish taqiqlangan.', scope: 'ALL', sortOrder: 2, isDeleted: false, createdAt: at(20, 1), updatedAt: at(20, 1) },
    { id: '4', code: null, title: 'Soxta chegirma yo‘q', description: 'Ustidan chizilgan eski narx, o‘ylab topilgan chegirma, «faqat bugun» taymeri yo‘q.', scope: 'ALL', sortOrder: 3, isDeleted: false, createdAt: at(20), updatedAt: at(20) },
  ];
  const rejections: MockRejection[] = [
    { leadId: '947', phone: '+998901234567', customerName: 'Gulchehra', rejectedAt: at(5, 40) },
    { leadId: '1092', phone: '+998901234567', customerName: 'Gulchehra', rejectedAt: at(3, 120) },
    { leadId: '1201', phone: '+998935550123', customerName: 'Rustam', rejectedAt: at(4) },
    { leadId: '1233', phone: '+998935550123', customerName: 'Rustam', rejectedAt: at(2, 30) },
    { leadId: '1250', phone: '+998935550123', customerName: 'Rustam', rejectedAt: at(1, 200) },
    { leadId: '1010', phone: '+998977771234', customerName: 'Oybek', rejectedAt: at(40) },
    { leadId: '1020', phone: '+998977771234', customerName: 'Oybek', rejectedAt: at(35) },
    { leadId: '1300', phone: '+998911112233', customerName: 'Dilshod', rejectedAt: at(1) },
  ];
  const releases: MockRelease[] = [
    { id: '1', phone: '+998977771234', leadId: '1020', leadIds: ['1010', '1020'], rejections: 2, reason: 'Mijoz qo‘ng‘iroq qildi: oldingi rad etishlar xato kiritilgan', actorId: NODIRA.id, createdAt: at(30) },
  ];
  const audit: MockAudit[] = [
    ...banned.map((item, index): MockAudit => ({ id: `ml-${index + 1}`, createdAt: item.createdAt, actorId: NODIRA.id, actorName: NODIRA.name, action: 'moderation.banned.create', entityType: 'BannedItem', entityId: item.id, meta: { name: item.name, reason: item.reason, sourceDocument: item.sourceDocument, categoryId: item.categoryId, ip: null } })),
    ...checks.filter((item) => !item.code).map((item, index): MockAudit => ({ id: `mc-${index + 1}`, createdAt: item.createdAt, actorId: NODIRA.id, actorName: NODIRA.name, action: 'moderation.checklist.create', entityType: 'ModerationCheckItem', entityId: item.id, meta: { title: item.title, scope: item.scope, ip: null } })),
    { id: 'bl-1', createdAt: releases[0].createdAt, actorId: NODIRA.id, actorName: NODIRA.name, action: 'lead.blacklist.release', entityType: 'Lead', entityId: '1020', meta: { phone: '****1234', rejections: 2, releasedLeadIds: ['1010', '1020'], reason: releases[0].reason, releaseId: '1', ip: null } },
  ];
  return { banned, checks, rejections, releases, audit, nextId: 100 };
}

let store = seed();

/** e2e: eski backend — BE-64 yo'llari yo'q (404 «Cannot GET …»). */
export const mockListsMissing = { banned: false, checklist: false, blacklist: false };

/** Testlar uchun: boshlang'ich namuna (404 belgilari ham tiklanadi). */
export function resetMockModerationLists(now = Date.now()): void {
  store = seed(now);
  Object.assign(mockListsMissing, { banned: false, checklist: false, blacklist: false });
}

const nextId = () => {
  store.nextId += 1;
  return String(store.nextId);
};

function writeAudit(entityType: string, entityId: string, action: string, actor: { id: string; name: string }, meta: Record<string, unknown>) {
  store.audit.push({ id: `a-${nextId()}`, createdAt: new Date().toISOString(), actorId: actor.id, actorName: actor.name, action, entityType, entityId, meta: { ...meta, ip: '127.0.0.1' } });
}

const categoryName = (id: string | null) => (id ? db.categories.find((item) => item.id === id)?.name ?? null : null);
const bannedDto = (item: MockBanned) => ({ ...item, categoryName: categoryName(item.categoryId) });
/** Javobda `isDeleted` yo'q (backend `ModerationCheckItemDto`): `undefined` JSON da tushib qoladi. */
const checkDto = (item: MockCheck) => ({ ...item, isDeleted: undefined });
const str = (value: unknown) => (typeof value === 'string' ? value : '');
const maskPhone = (phone: string) => `****${phone.slice(-4)}`;
const activeChecks = () => store.checks.filter((item) => !item.isDeleted).sort((a, b) => a.sortOrder - b.sortOrder || Number(a.id) - Number(b.id));

// ── Toifa belgilari (BE-64 TC4, `category-flags.ts`, `banned-categories.ts`) ──

/** Toifa va uning ota toifalari (eng yaqini birinchi); sikl bo'lsa to'xtaydi. */
function categoryChain(categoryId: string | null | undefined): string[] {
  const chain: string[] = [];
  for (let id = categoryId ?? null; id && !chain.includes(id); id = db.categories.find((item) => item.id === id)?.parentId ?? null) chain.push(id);
  return chain;
}

/** Mahsulotdagi `banned` belgisi: eng yaqin taqiqlangan toifa (faol yozuv). */
export function mockBannedMark(categoryId: string | null | undefined): { id: string; name: string; reason: string; categoryId: string } | null {
  for (const id of categoryChain(categoryId)) {
    const item = store.banned.find((entry) => !entry.isDeleted && entry.categoryId === id);
    if (item) return { id: item.id, name: item.name, reason: item.reason, categoryId: id };
  }
  return null;
}

/** Toifaning BAD belgisi merosi: eng yaqin `isBad` qiymati (null — otadan). */
function categoryIsBad(categoryId: string | null | undefined): boolean {
  for (const id of categoryChain(categoryId)) {
    const flag = db.categories.find((item) => item.id === id)?.isBad;
    if (flag !== null && flag !== undefined) return flag;
  }
  return false;
}

/**
 * `POST /admin/products/{id}/approve` tanasi (`ApproveProductDto`) — gateway validatsiyasi. Xato bo'lsa javob, aks holda
 * `null`; mahsulot tekshiruvlaridan oldin ishlaydi (ValidationPipe).
 */
export function mockApproveBodyError(body: Record<string, unknown>): Response | null {
  const unknown = extra(Object.keys(body), ['checklist']);
  if (unknown.length) return rejected(unknown);
  const list = body.checklist;
  if (!Array.isArray(list)) {
    return rejected([
      ['checklist', 'checklist musbat son bo‘lishi kerak'], ['checklist', 'checklist bandlari takrorlanmasin'],
      ['checklist', 'checklist 200 bandgacha'], ['checklist', 'checklist tekshiruv ro‘yxati yuborilmagan (massiv bo‘lishi kerak)'],
    ]);
  }
  const errors: Array<[string, string]> = [];
  if (list.some((id) => typeof id !== 'string' || !BIGINT_ID.test(id))) errors.push(['checklist', 'checklist musbat son bo‘lishi kerak']);
  if (new Set(list.map(String)).size !== list.length) errors.push(['checklist', 'checklist bandlari takrorlanmasin']);
  if (list.length > 200) errors.push(['checklist', 'checklist 200 bandgacha']);
  return errors.length ? rejected(errors) : null;
}

/**
 * Tasdiqdagi tekshiruv ro'yxati (`ModerationRulesService.assertChecklist`): noma'lum yoki o'chirilgan band — 400;
 * `ALL` bandlar va BAD mahsulotda (o'z belgisi yoki toifasi) `BAD` bandlar majburiy. Boshqa tekshiruvlardan keyin.
 */
export function mockChecklistError(product: { isBad?: boolean | null; categoryId: string | null }, checklist: readonly string[]): Response | null {
  const checked = new Set(checklist.map(String));
  const active = activeChecks();
  const known = new Set(active.map((item) => item.id));
  const unknown = [...checked].filter((id) => !known.has(id));
  if (unknown.length) return businessError('Tekshiruv bandi topilmadi yoki o‘chirilgan — ro‘yxatni yangilang', unknown.map((id) => ({ field: 'checklist', error: `Band ${id} topilmadi` })));
  const isBad = Boolean(product.isBad) || categoryIsBad(product.categoryId);
  const missing = active.filter((item) => (item.scope === 'ALL' || (isBad && item.scope === 'BAD')) && !checked.has(item.id));
  if (!missing.length) return null;
  const message = missing.some((item) => item.code === 'NOT_MEDICINE')
    ? 'BAD mahsulotda «Dori vositasi emas» bandi majburiy — tekshiruv ro‘yxati to‘liq emas'
    : `Tekshiruv ro‘yxati to‘liq emas: ${missing.map((item) => `«${item.title}»`).join(', ')} belgilanmagan`;
  return businessError(message, missing.map((item) => ({ field: 'checklist', error: `«${item.title}» belgilanmagan`, itemId: item.id })));
}

// ── Qora ro'yxat (`blacklist.service.ts`) ──

/** Raqamning hisobdagi rad etishlari — qo'lda chiqarilganlari sanalmaydi. */
function counted(phone: string): MockRejection[] {
  const released = new Set(store.releases.filter((item) => item.phone === phone).flatMap((item) => item.leadIds));
  return store.rejections.filter((item) => item.phone === phone && !released.has(item.leadId)).sort((a, b) => Number(a.leadId) - Number(b.leadId));
}

function blacklistRows() {
  const phones = [...new Set(store.rejections.map((item) => item.phone))];
  return phones.map((phone) => counted(phone)).filter((rows) => rows.length >= BLACKLIST_REJECTIONS).map((rows) => {
    const last = rows.reduce((max, row) => (Number(row.leadId) > Number(max.leadId) ? row : max), rows[0]);
    return {
      leadId: last.leadId,
      phone: last.phone,
      phoneMasked: maskPhone(last.phone),
      customerName: last.customerName,
      rejections: rows.length,
      rejectedLeadIds: rows.map((row) => row.leadId),
      lastRejectedAt: rows.map((row) => row.rejectedAt).sort().at(-1) ?? null,
    };
  }).sort((a, b) => (b.lastRejectedAt ?? '').localeCompare(a.lastRejectedAt ?? '') || Number(b.leadId) - Number(a.leadId));
}

/** TC5 (mock lid qabuli): raqam qora ro'yxatda bo'lsa — rad etishlar soni (backend kabi lid navbatga tushadi, tarixida belgi). */
export function mockBlacklistRejections(phone: string): number {
  const rows = counted(phone);
  return rows.length >= BLACKLIST_REJECTIONS ? rows.length : 0;
}

/** e2e: shu raqamdan lid rad etildi (qora ro'yxat hisobi). */
export function rejectMockLead({ leadId, phone, customerName }: { leadId: string; phone: string; customerName: string }): void {
  store.rejections.push({ leadId, phone, customerName, rejectedAt: new Date().toISOString() });
}

const BANNED_FIELDS = ['name', 'reason', 'sourceDocument', 'categoryId'] as const;
const CHECK_FIELDS = ['title', 'description', 'scope', 'sortOrder'] as const;

function bannedErrors(body: Record<string, unknown>, partial: boolean): Array<[string, string]> {
  const errors = extra(Object.keys(body), BANNED_FIELDS);
  if (!partial || body.name !== undefined) errors.push(...textErrors('name', body.name, 'name nomi majburiy', 255));
  if (!partial || body.reason !== undefined) errors.push(...textErrors('reason', body.reason, 'reason sabab majburiy', 1000));
  if (!partial || body.sourceDocument !== undefined) errors.push(...textErrors('sourceDocument', body.sourceDocument, 'sourceDocument manba hujjati majburiy', 500));
  if (body.categoryId !== undefined && body.categoryId !== null && (typeof body.categoryId !== 'string' || !BIGINT_ID.test(body.categoryId))) errors.push(['categoryId', 'categoryId musbat son bo‘lishi kerak']);
  return errors;
}

function checkErrors(body: Record<string, unknown>, partial: boolean): Array<[string, string]> {
  const errors = extra(Object.keys(body), CHECK_FIELDS);
  if (!partial || body.title !== undefined) errors.push(...textErrors('title', body.title, 'title band matni majburiy', 255));
  if (body.description !== undefined && body.description !== null) {
    if (typeof body.description !== 'string') errors.push(['description', 'description must be shorter than or equal to 2000 characters'], ['description', 'description must be a string']);
    else if (body.description.trim().length > 2000) errors.push(['description', 'description must be shorter than or equal to 2000 characters']);
  }
  if ((!partial || body.scope !== undefined) && body.scope !== 'ALL' && body.scope !== 'BAD') errors.push(['scope', 'scope must be one of the following values: ALL, BAD']);
  if (body.sortOrder !== undefined) {
    const n = Number(body.sortOrder);
    if (n > 1000) errors.push(['sortOrder', 'sortOrder must not be greater than 1000']);
    if (n < 0) errors.push(['sortOrder', 'sortOrder must not be less than 0']);
    if (!Number.isInteger(n)) errors.push(['sortOrder', 'sortOrder must be an integer number']);
  }
  return errors;
}

/** Faol yozuvlarda nom (katta-kichik harfsiz) va toifa takrorlanmaydi. */
function bannedConflict(name: string, categoryId: string | null, id?: string): Response | null {
  const others = store.banned.filter((item) => !item.isDeleted && item.id !== id);
  const sameName = others.find((item) => item.name.toLowerCase() === name.toLowerCase());
  if (sameName) return fail(409, 'CONFLICT', `«${sameName.name}» ro‘yxatda allaqachon bor`);
  const sameCategory = categoryId ? others.find((item) => item.categoryId === categoryId) : undefined;
  return sameCategory ? fail(409, 'CONFLICT', `Bu toifa allaqachon taqiqlangan: «${sameCategory.name}»`) : null;
}

const categoryMissing = (categoryId: string | null) => categoryId !== null && !db.categories.some((item) => item.id === categoryId);
const categoryNotFound = () => businessError('Toifa topilmadi', [{ field: 'categoryId', error: 'Toifa topilmadi' }]);

export const moderationListHandlers = [
  // ── Taqiqlangan tovarlar ──
  http.get(`${API}/admin/moderation/banned`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (mockListsMissing.banned) return fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/admin/moderation/banned');
    const url = new URL(request.url);
    const unknown = extra(url.searchParams.keys(), ['includeDeleted']);
    if (unknown.length) return rejected(unknown);
    const flag = url.searchParams.get('includeDeleted');
    if (flag !== null && flag !== 'true' && flag !== 'false') return rejected([['includeDeleted', 'includeDeleted must be a boolean value']]);
    const rows = store.banned.filter((item) => flag === 'true' || !item.isDeleted)
      .sort((a, b) => Number(a.isDeleted) - Number(b.isDeleted) || a.name.localeCompare(b.name) || Number(a.id) - Number(b.id));
    return ok({ items: rows.map(bannedDto) });
  }),

  http.post(`${API}/admin/moderation/banned`, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied || !user) return denied;
    const body = await jsonBody(request);
    const errors = bannedErrors(body, false);
    if (errors.length) return rejected(errors);
    const categoryId = (body.categoryId as string | null | undefined) ?? null;
    if (categoryMissing(categoryId)) return categoryNotFound();
    const now = new Date().toISOString();
    const item: MockBanned = {
      id: nextId(), name: plain(str(body.name)), reason: plain(str(body.reason)), sourceDocument: plain(str(body.sourceDocument)), categoryId,
      isDeleted: false, deletedAt: null, createdAt: now, updatedAt: now,
    };
    const conflict = bannedConflict(item.name, item.categoryId);
    if (conflict) return conflict;
    store.banned.push(item);
    writeAudit('BannedItem', item.id, 'moderation.banned.create', user, { name: item.name, reason: item.reason, sourceDocument: item.sourceDocument, categoryId: item.categoryId });
    return ok(bannedDto(item), 201);
  }),

  http.patch(`${API}/admin/moderation/banned/:id`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied || !user) return denied;
    const id = String(params.id);
    if (!BIGINT_ID.test(id)) return idError();
    const body = await jsonBody(request);
    const errors = bannedErrors(body, true);
    if (errors.length) return rejected(errors);
    const item = store.banned.find((entry) => entry.id === id);
    if (!item) return fail(404, 'NOT_FOUND', 'Taqiqlangan ro‘yxat yozuvi topilmadi');
    if (item.isDeleted) return fail(409, 'CONFLICT', 'O‘chirilgan yozuvni tahrirlab bo‘lmaydi');
    const next = { ...item };
    if (body.name !== undefined) next.name = plain(str(body.name));
    if (body.reason !== undefined) next.reason = plain(str(body.reason));
    if (body.sourceDocument !== undefined) next.sourceDocument = plain(str(body.sourceDocument));
    if (body.categoryId !== undefined) {
      next.categoryId = (body.categoryId as string | null) ?? null;
      if (categoryMissing(next.categoryId)) return categoryNotFound();
    }
    const conflict = bannedConflict(next.name, next.categoryId, item.id);
    if (conflict) return conflict;
    Object.assign(item, next, { updatedAt: new Date().toISOString() });
    writeAudit('BannedItem', item.id, 'moderation.banned.update', user, { name: item.name, changes: body });
    return ok(bannedDto(item));
  }),

  // Backend tana o'qimaydi (`@Body` yo'q): sabab yuborilsa ham e'tiborsiz.
  http.delete(`${API}/admin/moderation/banned/:id`, ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied || !user) return denied;
    const id = String(params.id);
    if (!BIGINT_ID.test(id)) return idError();
    const item = store.banned.find((entry) => entry.id === id);
    if (!item) return fail(404, 'NOT_FOUND', 'Taqiqlangan ro‘yxat yozuvi topilmadi');
    if (item.isDeleted) return fail(409, 'CONFLICT', 'Yozuv allaqachon o‘chirilgan');
    const now = new Date().toISOString();
    Object.assign(item, { isDeleted: true, deletedAt: now, updatedAt: now });
    writeAudit('BannedItem', item.id, 'moderation.banned.delete', user, { name: item.name, categoryId: item.categoryId });
    return ok(bannedDto(item));
  }),

  // ── Tekshiruv bandlari («Reklama qoidalari») ──
  http.get(`${API}/admin/moderation/checklist`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (mockListsMissing.checklist) return fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/admin/moderation/checklist');
    return ok({ items: activeChecks().map(checkDto) });
  }),

  http.post(`${API}/admin/moderation/checklist`, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied || !user) return denied;
    const body = await jsonBody(request);
    const errors = checkErrors(body, false);
    if (errors.length) return rejected(errors);
    const now = new Date().toISOString();
    const description = typeof body.description === 'string' ? body.description.trim() || null : null;
    const item: MockCheck = {
      id: nextId(), code: null, title: plain(str(body.title)), description, scope: body.scope as MockCheck['scope'],
      sortOrder: body.sortOrder === undefined ? 0 : Number(body.sortOrder), isDeleted: false, createdAt: now, updatedAt: now,
    };
    store.checks.push(item);
    writeAudit('ModerationCheckItem', item.id, 'moderation.checklist.create', user, { title: item.title, scope: item.scope });
    return ok(checkDto(item), 201);
  }),

  http.patch(`${API}/admin/moderation/checklist/:id`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied || !user) return denied;
    const id = String(params.id);
    if (!BIGINT_ID.test(id)) return idError();
    const body = await jsonBody(request);
    const errors = checkErrors(body, true);
    if (errors.length) return rejected(errors);
    const item = store.checks.find((entry) => entry.id === id);
    if (!item) return fail(404, 'NOT_FOUND', 'Tekshiruv bandi topilmadi');
    if (item.isDeleted) return fail(409, 'CONFLICT', 'O‘chirilgan bandni tahrirlab bo‘lmaydi');
    if (body.scope !== undefined && item.code && body.scope !== item.scope) return fail(409, 'CONFLICT', 'Tizim bandining doirasini o‘zgartirib bo‘lmaydi');
    if (body.scope !== undefined) item.scope = body.scope as MockCheck['scope'];
    if (body.title !== undefined) item.title = plain(str(body.title));
    if (body.description !== undefined) item.description = typeof body.description === 'string' ? body.description.trim() || null : null;
    if (body.sortOrder !== undefined) item.sortOrder = Number(body.sortOrder);
    item.updatedAt = new Date().toISOString();
    writeAudit('ModerationCheckItem', item.id, 'moderation.checklist.update', user, { title: item.title, changes: body });
    return ok(checkDto(item));
  }),

  http.delete(`${API}/admin/moderation/checklist/:id`, ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied || !user) return denied;
    const id = String(params.id);
    if (!BIGINT_ID.test(id)) return idError();
    const item = store.checks.find((entry) => entry.id === id);
    if (!item) return fail(404, 'NOT_FOUND', 'Tekshiruv bandi topilmadi');
    if (item.code) return fail(409, 'CONFLICT', 'Tizim bandini o‘chirib bo‘lmaydi (BAD mahsulotda majburiy)');
    if (item.isDeleted) return fail(409, 'CONFLICT', 'Band allaqachon o‘chirilgan');
    item.isDeleted = true;
    item.updatedAt = new Date().toISOString();
    writeAudit('ModerationCheckItem', item.id, 'moderation.checklist.delete', user, { title: item.title });
    return ok(checkDto(item));
  }),

  // ── Sotuvchi: reklama qoidalari (faqat o'qish) ──
  http.get(`${API}/affiliate/ad-rules`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, 'AFFILIATE');
    if (denied) return denied;
    if (mockListsMissing.checklist) return fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/affiliate/ad-rules');
    const banned = store.banned.filter((item) => !item.isDeleted).sort((a, b) => a.name.localeCompare(b.name) || Number(a.id) - Number(b.id));
    const stamps = [...store.banned, ...store.checks].map((item) => item.updatedAt).sort();
    return ok({
      checklist: activeChecks().map(({ title, description, scope }) => ({ title, description, scope })),
      banned: banned.map((item) => ({ name: item.name, reason: item.reason, sourceDocument: item.sourceDocument, categoryName: categoryName(item.categoryId) })),
      updatedAt: stamps.at(-1) ?? null,
    });
  }),

  // ── Qora ro'yxat ──
  http.get(`${API}/admin/fraud/blacklist`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (mockListsMissing.blacklist) return fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/admin/fraud/blacklist');
    const url = new URL(request.url);
    const errors = extra(url.searchParams.keys(), ['page', 'limit', 'phone']);
    const page = url.searchParams.get('page');
    const limitText = url.searchParams.get('limit');
    if (page !== null && (!Number.isInteger(Number(page)) || Number(page) < 1)) errors.push(['page', Number(page) < 1 ? 'page must not be less than 1' : 'page must be an integer number']);
    if (limitText !== null) {
      const n = Number(limitText);
      if (n > 100) errors.push(['limit', 'limit must not be greater than 100']);
      else if (n < 1) errors.push(['limit', 'limit must not be less than 1']);
      else if (!Number.isInteger(n)) errors.push(['limit', 'limit must be an integer number']);
    }
    const phoneRaw = url.searchParams.get('phone');
    const phone = phoneRaw === null ? null : phoneRaw.replace(/[\s()-]/g, '');
    if (phone !== null && !PHONE_UZ.test(phone)) errors.push(['phone', "phone +998XXXXXXXXX formatida bo'lishi kerak"]);
    if (errors.length) return rejected(errors);
    const pageNo = Number(page ?? 1);
    const limit = Number(limitText ?? 20);
    const rows = blacklistRows().filter((row) => !phone || row.phone === phone);
    const items = rows.slice((pageNo - 1) * limit, pageNo * limit).map((row) => ({ ...row, phone: undefined })); // to'liq raqam javobga chiqmaydi
    return ok({ items, total: rows.length, page: pageNo, limit, totalPages: rows.length ? Math.ceil(rows.length / limit) : 0 });
  }),

  http.post(`${API}/admin/fraud/blacklist/:leadId/release`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied || !user) return denied;
    const leadId = String(params.leadId);
    if (!BIGINT_ID.test(leadId)) return idError();
    const body = await jsonBody(request);
    const errors = extra(Object.keys(body), ['reason']);
    if (typeof body.reason !== 'string') errors.push(['reason', 'reason must be shorter than or equal to 500 characters'], ['reason', 'reason kamida 3 belgi'], ['reason', 'reason sabab majburiy'], ['reason', 'reason must be a string']);
    else {
      const text = plain(body.reason);
      if (!text) errors.push(['reason', 'reason kamida 3 belgi'], ['reason', 'reason sabab majburiy']);
      else if (text.length < 3) errors.push(['reason', 'reason kamida 3 belgi']);
      else if (text.length > 500) errors.push(['reason', 'reason must be shorter than or equal to 500 characters']);
    }
    if (errors.length) return rejected(errors);
    const lead = store.rejections.find((item) => item.leadId === leadId);
    if (!lead) return fail(404, 'NOT_FOUND', 'Lid topilmadi');
    const rows = counted(lead.phone);
    if (rows.length < BLACKLIST_REJECTIONS) return fail(409, 'CONFLICT', `Raqam qora ro‘yxatda emas (hisobdagi rad etishlar: ${rows.length})`);
    const release: MockRelease = {
      id: nextId(), phone: lead.phone, leadId, leadIds: rows.map((row) => row.leadId), rejections: rows.length,
      reason: plain(str(body.reason)), actorId: user.id, createdAt: new Date().toISOString(),
    };
    store.releases.push(release);
    const dto = { id: release.id, leadId, phoneMasked: maskPhone(lead.phone), rejections: release.rejections, releasedLeadIds: release.leadIds, reason: release.reason, releasedAt: release.createdAt };
    writeAudit('Lead', leadId, 'lead.blacklist.release', user, { phone: dto.phoneMasked, rejections: dto.rejections, releasedLeadIds: dto.releasedLeadIds, reason: dto.reason, releaseId: dto.id });
    return ok(dto);
  }),

  // ── Audit: shu ro'yxatlar (boshqa so'rov — keyingi handlerga) ──
  http.get(`${API}/admin/audit`, ({ request, cookies }) => {
    const url = new URL(request.url);
    const entityType = url.searchParams.get('entityType');
    const action = url.searchParams.get('action');
    const ours = entityType === 'BannedItem' || entityType === 'ModerationCheckItem' || (!entityType && action === 'lead.blacklist.release');
    if (!ours) return undefined;
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const entityId = url.searchParams.get('entityId');
    const limit = Math.min(Number(url.searchParams.get('limit') ?? 20), 100);
    const page = Number(url.searchParams.get('page') ?? 1);
    const rows = store.audit.filter((entry) => (!entityType || entry.entityType === entityType) && (!action || entry.action === action) && (!entityId || entry.entityId === entityId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
    return ok({ items: rows.slice((page - 1) * limit, page * limit), total: rows.length, page, limit, totalPages: Math.max(1, Math.ceil(rows.length / limit)) });
  }),
];

/** e2e: audit yozuvlari (kriteriy 2 — har qo'shish va chiqarish yozilganini tekshirish). */
export const mockListAudit = () => store.audit;
