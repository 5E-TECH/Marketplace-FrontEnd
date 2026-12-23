import type { DeliveryMode, PriceEvaluation, PricingDelivery, PricingModeRow } from '../../adminProducts/model/adminProductTypes';

/**
 * Sozlamalar ekrani (FE-14, ADM-2): narx kalkulyatori, pul qoidalari, yetkazish va Elchi tarifi, lid qoidalari,
 * qo'ng'iroq vaqti. Manbalar:
 * - `GET/PUT /admin/pricing/policy` (BE-09) — K, M, foizlar, ustama chegarasi, yetkazish rejimi va summasi;
 * - `GET/POST /admin/pricing/elchi-tariffs` (BE-09, NRX-7) — Elchi tarifi kuchga kirish vaqti bilan;
 * - `GET /admin/finance/settings`, `PUT …/{key}`, `POST …/{key}/cancel` (BE-27) — rad to'lovi, minimal yechish;
 * - `GET /admin/audit?entityType=…` (BE-27, ADM-6) — o'zgarishlar tarixi;
 * - BE-25: narx sozlamasini rejalashtirish (`effectiveFrom`, `scheduled`, `…/policy/scheduled/cancel`), ta'sir hisobi
 *   (`…/policy/preview`), kelgusi Elchi tarifini tuzatish va bekor qilish;
 * - BE-48: lid qoidalari va qo'ng'iroq vaqti (`GET /admin/settings/leads`, `PUT …/{key}`, `POST …/{key}/cancel`).
 * BE-27 QA (backend 0f38b17): narx, tarif, moliya va lid sozlamasini yozishda izoh majburiy (3–500 belgi).
 */

/** Bir qiymat (BE-27 `FinanceSettingValueDto` shakli): qachondan kuchga kiradi, kim kiritdi. */
export interface SettingValue {
  value: number;
  effectiveFrom: string;
  changedBy: string | null;
  /** Ism, izoh va kiritilgan vaqt: lid qoidalarida (BE-48) bor; moliya sozlamasida yo'q — tarix audit jurnalidan. */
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

/**
 * BE-27 kalitlari `refusal_fee`, `withdrawal_min`; `markup_affiliate_share` va `withdrawal_dual_approval_above` —
 * backend API sida yo'q (qiymat backend kodida, ekranda faqat o'qish).
 */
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

/** `PolicyScheduledDto` (BE-25): rejalashtirilgan narx sozlamasi — faqat o'zgargan maydonlar. */
export interface PolicyScheduled {
  values: Partial<PolicyValues>;
  effectiveFrom: string;
  changedBy: string | null;
  changedByName?: string | null;
  comment?: string | null;
  createdAt?: string | null;
}

/**
 * `GET /admin/pricing/policy` (global). `scheduled` (BE-25) — ro'yxat (bo'sh bo'lishi mumkin); kelmasa (BE-25 gacha
 * bo'lgan backend) `null` — ekran faqat «Darhol» ni taklif qiladi.
 */
export interface PricingPolicy extends PolicyValues {
  updatedBy: string | null;
  updatedAt: string | null;
  scheduled: PolicyScheduled[] | null;
}

/** `PUT /admin/pricing/policy` tanasi (`GlobalPricePolicyDto`): o'zgargan maydonlar, izoh majburiy (3–500), `effectiveFrom?`. */
export type PolicyUpdate = Partial<PolicyValues> & { comment: string; effectiveFrom?: string };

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

/**
 * `POST /admin/pricing/elchi-tariffs` (`ElchiTariffDto`) va `PUT …/{id}` (`UpdateElchiTariffDto`) tanasi: izoh
 * majburiy (3–500). Ekran `effectiveFrom` ni doim yuboradi (tuzatishda backend talab qiladi).
 */
export interface ElchiTariffInput {
  centerBase: number;
  baseWeightGrams: number;
  perExtraKg: number;
  addressExtra: number;
  effectiveFrom?: string;
  comment: string;
}

/**
 * Lid qoidalari va qo'ng'iroq vaqti (BE-48 `GET /admin/settings/leads`). `*_at`, `*_start`, `*_end` — kun boshidan
 * daqiqa (540 = 09:00); `finished_order_new_lead` — 0/1 (BE-50, 9-qoida); qolgani — nomidagi birlikda (1-qoida:
 * 15 daq → 1 soat → 3 soat, dizayndagidek). `duplicate_window_days`, `rejected_reopen_days`, `no_answer_sms_attempt`
 * backendda hali kalit emas (EQ-04 javobini kutadi) — kod qiymati faqat ko'rish uchun. Qo'shimcha taklif oynasi kaliti
 * yo'q — 12-qoida qo'llanmaydi (ega qarori 2026-11-28). `late_threshold_minutes` — smenaga kechikish chegarasi, daqiqa
 * (BE-88 smena davomati).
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
  | 'finished_order_new_lead'
  | 'duplicate_window_days'
  | 'rejected_reopen_days'
  | 'no_answer_sms_attempt'
  | 'call_window_start'
  | 'call_window_end'
  | 'late_threshold_minutes';

/**
 * `GET /admin/settings/leads` qatori (`LeadRuleSettingStateDto`): amaldagi qiymat — `value` (`current` sozlama qatori
 * bo'lmasa null bo'ladi, masalan `finished_order_new_lead`), chegaralar — `min`/`max`, kod sukuti — `defaultValue`.
 */
export interface LeadSettingState extends SettingState {
  rule: number;
  unit: string;
  min: number;
  max: number;
  defaultValue: number;
  value: number;
}

/**
 * `api` — BE-48 javob berdi (tahrir bor); `code` — endpoint yo'q (404, BE-48 gacha bo'lgan backend): qiymatlar
 * backend kodida, faqat o'qish.
 */
export interface LeadSettingsSnapshot {
  source: 'api' | 'code';
  states: LeadSettingState[];
}

/** `PUT /admin/settings/leads/{key}` (`UpdateLeadRuleSettingDto`): butun son, izoh majburiy (3–500). */
export interface LeadSettingUpdate {
  value: number;
  effectiveFrom?: string;
  comment: string;
}

/** `POST /admin/settings/leads/{key}/cancel` (`CancelLeadRuleSettingDto`): izoh majburiy. */
export interface LeadSettingCancel {
  effectiveFrom: string;
  comment: string;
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

// ── Ta'sir hisobi (BE-25 `POST /admin/pricing/policy/preview`) ──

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
    /** BE-25: ustama chegarasi bilan sahifadagi eng yuqori narx (tavsiya narxdan, BE-09 `maxSalePrice` qoidasi). */
    maxSalePrice?: number;
  };
  /** Tavsiya narxdagi taqsimot va natija. */
  evaluation: Pick<PriceEvaluation, 'split' | 'platformResult70' | 'platformResult100'>;
  modes: PricingModeRow[];
}

/** `null` — endpoint yo'q (404, BE-25 gacha bo'lgan backend): ta'sir jadvali «—» va izoh bilan. */
export type PolicyPreview = { items: PolicyPreviewItem[] } | null;
