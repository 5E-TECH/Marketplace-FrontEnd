/**
 * Firibgarlik qoidalari sozlamasi (FE-21; taklif `docs/api-taklif/fe-21-sozlamalar.md`). Backendda chegaralar kodda
 * (`FRAUD_RULES`, `LEAD_RULES`, cron `EVERY_HOUR`) — o'qish va saqlash API si yo'q. Shakl BE-27 moliya
 * sozlamalaridek: har kalitning joriy qiymati, rejalashtirilganlari va tarixi.
 */
export type FraudSettingKey =
  | 'quality_min_valid_percent'
  | 'quality_min_confirm_percent'
  | 'quality_min_leads'
  | 'quality_window_days'
  | 'check_interval_hours'
  | 'fee_hold_max_days'
  | 'spam_ip_max_leads'
  | 'spam_ip_window_minutes'
  | 'blacklist_rejections';

/** Bir qiymat: qachondan kuchga kiradi, kim kiritdi (`user:<id>`), ismi, izohi va qachon kiritilgani. */
export interface FraudSettingValue {
  value: number;
  effectiveFrom: string;
  changedBy: string | null;
  changedByName?: string | null;
  comment?: string | null;
  createdAt?: string | null;
}

/** `GET /admin/settings/fraud` elementi: joriy, rejalashtirilganlar (eng yaqini birinchi), tarix (yangisi birinchi). */
export interface FraudSettingState {
  key: string;
  current: FraudSettingValue | null;
  scheduled: FraudSettingValue[];
  history: FraudSettingValue[];
}

/**
 * Ekran uchun: `api` — taklif endpointi javob berdi; `code` — 404 (endpoint hali yo'q), qiymatlar backend kodidagi
 * standartlar, o'zgartirib bo'lmaydi.
 */
export interface FraudSettingsSnapshot {
  source: 'api' | 'code';
  states: FraudSettingState[];
}

/** `PUT /admin/settings/fraud/{key}` tanasi. `effectiveFrom` berilmasa — darhol. */
export interface FraudSettingUpdate {
  value: number;
  effectiveFrom?: string;
  comment?: string;
}

export interface FraudSettingSetResult {
  key: string;
  before: number | null;
  after: number;
  effectiveFrom: string;
  laterScheduled: FraudSettingValue[];
}

/** Bir nechta qiymatni bir vaqtda saqlash (har kalitga alohida `PUT`). */
export interface FraudSettingsSave {
  changes: { key: FraudSettingKey; value: number }[];
  effectiveFrom?: string;
  comment?: string;
}

/** Rejalashtirilgan guruhni bekor qilish (har kalitga alohida `POST …/cancel`). */
export interface FraudSettingsCancel {
  keys: FraudSettingKey[];
  effectiveFrom: string;
  comment?: string;
}
