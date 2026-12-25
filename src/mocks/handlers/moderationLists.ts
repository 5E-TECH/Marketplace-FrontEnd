import { http } from 'msw';
import { shortPersonName } from '../../shared/lib/personName';
import { db } from '../db';
import { findMockUserById } from '../fixtures/users';
import { API, fail, ok } from '../utils';
import { currentMockUser } from './auth';

/**
 * FE-45 — backend dev 0d2c3b2 bilan bir xil: BE-25 `/admin/moderation/banned-goods`, `/admin/moderation/ad-rules`
 * (`admin-moderation-lists.controller.ts`, BE-64 jadvallari ustida), BE-64 `GET /affiliate/ad-rules`,
 * `GET /admin/fraud/blacklist`, `POST /admin/fraud/blacklist/{leadId}/release` va ularning auditi
 * (`GET /admin/audit?entityType=ModerationList|BannedItem|ModerationCheckItem`, `?action=lead.blacklist.release`).
 * Xabarlar, kodlar va DTO — backenddagidek (`moderation-lists.dto.ts`, `moderation-rules.service.ts`,
 * `lead-blacklist.dto.ts`, `blacklist.service.ts`): ortiqcha maydon 400, bo'sh maydon yoki sababsiz 400, toifa 404,
 * takror 409, tizim qoidasi 409. Eski BE-64 yo'llari (`banned`, `checklist`) frontendda ishlatilmaydi — mocki yo'q.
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

type Place = 'PRODUCT' | 'CREATIVE' | 'LANDING';
const PLACES: readonly Place[] = ['PRODUCT', 'CREATIVE', 'LANDING'];

/** `catalog.banned_item`: `reason` — nega taqiqlangan (javobda yo'q, sotuvchi qoidalarida va `banned` belgisida). */
interface MockBanned {
  id: string; name: string; reason: string; sourceDocument: string; scope: string | null; categoryId: string | null;
  createdBy: string | null; isDeleted: boolean; deletedAt: string | null; createdAt: string; updatedAt: string;
}

/** `catalog.moderation_check_item`. */
interface MockCheck {
  id: string; code: 'NOT_MEDICINE' | null; title: string; description: string | null; scope: 'ALL' | 'BAD'; sortOrder: number;
  places: Place[]; createdBy: string | null; isDeleted: boolean; createdAt: string; updatedAt: string;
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
    // BE-64 yo'lidan qo'shilgan yozuv: «Nimalar kiradi» ustuni hali yo'q edi (`scope` — null).
    { id: '1', name: 'Qurol va o‘q-dorilar', reason: 'Sovuq qurol, pnevmatika va o‘q-dorilar faqat litsenziya bilan sotiladi', sourceDocument: 'Yurist xulosasi, 14.11.2026', scope: null, categoryId: null, createdBy: NODIRA.id, isDeleted: false, deletedAt: null, createdAt: at(20, 8), updatedAt: at(20, 8) },
    { id: '2', name: 'Retsept bo‘yicha beriladigan dori vositalari', reason: 'Antibiotik, gormonal va kuchli ta’sir qiluvchi dorilar faqat dorixonada', sourceDocument: 'Yurist xulosasi, 14.11.2026', scope: 'Antibiotik, gormonal va kuchli ta’sir qiluvchi dorilar', categoryId: null, createdBy: NODIRA.id, isDeleted: false, deletedAt: null, createdAt: at(20, 6), updatedAt: at(20, 6) },
    { id: '3', name: 'Tamaki va elektron sigaretlar', reason: 'Sigaret, qizdiriladigan tamaki, vape va suyuqliklari reklamasi taqiqlangan', sourceDocument: 'Reklama to‘g‘risidagi qonun, 18-modda', scope: 'Sigaret, qizdiriladigan tamaki, vape va suyuqliklari', categoryId: null, createdBy: NODIRA.id, isDeleted: false, deletedAt: null, createdAt: at(20, 4), updatedAt: at(20, 4) },
  ];
  // Migratsiyadagi tizim bandi (NOT_MEDICINE) va admin kiritgan reklama talablari.
  const checks: MockCheck[] = [
    { id: '1', code: 'NOT_MEDICINE', title: '«Dori vositasi emas» yozuvi bor', description: 'BAD mahsulot sahifasi va reklamasida «Dori vositasi emas» yozuvi bo‘lishi shart', scope: 'BAD', sortOrder: 0, places: ['PRODUCT'], createdBy: null, isDeleted: false, createdAt: at(30), updatedAt: at(30) },
    { id: '2', code: null, title: 'Kasallikni davolash va’dasi yo‘q', description: 'Reklamada va sahifada davolash va’dasi taqiqlangan.', scope: 'ALL', sortOrder: 1, places: ['PRODUCT', 'CREATIVE', 'LANDING'], createdBy: NODIRA.id, isDeleted: false, createdAt: at(20, 2), updatedAt: at(20, 2) },
    { id: '3', code: null, title: 'Mijoz sharhlari ishlatilmagan', description: 'Reklamada mijoz sharhlaridan foydalanish taqiqlangan.', scope: 'ALL', sortOrder: 2, places: ['PRODUCT', 'CREATIVE', 'LANDING'], createdBy: NODIRA.id, isDeleted: false, createdAt: at(20, 1), updatedAt: at(20, 1) },
    { id: '4', code: null, title: 'Soxta chegirma yo‘q', description: 'Ustidan chizilgan eski narx, o‘ylab topilgan chegirma, «faqat bugun» taymeri yo‘q.', scope: 'ALL', sortOrder: 3, places: ['PRODUCT', 'CREATIVE', 'LANDING'], createdBy: NODIRA.id, isDeleted: false, createdAt: at(20), updatedAt: at(20) },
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
  // Tarix: BE-64 yo'llari yozgan (`BannedItem`, `ModerationCheckItem`) va BE-25 yo'llari yozgan (`ModerationList`) yozuvlar.
  const audit: MockAudit[] = [
    { id: 'ml-1', createdAt: banned[0].createdAt, actorId: NODIRA.id, actorName: NODIRA.name, action: 'moderation.banned.create', entityType: 'BannedItem', entityId: '1', meta: { name: banned[0].name, reason: banned[0].reason, sourceDocument: banned[0].sourceDocument, categoryId: null, ip: null } },
    ...banned.slice(1).map((item, index): MockAudit => ({ id: `ml-${index + 2}`, createdAt: item.createdAt, actorId: NODIRA.id, actorName: NODIRA.name, action: 'moderation.banned.create', entityType: 'ModerationList', entityId: item.id, meta: { name: item.name, categoryId: item.categoryId, reason: item.reason, ip: null } })),
    ...checks.filter((item) => !item.code).map((item, index): MockAudit => ({ id: `mc-${index + 1}`, createdAt: item.createdAt, actorId: NODIRA.id, actorName: NODIRA.name, action: 'moderation.checklist.create', entityType: 'ModerationCheckItem', entityId: item.id, meta: { title: item.title, scope: item.scope, ip: null } })),
    { id: 'bl-1', createdAt: releases[0].createdAt, actorId: NODIRA.id, actorName: NODIRA.name, action: 'lead.blacklist.release', entityType: 'Lead', entityId: '1020', meta: { phone: '****1234', rejections: 2, releasedLeadIds: ['1010', '1020'], reason: releases[0].reason, releaseId: '1', ip: null } },
  ];
  return { banned, checks, rejections, releases, audit, nextId: 100 };
}

let store = seed();

/** e2e: eski backend — yo'llar yo'q (404 «Cannot GET …»): `banned` — banned-goods, `checklist` — ad-rules (admin va sotuvchi). */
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
/** Gateway `UserNamesClient` + `shortPersonName`: «Nodira K.»; topilmasa — null. */
const authorName = (id: string | null) => {
  const name = id ? findMockUserById(id)?.name : undefined;
  return name ? shortPersonName(name) : null;
};
/** `BannedGoodsDto`: `basis` ↔ `sourceDocument`; yozuv sababi (`reason`) javobda yo'q. */
const bannedDto = (item: MockBanned) => ({
  id: item.id, name: item.name, scope: item.scope, basis: item.sourceDocument, categoryId: item.categoryId,
  categoryName: categoryName(item.categoryId), createdAt: item.createdAt, createdBy: item.createdBy,
  createdByName: authorName(item.createdBy), updatedAt: item.updatedAt,
});
/** `AdRuleDto`: `badOnly` ↔ `scope: BAD`, `position` ↔ `sortOrder`. */
const ruleDto = (item: MockCheck) => ({
  id: item.id, code: item.code, title: item.title, description: item.description, places: item.places,
  badOnly: item.scope === 'BAD', position: item.sortOrder, createdAt: item.createdAt,
  createdByName: authorName(item.createdBy), updatedAt: item.updatedAt,
});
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
 * `places` da `PRODUCT` bor bandlardan `ALL` lari va BAD mahsulotda (o'z belgisi yoki toifasi) `BAD` lari majburiy
 * (BE-25: kreativ va landing qoidalari mahsulot tasdig'ida talab qilinmaydi). Boshqa tekshiruvlardan keyin.
 */
export function mockChecklistError(product: { isBad?: boolean | null; categoryId: string | null }, checklist: readonly string[]): Response | null {
  const checked = new Set(checklist.map(String));
  const active = activeChecks();
  const known = new Set(active.map((item) => item.id));
  const unknown = [...checked].filter((id) => !known.has(id));
  if (unknown.length) return businessError('Tekshiruv bandi topilmadi yoki o‘chirilgan — ro‘yxatni yangilang', unknown.map((id) => ({ field: 'checklist', error: `Band ${id} topilmadi` })));
  const isBad = Boolean(product.isBad) || categoryIsBad(product.categoryId);
  const missing = active.filter((item) => item.places.includes('PRODUCT') && (item.scope === 'ALL' || (isBad && item.scope === 'BAD')) && !checked.has(item.id));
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

const BANNED_FIELDS = ['reason', 'name', 'scope', 'basis', 'categoryId'] as const;
const RULE_FIELDS = ['reason', 'title', 'description', 'places', 'badOnly'] as const;

/** `ModerationChangeReasonDto`: har o'zgarishda sabab (1–500), audit `meta.reason`. */
const reasonErrors = (body: Record<string, unknown>) => textErrors('reason', body.reason, 'reason sabab majburiy', 500);

/** Ixtiyoriy matn (`@Transform(toTextOrNull) @ValidateIf(!== null) @IsString() @MaxLength(max)`); bo'sh — null. */
function optionalTextErrors(field: string, value: unknown, max: number): Array<[string, string]> {
  if (value === undefined || value === null) return [];
  const tooLong: [string, string] = [field, `${field} must be shorter than or equal to ${max} characters`];
  if (typeof value !== 'string') return [tooLong, [field, `${field} must be a string`]];
  return value.trim().length > max ? [tooLong] : [];
}
const optionalText = (value: unknown) => (typeof value === 'string' ? value.trim() || null : null);

/** `CreateBannedGoodsDto` / `UpdateBannedGoodsDto` (`partial` — tahrir: maydonlar ixtiyoriy, `reason` majburiy). */
function bannedErrors(body: Record<string, unknown>, partial: boolean): Array<[string, string]> {
  const errors = extra(Object.keys(body), BANNED_FIELDS);
  errors.push(...reasonErrors(body));
  if (!partial || body.name !== undefined) errors.push(...textErrors('name', body.name, partial ? 'name bo‘sh bo‘lmasin' : 'name nomi majburiy', 200));
  errors.push(...optionalTextErrors('scope', body.scope, 500));
  if (!partial || body.basis !== undefined) errors.push(...textErrors('basis', body.basis, partial ? 'basis bo‘sh bo‘lmasin' : 'basis asos majburiy', 300));
  if (body.categoryId !== undefined && body.categoryId !== null && (typeof body.categoryId !== 'string' || !BIGINT_ID.test(body.categoryId))) errors.push(['categoryId', 'categoryId musbat son bo‘lishi kerak']);
  return errors;
}

/** `places`: `@IsArray @ArrayMinSize(1) @ArrayMaxSize(3) @ArrayUnique @IsEnum(each)`. */
function placesErrors(value: unknown): Array<[string, string]> {
  const errors: Array<[string, string]> = [];
  const list = Array.isArray(value) ? value : [];
  if (!Array.isArray(value) || list.some((place) => !PLACES.includes(place as Place))) errors.push(['places', 'each value in places must be one of the following values: PRODUCT, CREATIVE, LANDING']);
  if (!Array.isArray(value) || new Set(list).size !== list.length) errors.push(['places', 'All places\'s elements must be unique']);
  if (!Array.isArray(value) || list.length > 3) errors.push(['places', 'places must contain no more than 3 elements']);
  if (!Array.isArray(value) || !list.length) errors.push(['places', 'places kamida bitta joy']);
  if (!Array.isArray(value)) errors.push(['places', 'places must be an array']);
  return errors;
}

/** `CreateAdRuleDto` / `UpdateAdRuleDto`. */
function ruleErrors(body: Record<string, unknown>, partial: boolean): Array<[string, string]> {
  const errors = extra(Object.keys(body), RULE_FIELDS);
  errors.push(...reasonErrors(body));
  if (!partial || body.title !== undefined) errors.push(...textErrors('title', body.title, partial ? 'title bo‘sh bo‘lmasin' : 'title majburiy', 200));
  errors.push(...optionalTextErrors('description', body.description, 500));
  if (!partial || body.places !== undefined) errors.push(...placesErrors(body.places));
  if (body.badOnly !== undefined && typeof body.badOnly !== 'boolean') errors.push(['badOnly', 'badOnly must be a boolean value']);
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
/** BE-25: BE-64 ning 400 «Toifa topilmadi» si — 404 (FE-45 shartnomasi). */
const categoryNotFound = () => fail(404, 'NOT_FOUND', 'Toifa topilmadi');
const bannedNotFound = () => fail(404, 'NOT_FOUND', 'Taqiqlangan ro‘yxat yozuvi topilmadi');
const ruleNotFound = () => fail(404, 'NOT_FOUND', 'Tekshiruv bandi topilmadi');

/** Gateway `nextPosition`: yangi qoida ro'yxat oxiriga (≤ 1000). */
const nextPosition = () => Math.min(1000, Math.max(-1, ...activeChecks().map((item) => item.sortOrder)) + 1);

export const moderationListHandlers = [
  // ── Taqiqlangan tovarlar (BE-25) ──
  http.get(`${API}/admin/moderation/banned-goods`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (mockListsMissing.banned) return fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/admin/moderation/banned-goods');
    const rows = store.banned.filter((item) => !item.isDeleted).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || Number(a.id) - Number(b.id));
    return ok({ items: rows.map(bannedDto) });
  }),

  http.post(`${API}/admin/moderation/banned-goods`, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied || !user) return denied;
    const body = await jsonBody(request);
    const errors = bannedErrors(body, false);
    if (errors.length) return rejected(errors);
    const categoryId = (body.categoryId as string | null | undefined) ?? null;
    if (categoryMissing(categoryId)) return categoryNotFound();
    const now = new Date().toISOString();
    const item: MockBanned = {
      id: nextId(), name: plain(str(body.name)), reason: plain(str(body.reason)), sourceDocument: plain(str(body.basis)), scope: optionalText(body.scope),
      categoryId, createdBy: user.id, isDeleted: false, deletedAt: null, createdAt: now, updatedAt: now,
    };
    const conflict = bannedConflict(item.name, item.categoryId);
    if (conflict) return conflict;
    store.banned.push(item);
    const view = bannedDto(item);
    writeAudit('ModerationList', item.id, 'moderation.banned.create', user, { name: item.name, categoryId: item.categoryId, reason: item.reason, after: view });
    return ok(view, 201);
  }),

  // `reason` — faqat auditga: yozuvning «nega taqiqlangan» sababi o'zgarmaydi.
  http.patch(`${API}/admin/moderation/banned-goods/:id`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied || !user) return denied;
    const id = String(params.id);
    if (!BIGINT_ID.test(id)) return idError();
    const body = await jsonBody(request);
    const errors = bannedErrors(body, true);
    if (errors.length) return rejected(errors);
    const item = store.banned.find((entry) => entry.id === id);
    if (!item) return bannedNotFound();
    if (item.isDeleted) return fail(409, 'CONFLICT', 'O‘chirilgan yozuvni tahrirlab bo‘lmaydi');
    const before = bannedDto(item);
    const next = { ...item };
    if (body.name !== undefined) next.name = plain(str(body.name));
    if (body.basis !== undefined) next.sourceDocument = plain(str(body.basis));
    if (body.scope !== undefined) next.scope = optionalText(body.scope);
    if (body.categoryId !== undefined) {
      next.categoryId = (body.categoryId as string | null) ?? null;
      if (categoryMissing(next.categoryId)) return categoryNotFound();
    }
    const conflict = bannedConflict(next.name, next.categoryId, item.id);
    if (conflict) return conflict;
    Object.assign(item, next, { updatedAt: new Date().toISOString() });
    const view = bannedDto(item);
    writeAudit('ModerationList', item.id, 'moderation.banned.update', user, { name: item.name, categoryId: item.categoryId, reason: plain(str(body.reason)), before, after: view });
    return ok(view);
  }),

  http.delete(`${API}/admin/moderation/banned-goods/:id`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied || !user) return denied;
    const id = String(params.id);
    if (!BIGINT_ID.test(id)) return idError();
    const body = await jsonBody(request);
    const errors = [...extra(Object.keys(body), ['reason']), ...reasonErrors(body)];
    if (errors.length) return rejected(errors);
    const item = store.banned.find((entry) => entry.id === id);
    if (!item) return bannedNotFound();
    if (item.isDeleted) return fail(409, 'CONFLICT', 'Yozuv allaqachon o‘chirilgan');
    const now = new Date().toISOString();
    Object.assign(item, { isDeleted: true, deletedAt: now, updatedAt: now });
    writeAudit('ModerationList', item.id, 'moderation.banned.delete', user, { name: item.name, categoryId: item.categoryId, reason: plain(str(body.reason)) });
    return ok({ deleted: true });
  }),

  // ── Reklama qoidalari (BE-25; mahsulot tasdig'idagi tekshiruv bandlari ham shular) ──
  http.get(`${API}/admin/moderation/ad-rules`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (mockListsMissing.checklist) return fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/admin/moderation/ad-rules');
    return ok({ items: activeChecks().map(ruleDto) });
  }),

  http.post(`${API}/admin/moderation/ad-rules`, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied || !user) return denied;
    const body = await jsonBody(request);
    const errors = ruleErrors(body, false);
    if (errors.length) return rejected(errors);
    const now = new Date().toISOString();
    const item: MockCheck = {
      id: nextId(), code: null, title: plain(str(body.title)), description: optionalText(body.description), scope: body.badOnly ? 'BAD' : 'ALL',
      sortOrder: nextPosition(), places: [...new Set(body.places as Place[])], createdBy: user.id, isDeleted: false, createdAt: now, updatedAt: now,
    };
    store.checks.push(item);
    const view = ruleDto(item);
    writeAudit('ModerationList', item.id, 'moderation.adRule.create', user, { title: item.title, reason: plain(str(body.reason)), after: view });
    return ok(view, 201);
  }),

  http.patch(`${API}/admin/moderation/ad-rules/:id`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied || !user) return denied;
    const id = String(params.id);
    if (!BIGINT_ID.test(id)) return idError();
    const body = await jsonBody(request);
    const errors = ruleErrors(body, true);
    if (errors.length) return rejected(errors);
    const item = store.checks.find((entry) => entry.id === id);
    if (!item) return ruleNotFound();
    if (item.isDeleted) return fail(409, 'CONFLICT', 'O‘chirilgan bandni tahrirlab bo‘lmaydi');
    const scope = body.badOnly === undefined ? item.scope : body.badOnly ? 'BAD' : 'ALL';
    if (item.code && scope !== item.scope) return fail(409, 'CONFLICT', 'Tizim bandining doirasini o‘zgartirib bo‘lmaydi');
    const places = body.places === undefined ? item.places : [...new Set(body.places as Place[])];
    if (item.code && !places.includes('PRODUCT')) return fail(409, 'CONFLICT', 'Tizim bandi mahsulot tasdig‘ida majburiy — PRODUCT ni olib tashlab bo‘lmaydi');
    const before = ruleDto(item);
    Object.assign(item, {
      scope,
      places,
      ...(body.title !== undefined ? { title: plain(str(body.title)) } : {}),
      ...(body.description !== undefined ? { description: optionalText(body.description) } : {}),
      updatedAt: new Date().toISOString(),
    });
    const view = ruleDto(item);
    writeAudit('ModerationList', item.id, 'moderation.adRule.update', user, { title: item.title, reason: plain(str(body.reason)), before, after: view });
    return ok(view);
  }),

  http.delete(`${API}/admin/moderation/ad-rules/:id`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied || !user) return denied;
    const id = String(params.id);
    if (!BIGINT_ID.test(id)) return idError();
    const body = await jsonBody(request);
    const errors = [...extra(Object.keys(body), ['reason']), ...reasonErrors(body)];
    if (errors.length) return rejected(errors);
    const item = store.checks.find((entry) => entry.id === id);
    if (!item) return ruleNotFound();
    if (item.code) return fail(409, 'CONFLICT', 'Tizim bandini o‘chirib bo‘lmaydi (BAD mahsulotda majburiy)');
    if (item.isDeleted) return fail(409, 'CONFLICT', 'Band allaqachon o‘chirilgan');
    item.isDeleted = true;
    item.updatedAt = new Date().toISOString();
    writeAudit('ModerationList', item.id, 'moderation.adRule.delete', user, { title: item.title, reason: plain(str(body.reason)) });
    return ok({ deleted: true });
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
    const ours = entityType === 'ModerationList' || entityType === 'BannedItem' || entityType === 'ModerationCheckItem' || (!entityType && action === 'lead.blacklist.release');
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
