import { http, HttpResponse } from 'msw';
import type { components } from '../../generated/api-types';
import { affiliateStatsRow, db } from '../db';
import { addDays, API, fail, ok, pageOf, seeded, tashkentDate } from '../utils';
import type { OfferSort } from '../../features/affiliate/model/offerTypes';
import type { OrderStatus } from '../../features/orders/model/orderTypes';
import { sellerOffers } from '../catalog';
import { SECOND_SELLER_ID } from '../fixtures/integrations';
import { EMPTY_ZIP, offerDetail, offerListItem, type MockOffer } from '../fixtures/offers';
import { scenarioStatsByDay, sellerFinanceScenarioOf } from '../fixtures/sellerFinance';
import { isNewMockAccount, type MockAccount } from '../fixtures/users';
import { currentMockUser } from './auth';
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

/** Kun qatoridagi lidlar: tasdiqlangan va yaroqsiz soni statistikadagidek, qolgani — urug'li tasodif. */
function leadsOfDay(day: Schemas['AffiliateStatsRowDto'], today: string): Schemas['AffiliateLeadRowDto'][] {
  const perStream = splitByStream(day, Math.max(db.streams.length, 1));
  const codes = perStream.flatMap((part, index) => Array.from({ length: part.leads }, () => db.streams[index]?.code ?? 'k7m2qa'));
  const invalid = day.leads - day.validLeads;
  const now = Date.now();
  // Bugungi lidlar hozirgacha bo'lgan soatlarga, o'tgan kunlarniki — kun bo'ylab.
  const dayStart = Date.parse(`${day.key}T00:00:00+05:00`);
  const span = day.key === today ? Math.max(60_000, now - dayStart - 60_000) : 24 * 3_600_000 - 60_000;
  const age = Math.max(0, Math.round((Date.parse(`${today}T00:00:00+05:00`) - dayStart) / 86_400_000));
  return codes.map((streamCode, index) => {
    const leadStatus: LeadStatus = index < day.confirmed
      ? 'CONFIRMED'
      : index < day.confirmed + invalid
        ? 'INVALID'
        : OPEN_STATUSES[seeded(`${day.key}:${index}:s`, 0, OPEN_STATUSES.length - 1)];
    const confirmed = leadStatus === 'CONFIRMED';
    const choices = ORDER_BY_AGE[Math.min(age, ORDER_BY_AGE.length - 1)];
    const orderStatus = confirmed ? choices[seeded(`${day.key}:${index}:o`, 0, choices.length - 1)] : null;
    const commissionState = orderStatus ? COMMISSION_BY_ORDER[orderStatus] : leadStatus === 'MERGED' ? 'NONE' : null;
    return {
      id: `L-${day.key.replaceAll('-', '').slice(2)}${String(index + 1).padStart(2, '0')}`,
      createdAt: new Date(dayStart + Math.round((span * (index + 1)) / (codes.length + 1))).toISOString(),
      streamCode,
      sub1: SUB1_SPLIT[index % SUB1_SPLIT.length][0] || null, sub2: null, sub3: null, sub4: null, sub5: null,
      phoneLast4: String(seeded(`${day.key}:${index}:p`, 1000, 9999)),
      status: leadStatus,
      orderStatus,
      commission: orderStatus && commissionState !== 'NONE' ? 65_000 : null,
      commissionState,
    };
  });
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
  return user.id === SECOND_SELLER_ID ? db.otherStreams : db.streams;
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
    // Yangi sotuvchi (dev'da ro'yxatdan o'tgan): sahifasi yo'q — hamma son 0.
    const user = currentMockUser(request, cookies);
    const fresh = isNewMockAccount(user ?? { phone: '' });
    const allDaily = user ? sellerStatsDaily(user, cookies, from, to) : statsRows(from, to);
    const streams = fresh ? [] : db.streams;
    const byStream = allDaily.map((row) => splitByStream(row, Math.max(streams.length, 1)));
    // Sahifa filtri (`streamId`): faqat o'sha sahifaning ulushi — kun va sub kesimi ham shu bo'yicha.
    const streamIndex = streamId ? streams.findIndex((stream) => stream.id === streamId) : -1;
    if (streamId && streamIndex < 0) return fail(404, 'NOT_FOUND', 'Sahifa topilmadi');
    const daily = streamIndex >= 0 ? byStream.map((parts, day) => ({ ...parts[streamIndex], key: allDaily[day].key })) : allDaily;
    const all = totals(daily);
    const rows = groupBy === 'DAY'
      ? daily
      : groupBy === 'SUB1'
        ? splitByWeights(all, SUB1_SPLIT.map(([, weight]) => weight)).map((row, index) => ({ ...row, key: SUB1_SPLIT[index][0] })).filter((row) => row.clicks + row.leads > 0)
        : streams
            .map((stream, index) => ({ ...totals(byStream.map((parts) => parts[index])), key: stream.code }))
            .filter((_, index) => streamIndex < 0 || index === streamIndex);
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
      hasPostbackSecret: false, hasCapiToken: false, clicks: 0, leads: 0, sales: null, createdAt: new Date().toISOString(),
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

  http.get(`${API}/affiliate/leads`, ({ request, cookies }) => {
    const denied = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const today = tashkentDate();
    const from = url.searchParams.get('from') ?? today;
    const to = url.searchParams.get('to') ?? today;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
      return fail(400, 'VALIDATION_ERROR', 'from va to sanasi kerak (YYYY-MM-DD)');
    }
    const fresh = isNewMockAccount(currentMockUser(request, cookies) ?? { phone: '' });
    const status = url.searchParams.get('status');
    const streamCode = db.streams.find((stream) => stream.id === url.searchParams.get('streamId'))?.code;
    // Lidlar statistika bilan bir xil: kun va sahifa bo'yicha soni `/affiliate/stats` dagidek.
    const rows = (fresh ? [] : statsRows(from, to).flatMap((day) => leadsOfDay(day, today)))
      .filter((row) => !status || row.status === status)
      .filter((row) => !streamCode || row.streamCode === streamCode)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const page: Schemas['AffiliateLeadsPageDto'] = pageOf(rows, url);
    return ok(page);
  }),
];
