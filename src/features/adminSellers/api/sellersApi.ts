import axios from 'axios';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { httpClient } from '../../../shared/api/httpClient';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { asRecord, readItems, readNumber, readText, type UnknownRecord } from '../../../shared/api/responseFields';
import { createFraudIncident, decideFraudIncident, getFraudActions } from '../../adminFraud/api/fraudApi';
import type { FraudAction, FraudRule } from '../../adminFraud/model/fraudTypes';
import { getAffiliateMetrics } from '../../adminMetrics/api/metricsApi';
import { MISSING, type Missing } from '../../adminMetrics/model/metricsTypes';
import { getSelfEmployed, getSellerDirectory } from '../../selfEmployedReview/api/selfEmployedApi';
import type { SellerEntry } from '../../selfEmployedReview/model/selfEmployedTypes';
import { getAccountsPage, getUserAccount } from '../../staff/api/staffApi';
import type { UserAccount } from '../../staff/model/staffTypes';
import {
  countSellers,
  matchesSearch,
  matchesSelfEmployed,
  notVerifiedParts,
  sanctionFromActions,
  sellerStatusOf,
  sortSellers,
  statsFromMetrics,
} from '../lib/sellerRules';
import type {
  SelfEmployedState,
  SellerApiKey,
  SellerBalance,
  SellerIntegrations,
  SellerLedgerEntry,
  SellerProfile,
  SellerRow,
  SellerSanction,
  SellersPage,
  SellersQuery,
  SellerStats,
  SellerStatus,
  SellerStream,
  StreamsPage,
  StreamsQuery,
  StreamView,
} from '../model/sellerTypes';

/**
 * Admin «Sotuvchilar» API (FE-35). Taklif (BE-55, docs/api-taklif/fe-35-admin-sotuvchilar.md): `GET /admin/sellers`,
 * `GET /admin/sellers/{id}`, `…/ledger`, `…/api-keys`, `GET /admin/streams`, sahifani to'xtatish/yoqish, ogohlantirish,
 * haqni ushlash, kalitni bekor qilish. Server ro'yxat va kartani bermasa (404) — mavjud endpointlardan yig'iladi:
 * `GET /admin/users?role=AFFILIATE`, `GET /admin/metrics?groupBy=AFFILIATE` (BE-46 — FE-22 hisoboti bilan bir manba),
 * `GET /admin/finance/self-employed` (FE-20), `GET /admin/fraud/actions` (FE-21). Balans, sahifalar va kalitlar —
 * faqat taklif: 404 da `MISSING` (ekranda «server hali bermaydi», soxta son yo'q).
 */

const isNotFound = (error: unknown) => axios.isAxiosError(error) && error.response?.status === 404;
const STATUSES: readonly SellerStatus[] = ['ACTIVE', 'WARNING', 'HOLD', 'BLOCKED'];
const SE_STATES: readonly SelfEmployedState[] = ['NONE', 'PENDING', 'VERIFIED', 'REJECTED', 'REVOKED'];
const date = (value: unknown) => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null);
const numOrNull = (record: UnknownRecord, key: string) => {
  const value = record[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
};

// ── Taklif javoblarini o'qish ──

function parseStats(value: unknown): SellerStats | null {
  if (value === null || value === undefined) return null;
  const row = asRecord(value);
  return {
    clicks: numOrNull(row, 'clicks'),
    leads: readNumber(row, ['leads']),
    invalid: readNumber(row, ['invalid']),
    duplicates: readNumber(row, ['duplicates']),
    validLeads: readNumber(row, ['validLeads']),
    validLeadRate: numOrNull(row, 'validLeadRate'),
    confirmed: readNumber(row, ['confirmed']),
    approveRate: numOrNull(row, 'approveRate'),
    delivered: readNumber(row, ['delivered']),
    refused: readNumber(row, ['refused']),
    saleRate: numOrNull(row, 'saleRate'),
    inTransit: numOrNull(row, 'inTransit'),
    inReview: numOrNull(row, 'inReview'),
    income: readNumber(row, ['affiliateIncome', 'income']),
    epc: numOrNull(row, 'epc'),
  };
}

function parseBalance(value: unknown): SellerBalance | null {
  if (value === null || value === undefined) return null;
  const row = asRecord(value);
  return { available: numOrNull(row, 'available'), hold: numOrNull(row, 'hold'), at: date(row.at) };
}

function parseSelfEmployed(value: unknown) {
  if (value === null || value === undefined) return null;
  const row = asRecord(value);
  const status = readText(row, 'status').toUpperCase() as SelfEmployedState;
  return {
    status: SE_STATES.includes(status) ? status : 'NONE',
    applicationId: readText(row, 'applicationId') || null,
    submittedAt: date(row.submittedAt),
    pinflLast4: readText(row, 'pinflLast4') || null,
    activity: readText(row, 'activity') || null,
    checkedAt: date(row.checkedAt),
  };
}

function parseStatus(value: unknown): SellerStatus {
  const status = (typeof value === 'string' ? value.toUpperCase() : '') as SellerStatus;
  return STATUSES.includes(status) ? status : 'ACTIVE';
}

export function parseSellerRow(value: unknown): SellerRow {
  const row = asRecord(value);
  const id = readText(row, 'id');
  if (!id) throw new Error('Sotuvchi qatori kutilgan formatda emas');
  return {
    id,
    name: readText(row, 'name').trim(),
    phone: readText(row, 'phone', 'phoneMasked'),
    status: parseStatus(row.status),
    statusSince: date(row.statusSince),
    streams: numOrNull(row, 'streams'),
    stoppedStreams: numOrNull(row, 'stoppedStreams'),
    offerVersion: readText(row, 'offerVersion') || null,
    selfEmployed: parseSelfEmployed(row.selfEmployed),
    stats: parseStats(row.stats),
    balance: parseBalance(row.balance),
    createdAt: readText(row, 'createdAt'),
  };
}

function parseCounts(value: unknown, fallback: SellerRow[]): SellersPage['counts'] {
  const row = asRecord(value);
  if (!('ALL' in row)) return countSellers(fallback);
  return { ALL: readNumber(row, ['ALL']), ACTIVE: readNumber(row, ['ACTIVE']), WARNING: readNumber(row, ['WARNING']), HOLD: readNumber(row, ['HOLD']), BLOCKED: readNumber(row, ['BLOCKED']) };
}

async function getServerSellers(query: SellersQuery, signal?: AbortSignal): Promise<SellersPage> {
  const params = { ...query, search: query.search?.trim() || undefined };
  const { data } = await httpClient.get<unknown>('/admin/sellers', { params, signal });
  const value = unwrapApiData(data);
  const items = readItems(value, 'items');
  if (!items) throw new Error('Sotuvchilar ro‘yxati kutilgan formatda emas');
  const record = asRecord(value);
  const rows = items.map(parseSellerRow);
  const parts = asRecord(record.notVerified);
  return {
    items: rows,
    total: readNumber(record, ['total'], rows.length),
    page: readNumber(record, ['page'], query.page),
    limit: readNumber(record, ['limit'], query.limit),
    counts: parseCounts(record.counts, rows),
    notVerified: 'NONE' in parts ? { NONE: readNumber(parts, ['NONE']), PENDING: readNumber(parts, ['PENDING']), REJECTED: readNumber(parts, ['REJECTED']) } : null,
    source: 'server',
    dropped: [],
  };
}

// ── Server bermaganda: mavjud endpointlardan yig'ish ──

/** Choralar tarixi (eng ko'pi 500 ta): sotuvchilar holatini chiqarish uchun. */
async function getAllActions(signal?: AbortSignal): Promise<FraudAction[]> {
  const items: FraudAction[] = [];
  for (let page = 1; page <= 5; page += 1) {
    const result = await getFraudActions({ page, limit: 100 }, signal);
    items.push(...result.items);
    if (items.length >= result.total || !result.items.length) break;
  }
  return items;
}

const actionsOf = (actions: readonly FraudAction[] | null, id: string) => (actions ?? []).filter((item) => String(item.affiliateId ?? '') === id);

/** Jazo: server (taklif fe-15 `sanction`) bersa — o'sha; bermasa — choralar tarixidan. */
function sanctionOf(user: UserAccount, actions: readonly FraudAction[] | null): SellerSanction | null {
  if (user.sanction !== undefined) return user.sanction ? { kind: user.sanction.kind, since: user.sanction.since, until: null, by: null, reason: null } : null;
  return sanctionFromActions(actionsOf(actions, user.id));
}

function selfEmployedOf(directory: Map<string, SellerEntry> | null, id: string) {
  if (!directory) return null;
  const entry = directory.get(id);
  if (!entry) return { status: 'NONE' as const, applicationId: null, submittedAt: null };
  const status = entry.status === 'SUPERSEDED' ? 'PENDING' : entry.status;
  return { status, applicationId: entry.applicationId, submittedAt: null };
}

export function composeRow(user: UserAccount, stats: SellerStats | null, directory: Map<string, SellerEntry> | null, actions: readonly FraudAction[] | null): SellerRow {
  const sanction = user.isBlocked ? null : sanctionOf(user, actions);
  return {
    id: user.id,
    name: user.name || user.phone,
    phone: user.phone,
    status: sellerStatusOf(user.isBlocked, sanction),
    statusSince: user.isBlocked ? user.block?.at ?? null : sanction?.since ?? null,
    streams: user.affiliate?.streams ?? null,
    stoppedStreams: user.affiliate?.stoppedStreams ?? null,
    offerVersion: null,
    selfEmployed: selfEmployedOf(directory, user.id),
    stats,
    balance: null,
    createdAt: user.createdAt,
  };
}

/** Yig'ish uchun xom ma'lumot (filtrlarga bog'liq emas — qidiruv va tab almashganda qayta so'ralmaydi). */
export interface SellersBase {
  users: UserAccount[];
  stats: Map<string, SellerStats | null>;
  productApplied: boolean;
  dropped: string[];
  directory: Map<string, SellerEntry> | null;
  actions: FraudAction[] | null;
}

export interface SellersScope {
  from: string;
  to: string;
  productId?: string;
}

/** Kesh: sahifa xom ma'lumotni bir daqiqa saqlaydi (`useSellersQuery`); testda — to'g'ridan-to'g'ri. */
export type SellersBaseCache = (scope: SellersScope, load: (signal?: AbortSignal) => Promise<SellersBase>) => Promise<SellersBase>;

const keepCancel = (error: unknown) => (axios.isCancel(error) ? Promise.reject(error) : null);

/** Hamma sotuvchi hisobi (`GET /admin/users?role=AFFILIATE`, sahifama-sahifa, eng ko'pi 1000). */
async function getAllSellerAccounts(signal?: AbortSignal): Promise<UserAccount[]> {
  const items: UserAccount[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const result = await getAccountsPage({ role: 'AFFILIATE', page, limit: 100 }, signal);
    items.push(...result.items);
    if (page >= result.totalPages || !result.items.length) break;
  }
  return items;
}

export async function loadSellersBase(scope: SellersScope, signal?: AbortSignal): Promise<SellersBase> {
  const [users, metrics, directory, actions] = await Promise.all([
    getAllSellerAccounts(signal),
    getAffiliateMetrics({ from: scope.from, to: scope.to, productId: scope.productId }, signal),
    getSellerDirectory(signal).catch(keepCancel),
    getAllActions(signal).catch(keepCancel),
  ]);
  return {
    users,
    stats: new Map(metrics.metrics.rows.map((row) => [String(row.key), statsFromMetrics(row)])),
    productApplied: Boolean(scope.productId) && !metrics.dropped.includes('productId'),
    dropped: metrics.dropped,
    directory,
    actions,
  };
}

/**
 * Server `GET /admin/sellers` ni bermaganda: hamma sotuvchi hisobi (≤ 1000), davr statistikasi (BE-46), JShShIR
 * holatlari va choralar — brauzerda birlashtirilib filtrlanadi, saralanadi va sahifalanadi. Sonlar (lid, foiz) —
 * serverdan, qayta hisoblanmaydi. JShShIR yoki choralar olinmasa — ro'yxat baribir chiqadi (ustunda «—»).
 */
export async function composeSellersPage(query: SellersQuery, signal?: AbortSignal, cache?: SellersBaseCache): Promise<SellersPage> {
  const scope: SellersScope = { from: query.from, to: query.to, productId: query.productId };
  const base = cache ? await cache(scope, (inner) => loadSellersBase(scope, inner)) : await loadSellersBase(scope, signal);
  const all = base.users
    .filter((user) => !base.productApplied || base.stats.has(user.id))
    .map((user) => composeRow(user, base.stats.get(user.id) ?? null, base.directory, base.actions));
  const filtered = sortSellers(
    all.filter((row) => (!query.status || row.status === query.status) && matchesSelfEmployed(row, query.selfEmployed) && matchesSearch(row, query.search)),
    query.sort,
  );
  const start = (query.page - 1) * query.limit;
  return {
    items: filtered.slice(start, start + query.limit),
    total: filtered.length,
    page: query.page,
    limit: query.limit,
    counts: countSellers(all),
    notVerified: base.directory ? notVerifiedParts(all) : null,
    source: 'composed',
    dropped: base.dropped,
  };
}

/** Sotuvchilar ro'yxati: taklif `GET /admin/sellers`; 404 — mavjud endpointlardan. */
export async function getSellersPage(query: SellersQuery, signal?: AbortSignal, cache?: SellersBaseCache): Promise<SellersPage> {
  try {
    return await getServerSellers(query, signal);
  } catch (error) {
    if (!isNotFound(error)) throw error;
    return composeSellersPage(query, signal, cache);
  }
}

/** Eksport: joriy filtrlar bo'yicha hamma qator (sahifama-sahifa, eng ko'pi 1000). */
export async function getAllSellers(query: Omit<SellersQuery, 'page' | 'limit'>, signal?: AbortSignal, cache?: SellersBaseCache): Promise<SellerRow[]> {
  const rows: SellerRow[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const result = await getSellersPage({ ...query, page, limit: 100 }, signal, cache);
    rows.push(...result.items);
    if (rows.length >= result.total || !result.items.length) break;
  }
  return rows;
}

// ── Sotuvchi kartasi ──

/** Karta topilmadi (backend `/admin/users/{id}`: 409 «Foydalanuvchi topilmadi»; yoki sotuvchi emas). */
export class SellerNotFoundError extends Error {
  constructor() {
    super('Sotuvchi topilmadi');
    this.name = 'SellerNotFoundError';
  }
}

function parseSanction(value: unknown): SellerSanction | null {
  if (value === null || value === undefined) return null;
  const row = asRecord(value);
  const kind = readText(row, 'kind').toUpperCase();
  const since = date(row.since);
  if ((kind !== 'WARNING' && kind !== 'HOLD') || !since) return null;
  return { kind, since, until: date(row.until), by: readText(row, 'by') || null, reason: readText(row, 'reason') || null };
}

export function parseSellerProfile(value: unknown): SellerProfile {
  const row = asRecord(unwrapApiData(value));
  const id = readText(row, 'id');
  if (!id) throw new Error('Sotuvchi kartasi kutilgan formatda emas');
  const block = asRecord(row.block);
  const offer = asRecord(row.offer);
  const card = asRecord(row.payoutCard);
  return {
    id,
    name: readText(row, 'name').trim(),
    phone: readText(row, 'phone', 'phoneMasked'),
    status: parseStatus(row.status),
    createdAt: readText(row, 'createdAt'),
    sanction: parseSanction(row.sanction),
    block: date(block.at) ? { at: String(block.at), by: readText(block, 'by') || null, reason: readText(block, 'reason') || null } : null,
    selfEmployed: parseSelfEmployed(row.selfEmployed),
    balance: parseBalance(row.balance) ?? { available: null, hold: null, at: null },
    offer: 'offer' in row ? (readText(offer, 'version') ? { version: readText(offer, 'version'), acceptedAt: readText(offer, 'acceptedAt') } : null) : undefined,
    payoutCard: 'payoutCard' in row ? (readText(card, 'mask') ? { mask: readText(card, 'mask'), system: readText(card, 'system') || null, addedAt: date(card.addedAt) } : null) : undefined,
    phoneVerifiedAt: 'phoneVerifiedAt' in row ? date(row.phoneVerifiedAt) : undefined,
    source: 'server',
  };
}

/**
 * Server kartani bermaganda: hisob (`/admin/users/{id}`), JShShIR arizasi va undagi mavjud pul (BE-22 hisobi,
 * `available`), choralar tarixidan jazo. Ushlab turilgan haq — faqat taklif (`null`).
 */
async function composeSellerProfile(id: string, signal?: AbortSignal): Promise<SellerProfile> {
  let user: UserAccount;
  try {
    user = await getUserAccount(id, signal);
  } catch (error) {
    if (axios.isAxiosError(error) && [404, 409].includes(error.response?.status ?? 0)) throw new SellerNotFoundError();
    throw error;
  }
  if (user.role !== 'AFFILIATE') throw new SellerNotFoundError();
  const [directory, actions] = await Promise.all([
    getSellerDirectory(signal).catch(() => null),
    getFraudActions({ affiliateId: id, page: 1, limit: 100 }, signal).then((page) => page.items).catch(() => null),
  ]);
  const entry = directory?.get(id) ?? null;
  const detail = entry ? await getSelfEmployed(entry.applicationId, signal).catch(() => null) : null;
  const sanction = user.isBlocked ? null : sanctionOf(user, actions);
  return {
    id: user.id,
    name: user.name || user.phone,
    phone: user.phone,
    status: sellerStatusOf(user.isBlocked, sanction),
    createdAt: user.createdAt,
    sanction,
    block: user.isBlocked ? { at: user.block?.at ?? '', by: user.block?.by ?? null, reason: user.block?.reason ?? null } : null,
    selfEmployed: directory
      ? {
        status: entry ? (entry.status === 'SUPERSEDED' ? 'PENDING' : entry.status) : 'NONE',
        applicationId: entry?.applicationId ?? null,
        submittedAt: detail?.submittedAt ?? null,
        pinflLast4: detail?.pinflLast4 ?? null,
        activity: detail?.activity ?? null,
        checkedAt: detail?.checkedAt ?? null,
      }
      : null,
    balance: { available: detail ? detail.available : null, hold: null, at: detail ? new Date().toISOString() : null },
    source: 'composed',
  };
}

export async function getSellerProfile(id: string, signal?: AbortSignal): Promise<SellerProfile> {
  try {
    const { data } = await httpClient.get<unknown>(`/admin/sellers/${encodeURIComponent(id)}`, { signal });
    return parseSellerProfile(data);
  } catch (error) {
    if (!isNotFound(error)) throw error;
    // Taklif: sotuvchi yo'q — 404 `SELLER_NOT_FOUND`; boshqa 404 — endpoint hali yo'q, karta yig'iladi.
    if (axios.isAxiosError(error) && asRecord(error.response?.data).errorCode === 'SELLER_NOT_FOUND') throw new SellerNotFoundError();
    return composeSellerProfile(id, signal);
  }
}

/** Balans yozuvlari — taklif `GET /admin/sellers/{id}/ledger?limit`; 404 — `MISSING`. */
export async function getSellerLedger(id: string, limit: number, signal?: AbortSignal): Promise<{ items: SellerLedgerEntry[]; total: number } | Missing> {
  try {
    const { data } = await httpClient.get<unknown>(`/admin/sellers/${encodeURIComponent(id)}/ledger`, { params: { page: 1, limit }, signal });
    const value = unwrapApiData(data);
    const items = readItems(value, 'items');
    if (!items) throw new Error('Balans yozuvlari kutilgan formatda emas');
    return {
      total: readNumber(asRecord(value), ['total'], items.length),
      items: items.map(asRecord).map((row) => ({
        id: readText(row, 'id'),
        kind: (readText(row, 'kind') || 'DELIVERED') as SellerLedgerEntry['kind'],
        leadId: readText(row, 'leadId') || null,
        amount: readNumber(row, ['amount']),
        column: (readText(row, 'column') || 'HOLD') as SellerLedgerEntry['column'],
        streamCode: readText(row, 'streamCode') || null,
        markup: numOrNull(row, 'markup'),
        at: readText(row, 'at'),
      })),
    };
  } catch (error) {
    if (isNotFound(error)) return MISSING;
    throw error;
  }
}

// ── Sahifalar (oqimlar) ──

function parseStream(value: unknown): SellerStream {
  const row = asRecord(value);
  const stop = asRecord(row.stop);
  const integrations = asRecord(row.integrations);
  const kind = readText(stop, 'kind').toUpperCase();
  return {
    id: readText(row, 'id'),
    code: readText(row, 'code'),
    link: readText(row, 'link') || null,
    affiliateId: readText(row, 'affiliateId'),
    affiliateName: readText(row, 'affiliateName'),
    productId: readText(row, 'productId'),
    productName: readText(row, 'productName'),
    salePrice: readNumber(row, ['salePrice']),
    markup: readNumber(row, ['markup']),
    status: readText(row, 'status').toUpperCase() === 'STOPPED' ? 'STOPPED' : 'ACTIVE',
    stop: date(stop.at) ? { at: String(stop.at), by: readText(stop, 'by') || null, reason: readText(stop, 'reason') || null, kind: kind === 'BLOCK' || kind === 'FRAUD' ? kind : 'ADMIN' } : null,
    outOfStock: row.outOfStock === true,
    integrations: { postback: integrations.postback === true, metaPixel: integrations.metaPixel === true, capi: integrations.capi === true, tiktokPixel: integrations.tiktokPixel === true },
    clicks: readNumber(row, ['clicks']),
    leads: readNumber(row, ['leads']),
    sales: readNumber(row, ['sales']),
    createdAt: readText(row, 'createdAt'),
  };
}

const STREAM_VIEWS: readonly StreamView[] = ['ACTIVE', 'STOPPED', 'NO_STOCK'];

/** Hamma sahifa yoki bitta sotuvchiniki — taklif `GET /admin/streams`; 404 — `MISSING`. */
export async function getStreams(query: StreamsQuery, signal?: AbortSignal): Promise<StreamsPage | Missing> {
  try {
    const params = { ...query, search: query.search?.trim() || undefined };
    const { data } = await httpClient.get<unknown>('/admin/streams', { params, signal });
    const value = unwrapApiData(data);
    const items = readItems(value, 'items');
    if (!items) throw new Error('Sahifalar ro‘yxati kutilgan formatda emas');
    const record = asRecord(value);
    const counts = asRecord(record.counts);
    const streams = items.map(parseStream).filter((item) => item.id);
    return {
      items: streams,
      total: readNumber(record, ['total'], streams.length),
      page: readNumber(record, ['page'], query.page),
      limit: readNumber(record, ['limit'], query.limit),
      counts: {
        ALL: readNumber(counts, ['ALL'], streams.length),
        ...Object.fromEntries(STREAM_VIEWS.map((view) => [view, readNumber(counts, [view])])) as Record<StreamView, number>,
      },
    };
  } catch (error) {
    if (isNotFound(error)) return MISSING;
    throw error;
  }
}

/** Sahifani to'xtatish — sabab majburiy (bo'sh sabab yuborilmaydi; server ham 400 qaytaradi). */
export async function pauseStream({ id, reason }: { id: string; reason: string }): Promise<SellerStream> {
  const { data } = await httpClient.post<unknown>(`/admin/streams/${encodeURIComponent(id)}/pause`, { reason: reason.trim() }, { timeout: REQUEST_TIMEOUT.action });
  return parseStream(unwrapApiData(data));
}

export async function resumeStream({ id, reason }: { id: string; reason: string }): Promise<SellerStream> {
  const { data } = await httpClient.post<unknown>(`/admin/streams/${encodeURIComponent(id)}/resume`, { reason: reason.trim() }, { timeout: REQUEST_TIMEOUT.action });
  return parseStream(unwrapApiData(data));
}

// ── Jazo zinasi: ogohlantirish — mavjud API; haqni ushlash va qo‘yib yuborish — taklif ──

/**
 * Ogohlantirish — mavjud firibgarlik markazi orqali (BE-35): qo'lda hodisa (`POST /admin/fraud/incidents`) va darhol
 * `WARN` qarori. Chora choralar tarixiga va audit jurnaliga yoziladi; holat «Ogohlantirilgan» shu tarixdan chiqadi.
 * Shu qoida bo'yicha ochiq hodisa bo'lsa — 409 (hodisa raqami bilan): qaror firibgarlik markazida qabul qilinadi.
 */
export async function warnSeller({ id, rule, reason }: { id: string; rule: FraudRule; reason: string }): Promise<void> {
  const incident = await createFraudIncident({ rule, affiliateId: id, reason });
  await decideFraudIncident({ id: String(incident.id), action: 'WARN', reason });
}

/** Haqni ushlab turish (sotuvchi bo'yicha, 1–30 kun) — taklif; backendda faqat lid bo'yicha `HOLD_FEE` bor. */
export async function holdSellerFee({ id, rule, days, reason }: { id: string; rule: FraudRule; days: number; reason: string }): Promise<void> {
  await httpClient.post(`/admin/sellers/${encodeURIComponent(id)}/fee-hold`, { rule, days, reason: reason.trim() }, { timeout: REQUEST_TIMEOUT.action });
}

/** Ushlangan haqni qo'yib yuborish — taklif. */
export async function releaseSellerFee({ id, reason }: { id: string; reason: string }): Promise<void> {
  await httpClient.post(`/admin/sellers/${encodeURIComponent(id)}/fee-hold/release`, { reason: reason.trim() }, { timeout: REQUEST_TIMEOUT.action });
}

/** Blokdan chiqarish (backend: tanasiz; `reason` — taklif, FE-15 bloklashdagidek). */
export async function unblockSeller({ id, reason }: { id: string; reason: string }): Promise<void> {
  await httpClient.post(`/admin/users/${encodeURIComponent(id)}/unblock`, { reason: reason.trim() }, { timeout: REQUEST_TIMEOUT.action });
}

// ── Lid API kalitlari va postback (taklif) ──

export async function getSellerIntegrations(id: string, signal?: AbortSignal): Promise<SellerIntegrations | Missing> {
  try {
    const { data } = await httpClient.get<unknown>(`/admin/sellers/${encodeURIComponent(id)}/api-keys`, { signal });
    const value = asRecord(unwrapApiData(data));
    const items = readItems(value, 'items');
    if (!items) throw new Error('Kalitlar kutilgan formatda emas');
    const journal = value.journal === null || value.journal === undefined ? null : asRecord(value.journal);
    const lastError = journal && journal.lastError ? asRecord(journal.lastError) : null;
    return {
      keys: items.map(asRecord).map((row): SellerApiKey => ({
        id: readText(row, 'id'), name: readText(row, 'name'), last4: readText(row, 'last4'), createdAt: readText(row, 'createdAt'), revokedAt: date(row.revokedAt),
      })),
      journal: journal ? {
        streamCode: readText(journal, 'streamCode') || null,
        at: date(journal.at),
        postback: readNumber(journal, ['postback']),
        capi: readNumber(journal, ['capi']),
        lastError: lastError ? { at: readText(lastError, 'at'), leadId: readText(lastError, 'leadId') || null, attempts: readText(lastError, 'attempts'), status: numOrNull(lastError, 'status') } : null,
      } : null,
    };
  } catch (error) {
    if (isNotFound(error)) return MISSING;
    throw error;
  }
}

export async function revokeSellerKey({ id, keyId, reason }: { id: string; keyId: string; reason: string }): Promise<void> {
  await httpClient.post(`/admin/sellers/${encodeURIComponent(id)}/api-keys/${encodeURIComponent(keyId)}/revoke`, { reason: reason.trim() }, { timeout: REQUEST_TIMEOUT.action });
}
