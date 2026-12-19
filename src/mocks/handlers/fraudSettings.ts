import { delay, http, type HttpHandler } from 'msw';
import { FRAUD_RULES, fraudRuleOf } from '../../features/fraudSettings/lib/fraudRules';
import type { FraudSettingState, FraudSettingValue } from '../../features/fraudSettings/model/fraudSettingsTypes';
import { db } from '../db';
import type { MockAccount } from '../fixtures/users';
import { addDays, API, fail, ok, tashkentDate } from '../utils';
import { currentMockUser } from './auth';

/**
 * Sozlamalar → firibgarlik qoidalari (FE-21, taklif `docs/api-taklif/fe-21-sozlamalar.md`): BE-27 moliya
 * sozlamalari naqshida — `GET` (ADMIN, SUPERADMIN), `PUT {key}` va `POST {key}/cancel` (faqat SUPERADMIN, ADMIN — 403).
 * Qiymat butun, katalogdagi chegarada (400); o'tgan vaqt — 400; shu vaqtga allaqachon rejalashtirilgan — 409;
 * kuchga kirgan yoki topilmagan rejalashtirilganni bekor qilish — 404.
 *
 * Holatlar: `mockFraudSettings` = `slow` | `error` (500) | `missing` (404 — real backenddagidek) | `saveError`
 * (saqlash va bekor qilish 500) | `scheduled` (ertaga 00:00 ga «Hisob boshlanadi» 50 → 60 rejalashtirilgan).
 *
 * Audit (taklif fe-46 §5, BE-27 naqshi): har `PUT` — `fraud.setting.update`, bekor qilish — `fraud.setting.cancel`
 * (`entityType: FraudSetting`, `entityId` — kalit, `meta` — oldin, keyin, kuchga kirish, izoh); «Audit jurnali» da ko'rinadi.
 */
const BASE = `${API}/admin/settings/fraud`;
const VIEW = ['ADMIN', 'SUPERADMIN'];
const SEED: Record<string, number> = {
  quality_min_valid_percent: 60,
  quality_min_confirm_percent: 25,
  quality_min_leads: 50,
  quality_window_days: 7,
  check_interval_hours: 1,
  fee_hold_max_days: 30,
  spam_ip_max_leads: 5,
  spam_ip_window_minutes: 10,
  blacklist_rejections: 2,
};

const iso = (date: string, time: string) => new Date(`${date}T${time}:00+05:00`).toISOString();

function seedStore(withScheduled: boolean): FraudSettingState[] {
  const since = iso(addDays(tashkentDate(), -12), '09:02');
  return FRAUD_RULES.map((spec) => {
    const current: FraudSettingValue = {
      value: SEED[spec.key],
      effectiveFrom: since,
      changedBy: 'user:U-0008',
      changedByName: 'Akmal Sobirov',
      comment: 'boshlang‘ich qiymatlar kiritildi',
      createdAt: since,
    };
    const scheduled: FraudSettingValue[] = withScheduled && spec.key === 'quality_min_leads'
      ? [{ value: 60, effectiveFrom: iso(addDays(tashkentDate(), 1), '00:00'), changedBy: 'user:U-0008', changedByName: 'Akmal Sobirov', comment: 'Pilot ma’lumoti bo‘yicha', createdAt: new Date(Date.now() - 60 * 60_000).toISOString() }]
      : [];
    return { key: spec.key, current, scheduled, history: [] };
  });
}

let stores: { main: FraudSettingState[]; scheduled: FraudSettingState[] } | null = null;

export function resetMockFraudSettings(): void {
  stores = null;
}

/** Joriy (kuchga kirgan) qiymat — sotuvchi «Sifat va choralar» chegaralari shundan (FE-46). */
export function mockFraudSettingValue(key: string): number | null {
  return storeOf({}).find((item) => item.key === key)?.current?.value ?? null;
}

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

function storeOf(cookies: Record<string, string>): FraudSettingState[] {
  stores ??= { main: seedStore(false), scheduled: seedStore(true) };
  const store = cookies.mockFraudSettings === 'scheduled' ? stores.scheduled : stores.main;
  // Vaqti kelgan rejalashtirilganlar kuchga kiradi: joriysi tarixga o'tadi (yangisi birinchi, 20 tagacha).
  const now = Date.now();
  for (const state of store) {
    while (state.scheduled.length > 0 && Date.parse(state.scheduled[0].effectiveFrom) <= now) {
      const due = state.scheduled.shift() as FraudSettingValue;
      if (state.current) state.history = [state.current, ...state.history].slice(0, 20);
      state.current = due;
    }
  }
  return store;
}

function guard(request: Request, cookies: Record<string, string>, roles: string[]) {
  const user = currentMockUser(request, cookies);
  if (!user) return { denied: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan'), user: null };
  if (!roles.includes(user.role)) return { denied: fail(403, 'FORBIDDEN', 'Sozlamani faqat superadmin o‘zgartiradi'), user: null };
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

const commentOf = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, 500) : null);

export const fraudSettingsHandlers: HttpHandler[] = [
  http.get(BASE, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies, VIEW);
    if (denied) return denied;
    const failure = await broken(cookies, false);
    if (failure) return failure;
    return ok(storeOf(cookies));
  }),

  http.put(`${BASE}/:key`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies, ['SUPERADMIN']);
    if (denied) return denied;
    const failure = await broken(cookies, true);
    if (failure) return failure;
    const spec = fraudRuleOf(String(params.key));
    const state = storeOf(cookies).find((item) => item.key === params.key);
    if (!spec || !state) return fail(404, 'NOT_FOUND', 'Sozlama topilmadi');
    const body = await readBody(request);
    const value = body.value;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < spec.min || value > spec.max) {
      return fail(400, 'VALIDATION_ERROR', `Qiymat ${String(spec.min)} dan ${String(spec.max)} gacha butun son bo‘lsin`);
    }
    const now = Date.now();
    let at = now;
    if (body.effectiveFrom !== undefined) {
      at = typeof body.effectiveFrom === 'string' ? Date.parse(body.effectiveFrom) : Number.NaN;
      if (Number.isNaN(at)) return fail(400, 'VALIDATION_ERROR', 'Kuchga kirish vaqti noto‘g‘ri');
      if (at < now - 60_000) return fail(400, 'VALIDATION_ERROR', 'O‘tgan vaqtga rejalashtirib bo‘lmaydi');
    }
    const entry: FraudSettingValue = {
      value,
      effectiveFrom: new Date(Math.max(at, now)).toISOString(),
      changedBy: `user:${user.id}`,
      changedByName: user.name,
      comment: commentOf(body.comment),
      createdAt: new Date(now).toISOString(),
    };
    const before = state.current?.value ?? null;
    if (at <= now) {
      if (state.current) state.history = [state.current, ...state.history].slice(0, 20);
      state.current = entry;
    } else {
      if (state.scheduled.some((item) => Date.parse(item.effectiveFrom) === at)) return fail(409, 'CONFLICT', 'Shu vaqtga allaqachon kiritilgan');
      state.scheduled = [...state.scheduled, entry].sort((a, b) => Date.parse(a.effectiveFrom) - Date.parse(b.effectiveFrom));
    }
    const laterScheduled = state.scheduled.filter((item) => Date.parse(item.effectiveFrom) > Date.parse(entry.effectiveFrom));
    auditSetting(user, 'fraud.setting.update', state.key, { before, after: value, effectiveFrom: entry.effectiveFrom, comment: entry.comment });
    return ok({ key: state.key, before, after: value, effectiveFrom: entry.effectiveFrom, laterScheduled });
  }),

  http.post(`${BASE}/:key/cancel`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies, ['SUPERADMIN']);
    if (denied) return denied;
    const failure = await broken(cookies, true);
    if (failure) return failure;
    const state = storeOf(cookies).find((item) => item.key === params.key);
    const body = await readBody(request);
    const at = typeof body.effectiveFrom === 'string' ? Date.parse(body.effectiveFrom) : Number.NaN;
    const index = state ? state.scheduled.findIndex((item) => Date.parse(item.effectiveFrom) === at) : -1;
    if (!state || index < 0 || at <= Date.now()) return fail(404, 'NOT_FOUND', 'Rejalashtirilgan qiymat topilmadi yoki allaqachon kuchga kirgan');
    const [removed] = state.scheduled.splice(index, 1);
    auditSetting(user, 'fraud.setting.cancel', state.key, { value: removed.value, effectiveFrom: removed.effectiveFrom, comment: commentOf(body.comment) });
    return ok(removed);
  }),
];
