import { delay, http, type HttpHandler } from 'msw';
import type {
  FraudSettingGroup,
  FraudSettingState,
  FraudSettingUnit,
  FraudSettingValue,
} from '../../features/fraudSettings/model/fraudSettingsTypes';
import { db } from '../db';
import type { MockAccount } from '../fixtures/users';
import { addDays, API, fail, ok, tashkentDate } from '../utils';
import { currentMockUser } from './auth';

/**
 * Sozlamalar → firibgarlik qoidalari (FE-21; backend BE-65 `admin-fraud-settings.controller.ts`,
 * `fraud-settings.service.ts`): `GET` (ADMIN, SUPERADMIN) — 21 kalit (`group, unit, min, max, defaultValue, value,
 * current, scheduled, history`); `PUT {key}` va `POST {key}/cancel` (faqat SUPERADMIN, boshqasi 403).
 * Tekshiruv backenddagidek: noma'lum kalit — 400 «Validation failed (enum string is expected)»; tana —
 * ValidationPipe (`value` butun 0–10000, `effectiveFrom` ISO, `comment` majburiy trim 3–500, ortiqcha maydon 400);
 * kalit chegarasi — `{key} {min}–{max} {birlik} oralig‘ida …`; o'tgan vaqt — 400; shu vaqtga bor — 409; kuchga
 * kirgan yoki topilmagan rejalashtirilganni bekor qilish — 404.
 *
 * Holatlar: `mockFraudSettings` = `slow` | `error` (500) | `missing` (404 — eski backend) | `saveError`
 * (saqlash va bekor qilish 500) | `scheduled` (ertaga 00:00 ga «Hisob boshlanadi» 50 → 60 rejalashtirilgan).
 *
 * Audit (gateway `writeAudit`): `PUT` — `fraud.setting.update` (`meta: before, after, effectiveFrom, comment, ip`),
 * bekor qilish — `fraud.setting.cancel` (`before` — bekor qilingan, `after` — o'sha vaqtda amal qiladigan qiymat).
 */
const BASE = `${API}/admin/settings/fraud`;
const VIEW = ['ADMIN', 'SUPERADMIN'];
/** `FRAUD_SETTING_VALUE_MAX` — DTO dagi umumiy chegara. */
const VALUE_MAX = 10_000;
const PAST_TOLERANCE_MS = 60_000;

interface SettingDef {
  key: string;
  group: FraudSettingGroup;
  unit: FraudSettingUnit;
  min: number;
  max: number;
  defaultValue: number;
}

const def = (key: string, group: FraudSettingGroup, unit: FraudSettingUnit, min: number, max: number, defaultValue: number): SettingDef => ({ key, group, unit, min, max, defaultValue });

/** Backend `FRAUD_SETTINGS` (`apps/lead-service/src/fraud-settings.ts`) — tartibi va chegaralari bir xil. */
export const MOCK_FRAUD_SETTING_DEFS: readonly SettingDef[] = [
  def('quality_min_valid_percent', 'QUALITY', 'PERCENT', 0, 100, 60),
  def('quality_min_confirm_percent', 'QUALITY', 'PERCENT', 0, 100, 25),
  def('quality_min_leads', 'QUALITY', 'COUNT', 1, 10_000, 50),
  def('quality_window_days', 'QUALITY', 'DAYS', 1, 90, 7),
  def('quality_min_sale_percent', 'QUALITY', 'PERCENT', 0, 100, 0),
  def('check_interval_hours', 'QUALITY', 'HOURS', 1, 24, 1),
  def('self_order_lookback_hours', 'SELF_ORDER', 'HOURS', 1, 168, 24),
  def('same_address_min_leads', 'SELF_ORDER', 'COUNT', 2, 100, 3),
  def('same_address_window_days', 'SELF_ORDER', 'DAYS', 1, 90, 7),
  def('same_device_min_leads', 'SELF_ORDER', 'COUNT', 2, 100, 3),
  def('same_device_window_hours', 'SELF_ORDER', 'HOURS', 1, 720, 24),
  def('fee_hold_max_days', 'FEE_HOLD', 'DAYS', 1, 365, 30),
  def('fee_hold_auto_release', 'FEE_HOLD', 'FLAG', 0, 1, 0),
  def('spam_ip_max_leads', 'SPAM_IP', 'COUNT', 1, 1000, 5),
  def('spam_ip_window_minutes', 'SPAM_IP', 'MINUTES', 1, 1440, 10),
  def('spam_device_max_leads', 'SPAM_IP', 'COUNT', 1, 1000, 5),
  def('spam_device_window_minutes', 'SPAM_IP', 'MINUTES', 1, 1440, 10),
  def('blacklist_rejections', 'BLACKLIST', 'COUNT', 1, 20, 2),
  def('fake_confirm_window_days', 'FAKE_CONFIRM', 'DAYS', 1, 90, 30),
  def('fake_confirm_min_orders', 'FAKE_CONFIRM', 'COUNT', 1, 10_000, 20),
  def('fake_confirm_ratio_percent', 'FAKE_CONFIRM', 'PERCENT', 100, 1000, 150),
  def('fake_confirm_min_gap_points', 'FAKE_CONFIRM', 'PERCENT', 0, 100, 10),
];

/** Backend `UNIT_LABEL` — chegara xatosi matnida. */
const UNIT_LABEL: Record<FraudSettingUnit, string> = { PERCENT: '%', COUNT: 'ta', DAYS: 'kun', HOURS: 'soat', MINUTES: 'daqiqa', FLAG: '(0 yoki 1)' };

/** Ekran katalogidagi 9 kalit — FE-21 namunasi (Akmal S. kiritgan); qolganlari — boshlang'ich (migratsiya) qatori. */
const SAMPLE_KEYS = new Set(['quality_min_valid_percent', 'quality_min_confirm_percent', 'quality_min_leads', 'quality_window_days', 'check_interval_hours', 'fee_hold_max_days', 'spam_ip_max_leads', 'spam_ip_window_minutes', 'blacklist_rejections']);

const iso = (date: string, time: string) => new Date(`${date}T${time}:00+05:00`).toISOString();

/** Backend migratsiya qatorlari izohi (lokal DB `lead.fraud_setting` dagi matn aynan). */
const MIGRATION_COMMENT: Record<string, string> = {
  default: 'Boshlang‘ich qiymat — TZ 7-bo‘lim va [taklif] (BE-65 migratsiyasi)',
  spam_device_max_leads: 'Boshlang‘ich qiymat — IP qoidasi bilan bir xil [taklif] (BE-53 migratsiyasi)',
  spam_device_window_minutes: 'Boshlang‘ich qiymat — IP qoidasi bilan bir xil [taklif] (BE-53 migratsiyasi)',
};

interface MockSetting {
  def: SettingDef;
  current: FraudSettingValue | null;
  scheduled: FraudSettingValue[];
  history: FraudSettingValue[];
}

function seedStore(withScheduled: boolean): MockSetting[] {
  const since = iso(addDays(tashkentDate(), -12), '09:02');
  return MOCK_FRAUD_SETTING_DEFS.map((item) => {
    const sample = SAMPLE_KEYS.has(item.key);
    const current: FraudSettingValue = {
      value: item.defaultValue,
      effectiveFrom: since,
      changedBy: sample ? 'user:U-0008' : null,
      changedByName: sample ? 'Akmal Sobirov' : null,
      // Migratsiya qatori — backend matni aynan (ichki belgili; ekran uni ko'rsatmaydi). Qurilma spami kalitlari
      // alohida migratsiyada (BE-53) — izohi boshqa.
      comment: sample ? 'boshlang‘ich qiymatlar kiritildi' : MIGRATION_COMMENT[item.key] ?? MIGRATION_COMMENT.default,
      createdAt: since,
    };
    const scheduled: FraudSettingValue[] = withScheduled && item.key === 'quality_min_leads'
      ? [{ value: 60, effectiveFrom: iso(addDays(tashkentDate(), 1), '00:00'), changedBy: 'user:U-0008', changedByName: 'Akmal Sobirov', comment: 'Pilot ma’lumoti bo‘yicha', createdAt: new Date(Date.now() - 60 * 60_000).toISOString() }]
      : [];
    return { def: item, current, scheduled, history: [] };
  });
}

let stores: { main: MockSetting[]; scheduled: MockSetting[] } | null = null;

export function resetMockFraudSettings(): void {
  stores = null;
}

/** Amaldagi qiymat (`value`) — sotuvchi «Sifat va choralar» chegaralari shundan (FE-46). */
export function mockFraudSettingValue(key: string): number | null {
  const setting = storeOf({}).find((item) => item.def.key === key);
  return setting ? valueOf(setting) : null;
}

const valueOf = (setting: MockSetting) => setting.current?.value ?? setting.def.defaultValue;

function auditSetting(user: MockAccount, action: 'fraud.setting.update' | 'fraud.setting.cancel', key: string, meta: Record<string, unknown>): void {
  db.userAudit.unshift({
    id: `FS-${Date.now().toString(36)}-${db.userAudit.length.toString()}`,
    createdAt: new Date().toISOString(),
    actorId: user.id,
    actorName: user.name,
    action,
    entityType: 'FraudSetting',
    entityId: key,
    meta: { ...meta, ip: '127.0.0.1' },
  });
}

function storeOf(cookies: Record<string, string>): MockSetting[] {
  stores ??= { main: seedStore(false), scheduled: seedStore(true) };
  const store = cookies.mockFraudSettings === 'scheduled' ? stores.scheduled : stores.main;
  // Vaqti kelgan rejalashtirilganlar kuchga kiradi: joriysi tarixga o'tadi (yangisi birinchi, 20 tagacha).
  const now = Date.now();
  for (const setting of store) {
    while (setting.scheduled.length > 0 && Date.parse(setting.scheduled[0].effectiveFrom) <= now) {
      const due = setting.scheduled.shift() as FraudSettingValue;
      if (setting.current) setting.history = [setting.current, ...setting.history].slice(0, 20);
      setting.current = due;
    }
  }
  return store;
}

/** `FraudSettingStateDto`. */
const stateOf = (setting: MockSetting): FraudSettingState => ({
  key: setting.def.key,
  group: setting.def.group,
  unit: setting.def.unit,
  min: setting.def.min,
  max: setting.def.max,
  defaultValue: setting.def.defaultValue,
  value: valueOf(setting),
  current: setting.current,
  scheduled: setting.scheduled,
  history: setting.history,
});

function guard(request: Request, cookies: Record<string, string>, roles: string[]) {
  const user = currentMockUser(request, cookies);
  if (!user) return { denied: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan'), user: null };
  if (!roles.includes(user.role)) return { denied: fail(403, 'FORBIDDEN', 'Bu amal uchun ruxsat yetarli emas'), user: null };
  return { denied: null, user };
}

async function broken(cookies: Record<string, string>, write: boolean) {
  const scenario = cookies.mockFraudSettings;
  if (!write && scenario === 'slow') await delay('infinite');
  if (!write && scenario === 'missing') return fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/admin/settings/fraud');
  if ((!write && scenario === 'error') || (write && scenario === 'saveError')) return fail(500, 'INTERNAL_ERROR', 'Server javob bermadi');
  return null;
}

const readBody = async (request: Request): Promise<Record<string, unknown>> => {
  const body: unknown = await request.json().catch(() => null);
  return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
};

type FieldError = [field: string, message: string];

/** 400 VALIDATION_ERROR — `message` massivi va `details[{field, error}]` (global filtr shakli). */
const invalid = (errors: FieldError[]) => fail(400, 'VALIDATION_ERROR', errors.map(([, text]) => text), undefined, {
  details: errors.map(([field, error]) => ({ field, error })),
});

/** `@IsDateString({ strict: true })`: to'liq ISO 8601 (sana yoki sana-vaqt). */
const isoDate = (value: unknown) => typeof value === 'string'
  && /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.test(value) && !Number.isNaN(Date.parse(value));

/** Izoh: `@Transform(trim) @IsString @MinLength(3) @MaxLength(500)` — xabarlar teskari tartibda (class-validator). */
function commentErrors(raw: unknown): FieldError[] {
  if (typeof raw !== 'string') {
    return [['comment', 'comment must be shorter than or equal to 500 characters'], ['comment', 'comment must be longer than or equal to 3 characters'], ['comment', 'comment must be a string']];
  }
  const text = raw.trim();
  if (text.length < 3) return [['comment', 'comment must be longer than or equal to 3 characters']];
  if (text.length > 500) return [['comment', 'comment must be shorter than or equal to 500 characters']];
  return [];
}

/** `UpdateFraudSettingDto` (whitelist + forbidNonWhitelisted): ortiqcha maydonlar birinchi, keyin value, effectiveFrom, comment. */
function updateErrors(body: Record<string, unknown>): FieldError[] {
  const errors: FieldError[] = Object.keys(body).filter((key) => !['value', 'effectiveFrom', 'comment'].includes(key)).map((key) => [key, `property ${key} should not exist`]);
  const { value } = body;
  const number = typeof value === 'number';
  if (!number || value > VALUE_MAX) errors.push(['value', `value must not be greater than ${String(VALUE_MAX)}`]);
  if (!number || value < 0) errors.push(['value', 'value must not be less than 0']);
  if (!number || !Number.isInteger(value)) errors.push(['value', 'value must be an integer number']);
  if (body.effectiveFrom !== undefined && body.effectiveFrom !== null && !isoDate(body.effectiveFrom)) errors.push(['effectiveFrom', 'effectiveFrom must be a valid ISO 8601 date string']);
  errors.push(...commentErrors(body.comment));
  return errors;
}

/** `CancelFraudSettingDto`: `effectiveFrom` majburiy, izoh majburiy. */
function cancelErrors(body: Record<string, unknown>): FieldError[] {
  const errors: FieldError[] = Object.keys(body).filter((key) => !['effectiveFrom', 'comment'].includes(key)).map((key) => [key, `property ${key} should not exist`]);
  if (!isoDate(body.effectiveFrom)) errors.push(['effectiveFrom', 'effectiveFrom must be a valid ISO 8601 date string']);
  errors.push(...commentErrors(body.comment));
  return errors;
}

/** `ParseEnumPipe(FraudSettingKey)`: noma'lum kalit — 400 (details siz). */
const settingOf = (cookies: Record<string, string>, key: unknown) => storeOf(cookies).find((item) => item.def.key === key) ?? null;
const unknownKey = () => fail(400, 'VALIDATION_ERROR', 'Validation failed (enum string is expected)');

/** Shu vaqtda amal qiladigan qiymat (bekor qilinganlarsiz). */
function valueAt(setting: MockSetting, at: number, without?: FraudSettingValue): number {
  const rows = [...setting.history, ...(setting.current ? [setting.current] : []), ...setting.scheduled]
    .filter((row) => row !== without && Date.parse(row.effectiveFrom) <= at)
    .sort((a, b) => Date.parse(a.effectiveFrom) - Date.parse(b.effectiveFrom));
  return rows.at(-1)?.value ?? setting.def.defaultValue;
}

export const fraudSettingsHandlers: HttpHandler[] = [
  http.get(BASE, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies, VIEW);
    if (denied) return denied;
    const failure = await broken(cookies, false);
    if (failure) return failure;
    return ok(storeOf(cookies).map(stateOf));
  }),

  http.put(`${BASE}/:key`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies, ['SUPERADMIN']);
    if (denied) return denied;
    const setting = settingOf(cookies, params.key);
    if (!setting) return unknownKey();
    const body = await readBody(request);
    const errors = updateErrors(body);
    if (errors.length) return invalid(errors);
    const failure = await broken(cookies, true);
    if (failure) return failure;
    const { key, min, max, unit } = setting.def;
    const value = body.value as number;
    if (value < min || value > max) return invalid([[key, `${key} ${String(min)}–${String(max)} ${UNIT_LABEL[unit]} oralig‘ida butun son bo‘lishi kerak (yuborildi: ${String(value)})`]]);
    const now = Date.now();
    const requested = typeof body.effectiveFrom === 'string' ? Date.parse(body.effectiveFrom) : now;
    if (requested < now - PAST_TOLERANCE_MS) return invalid([['effectiveFrom', 'effectiveFrom o‘tmishda bo‘lmaydi — o‘tgan tekshiruv va choralar o‘zgarmaydi']]);
    const at = Math.max(requested, now);
    if ([setting.current, ...setting.scheduled].some((row) => row && Date.parse(row.effectiveFrom) === at)) return fail(409, 'CONFLICT', 'Shu vaqtga bu sozlama allaqachon kiritilgan');
    const comment = (body.comment as string).trim();
    const entry: FraudSettingValue = {
      value,
      effectiveFrom: new Date(at).toISOString(),
      changedBy: `user:${user.id}`,
      changedByName: user.name,
      comment,
      createdAt: new Date(now).toISOString(),
    };
    const before = valueAt(setting, at);
    if (at <= now) {
      if (setting.current) setting.history = [setting.current, ...setting.history].slice(0, 20);
      setting.current = entry;
    } else {
      setting.scheduled = [...setting.scheduled, entry].sort((a, b) => Date.parse(a.effectiveFrom) - Date.parse(b.effectiveFrom));
    }
    const laterScheduled = setting.scheduled.filter((row) => Date.parse(row.effectiveFrom) > at).map((row) => ({ ...row, changedByName: null }));
    auditSetting(user, 'fraud.setting.update', key, { before, after: value, effectiveFrom: entry.effectiveFrom, comment });
    return ok({ key, before, after: value, effectiveFrom: entry.effectiveFrom, laterScheduled });
  }),

  http.post(`${BASE}/:key/cancel`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies, ['SUPERADMIN']);
    if (denied) return denied;
    const setting = settingOf(cookies, params.key);
    if (!setting) return unknownKey();
    const body = await readBody(request);
    const errors = cancelErrors(body);
    if (errors.length) return invalid(errors);
    const failure = await broken(cookies, true);
    if (failure) return failure;
    const at = Date.parse(body.effectiveFrom as string);
    const index = setting.scheduled.findIndex((row) => Date.parse(row.effectiveFrom) === at);
    if (index < 0 || at <= Date.now()) return fail(404, 'NOT_FOUND', 'Rejalashtirilgan qiymat topilmadi yoki allaqachon kuchga kirgan');
    const removed = setting.scheduled[index];
    const restoredValue = valueAt(setting, at, removed);
    setting.scheduled.splice(index, 1);
    const comment = (body.comment as string).trim();
    auditSetting(user, 'fraud.setting.cancel', setting.def.key, { before: removed.value, after: restoredValue, effectiveFrom: removed.effectiveFrom, comment });
    return ok({ key: setting.def.key, ...removed, changedByName: null, restoredValue });
  }),
];
