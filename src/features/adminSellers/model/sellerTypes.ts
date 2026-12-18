import type { FraudAction, FraudRule } from '../../adminFraud/model/fraudTypes';
import type { SellerStatus } from '../../staff/model/staffTypes';

export type { SellerStatus };

/**
 * Admin «Sotuvchilar» bo'limi (FE-35; admin-sotuvchilar №150, admin-sotuvchi-karta №151, «Sahifalar» №153). Ma'lumot
 * ikki manbadan: taklif `GET /admin/sellers*` va `GET /admin/streams` (docs/api-taklif/fe-35-admin-sotuvchilar.md) yoki —
 * server hali bermasa (404) — mavjud endpointlardan yig'iladi: `/admin/users`, `/admin/metrics` (BE-46),
 * `/admin/finance/self-employed` (FE-20), `/admin/fraud/actions` (FE-21).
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
  /** Qaysi lahzaga (ISO). */
  at: string | null;
}

export interface SellerSelfEmployed {
  status: SelfEmployedState;
  applicationId: string | null;
  submittedAt: string | null;
}

export interface SellerRow {
  id: string;
  name: string;
  /** Serverdan kelgan raqam — ekranda faqat `maskSellerPhone` orqali. */
  phone: string;
  status: SellerStatus;
  statusSince: string | null;
  /** Sahifalar soni va to'xtatilgani — taklif; `null` — server bermaydi. */
  streams: number | null;
  stoppedStreams: number | null;
  offerVersion: string | null;
  /** `null` — JShShIR ma'lumoti olinmadi. */
  selfEmployed: SellerSelfEmployed | null;
  /** `null` — davrda statistika qatori yo'q (lid ham, klik ham yo'q). */
  stats: SellerStats | null;
  balance: SellerBalance | null;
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
  counts: SellerCounts;
  /** JShShIR filtri bo'yicha: tasdiqlanmaganlar tarkibi (dizayn: «kiritilmagan 24 · tekshiruvda 4 · rad etilgan 1»). */
  notVerified: { NONE: number; PENDING: number; REJECTED: number } | null;
  /** `server` — taklif `GET /admin/sellers`; `composed` — mavjud endpointlardan yig'ilgan (balans va sahifalar yo'q). */
  source: 'server' | 'composed';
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
  block: { at: string; by: string | null; reason: string | null } | null;
  selfEmployed: (SellerSelfEmployed & { pinflLast4: string | null; activity: string | null; checkedAt: string | null }) | null;
  balance: SellerBalance;
  /** Taklif: profil va hujjatlar. `undefined` — server bermaydi. */
  offer?: { version: string; acceptedAt: string } | null;
  payoutCard?: { mask: string; system: string | null; addedAt: string | null } | null;
  phoneVerifiedAt?: string | null;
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

/** Sahifa (oqim) — taklif `GET /admin/streams`. */
export interface SellerStream {
  id: string;
  code: string;
  link: string | null;
  affiliateId: string;
  affiliateName: string;
  productId: string;
  productName: string;
  salePrice: number;
  /** Ustama: tasdiqlangan narxdan farq (so'm); 0 — tasdiqlangan narx. */
  markup: number;
  status: StreamStatus;
  stop: { at: string; by: string | null; reason: string | null; kind: 'ADMIN' | 'BLOCK' | 'FRAUD' } | null;
  /** Offer qoldig'i 0 — landing buyurtma qabul qilmaydi. */
  outOfStock: boolean;
  integrations: { postback: boolean; metaPixel: boolean; capi: boolean; tiktokPixel: boolean };
  clicks: number;
  leads: number;
  sales: number;
  createdAt: string;
}

export type StreamView = 'ACTIVE' | 'STOPPED' | 'NO_STOCK';

export interface StreamsQuery {
  from: string;
  to: string;
  affiliateId?: string;
  status?: StreamView;
  productId?: string;
  search?: string;
  page: number;
  limit: number;
}

export interface StreamsPage {
  items: SellerStream[];
  total: number;
  page: number;
  limit: number;
  counts: Record<'ALL' | StreamView, number>;
}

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
