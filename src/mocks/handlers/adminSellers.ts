import { http, type HttpHandler } from 'msw';
import type { FraudAction } from '../../features/adminFraud/model/fraudTypes';
import { FRAUD_RULES } from '../../features/adminFraud/model/fraudTypes';
import { db } from '../db';
import { SELLER_HOLD, SELLER_PROFILE, streamSeed } from '../fixtures/adminSellers';
import { AFFILIATE_ROWS, STREAMS as METRIC_STREAMS } from '../fixtures/metrics';
import { allMockAccounts, type MockAccount } from '../fixtures/users';
import { API, fail, ok, pageOf, tashkentDate } from '../utils';
import { streamsOf } from './affiliate';
import { mockReservedOf, mockSelfEmployedOf, mockSellerAvailable, mockWithdrawalsPageOf } from './financeWithdrawals';
import { addMockFraudAction, mockFraudActionsOf } from './fraud';
import { leadRow, platformMetrics } from './metrics';
import { audit, extraFields, guard, invalid, rejected, targetOf, view } from './staff';

/**
 * Admin «Sotuvchilar» (FE-35) — backend BE-55 (b0e9ab7) bilan bir xil: `GET /admin/sellers` (ro'yxat), `GET /admin/sellers/{id}`
 * (karta), `GET /admin/streams` (sahifalar), `POST /admin/streams/{id}/stop|resume`. Faqat ADMIN va SUPERADMIN. So'rovda
 * ortiqcha parametr yoki maydon — 400 «property X should not exist» (`forbidNonWhitelisted`). Statistika — BE-46 mock'i
 * (`platformMetrics`) bilan bir manba, mavjud balans — FE-20/BE-22 mock'i, blok — FE-15 mock'i.
 * Taklif endpointlari (backendda yo'q, docs/api-taklif/fe-35-admin-sotuvchilar.md): `…/ledger`, `…/api-keys`,
 * `…/api-keys/{keyId}/revoke`, `…/fee-hold`, `…/fee-hold/release`.
 * Farq: mock ID lari `U-0001` ko'rinishida — backend `:id` va `affiliateId` ni musbat son sifatida tekshiradi (400), mockda
 * `U-…` ID lar o'tkaziladi. Sahifa kliklari va lidlari «hamma vaqt» — mockda oxirgi 30 kun.
 */

const STATUSES = ['ACTIVE', 'WARNING', 'HOLD', 'BLOCKED'] as const;
const STREAM_STATUSES = ['ACTIVE', 'STOPPED'] as const;
const SELLER_QUERY = ['search', 'status', 'productId', 'from', 'to', 'page', 'limit'] as const;
const CARD_QUERY = ['from', 'to'] as const;
const STREAM_QUERY = ['affiliateId', 'productId', 'status', 'code', 'page', 'limit'] as const;
const STREAM_CODE = /^[A-Za-z0-9]{6}$/;
const BIGINT = /^[1-9]\d*$/;
const PRODUCT_PRICE: Record<string, number> = { '501': 262_000, '502': 221_000, '503': 323_000, '504': 180_000 };
const DEFAULT_PRODUCT = { productId: '501', product: 'Simsiz quloqchinlar' };
const DAY = 86_400_000;
/** Backend: davr sukuti — bugun va oldingi 29 kun; ko'pi bilan 92 kun. */
const DEFAULT_DAYS = 30;
const MAX_DAYS = 92;
/** Sifat chegarasi (TZ 7): kamida 50 lid; yaroqli ≥ 60% (barchadan), tasdiq ≥ 25% (yaroqlidan). */
const QUALITY = { minLeads: 50, valid: 60, confirm: 25 };

type StatsRow = ReturnType<typeof leadRow>;
type StopMark = { at: string; by: string | null; byName: string | null; reason: string | null };
type FieldError = { field: string; error: string };

interface StreamState {
  /** Admin belgisi (`admin_stopped_at`): sotuvchi blokdan chiqarilganda ham sahifa yopiq qoladi. */
  admin: StopMark | null;
  /** Firibgarlik qarori (`fraud_stopped_at`): qayta ochish faqat `overrideFraud: true` bilan. */
  fraud: StopMark | null;
}

/** Mock holati: sahifa belgilari, haqni ushlash tafsiloti (seed `resetMockAdminSellers` bilan qaytadi). */
let streamState = new Map<string, StreamState>();
let holdMeta = new Map<string, { until: string | null; by: string | null; reason: string | null }>();

export function resetMockAdminSellers(): void {
  streamState = new Map();
  holdMeta = new Map();
}

const bodyOf = async (request: Request): Promise<Record<string, unknown>> => {
  const body = (await request.json().catch(() => ({}))) as unknown;
  return body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : {};
};
const reasonOf = async (request: Request) => {
  const body = await bodyOf(request);
  return { body, reason: typeof body.reason === 'string' ? body.reason.trim() : '' };
};
const needReason = () => invalid('reason', 'reason — sabab majburiy');
const conflict = (code: string, message: string) => fail(409, code, message);
const notFound = (message: string) => fail(404, 'NOT_FOUND', message);

const sellerAccounts = () => allMockAccounts().filter((account) => account.role === 'AFFILIATE' && !account.isDeleted);
const sellerById = (id: unknown) => {
  const account = targetOf(id);
  return account?.role === 'AFFILIATE' && !account.isDeleted ? account : null;
};
const accountIdByName = (name: string | null) => (name ? allMockAccounts().find((item) => item.name === name)?.id ?? null : null);

// ── So'rov tekshiruvi (`ValidationPipe`) ──

/** Sahifalash: `page ≥ 1`, `1 ≤ limit ≤ 100`. */
function pagingErrors(url: URL): FieldError[] {
  const errors: FieldError[] = [];
  for (const [field, max] of [['page', null], ['limit', 100]] as const) {
    const raw = url.searchParams.get(field);
    if (raw === null) continue;
    const value = Number(raw);
    if (!Number.isInteger(value)) errors.push({ field, error: `${field} must be an integer number` });
    else if (value < 1) errors.push({ field, error: `${field} must not be less than 1` });
    else if (max !== null && value > max) errors.push({ field, error: `${field} must not be greater than ${max.toString()}` });
  }
  return errors;
}

/** `IsLeadBigintId`: musbat son. Mock sotuvchi ID lari (`U-0001`) — o'tkaziladi (fayl boshidagi farq). */
function bigintError(url: URL, field: string): FieldError[] {
  const raw = url.searchParams.get(field);
  return raw !== null && !BIGINT.test(raw) && !raw.startsWith('U-') ? [{ field, error: `${field} musbat son bo‘lishi kerak` }] : [];
}

const validDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
  && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

/** Backend `sellerPeriod`: ikkalasi yo'q — sukut; bittasi — 400; sana, tartib, 92 kun. Xato — biznes 400 (matn). */
function periodOf(url: URL): { period: { from: string; to: string }; error?: undefined } | { error: Response; period?: undefined } {
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  if (from === null && to === null) {
    const today = tashkentDate(Date.now());
    return { period: { from: addDays(today, 1 - DEFAULT_DAYS), to: today } };
  }
  if (from === null) return { error: invalid('from', 'from va to birga beriladi') };
  if (to === null) return { error: invalid('to', 'from va to birga beriladi') };
  if (!validDay(from)) return { error: invalid('from', 'from YYYY-MM-DD sana') };
  if (!validDay(to)) return { error: invalid('to', 'to YYYY-MM-DD sana') };
  if (from > to) return { error: invalid('from', 'from to dan katta bo‘lmasin') };
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY + 1;
  if (days > MAX_DAYS) return { error: invalid('to', `Davr ${MAX_DAYS.toString()} kundan oshmasin`) };
  return { period: { from, to } };
}

// ── Sotuvchi qatori ──

type Sanction = { kind: 'WARNING' | 'HOLD'; since: string };

/** Jazo: ushlash (sotuvchi bo'yicha) — saqlangan; ogohlantirish — choralar tarixidagi oxirgi `WARN`. */
function sanctionOf(account: MockAccount): Sanction | null {
  const stored = account.seller?.sanction;
  if (stored) return { kind: stored.kind, since: stored.since };
  const warn = mockFraudActionsOf(account.id).find((action) => action.action === 'WARN');
  return warn ? { kind: 'WARNING', since: warn.createdAt } : null;
}

/** Holat ustunligi: BLOCKED > HOLD > WARNING > ACTIVE. */
const statusOf = (account: MockAccount): (typeof STATUSES)[number] => (account.isBlocked ? 'BLOCKED' : sanctionOf(account)?.kind ?? 'ACTIVE');

/** JShShIR holati (finance): ariza yo'q — `NOT_SUBMITTED`. */
function selfEmployedStatusOf(id: string) {
  const item = mockSelfEmployedOf(id);
  if (!item) return 'NOT_SUBMITTED';
  return item.status === 'SUPERSEDED' ? 'PENDING' : item.status;
}

/** Ro'yxatdagi balans ustunlari (finance BALANCES): ushlab turilgan, mavjud, band, yechish mumkin. */
function balanceOf(account: MockAccount) {
  const available = mockSellerAvailable(account.id) ?? 0;
  const reserved = mockReservedOf(account.id);
  return {
    // Bloklashda ushlab turilgan haq bekor qilinadi.
    hold: account.isBlocked ? 0 : SELLER_HOLD[account.id] ?? 0,
    available,
    reserved,
    withdrawable: Math.max(0, available - reserved),
  };
}

/** BE-46 `groupBy=AFFILIATE` qatorlari — «Hisobot: sotuvchi» bilan bir xil sonlar (mahsulot filtrisiz). */
function statsOf(from: string, to: string): Map<string, StatsRow> {
  const url = new URL('http://mock/admin/metrics');
  url.searchParams.set('groupBy', 'AFFILIATE');
  url.searchParams.set('from', from);
  url.searchParams.set('to', to);
  return new Map(platformMetrics(url).leads.rows.map((row) => [String(row.key), row as StatsRow]));
}

/** BE-46 qatori (`platformRow`): daromad va EPC ro'yxatda hisoblanmaydi — `null`; davrda lid yo'q — nollar. */
function statsDto(id: string, row: StatsRow | undefined) {
  const value = (row ?? {}) as Partial<Record<string, number | null>>;
  const num = (key: string) => value[key] ?? 0;
  const orNull = (key: string) => value[key] ?? null;
  return {
    key: id,
    clicks: num('clicks'), leads: num('leads'), invalid: num('invalid'), duplicates: num('duplicates'), validLeads: num('validLeads'),
    noContact: orNull('noContact'), attempts: orNull('attempts'), worked: orNull('worked'),
    confirmed: num('confirmed'), delivered: num('delivered'), refused: num('refused'),
    validLeadRate: orNull('validLeadRate'), approveRate: orNull('approveRate'), saleRate: orNull('saleRate'),
    lostLeadRate: orNull('lostLeadRate'), firstCallMedianMinutes: orNull('firstCallMedianMinutes'), averageCheck: orNull('averageCheck'),
    affiliateIncome: null, epc: null,
  };
}

function qualityOf(stats: ReturnType<typeof statsDto>) {
  if (stats.leads < QUALITY.minLeads) return 'NOT_RATED';
  return stats.validLeads * 100 < QUALITY.valid * stats.leads || stats.confirmed * 100 < QUALITY.confirm * stats.validLeads ? 'LOW' : 'OK';
}

// ── Sahifalar (oqimlar) ──

const codesOf = (account: MockAccount) => [...new Set([...(account.seller?.codes ?? []), ...(METRIC_STREAMS[account.id] ?? []).map((item) => item.code)])];
const productOf = (account: MockAccount) => AFFILIATE_ROWS[account.id] ?? DEFAULT_PRODUCT;

/** Barqaror sahifa ID si: hisoblar tartibida (mock seed'i o'zgarmaydi). */
function streamIds(): Map<string, string> {
  const ids = new Map<string, string>();
  sellerAccounts().forEach((account) => codesOf(account).forEach((code) => ids.set(code, String(7001 + ids.size))));
  return ids;
}

/** Sahifa belgilari: saqlangan holat yoki seed (admin to'xtatgani, firibgarlik qarori). */
function marksOf(code: string): StreamState {
  const stored = streamState.get(code);
  if (stored) return stored;
  const seed = streamSeed(code);
  const mark = (value: { daysAgo: number; by: string; reason: string } | null): StopMark | null => (value ? {
    at: new Date(Date.now() - value.daysAgo * DAY).toISOString(), by: accountIdByName(value.by), byName: value.by, reason: value.reason,
  } : null);
  return { admin: mark(seed.pause), fraud: mark(seed.fraud) };
}

/** Kliklar va lidlar — sotuvchi qatoridan ulush bo'yicha (yig'indisi sotuvchinikiga teng). */
function streamsOfSeller(account: MockAccount, ids: Map<string, string>, lifetime: Map<string, StatsRow>) {
  const codes = codesOf(account);
  const product = productOf(account);
  const row = lifetime.get(account.id);
  const seeds = codes.map(streamSeed);
  const weightSum = seeds.reduce((sum, seed) => sum + seed.weight, 0);
  const firstWeighted = seeds.findIndex((seed) => seed.weight > 0);
  const split = (total: number | null | undefined, index: number) => {
    const value = total ?? 0;
    if (!weightSum) return index === 0 ? value : 0;
    const parts = seeds.map((seed) => Math.floor((value * seed.weight) / weightSum));
    const rest = value - parts.reduce((sum, part) => sum + part, 0);
    return parts[index] + (index === firstWeighted ? rest : 0);
  };
  return codes.map((code, index) => {
    const seed = seeds[index];
    const marks = marksOf(code);
    // Backend `stopOf`: admin belgisi, keyin firibgarlik qarori, keyin sotuvchi bloki (sanasiz).
    const stop = marks.admin ? { source: 'ADMIN' as const, at: marks.admin.at, by: marks.admin.by, byName: marks.admin.byName, reason: marks.admin.reason }
      : marks.fraud ? { source: 'FRAUD' as const, at: marks.fraud.at, by: marks.fraud.by, byName: marks.fraud.byName, reason: marks.fraud.reason }
        : account.isBlocked ? { source: 'SELLER_BLOCKED' as const, at: null, by: null, byName: null, reason: null } : null;
    return {
      id: ids.get(code) ?? code,
      code,
      link: `/${code}`,
      affiliateId: account.id,
      affiliateName: account.name,
      productId: product.productId,
      productName: product.product,
      template: 'STANDART',
      salePrice: (PRODUCT_PRICE[product.productId] ?? 0) + seed.markup,
      status: stop ? 'STOPPED' as const : 'ACTIVE' as const,
      stop,
      clicks: split(row?.clicks, index),
      leads: split(row?.leads, index),
      createdAt: new Date(Date.now() - seed.createdDaysAgo * DAY - 3_600_000).toISOString(),
    };
  });
}

type StreamDto = ReturnType<typeof streamsOfSeller>[number];

function allStreams(): StreamDto[] {
  const ids = streamIds();
  const today = tashkentDate(Date.now());
  const lifetime = statsOf(addDays(today, 1 - DEFAULT_DAYS), today);
  return sellerAccounts().flatMap((account) => streamsOfSeller(account, ids, lifetime));
}

/** FE-79 (A/B sinovi mocki): mahsulotning faol sahifalari ID si, o'sish tartibida — backend `create` dagidek. */
export function mockActiveStreamIds(productId: string): string[] {
  return allStreams()
    .filter((stream) => stream.productId === productId && stream.status === 'ACTIVE')
    .map((stream) => stream.id)
    .sort((a, b) => Number(a) - Number(b));
}

function findStream(id: unknown) {
  const stream = allStreams().find((item) => item.id === String(id));
  const owner = stream ? sellerAccounts().find((account) => account.id === stream.affiliateId) : undefined;
  return stream && owner ? { stream, owner } : null;
}

// ── Ro'yxat qatori va karta ──

/** Blok: admin (FE-15 bloki) — vaqt, kim (ism va ID), sabab. */
function blockOf(account: MockAccount) {
  if (!account.isBlocked) return null;
  const block = account.seller?.block ?? null;
  const by = block?.by ?? null;
  return { at: block?.at ?? null, by, byId: accountIdByName(by), reason: block?.reason ?? null, source: 'ADMIN' as const };
}

/** `AdminSellerDto`: telefon faqat niqoblangan (`****2233`). */
function rowOf(account: MockAccount, stats: Map<string, StatsRow>, streams: readonly StreamDto[]) {
  const sanction = sanctionOf(account);
  const status = statusOf(account);
  const block = blockOf(account);
  const own = streams.filter((item) => item.affiliateId === account.id);
  const [first = '', ...rest] = account.name.split(' ');
  const row = statsDto(account.id, stats.get(account.id));
  const createdAt = view(account).createdAt;
  const offerVersion = SELLER_PROFILE[account.id]?.offerVersion ?? '1.2';
  return {
    id: account.id,
    name: account.name,
    firstName: first || null,
    lastName: rest.join(' ') || null,
    phoneMasked: `****${account.phone.replace(/\D/g, '').slice(-4)}`,
    status,
    statusSince: status === 'BLOCKED' ? block?.at ?? null : status === 'ACTIVE' ? null : sanction?.since ?? null,
    isActive: account.isActive,
    isBlocked: account.isBlocked,
    createdAt,
    lastLoginAt: account.seller?.lastLoginAt ?? null,
    sanction,
    block,
    offer: { version: offerVersion, acceptedAt: createdAt, current: offerVersion === '1.2' },
    selfEmployedStatus: selfEmployedStatusOf(account.id),
    affiliate: { streams: own.length, stoppedStreams: own.filter((item) => item.status === 'STOPPED').length },
    stats: row,
    quality: qualityOf(row),
    balance: balanceOf(account),
  };
}

/** Sotuvchi kabinetidagi balans (`finance.withdrawal.balance`) shakli. */
function cardBalance(account: MockAccount) {
  const balance = balanceOf(account);
  const selfEmployed = selfEmployedStatusOf(account.id) === 'VERIFIED';
  const blockReason = !selfEmployed ? 'NOT_SELF_EMPLOYED' : balance.withdrawable < 50_000 ? 'BELOW_MIN' : null;
  return { ...balance, minAmount: 50_000, taxPercent: 1, twoApprovalAbove: 5_000_000, selfEmployed, blockReason, review: 0, reviewLeads: 0, returnedOrders: 0 };
}

/** Bloklash va blokdan chiqarish tarixi (audit `user.block` / `user.unblock`), yangisi oldin, 20 ta. */
function blockHistory(account: MockAccount) {
  return db.userAudit
    .filter((entry) => entry.entityType === 'User' && entry.entityId === account.id && (entry.action === 'user.block' || entry.action === 'user.unblock'))
    .slice(0, 20)
    .map((entry) => ({
      action: entry.action === 'user.block' ? 'BLOCK' : 'UNBLOCK',
      at: entry.createdAt,
      by: entry.actorName || null,
      byId: entry.actorId || null,
      reason: typeof entry.meta.reason === 'string' ? entry.meta.reason : null,
    }));
}

/** `FraudActionDto` — ism maydonlarisiz (backend kartasidagi `measures`). */
const measureDto = (item: FraudAction) => ({
  id: item.id, incidentId: item.incidentId, action: item.action, rule: item.rule, targetType: item.targetType, target: item.target,
  affiliateId: item.affiliateId, reason: item.reason, evidence: item.evidence, actorId: item.actorId, createdAt: item.createdAt,
});

function cardOf(account: MockAccount, period: { from: string; to: string }) {
  const streams = allStreams();
  const own = streams.filter((item) => item.affiliateId === account.id).sort((a, b) => Number(b.id) - Number(a.id));
  const se = mockSelfEmployedOf(account.id);
  const measures = mockFraudActionsOf(account.id).map(measureDto);
  return {
    seller: rowOf(account, statsOf(period.from, period.to), streams),
    period,
    balance: cardBalance(account),
    streams: own.slice(0, 100),
    streamsTotal: own.length,
    withdrawals: mockWithdrawalsPageOf(account.id, 10),
    measures: { items: measures.slice(0, 20), total: measures.length, page: 1, limit: 20, totalPages: Math.ceil(measures.length / 20) },
    blocks: blockHistory(account),
    selfEmployed: se ? {
      status: selfEmployedStatusOf(account.id), pinflLast4: se.pinflLast4, activity: se.activity, submittedAt: se.submittedAt, checkedAt: se.checkedAt,
      reason: se.reason, comment: se.comment, documentName: null,
    } : null,
    unavailable: [],
  };
}

/** Qidiruv: ism (qism), telefon raqamlari (kamida 4 ta), ID (`U-0001` / `0001`) yoki aniq 6 belgili sahifa kodi. */
function matchesSearch(account: MockAccount, query: string, streams: readonly StreamDto[]) {
  const text = query.trim();
  if (!text) return true;
  const lower = text.toLowerCase();
  const digits = text.replace(/\D/g, '');
  const id = account.id.toLowerCase();
  return account.name.toLowerCase().includes(lower)
    || (digits.length >= 4 && account.phone.replace(/\D/g, '').includes(digits))
    || id === lower || id === `u-${lower}`
    || (STREAM_CODE.test(text) && streams.some((item) => item.code === text && item.affiliateId === account.id));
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

/** Sahifa audit yozuvi (`entityType: 'Stream'`) — backend meta bilan bir xil. */
function streamAudit(actor: MockAccount, action: 'stream.stop' | 'stream.resume', before: StreamDto, after: StreamDto, reason: string, overrideFraud?: boolean) {
  db.userAudit.unshift({
    id: `UA-${Date.now().toString(36)}-${db.userAudit.length.toString()}`, createdAt: new Date().toISOString(), actorId: actor.id, actorName: actor.name,
    action, entityType: 'Stream', entityId: after.id,
    meta: {
      reason, code: after.code, affiliateId: after.affiliateId, targetName: after.affiliateName, before: { status: before.status }, after: { status: after.status },
      ...(overrideFraud !== undefined ? { overrideFraud } : {}), ip: '127.0.0.1',
    },
  });
}

/** `AdminStreamStopBodyDto` / `AdminStreamResumeBodyDto`: sabab 1–500 (qirqilgan), `overrideFraud` — boolean. */
function streamBodyErrors(body: Record<string, unknown>, resume: boolean) {
  const errors = extraFields(Object.keys(body), resume ? ['reason', 'overrideFraud'] : ['reason']);
  const reason = typeof body.reason === 'string' ? body.reason.trim() : null;
  if (reason === null) errors.push({ field: 'reason', error: 'reason 500 belgidan oshmasin' }, { field: 'reason', error: 'reason sabab majburiy' }, { field: 'reason', error: 'reason sabab majburiy' });
  else if (!reason) errors.push({ field: 'reason', error: 'reason sabab majburiy' });
  else if (reason.length > 500) errors.push({ field: 'reason', error: 'reason 500 belgidan oshmasin' });
  if (resume && body.overrideFraud !== undefined && typeof body.overrideFraud !== 'boolean') errors.push({ field: 'overrideFraud', error: 'overrideFraud must be a boolean value' });
  return { errors, reason: reason ?? '' };
}

export const adminSellersHandlers: HttpHandler[] = [
  // Ro'yxat: ro'yxatdan o'tgan sanasi bo'yicha (yangisi oldin); holat, mahsulot (shu mahsulotda sahifasi borlar),
  // qidiruv. Saralash, JShShIR filtri, holat sonlari — backendda yo'q (parametr — 400).
  http.get(`${API}/admin/sellers`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    const search = url.searchParams.get('search') ?? '';
    const errors = [
      ...extraFields(url.searchParams.keys(), SELLER_QUERY),
      ...(search.length > 100 ? [{ field: 'search', error: 'search must be shorter than or equal to 100 characters' }] : []),
      ...(status !== null && !(STATUSES as readonly string[]).includes(status) ? [{ field: 'status', error: `status must be one of the following values: ${STATUSES.join(', ')}` }] : []),
      ...bigintError(url, 'productId'),
      ...pagingErrors(url),
    ];
    if (errors.length) return rejected(errors);
    const { period, error } = periodOf(url);
    if (error) return error;
    const productId = url.searchParams.get('productId');
    const stats = statsOf(period.from, period.to);
    const streams = allStreams();
    const rows = sellerAccounts()
      .filter((account) => !status || statusOf(account) === status)
      .filter((account) => !productId || streams.some((item) => item.affiliateId === account.id && item.productId === productId))
      .filter((account) => matchesSearch(account, search, streams))
      .sort((a, b) => view(b).createdAt.localeCompare(view(a).createdAt) || b.id.localeCompare(a.id));
    const page = pageOf(rows, url, 20);
    return ok({
      items: page.items.map((account) => rowOf(account, stats, streams)),
      total: page.total,
      page: page.page,
      limit: page.limit,
      totalPages: Math.ceil(page.total / page.limit),
      period,
      unavailable: [],
    });
  }),

  http.get(`${API}/admin/sellers/:id`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const errors = extraFields(url.searchParams.keys(), CARD_QUERY);
    if (errors.length) return rejected(errors);
    const { period, error } = periodOf(url);
    if (error) return error;
    const account = sellerById(params.id);
    return account ? ok(cardOf(account, period)) : notFound('Sotuvchi topilmadi');
  }),

  // ── Taklif (backendda yo'q) ──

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
    return ok(rowOf(account, new Map(), allStreams()), 201);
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
    return ok(rowOf(account, new Map(), allStreams()));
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

  // ── Sahifalar ──

  // Hamma sahifalar yoki bitta sotuvchiniki: sotuvchi, mahsulot, holat (ACTIVE | STOPPED), aniq kod; yangisi oldin.
  // Davr, qidiruv va holat sonlari yo'q (parametr — 400).
  http.get(`${API}/admin/streams`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    const code = url.searchParams.get('code');
    const errors = [
      ...extraFields(url.searchParams.keys(), STREAM_QUERY),
      ...bigintError(url, 'affiliateId'),
      ...bigintError(url, 'productId'),
      ...(status !== null && !(STREAM_STATUSES as readonly string[]).includes(status) ? [{ field: 'status', error: `status must be one of the following values: ${STREAM_STATUSES.join(', ')}` }] : []),
      ...(code !== null && !STREAM_CODE.test(code) ? [{ field: 'code', error: 'code 6 belgili sahifa kodi' }] : []),
      ...pagingErrors(url),
    ];
    if (errors.length) return rejected(errors);
    const affiliateId = url.searchParams.get('affiliateId');
    const productId = url.searchParams.get('productId');
    const items = allStreams()
      .filter((stream) => (!affiliateId || stream.affiliateId === affiliateId) && (!productId || stream.productId === productId)
        && (!status || stream.status === status) && (!code || stream.code === code))
      .sort((a, b) => Number(b.id) - Number(a.id));
    const page = pageOf(items, url, 20);
    return ok({ items: page.items, total: page.total, page: page.page, limit: page.limit, totalPages: Math.ceil(page.total / page.limit) });
  }),

  // To'xtatish: sabab 1–500; admin allaqachon to'xtatgan — 409. Firibgarlik yoki blok bilan yopilgan sahifaga ham admin
  // belgisi qo'yiladi. Choralar tarixiga `STOP_STREAM`, auditga `stream.stop`.
  http.post(`${API}/admin/streams/:id/stop`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies);
    if (denied) return denied;
    const body = await bodyOf(request);
    const { errors, reason } = streamBodyErrors(body, false);
    if (errors.length) return rejected(errors);
    const found = findStream(params.id);
    if (!found) return notFound('Sahifa topilmadi');
    const marks = marksOf(found.stream.code);
    if (marks.admin) return conflict('STREAM_ALREADY_STOPPED', 'Sahifa allaqachon to‘xtatilgan');
    streamState.set(found.stream.code, { ...marks, admin: { at: new Date().toISOString(), by: actor.id, byName: actor.name, reason } });
    addMockFraudAction({ incidentId: null, action: 'STOP_STREAM', rule: null, targetType: 'STREAM', target: found.stream.id, affiliateId: found.owner.id, actorId: actor.id, reason, evidence: { source: 'ADMIN' } }, found.stream.code);
    const after = findStream(params.id)?.stream ?? found.stream;
    streamAudit(actor, 'stream.stop', found.stream, after, reason);
    return ok(after);
  }),

  // Qayta ochish: faol — 409 STREAM_NOT_STOPPED; firibgarlik qarori — `overrideFraud: true` siz 409; sotuvchi
  // bloklangan — 409 AFFILIATE_BLOCKED. Admin va firibgarlik belgilari tozalanadi.
  http.post(`${API}/admin/streams/:id/resume`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies);
    if (denied) return denied;
    const body = await bodyOf(request);
    const { errors, reason } = streamBodyErrors(body, true);
    if (errors.length) return rejected(errors);
    const found = findStream(params.id);
    if (!found) return notFound('Sahifa topilmadi');
    if (found.stream.status === 'ACTIVE') return conflict('STREAM_NOT_STOPPED', 'Sahifa to‘xtatilmagan — qayta ochish shart emas');
    const marks = marksOf(found.stream.code);
    const overrideFraud = body.overrideFraud === true;
    if (marks.fraud && !overrideFraud) return conflict('STREAM_FRAUD_STOPPED', 'Sahifa firibgarlik qarori bilan to‘xtatilgan — qayta ochishni tasdiqlang');
    if (found.owner.isBlocked) return conflict('AFFILIATE_BLOCKED', 'Sotuvchi bloklangan yoki o‘chirilgan: avval blokdan chiqaring');
    streamState.set(found.stream.code, { admin: null, fraud: null });
    addMockFraudAction({
      incidentId: null, action: 'RESUME_STREAM', rule: null, targetType: 'STREAM', target: found.stream.id, affiliateId: found.owner.id, actorId: actor.id, reason,
      evidence: { source: 'ADMIN', cleared: { admin: Boolean(marks.admin), fraud: Boolean(marks.fraud) } },
    }, found.stream.code);
    const after = findStream(params.id)?.stream ?? found.stream;
    streamAudit(actor, 'stream.resume', found.stream, after, reason, typeof body.overrideFraud === 'boolean' ? body.overrideFraud : undefined);
    return ok(after);
  }),
];
