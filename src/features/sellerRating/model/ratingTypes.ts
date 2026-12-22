/**
 * Sotuvchi sifat reytingi (FE-58, SOT-8; sotuvchi-reyting №88, admin-sifat-reytingi №188) — taklif API
 * (backend BE-83 hali yo'q; docs/api-taklif/fe-58-sifat-reytingi.md):
 * `GET /affiliate/quality/rating?days=` (sotuvchi — o'z reytingi va tarixi), `GET /admin/seller-ratings` (admin ro'yxati).
 * Reyting har kuni bir marta (Toshkent kuni yopilgandan keyin) hisoblanadi: oxirgi `windowDays` kun, hamma sahifalar
 * birga — yaroqli lid %, tasdiq % (firibgarlik qoidasi, BE-65 bilan bir ta'rif) va sotilish % (SOT-8).
 * Ta'sir (ogohlantirish, ushlangan haq, to'xtatilgan sahifa) — mavjud BE-66 choralaridan (`sellerQuality`).
 */

/** NOT_RATED — davrda lid chegaradan kam; LOW — biror ko'rsatkich chegaradan past; OK — me'yorda (BE-65 `quality` bilan bir xil nomlar). */
export type RatingLevel = 'NOT_RATED' | 'OK' | 'LOW';

/** Qaysi ko'rsatkich chegaradan past: yaroqli lid, tasdiq, sotilish. */
export type RatingLowReason = 'VALID' | 'CONFIRM' | 'SALE';

/** Hisob paytidagi jazo (admin «Sotuvchilar» holati bilan bir xil ustunlik: BLOCKED > HOLD > WARNING). */
export type RatingSanction = 'WARNING' | 'HOLD' | 'BLOCKED';

/** Chegaralar: firibgarlik sozlamasi (BE-65 `quality_*`) va sotilish chegarasi (taklif kaliti `quality_min_sale_percent`). */
export interface RatingRules {
  windowDays: number;
  minLeads: number;
  validPercent: number;
  confirmPercent: number;
  salePercent: number;
  /** Sotilish foizi shuncha yakunlangan (yetkazilgan + qaytgan) buyurtmadan boshlab baholanadi. */
  minSaleOrders: number;
  /** Kunlik hisob vaqti, Toshkent («01:00»). */
  calcTime: string;
}

/** Bir kunlik reyting: `date` kuni yopilgandagi oxirgi `windowDays` kun (`from`…`date`, ikkalasi ham kiradi). */
export interface RatingDay {
  date: string;
  from: string;
  computedAt: string;
  leads: number;
  validLeads: number;
  confirmed: number;
  delivered: number;
  refused: number;
  validRate: number | null;
  confirmRate: number | null;
  saleRate: number | null;
  level: RatingLevel;
  lowReasons: RatingLowReason[];
  sanction: RatingSanction | null;
  /** Shu kun hisobida ishlatilgan chegaralar (keyin o'zgarsa ham shu kun o'zgarmaydi). */
  rules: RatingRules;
}

/** `GET /affiliate/quality/rating` javobi: amaldagi chegaralar, oxirgi hisoblangan kun va tarix (yangisi birinchi). */
export interface SellerRating {
  rules: RatingRules;
  latest: RatingDay | null;
  days: RatingDay[];
  nextCalcAt: string;
}

/** Admin ro'yxati qatori: sotuvchi, shu kun reytingi, oldingi kun va ketma-ket past kunlar. */
export interface AdminRatingRow extends Omit<RatingDay, 'rules' | 'from' | 'computedAt'> {
  affiliateId: string;
  name: string;
  /** Faqat oxirgi 4 raqam (`****2233`), admin «Sotuvchilar» kabi. */
  phoneMasked: string | null;
  previous: { validRate: number | null; confirmRate: number | null; saleRate: number | null; level: RatingLevel } | null;
  lowDays: number;
}

export type AdminRatingCounts = Record<'ALL' | RatingLevel, number>;

export const RATING_SORTS = ['level', 'leads', 'validRate', 'confirmRate', 'saleRate', 'lowDays'] as const;
export type RatingSort = (typeof RATING_SORTS)[number];

export const RATING_LEVELS: readonly RatingLevel[] = ['OK', 'LOW', 'NOT_RATED'];
export const RATING_SANCTION_FILTERS = ['WARNING', 'HOLD', 'BLOCKED', 'NONE'] as const;
export type RatingSanctionFilter = (typeof RATING_SANCTION_FILTERS)[number];

/** `GET /admin/seller-ratings` parametrlari (boshqa parametr — 400). */
export interface AdminRatingsQuery {
  date?: string;
  level?: RatingLevel;
  sanction?: RatingSanctionFilter;
  search?: string;
  sort: RatingSort;
  page: number;
  limit: number;
}

/** `GET /admin/seller-ratings` javobi: `date` — ko'rsatilgan kun (berilmasa oxirgi hisoblangani; hech hisoblanmagan — null). */
export interface AdminRatingsPage {
  date: string | null;
  /** Oxirgi hisoblangan kun (kun tanlovi shundan orqaga); hech hisoblanmagan — null. */
  latest: string | null;
  computedAt: string | null;
  nextCalcAt: string;
  rules: RatingRules;
  counts: AdminRatingCounts;
  items: AdminRatingRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Javob yoki «server hali bermaydi» (404 «Cannot GET» — backendda yo'l yo'q). */
export type Maybe<T> = { available: true; data: T } | { available: false };
