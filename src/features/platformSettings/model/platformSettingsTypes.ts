import type { DeliveryMode, PriceEvaluation, PricingDelivery, PricingModeRow } from '../../adminProducts/model/adminProductTypes';

/**
 * Sozlamalar ekrani (FE-14, ADM-2): narx kalkulyatori, pul qoidalari, yetkazish va Elchi tarifi, lid qoidalari,
 * qo'ng'iroq vaqti. Manbalar:
 * - `GET/PUT /admin/pricing/policy` (BE-09) — K, M, foizlar, ustama chegarasi, yetkazish rejimi va summasi;
 * - `GET/POST /admin/pricing/elchi-tariffs` (BE-09, NRX-7) — Elchi tarifi kuchga kirish vaqti bilan;
 * - `GET /admin/finance/settings`, `PUT …/{key}`, `POST …/{key}/cancel` (BE-27) — rad to'lovi, minimal yechish;
 * - `GET /admin/audit?entityType=…` (BE-27, ADM-6) — o'zgarishlar tarixi;
 * - taklif (docs/api-taklif/fe-14-sozlamalar.md) — lid qoidalari va qo'ng'iroq vaqti, narx sozlamasini
 *   rejalashtirish, ta'sir jadvali hisobi.
 */

/** Bir qiymat (BE-27 `FinanceSettingValueDto` shakli): qachondan kuchga kiradi, kim kiritdi. */
export interface SettingValue {
  value: number;
  effectiveFrom: string;
  changedBy: string | null;
  /** Taklif: ism, izoh va kiritilgan vaqt (BE-27 da yo'q — tarix audit jurnalidan olinadi). */
  changedByName?: string | null;
  comment?: string | null;
  createdAt?: string | null;
}

/** `GET …/settings` elementi: joriy, rejalashtirilganlar (eng yaqini birinchi), tarix (yangisi birinchi). */
export interface SettingState {
  key: string;
  current: SettingValue | null;
  scheduled: SettingValue[];
  history: SettingValue[];
}

/** BE-27 kalitlari; `markup_affiliate_share` va `withdrawal_dual_approval_above` — taklif (hozir backend kodida). */
export type FinanceSettingKey = 'refusal_fee' | 'withdrawal_min' | 'markup_affiliate_share' | 'withdrawal_dual_approval_above';

/** `PUT /admin/finance/settings/{key}` tanasi; izoh majburiy (3–500). */
export interface FinanceSettingUpdate {
  value: number;
  effectiveFrom?: string;
  comment: string;
}

export interface FinanceSettingSetResult {
  key: string;
  before: number | null;
  after: number;
  effectiveFrom: string;
}

/** Narx sozlamasining qiymatlari (global daraja — hammasi to'ldirilgan). Foizlar ulush: 0.04 = 4%. */
export interface PolicyValues {
  kSale70: number;
  kSale100: number;
  targetMargin: number;
  taxRate: number;
  paymentRate: number;
  callCenterFee: number;
  affiliateCoef: number;
  adCost: number;
  markupCapPercent: number;
  deliveryMode: DeliveryMode;
  visibleCenter: number;
  visibleAddress: number;
}

export type PolicyKey = keyof PolicyValues;

/** Taklif: rejalashtirilgan narx sozlamasi — faqat o'zgargan maydonlar. */
export interface PolicyScheduled {
  values: Partial<PolicyValues>;
  effectiveFrom: string;
  changedBy: string | null;
  changedByName?: string | null;
  comment?: string | null;
  createdAt?: string | null;
}

/**
 * `GET /admin/pricing/policy` (global). `scheduled` — taklif: backend kelajak vaqtga saqlashni qo'llasa ro'yxat
 * (bo'sh bo'lishi mumkin), qo'llamasa `null` — ekran faqat «Darhol» ni taklif qiladi.
 */
export interface PricingPolicy extends PolicyValues {
  updatedBy: string | null;
  updatedAt: string | null;
  scheduled: PolicyScheduled[] | null;
}

/** `PUT /admin/pricing/policy` tanasi: o'zgargan maydonlar, izoh (3–500, ixtiyoriy), `effectiveFrom` — taklif. */
export type PolicyUpdate = Partial<PolicyValues> & { comment?: string; effectiveFrom?: string };

/** Elchi tarifi qatori (`GET /admin/pricing/elchi-tariffs`, yangisi birinchi). */
export interface ElchiTariffRow {
  id: string;
  centerBase: number;
  baseWeightGrams: number;
  perExtraKg: number;
  addressExtra: number;
  effectiveFrom: string;
  createdBy: string | null;
  createdAt: string | null;
}

/** `POST /admin/pricing/elchi-tariffs` tanasi (`ElchiTariffDto`). */
export interface ElchiTariffInput {
  centerBase: number;
  baseWeightGrams: number;
  perExtraKg: number;
  addressExtra: number;
  effectiveFrom?: string;
  comment?: string;
}

/**
 * Lid qoidalari va qo'ng'iroq vaqti (taklif `GET /admin/settings/leads`). `*_at`, `*_start`, `*_end` — kun boshidan
 * daqiqa (540 = 09:00); qolgani — nomidagi birlikda (1-qoida: 15 daq → 1 soat → 3 soat, dizayndagidek).
 * Qo'shimcha taklif oynasi kaliti yo'q — 12-qoida qo'llanmaydi (ega qarori 2026-11-28).
 */
export type LeadSettingKey =
  | 'retry_1_minutes'
  | 'retry_2_hours'
  | 'retry_3_hours'
  | 'retry_next_day_at'
  | 'max_attempts'
  | 'contact_window_days'
  | 'callback_grace_minutes'
  | 'booking_minutes'
  | 'max_new_bookings'
  | 'reminder_minutes'
  | 'duplicate_window_days'
  | 'rejected_reopen_days'
  | 'no_answer_sms_attempt'
  | 'call_window_start'
  | 'call_window_end';

/** `api` — taklif endpointi javob berdi; `code` — 404 (hozirgi backend): qiymatlar kodda, faqat o'qish. */
export interface LeadSettingsSnapshot {
  source: 'api' | 'code';
  states: SettingState[];
}

/** Audit yozuvi (`GET /admin/audit`, BE-27): kim, qachon, nima — `meta` da oldin, keyin, kuchga kirish, izoh. */
export interface SettingsAuditRecord {
  id: string;
  createdAt: string;
  actorId: string | null;
  actorName: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  meta: Record<string, unknown>;
}

// ── Ta'sir hisobi (taklif `POST /admin/pricing/policy/preview`) ──

/** Bitta namuna: optovik narxi; haq berilmasa — tavsiya (reklama × koeffitsient), og'irlik berilmasa — 3 kg. */
export interface PolicyPreviewSample {
  basePrice: number;
  affiliateFee?: number;
  weightGrams?: number;
  deliveryMode?: DeliveryMode;
}

export interface PolicyPreviewInput {
  /** Tahrirdagi qiymatlar — global ustiga (saqlanmaydi). Bo'sh — joriy sozlama. */
  params?: Partial<PolicyValues>;
  samples: PolicyPreviewSample[];
}

export interface PolicyPreviewItem {
  basePrice: number;
  affiliateFee: number;
  weightGrams: number;
  deliveryMode: DeliveryMode;
  calculation: {
    recommended: number;
    recommendedBase: number;
    breakevenBase: number;
    hardFloorBase: number;
    platformSharePercent: number;
    delivery: PricingDelivery;
    /** Taklif: ustama chegarasi bilan sahifadagi eng yuqori narx (tavsiya narxdan, BE-09 `maxSalePrice` qoidasi). */
    maxSalePrice?: number;
  };
  /** Tavsiya narxdagi taqsimot va natija. */
  evaluation: Pick<PriceEvaluation, 'split' | 'platformResult70' | 'platformResult100'>;
  modes: PricingModeRow[];
}

/** `null` — endpoint hali yo'q (404): ta'sir jadvali «—» va taklif izohi bilan. */
export type PolicyPreview = { items: PolicyPreviewItem[] } | null;
