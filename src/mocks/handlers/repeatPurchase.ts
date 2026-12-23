import { http } from 'msw';
import type {
  CampaignStatus,
  MarketingConsent,
  MarketingConsentEvent,
  RepeatCampaign,
  RepeatCampaignPreview,
  RepeatCampaignSegment,
  RepeatCampaignSettings,
  RepeatChannel,
  RepeatOffer,
  RepeatShareRecord,
  RepeatShareState,
  RepeatShareStats,
} from '../../features/repeatPurchase/model/repeatPurchaseTypes';
import type { BalanceMovement } from '../../features/sellerFinance/model/sellerFinanceTypes';
import { db } from '../db';
import type { MockAccount } from '../fixtures/users';
import { mockNow } from '../mockClock';
import { addDays, API, fail, ok, pageOf, seeded, tashkentDate } from '../utils';
import { currentMockUser } from './auth';

/**
 * Takroriy xarid (FE-83) — backend bilan bir xil:
 * - BE-110 (real, `affiliate-repeat-share.controller.ts`, `repeat-share.service.ts`): `GET /affiliate/stats/repeat-share`
 *   — faqat AFFILIATE (boshqasi 403), sotuvchi tokendan; `from`/`to` — `@Matches(YYYY-MM-DD)` (400 `details[].field = ''`),
 *   mavjud bo'lmagan kun va `from > to` — servis 400 (`details` siz); notanish parametr — `property X should not exist`.
 *   Ulush yetkazilganda yoziladi (HOLD), Elchi o'tkazgach AVAILABLE, qaytarilsa REVERSED; balans («Balans» mocki) va
 *   statistika daromadi («Statistika» mocki) shu yozuvlarni o'z ichiga oladi (backend ledger kabi).
 * - BE-108 (real, `admin-marketing-consents.controller.ts`): `GET /admin/marketing-consents?phone`, `POST …/revoke`
 *   — ADMIN, SUPERADMIN; `phone` `^\+998\d{9}$`; yozuvi yo'q raqam — `status: null`; takror bekor qilish — o'zgarishsiz.
 * - Taklif (docs/api-taklif/fe-83-takroriy-xarid.md): BE-109 `admin/repeat-campaigns*` va BE-110 yozuvlar ro'yxati —
 *   qat'iy NestJS kabi (notanish maydon 400, noto'g'ri rol 403, yo'q kampaniya 404 «Kampaniya topilmadi»).
 *
 * Takroriy narx — BE-110 `repeatPurchasePrice`: ⌈(tasdiqlangan − sotuvchi haqi) / (1 − ulush%)⌉ 1 000 ga yuqoriga,
 * ulush ⌊narx × ulush%⌋. Ulush foizi — mock sozlamasidan (sukut 3 — backend testlaridagi sinov qiymati; sahifa uni
 * faqat API dan oladi).
 *
 * Cookie `mockRepeatPurchase` (vergul bilan): `history` — Jasur (U-0001) va Sevara (U-0010) ulush tarixi;
 * `records-missing` — yozuvlar ro'yxati 404 «Cannot GET» (real backend hozir shunday); `campaigns-missing` — BE-109
 * yo'llari 404 (real backend hozir shunday); `off` — ulush foizi 0; `empty` — tayyor kampaniyalar yo'q;
 * `stats-error`, `campaigns-error` — 500.
 */

const FORBIDDEN = 'Bu amal uchun ruxsat yetarli emas';
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const BIGINT = /^[1-9]\d{0,18}$/;
const PHONE_RE = /^\+998\d{9}$/;
const CHANNELS: readonly RepeatChannel[] = ['SMS', 'TELEGRAM'];
const STATUSES: readonly CampaignStatus[] = ['SCHEDULED', 'SENDING', 'SENT', 'CANCELLED', 'FAILED'];
const HOUR = 3_600_000;
const DAY = 86_400_000;

type Cookies = Record<string, string>;

const flagsOf = (cookies: Cookies) => new Set((cookies.mockRepeatPurchase ?? '').split(',').map((item) => item.trim()).filter(Boolean));
const routeMissing = (request: Request) => fail(404, 'NOT_FOUND', `Cannot ${request.method} ${new URL(request.url).pathname}`);
const invalid = (field: string, message: string) => fail(400, 'VALIDATION_ERROR', [message], undefined, { details: [{ field, error: message }] });
const serviceBad = (message: string, errorCode = 'VALIDATION_ERROR') => fail(400, errorCode, message);
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function realDay(value: string): boolean {
  if (!DAY_RE.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(value);
}

function requireRole(request: Request, cookies: Cookies, roles: readonly string[]): { user: MockAccount } | { error: Response } {
  const user = currentMockUser(request, cookies);
  if (!user) return { error: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan') };
  if (!roles.includes(user.role)) return { error: fail(403, 'FORBIDDEN', FORBIDDEN) };
  return { user };
}

/** Notanish query parametri — NestJS `forbidNonWhitelisted`. */
function unknownParam(url: URL, allowed: readonly string[]): Response | null {
  const extra = [...url.searchParams.keys()].find((key) => !allowed.includes(key));
  return extra ? invalid(extra, `property ${extra} should not exist`) : null;
}

// ── Sozlama ──

let settings: RepeatCampaignSettings = defaultSettings();
let settingsTouched = false;

function defaultSettings(): RepeatCampaignSettings {
  return { sharePercent: 3, offerTtlHours: 72, sendWindow: { from: '09:00', to: '18:00' }, channels: { SMS: true, TELEGRAM: false }, updatedAt: null, updatedBy: null };
}

/** `off` cookie — o'zgartirilmagan sozlama 0 (BE-110 sukuti); PATCH dan keyin — saqlangan qiymat. */
function settingsOf(cookies: Cookies): RepeatCampaignSettings {
  if (!settingsTouched && flagsOf(cookies).has('off')) return { ...settings, sharePercent: 0 };
  return settings;
}

/** E2E: ulush foizi (masalan 2 — sahifa foizni o'zi yozmasligini tekshirish uchun). */
export function setMockRepeatSharePercent(percent: number): void {
  settings = { ...settings, sharePercent: percent };
  settingsTouched = true;
}

// ── Takroriy narx (BE-110) ──

interface MockProduct { id: string; name: string; categoryId: string | null; approvedPrice: number | null; affiliateFee: number | null }

const productOf = (id: string): MockProduct | null => {
  const product = db.adminProducts.find((item) => item.id === id && item.status === 'ACTIVE');
  return product ? { id: product.id, name: product.name, categoryId: product.categoryId, approvedPrice: product.approvedPrice, affiliateFee: product.affiliateFee } : null;
};

export function mockRepeatOffer(product: MockProduct, percent: number): RepeatOffer | null {
  const approved = product.approvedPrice;
  if (!percent || percent <= 0 || percent >= 100 || approved == null) return null;
  const bps = Math.round(percent * 100);
  const net = approved - (product.affiliateFee ?? 0);
  if (net <= 0) return null;
  const raw = Math.ceil((net * 10_000) / (10_000 - bps));
  const price = Math.ceil(raw / 1000) * 1000;
  if (price >= approved) return null;
  return { regularPrice: approved, offerPrice: price, sharePercent: percent, share: Math.floor((price * bps) / 10_000) };
}

// ── Sotuvchi ulushlari (ledger: finance.repeat_purchase_share) ──

interface MockShare extends RepeatShareRecord { affiliateId: string }

let shares: MockShare[] = [];
let seededHistory = new Set<string>();
let orderSeq = 7400;

const shareProducts = () => db.adminProducts.filter((item) => item.status === 'ACTIVE' && item.cpaEnabled && item.approvedPrice);

/** `history` cookie: tayyor tarix (oylar bo'yicha, uch holat). Jasur — 6 yozuv, Sevara — 1 yozuv. */
function seedHistory(affiliateId: string): void {
  if (seededHistory.has(affiliateId)) return;
  seededHistory.add(affiliateId);
  const products = shareProducts();
  if (!products.length) return;
  const now = mockNow();
  const plan: ReadonlyArray<readonly [number, RepeatShareState, number]> = affiliateId === 'U-0001'
    ? [[1, 'HOLD', 0], [4, 'AVAILABLE', 1], [9, 'AVAILABLE', 2], [17, 'REVERSED', 0], [26, 'AVAILABLE', 3], [41, 'AVAILABLE', 1]]
    : affiliateId === 'U-0010' ? [[6, 'AVAILABLE', 2]] : [];
  for (const [daysAgo, state, index] of plan) {
    const product = products[index % products.length];
    const offer = mockRepeatOffer({ ...product, categoryId: product.categoryId }, 3);
    if (!offer) continue;
    orderSeq += 1;
    shares.push({
      affiliateId, orderId: String(orderSeq), orderNumber: `L-${orderSeq}`, productName: product.name,
      deliveredAt: new Date(now - daysAgo * DAY - 3 * HOUR).toISOString(), sharePercent: 3, amount: offer.share, state,
      campaignId: index === 1 ? '31' : null,
    });
  }
}

function sharesOf(affiliateId: string, cookies: Cookies): MockShare[] {
  if (flagsOf(cookies).has('history')) seedHistory(affiliateId);
  return shares.filter((item) => item.affiliateId === affiliateId);
}

/** «Statistika» mocki: kun bo'yicha ulush (HOLD → incomeHold, AVAILABLE → incomeAvailable; REVERSED — teskari yozuv bilan 0). */
export function mockRepeatShareIncome(user: MockAccount, cookies: Cookies): Map<string, { hold: number; available: number }> {
  const byDay = new Map<string, { hold: number; available: number }>();
  if (user.role !== 'AFFILIATE') return byDay;
  for (const item of sharesOf(user.id, cookies)) {
    if (item.state === 'REVERSED') continue;
    const day = tashkentDate(Date.parse(item.deliveredAt));
    const row = byDay.get(day) ?? { hold: 0, available: 0 };
    if (item.state === 'HOLD') row.hold += item.amount;
    else row.available += item.amount;
    byDay.set(day, row);
  }
  return byDay;
}

/** «Balans» mocki: ulush yozuvlari harakatlar ro'yxatida (oddiy haq yozuvi — sahifa kodi yo'q, sayt buyurtmasi). */
export function mockRepeatShareMovements(user: MockAccount, cookies: Cookies): BalanceMovement[] {
  return sharesOf(user.id, cookies).filter((item) => item.state !== 'REVERSED').map((item) => ({
    id: `mv-repeat-${item.orderId}`, kind: 'FEE', state: item.state === 'HOLD' ? 'HOLD' : 'AVAILABLE', amount: item.amount, at: item.deliveredAt,
    leadId: item.orderNumber, streamCode: null, productName: item.productName, baseFee: item.amount, markup: 0, pagePrice: null, approvedPrice: null,
    releasedAt: item.state === 'AVAILABLE' ? new Date(Date.parse(item.deliveredAt) + DAY).toISOString() : null,
    originalAmount: null, originalAt: null, withdrawalId: null, cardMask: null, taxAmount: null, netAmount: null, reason: null,
  }));
}

/**
 * E2E (TC3): takroriy buyurtma yetkazildi (Elchi «sold» → checkout DELIVERED → moliya `splitDelivered`). Mijozni olib
 * kelgan sotuvchiga joriy foizda ulush HOLD bilan yoziladi; kampaniyadan bo'lsa — natijalariga ham.
 */
export function deliverMockRepeatOrder(input: { affiliateId: string; productId?: string; campaignId?: string | null }): RepeatShareRecord | null {
  const product = input.productId ? productOf(input.productId) : (() => { const first = shareProducts()[0]; return first ? productOf(first.id) : null; })();
  const offer = product ? mockRepeatOffer(product, settings.sharePercent) : null;
  if (!product || !offer) return null;
  orderSeq += 1;
  const record: MockShare = {
    affiliateId: input.affiliateId, orderId: String(orderSeq), orderNumber: `L-${orderSeq}`, productName: product.name,
    deliveredAt: new Date(mockNow()).toISOString(), sharePercent: offer.sharePercent, amount: offer.share, state: 'HOLD',
    campaignId: input.campaignId ?? null,
  };
  shares.push(record);
  if (input.campaignId) seedCampaigns({});
  const campaign = input.campaignId ? campaigns.find((item) => item.id === input.campaignId) : null;
  if (campaign) {
    campaign.results.delivered += 1;
    campaign.results.revenue += offer.offerPrice;
    campaign.results.shareTotal += offer.share;
  }
  return shareDto(record);
}

/** Javob: sotuvchi ID si (ichki maydon) chiqmaydi. */
function shareDto(item: MockShare): RepeatShareRecord {
  return {
    orderId: item.orderId, orderNumber: item.orderNumber, productName: item.productName, deliveredAt: item.deliveredAt,
    sharePercent: item.sharePercent, amount: item.amount, state: item.state, campaignId: item.campaignId,
  };
}

/** E2E: Elchi pulni o'tkazdi — sotuvchining HOLD ulushlari AVAILABLE. */
export function releaseMockRepeatShares(affiliateId: string): void {
  for (const item of shares) if (item.affiliateId === affiliateId && item.state === 'HOLD') item.state = 'AVAILABLE';
}

function statsOf(items: readonly MockShare[]): RepeatShareStats {
  const sum = (state?: RepeatShareState) => items.filter((item) => !state || item.state === state).reduce((total, item) => total + item.amount, 0);
  const last = [...items].sort((a, b) => Date.parse(b.deliveredAt) - Date.parse(a.deliveredAt) || Number(b.orderId) - Number(a.orderId))[0];
  return { orders: items.length, total: sum(), hold: sum('HOLD'), available: sum('AVAILABLE'), reversed: sum('REVERSED'), lastSharePercent: last ? last.sharePercent : null };
}

/** `RepeatShareQueryDto` + servis tekshiruvi: xato bo'lsa — javob, aks holda davr. */
function periodOf(url: URL): { from: string | null; to: string | null } | Response {
  const raw = { from: url.searchParams.get('from'), to: url.searchParams.get('to') };
  for (const key of ['from', 'to'] as const) {
    const value = raw[key];
    if (value !== null && value !== '' && !DAY_RE.test(value)) return invalid('', `${key}: YYYY-MM-DD sana kerak`);
  }
  for (const key of ['from', 'to'] as const) {
    const value = raw[key];
    if (value && !realDay(value)) return serviceBad(`${key}: YYYY-MM-DD sana kerak`);
  }
  const from = raw.from || null;
  const to = raw.to || null;
  if (from && to && from > to) return serviceBad('from to dan katta bo‘lmasin');
  return { from, to };
}

const inPeriod = (item: MockShare, period: { from: string | null; to: string | null }) => {
  const day = tashkentDate(Date.parse(item.deliveredAt));
  return (!period.from || day >= period.from) && (!period.to || day <= period.to);
};

// ── Mijoz roziligi (BE-108) ──

interface MockConsent { status: 'GRANTED' | 'REVOKED' | null; textVersion: string | null; source: MarketingConsent['source']; grantedAt: string | null; revokedAt: string | null; history: MarketingConsentEvent[] }

const TEXT_VERSION = 'marketing-2026-12-22-taklif';
let consents = new Map<string, MockConsent>();

/** Segmentdagi mijozlar: har faol tovarga barqaror ro'yxat (telefon, oxirgi yetkazilgan kun necha kun oldin). */
interface MockCustomer { phone: string; productId: string; categoryId: string | null; deliveredDaysAgo: number }

function customers(): MockCustomer[] {
  return shareProducts().flatMap((product) => {
    const count = 24 + seeded(`rc:${product.id}:count`, 0, 36);
    return Array.from({ length: count }, (_, index) => ({
      phone: `+9989${String(seeded(`rc:${product.id}:op:${index}`, 0, 9))}${String(1_000_000 + seeded(`rc:${product.id}:p:${index}`, 0, 8_999_999)).slice(0, 7)}`,
      productId: product.id,
      categoryId: product.categoryId,
      deliveredDaysAgo: 3 + seeded(`rc:${product.id}:d:${index}`, 0, 220),
    }));
  });
}

/** Boshlang'ich rozilik: ~60% berilgan (sotuvchi sahifasi yoki sayt), ~8% obunadan chiqqan, qolganida yozuv yo'q. */
function initialConsent(phone: string): MockConsent {
  const roll = seeded(`consent:${phone}`, 0, 99);
  const grantedAt = new Date(mockNow() - (20 + seeded(`consent:${phone}:at`, 0, 150)) * DAY).toISOString();
  const source = roll % 2 ? 'LANDING' : 'SITE';
  const granted: MarketingConsentEvent = { status: 'GRANTED', source, textVersion: TEXT_VERSION, leadId: String(1000 + seeded(`consent:${phone}:lead`, 0, 8999)), actorId: null, note: null, at: grantedAt };
  if (roll < 60) return { status: 'GRANTED', textVersion: TEXT_VERSION, source, grantedAt, revokedAt: null, history: [granted] };
  if (roll < 68) {
    const revokedAt = new Date(Date.parse(grantedAt) + 9 * DAY).toISOString();
    return { status: 'REVOKED', textVersion: TEXT_VERSION, source, grantedAt, revokedAt, history: [{ status: 'REVOKED', source: 'UNSUBSCRIBE_LINK', textVersion: null, leadId: null, actorId: null, note: null, at: revokedAt }, granted] };
  }
  return { status: null, textVersion: null, source: null, grantedAt: null, revokedAt: null, history: [] };
}

/** Namuna raqamlar (dev va e2e): biri roziligi bor, biri obunadan chiqqan. */
const KNOWN_CONSENTS: Record<string, () => MockConsent> = {
  '+998935551122': () => {
    const at = new Date(mockNow() - 34 * DAY).toISOString();
    return { status: 'GRANTED', textVersion: TEXT_VERSION, source: 'LANDING', grantedAt: at, revokedAt: null, history: [{ status: 'GRANTED', source: 'LANDING', textVersion: TEXT_VERSION, leadId: '1042', actorId: null, note: null, at }] };
  },
  '+998977001020': () => {
    const at = new Date(mockNow() - 61 * DAY).toISOString();
    const revokedAt = new Date(mockNow() - 12 * DAY).toISOString();
    return {
      status: 'REVOKED', textVersion: TEXT_VERSION, source: 'SITE', grantedAt: at, revokedAt,
      history: [
        { status: 'REVOKED', source: 'SMS_STOP', textVersion: null, leadId: null, actorId: null, note: null, at: revokedAt },
        { status: 'GRANTED', source: 'SITE', textVersion: TEXT_VERSION, leadId: '988', actorId: null, note: null, at },
      ],
    };
  },
};

function consentOf(phone: string): MockConsent {
  const existing = consents.get(phone);
  if (existing) return existing;
  const known = KNOWN_CONSENTS[phone];
  const isCustomer = !known && customers().some((item) => item.phone === phone);
  const created = known ? known() : isCustomer ? initialConsent(phone) : { status: null, textVersion: null, source: null, grantedAt: null, revokedAt: null, history: [] };
  consents.set(phone, created);
  return created;
}

const consentDto = (phone: string, item: MockConsent): MarketingConsent => ({
  phone, status: item.status, textVersion: item.textVersion, source: item.source, grantedAt: item.grantedAt, revokedAt: item.revokedAt, history: item.history.slice(0, 100),
});

/** E2E: kampaniya segmentidagi birinchi roziligi bor mijoz (admin bekor qilsa ko'rib chiqishdagi son kamayadi). */
export function mockRepeatGrantedCustomer(productId: string): string | null {
  return customers().find((item) => item.productId === productId && consentOf(item.phone).status === 'GRANTED')?.phone ?? null;
}

// ── Kampaniyalar (taklif §2) ──

interface MockCampaign extends RepeatCampaign { previewToken: string }

let campaigns: MockCampaign[] = [];
let campaignSeq = 32;
let campaignsSeeded = false;

/** Kategoriya va uning ichki kategoriyalari (mock baza tekis ro'yxat — `parentId` bo'yicha). */
function categoryIds(categoryId: string): Set<string> {
  const ids = new Set<string>([categoryId]);
  let grew = true;
  while (grew) {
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

const findCategory = (id: string) => db.categories.some((item) => item.id === id);

interface Audience { candidates: number; recipients: number; excluded: RepeatCampaignPreview['excluded']; byChannel: Record<RepeatChannel, number> }

function audienceOf(productId: string, segment: RepeatCampaignSegment, channels: readonly RepeatChannel[], now: number, current: RepeatCampaignSettings): Audience {
  const today = tashkentDate(now);
  const allowed = segment.source === 'CATEGORY' && segment.categoryId ? categoryIds(segment.categoryId) : null;
  const unique = new Map<string, MockCustomer>();
  for (const customer of customers()) {
    if (allowed ? !(customer.categoryId && allowed.has(customer.categoryId)) : customer.productId !== productId) continue;
    const day = addDays(today, -customer.deliveredDaysAgo);
    if (segment.deliveredFrom && day < segment.deliveredFrom) continue;
    if (segment.deliveredTo && day > segment.deliveredTo) continue;
    if (segment.idleDays !== undefined && customer.deliveredDaysAgo < segment.idleDays) continue;
    const seen = unique.get(customer.phone);
    if (!seen || seen.deliveredDaysAgo > customer.deliveredDaysAgo) unique.set(customer.phone, customer);
  }
  let noConsent = 0;
  let revoked = 0;
  let noChannel = 0;
  const byChannel: Record<RepeatChannel, number> = { SMS: 0, TELEGRAM: 0 };
  let recipients = 0;
  for (const phone of unique.keys()) {
    const status = consentOf(phone).status;
    if (status === 'REVOKED') { revoked += 1; continue; }
    if (status !== 'GRANTED') { noConsent += 1; continue; }
    // Telegram — faqat botga ulangan mijoz (mock: hech kim — bot hali yo'q)
    const reach = channels.filter((channel) => current.channels[channel] && channel === 'SMS');
    if (!reach.length) { noChannel += 1; continue; }
    recipients += 1;
    for (const channel of reach) byChannel[channel] += 1;
  }
  return { candidates: unique.size, recipients, excluded: { noConsent, revoked, noChannel }, byChannel };
}

/** Oynadan tashqarida (Toshkent 18:00–09:00) — keyingi 09:00 (BE-108 `customer_marketing` qoidasi). */
function inWindow(at: number, current: RepeatCampaignSettings): number {
  const day = tashkentDate(at);
  const open = Date.parse(`${day}T${current.sendWindow.from}:00+05:00`);
  const close = Date.parse(`${day}T${current.sendWindow.to}:00+05:00`);
  if (at < open) return open;
  if (at >= close) return Date.parse(`${addDays(day, 1)}T${current.sendWindow.from}:00+05:00`);
  return at;
}

const tokenOf = (body: unknown, audience: Audience, offer: RepeatOffer | null) =>
  `rc1.${seeded(JSON.stringify({ body, audience, offer }), 100_000, 999_999).toString(16)}`;

const emptyResults = (audience: Audience): RepeatCampaign['results'] => ({
  candidates: audience.candidates, recipients: audience.recipients, excludedNoConsent: audience.excluded.noConsent + audience.excluded.revoked,
  sent: 0, failed: 0, unsubscribed: 0, opened: 0, ordered: 0, confirmed: 0, delivered: 0, revenue: 0, shareTotal: 0,
});

function smsText(product: MockProduct, offer: RepeatOffer | null, ttl: number): string {
  const price = offer ? `${String(offer.offerPrice).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} so‘m` : '—';
  return `Elchi: ${product.name} siz uchun ${price} (${ttl} soat). Buyurtma: https://elchi.uz/taklif/•••• Obunadan chiqish: https://elchi.uz/obunadan-chiqish/••••`;
}

/** Tayyor kampaniyalar: yuborilgan (natija bilan), rejalashtirilgan va bekor qilingan. */
function seedCampaigns(cookies: Cookies): void {
  if (campaignsSeeded) return;
  campaignsSeeded = true;
  if (flagsOf(cookies).has('empty')) return;
  const products = shareProducts().map((item) => productOf(item.id)).filter((item): item is MockProduct => Boolean(item));
  const now = mockNow();
  const make = (id: string, product: MockProduct | undefined, status: CampaignStatus, name: string, sendAt: number, results: Partial<RepeatCampaign['results']>): void => {
    if (!product) return;
    const offer = mockRepeatOffer(product, 3);
    if (!offer) return;
    const segment: RepeatCampaignSegment = { source: 'SAME_PRODUCT', idleDays: 30 };
    const audience = audienceOf(product.id, segment, ['SMS'], now, settings);
    const base = emptyResults(audience);
    campaigns.push({
      id, name, status, product: { id: product.id, name: product.name }, segment, channels: ['SMS'], offerTtlHours: 72, offer,
      sendAt: new Date(sendAt).toISOString(), createdAt: new Date(sendAt - 2 * DAY).toISOString(), createdBy: { id: 'U-0008', name: 'Akmal Sobirov' },
      startedAt: status === 'SENT' ? new Date(sendAt).toISOString() : null,
      finishedAt: status === 'SENT' ? new Date(sendAt + 40 * 60_000).toISOString() : null,
      cancelledAt: status === 'CANCELLED' ? new Date(sendAt - DAY).toISOString() : null,
      lastError: null, results: { ...base, ...results }, previewToken: `seed-${id}`,
    });
  };
  const sentAt = Date.parse(`${addDays(tashkentDate(now), -9)}T10:00:00+05:00`);
  const first = products[0];
  const firstOffer = first ? mockRepeatOffer(first, 3) : null;
  if (first && firstOffer) {
    const audience = audienceOf(first.id, { source: 'SAME_PRODUCT', idleDays: 30 }, ['SMS'], now, settings);
    const sent = audience.recipients;
    make('31', first, 'SENT', `${first.name} — qishki takroriy`, sentAt, {
      sent: sent - 1, failed: 1, unsubscribed: 1, opened: Math.round(sent * 0.4), ordered: Math.round(sent * 0.15), confirmed: Math.round(sent * 0.12),
      delivered: Math.round(sent * 0.1), revenue: Math.round(sent * 0.1) * firstOffer.offerPrice, shareTotal: Math.round(sent * 0.1) * firstOffer.share,
    });
  }
  make('32', products[1], 'SCHEDULED', `${products[1]?.name ?? ''} — takroriy taklif`, Date.parse(`${addDays(tashkentDate(now), 1)}T10:00:00+05:00`), {});
  make('30', products[2], 'CANCELLED', `${products[2]?.name ?? ''} — sinov`, Date.parse(`${addDays(tashkentDate(now), -20)}T11:00:00+05:00`), {});
}

/** Yuborish fonda: vaqti kelgan rejalashtirilgan kampaniya — har ro'yxat so'rovida bir qadam (SENDING → SENT). */
function advance(now: number): void {
  for (const item of campaigns) {
    if (item.status === 'SCHEDULED' && Date.parse(item.sendAt) <= now && !item.previewToken.startsWith('seed-')) {
      item.status = 'SENDING';
      item.startedAt = new Date(now).toISOString();
      item.results.sent = Math.floor(item.results.recipients / 2);
    } else if (item.status === 'SENDING') {
      item.status = 'SENT';
      item.finishedAt = new Date(now).toISOString();
      item.results.sent = item.results.recipients;
    }
  }
}

const publicCampaign = (item: MockCampaign): RepeatCampaign => {
  const dto: RepeatCampaign & { previewToken?: string } = { ...item, results: { ...item.results }, segment: { ...item.segment }, channels: [...item.channels] };
  delete dto.previewToken;
  return dto;
};

interface ParsedInput { productId: string; segment: RepeatCampaignSegment; channels: RepeatChannel[]; offerTtlHours: number; sendAt: string | null; name?: string; previewToken?: string }

const INPUT_FIELDS = ['productId', 'segment', 'channels', 'offerTtlHours', 'sendAt'];
const SEGMENT_FIELDS = ['source', 'categoryId', 'deliveredFrom', 'deliveredTo', 'idleDays'];

/** Gateway DTO (class-validator, `whitelist` + `forbidNonWhitelisted`) va servis tekshiruvlari. */
function readInput(raw: unknown, create: boolean, now: number, current: RepeatCampaignSettings): ParsedInput | Response {
  if (!isObject(raw)) return serviceBad('So‘rov tanasi obyekt bo‘lsin');
  const allowed = create ? [...INPUT_FIELDS, 'name', 'previewToken'] : INPUT_FIELDS;
  const extra = Object.keys(raw).find((key) => !allowed.includes(key));
  if (extra) return invalid(extra, `property ${extra} should not exist`);
  if (create) {
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (typeof raw.name !== 'string' || name.length < 3 || name.length > 80) return invalid('name', 'name 3–80 belgi bo‘lsin');
    if (typeof raw.previewToken !== 'string' || !raw.previewToken) return invalid('previewToken', 'previewToken should not be empty');
  }
  if (typeof raw.productId !== 'string' || !BIGINT.test(raw.productId)) return invalid('productId', 'productId musbat son bo‘lsin');
  if (!isObject(raw.segment)) return invalid('segment', 'nested property segment must be either object or array');
  const segmentExtra = Object.keys(raw.segment).find((key) => !SEGMENT_FIELDS.includes(key));
  if (segmentExtra) return invalid(`segment.${segmentExtra}`, `property ${segmentExtra} should not exist`);
  const s = raw.segment;
  if (s.source !== 'SAME_PRODUCT' && s.source !== 'CATEGORY') return invalid('segment.source', 'source must be one of the following values: SAME_PRODUCT, CATEGORY');
  const segment: RepeatCampaignSegment = { source: s.source };
  if (s.source === 'CATEGORY') {
    if (typeof s.categoryId !== 'string' || !BIGINT.test(s.categoryId)) return invalid('segment.categoryId', 'categoryId musbat son bo‘lsin');
    segment.categoryId = s.categoryId;
  } else if (s.categoryId !== undefined) return invalid('segment.categoryId', 'categoryId faqat CATEGORY segmentida');
  for (const key of ['deliveredFrom', 'deliveredTo'] as const) {
    const value = s[key];
    if (value === undefined || value === null) continue;
    if (typeof value !== 'string' || !realDay(value)) return invalid(`segment.${key}`, `${key} YYYY-MM-DD sana`);
    segment[key] = value;
  }
  if (segment.deliveredFrom && segment.deliveredTo && segment.deliveredFrom > segment.deliveredTo) return invalid('segment.deliveredFrom', 'deliveredFrom deliveredTo dan katta bo‘lmasin');
  if (s.idleDays !== undefined && s.idleDays !== null) {
    if (typeof s.idleDays !== 'number' || !Number.isInteger(s.idleDays) || s.idleDays < 0 || s.idleDays > 365) return invalid('segment.idleDays', 'idleDays 0..365 butun son bo‘lsin');
    segment.idleDays = s.idleDays;
  }
  if (!Array.isArray(raw.channels) || !raw.channels.length) return invalid('channels', 'channels must contain at least 1 elements');
  if (new Set(raw.channels).size !== raw.channels.length) return invalid('channels', "All channels's elements must be unique");
  if (!raw.channels.every((channel) => CHANNELS.includes(channel as RepeatChannel))) return invalid('channels', 'each value in channels must be one of the following values: SMS, TELEGRAM');
  const channels = [...(raw.channels as RepeatChannel[])].sort();
  const off = channels.find((channel) => !current.channels[channel]);
  if (off) return serviceBad(`${off} kanali hozir ulanmagan`, 'CHANNEL_UNAVAILABLE');
  const ttl = raw.offerTtlHours;
  if (typeof ttl !== 'number' || !Number.isInteger(ttl) || ttl < 24 || ttl > 168) return invalid('offerTtlHours', 'offerTtlHours 24..168 butun son bo‘lsin');
  let sendAt: string | null = null;
  if (raw.sendAt !== undefined && raw.sendAt !== null) {
    const ms = typeof raw.sendAt === 'string' ? Date.parse(raw.sendAt) : NaN;
    if (!Number.isFinite(ms)) return invalid('sendAt', 'sendAt must be a valid ISO 8601 date string');
    if (ms <= now) return serviceBad('Yuborish vaqti o‘tib ketgan');
    if (ms > now + 30 * DAY) return serviceBad('Ko‘pi bilan 30 kun oldinga rejalashtiriladi');
    sendAt = new Date(ms).toISOString();
  }
  return { productId: raw.productId, segment, channels, offerTtlHours: ttl, sendAt, name: typeof raw.name === 'string' ? raw.name.trim() : undefined, previewToken: typeof raw.previewToken === 'string' ? raw.previewToken : undefined };
}

interface Built { product: MockProduct; offer: RepeatOffer | null; audience: Audience; sendAt: string; token: string }

function build(input: ParsedInput, now: number, current: RepeatCampaignSettings): Built | Response {
  const product = productOf(input.productId);
  if (!product) return fail(404, 'NOT_FOUND', 'Mahsulot topilmadi');
  if (input.segment.categoryId && !findCategory(input.segment.categoryId)) return fail(404, 'NOT_FOUND', 'Kategoriya topilmadi');
  const offer = mockRepeatOffer(product, current.sharePercent);
  const audience = audienceOf(product.id, input.segment, input.channels, now, current);
  const sendAt = new Date(inWindow(input.sendAt ? Date.parse(input.sendAt) : now, current)).toISOString();
  const body = { productId: input.productId, segment: input.segment, channels: input.channels, offerTtlHours: input.offerTtlHours, sendAt: input.sendAt };
  return { product, offer, audience, sendAt, token: tokenOf(body, audience, offer) };
}

export function resetMockRepeatPurchase(): void {
  settings = defaultSettings();
  settingsTouched = false;
  shares = [];
  seededHistory = new Set();
  orderSeq = 7400;
  consents = new Map();
  campaigns = [];
  campaignSeq = 32;
  campaignsSeeded = false;
}

const ADMINS = ['ADMIN', 'SUPERADMIN'];

export const repeatPurchaseHandlers = [
  // ── Sotuvchi (BE-110 real + taklif §3) ──
  http.get(`${API}/affiliate/stats/repeat-share`, ({ request, cookies }) => {
    const auth = requireRole(request, cookies, ['AFFILIATE']);
    if ('error' in auth) return auth.error;
    const url = new URL(request.url);
    const extra = unknownParam(url, ['from', 'to']);
    if (extra) return extra;
    const period = periodOf(url);
    if (period instanceof Response) return period;
    if (flagsOf(cookies).has('stats-error')) return fail(500, 'INTERNAL_ERROR', 'Ichki xato');
    return ok(statsOf(sharesOf(auth.user.id, cookies).filter((item) => inPeriod(item, period))));
  }),

  http.get(`${API}/affiliate/stats/repeat-share/orders`, ({ request, cookies }) => {
    if (flagsOf(cookies).has('records-missing')) return routeMissing(request);
    const auth = requireRole(request, cookies, ['AFFILIATE']);
    if ('error' in auth) return auth.error;
    const url = new URL(request.url);
    const extra = unknownParam(url, ['from', 'to', 'page', 'limit']);
    if (extra) return extra;
    const limit = url.searchParams.get('limit');
    if (limit !== null && (!/^\d+$/.test(limit) || Number(limit) < 1 || Number(limit) > 100)) return invalid('limit', 'limit must not be greater than 100');
    const period = periodOf(url);
    if (period instanceof Response) return period;
    const items = sharesOf(auth.user.id, cookies)
      .filter((item) => inPeriod(item, period))
      .sort((a, b) => Date.parse(b.deliveredAt) - Date.parse(a.deliveredAt) || Number(b.orderId) - Number(a.orderId))
      .map(shareDto);
    return ok(pageOf(items, url, 20));
  }),

  // ── Admin: mijoz roziligi (BE-108 real) ──
  http.get(`${API}/admin/marketing-consents`, ({ request, cookies }) => {
    const auth = requireRole(request, cookies, ADMINS);
    if ('error' in auth) return auth.error;
    const url = new URL(request.url);
    const extra = unknownParam(url, ['phone']);
    if (extra) return extra;
    const phone = url.searchParams.get('phone') ?? '';
    if (!PHONE_RE.test(phone)) return invalid('phone', "phone +998XXXXXXXXX formatida bo'lishi kerak");
    return ok(consentDto(phone, consentOf(phone)));
  }),

  http.post(`${API}/admin/marketing-consents/revoke`, async ({ request, cookies }) => {
    const auth = requireRole(request, cookies, ADMINS);
    if ('error' in auth) return auth.error;
    const body = (await request.json().catch(() => null)) as unknown;
    if (!isObject(body)) return serviceBad('So‘rov tanasi obyekt bo‘lsin');
    const extra = Object.keys(body).find((key) => key !== 'phone' && key !== 'note');
    if (extra) return invalid(extra, `property ${extra} should not exist`);
    if (typeof body.phone !== 'string' || !PHONE_RE.test(body.phone)) return invalid('phone', "phone +998XXXXXXXXX formatida bo'lishi kerak");
    if (body.note !== undefined && (typeof body.note !== 'string' || body.note.length > 500)) return invalid('note', 'note must be shorter than or equal to 500 characters');
    const current = consentOf(body.phone);
    if (current.status === 'GRANTED') {
      const at = new Date(mockNow()).toISOString();
      const note = typeof body.note === 'string' && body.note.trim() ? body.note.trim() : null;
      const actorId = auth.user.id.replace(/\D/g, '').replace(/^0+/, '') || null;
      consents.set(body.phone, { ...current, status: 'REVOKED', revokedAt: at, history: [{ status: 'REVOKED', source: 'ADMIN', textVersion: null, leadId: null, actorId, note, at }, ...current.history] });
    }
    return ok(consentDto(body.phone, consentOf(body.phone)));
  }),

  // ── Admin: sozlama va kampaniyalar (taklif §1, §2) ──
  http.get(`${API}/admin/repeat-campaigns/settings`, ({ request, cookies }) => {
    if (flagsOf(cookies).has('campaigns-missing')) return routeMissing(request);
    const auth = requireRole(request, cookies, ADMINS);
    if ('error' in auth) return auth.error;
    return ok(settingsOf(cookies));
  }),

  http.patch(`${API}/admin/repeat-campaigns/settings`, async ({ request, cookies }) => {
    if (flagsOf(cookies).has('campaigns-missing')) return routeMissing(request);
    const auth = requireRole(request, cookies, ['SUPERADMIN']);
    if ('error' in auth) return auth.error;
    const body = (await request.json().catch(() => null)) as unknown;
    if (!isObject(body)) return serviceBad('So‘rov tanasi obyekt bo‘lsin');
    const extra = Object.keys(body).find((key) => key !== 'sharePercent');
    if (extra) return invalid(extra, `property ${extra} should not exist`);
    const value = body.sharePercent;
    if (typeof value !== 'number' || !Number.isFinite(value) || (String(value).split('.')[1]?.length ?? 0) > 2) return invalid('sharePercent', 'sharePercent must be a number conforming to the specified constraints');
    if (value < 0) return invalid('sharePercent', 'sharePercent must not be less than 0');
    if (value > 99.99) return invalid('sharePercent', 'sharePercent must not be greater than 99.99');
    settings = { ...settingsOf(cookies), sharePercent: value, updatedAt: new Date(mockNow()).toISOString(), updatedBy: { id: auth.user.id, name: auth.user.name } };
    settingsTouched = true;
    return ok(settings);
  }),

  http.post(`${API}/admin/repeat-campaigns/preview`, async ({ request, cookies }) => {
    if (flagsOf(cookies).has('campaigns-missing')) return routeMissing(request);
    const auth = requireRole(request, cookies, ADMINS);
    if ('error' in auth) return auth.error;
    const now = mockNow();
    const current = settingsOf(cookies);
    const input = readInput(await request.json().catch(() => null), false, now, current);
    if (input instanceof Response) return input;
    const built = build(input, now, current);
    if (built instanceof Response) return built;
    const preview: RepeatCampaignPreview = {
      candidates: built.audience.candidates, recipients: built.audience.recipients, excluded: built.audience.excluded, byChannel: built.audience.byChannel,
      offer: built.offer, smsText: smsText(built.product, built.offer, input.offerTtlHours), sendAt: built.sendAt, previewToken: built.token,
    };
    return ok(preview);
  }),

  http.post(`${API}/admin/repeat-campaigns`, async ({ request, cookies }) => {
    if (flagsOf(cookies).has('campaigns-missing')) return routeMissing(request);
    const auth = requireRole(request, cookies, ADMINS);
    if ('error' in auth) return auth.error;
    seedCampaigns(cookies);
    const now = mockNow();
    const current = settingsOf(cookies);
    const input = readInput(await request.json().catch(() => null), true, now, current);
    if (input instanceof Response) return input;
    const built = build(input, now, current);
    if (built instanceof Response) return built;
    if (input.previewToken !== built.token) return fail(409, 'PREVIEW_STALE', 'Ko‘rib chiqilgandan keyin segment yoki narx o‘zgardi — qayta ko‘rib chiqing');
    if (!built.offer) return serviceBad('Bu tovarga takroriy narx yo‘q', 'NO_OFFER');
    if (!built.audience.recipients) return serviceBad('Roziligi bor qabul qiluvchi yo‘q', 'NO_RECIPIENTS');
    campaignSeq += 1;
    const created: MockCampaign = {
      id: String(campaignSeq), name: input.name ?? '', status: 'SCHEDULED', product: { id: built.product.id, name: built.product.name },
      segment: input.segment, channels: input.channels, offerTtlHours: input.offerTtlHours, offer: built.offer, sendAt: built.sendAt,
      createdAt: new Date(now).toISOString(), createdBy: { id: auth.user.id, name: auth.user.name }, startedAt: null, finishedAt: null, cancelledAt: null,
      lastError: null, results: emptyResults(built.audience), previewToken: built.token,
    };
    campaigns.push(created);
    return ok(publicCampaign(created), 201);
  }),

  http.get(`${API}/admin/repeat-campaigns`, ({ request, cookies }) => {
    if (flagsOf(cookies).has('campaigns-missing')) return routeMissing(request);
    const auth = requireRole(request, cookies, ADMINS);
    if ('error' in auth) return auth.error;
    if (flagsOf(cookies).has('campaigns-error')) return fail(500, 'INTERNAL_ERROR', 'Ichki xato');
    const url = new URL(request.url);
    const extra = unknownParam(url, ['status', 'page', 'limit']);
    if (extra) return extra;
    const status = url.searchParams.get('status');
    if (status !== null && !STATUSES.includes(status as CampaignStatus)) return invalid('status', `status must be one of the following values: ${STATUSES.join(', ')}`);
    const limit = url.searchParams.get('limit');
    if (limit !== null && (!/^\d+$/.test(limit) || Number(limit) < 1 || Number(limit) > 100)) return invalid('limit', 'limit must not be greater than 100');
    seedCampaigns(cookies);
    advance(mockNow());
    const counts = Object.fromEntries(STATUSES.map((item) => [item, campaigns.filter((campaign) => campaign.status === item).length])) as Record<CampaignStatus, number>;
    const items = campaigns
      .filter((item) => !status || item.status === status)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || Number(b.id) - Number(a.id))
      .map(publicCampaign);
    return ok({ ...pageOf(items, url, 20), counts });
  }),

  http.get(`${API}/admin/repeat-campaigns/:id`, ({ request, cookies, params }) => {
    if (flagsOf(cookies).has('campaigns-missing')) return routeMissing(request);
    const auth = requireRole(request, cookies, ADMINS);
    if ('error' in auth) return auth.error;
    seedCampaigns(cookies);
    const item = campaigns.find((campaign) => campaign.id === params.id);
    return item ? ok(publicCampaign(item)) : fail(404, 'NOT_FOUND', 'Kampaniya topilmadi');
  }),

  http.post(`${API}/admin/repeat-campaigns/:id/cancel`, ({ request, cookies, params }) => {
    if (flagsOf(cookies).has('campaigns-missing')) return routeMissing(request);
    const auth = requireRole(request, cookies, ADMINS);
    if ('error' in auth) return auth.error;
    seedCampaigns(cookies);
    const item = campaigns.find((campaign) => campaign.id === params.id);
    if (!item) return fail(404, 'NOT_FOUND', 'Kampaniya topilmadi');
    if (item.status !== 'SCHEDULED') return fail(409, 'CAMPAIGN_NOT_SCHEDULED', 'Faqat rejalashtirilgan kampaniya bekor qilinadi');
    item.status = 'CANCELLED';
    item.cancelledAt = new Date(mockNow()).toISOString();
    return ok(publicCampaign(item));
  }),
];
