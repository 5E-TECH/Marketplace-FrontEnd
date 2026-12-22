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
import { mockFraudActionsOf, mockFraudSnapshot, upsertMockRatingIncident } from './fraud';
import { mockFraudSettingValue } from './fraudSettings';

/**
 * Sifat reytingi (FE-58) — backend BE-83 (`affiliate-quality-rating.service.ts`) kabi:
 * - kunlik jarayon: har kuni Toshkent 00:40 da kechagi kun uchun har sotuvchiga bitta yozuv (davr — oxirgi
 *   `quality_window_days` kun, hamma sahifalar birga); lid ham, yakunlangan buyurtma ham bo'lmasa — yozuv yo'q.
 *   Yozuv keyin o'zgarmaydi (o'sha paytdagi chegaralar bilan). Past reyting — firibgarlik ombori (`fraud.ts`) da QUALITY
 *   hodisasi (`affiliate:<id>`, BE-35 `upsertOpen`), admin qarori — FE-21 orqali;
 * - sotuvchi — `GET /affiliate/quality` (`sellerQuality.ts`) dagi `rating` va `ratingHistory` (oxirgi 30 yozuv);
 * - admin ro'yxati — taklif `GET /admin/seller-ratings` (backendda hali yo'q; docs/api-taklif/fe-58-sifat-reytingi.md),
 *   qat'iy NestJS kabi: ortiqcha parametr — 400 «property X should not exist», noto'g'ri qiymat — class-validator xabari.
 *
 * Soat — firibgarlik mock'i soati (`setMockFraudNow`). Mock'da cron yo'q: jarayon reyting so'ralganda (sotuvchi
 * sifati, admin ro'yxati, `GET /admin/fraud/incidents?rule=QUALITY`) o'tkazib yuborilgan kunlarni ketma-ket hisoblaydi.
 *
 * Cookie `mockSellerRating`: `missing` — admin ro'yxati 404 «Cannot GET» (real backend hozir shunday), `legacy` —
 * `GET /affiliate/quality` kunlik reyting maydonlarisiz (eski backend), `slow` — javob kelmaydi, `error` — 500,
 * `empty` — sotuvchi hali hisoblanmagan.
 */
const DAY = 86_400_000;
const HISTORY_START = 60;
/** `AFFILIATE_MEASURES_LIMITS.ratingHistoryDays`. */
const HISTORY_ROWS = 30;
const WARNING_DAYS = 30;
const CALC_TIME = '00:40';
/** Hisob davom etadigan vaqt: 00:40 da boshlanadi, 00:42 da yoziladi. */
const CALC_MINUTES = 2;
const SOURCE = 'AFFILIATE_DAILY_RATING';

const ADMIN_QUERY = ['day', 'quality', 'sanction', 'search', 'sort', 'page', 'limit'] as const;
const LEVELS: readonly RatingLevel[] = ['NOT_RATED', 'OK', 'LOW'];
const SANCTIONS = ['WARNING', 'HOLD', 'BLOCKED', 'NONE'] as const;
const SORTS = ['quality', 'leads', 'validRate', 'confirmRate', 'saleRate', 'lowDays'] as const;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

type Cookies = Record<string, string>;
type FieldError = { field: string; error: string };

/**
 * Sotuvchi trafigi: kunlik lid, yaroqli, tasdiq va sotilish ulushi; `drop` — oxirgi N kunda boshqa ulushlar; `pause` —
 * shu kunlar oralig'ida (necha kun oldin) trafik yo'q.
 */
interface Profile {
  leads: number; valid: number; confirm: number; sale: number;
  drop?: { days: number; valid?: number; confirm?: number; sale?: number };
  pause?: { from: number; to: number };
  stopAfterBlock?: boolean;
}

const PROFILES: Record<string, Profile> = {
  'U-0001': { leads: 12, valid: 0.83, confirm: 0.46, sale: 0.77 },
  'U-0010': { leads: 9, valid: 0.78, confirm: 0.41, sale: 0.72 },
  'U-0101': { leads: 10, valid: 0.8, confirm: 0.44, sale: 0.74 },
  'U-0102': { leads: 2, valid: 0.75, confirm: 0.4, sale: 0.7 },
  'U-0103': { leads: 8, valid: 0.74, confirm: 0.34, sale: 0.69 },
  // Firdavs — oz lidli, 20–9 kun oldin trafik yo'q: tarixda bo'sh kunlar (davrda lid ham, natija ham yo'q — yozuv yo'q).
  'U-0104': { leads: 2.4, valid: 0.82, confirm: 0.45, sale: 0.7, pause: { from: 20, to: 9 } },
  // Bekzod — sotilish past (mijozlar olmayapti): chegara sozlansa — past.
  'U-0105': { leads: 11, valid: 0.81, confirm: 0.39, sale: 0.72, drop: { days: 9, sale: 0.38 } },
  // Ilhom — tasdiq past, haqi ushlangan.
  'U-0106': { leads: 10, valid: 0.73, confirm: 0.4, sale: 0.62, drop: { days: 16, confirm: 0.18 } },
  // Diyor — yaroqli lid past, ogohlantirilgan.
  'U-0107': { leads: 9, valid: 0.76, confirm: 0.32, sale: 0.66, drop: { days: 12, valid: 0.52 } },
  'U-0108': { leads: 7, valid: 0.79, confirm: 0.37, sale: 0.71 },
  'U-0109': { leads: 6, valid: 0.77, confirm: 0.36, sale: 0.7 },
  // Bobur — bloklangan: blokdan keyin lid kelmaydi (davr bo'shagach yozuv ham yo'q).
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

// ── Ombor: `lead.affiliate_quality_daily` ──

/** `<sotuvchi>|<kun>` → yozuv (`null` — o'sha kun yozuv yo'q: davrda lid ham, natija ham bo'lmagan). */
let rows = new Map<string, RatingDay | null>();
/** `affiliate_quality_daily.incident_id`. */
let incidents = new Map<string, string>();
let start = '';
let processed = '';
let known = new Set<string>();

export function resetMockSellerRating(): void {
  rows = new Map();
  incidents = new Map();
  start = '';
  processed = '';
  known = new Set();
}

const sellerAccounts = () => allMockAccounts().filter((account) => account.role === 'AFFILIATE' && !account.isDeleted);
const nowOf = () => mockFraudSnapshot().now;
const keyOf = (id: string, day: string) => `${id}|${day}`;
const dayStart = (day: string) => `${day}T00:00:00+05:00`;
const calcAt = (day: string) => Date.parse(`${addDays(day, 1)}T${CALC_TIME}:00+05:00`);

/** Oxirgi hisoblangan kun: bugungi hisob (00:40, 00:42 da yoziladi) o'tgan bo'lsa — kecha, aks holda — oldingi kun. */
function latestComputed(now: number): string {
  const today = tashkentDate(now);
  const yesterday = addDays(today, -1);
  return now >= calcAt(yesterday) + CALC_MINUTES * 60_000 ? yesterday : addDays(today, -2);
}

/** `AffiliateQualityRulesDto`: firibgarlik sozlamasidan; sotilish chegarasi 0 — `null`. */
export function mockRatingRules(): RatingRules {
  const sale = mockFraudSettingValue('quality_min_sale_percent') ?? 0;
  return {
    windowDays: mockFraudSettingValue('quality_window_days') ?? 7,
    minLeads: mockFraudSettingValue('quality_min_leads') ?? 50,
    validPercent: mockFraudSettingValue('quality_min_valid_percent') ?? 60,
    confirmPercent: mockFraudSettingValue('quality_min_confirm_percent') ?? 25,
    salePercent: sale > 0 ? sale : null,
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
  if (profile.stopAfterBlock && blockAt !== null && Date.parse(dayStart(day)) >= blockAt) return zero;
  const daysAgo = Math.round((Date.parse(`${tashkentDate(nowOf())}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / DAY);
  if (profile.pause && daysAgo <= profile.pause.from && daysAgo >= profile.pause.to) return zero;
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

/**
 * Backend `affiliateRating`: kamida `minLeads` lid (aks holda NOT_RATED, sababsiz); yaroqli va tasdiq — `sellerQuality`
 * (yaxlitlanmagan sonlardan); sotilish — faqat chegara > 0 va davrda yetkazilgan yoki rad bo'lsa.
 */
function evaluate(sum: DayCounts, rules: RatingRules): { quality: RatingLevel; lowReasons: RatingLowReason[] } {
  if (sum.leads < rules.minLeads) return { quality: 'NOT_RATED', lowReasons: [] };
  const reasons: RatingLowReason[] = [];
  if (sum.valid * 100 < rules.validPercent * sum.leads) reasons.push('VALID');
  if (sum.valid === 0 || sum.confirmed * 100 < rules.confirmPercent * sum.valid) reasons.push('CONFIRM');
  const outcomes = sum.delivered + sum.refused;
  if (rules.salePercent !== null && outcomes > 0 && sum.delivered * 100 < rules.salePercent * outcomes) reasons.push('SALE');
  return { quality: reasons.length ? 'LOW' : 'OK', lowReasons: reasons };
}

/** `rateDay` bitta sotuvchi uchun: davr `[day − windowDays + 1, day]`; lid ham, natija ham yo'q — yozuv yo'q. */
function rateDay(account: MockAccount, day: string, rules: RatingRules): RatingDay | null {
  const from = addDays(day, 1 - rules.windowDays);
  const sum: DayCounts = { leads: 0, valid: 0, confirmed: 0, delivered: 0, refused: 0 };
  for (let cursor = from; cursor <= day; cursor = addDays(cursor, 1)) {
    const counts = countsOf(account, cursor);
    sum.leads += counts.leads;
    sum.valid += counts.valid;
    sum.confirmed += counts.confirmed;
    sum.delivered += counts.delivered;
    sum.refused += counts.refused;
  }
  if (!sum.leads && !sum.delivered && !sum.refused) return null;
  return {
    day,
    from: new Date(dayStart(from)).toISOString(),
    to: new Date(dayStart(addDays(day, 1))).toISOString(),
    leads: sum.leads,
    validLeads: sum.valid,
    confirmed: sum.confirmed,
    delivered: sum.delivered,
    refused: sum.refused,
    validRate: percent(sum.valid, sum.leads),
    confirmRate: percent(sum.confirmed, sum.valid),
    saleRate: percent(sum.delivered, sum.delivered + sum.refused),
    ...evaluate(sum, rules),
    rules,
    computedAt: new Date(calcAt(day) + CALC_MINUTES * 60_000).toISOString(),
  };
}

/** Past reyting — BE-35 hodisasi (backend xulosasi va dalili bilan bir xil shakl). */
function openIncident(account: MockAccount, row: RatingDay): void {
  const reasons = row.lowReasons
    .map((reason) => (reason === 'VALID'
      ? `yaroqli ${String(row.validRate)}% < ${String(row.rules.validPercent)}%`
      : reason === 'CONFIRM'
        ? `tasdiq ${String(row.confirmRate ?? 0)}% < ${String(row.rules.confirmPercent)}%`
        : `sotilish ${String(row.saleRate)}% < ${String(row.rules.salePercent)}%`))
    .join(', ');
  const id = upsertMockRatingIncident({
    affiliateId: account.id,
    // Backend hodisada ism bermaydi — ekran `GET /admin/users/{id}` dan oladi.
    affiliateName: null,
    from: row.from,
    summary: `Sotuvchi #${account.id}: kunlik sifat reytingi past (${row.day}) — ${reasons}; ${String(row.leads)} lid`,
    evidence: {
      source: SOURCE, day: row.day, from: row.from, to: row.to, leads: row.leads, valid: row.validLeads, confirmed: row.confirmed,
      delivered: row.delivered, refused: row.refused, validRate: row.validRate, confirmRate: row.confirmRate, saleRate: row.saleRate,
      lowReasons: row.lowReasons, thresholds: row.rules,
    },
    detectedAt: row.computedAt,
  });
  if (id) incidents.set(keyOf(account.id, row.day), id);
}

/**
 * Kunlik jarayon (cron o'rnida): tarix boshi — birinchi so'rovdan 60 kun oldin (o'sha paytdagi sotuvchilar — tarixi
 * bor, keyin ro'yxatdan o'tganlarda lid yo'q). Oxirgi hisoblangan kungacha har kun bir marta, o'sha paytdagi chegaralar
 * bilan. Qaytadi — oxirgi hisoblangan kun.
 */
function runDailyJob(now: number): string {
  if (!start) {
    start = addDays(tashkentDate(now), -HISTORY_START);
    processed = addDays(start, -1);
    known = new Set(sellerAccounts().map((account) => account.id));
  }
  const latest = latestComputed(now);
  while (processed < latest) {
    const day = addDays(processed, 1);
    const rules = mockRatingRules();
    for (const account of sellerAccounts()) {
      const key = keyOf(account.id, day);
      if (!known.has(account.id) || rows.has(key)) continue;
      const row = rateDay(account, day, rules);
      rows.set(key, row);
      if (row?.quality === 'LOW') openIncident(account, row);
    }
    processed = day;
  }
  return latest;
}

/** Sotuvchi tarixi: oxirgi 30 yozuv, yangisi birinchi (backend `ORDER BY day DESC LIMIT 30`). */
function historyOf(id: string, latest: string): RatingDay[] {
  const history: RatingDay[] = [];
  for (let day = latest; day >= start && history.length < HISTORY_ROWS; day = addDays(day, -1)) {
    const row = rows.get(keyOf(id, day));
    if (row) history.push(row);
  }
  return history;
}

/**
 * `GET /affiliate/quality` ning BE-83 maydonlari (`sellerQuality.ts` chaqiradi). `null` — eski backend (`legacy`):
 * maydonlar yo'q.
 */
export function mockSellerRatingFields(user: MockAccount, cookies: Cookies): { rating: RatingDay | null; ratingHistory: RatingDay[] } | null {
  if (cookies.mockSellerRating === 'legacy') return null;
  const latest = runDailyJob(nowOf());
  if (cookies.mockSellerRating === 'empty') return { rating: null, ratingHistory: [] };
  const ratingHistory = historyOf(user.id, latest);
  return { rating: ratingHistory[0] ?? null, ratingHistory };
}

/** `GET /affiliate/quality` uchun: `slow` — javob kelmaydi, `error` — 500. */
export async function mockSellerRatingFailure(cookies: Cookies): Promise<Response | null> {
  if (cookies.mockSellerRating === 'slow') await delay('infinite');
  if (cookies.mockSellerRating === 'error') return fail(500, 'INTERNAL_ERROR', 'Server javob bermadi');
  return null;
}

// ── So'rov tekshiruvi ──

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

// ── Admin ro'yxati (taklif) ──

const RANK: Record<RatingLevel, number> = { LOW: 0, NOT_RATED: 1, OK: 2 };

function matches(account: MockAccount, query: string): boolean {
  const text = query.trim();
  if (!text) return true;
  const lower = text.toLowerCase();
  const digits = text.replace(/\D/g, '');
  const id = account.id.toLowerCase();
  return account.name.toLowerCase().includes(lower) || (digits.length >= 4 && account.phone.replace(/\D/g, '').includes(digits)) || id === lower || id === `u-${lower}`;
}

/** Joriy jazo — admin «Sotuvchilar» ustunligi: blok > haq ushlangan > ogohlantirish (30 kun); manba — FE-21 ombori. */
function sanctionOf(account: MockAccount, now: number): RatingSanction | null {
  if (blockAtOf(account) !== null) return 'BLOCKED';
  if (mockFraudSnapshot().store.holds.some((hold) => hold.affiliateId === account.id && hold.status === 'HELD')) return 'HOLD';
  return mockFraudActionsOf(account.id).some((item) => item.action === 'WARN' && now - Date.parse(item.createdAt) <= WARNING_DAYS * DAY) ? 'WARNING' : null;
}

function rowOf(account: MockAccount, day: string, now: number): AdminRatingRow | null {
  const row = rows.get(keyOf(account.id, day));
  if (!row) return null;
  const previous = rows.get(keyOf(account.id, addDays(day, -1))) ?? null;
  let lowDays = 0;
  for (let cursor = day; rows.get(keyOf(account.id, cursor))?.quality === 'LOW'; cursor = addDays(cursor, -1)) lowDays += 1;
  return {
    affiliateId: account.id,
    name: account.name,
    phoneMasked: `****${account.phone.replace(/\D/g, '').slice(-4)}`,
    day: row.day,
    leads: row.leads,
    validLeads: row.validLeads,
    confirmed: row.confirmed,
    delivered: row.delivered,
    refused: row.refused,
    validRate: row.validRate,
    confirmRate: row.confirmRate,
    saleRate: row.saleRate,
    quality: row.quality,
    lowReasons: row.lowReasons,
    incidentId: incidents.get(keyOf(account.id, day)) ?? null,
    sanction: sanctionOf(account, now),
    previous: previous ? { validRate: previous.validRate, confirmRate: previous.confirmRate, saleRate: previous.saleRate, quality: previous.quality } : null,
    lowDays,
  };
}

/** Saralash: `quality` — past, hisoblanmagan, me'yorda (ichida yaroqli % o'sishi); foizlar — pasti tepada; lid va past kunlar — ko'pi tepada. */
function compare(sort: (typeof SORTS)[number]) {
  const rate = (value: number | null) => value ?? Number.POSITIVE_INFINITY;
  return (a: AdminRatingRow, b: AdminRatingRow) => {
    switch (sort) {
      case 'leads':
        return b.leads - a.leads || a.affiliateId.localeCompare(b.affiliateId);
      case 'lowDays':
        return b.lowDays - a.lowDays || RANK[a.quality] - RANK[b.quality] || a.affiliateId.localeCompare(b.affiliateId);
      case 'validRate':
      case 'confirmRate':
      case 'saleRate':
        return rate(a[sort]) - rate(b[sort]) || a.affiliateId.localeCompare(b.affiliateId);
      default:
        return RANK[a.quality] - RANK[b.quality] || rate(a.validRate) - rate(b.validRate) || a.affiliateId.localeCompare(b.affiliateId);
    }
  };
}

function guardRoles(request: Request, cookies: Cookies, roles: readonly string[]): Response | null {
  const user = currentMockUser(request, cookies);
  if (!user) return fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan');
  if (!roles.includes(user.role)) return fail(403, 'FORBIDDEN', 'Bu amal uchun ruxsat yetarli emas');
  return null;
}

/** Firibgarlik ro'yxatidan oldin: kunlik jarayon past reyting hodisalarini ochib qo'ygan bo'lsin (javob — keyingi handler). */
export const sellerRatingJobHandlers: HttpHandler[] = [
  http.get(`${API}/admin/fraud/incidents`, ({ request }) => {
    if (new URL(request.url).searchParams.get('rule') === 'QUALITY') runDailyJob(nowOf());
  }),
];

export const sellerRatingHandlers: HttpHandler[] = [
  http.get(`${API}/admin/seller-ratings`, async ({ request, cookies }) => {
    const denied = guardRoles(request, cookies, ['ADMIN', 'SUPERADMIN']);
    if (denied) return denied;
    const scenario = cookies.mockSellerRating;
    if (scenario === 'missing') return fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/admin/seller-ratings');
    const url = new URL(request.url);
    const now = nowOf();
    const latest = runDailyJob(now);
    const day = url.searchParams.get('day');
    const search = url.searchParams.get('search') ?? '';
    const errors: FieldError[] = [
      ...extraFields(url.searchParams.keys(), ADMIN_QUERY),
      ...(day !== null && !DAY_RE.test(day) ? [{ field: 'day', error: 'day YYYY-MM-DD sana' }] : []),
      ...(day !== null && DAY_RE.test(day) && day > tashkentDate(now) ? [{ field: 'day', error: 'day kelajakdagi kun bo‘lmasin' }] : []),
      ...enumError(url, 'quality', LEVELS),
      ...enumError(url, 'sanction', SANCTIONS),
      ...enumError(url, 'sort', SORTS),
      ...(search.length > 100 ? [{ field: 'search', error: 'search must be shorter than or equal to 100 characters' }] : []),
      ...intErrors(url, 'page', 1, Number.MAX_SAFE_INTEGER),
      ...intErrors(url, 'limit', 1, 100),
    ];
    if (errors.length) return rejected(errors);
    if (scenario === 'slow') await delay('infinite');
    if (scenario === 'error') return fail(500, 'INTERNAL_ERROR', 'Server javob bermadi');
    const shown = day ?? latest;
    // Bugun yoki hali hisoblanmagan kun — qatorlar yo'q.
    const computed = shown <= latest && shown >= start;
    const quality = url.searchParams.get('quality') as RatingLevel | null;
    const sanction = url.searchParams.get('sanction');
    const sort = (url.searchParams.get('sort') ?? 'quality') as (typeof SORTS)[number];
    const all = computed
      ? sellerAccounts().filter((account) => matches(account, search)).map((account) => rowOf(account, shown, now)).filter((row): row is AdminRatingRow => row !== null)
      : [];
    const counts = { ALL: all.length, OK: 0, LOW: 0, NOT_RATED: 0 };
    all.forEach((row) => { counts[row.quality] += 1; });
    const filtered = all
      .filter((row) => !quality || row.quality === quality)
      .filter((row) => !sanction || (sanction === 'NONE' ? row.sanction === null : row.sanction === sanction))
      .sort(compare(sort));
    const page = Number(url.searchParams.get('page') ?? 1);
    const limit = Number(url.searchParams.get('limit') ?? 20);
    return ok({
      day: computed ? shown : day,
      latest: latest >= start ? latest : null,
      computedAt: computed ? new Date(calcAt(shown) + CALC_MINUTES * 60_000).toISOString() : null,
      rules: mockRatingRules(),
      counts,
      items: filtered.slice((page - 1) * limit, page * limit),
      total: filtered.length,
      page,
      limit,
      totalPages: Math.ceil(filtered.length / limit),
    });
  }),
];
