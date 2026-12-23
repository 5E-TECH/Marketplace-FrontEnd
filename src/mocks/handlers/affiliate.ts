import { http, HttpResponse } from 'msw';
import type { components } from '../../generated/api-types';
import { affiliateStatsRow, db } from '../db';
import { addDays, API, fail, ok, pageOf, seeded, tashkentDate } from '../utils';
import type { OfferSort } from '../../features/affiliate/model/offerTypes';
import type { OrderStatus } from '../../features/orders/model/orderTypes';
import { sellerOffers } from '../catalog';
import { FRAUD_STREAMS } from '../fixtures/fraud';
import { SECOND_SELLER_ID } from '../fixtures/integrations';
import { EMPTY_ZIP, offerDetail, offerListItem, type MockOffer } from '../fixtures/offers';
import { scenarioStatsByDay, sellerFinanceScenarioOf } from '../fixtures/sellerFinance';
import { isNewMockAccount, type MockAccount } from '../fixtures/users';
import { currentMockUser } from './auth';
import { mockRepeatShareIncome } from './repeatPurchase';
import { mockSellerRegisteredAt } from './sellerProfile';

type Schemas = components['schemas'];

/** Sotuvchi kabineti (BE-25: /affiliate/*). Faqat AFFILIATE — boshqasiga 403. */
const guard = (request: Request, cookies: Record<string, string>) => {
  const user = currentMockUser(request, cookies);
  if (!user) return fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan');
  if (user.role !== 'AFFILIATE') return fail(403, 'FORBIDDEN', 'Bu bo‘lim sotuvchi uchun');
  return null;
};

function statsRows(from: string, to: string): Schemas['AffiliateStatsRowDto'][] {
  const rows: Schemas['AffiliateStatsRowDto'][] = [];
  for (let day = from; day <= to && rows.length < 400; day = addDays(day, 1)) rows.push(affiliateStatsRow(day));
  return rows;
}

const ROW_FIELDS = ['clicks', 'leads', 'validLeads', 'confirmed', 'delivered', 'refused'] as const;

/**
 * Kunlik qatorni sahifalarga bo'ladi: sahifalar yig'indisi kunlik jamiga teng (backendda ham
 * shunday — bitta lidlar to'plami). Birinchi sahifaga ~60 %, qolgani teng.
 */
function splitByStream(row: Schemas['AffiliateStatsRowDto'], count: number): Schemas['AffiliateStatsRowDto'][] {
  return splitByWeights(row, Array.from({ length: count }, (_, index) => (count === 1 ? 1 : index === 0 ? 0.6 : 0.4 / (count - 1))));
}

/** sub1 qiymatlari (FE-06 «Kesim: Sub»): bo'sh qiymat — `''` («sub yo'q» qatori). Yig'indisi jamiga teng. */
const SUB1_SPLIT: readonly [string, number][] = [['fb-reels-1', 0.45], ['fb-reels-2', 0.3], ['tg-kanal', 0.15], ['', 0.1]];

function splitByWeights(row: Schemas['AffiliateStatsRowDto'], weights: readonly number[]): Schemas['AffiliateStatsRowDto'][] {
  const part = (value: number) => {
    const parts = weights.map((weight) => Math.floor(value * weight));
    parts[0] += value - parts.reduce((sum, item) => sum + item, 0);
    return parts;
  };
  const split = Object.fromEntries(ROW_FIELDS.map((field) => [field, part(row[field])])) as Record<(typeof ROW_FIELDS)[number], number[]>;
  return weights.map((_, index) => {
    const income = split.delivered[index] * 65_000;
    const hold = row.incomeHold > 0 ? income : 0;
    return {
      key: row.key,
      ...(Object.fromEntries(ROW_FIELDS.map((field) => [field, split[field][index]])) as Record<(typeof ROW_FIELDS)[number], number>),
      incomeHold: hold,
      incomeAvailable: income - hold,
    };
  });
}

function totals(rows: Schemas['AffiliateStatsRowDto'][]): Schemas['AffiliateStatsRowDto'] {
  const sum = (field: Exclude<keyof Schemas['AffiliateStatsRowDto'], 'key'>) => rows.reduce((total, row) => total + row[field], 0);
  return {
    key: 'TOTAL',
    clicks: sum('clicks'), leads: sum('leads'), validLeads: sum('validLeads'), confirmed: sum('confirmed'),
    delivered: sum('delivered'), refused: sum('refused'), incomeHold: sum('incomeHold'), incomeAvailable: sum('incomeAvailable'),
  };
}

type LeadStatus = Schemas['AffiliateLeadRowDto']['status'];
const OPEN_STATUSES: readonly LeadStatus[] = ['CALLBACK', 'CALLBACK', 'NEW', 'MERGED', 'BOOKED', 'REJECTED', 'NO_CONTACT'];

/**
 * Tasdiqlangan lid buyurtmasi (backend `LeadOrderStatus`, 13 holat): bugungisi omborda, kechagisi Elchi'da,
 * eskisi yetkazilgan, pul o'tkazilgan yoki qaytgan — kun yoshiga qarab urug'li tanlov.
 */
const ORDER_BY_AGE: ReadonlyArray<readonly OrderStatus[]> = [
  ['CONFIRMED', 'PICKING', 'PACKED'],
  ['HANDED_TO_ELCHI', 'IN_TRANSIT', 'PACKED'],
  ['IN_TRANSIT', 'DELIVERED', 'REFUSED', 'CANCELLED'],
  ['DELIVERED', 'REMITTED', 'RETURN_REQUESTED', 'RETURNING'],
  ['REMITTED', 'SETTLED', 'SETTLED', 'RETURNED_GRADED'],
];

/** Haq holati buyurtmaga mos: yetkazilguncha kutiladi, yetkazilgach ushlab turiladi, Elchi pulni o'tkazgach mavjud; rad etilgani yozilmaydi. */
const COMMISSION_BY_ORDER: Record<OrderStatus, Schemas['AffiliateLeadRowDto']['commissionState']> = {
  CONFIRMED: 'PENDING', PICKING: 'PENDING', PACKED: 'PENDING', HANDED_TO_ELCHI: 'PENDING', IN_TRANSIT: 'PENDING',
  DELIVERED: 'HOLD', RETURN_REQUESTED: 'HOLD', REMITTED: 'AVAILABLE', SETTLED: 'AVAILABLE',
  RETURNED_GRADED: 'REVERSED', REFUSED: 'NONE', RETURNING: 'NONE', CANCELLED: 'NONE',
};

/**
 * Lid qatori: backend `AffiliateLeadRowDto` (BE-28) + taklif maydonlari (docs/api-taklif/fe-33-sotuvchi-lidlar.md §2):
 * manba, holat vaqti, keyingi qo'ng'iroq, urinishlar, buyurtma holati vaqti, `underReview`. Taklif maydonlari javobga
 * faqat `mockSellerLeads=taklif` cookie bilan qo'shiladi — sukut bo'yicha mock backenddagidek faqat DTO maydonlarini
 * beradi (`toDto`).
 */
type MockLeadRow = Schemas['AffiliateLeadRowDto'] & {
  source: 'LANDING' | 'API';
  statusAt: string | null;
  nextCallAt: string | null;
  attempts: number | null;
  orderStatusAt: string | null;
  underReview: boolean;
};

const DTO_KEYS = ['id', 'createdAt', 'streamCode', 'sub1', 'sub2', 'sub3', 'sub4', 'sub5', 'phoneLast4', 'status', 'orderStatus', 'commission', 'commissionState'] as const;
/** Backend javobidagi qator — faqat `AffiliateLeadRowDto` maydonlari (ism, manzil, to'liq raqam, variant yo'q). */
const toDto = (row: MockLeadRow): Schemas['AffiliateLeadRowDto'] =>
  Object.fromEntries(DTO_KEYS.map((key) => [key, row[key]])) as Schemas['AffiliateLeadRowDto'];

/** `mockSellerLeads` cookie: vergul bilan `review` (tekshiruvdagi arizalar), `taklif` (taklif maydonlari va tafsilot). */
const leadMockFlags = (cookies: Record<string, string>) => new Set((cookies.mockSellerLeads ?? '').split(',').map((flag) => flag.trim()).filter(Boolean));

/** Lid holati bo'yicha haq yozilmaydi (backend `NO_COMMISSION_LEAD`): «Yozilmaydi». */
const NO_COMMISSION_LEAD: readonly LeadStatus[] = ['REJECTED', 'INVALID', 'MERGED', 'NO_CONTACT'];

/** Buyurtma bosqichi qancha vaqtdan keyin (soat, lid kelganidan): bugungilari hozirgacha siqiladi. */
const ORDER_HOURS: Partial<Record<OrderStatus, number>> = {
  CONFIRMED: 0.3, PICKING: 1, PACKED: 3, HANDED_TO_ELCHI: 18, IN_TRANSIT: 26, DELIVERED: 50, REFUSED: 50, CANCELLED: 2,
  RETURN_REQUESTED: 70, RETURNING: 72, REMITTED: 75, SETTLED: 96, RETURNED_GRADED: 98,
};
const minutes = (count: number) => count * 60_000;
const capped = (at: number, now: number) => new Date(Math.min(at, now - 30_000)).toISOString();

/** Lidlar mocki «hozir»i (buyurtma bosqichi lid yoshidan): e2e brauzer soati bilan bir xil qotiradi; `null` — haqiqiy vaqt. */
let leadsNowOverride: number | null = null;
export function setMockSellerLeadsNow(value: number | null): void {
  leadsNowOverride = value;
}
const leadsNow = () => leadsNowOverride ?? Date.now();

/**
 * Lid ID si — backenddagidek faqat raqam (`lead.lead.id`, bigint): kun tartibi (01.01.2024 dan) + sotuvchi (1 yoki 2) +
 * kun ichidagi tartib, masalan `1109101`. Ikki sotuvchining lidlari hech qachon bir xil emas (FE-33 TC4); tafsilot
 * mocki kunni shundan oladi (`leadDayOf`).
 */
const LEAD_ID_EPOCH = '2024-01-01';
const leadIdOf = (day: string, seller: '1' | '2', index: number) =>
  `${Math.round((Date.parse(day) - Date.parse(LEAD_ID_EPOCH)) / 86_400_000)}${seller}${String(index).padStart(2, '0')}`;
const leadDayOf = (id: string): string | null => {
  const match = /^(\d{1,5})[12]\d{2}$/.exec(id);
  return match ? addDays(LEAD_ID_EPOCH, Number(match[1])) : null;
};
const sellerDigit = (user: MockAccount): '1' | '2' => (user.id === SECOND_SELLER_ID ? '2' : '1');

/** Kun qatoridagi lidlar: tasdiqlangan va yaroqsiz soni statistikadagidek, qolgani — urug'li tasodif. */
function leadsOfDay(day: Schemas['AffiliateStatsRowDto'], today: string, user: MockAccount): MockLeadRow[] {
  const streams = streamsOf(user);
  const perStream = splitByStream(day, Math.max(streams.length, 1));
  const codes = perStream.flatMap((part, index) => Array.from({ length: part.leads }, () => streams[index]?.code ?? 'k7m2qa'));
  const invalid = day.leads - day.validLeads;
  const now = leadsNow();
  const seller = sellerDigit(user);
  // Bugungi lidlar hozirgacha bo'lgan soatlarga, o'tgan kunlarniki — kun bo'ylab.
  const dayStart = Date.parse(`${day.key}T00:00:00+05:00`);
  const span = day.key === today ? Math.max(60_000, now - dayStart - 60_000) : 24 * 3_600_000 - 60_000;
  const age = Math.max(0, Math.round((Date.parse(`${today}T00:00:00+05:00`) - dayStart) / 86_400_000));
  return codes.map((streamCode, index) => {
    const seed = `${seller}:${day.key}:${index}`;
    const leadStatus: LeadStatus = index < day.confirmed
      ? 'CONFIRMED'
      : index < day.confirmed + invalid
        ? 'INVALID'
        : OPEN_STATUSES[seeded(`${seed}:s`, 0, OPEN_STATUSES.length - 1)];
    const confirmed = leadStatus === 'CONFIRMED';
    const choices = ORDER_BY_AGE[Math.min(age, ORDER_BY_AGE.length - 1)];
    const orderStatus = confirmed ? choices[seeded(`${seed}:o`, 0, choices.length - 1)] : null;
    // Backend `commissionOf`: buyurtma bo'lsa — uning holati; rad, yaroqsiz, dublikat, aloqa bo'lmadi — «Yozilmaydi»; qolgani — bo'sh.
    const commissionState = orderStatus ? COMMISSION_BY_ORDER[orderStatus] : NO_COMMISSION_LEAD.includes(leadStatus) ? 'NONE' : null;
    const created = dayStart + Math.round((span * (index + 1)) / (codes.length + 1));
    const statusAt = leadStatus === 'NEW' ? null : capped(created + minutes(leadStatus === 'BOOKED' ? 1 : seeded(`${seed}:t`, 4, 40)), now);
    const attempts = leadStatus === 'CALLBACK' ? seeded(`${seed}:a`, 1, 3) : leadStatus === 'NO_CONTACT' ? 6 : null;
    return {
      id: leadIdOf(day.key, seller, index + 1),
      createdAt: new Date(created).toISOString(),
      streamCode,
      sub1: SUB1_SPLIT[index % SUB1_SPLIT.length][0] || null, sub2: null, sub3: null, sub4: null, sub5: null,
      // Backend: faqat oxirgi 4 raqam — `****4567` (SOT-4).
      phoneLast4: `****${seeded(`${seed}:p`, 1000, 9999)}`,
      status: leadStatus,
      orderStatus,
      commission: orderStatus && commissionState !== 'NONE' ? 65_000 : null,
      commissionState,
      source: seeded(`${seed}:src`, 0, 8) === 0 ? 'API' : 'LANDING',
      statusAt,
      nextCallAt: leadStatus === 'CALLBACK' ? new Date(created + minutes(seeded(`${seed}:n`, 60, 300))).toISOString() : null,
      attempts,
      orderStatusAt: orderStatus ? capped(created + (ORDER_HOURS[orderStatus] ?? 1) * 3_600_000, now) : null,
      underReview: false,
    };
  });
}

/**
 * Namuna «tekshiruvda» (`mockSellerLeads=review`): bugun 12:31–12:40 da ikkinchi sahifadan 7 ta ariza (LID-5 —
 * bir IP dan ko'p ariza). Backend raqam o'rniga faqat «****» beradi.
 */
function reviewRows(today: string, user: MockAccount): MockLeadRow[] {
  const streams = streamsOf(user);
  const code = streams[1]?.code ?? streams[0]?.code ?? 'k7m2qa';
  return Array.from({ length: 7 }, (_, index) => ({
    id: leadIdOf(today, sellerDigit(user), 91 + index),
    createdAt: new Date(Date.parse(`${today}T12:31:00+05:00`) + minutes(Math.round((index * 9) / 6))).toISOString(),
    streamCode: code,
    sub1: null, sub2: null, sub3: null, sub4: null, sub5: null,
    phoneLast4: '****',
    status: 'NEW',
    orderStatus: null,
    commission: null,
    commissionState: null,
    source: 'LANDING',
    statusAt: null,
    nextCallAt: null,
    attempts: null,
    orderStatusAt: null,
    underReview: true,
  }));
}

/**
 * Sotuvchi sahifasi formasidan kelgan arizalar (backend `POST /leads`, BE-12): bazada to'liq raqam va manzil, sotuvchiga
 * esa faqat `****4567` (`toLandingRow`). e2e: `pushMockLandingLead` (FE-33 TC5); `resetMockDb` bilan tozalanmaydi —
 * `resetMockLandingLeads`.
 */
interface LandingLead { id: string; createdAt: string; streamCode: string; phone: string; name: string; addressLine: string; sub1: string | null }
const landingLeads: LandingLead[] = [];

export function pushMockLandingLead(input: { code: string; phone: string; name?: string; addressLine?: string; sub1?: string | null; at: number }): string {
  // Sahifa egasi: birinchi sotuvchi (`db.streams`) yoki ikkinchisi (`db.otherStreams`).
  const owner = db.streams.some((stream) => stream.code === input.code) ? '1' : '2';
  const day = tashkentDate(new Date(input.at));
  const id = leadIdOf(day, owner, 80 + landingLeads.filter((lead) => tashkentDate(new Date(lead.createdAt)) === day).length);
  landingLeads.push({
    id,
    createdAt: new Date(input.at).toISOString(),
    streamCode: input.code,
    phone: input.phone,
    name: input.name ?? 'Aziza',
    addressLine: input.addressLine ?? 'Turkiston ko‘chasi, 27-uy',
    sub1: input.sub1 ?? null,
  });
  return id;
}

export function resetMockLandingLeads(): void {
  landingLeads.length = 0;
}

const toLandingRow = (lead: LandingLead): MockLeadRow => ({
  id: lead.id,
  createdAt: lead.createdAt,
  streamCode: lead.streamCode,
  sub1: lead.sub1, sub2: null, sub3: null, sub4: null, sub5: null,
  // Backend `affiliateLeads`: `****${phone.slice(-4)}` — ism, manzil va to'liq raqam javobga chiqmaydi.
  phoneLast4: `****${lead.phone.slice(-4)}`,
  status: 'NEW',
  orderStatus: null,
  commission: null,
  commissionState: null,
  source: 'LANDING',
  statusAt: null,
  nextCallAt: null,
  attempts: null,
  orderStatusAt: null,
  underReview: false,
});

/** Sotuvchining davrdagi lidlari — statistika bilan bir manbadan (`sellerStatsDaily`) + formadan kelganlar, eng yangisi tepada. */
function sellerLeadRows(user: MockAccount, cookies: Record<string, string>, from: string, to: string): MockLeadRow[] {
  const today = tashkentDate(new Date(leadsNow()));
  const rows = sellerStatsDaily(user, cookies, from, to).flatMap((day) => leadsOfDay(day, today, user));
  const review = leadMockFlags(cookies).has('review') && from <= today && today <= to ? reviewRows(today, user) : [];
  const codes = new Set(streamsOf(user).map((stream) => stream.code));
  const fromForm = landingLeads
    .filter((lead) => codes.has(lead.streamCode))
    .filter((lead) => {
      const day = tashkentDate(new Date(lead.createdAt));
      return from <= day && day <= to;
    })
    .map(toLandingRow);
  return [...rows, ...review, ...fromForm].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}

/** Backend ValidationPipe xatosi (`forbidNonWhitelisted`, class-validator): `message` — massiv, `details` — maydonlar. */
const validationError = (details: { field: string; error: string }[]) =>
  fail(400, 'VALIDATION_ERROR', details[0]?.error ?? 'Validation failed', undefined, { message: details.map((item) => item.error), details });

const LEAD_QUERY_KEYS = new Set(['from', 'to', 'page', 'limit', 'streamId', 'status']);
const LEAD_STATUS_LIST = 'NEW, BOOKED, CALLBACK, CONFIRMED, REJECTED, INVALID, MERGED, NO_CONTACT';

/**
 * `AffiliateLeadsQueryDto` tekshiruvi — backend matnlari aynan (real javobdan, be908a7): boshqa parametr — «property …
 * should not exist», `limit` ≤ 100, `page` ≥ 1, `status` — 8 holatdan biri, sana — `YYYY-MM-DD`, `from` ≤ `to`.
 */
function leadsQueryProblem(url: URL) {
  const details: { field: string; error: string }[] = [];
  for (const key of new Set(url.searchParams.keys())) {
    if (!LEAD_QUERY_KEYS.has(key)) details.push({ field: key, error: `property ${key} should not exist` });
  }
  const param = (name: string) => url.searchParams.get(name);
  for (const name of ['from', 'to'] as const) {
    const value = param(name);
    if (!value || Number.isNaN(Date.parse(value))) details.push({ field: name, error: `${name} must be a valid ISO 8601 date string` });
  }
  for (const name of ['page', 'limit'] as const) {
    const raw = param(name);
    if (raw === null) continue;
    const value = Number(raw);
    if (!(value >= 1)) details.push({ field: name, error: `${name} must not be less than 1` });
    if (name === 'limit' && value > 100) details.push({ field: name, error: 'limit must not be greater than 100' });
    if (!Number.isInteger(value)) details.push({ field: name, error: `${name} must be an integer number` });
  }
  const streamId = param('streamId');
  if (streamId !== null && !/^[1-9]\d{0,18}$/.test(streamId)) details.push({ field: 'streamId', error: 'streamId musbat son bo‘lishi kerak' });
  const status = param('status');
  if (status !== null && !LEAD_STATUS_LIST.split(', ').includes(status)) details.push({ field: 'status', error: `status must be one of the following values: ${LEAD_STATUS_LIST}` });
  if (details.length) return validationError(details);
  // Servis tekshiruvi (lead-stats.service `period`): faqat `YYYY-MM-DD`, `from` ≤ `to`.
  const from = param('from') ?? '';
  const to = param('to') ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) return fail(400, 'VALIDATION_ERROR', 'from: YYYY-MM-DD sana kerak');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(to)) return fail(400, 'VALIDATION_ERROR', 'to: YYYY-MM-DD sana kerak');
  if (from > to) return fail(400, 'VALIDATION_ERROR', 'from to dan katta');
  return null;
}

const DELIVERED_ORDERS: readonly string[] = ['DELIVERED', 'REMITTED', 'SETTLED', 'RETURN_REQUESTED'];

/** Lid yo'li hodisalari (taklif fe-33 §3): holatlar vaqti va postback natijasi — qator maydonlaridan. */
function leadEvents(row: MockLeadRow) {
  const events: { type: string; at: string; postback?: { event: string; httpStatus: number; attempt: number; maxAttempts: number; ok: boolean } }[] = [
    { type: 'CREATED', at: row.createdAt, postback: { event: 'lead', httpStatus: 200, attempt: 1, maxAttempts: 5, ok: true } },
  ];
  if (row.statusAt && row.status !== 'NEW') {
    const failed = row.status === 'REJECTED';
    events.push({
      type: row.status,
      at: row.statusAt,
      ...(row.status === 'CONFIRMED' || failed ? { postback: { event: failed ? 'rejected' : 'confirmed', httpStatus: failed ? 500 : 200, attempt: failed ? 5 : 1, maxAttempts: 5, ok: !failed } } : {}),
    });
  }
  if (row.orderStatus && row.orderStatusAt) {
    const created = Date.parse(row.createdAt);
    const end = Date.parse(row.orderStatusAt);
    const path: OrderStatus[] = ['PICKING', 'PACKED', 'HANDED_TO_ELCHI', 'IN_TRANSIT'];
    const stage = row.orderStatus as OrderStatus;
    const target = ORDER_HOURS[stage] ?? 0;
    for (const step of path) {
      const hours = ORDER_HOURS[step] ?? 0;
      if (step === stage || hours >= target) break;
      events.push({ type: `ORDER_${step}`, at: new Date(Math.min(created + hours * 3_600_000, end)).toISOString() });
    }
    if (DELIVERED_ORDERS.includes(stage) || stage === 'RETURNED_GRADED') {
      const delivered = new Date(Math.min(created + (ORDER_HOURS.DELIVERED ?? 50) * 3_600_000, end)).toISOString();
      events.push({ type: 'ORDER_DELIVERED', at: delivered, postback: { event: 'delivered', httpStatus: 200, attempt: 1, maxAttempts: 5, ok: true } });
      events.push({ type: 'FEE_HOLD', at: delivered });
    }
    if (stage !== 'CONFIRMED' && stage !== 'DELIVERED') events.push({ type: `ORDER_${stage}`, at: row.orderStatusAt });
    if (stage === 'REMITTED' || stage === 'SETTLED') events.push({ type: 'FEE_AVAILABLE', at: row.orderStatusAt });
    if (stage === 'RETURNED_GRADED') events.push({ type: 'FEE_REVERSED', at: row.orderStatusAt });
  }
  return events;
}

const SUB_KEYS = ['sub1', 'sub2', 'sub3', 'sub4', 'sub5'] as const;

/** Bo'sh qiymat (statistika yo'q) ro'yxat oxirida — backenddagidek. */
const desc = (pick: (offer: MockOffer) => number | null) => (a: MockOffer, b: MockOffer) => (pick(b) ?? -1) - (pick(a) ?? -1);
const OFFER_SORT: Record<OfferSort, (a: MockOffer, b: MockOffer) => number> = {
  NEWEST: desc((offer) => offer.createdOrder),
  FEE: desc((offer) => offer.affiliateFee),
  EPC: desc((offer) => offer.epc),
  APPROVE_RATE: desc((offer) => offer.approveRate),
};

const CODE_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';
const newStreamCode = () => Array.from({ length: 6 }, () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]).join('');

/**
 * Sotuvchining o'z sahifalari: backend sotuvchini tokendan oladi. Ikkinchi sotuvchi (U-0010) — alohida ro'yxat (FE-28
 * TC6), dev'da yangi ro'yxatdan o'tgan — bo'sh. Qaytgan massivga yozilsa, bazada saqlanadi.
 */
export function streamsOf(user: MockAccount | null): Schemas['AffiliateStreamDto'][] {
  if (!user || isNewMockAccount(user)) return [];
  const fraud = fraudSellerStreams(user.id);
  if (fraud.length) return fraud;
  return user.id === SECOND_SELLER_ID ? db.otherStreams : db.streams;
}

/**
 * FE-21 / FE-46 firibgarlik namunasidagi sotuvchilar (Diyor S., Ilhom B. …): o'z sahifalari (`FRAUD_STREAMS`, 40 kun
 * oldin ochilgan) — backenddagidek har sotuvchi faqat o'zinikini ko'radi.
 */
function fraudSellerStreams(userId: string): Schemas['AffiliateStreamDto'][] {
  const template = db.streams[0];
  if (!template) return [];
  const createdAt = new Date(Date.now() - 40 * 86_400_000).toISOString();
  return Object.entries(FRAUD_STREAMS)
    .filter(([, stream]) => stream.affiliateId === userId)
    .map(([id, stream]) => ({
      ...template, id, code: stream.code, link: `/${stream.code}`, productName: stream.product, status: 'ACTIVE' as const,
      postbackUrl: null, hasPostbackSecret: false, hasCapiToken: false, clicks: 0, leads: 0, sales: null, createdAt,
    }));
}

/** Taklif (fe-28 §7): sir va token qachon saqlangan — «saqlangan · 07.01.2027». */
function withSecretDates(stream: Schemas['AffiliateStreamDto']) {
  const secrets = db.streamSecrets[stream.id];
  return {
    ...stream,
    postbackSecretSetAt: stream.hasPostbackSecret ? secrets?.postbackSecretSetAt ?? null : null,
    capiTokenSetAt: stream.hasCapiToken ? secrets?.capiTokenSetAt ?? null : null,
  };
}

/** BE-14 `assertSafeUrl` + DNS: ichki manzil yoki ichki IP ga ochiladigan domen — rad (xabar maydon nomi bilan). */
const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.0\.0\.0|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?$|\[?f[cd][0-9a-f]{2}:)/i;
function postbackUrlProblem(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return 'postbackUrl must be a URL address';
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'postbackUrl must be a URL address';
  const host = url.hostname;
  // class-validator `IsUrl` (require_tld): «localhost» kabi nuqtasiz domen — URL emas; IP manzil — o'tadi.
  if (!host.includes('.') && !host.startsWith('[')) return 'postbackUrl must be a URL address';
  if (PRIVATE_HOST.test(host) || host.endsWith('.internal') || host.endsWith('.local')) return "postbackUrl Ichki/xususiy manzilga so'rov taqiqlangan (SSRF)";
  if (host.endsWith('.invalid')) return 'postbackUrl Domen topilmadi';
  return null;
}

const emptyCounts = { clicks: 0, leads: 0, validLeads: 0, confirmed: 0, delivered: 0, refused: 0, incomeHold: 0, incomeAvailable: 0 };

/**
 * Sotuvchining kunlik statistikasi: backenddagidek birinchi sahifasidan (bu yerda — ro'yxatdan o'tgan kunidan) oldin
 * qator nol; yangi sotuvchi — hammasi nol. FE-07 namunasi (`mockSellerFinance` cookie) — dizayndagi haq yozuvlaridan.
 * Balans mocki (`sellerFinance.ts`) ham shundan hisoblaydi — «Statistika» daromadi va balans bir manbadan (FE-07 mezon 2).
 */
export function sellerStatsDaily(user: MockAccount, cookies: Record<string, string>, from: string, to: string): Schemas['AffiliateStatsRowDto'][] {
  const rows = baseSellerStatsDaily(user, cookies, from, to);
  if (sellerFinanceScenarioOf(cookies)) return rows;
  // FE-83 (BE-110): takroriy xarid ulushi — sotuvchi hisobidagi haq (BE-28 daromadi ledgerdan: ulush ham kiradi);
  // yetkazilgan son o'zgarmaydi (lid — asosiy sayt lidi).
  const repeat = mockRepeatShareIncome(user, cookies);
  if (!repeat.size) return rows;
  return rows.map((row) => {
    const share = repeat.get(row.key);
    return share ? { ...row, incomeHold: row.incomeHold + share.hold, incomeAvailable: row.incomeAvailable + share.available } : row;
  });
}

/** Sotuvchining o'z sahifalari haqi (takroriy ulushsiz) — «Balans» mocki haq yozuvlarini shundan quradi. */
export function baseSellerStatsDaily(user: MockAccount, cookies: Record<string, string>, from: string, to: string): Schemas['AffiliateStatsRowDto'][] {
  const scenario = sellerFinanceScenarioOf(cookies);
  if (scenario) {
    const days = scenarioStatsByDay(scenario);
    return statsRows(from, to).map((row) => ({ key: row.key, ...(days.get(row.key) ?? emptyCounts) }));
  }
  if (isNewMockAccount(user)) return statsRows(from, to).map((row) => ({ ...row, ...emptyCounts }));
  const start = tashkentDate(new Date(mockSellerRegisteredAt(user)));
  return statsRows(from, to).map((row) => (row.key < start ? { ...row, ...emptyCounts } : row));
}

export const statsTotals = (rows: Schemas['AffiliateStatsRowDto'][]) => totals(rows);

/** `groupBy=STREAM` qatorlari (kalit — sahifa kodi): FE-46 «Sifat va choralar» mocki ham shundan — «Statistika» bilan bir xil son. */
export function mockStreamStats(user: MockAccount, cookies: Record<string, string>, from: string, to: string): Schemas['AffiliateStatsRowDto'][] {
  const streams = streamsOf(user);
  const byStream = sellerStatsDaily(user, cookies, from, to).map((row) => splitByStream(row, Math.max(streams.length, 1)));
  return streams.map((stream, index) => ({ ...totals(byStream.map((parts) => parts[index])), key: stream.code }));
}

export const affiliateHandlers = [
  http.get(`${API}/affiliate/stats`, ({ request, cookies }) => {
    const denied = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const from = url.searchParams.get('from') ?? '';
    const to = url.searchParams.get('to') ?? '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
      return fail(400, 'VALIDATION_ERROR', 'from va to sanasi kerak (YYYY-MM-DD)');
    }
    const groupBy = url.searchParams.get('groupBy') ?? 'DAY';
    const streamId = url.searchParams.get('streamId');
    // Yangi sotuvchi (dev'da ro'yxatdan o'tgan): sahifasi yo'q — hamma son 0. Ikkinchi sotuvchi — o'z sahifalari.
    const user = currentMockUser(request, cookies);
    const allDaily = user ? sellerStatsDaily(user, cookies, from, to) : statsRows(from, to);
    const streams = streamsOf(user);
    const byStream = allDaily.map((row) => splitByStream(row, Math.max(streams.length, 1)));
    // Sahifa filtri (`streamId`): faqat o'sha sahifaning ulushi — kun va sub kesimi ham shu bo'yicha. Boshqa
    // sotuvchining sahifasi — backenddagidek xato emas, hamma son 0 (so'rov `affiliate_id` va `stream_id` bo'yicha).
    const streamIndex = streamId ? streams.findIndex((stream) => stream.id === streamId) : -1;
    const foreign = Boolean(streamId) && streamIndex < 0;
    const daily = foreign
      ? allDaily.map((row) => ({ ...row, ...emptyCounts }))
      : streamIndex >= 0 ? byStream.map((parts, day) => ({ ...parts[streamIndex], key: allDaily[day].key })) : allDaily;
    const all = totals(daily);
    const rows = groupBy === 'DAY'
      ? daily
      : groupBy === 'SUB1'
        ? splitByWeights(all, SUB1_SPLIT.map(([, weight]) => weight)).map((row, index) => ({ ...row, key: SUB1_SPLIT[index][0] })).filter((row) => row.clicks + row.leads > 0)
        : streams
            .map((stream, index) => ({ ...totals(byStream.map((parts) => parts[index])), key: stream.code }))
            .filter((_, index) => !foreign && (streamIndex < 0 || index === streamIndex));
    const body: Schemas['AffiliateStatsDto'] = { rows, totals: all };
    return ok(body);
  }),

  http.get(`${API}/affiliate/offers`, ({ request, cookies }) => {
    const denied = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const search = url.searchParams.get('search')?.trim().toLocaleLowerCase() ?? '';
    const categoryId = url.searchParams.get('categoryId');
    const minApproveRate = Number(url.searchParams.get('minApproveRate') ?? '');
    const sort = (url.searchParams.get('sort') ?? 'NEWEST') as OfferSort;
    if (!OFFER_SORT[sort]) return fail(400, 'VALIDATION_ERROR', 'sort noto‘g‘ri');
    const items = sellerOffers()
      .filter((offer) => !search || `${offer.name} ${offer.categoryName ?? ''}`.toLocaleLowerCase().includes(search))
      .filter((offer) => !categoryId || offer.categoryId === categoryId)
      .filter((offer) => !url.searchParams.has('minApproveRate') || (offer.approveRate !== null && offer.approveRate >= minApproveRate))
      .sort(OFFER_SORT[sort])
      .map(offerListItem);
    return ok(pageOf(items, url));
  }),

  // Taklif (docs/api-taklif/fe-05-sotuvchi-offer.md): offer tafsiloti va kreativlar arxivi.
  http.get(`${API}/affiliate/offers/:productId`, ({ request, cookies, params }) => {
    const denied = guard(request, cookies);
    if (denied) return denied;
    const offer = sellerOffers().find((item) => item.productId === params.productId);
    if (!offer) return fail(404, 'NOT_FOUND', 'Offer topilmadi');
    return ok(offerDetail(offer));
  }),

  http.get(`${API}/affiliate/offers/:productId/creatives/archive`, ({ request, cookies, params }) => {
    const denied = guard(request, cookies);
    if (denied) return denied;
    const offer = sellerOffers().find((item) => item.productId === params.productId);
    if (!offer) return fail(404, 'NOT_FOUND', 'Offer topilmadi');
    return new HttpResponse(EMPTY_ZIP, {
      headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="offer-${offer.productId}-kreativlar.zip"` },
    });
  }),

  http.get(`${API}/affiliate/streams`, ({ request, cookies }) => {
    const denied = guard(request, cookies);
    if (denied) return denied;
    const page: Schemas['AffiliateStreamsPageDto'] = pageOf(streamsOf(currentMockUser(request, cookies)).map(withSecretDates), new URL(request.url));
    return ok(page);
  }),

  // Backend `StreamService.create`: faqat offer ID — standart shablon, tasdiqlangan narx, yangi kod.
  http.post(`${API}/affiliate/streams`, async ({ request, cookies }) => {
    const denied = guard(request, cookies);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as Partial<Schemas['CreateAffiliateStreamDto']>;
    const offer = sellerOffers().find((item) => item.productId === body.productId);
    if (!offer) return fail(404, 'NOT_FOUND', 'Offer topilmadi');
    if (offer.stock <= 0) return fail(409, 'CONFLICT', 'Qoldiq yo‘q: bu offerga sahifa ochilmaydi');
    const code = newStreamCode();
    const stream: Schemas['AffiliateStreamDto'] = {
      id: String(3400 + db.streams.length + 1), code, link: `https://elchi.example/${code}`,
      productId: offer.productId, productName: offer.name, template: 'STANDART', salePrice: offer.approvedPrice, status: 'ACTIVE',
      sub1: null, sub2: null, sub3: null, sub4: null, sub5: null, metaPixelId: null, tiktokPixelId: null, postbackUrl: null,
      hasPostbackSecret: false, hasCapiToken: false, postbackSecretSetAt: null, capiTokenSetAt: null, hasTiktokToken: false, tiktokTokenSetAt: null,
      clicks: 0, leads: 0, sales: null, createdAt: new Date().toISOString(),
    };
    (streamsOf(currentMockUser(request, cookies)) === db.otherStreams ? db.otherStreams : db.streams).unshift(stream);
    return ok(stream, 201);
  }),

  // Backend `StreamService.update` qoidalari: narx tasdiqlangandan `maxSalePrice` gacha, piksel formati.
  http.patch(`${API}/affiliate/streams/:id`, async ({ request, cookies, params }) => {
    const denied = guard(request, cookies);
    if (denied) return denied;
    const stream = streamsOf(currentMockUser(request, cookies)).find((item) => item.id === params.id);
    if (!stream) return fail(404, 'NOT_FOUND', 'Sahifa bu sotuvchiniki emas');
    const patch = (await request.json().catch(() => ({}))) as Omit<Partial<Schemas['UpdateAffiliateStreamDto']>, 'postbackUrl'> & { postbackUrl?: string | null };
    // Chegara — jonli narx siyosatidan (FE-48: kategoriya ustamasi o'zgarsa, chegara ham), backend `offerPricing` kabi.
    const offer = sellerOffers().find((item) => item.productId === stream.productId) ?? db.offers.find((item) => item.productId === stream.productId);
    if (patch.salePrice !== undefined) {
      if (!offer) return fail(409, 'CONFLICT', 'Offer narxi tasdiqlanmagan');
      if (!Number.isInteger(patch.salePrice) || patch.salePrice < offer.approvedPrice || patch.salePrice > offer.maxSalePrice) {
        return fail(400, 'VALIDATION_ERROR', `salePrice ${offer.approvedPrice} dan ${offer.maxSalePrice} gacha bo‘lishi kerak`);
      }
    }
    if (patch.metaPixelId !== undefined && !/^\d{0,64}$/.test(patch.metaPixelId)) return fail(400, 'VALIDATION_ERROR', 'metaPixelId faqat raqamlardan iborat bo‘ladi');
    if (patch.tiktokPixelId !== undefined && !/^[A-Za-z0-9]{0,64}$/.test(patch.tiktokPixelId)) return fail(400, 'VALIDATION_ERROR', 'tiktokPixelId faqat lotin harflari va raqamlardan iborat bo‘ladi');
    if (SUB_KEYS.some((key) => (patch[key]?.length ?? 0) > 255)) return fail(400, 'VALIDATION_ERROR', 'sub 255 belgidan oshmasin');
    // FE-28 (BE-14): `@IsUrl` — bo'sh satr ham rad; `null` — manzilni o'chirish. Ichki manzil — `message: ['postbackUrl …']`.
    if (patch.postbackUrl !== undefined && patch.postbackUrl !== null) {
      const problem = postbackUrlProblem(patch.postbackUrl);
      if (problem) return fail(400, 'VALIDATION_ERROR', problem, undefined, { message: [problem], details: [{ field: 'postbackUrl', error: problem }] });
    }
    if ((patch.postbackSecret?.length ?? 0) > 255) return fail(400, 'VALIDATION_ERROR', 'postbackSecret must be shorter than or equal to 255 characters');
    if ((patch.capiToken?.length ?? 0) > 512) return fail(400, 'VALIDATION_ERROR', 'capiToken must be shorter than or equal to 512 characters');
    if (patch.template) stream.template = patch.template;
    if (patch.salePrice !== undefined) stream.salePrice = patch.salePrice;
    for (const key of SUB_KEYS) if (patch[key] !== undefined) stream[key] = patch[key] || null;
    if (patch.metaPixelId !== undefined) stream.metaPixelId = patch.metaPixelId || null;
    if (patch.tiktokPixelId !== undefined) stream.tiktokPixelId = patch.tiktokPixelId || null;
    if (patch.postbackUrl !== undefined) stream.postbackUrl = patch.postbackUrl || null;
    // Sir va token faqat yoziladi: bo'sh — o'chirish; javobda faqat `has*` bayrog'i.
    const secrets = (db.streamSecrets[stream.id] ??= { postbackSecret: null, postbackSecretSetAt: null, capiToken: null, capiTokenSetAt: null });
    const now = new Date().toISOString();
    if (patch.postbackSecret !== undefined) {
      secrets.postbackSecret = patch.postbackSecret || null;
      secrets.postbackSecretSetAt = patch.postbackSecret ? now : null;
      stream.hasPostbackSecret = Boolean(patch.postbackSecret);
    }
    if (patch.capiToken !== undefined) {
      secrets.capiToken = patch.capiToken || null;
      secrets.capiTokenSetAt = patch.capiToken ? now : null;
      stream.hasCapiToken = Boolean(patch.capiToken);
    }
    return ok(withSecretDates(stream));
  }),

  // Ochiq: sotuvchi sahifasi (SF-01 landing shu javob bilan chiziladi) — narx va piksel sahifa sozlamasidan.
  http.get(`${API}/landing/:code`, ({ params }) => {
    const stream = db.streams.find((item) => item.code === params.code);
    const offer = stream && db.offers.find((item) => item.productId === stream.productId);
    if (!stream || !offer) return fail(404, 'NOT_FOUND', 'Bunday sotuvchi sahifasi yo‘q');
    const state: Schemas['LandingPageDto']['state'] = stream.status === 'STOPPED' ? 'NOT_ACCEPTED' : offer.stock <= 0 ? 'OUT_OF_STOCK' : 'OPEN';
    const body: Schemas['LandingPageDto'] = {
      code: stream.code,
      state,
      template: stream.template,
      product: {
        id: offer.productId, name: offer.name, subtitle: offer.subtitle, images: [], videoUrl: null,
        creatives: offer.creatives.map(({ id, type, url }) => ({ id, type, url })),
        description: offer.description, highlights: [], boxContents: offer.boxContents ? [offer.boxContents] : [], specs: [], isBad: offer.isBad,
      },
      price: { salePrice: stream.salePrice, centerDeliveryFee: offer.centerDeliveryFee, addressDeliveryFee: offer.addressDeliveryFee ?? 0 },
      metaPixelId: stream.metaPixelId,
      tiktokPixelId: stream.tiktokPixelId,
    };
    return ok(body);
  }),

  /**
   * BE-28 `GET /affiliate/leads`: sotuvchi tokendan (`sub`), boshqa sotuvchining sahifasi (`streamId`) — bo'sh ro'yxat;
   * filtr faqat davr, sahifa va lid holati; yangisi tepada; `totalPages = ceil(total / limit)` (bo'sh — 0).
   */
  http.get(`${API}/affiliate/leads`, ({ request, cookies }) => {
    const denied = guard(request, cookies);
    if (denied) return denied;
    const user = currentMockUser(request, cookies);
    if (!user) return fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan');
    const url = new URL(request.url);
    const problem = leadsQueryProblem(url);
    if (problem) return problem;
    const from = url.searchParams.get('from') ?? '';
    const to = url.searchParams.get('to') ?? '';
    const status = url.searchParams.get('status');
    const streamId = url.searchParams.get('streamId');
    const stream = streamId ? streamsOf(user).find((item) => item.id === streamId) : null;
    const rows = streamId && !stream
      ? []
      : sellerLeadRows(user, cookies, from, to)
        .filter((row) => !status || row.status === status)
        .filter((row) => !stream || row.streamCode === stream.code);
    const page = Number(url.searchParams.get('page') ?? 1);
    const limit = Number(url.searchParams.get('limit') ?? 20);
    const taklif = leadMockFlags(cookies).has('taklif');
    const body = {
      items: rows.slice((page - 1) * limit, page * limit).map((row) => (taklif ? row : toDto(row))),
      total: rows.length,
      page,
      limit,
      totalPages: Math.ceil(rows.length / limit),
    } satisfies Schemas['AffiliateLeadsPageDto'];
    return ok(body);
  }),

  /**
   * Taklif (fe-33 §3): lid tafsiloti — qator + mahsulot, narx, hodisalar. Backendda bu yo'l yo'q — sukut bo'yicha
   * backenddagidek 404 («Cannot GET …»); `mockSellerLeads=taklif` bilan — taklif javobi. Boshqa sotuvchining lidi — 404.
   */
  http.get(`${API}/affiliate/leads/:leadId`, ({ request, cookies, params }) => {
    const denied = guard(request, cookies);
    if (denied) return denied;
    const user = currentMockUser(request, cookies);
    if (!user) return fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan');
    const id = String(params.leadId);
    if (!leadMockFlags(cookies).has('taklif')) return fail(404, 'NOT_FOUND', `Cannot GET /api/v1/affiliate/leads/${id}`);
    const day = leadDayOf(id);
    const row = day ? sellerLeadRows(user, cookies, day, day).find((item) => item.id === id) : undefined;
    if (!row) return fail(404, 'NOT_FOUND', 'Lid topilmadi');
    const stream = streamsOf(user).find((item) => item.code === row.streamCode);
    return ok({
      ...row,
      productName: stream?.productName ?? null,
      salePrice: stream?.salePrice ?? null,
      deliveryFee: 30_000,
      balance: row.commissionState === 'REVERSED' ? -65_000 : null,
      events: row.underReview ? [] : leadEvents(row),
    });
  }),
];
