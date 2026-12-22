/**
 * Sotuvchi «Sifat va choralar» (FE-46) — backend BE-66 / BE-65 (`libs/common/src/dto/affiliate-measures.dto.ts`):
 * `GET /affiliate/measures` (choralar tarixi), `GET /affiliate/measures/overview` (joriy jazo, ushlangan haq, sahifalar
 * sifati, qoidalar). Hammasi faqat sotuvchining o'ziniki (ID tokendan). Eski backendda yo'llar yo'q — `GET` 404 bo'lsa
 * ekran soxta qator ko'rsatmaydi (`available: false`).
 */

/** Sotuvchiga ko'rinadigan chora (`AFFILIATE_VISIBLE_MEASURES`). */
export type SellerMeasureAction = 'WARN' | 'STOP_STREAM' | 'RESUME_STREAM' | 'HOLD_FEE' | 'RELEASE_FEE' | 'BLOCK_AFFILIATE';

/** `AffiliateMeasureDto`: dalil, admin va hodisa ID si yo'q; sabab — admin qarori matni (FE-21 bilan bir xil). */
export interface SellerMeasure {
  id: string;
  action: SellerMeasureAction;
  streamId: string | null;
  streamCode: string | null;
  /** Faqat lidga qo'llangan chorada (haq ushlash, qo'yib yuborish). */
  leadId: string | null;
  reason: string;
  createdAt: string;
}

/** `AffiliateMeasuresPageDto` — yangisi birinchi (`id DESC`). */
export interface SellerMeasuresPage {
  items: SellerMeasure[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Joriy jazo (admin «Sotuvchilar» bilan bir xil): faol ushlash — HOLD; 30 kun ichida ogohlantirish — WARNING. */
export interface SellerSanction {
  kind: 'WARNING' | 'HOLD';
  since: string;
}

/** `AffiliateHeldFeesDto` qatori: faol ushlash (eskisi oldin). Summa — lidning kutilgan haqi (`null` — yozilmagan). */
export interface SellerHeldFee {
  leadId: string;
  streamCode: string | null;
  amount: number | null;
  since: string;
  reason: string;
}

/** `AffiliateHeldFeesDto`: soni va summasi — hammasi, qatorlar — 50 tagacha. */
export interface SellerHeldFees {
  count: number;
  amount: number;
  items: SellerHeldFee[];
}

/** Sahifa sifati: NOT_RATED — lid chegaradan kam, LOW — yaroqli yoki tasdiq chegaradan past, OK. */
export type StreamQuality = 'NOT_RATED' | 'OK' | 'LOW';

/** `AffiliateStreamQualityDto` — `detectQuality` ta'rifi va davri (oxirgi yopilgan sifat hodisasidan keyin). */
export interface SellerStreamQuality {
  streamId: string;
  code: string;
  productId: string;
  status: 'ACTIVE' | 'STOPPED';
  /** To'xtatilgan bo'lsa — kim: admin yoki firibgarlik qarori. */
  stoppedBy: 'ADMIN' | 'FRAUD' | null;
  /** O'lchov boshi: oxirgi `windowDays` yoki oxirgi sifat qaroridan keyin. */
  from: string;
  leads: number;
  validLeads: number;
  confirmed: number;
  validRate: number | null;
  confirmRate: number | null;
  quality: StreamQuality;
  warnedAt: string | null;
}

/** `AffiliateQualityRulesDto` — amaldagi superadmin sozlamasi. */
export interface QualityRules {
  windowDays: number;
  minLeads: number;
  validPercent: number;
  confirmPercent: number;
}

/** `AffiliateMeasuresOverviewDto`. */
export interface SellerOverview {
  sanction: SellerSanction | null;
  heldFees: SellerHeldFees;
  streams: SellerStreamQuality[];
  rules: QualityRules;
}

/**
 * BE-65 `GET /affiliate/quality` (`AffiliateQualityDto`): hamma sahifalar birga, oxirgi `rules.windowDays` kun (hozirgacha) —
 * jonli ko'rsatkich. FE-58 «Reyting» yorlig'ida kunlik reyting yonida «hozir» qatori sifatida.
 */
export interface SellerQualitySummary {
  from: string;
  to: string;
  rules: QualityRules;
  leads: number;
  validLeads: number;
  confirmed: number;
  validRate: number | null;
  confirmRate: number | null;
  quality: StreamQuality;
  warnings: { total: number; inPeriod: number; lastAt: string | null };
  sanction: SellerSanction | null;
  heldFees: { count: number; amount: number };
  measures: SellerMeasure[];
  measuresTotal: number;
}

/** Ekrandagi chegaralar: server qoidalari va haqni ushlash muddati (sotuvchiga berilmaydi — kod qiymati, 30 kun). */
export interface QualityThresholds extends QualityRules {
  feeHoldMaxDays: number;
}

/** «Amalda» · «Bajarildi» (keyingi qadam bilan almashgan) · «Tugadi» — tarixdan hisoblanadi. */
export type SellerMeasureStatus = 'ACTIVE' | 'DONE' | 'ENDED';

/** Jazo zinasi: 0 — chora yo'q, 1 — ogohlantirish (yoki sahifa to'xtatildi), 2 — haq ushlab turilgan, 3 — blok. */
export type SellerStage = 0 | 1 | 2 | 3;

/** Javob yoki «server hali bermaydi» (404 — eski backend). */
export type Maybe<T> = { available: true; data: T } | { available: false };
