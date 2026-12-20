import axios from 'axios';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { httpClient } from '../../../shared/api/httpClient';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { asRecord, readItems, readNumber, readText, type UnknownRecord } from '../../../shared/api/responseFields';
import { createFraudIncident, decideFraudIncident, getFraudActions } from '../../adminFraud/api/fraudApi';
import type { FraudAction, FraudRule } from '../../adminFraud/model/fraudTypes';
import { getAffiliateMetrics } from '../../adminMetrics/api/metricsApi';
import { MISSING, isMissing, type Missing } from '../../adminMetrics/model/metricsTypes';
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
  SellerCounts,
  SellerIntegrations,
  SellerLedgerEntry,
  SellerProfile,
  SellerQuality,
  SellerRow,
  SellerSanction,
  SellersPage,
  SellersQuery,
  SellerStats,
  SellerStatus,
  SellerStream,
  StreamCounts,
  StreamsPage,
  StreamsQuery,
  StreamStopKind,
} from '../model/sellerTypes';

/**
 * Admin «Sotuvchilar» API (FE-35) — backend BE-55: `GET /admin/sellers` (ro'yxat), `GET /admin/sellers/{id}` (karta),
 * `GET /admin/streams` (sahifalar), `POST /admin/streams/{id}/stop|resume` (sabab bilan). Backend gateway DTO da yo'q
 * parametrni (masalan `sort`, `selfEmployed`, `from` sahifalarda) 400 bilan rad etadi — shuning uchun so'rovga faqat
 * DTO maydonlari ketadi; saralash va JShShIR filtri ro'yxat bir sahifaga sig'sa brauzerda qo'llanadi.
 * Taklif (docs/api-taklif/fe-35-admin-sotuvchilar.md, hali backendda yo'q): `…/ledger`, `…/api-keys`, `…/fee-hold`.
 * Eski backend yo'lni bilmasa (404 «Cannot GET …») ro'yxat va karta mavjud endpointlardan yig'iladi:
 * `GET /admin/users?role=AFFILIATE`, `GET /admin/metrics?groupBy=AFFILIATE` (BE-46), `GET /admin/finance/self-employed`
 * (FE-20), `GET /admin/fraud/actions` (FE-21).
 */

const isNotFound = (error: unknown) => axios.isAxiosError(error) && error.response?.status === 404;

/**
 * Server bu yo'lni bilmaydi (eski backend): NestJS 404 «Cannot GET /api/v1/…». Backend bergan 404 («Sotuvchi topilmadi»,
 * «Sahifa topilmadi») — boshqa holat, yig'ishga o'tilmaydi.
 */
export function isRouteMissing(error: unknown): boolean {
  if (!isNotFound(error) || !axios.isAxiosError(error)) return false;
  const message = asRecord(error.response?.data).message;
  return typeof message === 'string' && /^Cannot (GET|POST|PATCH|PUT|DELETE)\b/.test(message);
}

const STATUSES: readonly SellerStatus[] = ['ACTIVE', 'WARNING', 'HOLD', 'BLOCKED'];
const SE_STATES: readonly SelfEmployedState[] = ['NONE', 'PENDING', 'VERIFIED', 'REJECTED', 'REVOKED'];
const QUALITIES: readonly SellerQuality[] = ['NOT_RATED', 'OK', 'LOW'];
const date = (value: unknown) => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null);
const numOrNull = (record: UnknownRecord, key: string) => {
  const value = record[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
};
const objectOrNull = (value: unknown): UnknownRecord | null => (value && typeof value === 'object' && !Array.isArray(value) ? value as UnknownRecord : null);

/** Bir so'rovda eng ko'pi (backend `limit` ≤ 100). Ro'yxat shunga sig'sa — saralash va JShShIR filtri brauzerda. */
export const SELLERS_PAGE_MAX = 100;
/** `GET /admin/sellers` davri — ko'pi bilan 92 kun (uzunrog'i 400 «Davr 92 kundan oshmasin»). */
export const SELLERS_PERIOD_DAYS = 92;

// ── Backend javoblarini o'qish ──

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
    // BE-55 ro'yxat qatorida daromad va EPC yo'q (null) — ekranda «Natija» BE-46 dan olinadi.
    income: readNumber(row, ['affiliateIncome', 'income']),
    epc: numOrNull(row, 'epc'),
  };
}

/** BE-55 balansi: `{hold, available, reserved, withdrawable}` (kartada — `AffiliateBalanceDto`); `null` — moliya javob bermadi. */
function parseBalance(value: unknown): SellerBalance | null {
  const row = objectOrNull(value);
  if (!row) return null;
  return {
    available: numOrNull(row, 'available'),
    hold: numOrNull(row, 'hold'),
    reserved: numOrNull(row, 'reserved'),
    withdrawable: numOrNull(row, 'withdrawable'),
    at: date(row.at),
  };
}

/** JShShIR holati: backend `NOT_SUBMITTED` — «kiritilmagan» (`NONE`). */
function seState(value: unknown): SelfEmployedState {
  const status = (typeof value === 'string' ? value.toUpperCase() : '');
  if (status === 'NOT_SUBMITTED') return 'NONE';
  return SE_STATES.includes(status as SelfEmployedState) ? status as SelfEmployedState : 'NONE';
}

function parseStatus(value: unknown): SellerStatus {
  const status = (typeof value === 'string' ? value.toUpperCase() : '') as SellerStatus;
  return STATUSES.includes(status) ? status : 'ACTIVE';
}

/** `AdminSellerDto` (BE-55) → ro'yxat qatori. Telefon — faqat niqoblangan (`****2233`). */
export function parseSellerRow(value: unknown): SellerRow {
  const row = asRecord(value);
  const id = readText(row, 'id');
  if (!id) throw new Error('Sotuvchi qatori kutilgan formatda emas');
  const affiliate = asRecord(row.affiliate);
  const offer = asRecord(row.offer);
  const se = row.selfEmployedStatus;
  const quality = readText(row, 'quality').toUpperCase() as SellerQuality;
  return {
    id,
    name: readText(row, 'name').trim(),
    phone: readText(row, 'phoneMasked'),
    status: parseStatus(row.status),
    statusSince: date(row.statusSince),
    streams: numOrNull(affiliate, 'streams'),
    stoppedStreams: numOrNull(affiliate, 'stoppedStreams'),
    offerVersion: readText(offer, 'version') || null,
    selfEmployed: typeof se === 'string' && se ? { status: seState(se), applicationId: null, submittedAt: null } : null,
    stats: parseStats(row.stats),
    balance: parseBalance(row.balance),
    quality: QUALITIES.includes(quality) ? quality : null,
    lastLoginAt: date(row.lastLoginAt),
    createdAt: readText(row, 'createdAt'),
  };
}

/** `GET /admin/sellers` so'rovi — faqat `AdminSellersQueryDto` maydonlari (contractAssertions bilan tekshiriladi). */
export interface SellersServerParams {
  search?: string;
  status?: SellerStatus;
  productId?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

interface ServerSellers {
  items: SellerRow[];
  total: number;
}

async function fetchSellers(params: SellersServerParams, signal?: AbortSignal): Promise<ServerSellers> {
  const { data } = await httpClient.get<unknown>('/admin/sellers', { params, signal });
  const value = unwrapApiData(data);
  const items = readItems(value, 'items');
  if (!items) throw new Error('Sotuvchilar ro‘yxati kutilgan formatda emas');
  const rows = items.map(parseSellerRow);
  return { items: rows, total: readNumber(asRecord(value), ['total'], rows.length) };
}

const complete = (page: ServerSellers) => page.total <= page.items.length;

/** Kesh: qidiruv, tab va saralash almashganda bir xil so'rov qayta yuborilmaydi (`useSellersCache`). */
export type SellersCache = <T>(key: readonly string[], load: (signal?: AbortSignal) => Promise<T>) => Promise<T>;

const loadVia = <T>(cache: SellersCache | undefined, key: readonly string[], load: (signal?: AbortSignal) => Promise<T>, signal?: AbortSignal) =>
  (cache ? cache(key, load) : load(signal));

/** Holat kartalari: ro'yxat 100 tadan katta bo'lsa — har holat bo'yicha `limit=1` so'rovining `total` i. */
async function serverCounts(scope: SellersServerParams, all: number, signal?: AbortSignal): Promise<SellerCounts> {
  const totals = await Promise.all(STATUSES.map((status) => fetchSellers({ ...scope, status, page: 1, limit: 1 }, signal).then((page) => page.total)));
  return { ALL: all, ACTIVE: totals[0], WARNING: totals[1], HOLD: totals[2], BLOCKED: totals[3] };
}

/**
 * BE-55 ro'yxati. (1) Davr va mahsulot bo'yicha hamma sotuvchi (holat va qidiruvsiz, 100 tagacha) — holat kartalari
 * va JShShIR tarkibi; (2) qidiruv bo'lsa — server qidiruvi (ism, raqam, ID, 6 belgili sahifa kodi). Natija 100 tagacha
 * bo'lsa holat, JShShIR filtri, saralash va sahifalash brauzerda (sonlar serverdagi bilan bir xil). Katta ro'yxatda —
 * server sahifalashi, holat filtri serverda; saralash va JShShIR filtri qo'llanmaydi (`unapplied`, sahifada izoh).
 */
async function getServerSellersPage(query: SellersQuery, signal?: AbortSignal, cache?: SellersCache): Promise<SellersPage> {
  const scope: SellersServerParams = { from: query.from, to: query.to, productId: query.productId || undefined };
  const base = await loadVia(cache, ['server', query.from, query.to, query.productId ?? ''], (inner) => fetchSellers({ ...scope, page: 1, limit: SELLERS_PAGE_MAX }, inner), signal);
  const baseComplete = complete(base);
  const counts = baseComplete ? countSellers(base.items) : await serverCounts(scope, base.total, signal);
  const notVerified = baseComplete ? notVerifiedParts(base.items) : null;
  const search = query.search?.trim() || undefined;
  const pool = search ? await fetchSellers({ ...scope, search, page: 1, limit: SELLERS_PAGE_MAX }, signal) : base;
  if (complete(pool)) {
    const filtered = sortSellers(pool.items.filter((row) => (!query.status || row.status === query.status) && matchesSelfEmployed(row, query.selfEmployed)), query.sort);
    const start = (query.page - 1) * query.limit;
    return { items: filtered.slice(start, start + query.limit), total: filtered.length, page: query.page, limit: query.limit, counts, notVerified, source: 'server', unapplied: [], dropped: [] };
  }
  const page = await fetchSellers({ ...scope, search, status: query.status, page: query.page, limit: Math.min(query.limit, SELLERS_PAGE_MAX) }, signal);
  return {
    items: page.items,
    total: page.total,
    page: query.page,
    limit: query.limit,
    counts,
    notVerified,
    source: 'server',
    unapplied: ['sort', ...(query.selfEmployed ? ['selfEmployed' as const] : [])],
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
    quality: null,
    lastLoginAt: null,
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
export async function composeSellersPage(query: SellersQuery, signal?: AbortSignal, cache?: SellersCache): Promise<SellersPage> {
  const scope: SellersScope = { from: query.from, to: query.to, productId: query.productId };
  const base = await loadVia(cache, ['base', query.from, query.to, query.productId ?? ''], (inner) => loadSellersBase(scope, inner), signal);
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
    unapplied: [],
    dropped: base.dropped,
  };
}

/** Sotuvchilar ro'yxati: BE-55 `GET /admin/sellers`; eski backend (yo'l yo'q) — mavjud endpointlardan. */
export async function getSellersPage(query: SellersQuery, signal?: AbortSignal, cache?: SellersCache): Promise<SellersPage> {
  try {
    return await getServerSellersPage(query, signal, cache);
  } catch (error) {
    if (!isRouteMissing(error)) throw error;
    return composeSellersPage(query, signal, cache);
  }
}

/**
 * Eksport: joriy filtrlar bo'yicha hamma qator (100 talik sahifalar, eng ko'pi 1000). Holat va qidiruv — serverda;
 * JShShIR filtri va saralash — to'liq ro'yxat ustida brauzerda.
 */
export async function getAllSellers(query: Omit<SellersQuery, 'page' | 'limit'>, signal?: AbortSignal, cache?: SellersCache): Promise<SellerRow[]> {
  const rows: SellerRow[] = [];
  try {
    const params: SellersServerParams = { from: query.from, to: query.to, productId: query.productId || undefined, search: query.search?.trim() || undefined, status: query.status };
    for (let page = 1; page <= 10; page += 1) {
      const result = await fetchSellers({ ...params, page, limit: SELLERS_PAGE_MAX }, signal);
      rows.push(...result.items);
      if (rows.length >= result.total || !result.items.length) break;
    }
    return sortSellers(rows.filter((row) => matchesSelfEmployed(row, query.selfEmployed)), query.sort);
  } catch (error) {
    if (!isRouteMissing(error)) throw error;
  }
  for (let page = 1; page <= 10; page += 1) {
    const result = await composeSellersPage({ ...query, page, limit: SELLERS_PAGE_MAX }, signal, cache);
    rows.push(...result.items);
    if (rows.length >= result.total || !result.items.length) break;
  }
  return rows;
}

// ── Sotuvchi kartasi ──

/** Karta topilmadi: BE-55 404 «Sotuvchi topilmadi», noto'g'ri ID (400) yoki yig'ishda hisob yo'q / sotuvchi emas. */
export class SellerNotFoundError extends Error {
  constructor() {
    super('Sotuvchi topilmadi');
    this.name = 'SellerNotFoundError';
  }
}

const SANCTION_ACTION = { WARNING: 'WARN', HOLD: 'HOLD_FEE' } as const;

/**
 * BE-55 `seller.sanction` — faqat tur va sana; sabab va kim — kartadagi choralar (`measures`) ichidagi shu turdagi
 * oxirgi qarordan (bo'lmasa — `null`).
 */
function parseSanction(value: unknown, measures: readonly UnknownRecord[]): SellerSanction | null {
  const row = objectOrNull(value);
  if (!row) return null;
  const kind = readText(row, 'kind').toUpperCase();
  const since = date(row.since);
  if ((kind !== 'WARNING' && kind !== 'HOLD') || !since) return null;
  const action = measures.find((item) => readText(item, 'action') === SANCTION_ACTION[kind]);
  return { kind, since, until: null, by: action ? readText(action, 'actorName') || null : null, reason: action ? readText(action, 'reason') || null : null };
}

/**
 * `AdminSellerCardDto` (BE-55) → karta: `seller` (holat, blok, oferta), `balance` (sotuvchi kabinetidagi bilan bir xil),
 * `streams` (100 tagacha), `selfEmployed` (JShShIR oxirgi 4 raqami, faoliyat), `unavailable` (javob bermagan manbalar).
 * To'lov kartasi va raqam tasdiqlangan sana — backendda yo'q (`undefined` — «server tomonidan hali berilmaydi»).
 */
export function parseSellerCard(value: unknown): SellerProfile {
  const card = asRecord(unwrapApiData(value));
  const seller = objectOrNull(card.seller);
  if (!seller) throw new Error('Sotuvchi kartasi kutilgan formatda emas');
  const row = parseSellerRow(seller);
  const measures = (readItems(card.measures, 'items') ?? []).map(asRecord);
  const block = objectOrNull(seller.block);
  const offer = objectOrNull(seller.offer);
  const se = objectOrNull(card.selfEmployed);
  const unavailable = Array.isArray(card.unavailable) ? card.unavailable.filter((item): item is string => typeof item === 'string') : [];
  const streams = Array.isArray(card.streams) && !unavailable.includes('streams') ? card.streams.map(parseStream).filter((item) => item.id) : null;
  const blockSource = block ? readText(block, 'source').toUpperCase() : '';
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    status: row.status,
    createdAt: row.createdAt,
    sanction: row.status === 'BLOCKED' ? null : parseSanction(seller.sanction, measures),
    block: row.status === 'BLOCKED' ? {
      at: block ? date(block.at) : null,
      by: block ? readText(block, 'by') || null : null,
      reason: block ? readText(block, 'reason') || null : null,
      source: blockSource === 'FRAUD' ? 'FRAUD' : 'ADMIN',
    } : null,
    selfEmployed: se
      ? { status: seState(se.status), applicationId: null, submittedAt: date(se.submittedAt), pinflLast4: readText(se, 'pinflLast4') || null, activity: readText(se, 'activity') || null, checkedAt: date(se.checkedAt) }
      : row.selfEmployed ? { ...row.selfEmployed, pinflLast4: null, activity: null, checkedAt: null } : null,
    balance: parseBalance(card.balance) ?? row.balance ?? { available: null, hold: null, at: null },
    offer: offer && readText(offer, 'version') ? { version: readText(offer, 'version'), acceptedAt: readText(offer, 'acceptedAt'), current: offer.current === true } : null,
    payoutCard: undefined,
    phoneVerifiedAt: undefined,
    streams,
    streamsTotal: streams ? readNumber(card, ['streamsTotal'], streams.length) : null,
    unavailable,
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
    streams: null,
    streamsTotal: null,
    unavailable: [],
    source: 'composed',
  };
}

/** Karta davrsiz so'raladi (server sukuti — 30 kun): «Natija» va «Lidlar» davri BE-46 va `/admin/leads` dan olinadi. */
export async function getSellerProfile(id: string, signal?: AbortSignal): Promise<SellerProfile> {
  try {
    const { data } = await httpClient.get<unknown>(`/admin/sellers/${encodeURIComponent(id)}`, { signal });
    return parseSellerCard(data);
  } catch (error) {
    if (isRouteMissing(error)) return composeSellerProfile(id, signal);
    // 404 «Sotuvchi topilmadi»; 400 «id musbat son bo‘lishi kerak» — havoladagi ID noto'g'ri.
    if (axios.isAxiosError(error) && [400, 404].includes(error.response?.status ?? 0)) throw new SellerNotFoundError();
    throw error;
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

/** `stop.source` (BE-55): ADMIN, FRAUD yoki SELLER_BLOCKED (sotuvchi bloklangani). */
function stopKind(value: string): StreamStopKind {
  if (value === 'FRAUD') return 'FRAUD';
  if (value === 'SELLER_BLOCKED' || value === 'BLOCK') return 'BLOCK';
  return 'ADMIN';
}

/** `AdminStreamDto` (BE-55) → sahifa. Ustama, qoldiq, integratsiyalar va sotuvlar backendda yo'q — `null`. */
export function parseStream(value: unknown): SellerStream {
  const row = asRecord(value);
  const stop = objectOrNull(row.stop);
  const integrations = objectOrNull(row.integrations);
  const status = readText(row, 'status').toUpperCase() === 'STOPPED' ? 'STOPPED' : 'ACTIVE';
  return {
    id: readText(row, 'id'),
    code: readText(row, 'code'),
    link: readText(row, 'link') || null,
    affiliateId: readText(row, 'affiliateId'),
    affiliateName: readText(row, 'affiliateName'),
    productId: readText(row, 'productId'),
    productName: readText(row, 'productName'),
    salePrice: readNumber(row, ['salePrice']),
    markup: numOrNull(row, 'markup'),
    status,
    stop: status === 'STOPPED' && stop
      ? { at: date(stop.at), by: readText(stop, 'byName') || null, reason: readText(stop, 'reason') || null, kind: stopKind(readText(stop, 'source', 'kind').toUpperCase()) }
      : null,
    outOfStock: typeof row.outOfStock === 'boolean' ? row.outOfStock : null,
    integrations: integrations
      ? { postback: integrations.postback === true, metaPixel: integrations.metaPixel === true, capi: integrations.capi === true, tiktokPixel: integrations.tiktokPixel === true }
      : null,
    clicks: readNumber(row, ['clicks']),
    leads: readNumber(row, ['leads']),
    sales: numOrNull(row, 'sales'),
    createdAt: readText(row, 'createdAt'),
  };
}

/** Sahifa kodi formati (backend `STREAM_CODE_PATTERN`): aniq 6 belgi — `code` filtri faqat shunda yuboriladi. */
export const STREAM_CODE = /^[A-Za-z0-9]{6}$/;

/** `GET /admin/streams` so'rovi — faqat `AdminStreamsQueryDto` maydonlari (davr, qidiruv yo'q — 400). */
export type StreamsServerParams = Partial<Pick<StreamsQuery, 'affiliateId' | 'status' | 'productId' | 'code'>> & { page?: number; limit?: number };

function streamParams(query: StreamsQuery): StreamsServerParams {
  return {
    affiliateId: query.affiliateId || undefined,
    productId: query.productId || undefined,
    status: query.status,
    code: query.code && STREAM_CODE.test(query.code) ? query.code : undefined,
    page: query.page,
    limit: Math.min(query.limit, 100),
  };
}

/** Hamma sahifa yoki bitta sotuvchiniki — BE-55 `GET /admin/streams` (yangisi oldin); eski backend — `MISSING`. */
export async function getStreams(query: StreamsQuery, signal?: AbortSignal): Promise<StreamsPage | Missing> {
  try {
    const { data } = await httpClient.get<unknown>('/admin/streams', { params: streamParams(query), signal });
    const value = unwrapApiData(data);
    const items = readItems(value, 'items');
    if (!items) throw new Error('Sahifalar ro‘yxati kutilgan formatda emas');
    const record = asRecord(value);
    const streams = items.map(parseStream).filter((item) => item.id);
    return {
      items: streams,
      total: readNumber(record, ['total'], streams.length),
      page: readNumber(record, ['page'], query.page),
      limit: readNumber(record, ['limit'], query.limit),
    };
  } catch (error) {
    if (isRouteMissing(error)) return MISSING;
    throw error;
  }
}

/** Holat kartalari («Hammasi», «Faol», «To‘xtatilgan»): backend sanoq bermaydi — har biri `limit=1` so'rovining `total` i. */
export async function getStreamCounts(scope: Pick<StreamsQuery, 'affiliateId' | 'productId' | 'code'>, signal?: AbortSignal): Promise<StreamCounts | Missing> {
  const pages = await Promise.all(([undefined, 'ACTIVE', 'STOPPED'] as const).map((status) => getStreams({ ...scope, status, page: 1, limit: 1 }, signal)));
  if (pages.some((page) => isMissing(page))) return MISSING;
  const [all, active, stopped] = pages as StreamsPage[];
  return { ALL: all.total, ACTIVE: active.total, STOPPED: stopped.total };
}

/** `POST /admin/streams/{id}/stop` va `…/resume` tanalari (contractAssertions — `AdminStream*BodyDto` bilan solishtiriladi). */
export interface StreamStopBody {
  reason: string;
}
export interface StreamResumeBody extends StreamStopBody {
  overrideFraud?: boolean;
}

/** Sahifani to'xtatish (`POST …/stop`): sabab majburiy, 1–500 belgi (bo'sh sabab yuborilmaydi; server ham 400). */
export async function stopStream({ id, reason }: { id: string; reason: string }): Promise<SellerStream> {
  const body: StreamStopBody = { reason: reason.trim() };
  const { data } = await httpClient.post<unknown>(`/admin/streams/${encodeURIComponent(id)}/stop`, body, { timeout: REQUEST_TIMEOUT.action });
  return parseStream(unwrapApiData(data));
}

/**
 * Qayta ochish: sabab majburiy. Firibgarlik qarori bilan to'xtatilgan sahifa — faqat `overrideFraud: true` bilan
 * (aks holda 409 `STREAM_FRAUD_STOPPED`); sotuvchi bloklangan — 409 `AFFILIATE_BLOCKED`; to'xtatilmagan — 409 `STREAM_NOT_STOPPED`.
 */
export async function resumeStream({ id, reason, overrideFraud = false }: { id: string; reason: string; overrideFraud?: boolean }): Promise<SellerStream> {
  const body: StreamResumeBody = overrideFraud ? { reason: reason.trim(), overrideFraud: true } : { reason: reason.trim() };
  const { data } = await httpClient.post<unknown>(`/admin/streams/${encodeURIComponent(id)}/resume`, body, { timeout: REQUEST_TIMEOUT.action });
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

/** Blokdan chiqarish (backend tanani o'qimaydi — sabab auditga yozilmaydi; `reason` — taklif, bloklashdagidek). */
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
