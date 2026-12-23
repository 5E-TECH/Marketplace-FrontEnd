import { delay, http, type HttpHandler } from 'msw';
import type { FraudAction } from '../../features/adminFraud/model/fraudTypes';
import type { RatingRules } from '../../features/sellerRating/model/ratingTypes';
import type {
  SellerHeldFees,
  SellerMeasure,
  SellerMeasureAction,
  SellerOverview,
  SellerSanction,
  SellerStreamQuality,
  StreamQuality,
} from '../../features/sellerQuality/model/sellerQualityTypes';
import { FRAUD_LEADS, FRAUD_STREAMS } from '../fixtures/fraud';
import type { MockAccount } from '../fixtures/users';
import { addDays, API, fail, ok, tashkentDate } from '../utils';
import { mockStreamStats, streamsOf } from './affiliate';
import { currentMockUser } from './auth';
import { mockFraudSnapshot } from './fraud';
import { mockRatingRules, mockSellerRatingFailure, mockSellerRatingFields } from './sellerRating';

/**
 * Sotuvchi «Sifat va choralar» (FE-46) — backend BE-66 / BE-65 (`affiliate-measures.service.ts`):
 * `GET /affiliate/measures?page&limit` (tarix), `GET /affiliate/measures/overview` (jazo, ushlangan haq, sahifalar,
 * qoidalar), `GET /affiliate/quality` (hamma sahifalar birga). Faqat AFFILIATE (boshqasi 403), sotuvchi tokendan —
 * so'rovda sotuvchi ID si yo'q (TC6). Manba — FE-21 firibgarlik ombori (`fraud.ts`): admin qarori shu zahoti ko'rinadi.
 *
 * `GET /affiliate/quality` da BE-83 kunlik reytingi ham (`rating`, `ratingHistory`, `rules.salePercent`) — `sellerRating.ts`.
 *
 * Cookie `mockSellerQuality`: `missing` — uchala yo'l 404 (eski backend), `slow` — javob kelmaydi (yuklanish),
 * `error` — 500. `GET /affiliate/quality` uchun `mockSellerRating` ham (`legacy`, `empty`, `slow`, `error`).
 */
const BASE = `${API}/affiliate/measures`;
/** `AFFILIATE_VISIBLE_MEASURES`. */
const VISIBLE: readonly SellerMeasureAction[] = ['WARN', 'STOP_STREAM', 'RESUME_STREAM', 'HOLD_FEE', 'RELEASE_FEE', 'BLOCK_AFFILIATE'];
/** `ADMIN_SELLER_WARNING_DAYS`. */
const WARNING_DAYS = 30;
const DAY = 86_400_000;

type Cookies = Record<string, string>;

function guard(request: Request, cookies: Cookies): { denied: Response; user: null } | { denied: null; user: MockAccount } {
  const user = currentMockUser(request, cookies);
  if (!user) return { denied: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan'), user: null };
  if (user.role !== 'AFFILIATE') return { denied: fail(403, 'FORBIDDEN', 'Bu amal uchun ruxsat yetarli emas'), user: null };
  return { denied: null, user };
}

async function scenario(cookies: Cookies): Promise<Response | null> {
  const value = cookies.mockSellerQuality;
  if (value === 'slow') await delay('infinite');
  if (value === 'missing') return fail(404, 'NOT_FOUND', 'Cannot GET');
  if (value === 'error') return fail(500, 'INTERNAL_ERROR', 'Server javob bermadi');
  return null;
}

type FieldError = [field: string, message: string];

/** `AffiliateMeasuresQueryDto` (whitelist + forbidNonWhitelisted; `@Type(Number) @IsInt @Min(1)`, limit `@Max(100)`). */
function queryErrors(url: URL): FieldError[] {
  const errors: FieldError[] = [...url.searchParams.keys()].filter((key) => key !== 'page' && key !== 'limit').map((key) => [key, `property ${key} should not exist`]);
  for (const key of ['page', 'limit'] as const) {
    const raw = url.searchParams.get(key);
    if (raw === null) continue;
    const value = Number(raw);
    if (key === 'limit' && !(value <= 100)) errors.push([key, `${key} must not be greater than 100`]);
    if (!(value >= 1)) errors.push([key, `${key} must not be less than 1`]);
    if (!Number.isInteger(value)) errors.push([key, `${key} must be an integer number`]);
  }
  return errors;
}

const invalid = (errors: FieldError[]) => fail(400, 'VALIDATION_ERROR', errors.map(([, text]) => text), undefined, {
  details: errors.map(([field, error]) => ({ field, error })),
});

/** Sotuvchining ko'rinadigan choralari — eskisi oldin (`id` bo'yicha). */
function ownActions(userId: string): FraudAction[] {
  const { store } = mockFraudSnapshot();
  return store.actions
    .filter((action) => action.affiliateId === userId && (VISIBLE as readonly string[]).includes(action.action))
    .sort((a, b) => Number(a.id) - Number(b.id));
}

/** `AffiliateMeasureDto`: sahifa — STREAM nishoni yoki lidning sahifasi; dalil, admin, hodisa yo'q; sabab o'zgarishsiz. */
function measureOf(action: FraudAction): SellerMeasure {
  const streamId = action.targetType === 'STREAM' ? action.target : action.targetType === 'LEAD' ? FRAUD_LEADS[action.target] ?? null : null;
  return {
    id: action.id,
    action: action.action as SellerMeasureAction,
    streamId,
    streamCode: streamId ? FRAUD_STREAMS[streamId]?.code ?? null : null,
    leadId: action.targetType === 'LEAD' ? action.target : null,
    reason: action.reason,
    createdAt: action.createdAt,
  };
}

/** Faol ushlashlar — backend `activeHolds`: lid bo'yicha oxirgi HOLD_FEE, keyin shu lidda HOLD/RELEASE ham, blok ham yo'q. */
function activeHolds(actions: readonly FraudAction[]): FraudAction[] {
  return actions.filter((hold) => hold.action === 'HOLD_FEE' && hold.targetType === 'LEAD'
    && !actions.some((later) => Number(later.id) > Number(hold.id)
      && (((later.action === 'HOLD_FEE' || later.action === 'RELEASE_FEE') && later.targetType === 'LEAD' && later.target === hold.target) || later.action === 'BLOCK_AFFILIATE')));
}

/** Joriy jazo (`AdminSellerService.sanctions`): faol ushlash — HOLD (eng eskisidan); 30 kun ichida ogohlantirish — WARNING (oxirgisidan). */
function sanctionOf(actions: readonly FraudAction[], now: number): SellerSanction | null {
  const holds = activeHolds(actions);
  if (holds.length) return { kind: 'HOLD', since: holds.map((hold) => hold.createdAt).sort()[0] };
  const warns = actions.filter((action) => action.action === 'WARN' && Date.parse(action.createdAt) >= now - WARNING_DAYS * DAY).map((action) => action.createdAt).sort();
  return warns.length ? { kind: 'WARNING', since: warns[warns.length - 1] } : null;
}

/** Ushlangan haq: summa — lidning kutilgan haqi (namunada — ushlash yozuvidagi summa), 50 qatorgacha, eskisi oldin. */
function heldFeesOf(actions: readonly FraudAction[]): SellerHeldFees {
  const { store } = mockFraudSnapshot();
  const items = activeHolds(actions).map((hold) => {
    const fee = store.holds.find((item) => item.leadId === hold.target);
    const streamId = FRAUD_LEADS[hold.target];
    return { leadId: hold.target, streamCode: streamId ? FRAUD_STREAMS[streamId]?.code ?? null : null, amount: fee?.amount ?? null, since: hold.createdAt, reason: hold.reason };
  });
  return { count: items.length, amount: items.reduce((sum, item) => sum + (item.amount ?? 0), 0), items: items.slice(0, 50) };
}

/** `AffiliateQualityRulesDto` (BE-83 dan `salePercent` ham: sozlamada 0 — `null`). */
const rulesOf = (): RatingRules => mockRatingRules();

const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part * 100) / whole) : null);

/** Backend `sellerQuality`. */
function qualityOf(leads: number, valid: number, confirmed: number, rules: RatingRules): StreamQuality {
  if (leads < rules.minLeads) return 'NOT_RATED';
  if (valid * 100 < rules.validPercent * leads || valid === 0 || confirmed * 100 < rules.confirmPercent * valid) return 'LOW';
  return 'OK';
}

/** Firibgarlik namunasidagi sahifalar: tekshiruv davridagi sonlar (64 lid, yaroqli 34, tasdiq 7 — hodisa #12 dalili). */
const CHECK_COUNTS: Record<string, { leads: number; valid: number; confirmed: number }> = {
  '501': { leads: 64, valid: 34, confirmed: 7 },
  '502': { leads: 23, valid: 20, confirmed: 9 },
  '503': { leads: 41, valid: 36, confirmed: 14 },
  '504': { leads: 0, valid: 0, confirmed: 0 },
  '505': { leads: 12, valid: 7, confirmed: 2 },
};

/**
 * `AffiliateStreamQualityDto` (id kamayishi bo'yicha): davr boshi — oxirgi `windowDays` yoki shu sahifadagi oxirgi
 * yopilgan sifat hodisasi (`fraud_incident.closed_at`) dan keyin; `warnedAt` — sahifaga oxirgi ogohlantirish;
 * to'xtatilgan — firibgarlik qarori (`stoppedBy: FRAUD`) yoki blok (`stoppedBy: null`).
 */
function streamsQuality(user: MockAccount, cookies: Cookies, actions: readonly FraudAction[], rules: RatingRules, now: number): SellerStreamQuality[] {
  const windowStart = now - rules.windowDays * DAY;
  const { store } = mockFraudSnapshot();
  const lastClosed = (streamId: string) => store.incidents
    .filter((incident) => incident.rule === 'QUALITY' && incident.status !== 'OPEN' && incident.streamId === streamId && incident.affiliateId === user.id && incident.closedAt)
    .map((incident) => Date.parse(incident.closedAt ?? ''))
    .sort((a, b) => b - a)
    .at(0);
  const blocked = actions.some((action) => action.action === 'BLOCK_AFFILIATE');
  const to = tashkentDate(now);
  const stats = mockStreamStats(user, cookies, addDays(to, -(rules.windowDays - 1)), to);
  return streamsOf(user)
    .map((stream): SellerStreamQuality => {
      const own = actions.filter((action) => action.targetType === 'STREAM' && action.target === stream.id);
      const lastWarn = own.filter((action) => action.action === 'WARN').map((action) => Date.parse(action.createdAt)).sort((a, b) => b - a).at(0);
      const lastStop = own.filter((action) => action.action === 'STOP_STREAM').at(-1);
      const resumed = lastStop ? own.some((action) => action.action === 'RESUME_STREAM' && Number(action.id) > Number(lastStop.id)) : false;
      const fraudStopped = Boolean(lastStop) && !resumed;
      const status = blocked || fraudStopped || stream.status === 'STOPPED' ? 'STOPPED' : 'ACTIVE';
      const row = stats.find((item) => item.key === stream.code);
      const counts = CHECK_COUNTS[stream.id] ?? { leads: row?.leads ?? 0, valid: row?.validLeads ?? 0, confirmed: row?.confirmed ?? 0 };
      return {
        streamId: stream.id,
        code: stream.code,
        productId: stream.productId,
        status,
        // Backend: `admin_stopped_at` — ADMIN, `fraud_stopped_at` — FRAUD; blok bilan yoki sotuvchi o'zi to'xtatgan — null
        // (blok `fraud_stopped_at` qo'ymaydi). Admin to'xtatishi («Sahifalar») bu namunada yo'q.
        stoppedBy: status === 'STOPPED' && fraudStopped ? 'FRAUD' : null,
        from: new Date(Math.max(windowStart, lastClosed(stream.id) ?? windowStart)).toISOString(),
        leads: counts.leads,
        validLeads: counts.valid,
        confirmed: counts.confirmed,
        validRate: percent(counts.valid, counts.leads),
        confirmRate: percent(counts.confirmed, counts.valid),
        quality: qualityOf(counts.leads, counts.valid, counts.confirmed, rules),
        warnedAt: lastWarn !== undefined ? new Date(lastWarn).toISOString() : null,
      };
    })
    .sort((a, b) => Number(b.streamId) - Number(a.streamId) || b.streamId.localeCompare(a.streamId))
    .slice(0, 100);
}

function overviewOf(user: MockAccount, cookies: Cookies): SellerOverview & { rules: RatingRules } {
  const { now } = mockFraudSnapshot();
  const actions = ownActions(user.id);
  const rules = rulesOf();
  return { sanction: sanctionOf(actions, now), heldFees: heldFeesOf(actions), streams: streamsQuality(user, cookies, actions, rules, now), rules };
}

export const sellerQualityHandlers: HttpHandler[] = [
  http.get(BASE, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const errors = queryErrors(url);
    if (errors.length) return invalid(errors);
    const failure = await scenario(cookies);
    if (failure) return failure;
    const page = Number(url.searchParams.get('page') ?? 1);
    const limit = Number(url.searchParams.get('limit') ?? 20);
    const items = ownActions(user.id).reverse().map(measureOf);
    return ok({ items: items.slice((page - 1) * limit, page * limit), total: items.length, page, limit, totalPages: Math.ceil(items.length / limit) });
  }),

  http.get(`${BASE}/overview`, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const failure = await scenario(cookies);
    if (failure) return failure;
    return ok(overviewOf(user, cookies));
  }),

  // BE-65 `GET /affiliate/quality`: hamma sahifalar birga (davr — oxirgi `windowDays`), ogohlantirishlar, jazo, ushlangan
  // haq (soni va summasi) va oxirgi 10 chora; BE-83 — kunlik reyting (oxirgisi va 30 kunlik tarix). Query DTO yo'q —
  // parametrlar e'tiborsiz (backend kabi 400 emas).
  http.get(`${API}/affiliate/quality`, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const failure = (await scenario(cookies)) ?? (await mockSellerRatingFailure(cookies));
    if (failure) return failure;
    const rating = mockSellerRatingFields(user, cookies);
    const { now } = mockFraudSnapshot();
    const actions = ownActions(user.id);
    const overview = overviewOf(user, cookies);
    const from = now - overview.rules.windowDays * DAY;
    const sum = (field: 'leads' | 'validLeads' | 'confirmed') => overview.streams.reduce((total, stream) => total + stream[field], 0);
    const [leads, validLeads, confirmed] = [sum('leads'), sum('validLeads'), sum('confirmed')];
    const warns = actions.filter((action) => action.action === 'WARN');
    const history = [...actions].reverse().map(measureOf);
    // Eski backend (`legacy`): reyting maydonlari ham, `rules.salePercent` ham yo'q.
    const { salePercent, ...legacyRules } = overview.rules;
    return ok({
      from: new Date(from).toISOString(),
      to: new Date(now).toISOString(),
      rules: rating ? { ...legacyRules, salePercent } : legacyRules,
      leads,
      validLeads,
      confirmed,
      validRate: percent(validLeads, leads),
      confirmRate: percent(confirmed, validLeads),
      quality: qualityOf(leads, validLeads, confirmed, overview.rules),
      warnings: {
        total: warns.length,
        inPeriod: warns.filter((action) => Date.parse(action.createdAt) >= from).length,
        lastAt: warns.at(-1)?.createdAt ?? null,
      },
      sanction: overview.sanction,
      heldFees: { count: overview.heldFees.count, amount: overview.heldFees.amount },
      measures: history.slice(0, 10),
      measuresTotal: history.length,
      ...rating,
    });
  }),
];
