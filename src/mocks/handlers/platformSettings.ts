import { delay, http, HttpResponse, type HttpHandler } from 'msw';
import { db } from '../db';
import { calculatePrice, deliveryView, evaluatePrice, maxSalePriceFor, modesView, recommendedAffiliateFee, type ElchiTariff, type PricingParams } from '../pricingCalculator';
import { applyDueSettings, LIVE_POLICY, LIVE_TARIFF, noteMockClock, SEED_ACTOR, SEED_AT, SEED_COMMENT, settingsState, type MockScheduledPolicy, type MockTariffRow } from '../settingsStore';
import { API, fail, ok } from '../utils';
import { currentMockUser } from './auth';

/**
 * Sozlamalar ekrani (FE-14, ADM-2) — backend b0e9ab7 dagidek:
 * - narx sozlamasi (BE-09, BE-25): `GET/PUT /admin/pricing/policy` (`effectiveFrom` — rejalashtirish, `scheduled[]`),
 *   `POST …/policy/scheduled/cancel` (204), `POST …/policy/preview`;
 * - Elchi tarifi: `GET/POST /admin/pricing/elchi-tariffs`, `PUT …/{id}` (204), `POST …/{id}/cancel` (204);
 * - moliya sozlamalari (BE-27): `GET /admin/finance/settings`, `PUT …/{key}`, `POST …/{key}/cancel` — faqat
 *   `refusal_fee` va `withdrawal_min`;
 * - lid qoidalari (BE-48, BE-50): `GET /admin/settings/leads`, `PUT …/{key}`, `POST …/{key}/cancel` — 13 kalit;
 * - audit (`GET /admin/audit`).
 * Izoh (`comment`, 3–500, bo'shliqlar kesiladi) hamma yozishda majburiy; faqat kelgusi tarifni bekor qilishda ixtiyoriy.
 * Gateway `ValidationPipe` (`whitelist` + `forbidNonWhitelisted`) xatolari — `message` massiv va `details[]`.
 *
 * Cookie'lar:
 * - `mockNow` — server soati (ISO; e2e `page.clock` bilan bir xil vaqt): kuchga kirish va audit vaqti shundan;
 * - `mockSettingsApi=old` — eski backend (be908a7, prod hozir shu): lid qoidalari, rejalashtirish, ta'sir hisobi va
 *   kelgusi tarifni tuzatish yo'llari 404, `scheduled` yo'q, `effectiveFrom` — «should not exist»;
 * - `mockSettings` = `error` (o'qish 500) | `slow` (o'qish tugamaydi) | `saveError` (yozish 500).
 */
const POLICY = `${API}/admin/pricing/policy`;
const TARIFFS = `${API}/admin/pricing/elchi-tariffs`;
const FINANCE = `${API}/admin/finance/settings`;
const LEADS = `${API}/admin/settings/leads`;

type Cookies = Record<string, string>;
type PolicyValues = PricingParams;
type PolicyKey = keyof PolicyValues;

const POLICY_NUMBER_KEYS = ['kSale70', 'kSale100', 'targetMargin', 'taxRate', 'paymentRate', 'callCenterFee', 'affiliateCoef', 'adCost', 'markupCapPercent', 'visibleCenter', 'visibleAddress'] as const;
const POLICY_KEYS: readonly string[] = [...POLICY_NUMBER_KEYS, 'deliveryMode'];
const TARIFF_FIELDS = ['centerBase', 'baseWeightGrams', 'perExtraKg', 'addressExtra'] as const;
/** `libs/common/src/database/money.transformer.ts`. */
const MAX_MONEY = 999_999_999_999;
/** «Hozir» deb yuborilgan vaqt bir necha soniya orqada bo'lishi mumkin (backend `PAST_TOLERANCE_MS`). */
const PAST_TOLERANCE_MS = 60_000;

interface MockValue {
  value: number;
  effectiveFrom: string;
  changedBy: string | null;
}

interface MockSettingState {
  key: string;
  current: MockValue | null;
  scheduled: MockValue[];
  history: MockValue[];
}

/** Lid qoidasi qatori (`lead.lead_rule_setting`): bekor qilingani ro'yxatdan chiqadi. */
interface LeadRow {
  key: string;
  value: number;
  effectiveFrom: number;
  changedBy: string | null;
  changedByName: string | null;
  comment: string | null;
  createdAt: string;
}

interface MockSettingsAudit {
  id: string;
  createdAt: string;
  actorId: string;
  actorName: string;
  action: string;
  entityType: 'FinanceSetting' | 'ElchiTariff' | 'LeadSetting';
  entityId: string;
  meta: Record<string, unknown>;
}

/** BE-27 `FinanceSettingKey`: faqat ikki kalit (boshqasi — `ParseEnumPipe` 400). */
const FINANCE_SEED: Record<string, number> = { refusal_fee: 20_000, withdrawal_min: 50_000 };

/** `apps/lead-service/src/lead-rule-settings.ts` `LEAD_RULE_SETTINGS` — tartib, qoida, birlik, chegara va kod sukuti. */
const LEAD_DEFS = [
  { key: 'retry_1_minutes', rule: 1, unit: 'MINUTES', min: 1, max: 1440, defaultValue: 15 },
  { key: 'retry_2_hours', rule: 1, unit: 'HOURS', min: 1, max: 24, defaultValue: 1 },
  { key: 'retry_3_hours', rule: 1, unit: 'HOURS', min: 1, max: 24, defaultValue: 3 },
  { key: 'retry_next_day_at', rule: 1, unit: 'MINUTE_OF_DAY', min: 0, max: 1439, defaultValue: 600 },
  { key: 'max_attempts', rule: 2, unit: 'COUNT', min: 1, max: 50, defaultValue: 6 },
  { key: 'contact_window_days', rule: 2, unit: 'DAYS', min: 1, max: 30, defaultValue: 3 },
  { key: 'call_window_start', rule: 3, unit: 'MINUTE_OF_DAY', min: 0, max: 1439, defaultValue: 540 },
  { key: 'call_window_end', rule: 3, unit: 'MINUTE_OF_DAY', min: 1, max: 1440, defaultValue: 1260 },
  { key: 'callback_grace_minutes', rule: 4, unit: 'MINUTES', min: 1, max: 240, defaultValue: 15 },
  { key: 'booking_minutes', rule: 5, unit: 'MINUTES', min: 1, max: 60, defaultValue: 10 },
  { key: 'max_new_bookings', rule: 6, unit: 'COUNT', min: 1, max: 50, defaultValue: 5 },
  { key: 'reminder_minutes', rule: 8, unit: 'MINUTES', min: 1, max: 120, defaultValue: 5 },
  { key: 'finished_order_new_lead', rule: 9, unit: 'FLAG', min: 0, max: 1, defaultValue: 1 },
  // BE-88 (OPR-9): smena kechikish chegarasi — navbat qoidasi emas (`rule: 0`); migratsiya qator yozmaydi (kod sukuti 10).
  { key: 'late_threshold_minutes', rule: 0, unit: 'MINUTES', min: 0, max: 120, defaultValue: 10 },
] as const;
type LeadDef = (typeof LEAD_DEFS)[number];
const LEAD_UNIT_LABEL: Record<LeadDef['unit'], string> = {
  MINUTES: 'daqiqa', HOURS: 'soat', DAYS: 'kun', COUNT: 'ta', MINUTE_OF_DAY: 'kun boshidan daqiqa', FLAG: '(0 — o‘chiq, 1 — yoqiq)',
};
/**
 * Migratsiya boshlang'ich qiymatlarni yozgan (kim — null, audit yo'q); 9-qoida kaliti va smena kechikish chegarasi —
 * yozilmagan (`current` null, qiymat — kod sukuti).
 */
const UNSEEDED_LEAD_KEYS: readonly string[] = ['finished_order_new_lead', 'late_threshold_minutes'];
const LEAD_MIGRATION_COMMENT = 'Boshlang‘ich qiymat (migratsiya)';
const LEAD_VALUE_MAX = 1440;

interface Store {
  finance: MockSettingState[];
  leads: LeadRow[];
  audit: MockSettingsAudit[];
}

const tariffSnapshot = (row: MockTariffRow) => ({
  id: row.id, centerBase: row.centerBase, baseWeightGrams: row.baseWeightGrams, perExtraKg: row.perExtraKg, addressExtra: row.addressExtra, effectiveFrom: row.effectiveFrom,
});

function seedStore(): Store {
  const tariff = settingsState.tariffs[0];
  return {
    finance: Object.entries(FINANCE_SEED).map(([key, value]) => ({ key, current: { value, effectiveFrom: SEED_AT, changedBy: `user:${SEED_ACTOR.id}` }, scheduled: [], history: [] })),
    leads: LEAD_DEFS.filter((def) => !UNSEEDED_LEAD_KEYS.includes(def.key)).map((def) => ({
      key: def.key, value: def.defaultValue, effectiveFrom: Date.parse(SEED_AT), changedBy: null, changedByName: null, comment: LEAD_MIGRATION_COMMENT, createdAt: SEED_AT,
    })),
    audit: [
      ...Object.entries(FINANCE_SEED).map(([key, value]): MockSettingsAudit => ({
        id: `A-S-${key}`, createdAt: SEED_AT, actorId: SEED_ACTOR.id, actorName: SEED_ACTOR.name, action: 'finance.setting.update', entityType: 'FinanceSetting', entityId: key,
        meta: { before: null, after: value, effectiveFrom: SEED_AT, comment: SEED_COMMENT },
      })),
      {
        id: `A-T-${tariff.id}`, createdAt: tariff.createdAt, actorId: SEED_ACTOR.id, actorName: SEED_ACTOR.name, action: 'pricing.elchi-tariff.add', entityType: 'ElchiTariff', entityId: tariff.id,
        meta: { before: null, after: tariffSnapshot(tariff), comment: SEED_COMMENT },
      },
    ],
  };
}

let store: Store | null = null;
let auditCounter = 0;

/** `resetMockDb` chaqiradi (narx sozlamasi va tarif — `resetMockSettings`, settingsStore). */
export function resetMockPlatformSettings(): void {
  store = null;
  auditCounter = 0;
}

/** Server soati: e2e `mockNow` cookie (sana testda qotirilgan), aks holda haqiqiy vaqt. */
function nowOf(cookies: Cookies): number {
  const at = cookies.mockNow ? Date.parse(cookies.mockNow) : Number.NaN;
  noteMockClock(Number.isNaN(at) ? null : at);
  return Number.isNaN(at) ? Date.now() : at;
}

/** Vaqti kelgan rejalashtirilganlar kuchga kiradi: joriysi tarixga o'tadi (yangisi birinchi). */
function storeOf(cookies: Cookies): Store {
  store ??= seedStore();
  const now = nowOf(cookies);
  applyDueSettings(now);
  for (const state of store.finance) {
    while (state.scheduled.length > 0 && Date.parse(state.scheduled[0].effectiveFrom) <= now) {
      const due = state.scheduled.shift() as MockValue;
      if (state.current) state.history = [state.current, ...state.history].slice(0, 20);
      state.current = due;
    }
  }
  return store;
}

/** Eski backend (be908a7) stsenariysi — cookie `mockSettingsApi=old`. */
const oldApi = (cookies: Cookies) => cookies.mockSettingsApi === 'old';
const missing = (path: string) => fail(404, 'NOT_FOUND', `Cannot ${path}`);
const noContent = () => new HttpResponse(null, { status: 204 });

function guard(request: Request, cookies: Cookies, roles: readonly string[]) {
  const user = currentMockUser(request, cookies);
  if (!user) return { denied: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan'), user: null };
  if (!roles.includes(user.role)) return { denied: fail(403, 'FORBIDDEN', 'Bu amal uchun ruxsat yetarli emas'), user: null };
  return { denied: null, user };
}

async function broken(cookies: Cookies, write: boolean) {
  const scenario = cookies.mockSettings;
  if (!write && scenario === 'slow') await delay('infinite');
  if ((!write && scenario === 'error') || (write && scenario === 'saveError')) return fail(500, 'INTERNAL_ERROR', 'Server javob bermadi');
  return null;
}

const readBody = async (request: Request): Promise<Record<string, unknown>> => {
  const body: unknown = await request.json().catch(() => null);
  return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
};

// ── Gateway ValidationPipe (class-validator) ──

type FieldError = [field: string, error: string];

/** 400 — backenddagidek `message: string[]` va `details[{field, error}]`. */
function invalid(errors: readonly FieldError[]): Response {
  return fail(400, 'VALIDATION_ERROR', errors[0][1], undefined, {
    message: errors.map(([, error]) => error),
    details: errors.map(([field, error]) => ({ field, error })),
  });
}

/** `forbidNonWhitelisted`: noma'lum maydonlar xatolari boshqa xatolardan oldin keladi. */
const extraFields = (body: Record<string, unknown>, allowed: readonly string[]): FieldError[] =>
  Object.keys(body).filter((key) => !allowed.includes(key)).map((key) => [key, `property ${key} should not exist`]);

/** `@Transform(trim) @IsString() @MinLength(3) @MaxLength(500)` — xabarlar dekoratorlarning teskari tartibida. */
function commentErrors(raw: unknown, optional = false): FieldError[] {
  if (optional && (raw === undefined || raw === null)) return [];
  if (typeof raw !== 'string') {
    return [['comment', 'comment must be shorter than or equal to 500 characters'], ['comment', 'comment must be longer than or equal to 3 characters'], ['comment', 'comment must be a string']];
  }
  const text = raw.trim();
  if (text.length < 3) return [['comment', 'comment must be longer than or equal to 3 characters']];
  if (text.length > 500) return [['comment', 'comment must be shorter than or equal to 500 characters']];
  return [];
}

/** `@IsInt() @Min(min) @Max(max)`. */
function intErrors(field: string, raw: unknown, min: number, max: number): FieldError[] {
  const errors: FieldError[] = [];
  const number = typeof raw === 'number' ? raw : Number.NaN;
  if (!(number <= max)) errors.push([field, `${field} must not be greater than ${String(max)}`]);
  if (!(number >= min)) errors.push([field, `${field} must not be less than ${String(min)}`]);
  if (!Number.isInteger(number)) errors.push([field, `${field} must be an integer number`]);
  return errors;
}

/** `@IsDateString()` (`strict` — kalendar bo'yicha ham to'g'ri sana). */
function dateErrors(field: string, raw: unknown, optional: boolean): FieldError[] {
  if (optional && (raw === undefined || raw === null)) return [];
  const valid = typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.test(raw) && !Number.isNaN(Date.parse(raw));
  return valid ? [] : [[field, `${field} must be a valid ISO 8601 date string`]];
}

/** Faqat sana (`2027-01-15`) — Toshkent kuni boshi (backend `effectiveTime` / `scheduleTime`). */
const timeOf = (raw: string) => Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(raw.trim()) ? `${raw.trim()}T00:00:00+05:00` : raw.trim());

const iso = (time: number) => new Date(time).toISOString();

function pushAudit(entry: Omit<MockSettingsAudit, 'id'>): void {
  auditCounter += 1;
  store?.audit.unshift({ ...entry, id: `A-S-${String(auditCounter)}-${entry.entityId}` });
}

// ── Narx sozlamasi ──

const policyView = () => ({ ...LIVE_POLICY });
const policyRow = () => ({ scope: 'GLOBAL', scopeId: null, ...policyView(), updatedBy: settingsState.updatedBy, updatedAt: settingsState.updatedAt });

/** Sozlama `at` vaqtda: joriy + shu vaqtgacha kuchga kiradigan rejalashtirilganlar (`list` — tekshiriladigan ro'yxat). */
function policyAt(at: number, list: readonly Pick<MockScheduledPolicy, 'values' | 'effectiveFrom'>[] = settingsState.scheduled): PolicyValues {
  const values = policyView();
  for (const item of list) if (Date.parse(item.effectiveFrom) <= at) Object.assign(values, item.values);
  return values;
}

/** `at` paytdagi Elchi tarifi (katalog `currentTariff`: kuchga kirgan eng so'nggisi, teng bo'lsa — katta ID). */
function tariffAt(at: number): ElchiTariff {
  const row = settingsState.tariffs
    .filter((item) => !item.isDeleted && Date.parse(item.effectiveFrom) <= at)
    .sort((a, b) => Date.parse(b.effectiveFrom) - Date.parse(a.effectiveFrom) || Number(b.id) - Number(a.id))[0];
  return row ? { centerBase: row.centerBase, baseWeightGrams: row.baseWeightGrams, perExtraKg: row.perExtraKg, addressExtra: row.addressExtra } : { ...LIVE_TARIFF };
}

/** Tana: izoh, qiymatlar va (yangi backendda) `effectiveFrom`; class-validator xatolari — DTO maydonlari tartibida. */
function readPolicyBody(body: Record<string, unknown>, allowSchedule: boolean): { values: Partial<PolicyValues>; error: Response | null } {
  const allowed = ['comment', ...POLICY_KEYS, ...(allowSchedule ? ['effectiveFrom'] : [])];
  const errors: FieldError[] = [...extraFields(body, allowed), ...commentErrors(body.comment)];
  const values: Partial<PolicyValues> = {};
  for (const key of POLICY_NUMBER_KEYS) {
    const raw = body[key];
    if (raw === undefined || raw === null) continue;
    if (typeof raw !== 'number' || !Number.isFinite(raw)) errors.push([key, `${key} must be a number conforming to the specified constraints`]);
    else if (raw < 0) errors.push([key, `${key} must not be less than 0`]);
    else values[key] = raw;
  }
  if (body.deliveryMode !== undefined && body.deliveryMode !== null) {
    if (body.deliveryMode !== 'SEPARATE' && body.deliveryMode !== 'PARTIAL' && body.deliveryMode !== 'FREE') {
      errors.push(['deliveryMode', 'deliveryMode must be one of the following values: SEPARATE, PARTIAL, FREE']);
    } else values.deliveryMode = body.deliveryMode;
  }
  if (allowSchedule) errors.push(...dateErrors('effectiveFrom', body.effectiveFrom, true));
  if (errors.length) return { values, error: invalid(errors) };
  // Global qiymat null bo'lmaydi (katalog `writePolicy` / `scheduleGlobal`).
  const empty = POLICY_KEYS.find((key) => body[key] === null);
  if (empty) return { values, error: fail(400, 'VALIDATION_ERROR', `Global sozlamada ${empty} bo‘sh bo‘lmaydi`) };
  return { values, error: null };
}

/** Katalog `assertGlobalValid`: soliq + to'lov < 50%, NRX-8 (shu paytdagi tarifdan oshmaydi), qisman rejimda eshikkacha. */
function checkPolicy(merged: PolicyValues, sentAddress: number | undefined, tariff: ElchiTariff, prefix = ''): Response | null {
  if (merged.taxRate + merged.paymentRate >= 0.5) return fail(400, 'VALIDATION_ERROR', `${prefix}Soliq va to‘lov foizlari yig‘indisi 50% dan kam bo‘lishi kerak`);
  const view = deliveryView(merged, tariff, tariff.baseWeightGrams);
  if (merged.visibleCenter > view.tariffCenter) return fail(400, 'VALIDATION_ERROR', `${prefix}Ko‘rinadigan yetkazish (markazgacha) Elchi tarifidan (${String(view.tariffCenter)}) oshmaydi`);
  if (merged.visibleAddress > view.tariffAddress) return fail(400, 'VALIDATION_ERROR', `${prefix}Ko‘rinadigan yetkazish (eshikkacha) Elchi tarifidan (${String(view.tariffAddress)}) oshmaydi`);
  if (sentAddress !== undefined && merged.deliveryMode === 'PARTIAL' && sentAddress !== view.visibleAddress) {
    return fail(400, 'VALIDATION_ERROR', `${prefix}Eshikkacha ko‘rinadigan summa markazgacha + eshik qo‘shimchasi bo‘lishi kerak: ${String(view.visibleAddress)}`);
  }
  return null;
}

/** Kelgusi rejalashtirilganlar ham yangi qiymat ustida to'g'ri bo'lsin (katalog `assertLaterSchedules`). */
function checkLater(list: readonly MockScheduledPolicy[], from: number, prefix: (at: string) => string): Response | null {
  for (const later of list.filter((item) => Date.parse(item.effectiveFrom) > from)) {
    const at = Date.parse(later.effectiveFrom);
    const error = checkPolicy(policyAt(at, list), undefined, tariffAt(at), prefix(later.effectiveFrom));
    if (error) return error;
  }
  return null;
}

function policyResponse(cookies: Cookies) {
  if (oldApi(cookies)) return policyRow();
  return { ...policyRow(), scheduled: settingsState.scheduled.map((item) => ({ ...item, values: { ...item.values } })) };
}

/**
 * Global audit — kategoriya tarixi bilan bitta ro'yxatda (`db.policyAudit`, backenddagidek `PricePolicy`/`GLOBAL`).
 * Bekor qilishda backend meta sida `before`/`after` yo'q (`cancelled`, `effectiveFrom`, `comment`) — tip shu sabab keltiriladi.
 */
function policyAudit(action: 'pricing.policy.update' | 'pricing.policy.cancel', actor: { id: string; name: string }, at: number, meta: Record<string, unknown>) {
  const full: Record<string, unknown> = { scope: 'GLOBAL', ...meta, ip: '127.0.0.1' };
  db.policyAudit.unshift({
    id: `A-P-GLOBAL-${String(db.policyAudit.length + 1)}`, createdAt: iso(at), actorId: actor.id, actorName: actor.name, action, entityType: 'PricePolicy',
    entityId: 'GLOBAL', meta: full as (typeof db.policyAudit)[number]['meta'],
  });
}

// ── Ta'sir hisobi ──

function previewItem(params: PricingParams, sample: Record<string, unknown>) {
  const basePrice = Number(sample.basePrice);
  const mode = sample.deliveryMode === 'SEPARATE' || sample.deliveryMode === 'PARTIAL' || sample.deliveryMode === 'FREE' ? sample.deliveryMode : params.deliveryMode;
  const own = { ...params, deliveryMode: mode };
  const affiliateFee = typeof sample.affiliateFee === 'number' ? sample.affiliateFee : recommendedAffiliateFee(own);
  const weightGrams = typeof sample.weightGrams === 'number' ? sample.weightGrams : LIVE_TARIFF.baseWeightGrams;
  const input = { basePrice, affiliateFee, weightGrams };
  const calc = calculatePrice(own, LIVE_TARIFF, input);
  const evaluation = evaluatePrice(own, calc, calc.recommended);
  return {
    basePrice, affiliateFee, weightGrams, deliveryMode: mode,
    calculation: {
      recommended: calc.recommended, recommendedBase: calc.recommendedBase, breakevenBase: calc.breakevenBase, hardFloorBase: calc.hardFloorBase,
      platformSharePercent: calc.platformSharePercent, delivery: calc.delivery,
      maxSalePrice: maxSalePriceFor(own, calc.recommended, calc.delivery),
    },
    evaluation: { split: evaluation.split, platformResult70: evaluation.platformResult70, platformResult100: evaluation.platformResult100 },
    modes: modesView(own, LIVE_TARIFF, input),
  };
}

// ── Elchi tarifi ──

/** `ElchiTariffDto` (izoh birinchi), `UpdateElchiTariffDto` — `effectiveFrom` majburiy va oxirida. */
function tariffErrors(body: Record<string, unknown>, update: boolean): FieldError[] {
  return [
    ...extraFields(body, ['comment', ...TARIFF_FIELDS, 'effectiveFrom']),
    ...commentErrors(body.comment),
    ...intErrors('centerBase', body.centerBase, 0, MAX_MONEY),
    ...intErrors('baseWeightGrams', body.baseWeightGrams, 1, 1_000_000),
    ...intErrors('perExtraKg', body.perExtraKg, 0, MAX_MONEY),
    ...intErrors('addressExtra', body.addressExtra, 0, MAX_MONEY),
    ...dateErrors('effectiveFrom', body.effectiveFrom, !update),
  ];
}

/** `ParseLeadIdPipe` va katalog `lockedFutureTariff`: noto'g'ri ID — 400, yo'q — 404, kuchga kirgan — 409. */
function futureTariff(id: string, now: number, action: string): MockTariffRow | Response {
  if (!/^[1-9]\d{0,18}$/.test(id)) return fail(400, 'VALIDATION_ERROR', 'id musbat son bo‘lishi kerak');
  const row = settingsState.tariffs.find((item) => item.id === id && !item.isDeleted);
  if (!row) return fail(404, 'NOT_FOUND', 'Tarif topilmadi');
  if (Date.parse(row.effectiveFrom) <= now) return fail(409, 'CONFLICT', `Kuchga kirgan tarif ${action}`);
  return row;
}

// ── Moliya sozlamalari (BE-27) ──

function setFinance(state: MockSettingState, value: number, at: number, actorId: string): { before: number | null; entry: MockValue } | Response {
  const all = [state.current, ...state.scheduled, ...state.history].filter((item): item is MockValue => item !== null);
  if (all.some((item) => Date.parse(item.effectiveFrom) === at)) return fail(409, 'CONFLICT', 'Shu vaqtga bu sozlama allaqachon kiritilgan');
  const entry: MockValue = { value, effectiveFrom: iso(at), changedBy: `user:${actorId}` };
  // «Oldin» — shu vaqtgacha amalda bo'ladigan qiymat (joriy yoki oldingi rejalashtirilgan).
  const before = [...state.scheduled].reverse().find((item) => Date.parse(item.effectiveFrom) < at)?.value ?? state.current?.value ?? null;
  // Darhol kuchga kiradigani ham shu ro'yxatga tushadi — `storeOf` uni joriy qiymatga o'tkazadi.
  state.scheduled = [...state.scheduled, entry].sort((a, b) => Date.parse(a.effectiveFrom) - Date.parse(b.effectiveFrom));
  return { before, entry };
}

function laterOf(state: MockSettingState, at: number): MockValue[] {
  return state.scheduled.filter((item) => Date.parse(item.effectiveFrom) > at);
}

// ── Lid qoidalari (BE-48) ──

const leadDef = (key: string): LeadDef | undefined => LEAD_DEFS.find((def) => def.key === key);

function leadRowsOf(rows: readonly LeadRow[], key: string): LeadRow[] {
  return rows.filter((row) => row.key === key).sort((a, b) => a.effectiveFrom - b.effectiveFrom);
}

function leadValueAt(rows: readonly LeadRow[], key: string, at: number): number {
  const own = leadRowsOf(rows, key).filter((row) => row.effectiveFrom <= at);
  return own.length ? own[own.length - 1].value : (leadDef(key)?.defaultValue ?? 0);
}

/**
 * BE-88 (FE-63 smena hisoboti): lid qoidasi qiymati `at` paytda — smena o'z boshlanishida amaldagi kechikish chegarasi
 * bilan hisoblanadi (`late_threshold_minutes`; qator yo'q — kod sukuti 10).
 */
export function mockLeadRuleAt(key: string, at: number): number {
  store ??= seedStore();
  return leadValueAt(store.leads, key, at);
}

const hhmm = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;

/** 3-qoida oynasi: `from` dan boshlab har o'zgarish nuqtasida boshi oxiridan oldin (`windowConflict`). */
function windowError(rows: readonly LeadRow[], from: number, key: string): Response | null {
  const points = [from, ...rows.filter((row) => (row.key === 'call_window_start' || row.key === 'call_window_end') && row.effectiveFrom > from).map((row) => row.effectiveFrom)].sort((a, b) => a - b);
  for (const at of points) {
    const start = leadValueAt(rows, 'call_window_start', at);
    const end = leadValueAt(rows, 'call_window_end', at);
    if (start >= end) {
      const field = key === 'call_window_start' || key === 'call_window_end' ? key : 'call_window_end';
      return invalid([[field, `${field} qo‘ng‘iroq oynasi boshi oxiridan oldin bo‘lishi kerak: ${hhmm(start)}–${hhmm(end)} (${iso(at)} dan)`]]);
    }
  }
  return null;
}

const leadValueView = (row: LeadRow, withName = true) => ({
  value: row.value,
  effectiveFrom: iso(row.effectiveFrom),
  changedBy: row.changedBy ? `user:${row.changedBy}` : null,
  changedByName: withName ? row.changedByName : null,
  comment: row.comment,
  createdAt: row.createdAt,
});

function leadStates(rows: readonly LeadRow[], now: number) {
  return LEAD_DEFS.map((def) => {
    const own = leadRowsOf(rows, def.key);
    const past = own.filter((row) => row.effectiveFrom <= now).reverse();
    return {
      ...def,
      value: leadValueAt(rows, def.key, now),
      current: past[0] ? leadValueView(past[0]) : null,
      scheduled: own.filter((row) => row.effectiveFrom > now).map((row) => leadValueView(row)),
      history: past.slice(1, 21).map((row) => leadValueView(row)),
    };
  });
}

/** `ParseEnumPipe(LeadRuleSettingKey)` / `ParseEnumPipe(FinanceSettingKey)`. */
const unknownKey = () => fail(400, 'VALIDATION_ERROR', 'Validation failed (enum string is expected)');

const VIEW_ROLES = ['ADMIN', 'SUPERADMIN'];
const FINANCE_VIEW = ['FINANCE', 'ADMIN', 'SUPERADMIN'];
const PREVIEW_ROLES = ['ADMIN', 'FINANCE', 'SUPERADMIN'];
const WRITE_ROLES = ['SUPERADMIN'];

export const platformSettingsHandlers: HttpHandler[] = [
  http.get(POLICY, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies, VIEW_ROLES);
    if (denied) return denied;
    const failure = await broken(cookies, false);
    if (failure) return failure;
    storeOf(cookies);
    return ok(policyResponse(cookies));
  }),

  http.put(POLICY, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies, WRITE_ROLES);
    if (denied) return denied;
    const failure = await broken(cookies, true);
    if (failure) return failure;
    storeOf(cookies);
    const now = nowOf(cookies);
    const body = await readBody(request);
    const { values, error } = readPolicyBody(body, !oldApi(cookies));
    if (error) return error;
    const comment = String(body.comment).trim();
    const actor = { id: user.id, name: user.name };
    // Katalog `scheduleTime`: o'tgan (1 daqiqadan ko'p) — 400; hozir yoki shu daqiqa ichida — darhol.
    let at: number | null = null;
    if (typeof body.effectiveFrom === 'string' && body.effectiveFrom !== '') {
      const requested = timeOf(body.effectiveFrom);
      if (Number.isNaN(requested)) return fail(400, 'VALIDATION_ERROR', 'Kuchga kirish vaqti noto‘g‘ri');
      if (requested < now - PAST_TOLERANCE_MS) return fail(400, 'VALIDATION_ERROR', 'Kuchga kirish vaqti o‘tmishda bo‘lmaydi — o‘tgan hisoblar o‘zgarmaydi');
      if (requested > now) at = requested;
    }
    const keys = Object.keys(values) as PolicyKey[];
    if (at === null) {
      const before = policyRow();
      const wrong = checkPolicy({ ...policyView(), ...values }, values.visibleAddress, tariffAt(now));
      if (wrong) return wrong;
      // Kelgusi rejalashtirilganlar yangi qiymat ustida tekshiriladi; xato bo'lsa — hech narsa saqlanmaydi.
      const saved = policyView();
      Object.assign(LIVE_POLICY, values);
      const later = checkLater(settingsState.scheduled, now, (when) => `Rejalashtirilgan sozlama (${when}) bilan: `);
      if (later) {
        Object.assign(LIVE_POLICY, saved);
        return later;
      }
      settingsState.updatedAt = iso(now);
      settingsState.updatedBy = user.id;
      policyAudit('pricing.policy.update', actor, now, { before, after: policyRow(), comment });
      return ok(policyResponse(cookies));
    }
    if (keys.length === 0) return fail(400, 'VALIDATION_ERROR', 'Rejalashtirish uchun kamida bitta qiymat kerak');
    if (settingsState.scheduled.some((item) => Date.parse(item.effectiveFrom) === at)) return fail(409, 'CONFLICT', 'Shu vaqtga allaqachon sozlama rejalashtirilgan');
    const entry: MockScheduledPolicy = { values, effectiveFrom: iso(at), changedBy: user.id, changedByName: user.name, comment, createdAt: iso(now) };
    const timeline = [...settingsState.scheduled, entry].sort((a, b) => Date.parse(a.effectiveFrom) - Date.parse(b.effectiveFrom));
    const base = policyAt(at);
    const wrong = checkPolicy(policyAt(at, timeline), values.visibleAddress, tariffAt(at))
      ?? checkLater(timeline, at, (when) => `Keyingi rejalashtirilgan sozlama (${when}) bilan: `);
    if (wrong) return wrong;
    settingsState.scheduled = timeline;
    policyAudit('pricing.policy.update', actor, now, {
      before: Object.fromEntries(keys.map((key) => [key, base[key]])), after: { ...values }, effectiveFrom: entry.effectiveFrom, comment,
    });
    return ok(policyResponse(cookies));
  }),

  // Rejalashtirilgan global sozlamani bekor qilish (BE-25): izoh majburiy, javob — 204.
  http.post(`${POLICY}/scheduled/cancel`, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies, WRITE_ROLES);
    if (denied) return denied;
    if (oldApi(cookies)) return missing('POST /api/v1/admin/pricing/policy/scheduled/cancel');
    const failure = await broken(cookies, true);
    if (failure) return failure;
    storeOf(cookies);
    const now = nowOf(cookies);
    const body = await readBody(request);
    const errors = [...extraFields(body, ['effectiveFrom', 'comment']), ...dateErrors('effectiveFrom', body.effectiveFrom, false), ...commentErrors(body.comment)];
    if (errors.length) return invalid(errors);
    const at = timeOf(String(body.effectiveFrom));
    const index = settingsState.scheduled.findIndex((item) => Date.parse(item.effectiveFrom) === at);
    if (index < 0 || at <= now) return fail(404, 'NOT_FOUND', 'Rejalashtirilgan sozlama topilmadi yoki allaqachon kuchga kirgan');
    const [removed] = settingsState.scheduled.splice(index, 1);
    const cancelled = { values: removed.values, effectiveFrom: removed.effectiveFrom, changedBy: removed.changedBy, comment: removed.comment, createdAt: removed.createdAt };
    policyAudit('pricing.policy.cancel', { id: user.id, name: user.name }, now, { cancelled, effectiveFrom: removed.effectiveFrom, comment: String(body.comment).trim() });
    return noContent();
  }),

  // Ta'sir hisobi (BE-25): tahrirdagi qiymatlar global ustiga, saqlanmaydi (BE-09 kalkulyatori).
  http.post(`${POLICY}/preview`, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies, PREVIEW_ROLES);
    if (denied) return denied;
    if (oldApi(cookies)) return missing('POST /api/v1/admin/pricing/policy/preview');
    storeOf(cookies);
    const body = await readBody(request);
    const samples = Array.isArray(body.samples) ? (body.samples as Record<string, unknown>[]) : [];
    if (samples.length < 1) return invalid([['samples', 'samples must contain at least 1 elements']]);
    if (samples.length > 20) return invalid([['samples', 'samples must contain no more than 20 elements']]);
    if (samples.some((sample) => !Number.isSafeInteger(sample.basePrice) || Number(sample.basePrice) < 1)) {
      return fail(400, 'VALIDATION_ERROR', 'Optovik narxi (basePrice) musbat butun son');
    }
    const params = { ...policyView() };
    const sent = (body.params ?? {}) as Record<string, unknown>;
    for (const key of POLICY_KEYS) if (sent[key] !== undefined && sent[key] !== null) Object.assign(params, { [key]: sent[key] });
    if (params.taxRate + params.paymentRate >= 0.5) return fail(400, 'VALIDATION_ERROR', 'Soliq va to‘lov foizlari yig‘indisi 50% dan kam bo‘lishi kerak');
    return ok({ items: samples.map((sample) => previewItem(params, sample)) });
  }),

  http.get(TARIFFS, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies, FINANCE_VIEW);
    if (denied) return denied;
    const failure = await broken(cookies, false);
    if (failure) return failure;
    storeOf(cookies);
    return ok(settingsState.tariffs
      .filter((row) => !row.isDeleted)
      .sort((a, b) => Date.parse(b.effectiveFrom) - Date.parse(a.effectiveFrom) || Number(b.id) - Number(a.id))
      .map((row) => ({ ...row, updatedAt: row.updatedAt ?? row.createdAt })));
  }),

  http.post(TARIFFS, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies, WRITE_ROLES);
    if (denied) return denied;
    const failure = await broken(cookies, true);
    if (failure) return failure;
    const current = storeOf(cookies);
    const now = nowOf(cookies);
    const body = await readBody(request);
    const errors = tariffErrors(body, false);
    if (errors.length) return invalid(errors);
    // Katalog `addTariff`: o'tgan vaqt (1 daqiqadan ko'p) — 400; berilmasa yoki shu daqiqa ichida — hozirdan.
    const requested = typeof body.effectiveFrom === 'string' ? Date.parse(body.effectiveFrom) : now;
    if (Number.isNaN(requested)) return fail(400, 'VALIDATION_ERROR', 'effectiveFrom noto‘g‘ri');
    if (requested < now - PAST_TOLERANCE_MS) return fail(400, 'VALIDATION_ERROR', 'Kuchga kirish vaqti o‘tmishda bo‘lmaydi — o‘tgan buyurtmalar eski tarif bilan qoladi');
    // Audit `before` — yangi tarif kuchga kiradigan paytda amalda bo'lgan tarif (gateway `addTariff`).
    const previous = settingsState.tariffs
      .filter((item) => !item.isDeleted && Date.parse(item.effectiveFrom) <= requested)
      .sort((a, b) => Date.parse(b.effectiveFrom) - Date.parse(a.effectiveFrom) || Number(b.id) - Number(a.id))[0];
    const row: MockTariffRow = {
      id: String(settingsState.tariffs.reduce((max, item) => Math.max(max, Number(item.id)), 0) + 1),
      centerBase: body.centerBase as number, baseWeightGrams: body.baseWeightGrams as number, perExtraKg: body.perExtraKg as number, addressExtra: body.addressExtra as number,
      effectiveFrom: iso(Math.max(requested, now)), createdBy: user.id, createdAt: iso(now), updatedAt: iso(now), isDeleted: false,
    };
    settingsState.tariffs.push(row);
    applyDueSettings(now);
    current.audit.unshift({
      id: `A-T-${row.id}`, createdAt: iso(now), actorId: user.id, actorName: user.name, action: 'pricing.elchi-tariff.add', entityType: 'ElchiTariff', entityId: row.id,
      meta: { before: previous ? tariffSnapshot(previous) : null, after: tariffSnapshot(row), comment: String(body.comment).trim(), ip: '127.0.0.1' },
    });
    return ok(row, 201);
  }),

  // Hali kuchga kirmagan tarifni tuzatish (BE-25): izoh va `effectiveFrom` majburiy; kuchga kirgani — 409; javob — 204.
  http.put(`${TARIFFS}/:id`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies, WRITE_ROLES);
    if (denied) return denied;
    if (oldApi(cookies)) return missing('PUT /api/v1/admin/pricing/elchi-tariffs/{id}');
    const failure = await broken(cookies, true);
    if (failure) return failure;
    const current = storeOf(cookies);
    const now = nowOf(cookies);
    const id = String(params.id);
    if (!/^[1-9]\d{0,18}$/.test(id)) return fail(400, 'VALIDATION_ERROR', 'id musbat son bo‘lishi kerak');
    const body = await readBody(request);
    const errors = tariffErrors(body, true);
    if (errors.length) return invalid(errors);
    const at = Date.parse(String(body.effectiveFrom));
    if (Number.isNaN(at)) return fail(400, 'VALIDATION_ERROR', 'Kuchga kirish vaqti noto‘g‘ri');
    const row = futureTariff(id, now, 'o‘zgartirilmaydi — yangi tarif kiriting');
    if (row instanceof Response) return row;
    if (at <= now) return fail(400, 'VALIDATION_ERROR', 'Kuchga kirish vaqti kelajakda bo‘lsin');
    const before = tariffSnapshot(row);
    Object.assign(row, { centerBase: body.centerBase, baseWeightGrams: body.baseWeightGrams, perExtraKg: body.perExtraKg, addressExtra: body.addressExtra, effectiveFrom: iso(at), updatedAt: iso(now) });
    const after = tariffSnapshot(row);
    const fields = (['centerBase', 'baseWeightGrams', 'perExtraKg', 'addressExtra', 'effectiveFrom'] as const).filter((key) => before[key] !== after[key]);
    current.audit.unshift({
      id: `A-T-${row.id}-u${String(++auditCounter)}`, createdAt: iso(now), actorId: user.id, actorName: user.name, action: 'pricing.elchi-tariff.update', entityType: 'ElchiTariff', entityId: row.id,
      meta: { before, after, fields, effectiveFrom: after.effectiveFrom, comment: String(body.comment).trim(), ip: '127.0.0.1' },
    });
    return noContent();
  }),

  // Kelgusi tarifni bekor qilish (BE-25): izoh ixtiyoriy (berilsa 3–500); ro'yxatdan chiqadi, audit qoladi; javob — 204.
  http.post(`${TARIFFS}/:id/cancel`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies, WRITE_ROLES);
    if (denied) return denied;
    if (oldApi(cookies)) return missing('POST /api/v1/admin/pricing/elchi-tariffs/{id}/cancel');
    const failure = await broken(cookies, true);
    if (failure) return failure;
    const current = storeOf(cookies);
    const now = nowOf(cookies);
    const id = String(params.id);
    if (!/^[1-9]\d{0,18}$/.test(id)) return fail(400, 'VALIDATION_ERROR', 'id musbat son bo‘lishi kerak');
    const body = await readBody(request);
    const errors = [...extraFields(body, ['comment']), ...commentErrors(body.comment, true)];
    if (errors.length) return invalid(errors);
    const row = futureTariff(id, now, 'bekor qilinmaydi');
    if (row instanceof Response) return row;
    row.isDeleted = true;
    // Backend: bekor qilish auditida tarif qiymatlari `id` siz (`entityId` — tarif).
    const values: Record<string, unknown> = { ...tariffSnapshot(row) };
    delete values.id;
    current.audit.unshift({
      id: `A-T-${row.id}-c${String(++auditCounter)}`, createdAt: iso(now), actorId: user.id, actorName: user.name, action: 'pricing.elchi-tariff.cancel', entityType: 'ElchiTariff', entityId: row.id,
      meta: { ...values, comment: typeof body.comment === 'string' ? body.comment.trim() : null, ip: '127.0.0.1' },
    });
    return noContent();
  }),

  http.get(FINANCE, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies, FINANCE_VIEW);
    if (denied) return denied;
    const failure = await broken(cookies, false);
    if (failure) return failure;
    return ok(storeOf(cookies).finance);
  }),

  http.put(`${FINANCE}/:key`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies, WRITE_ROLES);
    if (denied) return denied;
    const current = storeOf(cookies);
    const key = String(params.key);
    const state = current.finance.find((item) => item.key === key);
    if (!state) return unknownKey();
    const failure = await broken(cookies, true);
    if (failure) return failure;
    const now = nowOf(cookies);
    const body = await readBody(request);
    const errors = [
      ...extraFields(body, ['value', 'effectiveFrom', 'comment']),
      ...intErrors('value', body.value, 0, MAX_MONEY),
      ...dateErrors('effectiveFrom', body.effectiveFrom, true),
      ...commentErrors(body.comment),
    ];
    if (errors.length) return invalid(errors);
    const value = body.value as number;
    if (key === 'withdrawal_min' && value < 1) return fail(400, 'VALIDATION_ERROR', 'Minimal yechish 0 dan katta bo‘lishi kerak');
    const requested = typeof body.effectiveFrom === 'string' ? timeOf(body.effectiveFrom) : now;
    if (requested < now - PAST_TOLERANCE_MS) return fail(400, 'VALIDATION_ERROR', 'Kuchga kirish vaqti o‘tmishda bo‘lmaydi — o‘tgan hisob-kitob o‘zgarmaydi');
    const at = Math.max(requested, now);
    const result = setFinance(state, value, at, user.id);
    if (result instanceof Response) return result;
    storeOf(cookies);
    pushAudit({
      createdAt: iso(now), actorId: user.id, actorName: user.name, action: 'finance.setting.update', entityType: 'FinanceSetting', entityId: key,
      meta: { before: result.before, after: value, effectiveFrom: result.entry.effectiveFrom, comment: String(body.comment).trim(), ip: '127.0.0.1' },
    });
    return ok({ key, before: result.before, after: value, effectiveFrom: result.entry.effectiveFrom, laterScheduled: laterOf(state, at) });
  }),

  http.post(`${FINANCE}/:key/cancel`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies, WRITE_ROLES);
    if (denied) return denied;
    const current = storeOf(cookies);
    const key = String(params.key);
    const state = current.finance.find((item) => item.key === key);
    if (!state) return unknownKey();
    const failure = await broken(cookies, true);
    if (failure) return failure;
    const now = nowOf(cookies);
    const body = await readBody(request);
    const errors = [...extraFields(body, ['effectiveFrom', 'comment']), ...dateErrors('effectiveFrom', body.effectiveFrom, false), ...commentErrors(body.comment)];
    if (errors.length) return invalid(errors);
    const at = timeOf(String(body.effectiveFrom));
    const index = state.scheduled.findIndex((item) => Date.parse(item.effectiveFrom) === at);
    if (index < 0 || at <= now) return fail(404, 'NOT_FOUND', 'Rejalashtirilgan qiymat topilmadi yoki allaqachon kuchga kirgan');
    const [removed] = state.scheduled.splice(index, 1);
    pushAudit({
      createdAt: iso(now), actorId: user.id, actorName: user.name, action: 'finance.setting.cancel', entityType: 'FinanceSetting', entityId: key,
      meta: { cancelled: removed, comment: String(body.comment).trim(), ip: '127.0.0.1' },
    });
    return ok(removed);
  }),

  // Lid qoidalari (BE-48): o'qish — ADMIN, SUPERADMIN; yozish — SUPERADMIN.
  http.get(LEADS, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies, VIEW_ROLES);
    if (denied) return denied;
    if (oldApi(cookies)) return missing('GET /api/v1/admin/settings/leads');
    const failure = await broken(cookies, false);
    if (failure) return failure;
    const current = storeOf(cookies);
    return ok(leadStates(current.leads, nowOf(cookies)));
  }),

  http.put(`${LEADS}/:key`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies, WRITE_ROLES);
    if (denied) return denied;
    if (oldApi(cookies)) return missing('PUT /api/v1/admin/settings/leads');
    const def = leadDef(String(params.key));
    if (!def) return unknownKey();
    const failure = await broken(cookies, true);
    if (failure) return failure;
    const current = storeOf(cookies);
    const now = nowOf(cookies);
    const body = await readBody(request);
    const errors = [
      ...extraFields(body, ['value', 'effectiveFrom', 'comment']),
      ...intErrors('value', body.value, 0, LEAD_VALUE_MAX),
      ...dateErrors('effectiveFrom', body.effectiveFrom, true),
      ...commentErrors(body.comment),
    ];
    if (errors.length) return invalid(errors);
    const value = body.value as number;
    if (value < def.min || value > def.max) {
      return invalid([[def.key, `${def.key} ${String(def.min)}–${String(def.max)} ${LEAD_UNIT_LABEL[def.unit]} oralig‘ida butun son bo‘lishi kerak (yuborildi: ${String(value)})`]]);
    }
    const requested = typeof body.effectiveFrom === 'string' && body.effectiveFrom ? timeOf(body.effectiveFrom) : now;
    if (requested < now - PAST_TOLERANCE_MS) return invalid([['effectiveFrom', 'effectiveFrom o‘tmishda bo‘lmaydi — o‘tgan bron va urinishlar o‘zgarmaydi']]);
    const at = Math.max(requested, now);
    const comment = String(body.comment).trim();
    const before = leadValueAt(current.leads, def.key, at);
    const row: LeadRow = { key: def.key, value, effectiveFrom: at, changedBy: user.id, changedByName: user.name, comment, createdAt: iso(now) };
    const wrong = windowError([...current.leads, row], at, def.key);
    if (wrong) return wrong;
    if (current.leads.some((item) => item.key === def.key && item.effectiveFrom === at)) return fail(409, 'CONFLICT', 'Shu vaqtga bu sozlama allaqachon kiritilgan');
    const laterScheduled = leadRowsOf(current.leads, def.key).filter((item) => item.effectiveFrom > at).map((item) => leadValueView(item, false));
    current.leads.push(row);
    pushAudit({
      createdAt: iso(now), actorId: user.id, actorName: user.name, action: 'lead.setting.update', entityType: 'LeadSetting', entityId: def.key,
      meta: { before, after: value, effectiveFrom: iso(at), comment, ip: '127.0.0.1' },
    });
    return ok({ key: def.key, before, after: value, effectiveFrom: iso(at), laterScheduled });
  }),

  http.post(`${LEADS}/:key/cancel`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies, WRITE_ROLES);
    if (denied) return denied;
    if (oldApi(cookies)) return missing('POST /api/v1/admin/settings/leads/cancel');
    const def = leadDef(String(params.key));
    if (!def) return unknownKey();
    const failure = await broken(cookies, true);
    if (failure) return failure;
    const current = storeOf(cookies);
    const now = nowOf(cookies);
    const body = await readBody(request);
    const errors = [...extraFields(body, ['effectiveFrom', 'comment']), ...dateErrors('effectiveFrom', body.effectiveFrom, false), ...commentErrors(body.comment)];
    if (errors.length) return invalid(errors);
    const at = timeOf(String(body.effectiveFrom));
    const row = current.leads.find((item) => item.key === def.key && item.effectiveFrom === at);
    if (!row || row.effectiveFrom <= now) return fail(404, 'NOT_FOUND', 'Rejalashtirilgan qiymat topilmadi yoki allaqachon kuchga kirgan');
    const rest = current.leads.filter((item) => item !== row);
    const wrong = windowError(rest, at, def.key);
    if (wrong) return wrong;
    current.leads = rest;
    const restoredValue = leadValueAt(rest, def.key, at);
    const comment = String(body.comment).trim();
    pushAudit({
      createdAt: iso(now), actorId: user.id, actorName: user.name, action: 'lead.setting.cancel', entityType: 'LeadSetting', entityId: def.key,
      meta: { before: row.value, after: restoredValue, effectiveFrom: iso(row.effectiveFrom), comment, ip: '127.0.0.1' },
    });
    return ok({ key: def.key, ...leadValueView(row, false), restoredValue });
  }),

  // Sozlamalar auditi (BE-27 `GET /admin/audit`): narx sozlamasi — `db.policyAudit` (global), qolgani — shu modul.
  // Boshqa `entityType` lar — keyingi handlerlarga (`undefined`).
  http.get(`${API}/admin/audit`, ({ request, cookies }) => {
    const url = new URL(request.url);
    const entityType = url.searchParams.get('entityType');
    if (!entityType || !['PricePolicy', 'FinanceSetting', 'ElchiTariff', 'LeadSetting'].includes(entityType)) return undefined;
    const { denied } = guard(request, cookies, VIEW_ROLES);
    if (denied) return denied;
    const entityId = url.searchParams.get('entityId');
    const current = storeOf(cookies);
    const rows = entityType === 'PricePolicy'
      ? db.policyAudit.filter((entry) => !entityId || entry.entityId === entityId)
      : current.audit.filter((entry) => entry.entityType === entityType && (!entityId || entry.entityId === entityId));
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 50));
    const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
    const items = rows.slice((page - 1) * limit, page * limit);
    return ok({ items, total: rows.length, page, limit, totalPages: Math.max(1, Math.ceil(rows.length / limit)) });
  }),
];
