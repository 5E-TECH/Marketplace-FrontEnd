import type {
  CallStats,
  PhoneNumber,
  PhoneNumberSettingInput,
  ReportNumberCheck,
  ReportNumberState,
  TelephonyAuditEntry,
} from '../model/telephonyTypes';
import { PHONE_NUMBER_SETTING_LIMITS, RECORDING_RETENTION_LIMITS, SPAM_REASON_MAX, SPAM_REASON_MIN } from '../model/telephonyTypes';

/**
 * Telefoniya qoidalari (FE-68) — backend BE-93 bilan bir xil: javob foizi (0,1 gacha pastga yaxlitlangan, backenddan
 * keladi), «chegaradan past» sharti (kunlik tekshiruv `judge`), sozlama chegaralari, raqam ko'rinishi.
 */

/** «52.3%», «60%»; yo'q (mijozgacha yetgan qo'ng'iroq yo'q) — «—». Backend foizni pastga yaxlitlab beradi — qayta yaxlitlanmaydi. */
export function rateText(rate: number | null | undefined): string {
  if (typeof rate !== 'number' || !Number.isFinite(rate)) return '—';
  return `${Number.isInteger(rate) ? String(rate) : rate.toFixed(1)}%`;
}

/**
 * Javob foizi chegaradan past (backend `PhoneNumberCheckService.judge` aynan): mijozgacha yetgan qo'ng'iroq kamida
 * `minCalls` va `answered × 100 < minAnswerPercent × reached`. `minAnswerPercent = 0` — avtomatik belgi o'chiq.
 */
export function isLowAnswer(stats: Pick<CallStats, 'reached' | 'answered'>, check: ReportNumberCheck | null | undefined): boolean {
  if (!check) return false;
  return stats.reached >= check.minCalls && stats.answered * 100 < check.minAnswerPercent * stats.reached;
}

/** Davomiylik bo'laklari: 118 → {minutes: 1, seconds: 58}. */
export function durationParts(seconds: number): { minutes: number; seconds: number } {
  const safe = Math.max(0, Math.round(seconds));
  return { minutes: Math.floor(safe / 60), seconds: safe % 60 };
}

/** Raqam to'plamdagi ko'rinishi: almashtirilgan → spam → chegaradan past (keyingi tekshiruvda spam bo'ladi) → o'chiq → faol. */
export type NumberView = 'replaced' | 'spam' | 'low' | 'inactive' | 'active';

export function numberView(number: PhoneNumber, setting: ReportNumberCheck | null | undefined): NumberView {
  if (number.status === 'REPLACED') return 'replaced';
  if (number.spam) return 'spam';
  if (number.status === 'INACTIVE') return 'inactive';
  if (isLowAnswer(number.stats, setting)) return 'low';
  return 'active';
}

/** Hisobot qatoridagi raqam holati (taklif maydoni): almashtirilgan → olib tashlangan → spam → o'chiq → faol. */
export type ReportNumberView = 'replaced' | 'deleted' | 'spam' | 'inactive' | 'active';

export function reportNumberView(state: ReportNumberState): ReportNumberView {
  if (state.status === 'REPLACED') return 'replaced';
  if (state.deleted) return 'deleted';
  if (state.spam) return 'spam';
  return state.status === 'INACTIVE' ? 'inactive' : 'active';
}

/** Mahalliy 9 raqamdan backend shakli `+998XXXXXXXXX`; to'liq emas — null. */
export function platformNumberOf(local: string): string | null {
  const digits = local.replace(/\D/g, '');
  return /^\d{9}$/.test(digits) ? `+998${digits}` : null;
}

/** Spam sababi: bo'shliqlar kesiladi; bo'sh — yuborilmaydi; 3–300 belgi (backend `UpdatePhoneNumberDto.reason`). */
export function spamReasonError(raw: string): 'short' | 'long' | null {
  const text = raw.trim();
  if (!text) return null;
  if (text.length < SPAM_REASON_MIN) return 'short';
  return text.length > SPAM_REASON_MAX ? 'long' : null;
}

export type SettingDraft = Record<keyof PhoneNumberSettingInput, string>;
export type SettingField = keyof PhoneNumberSettingInput;
export const SETTING_FIELDS: readonly SettingField[] = ['minAnswerPercent', 'windowDays', 'minCalls'];

/** Maydondagi butun son (bo'shliqlar olib tashlanadi); butun emas — null. */
export function intOf(raw: string): number | null {
  const text = raw.replace(/[\s\u00a0\u202f]/g, '');
  return /^\d+$/.test(text) ? Number(text) : null;
}

/**
 * Tekshiruv sozlamasi qoralamasi: har maydon chegarada butun son (backend `@IsInt @Min @Max`). Xato — maydon kaliti →
 * chegara; to'g'ri bo'lsa `value` — yuboriladigan qiymatlar.
 */
export function checkSettingDraft(draft: SettingDraft): { errors: Partial<Record<SettingField, { min: number; max: number }>>; value: PhoneNumberSettingInput | null } {
  const errors: Partial<Record<SettingField, { min: number; max: number }>> = {};
  const value: Partial<PhoneNumberSettingInput> = {};
  for (const field of SETTING_FIELDS) {
    const { min, max } = PHONE_NUMBER_SETTING_LIMITS[field];
    const number = intOf(draft[field]);
    if (number === null || number < min || number > max) errors[field] = { min, max };
    else value[field] = number;
  }
  return { errors, value: Object.keys(errors).length ? null : (value as PhoneNumberSettingInput) };
}

/** O'zgargan maydonlar (oldingi → yangi). */
export function settingChanges(current: PhoneNumberSettingInput, next: PhoneNumberSettingInput): Array<{ field: SettingField; before: number; after: number }> {
  return SETTING_FIELDS.filter((field) => current[field] !== next[field]).map((field) => ({ field, before: current[field], after: next[field] }));
}

/** Saqlash muddati maydoni: 1–3650 butun kun; xato — null. */
export function retentionDaysOf(raw: string): number | null {
  const days = intOf(raw);
  return days !== null && days >= RECORDING_RETENTION_LIMITS.min && days <= RECORDING_RETENTION_LIMITS.max ? days : null;
}

/** Tarix yozuvi turi (sarlavha matni uchun). */
export type AuditKind = 'add' | 'update' | 'delete' | 'settings' | 'spam' | 'replaced' | 'replaceFailed' | 'retention' | 'other';

const AUDIT_KINDS: Record<string, AuditKind> = {
  'telephony.number.add': 'add',
  'telephony.number.update': 'update',
  'telephony.number.delete': 'delete',
  'telephony.number.settings.update': 'settings',
  'telephony.number.spam': 'spam',
  'telephony.number.replaced': 'replaced',
  'telephony.number.replace-failed': 'replaceFailed',
  'call.recording.retention.update': 'retention',
};

export const auditKind = (entry: Pick<TelephonyAuditEntry, 'action'>): AuditKind => AUDIT_KINDS[entry.action] ?? 'other';

const record = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {});
const text = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);
const count = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/** Audit yozuvidagi raqam: admin amalida `meta.after|before.number`, tizim amalida `meta.number`. */
export function auditNumber(entry: TelephonyAuditEntry): string | null {
  const { meta } = entry;
  return text(record(meta.after).number) ?? text(record(meta.before).number) ?? text(meta.number);
}

/**
 * `telephony.number.update` da nima o'zgardi: holat (ACTIVE/INACTIVE), spam qo'yildi yoki olindi; sabab — `meta.reason`.
 */
export function auditUpdateChange(entry: TelephonyAuditEntry): { status: string | null; spam: 'set' | 'cleared' | null; reason: string | null } {
  const before = record(entry.meta.before);
  const after = record(entry.meta.after);
  const status = before.status !== after.status ? text(after.status) : null;
  const spamBefore = Boolean(before.spam);
  const spamAfter = Boolean(after.spam);
  const spam = spamBefore === spamAfter ? null : spamAfter ? 'set' : 'cleared';
  return { status, spam, reason: text(entry.meta.reason) };
}

/** Sozlama yoki muddat o'zgarishi: avvalgi va yangi qiymatlar (`meta.before` / `meta.after`; muddatda — sonlar). */
export function auditSettingChange(entry: TelephonyAuditEntry): Array<{ field: SettingField | 'retentionDays'; before: number | null; after: number | null }> {
  if (auditKind(entry) === 'retention') return [{ field: 'retentionDays', before: count(entry.meta.before), after: count(entry.meta.after) }];
  const before = record(entry.meta.before);
  const after = record(entry.meta.after);
  return SETTING_FIELDS.filter((field) => before[field] !== after[field]).map((field) => ({ field, before: count(before[field]), after: count(after[field]) }));
}
