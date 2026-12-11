import { delay, http, type HttpHandler } from 'msw';
import { LEAD_SPECS, CALL_SPECS } from '../../features/platformSettings/lib/settingsCatalog';
import { db } from '../db';
import { calculatePrice, deliveryView, evaluatePrice, maxSalePriceFor, modesView, recommendedAffiliateFee, type PricingParams } from '../pricingCalculator';
import { applyDueSettings, LIVE_POLICY, LIVE_TARIFF, noteMockClock, SEED_ACTOR, SEED_AT, SEED_COMMENT, settingsState, type MockScheduledPolicy } from '../settingsStore';
import { API, fail, ok } from '../utils';
import { currentMockUser } from './auth';

/**
 * Sozlamalar ekrani (FE-14, ADM-2). Real (BE-09, BE-27): `GET/PUT /admin/pricing/policy`, `GET/POST
 * /admin/pricing/elchi-tariffs`, `GET /admin/finance/settings`, `PUT …/{key}`, `POST …/{key}/cancel`, `GET /admin/audit`.
 * Taklif (docs/api-taklif/fe-14-sozlamalar.md): narx sozlamasini rejalashtirish (`effectiveFrom`, `scheduled`,
 * `…/policy/scheduled/cancel`), ta'sir hisobi (`…/policy/preview`), lid qoidalari (`/admin/settings/leads`), moliya
 * kalitlari `markup_affiliate_share` va `withdrawal_dual_approval_above`.
 *
 * Cookie'lar:
 * - `mockNow` — server soati (ISO; e2e `page.clock` bilan bir xil vaqt): kuchga kirish va audit vaqti shundan;
 * - `mockSettingsApi=real` — hozirgi backend: taklif endpointlari 404, `scheduled` yo'q, taklif kalitlari yo'q;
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

/** BE-27 kalitlari va ikki taklif kaliti (hozir backend kodida: 85% ulush, 5 000 000 dan ikki xodim). */
const FINANCE_SEED: Record<string, number> = { refusal_fee: 20_000, withdrawal_min: 50_000, markup_affiliate_share: 85, withdrawal_dual_approval_above: 5_000_000 };
const FINANCE_REAL = ['refusal_fee', 'withdrawal_min'];
const LEAD_SEED: Record<string, number> = Object.fromEntries([...LEAD_SPECS, ...CALL_SPECS].map((spec) => [spec.key, spec.codeDefault ?? 2]));
const LEAD_LIMITS = new Map([...LEAD_SPECS, ...CALL_SPECS].map((spec) => [spec.key, spec]));

interface Store {
  finance: MockSettingState[];
  leads: MockSettingState[];
  audit: MockSettingsAudit[];
}

const seedValue = (value: number): MockValue => ({ value, effectiveFrom: SEED_AT, changedBy: SEED_ACTOR.id });

function seedStore(): Store {
  const states = (seed: Record<string, number>) => Object.entries(seed).map(([key, value]) => ({ key, current: seedValue(value), scheduled: [], history: [] }));
  const audit = (entityType: MockSettingsAudit['entityType'], action: string, seed: Record<string, number>): MockSettingsAudit[] =>
    Object.entries(seed).map(([key, value]) => ({
      id: `A-S-${key}`, createdAt: SEED_AT, actorId: SEED_ACTOR.id, actorName: SEED_ACTOR.name, action, entityType, entityId: key,
      meta: { before: null, after: value, effectiveFrom: SEED_AT, comment: SEED_COMMENT },
    }));
  const tariff = settingsState.tariffs[0];
  return {
    finance: states(FINANCE_SEED),
    leads: states(LEAD_SEED),
    audit: [
      ...audit('FinanceSetting', 'finance.setting.update', FINANCE_SEED),
      ...audit('LeadSetting', 'lead.setting.update', LEAD_SEED),
      {
        id: `A-T-${tariff.id}`, createdAt: tariff.createdAt, actorId: SEED_ACTOR.id, actorName: SEED_ACTOR.name, action: 'pricing.elchi-tariff.add', entityType: 'ElchiTariff', entityId: tariff.id,
        meta: { centerBase: tariff.centerBase, baseWeightGrams: tariff.baseWeightGrams, perExtraKg: tariff.perExtraKg, addressExtra: tariff.addressExtra, effectiveFrom: tariff.effectiveFrom, comment: SEED_COMMENT },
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
  for (const state of [...store.finance, ...store.leads]) {
    while (state.scheduled.length > 0 && Date.parse(state.scheduled[0].effectiveFrom) <= now) {
      const due = state.scheduled.shift() as MockValue;
      if (state.current) state.history = [state.current, ...state.history].slice(0, 20);
      state.current = due;
    }
  }
  return store;
}

const realApi = (cookies: Cookies) => cookies.mockSettingsApi === 'real';
const missing = (path: string) => fail(404, 'NOT_FOUND', `Cannot ${path}`);

function guard(request: Request, cookies: Cookies, roles: readonly string[]) {
  const user = currentMockUser(request, cookies);
  if (!user) return { denied: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan'), user: null };
  if (!roles.includes(user.role)) return { denied: fail(403, 'FORBIDDEN', 'Sozlamani faqat superadmin o‘zgartiradi'), user: null };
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

/** BE-27 `comment`: 3–500 belgi (moliya sozlamasida majburiy). */
function commentOf(body: Record<string, unknown>, required: boolean): { comment: string | null; error: Response | null } {
  const raw = body.comment;
  if (raw === undefined || raw === null || raw === '') {
    return required ? { comment: null, error: fail(400, 'VALIDATION_ERROR', 'Izoh majburiy (3–500 belgi)') } : { comment: null, error: null };
  }
  if (typeof raw !== 'string' || raw.trim().length < 3 || raw.length > 500) return { comment: null, error: fail(400, 'VALIDATION_ERROR', 'Izoh 3–500 belgi bo‘lsin') };
  return { comment: raw.trim(), error: null };
}

/** `effectiveFrom`: berilmasa — hozir; o'tgan vaqt — 400 (BE-27). */
function effectiveOf(body: Record<string, unknown>, now: number): { at: number; error: Response | null } {
  if (body.effectiveFrom === undefined || body.effectiveFrom === null) return { at: now, error: null };
  const at = typeof body.effectiveFrom === 'string' ? Date.parse(body.effectiveFrom) : Number.NaN;
  if (Number.isNaN(at)) return { at, error: fail(400, 'VALIDATION_ERROR', 'Kuchga kirish vaqti noto‘g‘ri') };
  if (at < now - 60_000) return { at, error: fail(400, 'VALIDATION_ERROR', 'O‘tgan vaqtga rejalashtirib bo‘lmaydi') };
  return { at: Math.max(at, now), error: null };
}

const iso = (time: number) => new Date(time).toISOString();

function pushAudit(entry: Omit<MockSettingsAudit, 'id'>): void {
  auditCounter += 1;
  store?.audit.unshift({ ...entry, id: `A-S-${String(auditCounter)}-${entry.entityId}` });
}

// ── Narx sozlamasi ──

const policyView = () => ({ ...LIVE_POLICY });

/** Sozlama `at` vaqtda: joriy + shu vaqtgacha kuchga kiradigan rejalashtirilganlar. */
function policyAt(at: number): PolicyValues {
  const values = policyView();
  for (const item of settingsState.scheduled) if (Date.parse(item.effectiveFrom) <= at) Object.assign(values, item.values);
  return values;
}

function readPolicyBody(body: Record<string, unknown>): { values: Partial<PolicyValues>; error: Response | null } {
  const values: Partial<PolicyValues> = {};
  for (const key of POLICY_NUMBER_KEYS) {
    const raw = body[key];
    if (raw === undefined) continue;
    if (raw === null) return { values, error: fail(400, 'VALIDATION_ERROR', `Global sozlamada ${key} bo‘sh bo‘lmaydi`) };
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) return { values, error: fail(400, 'VALIDATION_ERROR', `${key} must not be less than 0`) };
    values[key] = raw;
  }
  if (body.deliveryMode !== undefined) {
    if (body.deliveryMode !== 'SEPARATE' && body.deliveryMode !== 'PARTIAL' && body.deliveryMode !== 'FREE') return { values, error: fail(400, 'VALIDATION_ERROR', 'deliveryMode noto‘g‘ri') };
    values.deliveryMode = body.deliveryMode;
  }
  return { values, error: null };
}

/** BE-09 `setPolicy` tekshiruvlari: soliq + to'lov < 50%, NRX-8 (tarifdan oshmaydi), qisman rejimda eshikkacha qoidasi. */
function checkPolicy(merged: PolicyValues, sent: Partial<PolicyValues>): Response | null {
  if (merged.taxRate + merged.paymentRate >= 0.5) return fail(400, 'BAD_REQUEST', 'Soliq va to‘lov foizlari yig‘indisi 50% dan kam bo‘lishi kerak');
  const weight = LIVE_TARIFF.baseWeightGrams;
  const view = deliveryView(merged, LIVE_TARIFF, weight);
  if (merged.visibleCenter > view.tariffCenter) return fail(400, 'BAD_REQUEST', `Ko‘rinadigan yetkazish (markazgacha) Elchi tarifidan (${String(view.tariffCenter)}) oshmaydi`);
  if (merged.visibleAddress > view.tariffAddress) return fail(400, 'BAD_REQUEST', `Ko‘rinadigan yetkazish (eshikkacha) Elchi tarifidan (${String(view.tariffAddress)}) oshmaydi`);
  if (sent.visibleAddress !== undefined && merged.deliveryMode === 'PARTIAL' && sent.visibleAddress !== view.visibleAddress) {
    return fail(400, 'BAD_REQUEST', `Eshikkacha ko‘rinadigan summa markazgacha + eshik qo‘shimchasi bo‘lishi kerak: ${String(view.visibleAddress)}`);
  }
  return null;
}

function policyResponse(cookies: Cookies) {
  const scheduled = realApi(cookies) ? undefined : settingsState.scheduled.map((item) => ({ ...item, values: { ...item.values } }));
  return { scope: 'GLOBAL', scopeId: null, ...policyView(), updatedBy: settingsState.updatedBy, updatedAt: settingsState.updatedAt, ...(scheduled ? { scheduled } : {}) };
}

/** Global audit — kategoriya tarixi bilan bitta ro'yxatda (`db.policyAudit`, backenddagidek `pricing.policy.update`). */
function policyAudit(action: 'pricing.policy.update' | 'pricing.policy.cancel', actor: { id: string; name: string }, at: number, meta: Record<string, unknown>) {
  db.policyAudit.unshift({
    id: `A-P-GLOBAL-${String(db.policyAudit.length + 1)}`, createdAt: iso(at), actorId: actor.id, actorName: actor.name, action, entityType: 'PricePolicy',
    entityId: 'GLOBAL', meta: { scope: 'GLOBAL', before: null, after: null, ...meta, ip: '127.0.0.1' },
  });
}

// ── Ta'sir hisobi (taklif) ──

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

// ── Moliya va lid sozlamalari (BE-27 naqshi) ──

function setValue(state: MockSettingState, value: number, at: number, now: number, actorId: string): { before: number | null; entry: MockValue } | Response {
  const entry: MockValue = { value, effectiveFrom: iso(at), changedBy: actorId };
  if (at <= now) {
    const before = state.current?.value ?? null;
    if (state.current) state.history = [state.current, ...state.history].slice(0, 20);
    state.current = entry;
    return { before, entry };
  }
  if (state.scheduled.some((item) => Date.parse(item.effectiveFrom) === at)) return fail(409, 'CONFLICT', 'Shu vaqtga allaqachon qiymat rejalashtirilgan');
  // «Oldin» — shu vaqtgacha amalda bo'ladigan qiymat (joriy yoki oldingi rejalashtirilgan).
  const before = [...state.scheduled].reverse().find((item) => Date.parse(item.effectiveFrom) < at)?.value ?? state.current?.value ?? null;
  state.scheduled = [...state.scheduled, entry].sort((a, b) => Date.parse(a.effectiveFrom) - Date.parse(b.effectiveFrom));
  return { before, entry };
}

function cancelValue(state: MockSettingState | undefined, body: Record<string, unknown>, now: number): MockValue | Response {
  const at = typeof body.effectiveFrom === 'string' ? Date.parse(body.effectiveFrom) : Number.NaN;
  const index = state ? state.scheduled.findIndex((item) => Date.parse(item.effectiveFrom) === at) : -1;
  if (!state || index < 0 || at <= now) return fail(404, 'NOT_FOUND', 'Rejalashtirilgan qiymat topilmadi yoki allaqachon kuchga kirgan');
  const [removed] = state.scheduled.splice(index, 1);
  return removed;
}

const VIEW_ROLES = ['ADMIN', 'SUPERADMIN'];
const FINANCE_VIEW = ['FINANCE', 'ADMIN', 'SUPERADMIN'];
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
    const { values, error } = readPolicyBody(body);
    if (error) return error;
    const note = commentOf(body, false);
    if (note.error) return note.error;
    // Hozirgi backend `effectiveFrom` ni bilmaydi (forbidNonWhitelisted — 400); taklif — rejalashtirish.
    if (body.effectiveFrom !== undefined && realApi(cookies)) return fail(400, 'VALIDATION_ERROR', 'property effectiveFrom should not exist');
    const when = effectiveOf(body, now);
    if (when.error) return when.error;
    const keys = Object.keys(values) as PolicyKey[];
    if (keys.length === 0) return fail(400, 'VALIDATION_ERROR', 'O‘zgarish yo‘q');
    const base = policyAt(when.at);
    const merged = { ...base, ...values };
    const invalid = checkPolicy(merged, values);
    if (invalid) return invalid;
    const actor = { id: user.id, name: user.name };
    if (when.at <= now) {
      const before = policyView();
      Object.assign(LIVE_POLICY, values);
      settingsState.updatedAt = iso(now);
      settingsState.updatedBy = user.id;
      policyAudit('pricing.policy.update', actor, now, { before, after: policyView(), comment: note.comment });
      return ok({ scope: 'GLOBAL', scopeId: null, ...policyView(), updatedBy: user.id, updatedAt: iso(now) });
    }
    if (settingsState.scheduled.some((item) => Date.parse(item.effectiveFrom) === when.at)) return fail(409, 'CONFLICT', 'Shu vaqtga allaqachon sozlama rejalashtirilgan');
    const entry: MockScheduledPolicy = { values, effectiveFrom: iso(when.at), changedBy: user.id, changedByName: user.name, comment: note.comment, createdAt: iso(now) };
    settingsState.scheduled = [...settingsState.scheduled, entry].sort((a, b) => Date.parse(a.effectiveFrom) - Date.parse(b.effectiveFrom));
    const before = Object.fromEntries(keys.map((key) => [key, base[key]]));
    policyAudit('pricing.policy.update', actor, now, { before, after: { ...values }, effectiveFrom: entry.effectiveFrom, comment: note.comment });
    return ok({ scope: 'GLOBAL', scopeId: null, ...policyView(), scheduled: settingsState.scheduled });
  }),

  // Taklif: rejalashtirilgan global sozlamani bekor qilish (izoh majburiy — moliya sozlamasidagidek).
  http.post(`${POLICY}/scheduled/cancel`, async ({ request, cookies }) => {
    if (realApi(cookies)) return missing('POST /api/v1/admin/pricing/policy/scheduled/cancel');
    const { denied, user } = guard(request, cookies, WRITE_ROLES);
    if (denied) return denied;
    const failure = await broken(cookies, true);
    if (failure) return failure;
    storeOf(cookies);
    const now = nowOf(cookies);
    const body = await readBody(request);
    const note = commentOf(body, true);
    if (note.error) return note.error;
    const at = typeof body.effectiveFrom === 'string' ? Date.parse(body.effectiveFrom) : Number.NaN;
    const index = settingsState.scheduled.findIndex((item) => Date.parse(item.effectiveFrom) === at);
    if (index < 0 || at <= now) return fail(404, 'NOT_FOUND', 'Rejalashtirilgan sozlama topilmadi yoki allaqachon kuchga kirgan');
    const [removed] = settingsState.scheduled.splice(index, 1);
    policyAudit('pricing.policy.cancel', { id: user.id, name: user.name }, now, {
      cancelled: { values: removed.values, effectiveFrom: removed.effectiveFrom, changedBy: removed.changedBy }, comment: note.comment,
    });
    return ok(removed);
  }),

  // Taklif: ta'sir hisobi — tahrirdagi qiymatlar global ustiga, saqlanmaydi (BE-09 kalkulyatori).
  http.post(`${POLICY}/preview`, async ({ request, cookies }) => {
    if (realApi(cookies)) return missing('POST /api/v1/admin/pricing/policy/preview');
    const { denied } = guard(request, cookies, VIEW_ROLES);
    if (denied) return denied;
    storeOf(cookies);
    const body = await readBody(request);
    const { values, error } = readPolicyBody((body.params ?? {}) as Record<string, unknown>);
    if (error) return error;
    const params = { ...policyView(), ...values };
    if (params.taxRate + params.paymentRate >= 0.5) return fail(400, 'BAD_REQUEST', 'Soliq va to‘lov foizlari yig‘indisi 50% dan kam bo‘lishi kerak');
    const samples = Array.isArray(body.samples) ? (body.samples as Record<string, unknown>[]) : [];
    if (samples.length === 0 || samples.length > 20 || samples.some((sample) => typeof sample.basePrice !== 'number' || sample.basePrice <= 0)) {
      return fail(400, 'VALIDATION_ERROR', 'samples: 1–20 ta, basePrice > 0');
    }
    return ok({ items: samples.map((sample) => previewItem(params, sample)) });
  }),

  http.get(TARIFFS, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies, FINANCE_VIEW);
    if (denied) return denied;
    const failure = await broken(cookies, false);
    if (failure) return failure;
    storeOf(cookies);
    return ok(settingsState.tariffs.filter((row) => !row.isDeleted).sort((a, b) => Date.parse(b.effectiveFrom) - Date.parse(a.effectiveFrom) || Number(b.id) - Number(a.id)));
  }),

  http.post(TARIFFS, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies, WRITE_ROLES);
    if (denied) return denied;
    const failure = await broken(cookies, true);
    if (failure) return failure;
    const current = storeOf(cookies);
    const now = nowOf(cookies);
    const body = await readBody(request);
    const fields = ['centerBase', 'baseWeightGrams', 'perExtraKg', 'addressExtra'] as const;
    if (fields.some((key) => typeof body[key] !== 'number' || !Number.isInteger(body[key]) || body[key] < 0)) {
      return fail(400, 'VALIDATION_ERROR', 'Tarif qiymatlari butun va manfiy bo‘lmagan son bo‘lsin');
    }
    const note = commentOf(body, false);
    if (note.error) return note.error;
    // BE-09 `addTariff`: o'tgan sana ham qabul qilinadi (tekshiruv yo'q) — ekran o'tgan vaqtni o'zi taklif qilmaydi.
    const at = body.effectiveFrom === undefined ? now : typeof body.effectiveFrom === 'string' ? Date.parse(body.effectiveFrom) : Number.NaN;
    if (Number.isNaN(at)) return fail(400, 'BAD_REQUEST', 'effectiveFrom noto‘g‘ri');
    const row = {
      id: String(settingsState.tariffs.reduce((max, item) => Math.max(max, Number(item.id)), 0) + 1),
      centerBase: body.centerBase as number, baseWeightGrams: body.baseWeightGrams as number, perExtraKg: body.perExtraKg as number, addressExtra: body.addressExtra as number,
      effectiveFrom: iso(at), createdBy: user.id, createdAt: iso(now), isDeleted: false,
    };
    settingsState.tariffs.push(row);
    applyDueSettings(now);
    current.audit.unshift({
      id: `A-T-${row.id}`, createdAt: iso(now), actorId: user.id, actorName: user.name, action: 'pricing.elchi-tariff.add', entityType: 'ElchiTariff', entityId: row.id,
      meta: { centerBase: row.centerBase, baseWeightGrams: row.baseWeightGrams, perExtraKg: row.perExtraKg, addressExtra: row.addressExtra, effectiveFrom: row.effectiveFrom, comment: note.comment },
    });
    return ok(row, 201);
  }),

  // Taklif: hali kuchga kirmagan tarifni tuzatish (summa va vaqt) — kuchga kirgani o'zgarmaydi (409).
  http.put(`${TARIFFS}/:id`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies, WRITE_ROLES);
    if (denied) return denied;
    if (realApi(cookies)) return missing('PUT /api/v1/admin/pricing/elchi-tariffs/{id}');
    const failure = await broken(cookies, true);
    if (failure) return failure;
    const current = storeOf(cookies);
    const now = nowOf(cookies);
    const row = settingsState.tariffs.find((item) => item.id === String(params.id) && !item.isDeleted);
    if (!row) return fail(404, 'NOT_FOUND', 'Tarif topilmadi');
    if (Date.parse(row.effectiveFrom) <= now) return fail(409, 'CONFLICT', 'Kuchga kirgan tarif o‘zgartirilmaydi — yangi tarif kiriting');
    const body = await readBody(request);
    const fields = ['centerBase', 'baseWeightGrams', 'perExtraKg', 'addressExtra'] as const;
    if (fields.some((key) => typeof body[key] !== 'number' || !Number.isInteger(body[key]) || body[key] < 0)) {
      return fail(400, 'VALIDATION_ERROR', 'Tarif qiymatlari butun va manfiy bo‘lmagan son bo‘lsin');
    }
    const at = typeof body.effectiveFrom === 'string' ? Date.parse(body.effectiveFrom) : Number.NaN;
    if (Number.isNaN(at) || at <= now) return fail(400, 'BAD_REQUEST', 'Kuchga kirish vaqti kelajakda bo‘lsin');
    const note = commentOf(body, false);
    if (note.error) return note.error;
    const before = { centerBase: row.centerBase, baseWeightGrams: row.baseWeightGrams, perExtraKg: row.perExtraKg, addressExtra: row.addressExtra, effectiveFrom: row.effectiveFrom };
    Object.assign(row, { centerBase: body.centerBase, baseWeightGrams: body.baseWeightGrams, perExtraKg: body.perExtraKg, addressExtra: body.addressExtra, effectiveFrom: iso(at) });
    current.audit.unshift({
      id: `A-T-${row.id}-u${String(++auditCounter)}`, createdAt: iso(now), actorId: user.id, actorName: user.name, action: 'pricing.elchi-tariff.update', entityType: 'ElchiTariff', entityId: row.id,
      meta: { before, centerBase: row.centerBase, baseWeightGrams: row.baseWeightGrams, perExtraKg: row.perExtraKg, addressExtra: row.addressExtra, effectiveFrom: row.effectiveFrom, comment: note.comment },
    });
    return ok(row);
  }),

  // Taklif: rejalashtirilgan tarifni bekor qilish — yozuv auditda qoladi, ro'yxatdan chiqadi.
  http.post(`${TARIFFS}/:id/cancel`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies, WRITE_ROLES);
    if (denied) return denied;
    if (realApi(cookies)) return missing('POST /api/v1/admin/pricing/elchi-tariffs/{id}/cancel');
    const failure = await broken(cookies, true);
    if (failure) return failure;
    const current = storeOf(cookies);
    const now = nowOf(cookies);
    const row = settingsState.tariffs.find((item) => item.id === String(params.id) && !item.isDeleted);
    if (!row) return fail(404, 'NOT_FOUND', 'Tarif topilmadi');
    if (Date.parse(row.effectiveFrom) <= now) return fail(409, 'CONFLICT', 'Kuchga kirgan tarif bekor qilinmaydi');
    const note = commentOf(await readBody(request), false);
    if (note.error) return note.error;
    row.isDeleted = true;
    current.audit.unshift({
      id: `A-T-${row.id}-c${String(++auditCounter)}`, createdAt: iso(now), actorId: user.id, actorName: user.name, action: 'pricing.elchi-tariff.cancel', entityType: 'ElchiTariff', entityId: row.id,
      meta: { centerBase: row.centerBase, baseWeightGrams: row.baseWeightGrams, perExtraKg: row.perExtraKg, addressExtra: row.addressExtra, effectiveFrom: row.effectiveFrom, comment: note.comment },
    });
    return ok({ id: row.id, cancelled: true });
  }),

  http.get(FINANCE, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies, FINANCE_VIEW);
    if (denied) return denied;
    const failure = await broken(cookies, false);
    if (failure) return failure;
    const states = storeOf(cookies).finance;
    return ok(realApi(cookies) ? states.filter((state) => FINANCE_REAL.includes(state.key)) : states);
  }),

  http.put(`${FINANCE}/:key`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies, WRITE_ROLES);
    if (denied) return denied;
    const failure = await broken(cookies, true);
    if (failure) return failure;
    const current = storeOf(cookies);
    const now = nowOf(cookies);
    const key = String(params.key);
    const state = current.finance.find((item) => item.key === key && (!realApi(cookies) || FINANCE_REAL.includes(item.key)));
    if (!state) return fail(400, 'VALIDATION_ERROR', `Noma’lum sozlama: ${key}`);
    const body = await readBody(request);
    const value = body.value;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) return fail(400, 'VALIDATION_ERROR', 'value must be an integer number');
    if (key === 'markup_affiliate_share' && value > 100) return fail(400, 'VALIDATION_ERROR', 'Ulush 0–100% bo‘lsin');
    const note = commentOf(body, true);
    if (note.error) return note.error;
    const when = effectiveOf(body, now);
    if (when.error) return when.error;
    const result = setValue(state, value, when.at, now, user.id);
    if (result instanceof Response) return result;
    pushAudit({
      createdAt: iso(now), actorId: user.id, actorName: user.name, action: 'finance.setting.update', entityType: 'FinanceSetting', entityId: key,
      meta: { before: result.before, after: value, effectiveFrom: result.entry.effectiveFrom, comment: note.comment, ip: '127.0.0.1' },
    });
    return ok({ key, before: result.before, after: value, effectiveFrom: result.entry.effectiveFrom });
  }),

  http.post(`${FINANCE}/:key/cancel`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies, WRITE_ROLES);
    if (denied) return denied;
    const failure = await broken(cookies, true);
    if (failure) return failure;
    const current = storeOf(cookies);
    const now = nowOf(cookies);
    const key = String(params.key);
    const body = await readBody(request);
    const note = commentOf(body, true);
    if (note.error) return note.error;
    const removed = cancelValue(current.finance.find((item) => item.key === key), body, now);
    if (removed instanceof Response) return removed;
    pushAudit({
      createdAt: iso(now), actorId: user.id, actorName: user.name, action: 'finance.setting.cancel', entityType: 'FinanceSetting', entityId: key,
      meta: { cancelled: removed, comment: note.comment, ip: '127.0.0.1' },
    });
    return ok(removed);
  }),

  // Taklif: lid qoidalari va qo'ng'iroq vaqti (BE-27 naqshi; hozir backend kodida — 404).
  http.get(LEADS, async ({ request, cookies }) => {
    if (realApi(cookies)) return missing('GET /api/v1/admin/settings/leads');
    const { denied } = guard(request, cookies, VIEW_ROLES);
    if (denied) return denied;
    const failure = await broken(cookies, false);
    if (failure) return failure;
    return ok(storeOf(cookies).leads);
  }),

  http.put(`${LEADS}/:key`, async ({ request, cookies, params }) => {
    if (realApi(cookies)) return missing('PUT /api/v1/admin/settings/leads');
    const { denied, user } = guard(request, cookies, WRITE_ROLES);
    if (denied) return denied;
    const failure = await broken(cookies, true);
    if (failure) return failure;
    const current = storeOf(cookies);
    const now = nowOf(cookies);
    const key = String(params.key);
    const state = current.leads.find((item) => item.key === key);
    const spec = LEAD_LIMITS.get(key);
    if (!state || !spec) return fail(404, 'NOT_FOUND', 'Sozlama topilmadi');
    const body = await readBody(request);
    const value = body.value;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < spec.min || value > spec.max) {
      return fail(400, 'VALIDATION_ERROR', `Qiymat ${String(spec.min)} dan ${String(spec.max)} gacha butun son bo‘lsin`);
    }
    // TZ 8: reklama qo'ng'irog'i 09:00–18:00 dan tashqarida taqiqlangan.
    if ((key === 'upsell_window_end' && value > 1_080) || (key === 'upsell_window_start' && value < 540)) {
      return fail(400, 'VALIDATION_ERROR', 'Reklama qo‘ng‘irog‘i 09:00–18:00 oralig‘ida bo‘lsin');
    }
    const note = commentOf(body, false);
    if (note.error) return note.error;
    const when = effectiveOf(body, now);
    if (when.error) return when.error;
    const result = setValue(state, value, when.at, now, user.id);
    if (result instanceof Response) return result;
    pushAudit({
      createdAt: iso(now), actorId: user.id, actorName: user.name, action: 'lead.setting.update', entityType: 'LeadSetting', entityId: key,
      meta: { before: result.before, after: value, effectiveFrom: result.entry.effectiveFrom, comment: note.comment, ip: '127.0.0.1' },
    });
    return ok({ key, before: result.before, after: value, effectiveFrom: result.entry.effectiveFrom });
  }),

  http.post(`${LEADS}/:key/cancel`, async ({ request, cookies, params }) => {
    if (realApi(cookies)) return missing('POST /api/v1/admin/settings/leads/cancel');
    const { denied, user } = guard(request, cookies, WRITE_ROLES);
    if (denied) return denied;
    const failure = await broken(cookies, true);
    if (failure) return failure;
    const current = storeOf(cookies);
    const now = nowOf(cookies);
    const key = String(params.key);
    const body = await readBody(request);
    const note = commentOf(body, false);
    if (note.error) return note.error;
    const removed = cancelValue(current.leads.find((item) => item.key === key), body, now);
    if (removed instanceof Response) return removed;
    pushAudit({
      createdAt: iso(now), actorId: user.id, actorName: user.name, action: 'lead.setting.cancel', entityType: 'LeadSetting', entityId: key,
      meta: { cancelled: removed, comment: note.comment, ip: '127.0.0.1' },
    });
    return ok(removed);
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
