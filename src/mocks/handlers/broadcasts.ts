import { http } from 'msw';
import type { components } from '../../generated/api-types';
import { db } from '../db';
import { allMockAccounts, type MockAccount } from '../fixtures/users';
import { mockNow } from '../mockClock';
import { API, addDays, fail, ok, pageOf, seeded, tashkentDate } from '../utils';
import { currentMockUser } from './auth';
import { pushMockBroadcastNotification } from './common';

type Schemas = components['schemas'];
type Broadcast = Schemas['BroadcastDto'];
type Segment = Schemas['SellerSegmentDto'];
type Quality = NonNullable<Segment['quality']>;
type Channel = Schemas['BroadcastDto']['channels'][number];

/**
 * Ommaviy xabarlar (FE-62, BE-87 ADM-7) — backend `admin-notifications.controller.ts`, `broadcast.service.ts`,
 * `seller-segment.service.ts` (notification + lead + identity) bo'yicha:
 * - `POST /admin/broadcast/preview` (200) va `POST /admin/broadcast` (202) — faqat SUPERADMIN; `GET /admin/broadcasts`
 *   — ADMIN va SUPERADMIN; boshqasi 403, sessiyasiz 401.
 * - Gateway ValidationPipe (`whitelist` + `forbidNonWhitelisted`): notanish maydon 400; segment shartlari VA bilan;
 *   noma'lum kategoriya 404; offer sotuvchilarga ochiq bo'lmasa 400; 50 000 dan ko'p qabul qiluvchi 400.
 * - Token — xabar va qabul qiluvchilar soni SHA-256 izi: o'zgargan bo'lsa 409, o'sha token qayta — `idempotent: true`.
 * - Yuborish fonda, 50 talik bo'laklar bilan: mock da har `GET /admin/broadcasts` bir qadam (QUEUED → SENDING → bo'lak →
 *   DONE). Yetkazish paytida bloklangan, o'chirilgan sotuvchi o'tkazib yuboriladi (`sentCount` ga kirmaydi). Kabinet
 *   xabari — `type: 'broadcast'`, `data` backend `messageData` dagidek.
 */

const BATCH = 50;
const MAX_RECIPIENTS = 50_000;
const MAX_ACTIVE_DAYS = 90;
const CHANNELS: readonly Channel[] = ['sms', 'email'];
const QUALITIES: readonly Quality[] = ['OK', 'LOW', 'NOT_RATED'];
const TOP_FIELDS = ['segment', 'offerId', 'channels', 'title', 'body'];
const SEGMENT_FIELDS = ['activeDays', 'categoryId', 'quality', 'registeredFrom', 'registeredTo'];
const BIGINT = /^[1-9]\d{0,18}$/;
const DAY_FORMAT = /^\d{4}-\d{2}-\d{2}$/;
const CREATE_STREAM = 'CREATE_STREAM';

/** Sotuvchining segment belgilari: oxirgi lid, sifat (oxirgi 30 kun) va ro'yxatdan o'tgan kun (Toshkent). */
interface SellerProfile {
  lastLeadDaysAgo: number | null;
  quality: Quality;
  registeredDaysAgo: number;
}

/** Tayyor sotuvchilar: Jasur — faol (kecha lid), Sevara — 12 kun oldin, sifati past (TC4 segmenti shu farqqa tayanadi). */
const KNOWN_PROFILES: Record<string, SellerProfile> = {
  'U-0001': { lastLeadDaysAgo: 1, quality: 'OK', registeredDaysAgo: 140 },
  'U-0010': { lastLeadDaysAgo: 12, quality: 'LOW', registeredDaysAgo: 25 },
};

function profileOf(account: MockAccount): SellerProfile {
  const known = KNOWN_PROFILES[account.id];
  if (known) return known;
  const idle = seeded(`${account.id}:idle`, 0, 4) === 0;
  return {
    lastLeadDaysAgo: idle ? null : seeded(`${account.id}:lead`, 0, 60),
    quality: QUALITIES[seeded(`${account.id}:quality`, 0, QUALITIES.length - 1)],
    registeredDaysAgo: seeded(`${account.id}:registered`, 3, 420),
  };
}

/** Sahifalari bor offerlar: Jasur — `db.streams`, Sevara — `db.otherStreams`; qolganlari — barqaror tanlangan bitta offer. */
function pageProducts(account: MockAccount): string[] {
  if (account.id === 'U-0001') return db.streams.map((stream) => stream.productId);
  if (account.id === 'U-0010') return db.otherStreams.map((stream) => stream.productId);
  const products = db.adminProducts.filter((product) => product.cpaEnabled);
  const pick = seeded(`${account.id}:page`, 0, products.length);
  return pick < products.length ? [products[pick].id] : [];
}

interface MockBroadcast extends Broadcast {
  previewToken: string;
  /** Ko'rib chiqilgan qabul qiluvchilar (backend `broadcast_recipient`), id o'sish tartibida. */
  recipients: string[];
  cursor: number;
  data: Record<string, unknown>;
}

let broadcasts: MockBroadcast[] = [];
let broadcastSeq = 900;
let smsAvailable = true;

export function resetMockBroadcasts(): void {
  broadcasts = [];
  broadcastSeq = 900;
  smsAvailable = true;
}

/** E2E: SMS provayderi ulanmagan muhit (`smsAvailable: false`). */
export function setMockBroadcastSms(available: boolean): void {
  smsAvailable = available;
}

/** E2E va dev: tarixga tayyor xabar (holat, yetkazilgan son, xato) — yuborish oqimisiz. */
export function seedMockBroadcast(input: Partial<Broadcast> & Pick<Broadcast, 'title' | 'body'>): Broadcast {
  const now = new Date(mockNow()).toISOString();
  const item: MockBroadcast = {
    id: String((broadcastSeq += 1)),
    audience: 'sellers',
    segment: {},
    offer: null,
    channels: [],
    recipientsCount: 0,
    sentCount: 0,
    status: 'DONE',
    createdBy: 'U-0008',
    createdAt: now,
    finishedAt: input.status === 'QUEUED' || input.status === 'SENDING' ? null : now,
    lastError: null,
    ...input,
    previewToken: `seed-${broadcastSeq}`,
    recipients: [],
    cursor: 0,
    data: { broadcastId: String(broadcastSeq) },
  };
  // Tayyor yozuv fonda davom etmaydi: qadamlar faqat yuborish oqimidagi xabarda.
  item.cursor = item.status === 'QUEUED' || item.status === 'SENDING' ? -1 : 0;
  broadcasts.push(item);
  return publicBroadcast(item);
}

/** Javob — backend `toDto` maydonlari (token, qabul qiluvchilar, kursor javobda yo'q). */
function publicBroadcast(item: MockBroadcast): Broadcast {
  return {
    id: item.id, audience: item.audience, segment: item.segment, offer: item.offer, channels: item.channels, title: item.title, body: item.body,
    recipientsCount: item.recipientsCount, sentCount: item.sentCount, status: item.status, createdBy: item.createdBy, createdAt: item.createdAt,
    finishedAt: item.finishedAt, lastError: item.lastError,
  };
}

const invalid = (field: string, message: string) =>
  fail(400, 'VALIDATION_ERROR', message, undefined, { details: [{ field, error: message }] });
const bad = (message: string) => fail(400, 'VALIDATION_ERROR', message);

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function realDay(value: string): boolean {
  if (!DAY_FORMAT.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(value);
}

interface Message {
  segment: Segment;
  offerId: string | null;
  channels: Channel[];
  title: string;
  body: string;
}

/** Gateway DTO (class-validator) va servis `normalize` tekshiruvlari; xato bo'lsa — javob. */
function readMessage(raw: unknown, allowed: readonly string[]): Message | Response {
  if (!isObject(raw)) return bad('So‘rov tanasi obyekt bo‘lsin');
  const unknown = Object.keys(raw).filter((key) => !allowed.includes(key));
  if (unknown.length) return invalid(unknown[0], `property ${unknown[0]} should not exist`);

  const segment: Segment = {};
  if (raw.segment !== undefined && raw.segment !== null) {
    if (!isObject(raw.segment)) return invalid('segment', 'nested property segment must be either object or array');
    const extra = Object.keys(raw.segment).filter((key) => !SEGMENT_FIELDS.includes(key));
    if (extra.length) return invalid(`segment.${extra[0]}`, `property ${extra[0]} should not exist`);
    const s = raw.segment;
    if (s.activeDays !== undefined && s.activeDays !== null) {
      const days = Number(s.activeDays);
      if (!Number.isInteger(days) || days < 1 || days > MAX_ACTIVE_DAYS) return invalid('segment.activeDays', `activeDays 1..${MAX_ACTIVE_DAYS} butun son bo‘lsin`);
      segment.activeDays = days;
    }
    if (s.categoryId !== undefined && s.categoryId !== null && s.categoryId !== '') {
      if (typeof s.categoryId !== 'string' || !BIGINT.test(s.categoryId)) return invalid('segment.categoryId', 'categoryId musbat son bo‘lsin');
      segment.categoryId = s.categoryId;
    }
    if (s.quality !== undefined && s.quality !== null) {
      if (!QUALITIES.includes(s.quality as Quality)) return invalid('segment.quality', 'quality OK, LOW yoki NOT_RATED bo‘lsin');
      segment.quality = s.quality as Quality;
    }
    for (const key of ['registeredFrom', 'registeredTo'] as const) {
      const value = s[key];
      if (value === undefined || value === null || value === '') continue;
      if (typeof value !== 'string' || !realDay(value)) return invalid(`segment.${key}`, `${key} YYYY-MM-DD sana`);
      segment[key] = value;
    }
    if (segment.registeredFrom && segment.registeredTo && segment.registeredFrom > segment.registeredTo)
      return invalid('segment.registeredFrom', 'registeredFrom registeredTo dan katta bo‘lmasin');
  }

  let offerId: string | null = null;
  if (raw.offerId !== undefined && raw.offerId !== null && raw.offerId !== '') {
    if (typeof raw.offerId !== 'string' || !BIGINT.test(raw.offerId)) return invalid('offerId', 'offerId musbat son bo‘lsin');
    offerId = raw.offerId;
  }

  let channels: Channel[] = [];
  if (raw.channels !== undefined && raw.channels !== null) {
    if (!Array.isArray(raw.channels)) return invalid('channels', 'channels must be an array');
    if (new Set(raw.channels).size !== raw.channels.length) return invalid('channels', "All channels's elements must be unique");
    if (!raw.channels.every((channel) => CHANNELS.includes(channel as Channel))) return invalid('channels', `each value in channels must be one of the following values: ${CHANNELS.join(', ')}`);
    channels = [...(raw.channels as Channel[])].sort();
  }

  for (const key of ['title', 'body'] as const) {
    const value = raw[key];
    const max = key === 'title' ? 255 : 2000;
    if (typeof value !== 'string') return invalid(key, `${key} must be a string`);
    if (!value) return invalid(key, `${key} should not be empty`);
    if (value.length > max) return invalid(key, `${key} must be shorter than or equal to ${max} characters`);
  }
  const title = String(raw.title).trim();
  const body = String(raw.body).trim();
  if (!title || !body) return bad('Sarlavha va matn bo‘sh bo‘lmasin');
  return { segment, offerId, channels, title, body };
}

/** Offer sotuvchilarga ochiq bo'lishi shart (katalog `cpaAvailable` va olib tashlanmagan) — aks holda 400. */
function offerOf(offerId: string | null): Schemas['BroadcastOfferDto'] | null | Response {
  if (!offerId) return null;
  const product = db.adminProducts.find((item) => item.id === offerId);
  const open = product && product.status === 'ACTIVE' && product.cpaEnabled && !product.isBlocked;
  if (!open) return bad('Offer topilmadi yoki sotuvchilarga ochiq emas — sahifa yaratib bo‘lmaydi');
  return { id: product.id, name: product.name };
}

/** Kategoriya va uning ichki kategoriyalari; topilmasa — null (backend katalog 404). */
function categoryIds(categoryId: string): Set<string> | null {
  if (!db.categories.some((item) => item.id === categoryId)) return null;
  const ids = new Set([categoryId]);
  for (let grew = true; grew;) {
    grew = false;
    for (const item of db.categories) {
      if (item.parentId && ids.has(item.parentId) && !ids.has(item.id)) {
        ids.add(item.id);
        grew = true;
      }
    }
  }
  return ids;
}

const activeSeller = (account: MockAccount) => account.role === 'AFFILIATE' && account.isActive && !account.isBlocked && !account.isDeleted;

/** Segmentdagi sotuvchilar (lead + identity tomoni), id tartibida; xato — javob. */
function resolve(segment: Segment, now: number): string[] | Response {
  let products: Set<string> | null = null;
  if (segment.categoryId) {
    const categories = categoryIds(segment.categoryId);
    if (!categories) return fail(404, 'NOT_FOUND', 'Kategoriya topilmadi');
    products = new Set(db.adminProducts.filter((product) => product.categoryId && categories.has(product.categoryId)).map((product) => product.id));
  }
  const today = tashkentDate(now);
  const ids = allMockAccounts()
    .filter(activeSeller)
    .filter((account) => {
      const profile = profileOf(account);
      if (segment.activeDays && (profile.lastLeadDaysAgo === null || profile.lastLeadDaysAgo >= segment.activeDays)) return false;
      if (products && !pageProducts(account).some((id) => products.has(id))) return false;
      if (segment.quality && profile.quality !== segment.quality) return false;
      const registered = addDays(today, -profile.registeredDaysAgo);
      if (segment.registeredFrom && registered < segment.registeredFrom) return false;
      if (segment.registeredTo && registered > segment.registeredTo) return false;
      return true;
    })
    .map((account) => account.id)
    .sort();
  if (ids.length > MAX_RECIPIENTS) return bad(`Segmentda ${ids.length} sotuvchi — bir xabarga ${MAX_RECIPIENTS} tagacha; segmentni toraytiring`);
  return ids;
}

/** Backend `token`: xabar + qabul qiluvchilar soni SHA-256 (hex). */
async function tokenOf(message: Message, count: number): Promise<string> {
  const text = JSON.stringify(['BE-87', message.segment, message.offerId, message.channels, message.title, message.body, count]);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Barqaror kalitlar tartibi (backend `normalize` natijasi) — token shunga bog'liq. */
function orderedSegment(segment: Segment): Segment {
  const result: Segment = {};
  for (const key of SEGMENT_FIELDS as (keyof Segment)[]) if (segment[key] !== undefined) Object.assign(result, { [key]: segment[key] });
  return result;
}

/** SMS 18:00–09:00 (Toshkent) da yuborilmaydi — keyingi 09:00 (UTC+5). */
function smsQuietUntil(now: number): string | null {
  const hour = new Date(now + 5 * 3_600_000).getUTCHours();
  if (hour >= 9 && hour < 18) return null;
  const day = tashkentDate(now);
  const next = hour >= 18 ? addDays(day, 1) : day;
  return new Date(Date.parse(`${next}T04:00:00Z`)).toISOString();
}

type Guarded = { ok: true; user: MockAccount } | { ok: false; response: Response };

function guard(request: Request, cookies: Record<string, string>, roles: readonly string[]): Guarded {
  const user = currentMockUser(request, cookies);
  if (!user) return { ok: false, response: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan') };
  if (!roles.includes(user.role)) return { ok: false, response: fail(403, 'FORBIDDEN', 'Bu amal uchun ruxsat yo‘q') };
  return { ok: true, user };
}

/** Fondagi bir qadam: QUEUED → SENDING; keyin 50 talik bo'lak; oxirgisidan keyin DONE. */
function advance(item: MockBroadcast): void {
  if (item.cursor < 0) return;
  const at = new Date(mockNow()).toISOString();
  if (item.status === 'QUEUED') {
    item.status = 'SENDING';
    return;
  }
  if (item.status !== 'SENDING') return;
  const batch = item.recipients.slice(item.cursor, item.cursor + BATCH);
  const accounts = new Map(allMockAccounts().map((account) => [account.id, account]));
  for (const userId of batch) {
    const account = accounts.get(userId);
    // Shu orada bloklangan, o'chirilgan yoki nofaol bo'lgan sotuvchiga yuborilmaydi (sanalmaydi).
    if (!account || !activeSeller(account)) continue;
    pushMockBroadcastNotification(userId, { title: item.title, body: item.body, data: item.data }, at);
    item.sentCount += 1;
  }
  item.cursor += batch.length;
  if (batch.length < BATCH || item.cursor >= item.recipients.length) {
    item.status = 'DONE';
    item.finishedAt = at;
  }
}

/** Servis tomoni: offer, segment va token (gateway tekshiruvidan keyin). */
async function evaluate(message: Message) {
  message.segment = orderedSegment(message.segment);
  const offer = offerOf(message.offerId);
  if (offer instanceof Response) return offer;
  const ids = resolve(message.segment, mockNow());
  if (ids instanceof Response) return ids;
  return { message, offer, ids, token: await tokenOf(message, ids.length) };
}

export const broadcastHandlers = [
  http.post(`${API}/admin/broadcast/preview`, async ({ request, cookies }) => {
    const access = guard(request, cookies, ['SUPERADMIN']);
    if (!access.ok) return access.response;
    const message = readMessage(await request.json().catch(() => null), TOP_FIELDS);
    if (message instanceof Response) return message;
    const prepared = await evaluate(message);
    if (prepared instanceof Response) return prepared;
    const { offer, ids, token } = prepared;
    const result: Schemas['BroadcastPreviewResultDto'] = {
      segment: message.segment,
      offer,
      channels: message.channels,
      title: message.title,
      body: message.body,
      recipientsCount: ids.length,
      previewToken: token,
      smsDeferredUntil: message.channels.includes('sms') ? smsQuietUntil(mockNow()) : null,
      smsAvailable,
    };
    return ok(result);
  }),

  http.post(`${API}/admin/broadcast`, async ({ request, cookies }) => {
    const access = guard(request, cookies, ['SUPERADMIN']);
    if (!access.ok) return access.response;
    const raw = (await request.json().catch(() => null)) as unknown;
    const message = readMessage(raw, [...TOP_FIELDS, 'previewToken']);
    if (message instanceof Response) return message;
    const previewToken = isObject(raw) ? raw.previewToken : undefined;
    if (typeof previewToken !== 'string' || !/^[a-f0-9]{64}$/.test(previewToken))
      return invalid('previewToken', 'previewToken must match /^[a-f0-9]{64}$/ regular expression');
    // Backend: o'sha token bilan yaratilgan xabar bo'lsa — qayta yaratilmaydi (segment va offer qayta tekshirilmaydi).
    const existing = broadcasts.find((item) => item.previewToken === previewToken);
    if (existing) return ok({ ...publicBroadcast(existing), idempotent: true }, 202);
    const prepared = await evaluate(message);
    if (prepared instanceof Response) return prepared;
    const { offer, ids, token } = prepared;
    if (token !== previewToken) return fail(409, 'CONFLICT', 'Xabar yoki qabul qiluvchilar soni ko‘rib chiqilgandan keyin o‘zgardi — qayta ko‘rib chiqing');
    if (!ids.length) return bad('Tanlangan segmentda sotuvchi yo‘q');
    const id = String((broadcastSeq += 1));
    const item: MockBroadcast = {
      id,
      audience: 'sellers',
      segment: message.segment,
      offer,
      channels: message.channels,
      title: message.title,
      body: message.body,
      recipientsCount: ids.length,
      sentCount: 0,
      status: 'QUEUED',
      createdBy: access.user.id,
      createdAt: new Date(mockNow()).toISOString(),
      finishedAt: null,
      lastError: null,
      previewToken,
      recipients: ids,
      cursor: 0,
      data: offer ? { broadcastId: id, offerId: offer.id, offerName: offer.name, action: CREATE_STREAM } : { broadcastId: id },
    };
    broadcasts.push(item);
    return ok(publicBroadcast(item), 202);
  }),

  http.get(`${API}/admin/broadcasts`, ({ request, cookies }) => {
    const access = guard(request, cookies, ['ADMIN', 'SUPERADMIN']);
    if (!access.ok) return access.response;
    const url = new URL(request.url);
    const extra = [...url.searchParams.keys()].find((key) => key !== 'page' && key !== 'limit');
    if (extra) return invalid(extra, `property ${extra} should not exist`);
    for (const key of ['page', 'limit'] as const) {
      const value = url.searchParams.get(key);
      if (value === null) continue;
      const number = Number(value);
      if (!Number.isInteger(number) || number < 1 || (key === 'limit' && number > 100))
        return invalid(key, key === 'limit' ? 'limit must not be greater than 100' : `${key} must not be less than 1`);
    }
    broadcasts.forEach(advance);
    const items = [...broadcasts]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || Number(b.id) - Number(a.id))
      .map(publicBroadcast);
    return ok(pageOf(items, url));
  }),
];

/** Mock sotuvchining segment belgilari — e2e TC4 kutilgan qabul qiluvchilarni shu bilan hisoblaydi. */
export function mockSellerSegmentProfile(userId: string): (SellerProfile & { registeredOn: string; products: string[] }) | null {
  const account = allMockAccounts().find((item) => item.id === userId);
  if (!account) return null;
  const profile = profileOf(account);
  return { ...profile, registeredOn: addDays(tashkentDate(mockNow()), -profile.registeredDaysAgo), products: pageProducts(account) };
}

/** E2E: segment bo'yicha kutilgan qabul qiluvchilar (handler bilan bir manba). */
export function mockSegmentRecipients(segment: Segment): string[] {
  const ids = resolve(orderedSegment(segment), mockNow());
  return ids instanceof Response ? [] : ids;
}
