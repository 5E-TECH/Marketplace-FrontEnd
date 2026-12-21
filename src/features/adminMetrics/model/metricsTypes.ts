import type { components } from '../../../generated/api-types';

type Schemas = components['schemas'];

/**
 * Boshqaruv paneli va hisobotlar (FE-22; TZ 9-bo'lim, ADM-5). Hamma son serverda hisoblanadi — BE-46
 * `GET /admin/metrics?from&to&groupBy` (lid voronkasi BE-28 ta'riflari bilan, moliya qismi faqat kun kesimida).
 * Brauzer buyurtma yoki lid ro'yxatini sahifalab yig'maydi (FE-22 TC3).
 * Taklif maydonlari — docs/api-taklif/fe-22-dashboard-hisobotlar.md.
 */

export type MetricsGroupBy = Schemas['PlatformMetricsDto']['groupBy'];

/**
 * Kesim qatori (BE-46) + taklif maydonlari (§2): kelmasa ism boshqa ro'yxatdan topiladi, maxraj va «Yo‘lda» — «—».
 */
export type MetricsRow = Schemas['PlatformLeadMetricsRowDto'] & {
  /** Sotuvchi, operator yoki offer nomi («Kamola N.», «Simsiz quloqchinlar»). */
  name?: string | null;
  /** Yo‘lda: tasdiqlangan, hali yakunlanmagan buyurtmalar. */
  inTransit?: number | null;
  /** O‘rtacha chek asosi: yetkazilgan buyurtmalar tovar summasi (yetkazishsiz). */
  goodsTotal?: number | null;
  /** Sotuvchi kesimida: asosiy mahsuloti va sahifalari soni («Simsiz quloqchinlar · 3 sahifa»). */
  productName?: string | null;
  streams?: number | null;
  /** Offer kesimida: sotuv narxi («262 000 so‘m»). */
  price?: number | null;
  /** Sotuvchi kesimida: tekshiruvdagi arizalar (lid emas) — «7 ariza tekshiruvda». */
  inReview?: number | null;
};

export type FinanceRow = Schemas['PlatformFinanceMetricsRowDto'] & {
  /** Taklif: davrda to‘langan pul yechish so‘rovlari soni («3 ta to‘langan so‘rov»). */
  withdrawalsPaid?: number | null;
};

export interface PlatformMetrics {
  from: string;
  to: string;
  groupBy: MetricsGroupBy;
  rows: MetricsRow[];
  totals: MetricsRow;
  /** Moliya qismi — faqat kun kesimida (boshqa kesimda null). */
  finance: { rows: FinanceRow[]; totals: FinanceRow } | null;
  /**
   * Faqat nazoratchi javobida (BE-55 `GET /supervisor/metrics`): jamoasi (`null` — hali biriktirilmagan) va jamoaning
   * hozirgi operatorlari. Admin javobida yo'q (`undefined`).
   */
  team?: SupervisorTeamRef | null;
  operators?: Array<{ id: string; name: string }>;
}

export type SupervisorTeamRef = Schemas['SupervisorTeamRefDto'];

export interface MetricsQuery {
  from: string;
  to: string;
  groupBy: MetricsGroupBy;
}

/** Sotuvchi sahifasi (taklif §3: `GET /admin/metrics/streams?affiliateId`) — sotuvchi qatori ochilganda. */
export interface StreamMetricsRow extends MetricsRow {
  code: string;
  productName?: string | null;
  price?: number | null;
  createdAt?: string | null;
}

/** Offer rad sabablari (taklif §4). */
export interface OfferRefusals {
  validLeads: number;
  finished: number;
  outcomes: { confirmed: number; refused: number; noContact: number; inProgress: number };
  reasons: Array<{ reason: string; count: number }>;
  /** Posilka — mijoz olmadi. */
  notTaken: number;
}

/** Offer viloyatlar kesimi (taklif §5). */
export interface OfferRegionRow {
  regionId: string | null;
  name: string;
  leads: number;
  validLeads: number;
  confirmed: number;
  delivered: number;
  refused: number;
}

/** «Sotuvchilarda N so‘m» (taklif §6: `GET /admin/finance/affiliate-balances`). */
export interface AffiliateBalances {
  held: number;
  heldOrders: number;
  available: number;
  requested: number;
  requestedCount: number;
  /** Elchi o'tkazmasi: kun va holat («kutilmoqda» — `null` `receivedAt`). */
  transferDay: string | null;
  transferReceivedAt: string | null;
  generatedAt: string | null;
}

export type VariantReport = Schemas['VariantReportDto'];
export type VariantReportRow = Schemas['VariantReportRowDto'];

/** Taklif endpointi hali yo'q (404) — blok «API kutilmoqda» holatida. */
export interface Missing {
  missing: true;
}

export const MISSING: Missing = { missing: true };

export const isMissing = (value: unknown): value is Missing =>
  typeof value === 'object' && value !== null && (value as Partial<Missing>).missing === true;
