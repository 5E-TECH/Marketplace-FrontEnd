import type { FraudAction, FraudRule } from '../../adminFraud/model/fraudTypes';
import type { SellerStatus } from '../../staff/model/staffTypes';

export type { SellerStatus };

/**
 * Admin «Sotuvchilar» bo'limi (FE-35; admin-sotuvchilar №150, admin-sotuvchi-karta №151, «Sahifalar» №153). Ma'lumot —
 * backend BE-55: `GET /admin/sellers`, `GET /admin/sellers/{id}`, `GET /admin/streams` (+ `…/stop`, `…/resume`).
 * Server yo'lni bilmasa (eski backend, 404 «Cannot GET») — mavjud endpointlardan yig'iladi: `/admin/users`,
 * `/admin/metrics` (BE-46), `/admin/finance/self-employed` (FE-20), `/admin/fraud/actions` (FE-21).
 */

/** Sotuvchining JShShIR holati: NONE — kiritmagan. */
export type SelfEmployedState = 'NONE' | 'PENDING' | 'VERIFIED' | 'REJECTED' | 'REVOKED';

/** Ro'yxatdagi «JShShIR» filtri: tasdiqlangan yoki tasdiqlanmagan (kiritilmagan, tekshiruvda, rad etilgan). */
export type SelfEmployedFilter = 'VERIFIED' | 'NOT_VERIFIED';

/** Saralash (dizayn: «Lidlar — ko‘pi tepada»; foizlar — pasti tepada, sifatsiz trafik ko'rinsin). */
export const SELLER_SORTS = ['leads', 'validRate', 'approveRate', 'saleRate', 'balance'] as const;
export type SellerSort = (typeof SELLER_SORTS)[number];

/** Davrdagi natija — BE-46 `groupBy=AFFILIATE` qatori (FE-22 «Hisobot: sotuvchi» bilan bir manba). */
export interface SellerStats {
  clicks: number | null;
  leads: number;
  invalid: number;
  duplicates: number;
  validLeads: number;
  validLeadRate: number | null;
  confirmed: number;
  approveRate: number | null;
  delivered: number;
  refused: number;
  saleRate: number | null;
  /** Yo'lda (tasdiqlangan, hali yakunlanmagan) — taklif maydoni. */
  inTransit: number | null;
  /** Tekshiruvdagi arizalar (BE-12) — taklif maydoni. */
  inReview: number | null;
  income: number;
  epc: number | null;
}

/** Balans (BE-22 hisobi): mavjud va ushlab turilgan haq; `null` — server bu qismni bermaydi. */
export interface SellerBalance {
  available: number | null;
  hold: number | null;
  /** Ochiq pul yechish so'rovlarida band va yechish mumkin bo'lgan qism (BE-55 `balance`); yig'ilganda — `null`. */
  reserved?: number | null;
  withdrawable?: number | null;
  /** Qaysi lahzaga (ISO). */
  at: string | null;
}

/** Sifat (BE-55, TZ 7): 50 liddan kam — baholanmaydi; yaroqli < 60% yoki tasdiq < 25% — past. */
export type SellerQuality = 'NOT_RATED' | 'OK' | 'LOW';

export interface SellerSelfEmployed {
  status: SelfEmployedState;
  applicationId: string | null;
  submittedAt: string | null;
}

export interface SellerRow {
  id: string;
  name: string;
  /** Serverdan kelgan raqam (BE-55 — faqat oxirgi 4 raqam, `****2233`) — ekranda faqat `maskSellerPhone` orqali. */
  phone: string;
  status: SellerStatus;
  statusSince: string | null;
  /** Sahifalar soni va to'xtatilgani; `null` — server bermaydi (yig'ilgan ro'yxat). */
  streams: number | null;
  stoppedStreams: number | null;
  offerVersion: string | null;
  /** `null` — JShShIR ma'lumoti olinmadi. */
  selfEmployed: SellerSelfEmployed | null;
  /** `null` — davrda statistika qatori yo'q (lid ham, klik ham yo'q). */
  stats: SellerStats | null;
  balance: SellerBalance | null;
  quality: SellerQuality | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export type SellerCounts = Record<'ALL' | SellerStatus, number>;

export interface SellersQuery {
  from: string;
  to: string;
  status?: SellerStatus;
  selfEmployed?: SelfEmployedFilter;
  productId?: string;
  search?: string;
  sort: SellerSort;
  page: number;
  limit: number;
}

export interface SellersPage {
  items: SellerRow[];
  total: number;
  page: number;
  limit: number;
  counts: SellerCounts | null;
  /** JShShIR filtri bo'yicha: tasdiqlanmaganlar tarkibi (dizayn: «kiritilmagan 24 · tekshiruvda 4 · rad etilgan 1»). */
  notVerified: { NONE: number; PENDING: number; REJECTED: number } | null;
  /** `server` — `GET /admin/sellers`; `composed` — mavjud endpointlardan yig'ilgan (balans va sahifalar yo'q). */
  source: 'server' | 'composed';
  /**
   * Server qo'llamagan filtr va saralash: `sort`, `selfEmployed` — backend bu parametrlarni qabul qilmaydi; ro'yxat bir
   * sahifaga (100 tagacha) sig'sa brauzerda qo'llanadi, sig'masa — qo'llanmaydi va sahifada izoh chiqadi.
   */
  unapplied: Array<'sort' | 'selfEmployed'>;
  /** Server qabul qilmagan filtrlar (masalan `productId`) — sahifada izoh. */
  dropped: string[];
}

/** Jazo (TZ 7 zinasi): ogohlantirish yoki haqni ushlab turish — qachondan, kim, nega. */
export interface SellerSanction {
  kind: 'WARNING' | 'HOLD';
  since: string;
  until: string | null;
  by: string | null;
  reason: string | null;
}

export interface SellerProfile {
  id: string;
  name: string;
  phone: string;
  status: SellerStatus;
  createdAt: string;
  sanction: SellerSanction | null;
  /** `at` — server bilmasa (audit yozilmagan) `null`; `source` — admin yoki firibgarlik qarori. */
  block: { at: string | null; by: string | null; reason: string | null; source?: 'ADMIN' | 'FRAUD' } | null;
  selfEmployed: (SellerSelfEmployed & { pinflLast4: string | null; activity: string | null; checkedAt: string | null }) | null;
  balance: SellerBalance;
  /** Profil va hujjatlar. `undefined` — server bermaydi (to'lov kartasi, raqam tasdiqlangan sana — taklif). */
  offer?: { version: string; acceptedAt: string; current?: boolean } | null;
  payoutCard?: { mask: string; system: string | null; addedAt: string | null } | null;
  phoneVerifiedAt?: string | null;
  /** Kartadagi sahifalar (BE-55: 100 tagacha, yangisi oldin); `null` — server bermadi (yig'ilgan karta yoki manba ishlamadi). */
  streams: SellerStream[] | null;
  streamsTotal: number | null;
  /** Server javob bermagan bloklar (`balance`, `streams`, `withdrawals`, `measures`, `blocks`, `selfEmployed`). */
  unavailable: string[];
  source: 'server' | 'composed';
}

/** Balans yozuvi (taklif `GET /admin/sellers/{id}/ledger`). */
export interface SellerLedgerEntry {
  id: string;
  kind: 'DELIVERED' | 'REVERSAL' | 'WITHDRAWAL' | 'TRANSFER';
  leadId: string | null;
  amount: number;
  column: 'HOLD' | 'AVAILABLE' | 'REVERSED' | 'PAID';
  streamCode: string | null;
  markup: number | null;
  at: string;
}

export type StreamStatus = 'ACTIVE' | 'STOPPED';

/** Sahifa nima sababdan yopiq: admin, firibgarlik qarori yoki sotuvchi bloklangani (BE-55 `stop.source`). */
export type StreamStopKind = 'ADMIN' | 'BLOCK' | 'FRAUD';

/** Sahifa (oqim) — BE-55 `GET /admin/streams` qatori. */
export interface SellerStream {
  id: string;
  code: string;
  link: string | null;
  affiliateId: string;
  affiliateName: string;
  productId: string;
  productName: string;
  salePrice: number;
  /** Ustama: tasdiqlangan narxdan farq (so'm); `null` — server bermaydi (taklif). */
  markup: number | null;
  status: StreamStatus;
  /** `at` — sotuvchi bloki sababli yopilganda server sanani bermaydi (`null`); `by` — xodim ismi. */
  stop: { at: string | null; by: string | null; reason: string | null; kind: StreamStopKind } | null;
  /** Offer qoldig'i 0 — landing buyurtma qabul qilmaydi; `null` — server bermaydi (taklif). */
  outOfStock: boolean | null;
  /** Postback va piksellar; `null` — server bermaydi (taklif). */
  integrations: { postback: boolean; metaPixel: boolean; capi: boolean; tiktokPixel: boolean } | null;
  /** Kliklar va lidlar — hamma vaqt uchun (BE-55). */
  clicks: number;
  leads: number;
  /** Sotuvlar (yetkazilgan); `null` — server bermaydi (taklif). */
  sales: number | null;
  createdAt: string;
}

export type StreamView = StreamStatus;

/** `GET /admin/streams` filtrlari — backend faqat shularni qabul qiladi (boshqa parametr — 400). */
export interface StreamsQuery {
  affiliateId?: string;
  status?: StreamView;
  productId?: string;
  /** Sahifa kodi — aniq, 6 belgi (`k7Qm2x`). */
  code?: string;
  page: number;
  limit: number;
}

export interface StreamsPage {
  items: SellerStream[];
  total: number;
  page: number;
  limit: number;
}

export type StreamCounts = Record<'ALL' | StreamView, number>;

/** Lid API kaliti (taklif `GET /admin/sellers/{id}/api-keys`). */
export interface SellerApiKey {
  id: string;
  name: string;
  last4: string;
  createdAt: string;
  revokedAt: string | null;
}

export interface SellerIntegrations {
  keys: SellerApiKey[];
  journal: { streamCode: string | null; at: string | null; postback: number; capi: number; lastError: { at: string; leadId: string | null; attempts: string; status: number | null } | null } | null;
}

export type { FraudAction, FraudRule };
