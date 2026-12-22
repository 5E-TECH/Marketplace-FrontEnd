/**
 * Firibgarlik qoidalari sozlamasi (FE-21, backend BE-65 `lead.fraud_setting`): har kalitning amaldagi qiymati,
 * rejalashtirilganlari va tarixi (BE-27 moliya sozlamalari naqshi). Backend `FraudSettingKey` dagi 22 kalit — hammasi
 * ekran katalogida (`FRAUD_GROUPS`), tartib backenddagidek.
 */
export type FraudSettingKey =
  | 'quality_min_valid_percent'
  | 'quality_min_confirm_percent'
  | 'quality_min_leads'
  | 'quality_window_days'
  | 'quality_min_sale_percent'
  | 'check_interval_hours'
  | 'self_order_lookback_hours'
  | 'same_address_min_leads'
  | 'same_address_window_days'
  | 'same_device_min_leads'
  | 'same_device_window_hours'
  | 'fee_hold_max_days'
  | 'fee_hold_auto_release'
  | 'spam_ip_max_leads'
  | 'spam_ip_window_minutes'
  | 'spam_device_max_leads'
  | 'spam_device_window_minutes'
  | 'blacklist_rejections'
  | 'fake_confirm_window_days'
  | 'fake_confirm_min_orders'
  | 'fake_confirm_ratio_percent'
  | 'fake_confirm_min_gap_points';

/** Bir qiymat: qachondan kuchga kiradi, kim kiritdi (`user:<id>`), ismi, izohi va qachon kiritilgani. */
export interface FraudSettingValue {
  value: number;
  effectiveFrom: string;
  changedBy: string | null;
  changedByName?: string | null;
  comment?: string | null;
  createdAt?: string | null;
}

export type FraudSettingGroup = 'QUALITY' | 'SELF_ORDER' | 'FEE_HOLD' | 'SPAM_IP' | 'BLACKLIST' | 'FAKE_CONFIRM';
export type FraudSettingUnit = 'PERCENT' | 'COUNT' | 'DAYS' | 'HOURS' | 'MINUTES' | 'FLAG';

/**
 * `GET /admin/settings/fraud` elementi (`FraudSettingStateDto`): guruh, birlik, chegara (`min`–`max`), kod sukuti,
 * amaldagi qiymat (`value` — sozlama qatori bo'lmasa sukut), joriy yozuv, rejalashtirilganlar (eng yaqini birinchi),
 * tarix (yangisi birinchi, 20 tagacha).
 */
export interface FraudSettingState {
  key: string;
  group: FraudSettingGroup;
  unit: FraudSettingUnit;
  min: number;
  max: number;
  defaultValue: number;
  value: number;
  current: FraudSettingValue | null;
  scheduled: FraudSettingValue[];
  history: FraudSettingValue[];
}

/**
 * Ekran uchun: `api` — server javob berdi; `code` — 404 (eski backend), qiymatlar kod sukuti, o'zgartirib bo'lmaydi.
 */
export interface FraudSettingsSnapshot {
  source: 'api' | 'code';
  states: FraudSettingState[];
}

/** `PUT /admin/settings/fraud/{key}` tanasi. `effectiveFrom` berilmasa — darhol; `comment` majburiy (trim, 3–500). */
export interface FraudSettingUpdate {
  value: number;
  effectiveFrom?: string;
  comment: string;
}

export interface FraudSettingSetResult {
  key: string;
  before: number | null;
  after: number;
  effectiveFrom: string;
  laterScheduled: FraudSettingValue[];
}

/** Bir nechta qiymatni bir vaqtda saqlash (har kalitga alohida `PUT`, bir xil vaqt va izoh). */
export interface FraudSettingsSave {
  changes: { key: FraudSettingKey; value: number }[];
  effectiveFrom?: string;
  comment: string;
}

/** Rejalashtirilgan guruhni bekor qilish (har kalitga alohida `POST …/cancel`; izoh majburiy, 3–500). */
export interface FraudSettingsCancel {
  keys: FraudSettingKey[];
  effectiveFrom: string;
  comment: string;
}

/** `POST …/{key}/cancel` javobi (`FraudSettingCancelResultDto`): bekor qilingan yozuv va o'sha vaqtda amal qiladigan qiymat. */
export interface FraudSettingCancelResult extends FraudSettingValue {
  key: string;
  restoredValue: number;
}
