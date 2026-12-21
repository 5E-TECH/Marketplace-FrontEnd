import { http, type HttpHandler } from 'msw';
import { db } from '../db';
import {
  applyDueLayers,
  dtoErrors,
  layerView,
  PARAM_KEYS,
  PRODUCT_KEYS,
  productLayerOf,
  tariffError,
  writeLayer,
  type FieldError,
  type LayerScope,
  type MockLayerChange,
} from '../policyLayers';
import { noteMockClock } from '../settingsStore';
import { API, fail, ok } from '../utils';
import { currentMockUser } from './auth';

/**
 * Narx siyosati darajalari (FE-48, BE-09): kategoriya va mahsulot qatlami. Backend b0e9ab7 dagidek
 * (`admin-pricing.controller.ts`, `pricing.service.ts` `setPolicy`): ko'rish — ADMIN, SUPERADMIN; kategoriyani
 * o'zgartirish — SUPERADMIN, mahsulotni — ADMIN va SUPERADMIN; izoh majburiy (3–500); `forbidNonWhitelisted`
 * (`effectiveFrom` — 400 «should not exist»: rejalashtirish faqat global darajada); tarif tekshiruvi; audit
 * `pricing.policy.update` (kutib yoziladi). Mahsulot qatlamini o'qish endpointi yo'q — 404.
 *
 * Taklif (docs/api-taklif/fe-48-narx-darajalari.md): `GET …/policy/products/{id}`, kategoriya va mahsulotda
 * `effectiveFrom` va `scheduled` — faqat `mockSettingsApi=taklif` cookie bilan (taklif qabul qilinsa ekran tayyor).
 */
type Cookies = Record<string, string>;

const VIEW_ROLES = ['ADMIN', 'SUPERADMIN'];
const proposal = (cookies: Cookies) => cookies.mockSettingsApi === 'taklif';

/** Server soati: e2e `mockNow` cookie (narx sozlamasi handleri bilan bir xil). */
function nowOf(cookies: Cookies): number {
  const at = cookies.mockNow ? Date.parse(cookies.mockNow) : Number.NaN;
  if (!Number.isNaN(at)) noteMockClock(at);
  return Number.isNaN(at) ? Date.now() : at;
}

function guard(request: Request, cookies: Cookies, roles: readonly string[]) {
  const user = currentMockUser(request, cookies);
  if (!user) return { denied: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan'), user: null };
  if (!roles.includes(user.role)) return { denied: fail(403, 'FORBIDDEN', 'Bu amal uchun ruxsat yetarli emas'), user: null };
  return { denied: null, user };
}

const readBody = async (request: Request): Promise<Record<string, unknown>> => {
  const body: unknown = await request.json().catch(() => null);
  return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
};

/** `ValidationPipe` xatosi: `message` — massiv, `details[]` — maydon va xabar (backend `HttpExceptionFilter`). */
function invalid(errors: readonly FieldError[]): Response {
  return fail(400, 'VALIDATION_ERROR', errors[0][1], undefined, {
    message: errors.map(([, error]) => error),
    details: errors.map(([field, error]) => ({ field, error })),
  });
}

const scheduledOf = (scope: LayerScope, scopeId: string) => db.layerSchedule
  .filter((item) => item.scope === scope && item.scopeId === scopeId)
  .sort((a, b) => Date.parse(a.effectiveFrom) - Date.parse(b.effectiveFrom))
  .map((item) => ({ values: { ...item.values }, effectiveFrom: item.effectiveFrom, changedBy: item.changedBy, changedByName: item.changedByName, comment: item.comment, createdAt: item.createdAt }));

const currentOf = (scope: LayerScope, scopeId: string): Record<string, unknown> | null => {
  if (scope === 'CATEGORY') return db.categoryPolicies[scopeId] ? { ...db.categoryPolicies[scopeId] } : null;
  const product = db.adminProducts.find((item) => item.id === scopeId);
  if (!product) return null;
  const own = productLayerOf(product);
  return Object.values(own).some((value) => value !== null) || db.productPolicies[scopeId] ? own : null;
};

function respond(scope: LayerScope, scopeId: string, cookies: Cookies) {
  const values = currentOf(scope, scopeId) ?? {};
  return { ...layerView(scope, scopeId, values), ...(proposal(cookies) ? { scheduled: scheduledOf(scope, scopeId) } : {}) };
}

/** Backend `setPolicy` + taklif `effectiveFrom`: tekshiruv, yozish yoki rejalashtirish, audit. */
async function setLayer(scope: LayerScope, scopeId: string, request: Request, cookies: Cookies, user: { id: string; name: string }) {
  const body = await readBody(request);
  const keys: readonly string[] = scope === 'CATEGORY' ? PARAM_KEYS : PRODUCT_KEYS;
  const errors = dtoErrors(body, keys, proposal(cookies) ? ['effectiveFrom'] : []);
  if (errors.length) return invalid(errors);
  // Mahsulot borligi — DTO tekshiruvidan keyin (backend: gateway 400, so'ng katalog 404).
  if (scope === 'PRODUCT' && !db.adminProducts.some((item) => item.id === scopeId)) return fail(404, 'NOT_FOUND', 'Mahsulot topilmadi');
  const now = nowOf(cookies);
  applyDueLayers(now);
  let at = now;
  if (body.effectiveFrom !== undefined && body.effectiveFrom !== null) {
    at = typeof body.effectiveFrom === 'string' ? Date.parse(body.effectiveFrom) : Number.NaN;
    if (Number.isNaN(at)) return fail(400, 'VALIDATION_ERROR', 'Kuchga kirish vaqti noto‘g‘ri');
    if (at < now - 60_000) return fail(400, 'VALIDATION_ERROR', 'O‘tgan vaqtga rejalashtirib bo‘lmaydi');
  }
  const sent = Object.fromEntries(keys.filter((key) => body[key] !== undefined).map((key) => [key, body[key]]));
  const existing = currentOf(scope, scopeId);
  const next = { ...existing, ...sent };
  if (scope === 'CATEGORY') {
    const tax = Number(next.taxRate ?? 0);
    const pay = Number(next.paymentRate ?? 0);
    if ((next.taxRate != null || next.paymentRate != null) && tax + pay >= 0.5) return fail(400, 'VALIDATION_ERROR', 'Soliq va to‘lov foizlari yig‘indisi 50% dan kam bo‘lishi kerak');
  }
  const tariff = tariffError(scope, scopeId, next, sent);
  if (tariff) return fail(400, 'VALIDATION_ERROR', tariff);
  const comment = String(body.comment).trim();
  const iso = new Date(now).toISOString();
  const audit = (meta: Record<string, unknown>) => {
    db.policyAudit.unshift({
      id: `A-P-${scope}-${scopeId}-${String(db.policyAudit.length + 1)}`, createdAt: iso, actorId: user.id, actorName: user.name, action: 'pricing.policy.update',
      entityType: scope === 'PRODUCT' ? 'Product' : 'PricePolicy', entityId: scopeId, meta: { scope, before: null, after: null, ...meta, comment, ip: '127.0.0.1' },
    });
    // Mahsulot kartasidagi «Audit» ham shu yozuvni ko'radi (backendda bitta jadval: entityType Product).
    if (scope === 'PRODUCT') db.productAudit.unshift({ id: `A-${scopeId}-${String(now)}-${String(db.productAudit.length)}`, entityId: scopeId, at: iso, actorName: user.name, action: 'pricing.policy.update', meta: { scope, ...meta, comment } });
  };
  if (at > now) {
    const entry: MockLayerChange = { scope, scopeId, values: sent, effectiveFrom: new Date(at).toISOString(), changedBy: user.id, changedByName: user.name, comment, createdAt: iso };
    db.layerSchedule = [...db.layerSchedule.filter((item) => !(item.scope === scope && item.scopeId === scopeId && item.effectiveFrom === entry.effectiveFrom)), entry];
    audit({ before: existing ? layerView(scope, scopeId, existing) : null, after: layerView(scope, scopeId, next), effectiveFrom: entry.effectiveFrom });
    return ok(respond(scope, scopeId, cookies));
  }
  const before = existing ? layerView(scope, scopeId, existing) : null;
  writeLayer(scope, scopeId, sent);
  db.layerMeta[`${scope}:${scopeId}`] = { updatedBy: user.id, updatedAt: iso };
  const after = layerView(scope, scopeId, currentOf(scope, scopeId) ?? {});
  audit({ before, after });
  return ok(after);
}

export const priceLevelsHandlers: HttpHandler[] = [
  http.get(`${API}/admin/pricing/policy/categories/:id`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies, VIEW_ROLES);
    if (denied) return denied;
    applyDueLayers(nowOf(cookies));
    return ok(respond('CATEGORY', String(params.id), cookies));
  }),

  http.put(`${API}/admin/pricing/policy/categories/:id`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies, ['SUPERADMIN']);
    if (denied) return denied;
    return setLayer('CATEGORY', String(params.id), request, cookies, user);
  }),

  // Taklif: mahsulot qatlami (backend b0e9ab7 da yo'q — 404).
  http.get(`${API}/admin/pricing/policy/products/:id`, ({ request, cookies, params }) => {
    if (!proposal(cookies)) return fail(404, 'NOT_FOUND', `Cannot GET /api/v1/admin/pricing/policy/products/${String(params.id)}`);
    const { denied } = guard(request, cookies, VIEW_ROLES);
    if (denied) return denied;
    applyDueLayers(nowOf(cookies));
    const id = String(params.id);
    if (!db.adminProducts.some((item) => item.id === id)) return fail(404, 'NOT_FOUND', 'Mahsulot topilmadi');
    return ok(respond('PRODUCT', id, cookies));
  }),

  http.put(`${API}/admin/products/:id/price-policy`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies, VIEW_ROLES);
    if (denied) return denied;
    return setLayer('PRODUCT', String(params.id), request, cookies, user);
  }),
];
