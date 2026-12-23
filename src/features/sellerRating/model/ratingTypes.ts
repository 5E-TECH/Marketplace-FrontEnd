import type { SellerMeasure, SellerSanction } from '../../sellerQuality/model/sellerQualityTypes';

/**
 * Sotuvchi sifat reytingi (FE-58, SOT-8; sotuvchi-reyting №88, admin-sifat-reytingi №188).
 * Real backend (BE-83, `libs/common/src/dto/affiliate-measures.dto.ts`): reyting har kuni Toshkent 00:40 da kechagi kun
 * uchun hisoblanadi va `lead.affiliate_quality_daily` ga yoziladi; sotuvchi uni mavjud `GET /affiliate/quality` dan oladi
 * (`rating` — oxirgi kun, `ratingHistory` — oxirgi 30 kun, `rules.salePercent`). Past reyting — firibgarlik markazida
 * hodisa (qoida QUALITY, `affiliate:<id>`): admin uni `GET /admin/fraud/incidents?rule=QUALITY` da ko'radi.
 * Barcha sotuvchilar ro'yxati (`GET /admin/seller-ratings`) — backendda hali yo'q, taklif
 * (docs/api-taklif/fe-58-sifat-reytingi.md).
 */

/** NOT_RATED — davrda lid chegaradan kam («Hisoblanmagan»); LOW — biror ko'rsatkich chegaradan past; OK — me'yorda. */
export type RatingLevel = 'NOT_RATED' | 'OK' | 'LOW';

/** Qaysi ko'rsatkich chegaradan past: yaroqli lid, tasdiq, sotilish (`AffiliateQualityLowReason`). */
export type RatingLowReason = 'VALID' | 'CONFIRM' | 'SALE';

/** Joriy jazo (admin «Sotuvchilar» bilan bir xil ustunlik: BLOCKED > HOLD > WARNING) — faqat admin ro'yxati taklifida. */
export type RatingSanction = 'WARNING' | 'HOLD' | 'BLOCKED';

/**
 * `AffiliateQualityRulesDto`: firibgarlik sozlamasining sifat kalitlari. `salePercent` — `quality_min_sale_percent`;
 * sozlamada 0 bo'lsa `null` (chegara yo'q: sotilish % ko'rinadi, reytingga ta'sir qilmaydi).
 */
export interface RatingRules {
  windowDays: number;
  minLeads: number;
  validPercent: number;
  confirmPercent: number;
  salePercent: number | null;
}

/**
 * `AffiliateQualityDayDto`: bir kunlik reyting. Davr — `[from, to)`: shu kun oxirigacha `rules.windowDays` kun
 * (Toshkent kunlari). Qator bir marta yoziladi va keyin o'zgarmaydi; `rules` — hisob paytidagi chegaralar.
 * Lid ham, yakunlangan buyurtma ham bo'lmagan kunga qator yozilmaydi (tarixda bo'shliq).
 */
export interface RatingDay {
  /** Reyting kuni (Toshkent), `YYYY-MM-DD`. */
  day: string;
  from: string;
  to: string;
  leads: number;
  validLeads: number;
  confirmed: number;
  delivered: number;
  refused: number;
  validRate: number | null;
  confirmRate: number | null;
  /** Yetkazilgan / (yetkazilgan + rad); davrda yakunlangan buyurtma yo'q — `null`. */
  saleRate: number | null;
  quality: RatingLevel;
  lowReasons: RatingLowReason[];
  rules: RatingRules;
  computedAt: string;
}

/**
 * `AffiliateQualityDto` — `GET /affiliate/quality` (faqat AFFILIATE, ID tokendan): jonli ko'rsatkich (hozirgacha oxirgi
 * `rules.windowDays` kun), ogohlantirishlar, jazo, ushlangan haq, oxirgi choralar va kunlik reyting.
 */
export interface SellerQuality {
  from: string;
  to: string;
  rules: RatingRules;
  leads: number;
  validLeads: number;
  confirmed: number;
  validRate: number | null;
  confirmRate: number | null;
  quality: RatingLevel;
  warnings: { total: number; inPeriod: number; lastAt: string | null };
  sanction: SellerSanction | null;
  heldFees: { count: number; amount: number };
  measures: SellerMeasure[];
  measuresTotal: number;
  /** Oxirgi kunlik reyting; hali hisoblanmagan — `null`. */
  rating: RatingDay | null;
  /** Oxirgi 30 kun, yangisi birinchi. */
  ratingHistory: RatingDay[];
}

/**
 * Sotuvchi sahifasi ma'lumoti: `GET /affiliate/quality` javobi va kunlik reyting bormi. Eski backendda (reyting
 * maydonlarisiz) `ratingSupported: false` — reyting «server hali bermaydi», jonli qator baribir ko'rinadi.
 */
export interface SellerRating {
  quality: SellerQuality;
  ratingSupported: boolean;
}

// ── Admin ro'yxati — taklif `GET /admin/seller-ratings` (backendda hali yo'q) ──

/** Taklif qatori: sotuvchi va o'sha kun yozuvi (`AffiliateQualityDayDto` maydonlari), oldingi kun va ketma-ket past kunlar. */
export interface AdminRatingRow extends Omit<RatingDay, 'rules' | 'from' | 'to' | 'computedAt'> {
  affiliateId: string;
  name: string;
  /** Faqat oxirgi 4 raqam (`****2233`), admin «Sotuvchilar» kabi. */
  phoneMasked: string | null;
  /** Shu kun ochilgan yoki yangilangan firibgarlik hodisasi (`affiliate_quality_daily.incident_id`). */
  incidentId: string | null;
  /** Joriy jazo (admin «Sotuvchilar» holati). */
  sanction: RatingSanction | null;
  previous: { validRate: number | null; confirmRate: number | null; saleRate: number | null; quality: RatingLevel } | null;
  lowDays: number;
}

export type AdminRatingCounts = Record<'ALL' | RatingLevel, number>;

export const RATING_SORTS = ['quality', 'leads', 'validRate', 'confirmRate', 'saleRate', 'lowDays'] as const;
export type RatingSort = (typeof RATING_SORTS)[number];

export const RATING_LEVELS: readonly RatingLevel[] = ['OK', 'LOW', 'NOT_RATED'];
export const RATING_SANCTION_FILTERS = ['WARNING', 'HOLD', 'BLOCKED', 'NONE'] as const;
export type RatingSanctionFilter = (typeof RATING_SANCTION_FILTERS)[number];

/** Taklif `GET /admin/seller-ratings` parametrlari (boshqa parametr — 400). */
export interface AdminRatingsQuery {
  day?: string;
  quality?: RatingLevel;
  sanction?: RatingSanctionFilter;
  search?: string;
  sort: RatingSort;
  page: number;
  limit: number;
}

/** Taklif javobi: `day` — ko'rsatilgan kun (berilmasa oxirgi hisoblangani; hech hisoblanmagan — null). */
export interface AdminRatingsPage {
  day: string | null;
  /** Oxirgi hisoblangan kun (kun tanlovi shundan orqaga); hech hisoblanmagan — null. */
  latest: string | null;
  computedAt: string | null;
  /** Amaldagi chegaralar (`AffiliateQualityRulesDto`). */
  rules: RatingRules;
  counts: AdminRatingCounts;
  items: AdminRatingRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// ── Admin: past reyting hodisalari — real `GET /admin/fraud/incidents?rule=QUALITY` ──

/** Kunlik reyting hodisasi dalili (`evidence.source`) — backend `rateDay` shunday yozadi. */
export const RATING_INCIDENT_SOURCE = 'AFFILIATE_DAILY_RATING';

/** Past reyting hodisasi: hodisa holati va dalildagi kun ko'rsatkichlari (ochiq turganda oxirgi past kun bilan yangilanadi). */
export interface RatingIncident {
  id: string;
  affiliateId: string | null;
  /** Mock taklif maydoni; real backend bermaydi — ism `GET /admin/users/{id}` dan. */
  affiliateName: string | null;
  status: 'OPEN' | 'RESOLVED' | 'DISMISSED';
  proposedAction: string | null;
  detectedAt: string;
  closedAt: string | null;
  day: string | null;
  leads: number | null;
  validRate: number | null;
  confirmRate: number | null;
  saleRate: number | null;
  lowReasons: RatingLowReason[];
}

/** Javob yoki «server hali bermaydi» (404 «Cannot GET» — backendda yo'l yo'q). */
export type Maybe<T> = { available: true; data: T } | { available: false };
