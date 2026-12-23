import type { DeliveryMode } from '../../adminProducts/model/adminProductTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { groupMoneyDigits } from '../../../shared/lib/money';

/**
 * Sozlamalar katalogi (FE-14, ADM-2): har sozlanadigan qiymatning manbasi, birligi va chegarasi. Chegaralar —
 * backend DTO dan (BE-09 `PricePolicyDto`, BE-27 `UpdateFinanceSettingDto`, BE-48 `lead-rule-settings.ts`); lid
 * qoidalarida API javobidagi `min`/`max` ustun (`usePlatformSettings.limitsOf`). `codeDefault` — backend kodidagi
 * qiymat: API bermasa (kalit backendda yo'q yoki eski backend 404) ekran shuni faqat o'qish uchun ko'rsatadi.
 */
export type SettingSource = 'policy' | 'finance' | 'lead';

/**
 * `sum` — so'm; `percent` — foiz (API da ulush bo'lsa `scale: 100`); `coef` — koeffitsient; `clock` — «09:00»;
 * `mode` — yetkazish rejimi (tarix ro'yxatlari uchun son kodi: `MODE_CODE`); `flag` — o'chirib-yoqish (0/1, BE-50).
 */
export type SettingUnit = 'sum' | 'percent' | 'coef' | 'minutes' | 'hours' | 'days' | 'count' | 'times' | 'clock' | 'mode' | 'flag';

export interface SettingSpec {
  key: string;
  source: SettingSource;
  label: TranslationKey;
  /** Qisqa nom — «Boshlang‘ich qiymatlar: K 70% · M · …» ro'yxatida. */
  short?: TranslationKey;
  unit: SettingUnit;
  min: number;
  max: number;
  /** Maydonda ruxsat etilgan kasr xonalari (ekrandagi qiymatda). */
  decimals: number;
  /** Ekrandagi qiymat = API qiymati × scale (soliq 0.04 → 4%). */
  scale?: number;
  codeDefault: number | null;
}

const MONEY_MAX = 1_000_000_000_000;

const policy = (key: string, label: TranslationKey, unit: SettingUnit, extra: Partial<SettingSpec> = {}): SettingSpec => ({
  key, source: 'policy', label, unit, min: 0, max: MONEY_MAX, decimals: 0, codeDefault: null, ...extra,
});
const finance = (key: string, label: TranslationKey, codeDefault: number, extra: Partial<SettingSpec> = {}): SettingSpec => ({
  key, source: 'finance', label, unit: 'sum', min: 0, max: MONEY_MAX, decimals: 0, codeDefault, ...extra,
});
const lead = (key: string, label: TranslationKey, unit: SettingUnit, min: number, max: number, codeDefault: number): SettingSpec => ({
  key, source: 'lead', label, unit, min, max, decimals: 0, codeDefault,
});

/** «Narx kalkulyatori» (superadmin-sozlama-narx): formula parametrlari — BE-09 global sozlama. */
export const PRICE_SPECS: readonly SettingSpec[] = [
  policy('kSale70', 'pst.k70', 'sum', { decimals: 2, short: 'pst.k70Short' }),
  policy('kSale100', 'pst.k100', 'sum', { decimals: 2, short: 'pst.k100Short' }),
  policy('targetMargin', 'pst.m', 'sum', { short: 'pst.mShort' }),
  policy('affiliateCoef', 'pst.coef', 'coef', { decimals: 3, max: 100, short: 'pst.coefShort' }),
  policy('taxRate', 'pst.tax', 'percent', { decimals: 2, scale: 100, max: 50, short: 'pst.taxShort' }),
  policy('paymentRate', 'pst.payment', 'percent', { decimals: 2, scale: 100, max: 50, short: 'pst.paymentShort' }),
];

/** «Pul qoidalari»: rad to'lovi va minimal yechish — BE-27; ustama chegarasi — BE-09; qolgani — taklif (kodda). */
export const MONEY_SPECS: readonly SettingSpec[] = [
  finance('refusal_fee', 'pst.refusal', 20_000),
  policy('markupCapPercent', 'pst.markupCap', 'percent', { decimals: 2, max: 100 }),
  finance('markup_affiliate_share', 'pst.markupShare', 85, { unit: 'percent', max: 100 }),
  finance('withdrawal_min', 'pst.withdrawMin', 50_000),
  finance('withdrawal_dual_approval_above', 'pst.dualApproval', 5_000_000),
];

/**
 * «Lid qoidalari» (TZ 5-bo'lim): BE-48 kalitlari (`GET /admin/settings/leads`); chegaralar va kod sukuti —
 * `lead-rule-settings.ts` dagidek. `duplicate_window_days`, `rejected_reopen_days`, `no_answer_sms_attempt` backendda
 * hali sozlama emas (EQ-04 javobidan keyin) — kod qiymati faqat ko'rish uchun.
 */
export const LEAD_SPECS: readonly SettingSpec[] = [
  lead('retry_1_minutes', 'pst.lr.retry1', 'minutes', 1, 1_440, 15),
  lead('retry_2_hours', 'pst.lr.retry2', 'hours', 1, 24, 1),
  lead('retry_3_hours', 'pst.lr.retry3', 'hours', 1, 24, 3),
  lead('retry_next_day_at', 'pst.lr.nextDay', 'clock', 0, 1_439, 600),
  lead('max_attempts', 'pst.lr.maxAttempts', 'count', 1, 50, 6),
  lead('contact_window_days', 'pst.lr.contactDays', 'days', 1, 30, 3),
  lead('callback_grace_minutes', 'pst.lr.grace', 'minutes', 1, 240, 15),
  lead('booking_minutes', 'pst.lr.booking', 'minutes', 1, 60, 10),
  lead('max_new_bookings', 'pst.lr.maxBookings', 'count', 1, 50, 5),
  lead('reminder_minutes', 'pst.lr.reminder', 'minutes', 1, 120, 5),
  // 9-qoida (BE-50): avvalgi buyurtmasi yakunlangan bo'lsa yangi ariza yangi lid ochadi — 1; 0 — avvalgisiga qo'shiladi.
  lead('finished_order_new_lead', 'pst.lr.finishedNew', 'flag', 0, 1, 1),
  lead('duplicate_window_days', 'pst.lr.duplicate', 'days', 1, 365, 30),
  lead('rejected_reopen_days', 'pst.lr.reopen', 'days', 1, 90, 3),
  // 13-qoida: backendda hali yo'q — kod qiymati yo'q (taklif; dizayndagi 2-urinish).
  { ...lead('no_answer_sms_attempt', 'pst.lr.sms', 'count', 1, 20, 2), codeDefault: null },
  // Smenaga kechikish chegarasi (BE-88, `rule: 0` — TZ lid qoidalari raqamida yo'q): smena davomati shu qiymat bilan.
  lead('late_threshold_minutes', 'pst.lr.late', 'minutes', 0, 120, 10),
];

/**
 * «Qo‘ng‘iroq vaqti»: faqat 3-qoida (09:00–21:00, kodda `QUEUE_RULES`). Qo'shimcha tovar taklifi uchun alohida
 * vaqt oynasi yo'q — 12-qoida qo'llanmaydi (ega qarori 2026-11-28; backend `UPSELL_WINDOW` bo'sh — qoida o'chiq),
 * shuning uchun u sozlanadigan qiymat ham, tahrir tekshiruvi ham emas.
 */
export const CALL_SPECS: readonly SettingSpec[] = [
  lead('call_window_start', 'pst.ch.callStart', 'clock', 0, 1_439, 540),
  lead('call_window_end', 'pst.ch.callEnd', 'clock', 1, 1_440, 1_260),
];

/**
 * Qo'ng'iroq vaqti kartasining tekshiruvi: tugash boshlanishdan keyin bo'lsin (3-qoida). Boshqa kalitlar (masalan,
 * eski `upsell_window_*`) tekshirilmaydi — qo'shimcha taklif istalgan vaqtda.
 */
export function callWindowErrors(values: Readonly<Record<string, number | undefined>>): { call_window_end?: 'order' } {
  const { call_window_start: start, call_window_end: end } = values;
  return start !== undefined && end !== undefined && end <= start ? { call_window_end: 'order' } : {};
}

/** «Yetkazish ko‘rinishi» (admin-yetkazish): global rejim va ko'rinadigan summa — tarix yozuvlari uchun nomlar. */
export const DELIVERY_SPECS: readonly SettingSpec[] = [
  policy('deliveryMode', 'pst.mode', 'mode', { min: 1, max: 3 }),
  policy('visibleCenter', 'pst.visibleCenter', 'sum'),
  policy('visibleAddress', 'pst.visibleAddress', 'sum'),
];

/** Elchi tarifi qatorlari — tarix va oynadagi «Oldin → Keyin» uchun (tarif o'zi alohida jadvalda, BE-09 NRX-7). */
export const TARIFF_SPECS: readonly SettingSpec[] = [
  policy('centerBase', 'pst.t.center', 'sum'),
  policy('perExtraKg', 'pst.t.perKg', 'sum'),
  policy('addressExtra', 'pst.t.address', 'sum'),
];

export const ALL_SPECS: readonly SettingSpec[] = [...PRICE_SPECS, ...MONEY_SPECS, ...LEAD_SPECS, ...CALL_SPECS, ...DELIVERY_SPECS];

export const specOf = (key: string): SettingSpec | undefined => ALL_SPECS.find((spec) => spec.key === key);

/** Rejim — tarix va o'zgarishlar ro'yxatida son kodi bilan (oldin → keyin bir xil yo'l bilan chiqadi). */
export const MODE_CODE: Record<DeliveryMode, number> = { SEPARATE: 1, PARTIAL: 2, FREE: 3 };
export const MODE_BY_CODE: Record<number, DeliveryMode> = { 1: 'SEPARATE', 2: 'PARTIAL', 3: 'FREE' };
export const MODE_LABEL: Record<DeliveryMode, TranslationKey> = { SEPARATE: 'pst.mode.SEPARATE', PARTIAL: 'pst.mode.PARTIAL', FREE: 'pst.mode.FREE' };

// ── Ko'rinish ──

type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string;

/** Kasr xonalari `max` gacha, oxiridagi nollarsiz: 1.290 → «1.29», 100 → «100». */
const decimalText = (value: number, max: number) => {
  const fixed = value.toFixed(max);
  const text = fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed;
  return text === '-0' ? '0' : text;
};

/** «09:00» — kun boshidan daqiqalar. */
export function clockText(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** «09:00» → 540; noto'g'ri — null. */
export function parseClock(text: string | null | undefined): number | null {
  const match = /^([01]\d|2[0-4]):([0-5]\d)$/.exec((text ?? '').trim());
  if (!match) return null;
  const value = Number(match[1]) * 60 + Number(match[2]);
  return value > 1_440 ? null : value;
}

/** Ekrandagi son (API qiymati × scale): 0.0185 → 1.85. */
export function displayNumber(spec: SettingSpec, value: number): number {
  const scaled = value * (spec.scale ?? 1);
  return Number(scaled.toFixed(Math.max(spec.decimals, 0) + 2));
}

/** Faqat son: «29 688», «1.85», «09:00» (maydon va jadval uchun). */
export function plainValue(spec: SettingSpec, value: number | null): string {
  if (value === null) return '—';
  if (spec.unit === 'clock') return clockText(value);
  if (spec.unit === 'mode') return MODE_BY_CODE[value] ?? '—';
  if (spec.unit === 'flag') return value === 1 ? '1' : '0';
  const shown = displayNumber(spec, value);
  if (spec.unit === 'sum') {
    const [whole, fraction] = decimalText(shown, spec.decimals).split('.');
    return `${groupMoneyDigits(whole.replace('-', ''))}${fraction ? `.${fraction}` : ''}`;
  }
  return decimalText(shown, Math.max(spec.decimals, 2));
}

const UNIT_TEXT: Record<Exclude<SettingUnit, 'clock' | 'coef' | 'percent' | 'mode' | 'flag'>, TranslationKey> = {
  sum: 'pst.unit.sum',
  minutes: 'pst.unit.minutes',
  hours: 'pst.unit.hours',
  days: 'pst.unit.days',
  count: 'pst.unit.count',
  times: 'pst.unit.times',
};

/** Birlik bilan: «29 688 so‘m», «4%», «1.29», «15 daq», «09:00» (oynalar va tarix ro'yxatlarida). */
export function valueText(spec: SettingSpec, value: number | null, t: Translate): string {
  if (value === null) return '—';
  if (spec.unit === 'mode') return MODE_BY_CODE[value] ? t(MODE_LABEL[MODE_BY_CODE[value]]) : '—';
  if (spec.unit === 'flag') return t(value === 1 ? 'pst.flag.on' : 'pst.flag.off');
  const plain = plainValue(spec, value);
  if (spec.unit === 'percent') return `${plain}%`;
  if (spec.unit === 'coef' || spec.unit === 'clock') return plain;
  return `${plain} ${t(UNIT_TEXT[spec.unit])}`;
}

/** Birlik yorlig'i maydon o'ngida («so‘m», «%», «daq»); koeffitsient va vaqtda — yo'q. */
export function unitLabel(spec: SettingSpec, t: Translate): string | null {
  if (spec.unit === 'percent') return '%';
  if (spec.unit === 'coef' || spec.unit === 'clock' || spec.unit === 'mode' || spec.unit === 'flag') return null;
  return t(UNIT_TEXT[spec.unit]);
}

// ── Kiritish ──

export type SettingFieldError = 'empty' | 'number' | 'decimals' | 'range' | 'clock';

/** Maydon matni → API qiymati: bo'shliq va guruhlash olib tashlanadi, vergul — nuqta; foiz → ulush. */
export function parseSettingInput(spec: SettingSpec, raw: string): { value: number; error: null } | { value: null; error: SettingFieldError } {
  const text = raw.trim();
  if (text === '') return { value: null, error: 'empty' };
  if (spec.unit === 'clock') {
    const minutes = parseClock(text);
    return minutes === null || minutes < spec.min || minutes > spec.max ? { value: null, error: 'clock' } : { value: minutes, error: null };
  }
  const normalized = text.replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(normalized)) return { value: null, error: 'number' };
  const fraction = normalized.split('.')[1] ?? '';
  if (fraction.length > spec.decimals) return { value: null, error: 'decimals' };
  const shown = Number(normalized);
  if (shown < spec.min || shown > spec.max) return { value: null, error: 'range' };
  const scale = spec.scale ?? 1;
  // Ulush: 1.85 / 100 = 0.0185 — suzuvchi xato qolmasin (backend 4 xonagacha qabul qiladi).
  const value = scale === 1 ? shown : Number((shown / scale).toFixed(spec.decimals + 2));
  return { value, error: null };
}

/** Tahrir boshidagi maydon matni: so'm — guruhlangan («29 688»), qolgani — oddiy son («1.85», «09:00»). */
export function inputOf(spec: SettingSpec, value: number | null): string {
  if (value === null) return '';
  if (spec.unit === 'clock') return clockText(value);
  const text = decimalText(displayNumber(spec, value), Math.max(spec.decimals, 0));
  if (spec.unit !== 'sum') return text;
  const [whole, fraction] = text.split('.');
  return `${groupMoneyDigits(whole)}${fraction ? `.${fraction}` : ''}`;
}
