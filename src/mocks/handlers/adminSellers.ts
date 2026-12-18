import { http, type HttpHandler } from 'msw';
import { FRAUD_RULES } from '../../features/adminFraud/model/fraudTypes';
import { db } from '../db';
import { SELLER_HOLD, SELLER_PROFILE, streamSeed } from '../fixtures/adminSellers';
import { AFFILIATE_ROWS, STREAMS as METRIC_STREAMS } from '../fixtures/metrics';
import { allMockAccounts, type MockAccount } from '../fixtures/users';
import { API, fail, ok, pageOf, periodError, tashkentDate } from '../utils';
import { streamsOf } from './affiliate';
import { mockSelfEmployedOf, mockSellerAvailable } from './financeWithdrawals';
import { addMockFraudAction, mockFraudActionsOf } from './fraud';
import { leadRow, platformMetrics } from './metrics';
import { audit, guard, invalid, targetOf, view } from './staff';

/**
 * Admin «Sotuvchilar» (FE-35) — taklif endpointlari (docs/api-taklif/fe-35-admin-sotuvchilar.md, backendda hali yo'q):
 * `GET /admin/sellers`, `GET /admin/sellers/{id}`, `…/ledger`, `…/api-keys`, `…/api-keys/{keyId}/revoke`, `…/fee-hold`,
 * `…/fee-hold/release`, `GET /admin/streams`, `POST /admin/streams/{id}/pause|resume`. Faqat ADMIN va SUPERADMIN.
 * Statistika — BE-46 mock'i (`platformMetrics`) bilan bir manba, mavjud balans — FE-20/BE-22 mock'i, blok — FE-15 mock'i.
 */

const STATUSES = ['ACTIVE', 'WARNING', 'HOLD', 'BLOCKED'] as const;
const SORTS = ['leads', 'validRate', 'approveRate', 'saleRate', 'balance'] as const;
const SE_FILTERS = ['VERIFIED', 'NOT_VERIFIED'];
const STREAM_VIEWS = ['ACTIVE', 'STOPPED', 'NO_STOCK'] as const;
const PRODUCT_PRICE: Record<string, number> = { '501': 262_000, '502': 221_000, '503': 323_000, '504': 180_000 };
const DEFAULT_PRODUCT = { productId: '501', product: 'Simsiz quloqchinlar' };
const DAY = 86_400_000;

type StatsRow = ReturnType<typeof leadRow>;
type Sanction = { kind: 'WARNING' | 'HOLD'; since: string; until: string | null; by: string | null; reason: string | null };

interface StreamState {
  pause: { at: string; by: string; reason: string; kind: 'ADMIN' } | null;
}

/** Mock holati: sahifani to'xtatish, haqni ushlash tafsiloti (seed `resetMockAdminSellers` bilan qaytadi). */
let streamState = new Map<string, StreamState>();
let holdMeta = new Map<string, { until: string | null; by: string | null; reason: string | null }>();

export function resetMockAdminSellers(): void {
  streamState = new Map();
  holdMeta = new Map();
}

const reasonOf = async (request: Request) => {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  return { body, reason: typeof body.reason === 'string' ? body.reason.trim() : '' };
};
const needReason = () => invalid('reason', 'reason — sabab majburiy');
const conflict = (code: string, message: string) => fail(409, code, message);

const sellerAccounts = () => allMockAccounts().filter((account) => account.role === 'AFFILIATE' && !account.isDeleted);
const sellerById = (id: unknown) => {
  const account = targetOf(id);
  return account?.role === 'AFFILIATE' ? account : null;
};

/** Jazo: ushlash (sotuvchi bo'yicha) — saqlangan; ogohlantirish — choralar tarixidagi oxirgi `WARN`. */
function sanctionOf(account: MockAccount): Sanction | null {
  if (account.isBlocked) return null;
  const stored = account.seller?.sanction;
  if (stored) return { kind: stored.kind, since: stored.since, until: null, by: null, reason: null, ...(stored.kind === 'HOLD' ? holdMeta.get(account.id) : {}) };
  const warn = mockFraudActionsOf(account.id).find((action) => action.action === 'WARN');
  return warn ? { kind: 'WARNING', since: warn.createdAt, until: null, by: warn.actorName ?? null, reason: warn.reason } : null;
}

const statusOf = (account: MockAccount): (typeof STATUSES)[number] => (account.isBlocked ? 'BLOCKED' : sanctionOf(account)?.kind ?? 'ACTIVE');

function selfEmployedOf(id: string) {
  const item = mockSelfEmployedOf(id);
  if (!item) return { status: 'NONE', applicationId: null, submittedAt: null, pinflLast4: null, activity: null, checkedAt: null };
  return { ...item, status: item.status === 'SUPERSEDED' ? 'PENDING' : item.status, applicationId: item.id };
}

const balanceOf = (account: MockAccount) => ({
  available: mockSellerAvailable(account.id) ?? 0,
  // Bloklashda ushlab turilgan haq bekor qilinadi.
  hold: account.isBlocked ? 0 : SELLER_HOLD[account.id] ?? 0,
  at: new Date().toISOString(),
});

/** BE-46 `groupBy=AFFILIATE` qatorlari — «Hisobot: sotuvchi» bilan bir xil sonlar. */
function statsOf(from: string, to: string, productId: string | null): Map<string, StatsRow> {
  const url = new URL('http://mock/admin/metrics');
  url.searchParams.set('groupBy', 'AFFILIATE');
  url.searchParams.set('from', from);
  url.searchParams.set('to', to);
  if (productId) url.searchParams.set('productId', productId);
  return new Map(platformMetrics(url).leads.rows.map((row) => [String(row.key), row as StatsRow]));
}

const statsDto = (row: StatsRow | undefined) => (row ? {
  clicks: row.clicks, leads: row.leads, invalid: row.invalid, duplicates: row.duplicates, validLeads: row.validLeads, validLeadRate: row.validLeadRate,
  confirmed: row.confirmed, approveRate: row.approveRate, delivered: row.delivered, refused: row.refused, saleRate: row.saleRate,
  inTransit: row.inTransit, inReview: row.inReview, affiliateIncome: row.affiliateIncome, epc: row.epc,
} : null);

// ── Sahifalar (oqimlar) ──

const codesOf = (account: MockAccount) => [...new Set([...(account.seller?.codes ?? []), ...(METRIC_STREAMS[account.id] ?? []).map((item) => item.code)])];

/** Barqaror sahifa ID si: hisoblar tartibida (mock seed'i o'zgarmaydi). */
function streamIds(): Map<string, string> {
  const ids = new Map<string, string>();
  sellerAccounts().forEach((account) => codesOf(account).forEach((code) => ids.set(code, String(7001 + ids.size))));
  return ids;
}

function streamsOfSeller(account: MockAccount, stats: Map<string, StatsRow>, ids: Map<string, string>) {
  const codes = codesOf(account);
  const product = AFFILIATE_ROWS[account.id] ?? DEFAULT_PRODUCT;
  const row = stats.get(account.id);
  const seeds = codes.map(streamSeed);
  const weightSum = seeds.reduce((sum, seed) => sum + seed.weight, 0);
  const firstWeighted = seeds.findIndex((seed) => seed.weight > 0);
  /** Sotuvchi qatorini sahifalarga ulush bo'yicha bo'lish (qoldiq — birinchisiga): yig'indisi natijaga teng. */
  const split = (total: number | null | undefined, index: number) => {
    const value = total ?? 0;
    if (!weightSum) return index === 0 ? value : 0;
    const parts = seeds.map((seed) => Math.floor((value * seed.weight) / weightSum));
    const rest = value - parts.reduce((sum, part) => sum + part, 0);
    return parts[index] + (index === firstWeighted ? rest : 0);
  };
  return codes.map((code, index) => {
    const seed = seeds[index];
    const state = streamState.get(code)?.pause ?? null;
    const seedPause = streamState.has(code) ? null : seed.pause;
    const pause = state ?? (seedPause ? { at: new Date(Date.now() - seedPause.daysAgo * DAY).toISOString(), by: seedPause.by, reason: seedPause.reason, kind: 'ADMIN' as const } : null);
    const block = account.isBlocked ? account.seller?.block ?? null : null;
    const stop = pause ?? (account.isBlocked ? { at: block?.at ?? new Date().toISOString(), by: block?.by ?? null, reason: block?.reason ?? null, kind: 'BLOCK' as const } : null);
    const price = (PRODUCT_PRICE[product.productId] ?? 0) + seed.markup;
    return {
      id: ids.get(code) ?? code,
      code,
      link: `https://elchi.example/${code}`,
      affiliateId: account.id,
      affiliateName: account.name,
      productId: product.productId,
      productName: product.product,
      salePrice: price,
      markup: seed.markup,
      status: stop ? 'STOPPED' : 'ACTIVE',
      stop,
      // Offer qoldig'i 0 (katalog) yoki namunadagi belgi — landing buyurtma qabul qilmaydi.
      outOfStock: seed.outOfStock || db.offers.find((offer) => offer.productId === product.productId)?.stock === 0,
      integrations: seed.integrations,
      clicks: split(row?.clicks, index),
      leads: split(row?.leads, index),
      sales: split(row?.delivered, index),
      createdAt: new Date(Date.now() - seed.createdDaysAgo * DAY - 3_600_000).toISOString(),
    };
  });
}

type StreamDto = ReturnType<typeof streamsOfSeller>[number];
const viewOf = (stream: StreamDto) => (stream.status === 'STOPPED' ? 'STOPPED' : stream.outOfStock ? 'NO_STOCK' : 'ACTIVE');

/** Sahifa holati o'zgargach — mock seed pauzasi bir marta o'qiladi, keyin holat saqlanadi. */
function setPause(code: string, pause: StreamState['pause']) {
  streamState.set(code, { pause });
}

function findStream(id: unknown) {
  const ids = streamIds();
  const code = [...ids.entries()].find(([, value]) => value === String(id))?.[0];
  const owner = code ? sellerAccounts().find((account) => codesOf(account).includes(code)) : undefined;
  if (!code || !owner) return null;
  const today = tashkentDate(Date.now());
  const stream = streamsOfSeller(owner, statsOf(today, today, null), ids).find((item) => item.code === code);
  return stream ? { code, owner, stream } : null;
}

// ── Ro'yxat qatori va karta ──

function rowOf(account: MockAccount, stats: Map<string, StatsRow>, ids: Map<string, string>) {
  const streams = streamsOfSeller(account, stats, ids);
  const sanction = sanctionOf(account);
  const se = selfEmployedOf(account.id);
  return {
    id: account.id,
    name: account.name,
    phone: account.phone,
    status: statusOf(account),
    statusSince: account.isBlocked ? account.seller?.block?.at ?? null : sanction?.since ?? null,
    streams: streams.length,
    stoppedStreams: streams.filter((item) => item.status === 'STOPPED').length,
    offerVersion: SELLER_PROFILE[account.id]?.offerVersion ?? '1.2',
    selfEmployed: { status: se.status, applicationId: se.applicationId, submittedAt: se.submittedAt },
    stats: statsDto(stats.get(account.id)),
    balance: balanceOf(account),
    createdAt: view(account).createdAt,
  };
}

type Row = ReturnType<typeof rowOf>;

function matchesSearch(account: MockAccount, query: string) {
  const text = query.trim().toLowerCase();
  if (!text) return true;
  const digits = text.replace(/\D/g, '');
  return account.name.toLowerCase().includes(text)
    || account.id.toLowerCase() === text
    || (digits.length >= 3 && account.phone.replace(/\D/g, '').includes(digits))
    || codesOf(account).some((code) => code.toLowerCase().includes(text));
}

const rateKey = (value: number | null | undefined) => (typeof value === 'number' ? value : 101);
function compare(sort: (typeof SORTS)[number]) {
  return (a: Row, b: Row) => {
    const primary = sort === 'leads' ? (b.stats?.leads ?? 0) - (a.stats?.leads ?? 0)
      : sort === 'balance' ? (b.balance.available ?? 0) - (a.balance.available ?? 0)
        : sort === 'validRate' ? rateKey(a.stats?.validLeadRate) - rateKey(b.stats?.validLeadRate)
          : sort === 'approveRate' ? rateKey(a.stats?.approveRate) - rateKey(b.stats?.approveRate)
            : rateKey(a.stats?.saleRate) - rateKey(b.stats?.saleRate);
    return primary || a.name.localeCompare(b.name);
  };
}

function profileOf(account: MockAccount) {
  const createdAt = view(account).createdAt;
  const extra = SELLER_PROFILE[account.id];
  const block = account.isBlocked ? account.seller?.block ?? null : null;
  return {
    id: account.id,
    name: account.name,
    phone: account.phone,
    status: statusOf(account),
    createdAt,
    sanction: sanctionOf(account),
    block: account.isBlocked ? { at: block?.at ?? createdAt, by: block?.by ?? null, reason: block?.reason ?? null } : null,
    selfEmployed: selfEmployedOf(account.id),
    balance: balanceOf(account),
    offer: { version: extra?.offerVersion ?? '1.2', acceptedAt: createdAt },
    payoutCard: extra?.card ? { ...extra.card, addedAt: new Date(Date.parse(createdAt) + DAY).toISOString() } : null,
    phoneVerifiedAt: createdAt,
  };
}

/** Balans yozuvlari: yetkazilgan buyurtma haqi, qaytarilgani, Elchi o'tkazmasi va pul yechish (namuna). */
function ledgerOf(account: MockAccount) {
  const hold = SELLER_HOLD[account.id] ?? 0;
  const available = mockSellerAvailable(account.id) ?? 0;
  if (!hold && !available) return [];
  const codes = codesOf(account);
  const code = (index: number) => codes[index % Math.max(1, codes.length)] ?? null;
  const at = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
  const entries = [
    { kind: 'DELIVERED', leadId: '1276', amount: 32_500, column: 'HOLD', streamCode: code(0), markup: 0, at: at(2) },
    { kind: 'DELIVERED', leadId: '1270', amount: 57_500, column: 'HOLD', streamCode: code(1), markup: 25_000, at: at(5) },
    { kind: 'TRANSFER', leadId: null, amount: 245_000, column: 'AVAILABLE', streamCode: null, markup: null, at: at(26) },
    { kind: 'WITHDRAWAL', leadId: null, amount: -500_000, column: 'PAID', streamCode: null, markup: null, at: at(50) },
    { kind: 'REVERSAL', leadId: '1190', amount: -32_500, column: 'REVERSED', streamCode: code(0), markup: null, at: at(74) },
    { kind: 'DELIVERED', leadId: '1184', amount: 32_500, column: 'AVAILABLE', streamCode: code(0), markup: 0, at: at(98) },
    { kind: 'DELIVERED', leadId: '1172', amount: 57_500, column: 'AVAILABLE', streamCode: code(1), markup: 25_000, at: at(122) },
  ];
  return entries.map((entry, index) => ({ id: `${account.id}-L${(index + 1).toString()}`, ...entry }));
}

function integrationsOf(account: MockAccount) {
  const keys = db.apiKeys.filter((key) => key.ownerId === account.id);
  const own = streamsOf(account).filter((stream) => stream.postbackUrl || stream.hasCapiToken);
  const ownIds = new Set(own.map((stream) => stream.id));
  const postbacks = db.postbacks.filter((row) => ownIds.has(row.streamId));
  const capi = db.capiDeliveries.filter((row) => ownIds.has(row.streamId));
  const failed = postbacks.filter((row) => row.status === 'FAILED').sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  return {
    items: keys.map((key) => ({ id: key.id, name: key.name ?? key.prefix, last4: key.last4, createdAt: key.createdAt, revokedAt: key.revokedAt })),
    journal: own.length ? {
      streamCode: own[0].code,
      at: new Date().toISOString(),
      postback: postbacks.filter((row) => row.status === 'SENT').length,
      capi: capi.filter((row) => row.status === 'SENT').length,
      lastError: failed ? { at: failed.createdAt, leadId: failed.leadId, attempts: `${failed.attempts.toString()}/5`, status: failed.responseCode } : null,
    } : null,
  };
}

function periodOf(url: URL) {
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  return { from: from ?? '', to: to ?? '', error: periodError(from, to, 366) };
}

export const adminSellersHandlers: HttpHandler[] = [
  // Ro'yxat: davr (BE-46 bilan bir xil sonlar), holat, JShShIR, mahsulot, qidiruv (ism, telefon, ID, sahifa kodi), saralash.
  // `counts` va `notVerified` — hamma sotuvchilar bo'yicha (filtrlarsiz): holat kartalari doim to'liq ko'rinadi.
  http.get(`${API}/admin/sellers`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const { from, to, error } = periodOf(url);
    if (error) return error;
    const status = url.searchParams.get('status');
    const sort = url.searchParams.get('sort') ?? 'leads';
    const selfEmployed = url.searchParams.get('selfEmployed');
    const productId = url.searchParams.get('productId');
    const search = url.searchParams.get('search') ?? '';
    if (status && !(STATUSES as readonly string[]).includes(status)) return invalid('status', `status must be one of the following values: ${STATUSES.join(', ')}`);
    if (!(SORTS as readonly string[]).includes(sort)) return invalid('sort', `sort must be one of the following values: ${SORTS.join(', ')}`);
    if (selfEmployed && !SE_FILTERS.includes(selfEmployed)) return invalid('selfEmployed', 'selfEmployed must be one of the following values: VERIFIED, NOT_VERIFIED');
    const stats = statsOf(from, to, productId);
    const ids = streamIds();
    const accounts = sellerAccounts();
    const all = accounts.map((account) => ({ account, row: rowOf(account, stats, ids) }));
    const rows = all
      .filter(({ account }) => !productId || stats.has(account.id))
      .filter(({ row }) => !status || row.status === status)
      .filter(({ row }) => !selfEmployed || (selfEmployed === 'VERIFIED') === (row.selfEmployed.status === 'VERIFIED'))
      .filter(({ account }) => matchesSearch(account, search))
      .map(({ row }) => row)
      .sort(compare(sort as (typeof SORTS)[number]));
    const counts = { ALL: all.length, ACTIVE: 0, WARNING: 0, HOLD: 0, BLOCKED: 0 };
    all.forEach(({ row }) => { counts[row.status] += 1; });
    const notVerified = { NONE: 0, PENDING: 0, REJECTED: 0 };
    all.forEach(({ row }) => {
      const state = row.selfEmployed.status;
      if (state === 'NONE' || state === 'PENDING') notVerified[state] += 1;
      if (state === 'REJECTED' || state === 'REVOKED') notVerified.REJECTED += 1;
    });
    const page = pageOf(rows, url, 25);
    return ok({ items: page.items, total: page.total, page: page.page, limit: page.limit, counts, notVerified });
  }),

  http.get(`${API}/admin/sellers/:id`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const account = sellerById(params.id);
    return account ? ok(profileOf(account)) : fail(404, 'SELLER_NOT_FOUND', 'Sotuvchi topilmadi');
  }),

  http.get(`${API}/admin/sellers/:id/ledger`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const account = sellerById(params.id);
    if (!account) return fail(404, 'SELLER_NOT_FOUND', 'Sotuvchi topilmadi');
    return ok(pageOf(ledgerOf(account), new URL(request.url), 20));
  }),

  // Haqni ushlab turish: qoida, 1–30 kun, sabab — majburiy; bloklangan yoki allaqachon ushlangan — 409.
  http.post(`${API}/admin/sellers/:id/fee-hold`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies);
    if (denied) return denied;
    const account = sellerById(params.id);
    if (!account?.seller) return fail(404, 'SELLER_NOT_FOUND', 'Sotuvchi topilmadi');
    const { body, reason } = await reasonOf(request);
    if (typeof body.rule !== 'string' || !(FRAUD_RULES as readonly string[]).includes(body.rule)) return invalid('rule', 'rule noto‘g‘ri');
    if (typeof body.days !== 'number' || !Number.isInteger(body.days) || body.days < 1 || body.days > 30) return invalid('days', 'days — 1 dan 30 gacha butun son');
    if (!reason) return needReason();
    if (account.isBlocked) return conflict('SELLER_BLOCKED', 'Sotuvchi bloklangan');
    if (account.seller.sanction?.kind === 'HOLD') return conflict('FEE_ALREADY_HELD', 'Sotuvchi haqi allaqachon ushlab turilgan');
    const now = new Date().toISOString();
    account.seller.sanction = { kind: 'HOLD', since: now };
    holdMeta.set(account.id, { until: new Date(Date.now() + body.days * DAY).toISOString(), by: actor.name, reason });
    addMockFraudAction({ incidentId: null, action: 'HOLD_FEE', rule: body.rule as (typeof FRAUD_RULES)[number], targetType: 'AFFILIATE', target: account.id, affiliateId: account.id, actorId: actor.id, reason, evidence: { days: body.days } });
    audit(actor, 'seller.fee.hold', account, { reason, rule: body.rule, days: body.days });
    return ok(profileOf(account), 201);
  }),

  http.post(`${API}/admin/sellers/:id/fee-hold/release`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies);
    if (denied) return denied;
    const account = sellerById(params.id);
    if (!account?.seller) return fail(404, 'SELLER_NOT_FOUND', 'Sotuvchi topilmadi');
    const { reason } = await reasonOf(request);
    if (!reason) return needReason();
    if (account.seller.sanction?.kind !== 'HOLD') return conflict('FEE_NOT_HELD', 'Sotuvchi haqi ushlab turilmagan');
    account.seller.sanction = null;
    holdMeta.delete(account.id);
    addMockFraudAction({ incidentId: null, action: 'RELEASE_FEE', rule: null, targetType: 'AFFILIATE', target: account.id, affiliateId: account.id, actorId: actor.id, reason, evidence: {} });
    audit(actor, 'seller.fee.release', account, { reason });
    return ok(profileOf(account));
  }),

  http.get(`${API}/admin/sellers/:id/api-keys`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const account = sellerById(params.id);
    if (!account) return fail(404, 'SELLER_NOT_FOUND', 'Sotuvchi topilmadi');
    return ok(integrationsOf(account));
  }),

  http.post(`${API}/admin/sellers/:id/api-keys/:keyId/revoke`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies);
    if (denied) return denied;
    const account = sellerById(params.id);
    const key = db.apiKeys.find((item) => item.id === String(params.keyId) && item.ownerId === account?.id);
    if (!account || !key) return fail(404, 'NOT_FOUND', 'Kalit topilmadi');
    const { reason } = await reasonOf(request);
    if (!reason) return needReason();
    if (key.revokedAt) return conflict('API_KEY_REVOKED', 'Kalit allaqachon bekor qilingan');
    key.revokedAt = new Date().toISOString();
    audit(actor, 'seller.api-key.revoke', account, { reason, key: key.name ?? key.prefix });
    return ok({ id: key.id, name: key.name ?? key.prefix, last4: key.last4, createdAt: key.createdAt, revokedAt: key.revokedAt });
  }),

  // Hamma sahifalar yoki bitta sotuvchiniki. `counts` — sotuvchi va mahsulot filtri bo'yicha (holat va qidiruvsiz).
  http.get(`${API}/admin/streams`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const { from, to, error } = periodOf(url);
    if (error) return error;
    const status = url.searchParams.get('status');
    if (status && !(STREAM_VIEWS as readonly string[]).includes(status)) return invalid('status', `status must be one of the following values: ${STREAM_VIEWS.join(', ')}`);
    const affiliateId = url.searchParams.get('affiliateId');
    const productId = url.searchParams.get('productId');
    const search = (url.searchParams.get('search') ?? '').trim().toLowerCase();
    const stats = statsOf(from, to, null);
    const ids = streamIds();
    const scoped = sellerAccounts()
      .filter((account) => !affiliateId || account.id === affiliateId)
      .flatMap((account) => streamsOfSeller(account, stats, ids).map((stream) => ({ stream, account })))
      .filter(({ stream }) => !productId || stream.productId === productId);
    const counts = { ALL: scoped.length, ACTIVE: 0, STOPPED: 0, NO_STOCK: 0 };
    scoped.forEach(({ stream }) => { counts[viewOf(stream)] += 1; });
    const digits = search.replace(/\D/g, '');
    const items = scoped
      .filter(({ stream }) => !status || viewOf(stream) === status)
      .filter(({ stream, account }) => !search || stream.code.toLowerCase().includes(search) || account.name.toLowerCase().includes(search)
        || (digits.length >= 3 && account.phone.replace(/\D/g, '').includes(digits)))
      .map(({ stream }) => stream)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.leads - a.leads);
    const page = pageOf(items, url, 25);
    return ok({ items: page.items, total: page.total, page: page.page, limit: page.limit, counts });
  }),

  // To'xtatish: sabab majburiy (400); allaqachon to'xtagan — 409. Choralar tarixiga `STOP_STREAM`, auditga yoziladi.
  http.post(`${API}/admin/streams/:id/pause`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies);
    if (denied) return denied;
    const found = findStream(params.id);
    if (!found) return fail(404, 'NOT_FOUND', 'Sahifa topilmadi');
    const { reason } = await reasonOf(request);
    if (!reason) return needReason();
    if (found.stream.status === 'STOPPED') return conflict('STREAM_ALREADY_STOPPED', 'Sahifa allaqachon to‘xtatilgan');
    setPause(found.code, { at: new Date().toISOString(), by: actor.name, reason, kind: 'ADMIN' });
    addMockFraudAction({ incidentId: null, action: 'STOP_STREAM', rule: null, targetType: 'STREAM', target: found.stream.id, affiliateId: found.owner.id, actorId: actor.id, reason, evidence: {} }, found.code);
    audit(actor, 'stream.pause', found.owner, { reason, code: found.code });
    return ok(findStream(params.id)?.stream);
  }),

  // Yoqish: sabab majburiy; sotuvchi bloklangan — 409 (blokdan chiqarish bilan qaytadi); to'xtatilmagan — 409.
  http.post(`${API}/admin/streams/:id/resume`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies);
    if (denied) return denied;
    const found = findStream(params.id);
    if (!found) return fail(404, 'NOT_FOUND', 'Sahifa topilmadi');
    const { reason } = await reasonOf(request);
    if (!reason) return needReason();
    if (found.owner.isBlocked) return conflict('STREAM_OWNER_BLOCKED', 'Sotuvchi bloklangan — avval blokdan chiqaring');
    if (found.stream.stop?.kind !== 'ADMIN') return conflict('STREAM_NOT_STOPPED', 'Sahifa to‘xtatilmagan');
    setPause(found.code, null);
    audit(actor, 'stream.resume', found.owner, { reason, code: found.code });
    return ok(findStream(params.id)?.stream);
  }),
];
