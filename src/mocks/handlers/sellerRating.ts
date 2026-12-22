import { delay, http, type HttpHandler } from 'msw';
import type {
  AdminRatingRow,
  RatingDay,
  RatingLevel,
  RatingLowReason,
  RatingRules,
  RatingSanction,
} from '../../features/sellerRating/model/ratingTypes';
import { allMockAccounts, type MockAccount } from '../fixtures/users';
import { addDays, API, fail, ok, tashkentDate } from '../utils';
import { currentMockUser } from './auth';
import { mockFraudActionsOf, mockFraudSnapshot } from './fraud';
import { mockFraudSettingValue } from './fraudSettings';

/**
 * Sifat reytingi (FE-58) — taklif BE-83 (docs/api-taklif/fe-58-sifat-reytingi.md) bo'yicha qat'iy NestJS backend kabi:
 * `GET /affiliate/quality/rating?days=` (faqat AFFILIATE, sotuvchi tokendan) va `GET /admin/seller-ratings` (ADMIN,
 * SUPERADMIN). Ortiqcha parametr — 400 «property X should not exist», noto'g'ri qiymat — class-validator xabari.
 *
 * Kunlik hisob: Toshkent kuni yopilgach `calcTime` (01:00) da — oxirgi `windowDays` kun, hamma sahifalar birga.
 * Har kun bir marta hisoblanadi va keyin o'zgarmaydi (o'sha paytdagi chegaralar bilan) — chegara o'zgarsa keyingi
 * hisobdan qo'llanadi. Soat — firibgarlik mock'i soati (`setMockFraudNow`), choralar bilan bir xil.
 * Sotuvchi va admin javobi bitta ombordan — kunlik hisobdan keyin raqamlar bir xil (TC4).
 *
 * Cookie `mockSellerRating`: `missing` — ikkala yo'l 404 «Cannot GET» (backendda BE-83 yo'q), `slow` — javob
 * kelmaydi, `error` — 500, `empty` — sotuvchi hali hisoblanmagan (yangi hisob).
 */
const DAY = 86_400_000;
const HISTORY_START = 60;
const WARNING_DAYS = 30;
const SALE_PERCENT = 50;
const MIN_SALE_ORDERS = 10;
const CALC_TIME = '01:00';
/** Hisob davom etadigan vaqt: kun 01:00 da boshlanadi, 01:04 da yoziladi. */
const CALC_MINUTES = 4;

const SELLER_QUERY = ['days'] as const;
const ADMIN_QUERY = ['date', 'level', 'sanction', 'search', 'sort', 'page', 'limit'] as const;
const LEVELS: readonly RatingLevel[] = ['NOT_RATED', 'OK', 'LOW'];
const SANCTIONS = ['WARNING', 'HOLD', 'BLOCKED', 'NONE'] as const;
const SORTS = ['level', 'leads', 'validRate', 'confirmRate', 'saleRate', 'lowDays'] as const;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

type Cookies = Record<string, string>;
type FieldError = { field: string; error: string };

/** Sotuvchi trafigi: kunlik lid, yaroqli, tasdiq va sotilish ulushi; `drop` — oxirgi N kunda boshqa ulushlar. */
interface Profile { leads: number; valid: number; confirm: number; sale: number; drop?: { days: number; valid?: number; confirm?: number; sale?: number }; stopAfterBlock?: boolean }

const PROFILES: Record<string, Profile> = {
  'U-0001': { leads: 12, valid: 0.83, confirm: 0.46, sale: 0.77 },
  'U-0010': { leads: 9, valid: 0.78, confirm: 0.41, sale: 0.72 },
  'U-0101': { leads: 10, valid: 0.8, confirm: 0.44, sale: 0.74 },
  'U-0102': { leads: 2, valid: 0.75, confirm: 0.4, sale: 0.7 },
  'U-0103': { leads: 8, valid: 0.74, confirm: 0.34, sale: 0.69 },
  'U-0104': { leads: 2.4, valid: 0.82, confirm: 0.45, sale: 0.7 },
  // Bekzod — sotilish past (mijozlar olmayapti).
  'U-0105': { leads: 11, valid: 0.81, confirm: 0.39, sale: 0.72, drop: { days: 9, sale: 0.38 } },
  // Ilhom — tasdiq past, haqi ushlangan.
  'U-0106': { leads: 10, valid: 0.73, confirm: 0.4, sale: 0.62, drop: { days: 16, confirm: 0.18 } },
  // Diyor — yaroqli lid past, ogohlantirilgan.
  'U-0107': { leads: 9, valid: 0.76, confirm: 0.32, sale: 0.66, drop: { days: 12, valid: 0.52 } },
  'U-0108': { leads: 7, valid: 0.79, confirm: 0.37, sale: 0.71 },
  'U-0109': { leads: 6, valid: 0.77, confirm: 0.36, sale: 0.7 },
  // Bobur — bloklangan: blokdan keyin lid kelmaydi.
  'U-0110': { leads: 8, valid: 0.49, confirm: 0.2, sale: 0.41, stopAfterBlock: true },
};

/** Qolgan (generatsiya qilingan) sotuvchilar: oz lidli, past va me'yordagilar aralash. */
function profileOf(id: string): Profile {
  const known = PROFILES[id];
  if (known) return known;
  const n = Number(id.replace(/\D/g, '')) || 0;
  if (n % 6 === 0) return { leads: 1.5, valid: 0.8, confirm: 0.4, sale: 0.7 };
  if (n % 7 === 3) return { leads: 9, valid: 0.55, confirm: 0.33, sale: 0.68 };
  return { leads: 5 + (n % 5) * 2, valid: 0.7 + (n % 4) * 0.05, confirm: 0.3 + (n % 3) * 0.06, sale: 0.62 + (n % 5) * 0.04 };
}

/** Barqaror tasodif: sotuvchi va kun bo'yicha 0…1. */
function noise(seed: string): number {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 10_000) / 10_000;
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));

interface DayCounts { leads: number; valid: number; confirmed: number; delivered: number; refused: number }

// ── Ombor ──

let cache = new Map<string, RatingDay>();
let start = '';
let known = new Set<string>();

export function resetMockSellerRating(): void {
  cache = new Map();
  start = '';
  known = new Set();
}

const sellerAccounts = () => allMockAccounts().filter((account) => account.role === 'AFFILIATE' && !account.isDeleted);
const nowOf = () => mockFraudSnapshot().now;

/** Tarix boshi: birinchi so'rovdagi kundan 60 kun oldin; o'sha paytdagi sotuvchilar — tarixi bor, keyin kelganlar — yo'q. */
function ensureSeed(now: number): void {
  if (start) return;
  start = addDays(tashkentDate(now), -HISTORY_START);
  known = new Set(sellerAccounts().map((account) => account.id));
}

const calcAt = (day: string) => Date.parse(`${addDays(day, 1)}T${CALC_TIME}:00+05:00`);

/** Oxirgi hisoblangan kun: bugungi hisob vaqti o'tgan bo'lsa — kecha, aks holda — oldingi kun. */
function latestComputed(now: number): string {
  const today = tashkentDate(now);
  const yesterday = addDays(today, -1);
  return now >= calcAt(yesterday) + CALC_MINUTES * 60_000 ? yesterday : addDays(today, -2);
}

function nextCalc(now: number): string {
  const today = tashkentDate(now);
  const todayAt = Date.parse(`${today}T${CALC_TIME}:00+05:00`);
  return new Date(todayAt > now ? todayAt : calcAt(today)).toISOString();
}

function currentRules(): RatingRules {
  return {
    windowDays: mockFraudSettingValue('quality_window_days') ?? 7,
    minLeads: mockFraudSettingValue('quality_min_leads') ?? 50,
    validPercent: mockFraudSettingValue('quality_min_valid_percent') ?? 60,
    confirmPercent: mockFraudSettingValue('quality_min_confirm_percent') ?? 25,
    salePercent: mockFraudSettingValue('quality_min_sale_percent') ?? SALE_PERCENT,
    minSaleOrders: MIN_SALE_ORDERS,
    calcTime: CALC_TIME,
  };
}

const blockAtOf = (account: MockAccount): number | null => {
  if (!account.isBlocked) return null;
  const action = mockFraudActionsOf(account.id).find((item) => item.action === 'BLOCK_AFFILIATE');
  const at = action?.createdAt ?? account.seller?.block?.at ?? null;
  return at ? Date.parse(at) : 0;
};

/** Bir kunlik trafik (sotuvchi tarixi boshlanmagan kun yoki blokdan keyin — nol). */
function countsOf(account: MockAccount, day: string): DayCounts {
  const zero = { leads: 0, valid: 0, confirmed: 0, delivered: 0, refused: 0 };
  if (day < start) return zero;
  const profile = profileOf(account.id);
  const blockAt = blockAtOf(account);
  if (profile.stopAfterBlock && blockAt !== null && Date.parse(`${day}T00:00:00+05:00`) >= blockAt) return zero;
  const daysAgo = Math.round((Date.parse(`${tashkentDate(nowOf())}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / DAY);
  const drop = profile.drop && daysAgo <= profile.drop.days ? profile.drop : null;
  const seed = `${account.id}|${day}`;
  const leads = Math.round(profile.leads * (0.6 + 0.8 * noise(`${seed}|l`)));
  const valid = Math.round(leads * clamp((drop?.valid ?? profile.valid) + (noise(`${seed}|v`) - 0.5) * 0.12));
  const confirmed = Math.round(valid * clamp((drop?.confirm ?? profile.confirm) + (noise(`${seed}|c`) - 0.5) * 0.1));
  const finished = Math.round(confirmed * 0.85);
  const delivered = Math.round(finished * clamp((drop?.sale ?? profile.sale) + (noise(`${seed}|s`) - 0.5) * 0.12));
  return { leads, valid, confirmed, delivered, refused: finished - delivered };
}

const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part * 100) / whole) : null);

/** Hisob paytidagi jazo — admin «Sotuvchilar» ustunligi: blok > haq ushlangan > ogohlantirish (30 kun). */
function sanctionAt(account: MockAccount, at: number): RatingSanction | null {
  const blockAt = blockAtOf(account);
  if (blockAt !== null && blockAt <= at) return 'BLOCKED';
  const actions = mockFraudActionsOf(account.id).filter((item) => Date.parse(item.createdAt) <= at);
  const stored = account.seller?.sanction;
  const holdAction = actions.some((item) => item.action === 'HOLD_FEE' && !actions.some((later) => Number(later.id) > Number(item.id)
    && (later.action === 'RELEASE_FEE' || later.action === 'HOLD_FEE') && later.target === item.target));
  if ((stored?.kind === 'HOLD' && Date.parse(stored.since) <= at) || holdAction) return 'HOLD';
  const warnAt = [
    ...(stored?.kind === 'WARNING' ? [Date.parse(stored.since)] : []),
    ...actions.filter((item) => item.action === 'WARN').map((item) => Date.parse(item.createdAt)),
  ].filter((time) => time <= at && at - time <= WARNING_DAYS * DAY);
  return warnAt.length ? 'WARNING' : null;
}

/** `date` kuni reytingi: birinchi so'ralganda o'sha paytdagi chegaralar bilan hisoblanadi va saqlanadi. */
function dayOf(account: MockAccount, date: string): RatingDay {
  const key = `${account.id}|${date}`;
  const saved = cache.get(key);
  if (saved) return saved;
  const rules = currentRules();
  const from = addDays(date, -(rules.windowDays - 1));
  const sum: DayCounts = { leads: 0, valid: 0, confirmed: 0, delivered: 0, refused: 0 };
  for (let day = from; day <= date; day = addDays(day, 1)) {
    const counts = countsOf(account, day);
    sum.leads += counts.leads;
    sum.valid += counts.valid;
    sum.confirmed += counts.confirmed;
    sum.delivered += counts.delivered;
    sum.refused += counts.refused;
  }
  const finished = sum.delivered + sum.refused;
  const lowReasons: RatingLowReason[] = [];
  if (sum.leads >= rules.minLeads) {
    if (sum.valid * 100 < rules.validPercent * sum.leads) lowReasons.push('VALID');
    if (sum.valid === 0 || sum.confirmed * 100 < rules.confirmPercent * sum.valid) lowReasons.push('CONFIRM');
    if (finished >= rules.minSaleOrders && sum.delivered * 100 < rules.salePercent * finished) lowReasons.push('SALE');
  }
  const level: RatingLevel = sum.leads < rules.minLeads ? 'NOT_RATED' : lowReasons.length ? 'LOW' : 'OK';
  const computedAt = calcAt(date) + CALC_MINUTES * 60_000;
  const day: RatingDay = {
    date,
    from,
    computedAt: new Date(computedAt).toISOString(),
    leads: sum.leads,
    validLeads: sum.valid,
    confirmed: sum.confirmed,
    delivered: sum.delivered,
    refused: sum.refused,
    validRate: percent(sum.valid, sum.leads),
    confirmRate: percent(sum.confirmed, sum.valid),
    saleRate: percent(sum.delivered, finished),
    level,
    lowReasons,
    sanction: sanctionAt(account, computedAt),
    rules,
  };
  cache.set(key, day);
  return day;
}

/** Sotuvchining hisoblangan kunlari (yangisi birinchi), `limit` tagacha; tarixi yo'q (keyin qo'shilgan) — bo'sh. */
function daysOf(account: MockAccount, latest: string, limit: number): RatingDay[] {
  if (!known.has(account.id)) return [];
  const days: RatingDay[] = [];
  for (let day = latest; day >= start && days.length < limit; day = addDays(day, -1)) days.push(dayOf(account, day));
  return days;
}

// ── So'rov tekshiruvi ──

async function scenario(cookies: Cookies, path: string): Promise<Response | null> {
  const value = cookies.mockSellerRating;
  if (value === 'slow') await delay('infinite');
  if (value === 'missing') return fail(404, 'NOT_FOUND', `Cannot GET /api/v1${path}`);
  if (value === 'error') return fail(500, 'INTERNAL_ERROR', 'Server javob bermadi');
  return null;
}

const rejected = (errors: readonly FieldError[]) => fail(400, 'VALIDATION_ERROR', errors.map((item) => item.error), undefined, { details: errors.map((item) => ({ ...item })) });

const extraFields = (keys: Iterable<string>, allowed: readonly string[]): FieldError[] =>
  [...new Set(keys)].filter((key) => !allowed.includes(key)).map((field) => ({ field, error: `property ${field} should not exist` }));

/** `@Type(Number) @IsInt @Min @Max` — class-validator xabarlari. */
function intErrors(url: URL, field: string, min: number, max: number): FieldError[] {
  const raw = url.searchParams.get(field);
  if (raw === null) return [];
  const value = Number(raw);
  const errors: FieldError[] = [];
  if (!(value <= max)) errors.push({ field, error: `${field} must not be greater than ${String(max)}` });
  if (!(value >= min)) errors.push({ field, error: `${field} must not be less than ${String(min)}` });
  if (!Number.isInteger(value)) errors.push({ field, error: `${field} must be an integer number` });
  return errors;
}

function enumError(url: URL, field: string, values: readonly string[]): FieldError[] {
  const raw = url.searchParams.get(field);
  return raw !== null && !values.includes(raw) ? [{ field, error: `${field} must be one of the following values: ${values.join(', ')}` }] : [];
}

function guardRoles(request: Request, cookies: Cookies, roles: readonly string[]): { denied: Response; user: null } | { denied: null; user: MockAccount } {
  const user = currentMockUser(request, cookies);
  if (!user) return { denied: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan'), user: null };
  if (!roles.includes(user.role)) return { denied: fail(403, 'FORBIDDEN', 'Bu amal uchun ruxsat yetarli emas'), user: null };
  return { denied: null, user };
}

// ── Admin ro'yxati ──

const RANK: Record<RatingLevel, number> = { LOW: 0, NOT_RATED: 1, OK: 2 };

function matches(account: MockAccount, query: string): boolean {
  const text = query.trim();
  if (!text) return true;
  const lower = text.toLowerCase();
  const digits = text.replace(/\D/g, '');
  const id = account.id.toLowerCase();
  return account.name.toLowerCase().includes(lower) || (digits.length >= 4 && account.phone.replace(/\D/g, '').includes(digits)) || id === lower || id === `u-${lower}`;
}

function rowOf(account: MockAccount, date: string): AdminRatingRow | null {
  if (!known.has(account.id) || date < start) return null;
  const day = dayOf(account, date);
  const before = addDays(date, -1);
  const previous = before >= start ? dayOf(account, before) : null;
  let lowDays = 0;
  for (let cursor = date; cursor >= start && dayOf(account, cursor).level === 'LOW'; cursor = addDays(cursor, -1)) lowDays += 1;
  return {
    affiliateId: account.id,
    name: account.name,
    phoneMasked: `****${account.phone.replace(/\D/g, '').slice(-4)}`,
    date: day.date,
    leads: day.leads,
    validLeads: day.validLeads,
    confirmed: day.confirmed,
    delivered: day.delivered,
    refused: day.refused,
    validRate: day.validRate,
    confirmRate: day.confirmRate,
    saleRate: day.saleRate,
    level: day.level,
    lowReasons: day.lowReasons,
    sanction: day.sanction,
    previous: previous ? { validRate: previous.validRate, confirmRate: previous.confirmRate, saleRate: previous.saleRate, level: previous.level } : null,
    lowDays,
  };
}

/** Saralash: `level` — past, hisoblanmagan, me'yorda (ichida yaroqli % o'sishi); foizlar — pasti tepada; lid va past kunlar — ko'pi tepada. */
function compare(sort: (typeof SORTS)[number]) {
  const rate = (value: number | null) => value ?? Number.POSITIVE_INFINITY;
  return (a: AdminRatingRow, b: AdminRatingRow) => {
    switch (sort) {
      case 'leads':
        return b.leads - a.leads || a.affiliateId.localeCompare(b.affiliateId);
      case 'lowDays':
        return b.lowDays - a.lowDays || RANK[a.level] - RANK[b.level] || a.affiliateId.localeCompare(b.affiliateId);
      case 'validRate':
      case 'confirmRate':
      case 'saleRate':
        return rate(a[sort]) - rate(b[sort]) || a.affiliateId.localeCompare(b.affiliateId);
      default:
        return RANK[a.level] - RANK[b.level] || rate(a.validRate) - rate(b.validRate) || a.affiliateId.localeCompare(b.affiliateId);
    }
  };
}

export const sellerRatingHandlers: HttpHandler[] = [
  http.get(`${API}/affiliate/quality/rating`, async ({ request, cookies }) => {
    const { denied, user } = guardRoles(request, cookies, ['AFFILIATE']);
    if (denied) return denied;
    const url = new URL(request.url);
    const errors = [...extraFields(url.searchParams.keys(), SELLER_QUERY), ...intErrors(url, 'days', 7, 90)];
    if (errors.length) return rejected(errors);
    const failure = await scenario(cookies, '/affiliate/quality/rating');
    if (failure) return failure;
    const now = nowOf();
    ensureSeed(now);
    const limit = Number(url.searchParams.get('days') ?? 30);
    const days = cookies.mockSellerRating === 'empty' ? [] : daysOf(user, latestComputed(now), limit);
    return ok({ rules: currentRules(), latest: days[0] ?? null, days, nextCalcAt: nextCalc(now) });
  }),

  http.get(`${API}/admin/seller-ratings`, async ({ request, cookies }) => {
    const { denied } = guardRoles(request, cookies, ['ADMIN', 'SUPERADMIN']);
    if (denied) return denied;
    const url = new URL(request.url);
    const now = nowOf();
    ensureSeed(now);
    const latest = latestComputed(now);
    const date = url.searchParams.get('date');
    const search = url.searchParams.get('search') ?? '';
    const errors: FieldError[] = [
      ...extraFields(url.searchParams.keys(), ADMIN_QUERY),
      ...(date !== null && !DAY_RE.test(date) ? [{ field: 'date', error: 'date YYYY-MM-DD sana' }] : []),
      ...(date !== null && DAY_RE.test(date) && date > tashkentDate(now) ? [{ field: 'date', error: 'date kelajakdagi kun bo‘lmasin' }] : []),
      ...enumError(url, 'level', LEVELS),
      ...enumError(url, 'sanction', SANCTIONS),
      ...enumError(url, 'sort', SORTS),
      ...(search.length > 100 ? [{ field: 'search', error: 'search must be shorter than or equal to 100 characters' }] : []),
      ...intErrors(url, 'page', 1, Number.MAX_SAFE_INTEGER),
      ...intErrors(url, 'limit', 1, 100),
    ];
    if (errors.length) return rejected(errors);
    const failure = await scenario(cookies, '/admin/seller-ratings');
    if (failure) return failure;
    const day = date ?? latest;
    // Bugun yoki hali hisoblanmagan kun — qatorlar yo'q.
    const computed = day <= latest && day >= start;
    const level = url.searchParams.get('level') as RatingLevel | null;
    const sanction = url.searchParams.get('sanction');
    const sort = (url.searchParams.get('sort') ?? 'level') as (typeof SORTS)[number];
    const rows = computed
      ? sellerAccounts().filter((account) => matches(account, search)).map((account) => rowOf(account, day)).filter((row): row is AdminRatingRow => row !== null)
      : [];
    const counts = { ALL: rows.length, OK: 0, LOW: 0, NOT_RATED: 0 };
    rows.forEach((row) => { counts[row.level] += 1; });
    const filtered = rows
      .filter((row) => !level || row.level === level)
      .filter((row) => !sanction || (sanction === 'NONE' ? row.sanction === null : row.sanction === sanction))
      .sort(compare(sort));
    const page = Number(url.searchParams.get('page') ?? 1);
    const limit = Number(url.searchParams.get('limit') ?? 20);
    return ok({
      date: computed ? day : date,
      latest: latest >= start ? latest : null,
      computedAt: computed ? new Date(calcAt(day) + CALC_MINUTES * 60_000).toISOString() : null,
      nextCalcAt: nextCalc(now),
      rules: currentRules(),
      counts,
      items: filtered.slice((page - 1) * limit, page * limit),
      total: filtered.length,
      page,
      limit,
      totalPages: Math.ceil(filtered.length / limit),
    });
  }),
];
