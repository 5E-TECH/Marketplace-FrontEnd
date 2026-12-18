import type { AffiliateLead } from '../../affiliate/api/affiliateApi';

/**
 * Sotuvchi «Lidlar va buyurtmalar» (sotuvchi-lidlar, №74). Backend qatori — `AffiliateLeadRowDto` (BE-28
 * `GET /affiliate/leads`); qolgan maydonlar taklif (docs/api-taklif/fe-33-sotuvchi-lidlar.md §2): kelmasa `null`,
 * ekran ishlayveradi.
 */
export type LeadStatus = AffiliateLead['status'];
export type CommissionState = 'PENDING' | 'HOLD' | 'AVAILABLE' | 'REVERSED' | 'NONE';
/** Lid manbasi — backend `LeadSource` qiymatlari: LANDING — sotuvchi sahifasi, API — sotuvchi lid API si (SOT-6). */
export type LeadSource = 'LANDING' | 'API';

/** «Buyurtma» filtri va «Lidlaringiz taqdiri» guruhlari: buyurtmasiz, yo'lda, yetkazildi, rad yoki qaytdi, bekor. */
export const ORDER_GROUPS = ['NONE', 'ACTIVE', 'DELIVERED', 'REFUSED', 'CANCELLED'] as const;
export type OrderGroup = (typeof ORDER_GROUPS)[number];
export const COMMISSION_STATES: readonly CommissionState[] = ['PENDING', 'HOLD', 'AVAILABLE', 'REVERSED', 'NONE'];
export const LEAD_SOURCES: readonly LeadSource[] = ['LANDING', 'API'];
export const LEAD_STATUSES: readonly LeadStatus[] = ['NEW', 'BOOKED', 'CALLBACK', 'CONFIRMED', 'REJECTED', 'INVALID', 'MERGED', 'NO_CONTACT'];

export interface SellerLead {
  id: string;
  createdAt: string;
  streamCode: string;
  subs: readonly [string | null, string | null, string | null, string | null, string | null];
  /** Har doim `****4567` ko'rinishida (parse niqoblaydi); tekshiruvdagi arizada backend faqat `****` beradi (LID-5). */
  phoneLast4: string;
  status: LeadStatus;
  orderStatus: string | null;
  commission: number | null;
  commissionState: CommissionState | null;
  /** Tekshiruvdagi ariza (spam shubhasi): raqam yashirin, L-raqam ko'rsatilmaydi. */
  underReview: boolean;
  // ── Taklif maydonlari (backend hozir bermaydi) ──
  source: LeadSource | null;
  /** Lid holati o'zgargan payt («13.01, 19:58», «hozirgina, 14:38»). */
  statusAt: string | null;
  /** Qayta qo'ng'iroq vaqti («keyingi qo'ng'iroq 15:20»). */
  nextCallAt: string | null;
  /** Urinishlar soni («3 urinish»). */
  attempts: number | null;
  /** Buyurtma holati o'zgargan payt («bugun, 13:42»). */
  orderStatusAt: string | null;
}

/** Ro'yxat so'rovi: `from`, `to`, `page`, `limit`, `streamId`, `status` — backendda; qolgani shu yerda saralanadi. */
export interface SellerLeadsQuery {
  from: string;
  to: string;
  page: number;
  limit: number;
  streamId?: string;
  status?: LeadStatus;
  search?: string;
  order?: OrderGroup;
  commission?: CommissionState;
  source?: LeadSource;
  /**
   * Manbasi kelmagan qatorni sotuvchi sahifasidan deb hisoblash mumkinmi: sotuvchida hech qachon lid API kaliti
   * bo'lmagan bo'lsa — ha (hamma lid sahifadan). Aks holda manba noma'lum va «Manba» filtri ishlatilmaydi.
   */
  landingOnly?: boolean;
}

export interface SellerLeadsPage {
  items: SellerLead[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  /**
   * Qidiruv, buyurtma, pul va manba filtrlari backendda yo'q — davrdagi hamma lid (sahifa va lid holati filtri
   * serverda) 100 tadan olinib, shu yerda saralandi.
   */
  local: boolean;
  /** Mahalliy saralashda davrdagi lidlar 5 000 dan ko'p — natija to'liq emas. */
  truncated: boolean;
}

/** Lid yo'lidagi hodisa (taklif `GET /affiliate/leads/{id}` → `events[]`). */
export interface LeadEvent {
  type: string;
  at: string;
  postback: { event: string; httpStatus: number | null; attempt: number | null; maxAttempts: number | null; ok: boolean } | null;
}

export interface SellerLeadDetail {
  lead: SellerLead;
  productName: string | null;
  salePrice: number | null;
  deliveryFee: number | null;
  /** Balans bo'yicha joriy holat (teskari yozilganda — sotuvchi balansi). */
  balance: number | null;
  events: LeadEvent[];
  /** Taklif endpointi yo'q (404) — tafsilot ro'yxat qatoridan va sahifa ma'lumotidan yig'ildi. */
  fromRow: boolean;
}

/** Sotuvchi sahifasidan ma'lum ma'lumot (backend `AffiliateStreamDto`): mahsulot nomi va mijozga ko'rinadigan narx. */
export interface StreamFacts {
  productName: string | null;
  salePrice: number | null;
}

/** Tekshiruvdagi arizalar xulosasi (banner): qaysi sahifa, qaysi oraliqda nechta. */
export interface ReviewSummary {
  count: number;
  streamCodes: string[];
  from: string;
  to: string;
}
