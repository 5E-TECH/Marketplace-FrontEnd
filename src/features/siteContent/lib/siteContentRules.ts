import { tashkentDate } from '../../../shared/lib/tashkentTime';
import {
  SITE_CONTENT_LIMITS,
  type BannerStatus,
  type CollectionProduct,
  type CollectionStatus,
  type CreateBannerBody,
  type CreateCollectionBody,
  type ReorderItem,
  type SiteBanner,
  type SiteCollection,
  type UpdateBannerBody,
  type UpdateCollectionBody,
} from '../model/siteContentTypes';

/**
 * «Sayt kontenti» (FE-55) qoidalari: banner holati davr bo‘yicha (backend `BannerService.visible` bilan bir xil),
 * TZ 7–8 taqiqlari (taymer va chegirma va’dasi — content-spec 0.4), havola qoidasi (`BANNER_LINK_PATTERN`), Toshkent
 * vaqtidagi davr maydonlari, tartiblash va to‘plam formasi. Sahifa va mock shu funksiyalardan foydalanadi.
 */

const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;
const MINUTE = 60_000;

// ───────────── Holat ─────────────

type Period = Pick<SiteBanner, 'isActive' | 'startsAt' | 'endsAt'>;

const timeOf = (value: string | null): number | null => {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
};

/**
 * Banner holati `now` vaqtida. Backend `visible()` bilan bir xil chegaralar: boshlanish `startsAt <= now` (shu daqiqadan
 * saytda), tugash `endsAt <= now` (shu daqiqadan saytda yo‘q). O‘chirilgan banner — davridan qat’i nazar «O‘chirilgan».
 */
export function bannerStatus(banner: Period, now: number): BannerStatus {
  if (!banner.isActive) return 'OFF';
  const starts = timeOf(banner.startsAt);
  const ends = timeOf(banner.endsAt);
  if (starts !== null && starts > now) return 'SCHEDULED';
  if (ends !== null && ends <= now) return 'EXPIRED';
  return 'ACTIVE';
}

export type BannerFilter = BannerStatus | 'ALL';

export function bannerCounts(banners: readonly SiteBanner[], now: number): Record<BannerFilter, number> {
  const counts: Record<BannerFilter, number> = { ALL: banners.length, ACTIVE: 0, SCHEDULED: 0, EXPIRED: 0, OFF: 0 };
  banners.forEach((banner) => { counts[bannerStatus(banner, now)] += 1; });
  return counts;
}

/**
 * Saytga sig‘magan faol bannerlar: storefront `sortOrder`, keyin `id` bo‘yicha eng yuqoridagi 12 tasini oladi
 * (`STOREFRONT_BANNER_LIMIT`). Qolganlari «Faol», lekin hozir saytda ko‘rinmaydi — ro‘yxatda izoh bilan.
 */
export function bannersOverLimit(banners: readonly SiteBanner[], now: number): Set<string> {
  const active = banners
    .filter((banner) => bannerStatus(banner, now) === 'ACTIVE')
    .sort((a, b) => a.sortOrder - b.sortOrder || compareIds(a.id, b.id));
  return new Set(active.slice(SITE_CONTENT_LIMITS.storefrontBanners).map((banner) => banner.id));
}

/** To‘plam holati: server `isVisible` (faol va kamida bitta mahsuloti sotuvda) — saytda; faol, lekin bo‘sh — «Saytda chiqmaydi». */
export function collectionStatus(collection: Pick<SiteCollection, 'isActive' | 'isVisible'>): CollectionStatus {
  if (!collection.isActive) return 'OFF';
  return collection.isVisible ? 'VISIBLE' : 'EMPTY';
}

/** Saytda 10 ta to‘plam chiqadi (`STOREFRONT_COLLECTION_LIMIT`) — undan keyingi ko‘rinadiganlar. */
export function collectionsOverLimit(collections: readonly SiteCollection[]): Set<string> {
  const visible = collections
    .filter((collection) => collection.isVisible)
    .sort((a, b) => a.sortOrder - b.sortOrder || compareIds(a.id, b.id));
  return new Set(visible.slice(SITE_CONTENT_LIMITS.storefrontCollections).map((collection) => collection.id));
}

/** bigint ID lar satrda: uzunroq — kattaroq. */
function compareIds(a: string, b: string): number {
  return a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);
}

// ───────────── TZ 7–8 taqiqlari ─────────────

export type ForbiddenKind = 'DISCOUNT' | 'URGENCY';

/**
 * content-spec 0.4 va TZ 7: «Chegirma −50%», eski narx, «faqat bugun» taymeri, «N kishi ko‘ryapti», «N dona qoldi» —
 * soxta chegirma va shoshiltirish aldovli reklama hisoblanadi. Matn uch tilda tekshiriladi (admin rus yoki ingliz
 * tilida ham yozishi mumkin). Rasm ichidagi yozuvni tekshirib bo‘lmaydi — formada alohida eslatma.
 */
const FORBIDDEN: ReadonlyArray<{ kind: ForbiddenKind; pattern: RegExp }> = [
  // Chegirma va’dasi: foiz (1–99; «100% paxta» — tarkib, chegirma emas), «−50», chegirma so‘zlari, eski narx.
  { kind: 'DISCOUNT', pattern: /(?<![\d.,])(?!100\s*%)\d{1,3}(?:[.,]\d+)?\s*%|%\s*\d/u },
  { kind: 'DISCOUNT', pattern: /(?:^|[\s(«"])[−–-]\d/u },
  { kind: 'DISCOUNT', pattern: /chegirma|чегирма|arzonlashtir|arzonlashuv|eski narx|скидк|распродаж|уценк|старая цена|discount|\bsale\b|old price|\bpromo ?price\b/u },
  // Taymer va shoshiltirish.
  { kind: 'URGENCY', pattern: /\d{1,2}\s*:\s*\d{2}\s*:\s*\d{2}/u },
  { kind: 'URGENCY', pattern: /taymer|faqat bugun|faqatgina bugun|bugungina|faqat shu kun|bugun tugaydi|oxirgi kun|oxirgi imkoniyat|shoshiling|shoshil|ulgurib qoling|ulguring|qolmay turib/u },
  { kind: 'URGENCY', pattern: /\d+\s*(?:soat|kun|daqiqa|minut|dona|ta)\s+qoldi|qoldi\s*:?\s*\d|\d+\s*(?:kishi|odam)\s+(?:ko'ryapti|ko'rmoqda|sotib ol)/u },
  { kind: 'URGENCY', pattern: /таймер|только сегодня|последний день|успей|спеши|осталось|смотрят сейчас/u },
  { kind: 'URGENCY', pattern: /\btimer\b|countdown|only today|today only|last day|hurry|ends in|\bleft in stock\b|\bpeople (?:are )?(?:viewing|watching)\b/u },
];

const normalizeText = (value: string) => value
  .toLocaleLowerCase('uz')
  .replace(/[‘’ʻʼ`´]/gu, "'")
  .replace(/\s+/gu, ' ');

/** Taqiqlangan bo‘lak: turi va matndagi asl ko‘rinishi (xabarda «Topildi: «50%»»). */
export function forbiddenBannerText(value: string): { kind: ForbiddenKind; match: string } | null {
  const text = normalizeText(value);
  for (const rule of FORBIDDEN) {
    const found = rule.pattern.exec(text);
    if (found) return { kind: rule.kind, match: found[0].trim().replace(/^[\s(«"]+/u, '') };
  }
  return null;
}

// ───────────── Havola ─────────────

/**
 * Backend `BANNER_LINK_PATTERN` (`banner.dto.ts`) nusxasi: sayt ichidagi yo‘l (`/katalog/telefon`) yoki to‘liq http(s)
 * manzil. `//host`, `/\host`, teskari slash, bo‘sh joy, `/api/…`, `/storefront/…` va sxemasiz qiymat rad etiladi.
 */
export const BANNER_LINK_PATTERN =
  /^(?:\/(?![/\\])(?!(?:api|storefront)(?:[/?#]|$))[^\s\\]*|https?:\/\/[^\s\\/?#]+[^\s\\]*)$/i;

// ───────────── Davr (Toshkent vaqti) ─────────────

/** ISO → `datetime-local` qiymati Toshkent vaqtida («2026-12-24T09:00»); brauzer vaqt zonasiga bog‘liq emas. */
export function toTashkentInput(iso: string | null): string {
  const time = timeOf(iso);
  if (time === null) return '';
  return new Date(time + TASHKENT_OFFSET_MS).toISOString().slice(0, 16);
}

const INPUT_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** `datetime-local` (Toshkent) → ISO; bo‘sh — `null`; noto‘g‘ri — `undefined`. */
export function fromTashkentInput(value: string): string | null | undefined {
  const text = value.trim();
  if (!text) return null;
  const match = INPUT_PATTERN.exec(text);
  if (!match) return undefined;
  const [, year, month, day, hour, minute] = match.map(Number);
  const utc = Date.UTC(year, month - 1, day, hour, minute) - TASHKENT_OFFSET_MS;
  // 31.02 kabi sanalar Date.UTC da keyingi oyga o‘tadi — qaytarib solishtiriladi.
  if (toTashkentInput(new Date(utc).toISOString()) !== text) return undefined;
  return new Date(utc).toISOString();
}

/** Ikki vaqt bir daqiqada (forma soniyani ko‘rsatmaydi — tegilmagan davr o‘zgargan deb yuborilmasin). */
const sameMinute = (a: string | null, b: string | null) => {
  const left = timeOf(a);
  const right = timeOf(b);
  if (left === null || right === null) return left === right;
  return Math.floor(left / MINUTE) === Math.floor(right / MINUTE);
};

// ───────────── Banner formasi ─────────────

export interface BannerForm {
  title: string;
  imageUrl: string;
  linkUrl: string;
  /** `datetime-local`, Toshkent vaqti; bo‘sh — darhol. */
  startsAt: string;
  /** `datetime-local`, Toshkent vaqti; bo‘sh — muddatsiz. */
  endsAt: string;
  isActive: boolean;
}

export type FieldError =
  | { code: 'required' | 'tooLong' | 'invalid' | 'beforeStart' }
  | { code: 'forbidden'; kind: ForbiddenKind; match: string };

export type BannerFormErrors = Partial<Record<'title' | 'imageUrl' | 'linkUrl' | 'startsAt' | 'endsAt', FieldError>>;

export function bannerFormOf(banner?: SiteBanner): BannerForm {
  return {
    title: banner?.title ?? '',
    imageUrl: banner?.imageUrl ?? '',
    linkUrl: banner?.linkUrl ?? '',
    startsAt: toTashkentInput(banner?.startsAt ?? null),
    endsAt: toTashkentInput(banner?.endsAt ?? null),
    isActive: banner?.isActive ?? true,
  };
}

/** Forma xatolari: backend DTO qoidalari (bo‘sh emas, 255 / 1000 belgi, havola, davr) + TZ 7–8 taqiqlari. */
export function bannerFormErrors(form: BannerForm): BannerFormErrors {
  const errors: BannerFormErrors = {};
  const title = form.title.trim();
  if (!title) errors.title = { code: 'required' };
  else if (title.length > SITE_CONTENT_LIMITS.bannerTitle) errors.title = { code: 'tooLong' };
  else {
    const forbidden = forbiddenBannerText(title);
    if (forbidden) errors.title = { code: 'forbidden', ...forbidden };
  }
  if (!form.imageUrl.trim()) errors.imageUrl = { code: 'required' };
  const link = form.linkUrl.trim();
  if (link.length > SITE_CONTENT_LIMITS.bannerLink) errors.linkUrl = { code: 'tooLong' };
  else if (link && !BANNER_LINK_PATTERN.test(link)) errors.linkUrl = { code: 'invalid' };
  const starts = fromTashkentInput(form.startsAt);
  const ends = fromTashkentInput(form.endsAt);
  if (starts === undefined) errors.startsAt = { code: 'invalid' };
  if (ends === undefined) errors.endsAt = { code: 'invalid' };
  else if (starts && ends && Date.parse(ends) <= Date.parse(starts)) errors.endsAt = { code: 'beforeStart' };
  return errors;
}

/** Formadagi davr bo‘yicha saqlangandan keyingi holat (oynada oldindan ko‘rsatiladi). */
export function bannerFormStatus(form: BannerForm, now: number): BannerStatus | null {
  const startsAt = fromTashkentInput(form.startsAt);
  const endsAt = fromTashkentInput(form.endsAt);
  if (startsAt === undefined || endsAt === undefined) return null;
  return bannerStatus({ isActive: form.isActive, startsAt, endsAt }, now);
}

/** Yangi banner ro‘yxat oxiriga qo‘shiladi (`sortOrder` — eng kattasidan keyingi). */
export function nextSortOrder(items: readonly { sortOrder: number }[]): number {
  const max = items.reduce((top, item) => Math.max(top, item.sortOrder), -1);
  return Math.min(max + 1, SITE_CONTENT_LIMITS.sortOrderMax);
}

export function createBannerBody(form: BannerForm, sortOrder: number): CreateBannerBody {
  return {
    title: form.title.trim(),
    imageUrl: form.imageUrl.trim(),
    linkUrl: form.linkUrl.trim() || null,
    sortOrder,
    isActive: form.isActive,
    startsAt: fromTashkentInput(form.startsAt) ?? null,
    endsAt: fromTashkentInput(form.endsAt) ?? null,
  };
}

/** Faqat o‘zgargan maydonlar (`UpdateBannerDto`); bo‘sh obyekt — hech narsa o‘zgarmagan. */
export function updateBannerBody(banner: SiteBanner, form: BannerForm): UpdateBannerBody {
  const body: UpdateBannerBody = {};
  const title = form.title.trim();
  if (title !== banner.title) body.title = title;
  const imageUrl = form.imageUrl.trim();
  if (imageUrl !== banner.imageUrl) body.imageUrl = imageUrl;
  const linkUrl = form.linkUrl.trim() || null;
  if (linkUrl !== banner.linkUrl) body.linkUrl = linkUrl;
  if (form.isActive !== banner.isActive) body.isActive = form.isActive;
  const startsAt = fromTashkentInput(form.startsAt) ?? null;
  if (!sameMinute(startsAt, banner.startsAt)) body.startsAt = startsAt;
  const endsAt = fromTashkentInput(form.endsAt) ?? null;
  if (!sameMinute(endsAt, banner.endsAt)) body.endsAt = endsAt;
  return body;
}

/** «Darhol» tugmasi: hozirgi daqiqa (Toshkent) — `datetime-local` qiymati. */
export function nowInput(now: number): string {
  return toTashkentInput(new Date(Math.floor(now / MINUTE) * MINUTE).toISOString());
}

/** Davr matni ro‘yxat uchun: «24.12.2026, 09:00 — 31.12.2026, 23:59». */
export function periodDays(iso: string | null): string | null {
  const time = timeOf(iso);
  if (time === null) return null;
  const [year, month, day] = tashkentDate(time).split('-');
  const clock = new Date(time + TASHKENT_OFFSET_MS).toISOString().slice(11, 16);
  return `${day}.${month}.${year}, ${clock}`;
}

// ───────────── Tartib ─────────────

/**
 * Yuqoriga / pastga: butun ro‘yxat yangi `sortOrder` bilan (`PATCH …/order` shuni kutadi — biri topilmasa hech biri
 * saqlanmaydi). Siljitib bo‘lmasa (birinchisi yuqoriga) — `null`.
 */
export function moveItem<T extends { id: string }>(items: readonly T[], id: string, delta: -1 | 1): ReorderItem[] | null {
  const index = items.findIndex((item) => item.id === id);
  const target = index + delta;
  if (index < 0 || target < 0 || target >= items.length) return null;
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return next.map((item, position) => ({ id: item.id, sortOrder: position + 1 }));
}

// ───────────── To‘plam formasi ─────────────

export interface CollectionForm {
  title: string;
  products: CollectionProduct[];
  isActive: boolean;
}

export type CollectionFormErrors = Partial<Record<'title' | 'products', FieldError>>;

export function collectionFormOf(collection?: SiteCollection): CollectionForm {
  return {
    title: collection?.title ?? '',
    products: collection ? [...collection.products] : [],
    isActive: collection?.isActive ?? true,
  };
}

/** `CreateCollectionDto`: nomi bo‘sh emas, 120 gacha; 50 tagacha mahsulot, takrorsiz. */
export function collectionFormErrors(form: CollectionForm): CollectionFormErrors {
  const errors: CollectionFormErrors = {};
  const title = form.title.trim();
  if (!title) errors.title = { code: 'required' };
  else if (title.length > SITE_CONTENT_LIMITS.collectionTitle) errors.title = { code: 'tooLong' };
  else {
    const forbidden = forbiddenBannerText(title);
    if (forbidden) errors.title = { code: 'forbidden', ...forbidden };
  }
  if (form.products.length > SITE_CONTENT_LIMITS.collectionProducts) errors.products = { code: 'tooLong' };
  return errors;
}

/**
 * Qidiruvda tanlangan mahsulot saytda chiqadimi — backend `isOnSite` (`catalog-offer.service.ts`: `cpaEnabled`, holat
 * `ACTIVE`, bloklanmagan, narxi tasdiqlangan; optovik do‘koni faol). Do‘kon holati ro‘yxatda yo‘q — saqlangandan keyin
 * server bergan `onSite` asosiy.
 */
export function productOnSite(product: { status: string; isBlocked: boolean; cpaEnabled: boolean; approvedPrice: number | null }): boolean {
  return product.status === 'ACTIVE' && !product.isBlocked && product.cpaEnabled && product.approvedPrice !== null;
}

export function createCollectionBody(form: CollectionForm, sortOrder: number): CreateCollectionBody {
  return {
    title: form.title.trim(),
    productIds: form.products.map((product) => product.id),
    sortOrder,
    isActive: form.isActive,
  };
}

/** Faqat o‘zgarganlari; mahsulotlar tarkibi yoki tartibi o‘zgarsa — ro‘yxat to‘liq (`productIds` to‘liq almashadi). */
export function updateCollectionBody(collection: SiteCollection, form: CollectionForm): UpdateCollectionBody {
  const body: UpdateCollectionBody = {};
  const title = form.title.trim();
  if (title !== collection.title) body.title = title;
  if (form.isActive !== collection.isActive) body.isActive = form.isActive;
  const ids = form.products.map((product) => product.id);
  const before = collection.products.map((product) => product.id);
  if (ids.length !== before.length || ids.some((id, index) => id !== before[index])) body.productIds = ids;
  return body;
}

// ───────────── Sayt keshi ─────────────

/**
 * Qabul mezoni «O‘zgarish saytda kesh muddatidan keyin ko‘rinadi» — kechikish manbalari:
 * - bannerlar: storefront `banner.service.ts` `cache: "no-store"`, backend `GET /storefront/banners` keshlamaydi —
 *   keyingi sahifa ochilishida (muddati tugagan banner ham darhol yo‘qoladi);
 * - to‘plamlar: backend catalog-service `COLLECTIONS_CACHE_MS = 30_000` (admin o‘zgarishi shu nusxada darhol
 *   tozalanadi, boshqa nusxada — 30 s gacha) + storefront fetch keshi `next: { revalidate: 30 }` (katalog va mahsulot
 *   so‘rovlari, `product.service.ts`; SF-11 to‘plamlarni shu qiymat bilan oladi — taklif) → 60 s gacha.
 */
export const SITE_CACHE_SECONDS = { banners: 0, collections: 30 + 30 } as const;

export const cacheMinutes = (seconds: number) => Math.max(1, Math.ceil(seconds / 60));
