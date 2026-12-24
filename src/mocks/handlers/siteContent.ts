import { delay, http, type HttpHandler } from 'msw';
import type { components } from '../../generated/api-types';
import type {
  CollectionProduct,
  DeletedContent,
  SiteBanner,
  SiteCollection,
  UploadedImage,
} from '../../features/siteContent/model/siteContentTypes';
import { productOnSite } from '../../features/siteContent/lib/siteContentRules';
import { db } from '../db';
import type { MockAdminProduct } from '../fixtures/adminProducts';
import { mockNow } from '../mockClock';
import { API, fail, ok } from '../utils';
import { currentMockUser } from './auth';

type Schemas = components['schemas'];

/**
 * Asosiy sayt kontenti (FE-55) — backend nusxasi:
 * - bannerlar — C6.9 `admin-content.controller.ts`, `banner.dto.ts`, `catalog-service/banner.service.ts` (dev 22a9115);
 * - to‘plamlar — BE-136 `admin-collections.controller.ts`, `collection.dto.ts`, `catalog-service/collection.service.ts`
 *   (dev 013fd77);
 * - ochiq yo‘llar — `GET /storefront/banners` (muddat filtri, 12 ta) va `GET /storefront/collections` (faqat faol, sotuvdagi
 *   mahsuloti bor, 10 × 12). Backenddagi 30 soniyalik to‘plam keshi mockda yo‘q — o‘zgarish darhol ko‘rinadi.
 * Tartib backenddagidek: rol (ADMIN, SUPERADMIN; boshqaga 403, tokensiz 401) → yo‘l ID si (to‘plamlarda
 * `ParseLeadIdPipe`) → tana (ValidationPipe: whitelist + forbidNonWhitelisted, class-validator xabarlari — dekoratorlar
 * teskari tartibda) → servis qoidalari (media manzili, muddat, chegaralar, 404).
 *
 * Cookie `mockSiteContent`: `error` — bannerlar ro‘yxati 500; `slow` — ro‘yxatlar javobsiz; `collections-missing` —
 * to‘plam yo‘llari yo‘q (BE-136 siz backend kabi 404 «Cannot GET …»); `upload-down` — fayl xizmati javob bermaydi
 * (lokal backend kabi 504).
 */
const BASE = `${API}/admin/content`;
const ADMIN_ROLES = ['ADMIN', 'SUPERADMIN'];
/** Backend `.env` `MINIO_PUBLIC_URL` + `MINIO_BUCKET` o‘rnida. */
export const MOCK_MEDIA = 'https://media.elchi.test/marketplace-media';
const PUBLIC_FOLDERS = ['products', 'banners'];
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const IMAGE_MAX = 5 * 1024 * 1024;
const MAX_BANNERS = 100;
const STOREFRONT_BANNERS = 12;
const MAX_COLLECTIONS = 50;
const MAX_COLLECTION_PRODUCTS = 50;
const STOREFRONT_COLLECTIONS = 10;
const STOREFRONT_COLLECTION_PRODUCTS = 12;
const SORT_MAX = 2147483647;
const BIGINT_MAX = BigInt('9223372036854775807');
const TIMEOUT_MESSAGE = 'Mikroservis belgilangan vaqtda javob bermadi';
const LINK_MESSAGE = "Havola '/' bilan boshlanuvchi sayt yo'li (masalan /katalog/telefon) yoki to'liq https:// manzil bo'lishi kerak";
/** `banner.dto.ts` `BANNER_LINK_PATTERN`. */
const LINK_PATTERN = /^(?:\/(?![/\\])(?!(?:api|storefront)(?:[/?#]|$))[^\s\\]*|https?:\/\/[^\s\\/?#]+[^\s\\]*)$/i;

type Cookies = Record<string, string>;
type Body = Record<string, unknown>;

interface MockBanner {
  id: string;
  title: string;
  imageUrl: string;
  linkUrl: string | null;
  sortOrder: number;
  isActive: boolean;
  startsAt: string | null;
  endsAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface MockCollection {
  id: string;
  title: string;
  sortOrder: number;
  isActive: boolean;
  productIds: string[];
  createdAt: string;
  updatedAt: string;
}

interface SiteState {
  banners: MockBanner[];
  collections: MockCollection[];
  nextBannerId: number;
  nextCollectionId: number;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const iso = (time: number) => new Date(time).toISOString();

/**
 * Namuna — birinchi so‘rovda, mock soatidan (e2e `setMockNow` dan keyin): 4 holatning hammasi bor (faol ×2,
 * rejalashtirilgan, muddati o‘tgan, o‘chirilgan) va uchta to‘plam (saytda ×2, sotuvdagi mahsulotsiz ×1).
 */
function seed(): SiteState {
  const now = mockNow();
  const banner = (id: string, title: string, file: string, linkUrl: string | null, sortOrder: number, extra: Partial<MockBanner> = {}): MockBanner => ({
    id, title, imageUrl: `${MOCK_MEDIA}/banners/${file}`, linkUrl, sortOrder, isActive: true, startsAt: null, endsAt: null,
    createdAt: iso(now - 20 * DAY + Number(id) * HOUR), updatedAt: iso(now - 2 * DAY + Number(id) * HOUR), ...extra,
  });
  const collection = (id: string, title: string, sortOrder: number, productIds: string[], isActive = true): MockCollection => ({
    id, title, sortOrder, isActive, productIds, createdAt: iso(now - 15 * DAY + Number(id) * HOUR), updatedAt: iso(now - DAY + Number(id) * HOUR),
  });
  return {
    banners: [
      banner('1', 'Simsiz quloqchinlar — yangi kolleksiya', '1734000000001-quloqchin.jpg', '/product/501', 1),
      banner('2', 'Oshxona uchun hammasi', '1734000000002-oshxona.jpg', '/katalog/oshxona', 2, { startsAt: iso(now - 5 * DAY), endsAt: iso(now + 10 * DAY) }),
      banner('3', 'Qishki sovg‘alar', '1734000000003-qish.jpg', '/katalog/sovgalar', 3, { startsAt: iso(now + 3 * DAY), endsAt: iso(now + 20 * DAY) }),
      banner('4', 'Kuzgi mavsum tovarlari', '1734000000004-kuz.jpg', null, 4, { startsAt: iso(now - 40 * DAY), endsAt: iso(now - 2 * DAY) }),
      banner('5', 'Aqlli soatlar', '1734000000005-soat.jpg', '/product/505', 5, { isActive: false }),
    ],
    collections: [
      collection('1', 'Oshxona uchun', 1, ['502', '503']),
      collection('2', 'Gadjetlar', 2, ['501', '505', '510']),
      collection('3', 'Go‘zallik', 3, ['509']),
    ],
    nextBannerId: 5,
    nextCollectionId: 3,
  };
}

let state: SiteState | null = null;

const site = (): SiteState => {
  state ??= seed();
  return state;
};

export function resetMockSiteContent(): void {
  state = null;
}

/** Test uchun: mock bazadagi bannerlar (sortOrder bo‘yicha). */
export function mockSiteBanners(): MockBanner[] {
  return ordered(site().banners).map((item) => ({ ...item }));
}

/** Test uchun: mock bazadagi to‘plamlar. */
export function mockSiteCollections(): MockCollection[] {
  return ordered(site().collections).map((item) => ({ ...item, productIds: [...item.productIds] }));
}

const ordered = <T extends { sortOrder: number; id: string }>(items: readonly T[]) =>
  [...items].sort((a, b) => a.sortOrder - b.sortOrder || Number(a.id) - Number(b.id));

// ───────────── qo‘riqlash va ssenariylar ─────────────

function guard(request: Request, cookies: Cookies): Response | null {
  const user = currentMockUser(request, cookies);
  if (!user) return fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan');
  if (!ADMIN_ROLES.includes(user.role)) return fail(403, 'FORBIDDEN', 'Bu amal uchun ruxsat yetarli emas');
  return null;
}

/** BE-136 siz backend: to‘plam yo‘llari umuman yo‘q (guard'dan oldin — Nest marshrutni topmaydi). */
function collectionsMissing(cookies: Cookies, request: Request): Response | null {
  if (cookies.mockSiteContent !== 'collections-missing') return null;
  return fail(404, 'NOT_FOUND', `Cannot ${request.method} ${new URL(request.url).pathname}`);
}

/** AllExceptionsFilter `validationField`: «property X …» → X; boshidagi nom («items.0.id …» → items.0.id). */
const fieldOf = (message: string) => message.match(/^property\s+(\S+)\s+/)?.[1] ?? message.match(/^([A-Za-z_$][\w$.]*)\s+/)?.[1] ?? '';

const invalid = (messages: string[]) => fail(400, 'VALIDATION_ERROR', messages, undefined, {
  details: messages.map((message) => ({ field: fieldOf(message), error: message })),
});

const badRequest = (message: string) => fail(400, 'VALIDATION_ERROR', message);
const notFound = (message: string) => fail(404, 'NOT_FOUND', message);

// ───────────── class-validator qoidalari (dekorator teskari tartibda) ─────────────

type Rule = (name: string, value: unknown) => string[];

const isInt = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value);
const isBigintId = (value: unknown): value is string => typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= BIGINT_MAX;
/** class-validator `isISO8601` (strict emas) — sana, ixtiyoriy vaqt va zona. */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const isDateString = (value: unknown) => typeof value === 'string' && ISO_DATE.test(value) && !Number.isNaN(Date.parse(value));

/** `@IsString() @MinLength(1) @MaxLength(max)`. */
const text = (max: number): Rule => (name, value) => [
  ...(typeof value === 'string' && value.length <= max ? [] : [`${name} must be shorter than or equal to ${max} characters`]),
  ...(typeof value === 'string' && value.length >= 1 ? [] : [`${name} must be longer than or equal to 1 characters`]),
  ...(typeof value === 'string' ? [] : [`${name} must be a string`]),
];

/** `@IsString() @IsNotEmpty() @MaxLength(max)`. */
const notEmptyText = (max: number): Rule => (name, value) => [
  ...(typeof value === 'string' && value.length <= max ? [] : [`${name} must be shorter than or equal to ${max} characters`]),
  ...(value === '' || value === null || value === undefined ? [`${name} should not be empty`] : []),
  ...(typeof value === 'string' ? [] : [`${name} must be a string`]),
];

/** `@ValidateIf(hasLink) @IsString() @MaxLength(1000) @Matches(BANNER_LINK_PATTERN)`. */
const link: Rule = (name, value) => (value === undefined || value === null || value === '' ? [] : [
  ...(typeof value === 'string' && LINK_PATTERN.test(value) ? [] : [LINK_MESSAGE]),
  ...(typeof value === 'string' && value.length <= 1000 ? [] : [`${name} must be shorter than or equal to 1000 characters`]),
  ...(typeof value === 'string' ? [] : [`${name} must be a string`]),
]);

/** `@IsInt() @Min(0) @Max(SORT_MAX)`. */
const sortOrder: Rule = (name, value) => [
  ...(typeof value === 'number' && value <= SORT_MAX ? [] : [`${name} must not be greater than ${SORT_MAX}`]),
  ...(typeof value === 'number' && value >= 0 ? [] : [`${name} must not be less than 0`]),
  ...(isInt(value) ? [] : [`${name} must be an integer number`]),
];

const boolean: Rule = (name, value) => (typeof value === 'boolean' ? [] : [`${name} must be a boolean value`]);
const dateString: Rule = (name, value) => (isDateString(value) ? [] : [`${name} must be a valid ISO 8601 date string`]);

/** `@IsArray() @ArrayMaxSize(50) @ArrayUnique() @IsLeadBigintId('productIds elementi', {each})`. */
const productIds: Rule = (name, value) => {
  const items = Array.isArray(value) ? value : [value];
  return [
    ...(items.every(isBigintId) ? [] : ['productIds elementi musbat son bo‘lishi kerak']),
    ...(Array.isArray(value) && new Set(value).size === value.length ? [] : ['Bir mahsulot ikki marta berilgan']),
    ...(Array.isArray(value) && value.length <= MAX_COLLECTION_PRODUCTS ? [] : [`${name} must contain no more than ${MAX_COLLECTION_PRODUCTS} elements`]),
    ...(Array.isArray(value) ? [] : [`${name} must be an array`]),
  ];
};

/** `@IsOptional()` — null va undefined tekshirilmaydi. */
const optional = (rule: Rule): Rule => (name, value) => (value === null || value === undefined ? [] : rule(name, value));
/** `@ValidateIf(isProvided)` — faqat undefined o‘tkazib yuboriladi, null tekshiriladi. */
const provided = (rule: Rule): Rule => (name, value) => (value === undefined ? [] : rule(name, value));

/** `ReorderBannersDto` / `ReorderCollectionsDto`: `@IsArray @ArrayMinSize(1) @ArrayMaxSize(max) @ValidateNested`. */
const reorderItems = (max: number): Rule => (name, value) => {
  const nested = Array.isArray(value) ? value.flatMap((item, index) => {
    const path = `${name}.${index}`;
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return [`${path} nested property ${name} must be either object or array`];
    const record = item as Body;
    return [
      ...Object.keys(record).filter((key) => key !== 'id' && key !== 'sortOrder').map((key) => `${path}.property ${key} should not exist`),
      ...(typeof record.id === 'string' && /^[1-9]\d{0,18}$/.test(record.id) ? [] : [`${path}.id musbat son bo'lishi kerak`]),
      ...sortOrder('sortOrder', record.sortOrder).map((message) => `${path}.${message}`),
    ];
  }) : [];
  return [
    ...(Array.isArray(value) && value.length <= max ? [] : [`${name} must contain no more than ${max} elements`]),
    ...(Array.isArray(value) && value.length >= 1 ? [] : [`${name} must contain at least 1 elements`]),
    ...(Array.isArray(value) ? [] : [`${name} must be an array`]),
    ...nested,
  ];
};

/** `toPlainText` (BE-57): bo‘shliq va boshqaruv belgilari — bitta probel, yo‘nalish belgilari olib tashlanadi, qirqiladi. */
// eslint-disable-next-line no-control-regex
const plainText = (value: unknown) => (typeof value === 'string' ? value.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, ' ').trim() : value);

function validate(body: unknown, schema: Record<string, Rule>, transform: Record<string, (value: unknown) => unknown> = {}): { body: Body; errors: string[] } {
  const record: Body = typeof body === 'object' && body !== null && !Array.isArray(body) ? { ...(body as Body) } : {};
  for (const [key, fn] of Object.entries(transform)) if (key in record) record[key] = fn(record[key]);
  const errors = Object.keys(record).filter((key) => !(key in schema)).map((key) => `property ${key} should not exist`);
  for (const [key, rule] of Object.entries(schema)) errors.push(...rule(key, record[key]));
  return { body: record, errors };
}

const BANNER_CREATE = {
  title: text(255), imageUrl: text(1000), linkUrl: link, sortOrder: optional(sortOrder), isActive: optional(boolean),
  startsAt: optional(dateString), endsAt: optional(dateString),
};
const BANNER_UPDATE = {
  title: provided(text(255)), imageUrl: provided(text(1000)), linkUrl: link, sortOrder: provided(sortOrder), isActive: provided(boolean),
  startsAt: optional(dateString), endsAt: optional(dateString),
};
const BANNER_ORDER = { items: reorderItems(MAX_BANNERS) };
const COLLECTION_CREATE = { title: notEmptyText(120), productIds: optional(productIds), sortOrder: optional(sortOrder), isActive: optional(boolean) };
const COLLECTION_UPDATE = { title: provided(notEmptyText(120)), productIds: provided(productIds), sortOrder: provided(sortOrder), isActive: provided(boolean) };
const COLLECTION_ORDER = { items: reorderItems(MAX_COLLECTIONS) };

async function readBody(request: Request): Promise<unknown> {
  return request.json().catch(() => ({}));
}

// ───────────── servis qoidalari ─────────────

/** `BannerService.requiredText`. */
function required(value: unknown, label: string): string | Response {
  const textValue = typeof value === 'string' ? value.trim() : '';
  return textValue || badRequest(`${label} bo‘sh bo‘lmasligi kerak`);
}

/** `BannerService.mediaUrl`: faqat platforma media omborining ochiq papkalari. */
function mediaUrl(value: unknown): string | Response {
  const raw = required(value, 'Rasm manzili');
  if (typeof raw !== 'string') return raw;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return badRequest('Rasm manzili noto‘g‘ri');
  }
  const root = new URL(`${MOCK_MEDIA}/`);
  const inPublicFolder = PUBLIC_FOLDERS.some((folder) => url.pathname.startsWith(`${root.pathname}${folder}/`));
  if (url.origin !== root.origin || !inPublicFolder || url.search || url.hash) {
    return badRequest('Rasm admin paneldagi "Rasm yuklash" orqali yuklangan bo‘lishi kerak');
  }
  return url.toString();
}

function linkOf(value: unknown): string | null | Response {
  const href = typeof value === 'string' ? value.trim() : '';
  if (!href) return null;
  return LINK_PATTERN.test(href) ? href : badRequest('Havola noto‘g‘ri');
}

function dateOf(value: unknown): string | null | Response {
  if (value === undefined || value === null || value === '') return null;
  const time = typeof value === 'string' ? Date.parse(value) : Number.NaN;
  return Number.isNaN(time) ? badRequest('Sana formati noto‘g‘ri') : new Date(time).toISOString();
}

function periodError(startsAt: string | null, endsAt: string | null): Response | null {
  return startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt)
    ? badRequest('Tugash vaqti boshlanish vaqtidan keyin bo‘lishi kerak')
    : null;
}

const isResponse = (value: unknown): value is Response => value instanceof Response;

function visible(banner: MockBanner, now: number): boolean {
  if (!banner.isActive) return false;
  if (banner.startsAt && Date.parse(banner.startsAt) > now) return false;
  if (banner.endsAt && Date.parse(banner.endsAt) <= now) return false;
  return true;
}

const bannerView = (banner: MockBanner, now = mockNow()): SiteBanner => ({ ...banner, isVisible: visible(banner, now) });
const bannerList = () => {
  const now = mockNow();
  return ordered(site().banners).map((item) => bannerView(item, now));
};

const productOf = (id: string): MockAdminProduct | undefined => db.adminProducts.find((item) => item.id === id);

function collectionProduct(product: MockAdminProduct): CollectionProduct {
  return { id: product.id, name: product.name, imageUrl: product.images[0] ?? null, onSite: productOnSite(product) };
}

function collectionView(collection: MockCollection): SiteCollection {
  const products = collection.productIds.flatMap((id) => {
    const product = productOf(id);
    return product ? [collectionProduct(product)] : [];
  });
  return {
    id: collection.id, title: collection.title, sortOrder: collection.sortOrder, isActive: collection.isActive, products,
    isVisible: collection.isActive && products.some((item) => item.onSite), createdAt: collection.createdAt, updatedAt: collection.updatedAt,
  };
}

const collectionList = () => ordered(site().collections).map(collectionView);

/** `toStorefrontProduct`: ochiq DTO — bazaviy narx, sotuvchi haqi va qoldiq soni yo‘q. */
function storefrontProduct(product: MockAdminProduct): Schemas['StorefrontProductDto'] {
  const category = db.categories.find((item) => item.id === product.categoryId);
  return {
    id: product.id, name: product.name, subtitle: product.subtitle ?? null, description: product.description, images: product.images, videoUrl: null,
    category: category ? { id: category.id, name: category.name } : null,
    attributes: Object.entries(product.attributes).map(([name, value]) => ({ name, value: String(value) })),
    isBad: product.isBad, price: product.approvedPrice ?? 0, deliveryToCenter: 25_000, deliveryToAddress: 35_000,
    inStock: product.stock ? product.stock.available > 0 : null,
  };
}

/** `replaceItems`: yo‘q mahsulot — 400, hech narsa saqlanmaydi. */
function missingProducts(ids: readonly string[]): Response | null {
  const missing = ids.filter((id) => !productOf(id));
  return missing.length ? badRequest(`Mahsulot topilmadi: ${missing.slice(0, 10).join(', ')}`) : null;
}

const stamp = () => iso(mockNow());

export const siteContentHandlers: HttpHandler[] = [
  // ───────────── ochiq yo‘llar (sayt) ─────────────
  http.get(`${API}/storefront/banners`, () => {
    const now = mockNow();
    const rows = ordered(site().banners).filter((item) => visible(item, now)).slice(0, STOREFRONT_BANNERS);
    const dto: Schemas['StorefrontBannerDto'][] = rows.map(({ id, title, imageUrl, linkUrl, sortOrder: order }) => ({ id, title, imageUrl, linkUrl, sortOrder: order }));
    return ok(dto);
  }),

  http.get(`${API}/storefront/collections`, ({ request, cookies }) => {
    const missing = collectionsMissing(cookies, request);
    if (missing) return missing;
    const dto: Schemas['StorefrontCollectionDto'][] = ordered(site().collections).filter((item) => item.isActive).map((item) => {
      const onSite = item.productIds.map(productOf).filter((product): product is MockAdminProduct => !!product && productOnSite(product));
      return { id: item.id, title: item.title, products: onSite.slice(0, STOREFRONT_COLLECTION_PRODUCTS).map(storefrontProduct), total: onSite.length };
    }).filter((item) => item.total > 0).slice(0, STOREFRONT_COLLECTIONS);
    return ok(dto);
  }),

  // ───────────── bannerlar (C6.9) ─────────────
  http.get(`${BASE}/banners`, async ({ request, cookies }) => {
    const denied = guard(request, cookies);
    if (denied) return denied;
    if (cookies.mockSiteContent === 'slow') await delay('infinite');
    if (cookies.mockSiteContent === 'error') return fail(500, 'INTERNAL_ERROR', 'Ichki xato');
    return ok(bannerList());
  }),

  // Multer: `file` maydoni, JPEG/PNG/WEBP, 5 MB (`limits.fileSize` — 413 «File too large»).
  http.post(`${BASE}/banners/image`, async ({ request, cookies }) => {
    const denied = guard(request, cookies);
    if (denied) return denied;
    const form = await request.formData().catch(() => null);
    const file = form?.get('file');
    if (file instanceof File) {
      if (!IMAGE_TYPES.includes(file.type)) return badRequest('Faqat JPEG, PNG va WEBP formatlari ruxsat etilgan');
      if (file.size > IMAGE_MAX) return fail(413, 'PAYLOAD_TOO_LARGE', 'File too large');
    } else {
      return badRequest('Fayl yuborilmadi');
    }
    if (cookies.mockSiteContent === 'upload-down') return fail(504, 'INTERNAL_ERROR', TIMEOUT_MESSAGE);
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const objectName = `banners/${mockNow()}-${crypto.randomUUID()}.${ext}`;
    const uploaded: UploadedImage = { objectName, bucket: 'marketplace-media', url: `${MOCK_MEDIA}/${objectName}`, mimeType: file.type, size: file.size };
    return ok(uploaded, 201);
  }),

  http.post(`${BASE}/banners`, async ({ request, cookies }) => {
    const denied = guard(request, cookies);
    if (denied) return denied;
    const { body, errors } = validate(await readBody(request), BANNER_CREATE);
    if (errors.length) return invalid(errors);
    const title = required(body.title, 'Sarlavha');
    if (isResponse(title)) return title;
    const imageUrl = mediaUrl(body.imageUrl);
    if (isResponse(imageUrl)) return imageUrl;
    const linkUrl = linkOf(body.linkUrl);
    if (isResponse(linkUrl)) return linkUrl;
    const startsAt = dateOf(body.startsAt);
    if (isResponse(startsAt)) return startsAt;
    const endsAt = dateOf(body.endsAt);
    if (isResponse(endsAt)) return endsAt;
    const period = periodError(startsAt, endsAt);
    if (period) return period;
    const current = site();
    if (current.banners.length >= MAX_BANNERS) return badRequest(`Bannerlar soni ${MAX_BANNERS} tadan oshmasligi kerak — keraksizlarini o‘chiring`);
    current.nextBannerId += 1;
    const banner: MockBanner = {
      id: String(current.nextBannerId), title, imageUrl, linkUrl, sortOrder: isInt(body.sortOrder) ? body.sortOrder : 0,
      isActive: typeof body.isActive === 'boolean' ? body.isActive : true, startsAt, endsAt, createdAt: stamp(), updatedAt: stamp(),
    };
    current.banners.push(banner);
    return ok(bannerView(banner), 201);
  }),

  // `:id` dan oldin — aks holda «order» yo‘l ID si bo‘lib qolardi.
  http.patch(`${BASE}/banners/order`, async ({ request, cookies }) => {
    const denied = guard(request, cookies);
    if (denied) return denied;
    const { body, errors } = validate(await readBody(request), BANNER_ORDER);
    if (errors.length) return invalid(errors);
    const items = body.items as Array<{ id: string; sortOrder: number }>;
    const ids = items.map((item) => item.id);
    if (new Set(ids).size !== ids.length) return badRequest('Bir banner ikki marta berilgan');
    const current = site();
    const found = ids.map((id) => current.banners.find((item) => item.id === id));
    if (!ids.every(isBigintId) || found.some((item) => !item)) return notFound('Bannerlardan biri topilmadi');
    items.forEach((item, index) => {
      const banner = found[index];
      if (banner) banner.sortOrder = item.sortOrder;
    });
    return ok(bannerList());
  }),

  http.patch(`${BASE}/banners/:id`, async ({ request, cookies, params }) => {
    const denied = guard(request, cookies);
    if (denied) return denied;
    const { body, errors } = validate(await readBody(request), BANNER_UPDATE);
    if (errors.length) return invalid(errors);
    const patch: Partial<MockBanner> = {};
    if (body.title != null) {
      const title = required(body.title, 'Sarlavha');
      if (isResponse(title)) return title;
      patch.title = title;
    }
    if (body.imageUrl != null) {
      const imageUrl = mediaUrl(body.imageUrl);
      if (isResponse(imageUrl)) return imageUrl;
      patch.imageUrl = imageUrl;
    }
    if (body.linkUrl !== undefined) {
      const linkUrl = linkOf(body.linkUrl);
      if (isResponse(linkUrl)) return linkUrl;
      patch.linkUrl = linkUrl;
    }
    if (isInt(body.sortOrder)) patch.sortOrder = body.sortOrder;
    if (typeof body.isActive === 'boolean') patch.isActive = body.isActive;
    for (const key of ['startsAt', 'endsAt'] as const) {
      if (body[key] === undefined) continue;
      const value = dateOf(body[key]);
      if (isResponse(value)) return value;
      patch[key] = value;
    }
    const id = String(params.id);
    const banner = isBigintId(id) ? site().banners.find((item) => item.id === id) : undefined;
    if (!banner) return notFound('Banner topilmadi');
    const period = periodError(patch.startsAt !== undefined ? patch.startsAt : banner.startsAt, patch.endsAt !== undefined ? patch.endsAt : banner.endsAt);
    if (period) return period;
    if (Object.keys(patch).length) Object.assign(banner, patch, { updatedAt: stamp() });
    return ok(bannerView(banner));
  }),

  http.delete(`${BASE}/banners/:id`, ({ request, cookies, params }) => {
    const denied = guard(request, cookies);
    if (denied) return denied;
    const id = String(params.id);
    const current = site();
    const index = isBigintId(id) ? current.banners.findIndex((item) => item.id === id) : -1;
    if (index < 0) return notFound('Banner topilmadi');
    current.banners.splice(index, 1);
    const result: DeletedContent = { id, deleted: true };
    return ok(result);
  }),

  // ───────────── to‘plamlar (BE-136) ─────────────
  http.get(`${BASE}/collections`, async ({ request, cookies }) => {
    const missing = collectionsMissing(cookies, request);
    if (missing) return missing;
    const denied = guard(request, cookies);
    if (denied) return denied;
    if (cookies.mockSiteContent === 'slow') await delay('infinite');
    return ok(collectionList());
  }),

  http.post(`${BASE}/collections`, async ({ request, cookies }) => {
    const missing = collectionsMissing(cookies, request);
    if (missing) return missing;
    const denied = guard(request, cookies);
    if (denied) return denied;
    const { body, errors } = validate(await readBody(request), COLLECTION_CREATE, { title: plainText });
    if (errors.length) return invalid(errors);
    const current = site();
    if (current.collections.length >= MAX_COLLECTIONS) {
      return badRequest(`To‘plamlar soni ${MAX_COLLECTIONS} tadan oshmasligi kerak — keraksizlarini o‘chiring`);
    }
    const ids = Array.isArray(body.productIds) ? (body.productIds as string[]) : [];
    const absent = missingProducts(ids);
    if (absent) return absent;
    current.nextCollectionId += 1;
    const collection: MockCollection = {
      id: String(current.nextCollectionId), title: String(body.title), sortOrder: isInt(body.sortOrder) ? body.sortOrder : 0,
      isActive: typeof body.isActive === 'boolean' ? body.isActive : true, productIds: [...ids], createdAt: stamp(), updatedAt: stamp(),
    };
    current.collections.push(collection);
    return ok(collectionView(collection), 201);
  }),

  http.patch(`${BASE}/collections/order`, async ({ request, cookies }) => {
    const missing = collectionsMissing(cookies, request);
    if (missing) return missing;
    const denied = guard(request, cookies);
    if (denied) return denied;
    const { body, errors } = validate(await readBody(request), COLLECTION_ORDER);
    if (errors.length) return invalid(errors);
    const items = body.items as Array<{ id: string; sortOrder: number }>;
    const ids = items.map((item) => item.id);
    if (new Set(ids).size !== ids.length) return badRequest('Bir to‘plam ikki marta berilgan');
    const current = site();
    const found = ids.map((id) => current.collections.find((item) => item.id === id));
    if (!ids.every(isBigintId) || found.some((item) => !item)) return notFound('To‘plamlardan biri topilmadi');
    items.forEach((item, index) => {
      const collection = found[index];
      if (collection) collection.sortOrder = item.sortOrder;
    });
    return ok(collectionList());
  }),

  http.patch(`${BASE}/collections/:id`, async ({ request, cookies, params }) => {
    const missing = collectionsMissing(cookies, request);
    if (missing) return missing;
    const denied = guard(request, cookies);
    if (denied) return denied;
    const id = String(params.id);
    if (!isBigintId(id)) return badRequest('id musbat son bo‘lishi kerak');
    const { body, errors } = validate(await readBody(request), COLLECTION_UPDATE, { title: plainText });
    if (errors.length) return invalid(errors);
    const collection = site().collections.find((item) => item.id === id);
    if (!collection) return notFound('To‘plam topilmadi');
    if (Array.isArray(body.productIds)) {
      const absent = missingProducts(body.productIds as string[]);
      if (absent) return absent;
      collection.productIds = [...(body.productIds as string[])];
    }
    if (typeof body.title === 'string') collection.title = body.title;
    if (isInt(body.sortOrder)) collection.sortOrder = body.sortOrder;
    if (typeof body.isActive === 'boolean') collection.isActive = body.isActive;
    collection.updatedAt = stamp();
    return ok(collectionView(collection));
  }),

  http.delete(`${BASE}/collections/:id`, ({ request, cookies, params }) => {
    const missing = collectionsMissing(cookies, request);
    if (missing) return missing;
    const denied = guard(request, cookies);
    if (denied) return denied;
    const id = String(params.id);
    if (!isBigintId(id)) return badRequest('id musbat son bo‘lishi kerak');
    const current = site();
    const index = current.collections.findIndex((item) => item.id === id);
    if (index < 0) return notFound('To‘plam topilmadi');
    current.collections.splice(index, 1);
    const result: DeletedContent = { id, deleted: true };
    return ok(result);
  }),
];
