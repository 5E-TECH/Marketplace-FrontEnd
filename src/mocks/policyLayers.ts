import type { DeliveryMode } from '../features/adminProducts/model/adminProductTypes';
import { db } from './db';
import { GLOBAL_POLICY, mockPricingParams, TARIFF, type MockAdminProduct, type MockPolicyLayer } from './fixtures/adminProducts';
import { deliveryView, elchiTariffFor } from './pricingCalculator';
import { applyDueSettings, currentMockClock } from './settingsStore';

/**
 * Narx siyosati darajalari (FE-48): global → kategoriya → mahsulot (backend `pricing.service.ts` `paramsFor`,
 * `setPolicy`, `assertVisibleWithinTariff`). Kategoriya qatlami — `db.categoryPolicies`; mahsulot qatlami — yetkazish
 * rejimi mahsulot maydonida (`deliveryModeSource = PRODUCT`), ko'rinadigan summalar — `db.productPolicies`.
 * Rejalashtirilgan o'zgarish (`effectiveFrom`) — taklif (docs/api-taklif/fe-48-narx-darajalari.md): `db.layerSchedule`.
 */

export type LayerScope = 'CATEGORY' | 'PRODUCT';

/** Mahsulot darajasidagi summalar (null — yuqori darajadan). */
export interface MockProductLayer {
  visibleCenter?: number | null;
  visibleAddress?: number | null;
}

/** Taklif: kelajakdagi vaqtdan kuchga kiradigan daraja o'zgarishi. */
export interface MockLayerChange {
  scope: LayerScope;
  scopeId: string;
  values: Record<string, unknown>;
  effectiveFrom: string;
  changedBy: string;
  changedByName: string;
  comment: string | null;
  createdAt: string;
}

/** Backend `PARAM_KEYS` — `policyView` va kategoriya DTO si shu kalitlar bilan. */
export const PARAM_KEYS = ['kSale70', 'kSale100', 'targetMargin', 'taxRate', 'paymentRate', 'callCenterFee', 'affiliateCoef', 'adCost', 'markupCapPercent', 'deliveryMode', 'visibleCenter', 'visibleAddress'] as const;
/** `ProductPricePolicyDto` (PickType): mahsulotda faqat rejim va summalar. */
export const PRODUCT_KEYS = ['deliveryMode', 'visibleCenter', 'visibleAddress'] as const;

/** E2E server soati (`mockNow`) — sozlama handleri eslab qolgan; yo'q bo'lsa haqiqiy soat. */
export const layerNow = () => currentMockClock() ?? Date.now();

const productOf = (id: string) => db.adminProducts.find((product) => product.id === id);

/** Mahsulotning o'z qatlami: rejim — mahsulot maydonida, summalar — `db.productPolicies`. */
export function productLayerOf(product: MockAdminProduct): Record<(typeof PRODUCT_KEYS)[number], unknown> {
  const own = db.productPolicies[product.id] ?? {};
  return {
    deliveryMode: product.deliveryModeSource === 'PRODUCT' ? product.deliveryMode : null,
    visibleCenter: own.visibleCenter ?? null,
    visibleAddress: own.visibleAddress ?? null,
  };
}

/** Qatlamga yozish (backend: yuborilgan kalit — `null` bo'lsa ham — yoziladi, yuborilmagani o'zgarmaydi). */
export function writeLayer(scope: LayerScope, scopeId: string, values: Record<string, unknown>): void {
  if (scope === 'CATEGORY') {
    db.categoryPolicies[scopeId] = { ...db.categoryPolicies[scopeId], ...values };
    return;
  }
  const product = productOf(scopeId);
  if (!product) return;
  const own = { ...db.productPolicies[scopeId] };
  if (values.visibleCenter !== undefined) own.visibleCenter = values.visibleCenter as number | null;
  if (values.visibleAddress !== undefined) own.visibleAddress = values.visibleAddress as number | null;
  db.productPolicies[scopeId] = own;
  if (values.deliveryMode !== undefined) {
    const mode = values.deliveryMode as DeliveryMode | null;
    product.deliveryModeSource = mode ? 'PRODUCT' : 'GLOBAL';
    product.deliveryMode = mode ?? mockPricingParams({ deliveryMode: product.deliveryMode, deliveryModeSource: 'GLOBAL' }, categoryLayerOf(product)).deliveryMode;
  }
}

/** Vaqti kelgan rejalashtirilgan daraja o'zgarishlari kuchga kiradi (eng eskisi birinchi). */
export function applyDueLayers(now = layerNow()): void {
  applyDueSettings(now);
  const due = db.layerSchedule.filter((item) => Date.parse(item.effectiveFrom) <= now).sort((a, b) => Date.parse(a.effectiveFrom) - Date.parse(b.effectiveFrom));
  if (!due.length) return;
  db.layerSchedule = db.layerSchedule.filter((item) => !due.includes(item));
  for (const item of due) {
    writeLayer(item.scope, item.scopeId, item.values);
    db.layerMeta[`${item.scope}:${item.scopeId}`] = { updatedBy: item.changedBy, updatedAt: item.effectiveFrom };
  }
}

const categoryLayerOf = (product: Pick<MockAdminProduct, 'categoryId'>): MockPolicyLayer => db.categoryPolicies[product.categoryId ?? ''] ?? {};

/**
 * Narx hisobi uchun qatlam: kategoriya + mahsulot summalari (rejim — `mockPricingParams` mahsulot maydonidan oladi).
 * Barcha narx handlerlari (admin narxi, sotuvchi offeri, operator yetkazish summasi) shu bilan hisoblaydi.
 */
export function layerOf(product: MockAdminProduct): MockPolicyLayer {
  applyDueLayers();
  const layer: Record<string, unknown> = { ...categoryLayerOf(product) };
  const own = db.productPolicies[product.id] ?? {};
  if (own.visibleCenter !== null && own.visibleCenter !== undefined) layer.visibleCenter = own.visibleCenter;
  if (own.visibleAddress !== null && own.visibleAddress !== undefined) layer.visibleAddress = own.visibleAddress;
  return layer;
}

// ── DTO tekshiruvi (class-validator xabarlari, backend `pricing.dto.ts`) ──

const MAX_MONEY = 999_999_999_999;
const decimals = (value: number) => (String(value).split('.')[1] ?? '').length;

interface NumberRule { min: number; max: number; places: number | null }
const RULES: Record<string, NumberRule> = {
  kSale70: { min: 0, max: MAX_MONEY, places: 2 },
  kSale100: { min: 0, max: MAX_MONEY, places: 2 },
  targetMargin: { min: 0, max: MAX_MONEY, places: null },
  callCenterFee: { min: 0, max: MAX_MONEY, places: null },
  adCost: { min: 0, max: MAX_MONEY, places: null },
  visibleCenter: { min: 0, max: MAX_MONEY, places: null },
  visibleAddress: { min: 0, max: MAX_MONEY, places: null },
  taxRate: { min: 0, max: 0.5, places: 4 },
  paymentRate: { min: 0, max: 0.5, places: 4 },
  affiliateCoef: { min: 0, max: 100, places: 3 },
  markupCapPercent: { min: 0, max: 100, places: 2 },
};

/** Birinchi xato xabari (backend `ValidationPipe` kabi) yoki `null`. */
export function dtoError(body: Record<string, unknown>, keys: readonly string[]): string | null {
  for (const key of keys) {
    const value = body[key];
    if (value === undefined || value === null) continue;
    if (key === 'deliveryMode') {
      if (value !== 'SEPARATE' && value !== 'PARTIAL' && value !== 'FREE') return 'deliveryMode must be one of the following values: SEPARATE, PARTIAL, FREE';
      continue;
    }
    const rule = RULES[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) return rule.places === null ? `${key} must be an integer number` : `${key} must be a number conforming to the specified constraints`;
    if (rule.places === null && !Number.isInteger(value)) return `${key} must be an integer number`;
    if (rule.places !== null && decimals(value) > rule.places) return `${key} must be a number conforming to the specified constraints`;
    if (value < rule.min) return `${key} must not be less than ${String(rule.min)}`;
    if (value > rule.max) return `${key} must not be greater than ${String(rule.max)}`;
  }
  const comment = body.comment;
  if (comment !== undefined && comment !== null) {
    if (typeof comment !== 'string') return 'comment must be a string';
    if (comment.trim().length < 3) return 'comment must be longer than or equal to 3 characters';
    if (comment.trim().length > 500) return 'comment must be shorter than or equal to 500 characters';
  }
  return null;
}

/**
 * Backend `assertVisibleWithinTariff`: shu daraja yozgan summa tarifdan oshmaydi (kategoriya — bazaviy og'irlik,
 * mahsulot — o'z og'irligi); eshikkacha yuborilsa va natijaviy rejim qisman bo'lsa — eshikkacha = markazgacha +
 * eshik qo'shimchasi (yangi qatlam bilan hisoblangan).
 */
export function tariffError(scope: LayerScope, scopeId: string, next: Record<string, unknown>, sent: Record<string, unknown>): string | null {
  const ownCenter = next.visibleCenter as number | null | undefined;
  const ownAddress = next.visibleAddress as number | null | undefined;
  if ((ownCenter === null || ownCenter === undefined) && (ownAddress === null || ownAddress === undefined)) return null;
  const product = scope === 'PRODUCT' ? productOf(scopeId) : undefined;
  const weight = product?.weightGrams ?? TARIFF.baseWeightGrams;
  const center = elchiTariffFor(TARIFF, weight, false);
  const address = elchiTariffFor(TARIFF, weight, true);
  if (ownCenter !== null && ownCenter !== undefined && ownCenter > center) return `Ko‘rinadigan yetkazish (markazgacha) Elchi tarifidan (${String(center)}) oshmaydi`;
  if (ownAddress !== null && ownAddress !== undefined && ownAddress > address) return `Ko‘rinadigan yetkazish (eshikkacha) Elchi tarifidan (${String(address)}) oshmaydi`;
  if (sent.visibleAddress === null || sent.visibleAddress === undefined) return null;
  const merged: Record<string, unknown> = { ...GLOBAL_POLICY };
  const layers = scope === 'CATEGORY' ? [next] : [product ? categoryLayerOf(product) : {}, next];
  layers.forEach((layer) => Object.entries(layer).forEach(([key, value]) => { if (value !== null && value !== undefined) merged[key] = value; }));
  const params = mockPricingParams({ deliveryMode: merged.deliveryMode as DeliveryMode, deliveryModeSource: 'GLOBAL' }, merged);
  const view = deliveryView(params, TARIFF, weight);
  if (params.deliveryMode === 'PARTIAL' && sent.visibleAddress !== view.visibleAddress) {
    return `Eshikkacha ko‘rinadigan summa markazgacha + eshik qo‘shimchasi bo‘lishi kerak: ${String(view.visibleAddress)}`;
  }
  return null;
}

/** Backend `policyView`: hamma kalit (yo'g'i — null), kim va qachon o'zgartirgan. */
export function layerView(scope: LayerScope, scopeId: string, values: Record<string, unknown>) {
  const audited = db.policyAudit.find((entry) => entry.entityId === scopeId && entry.meta.scope === scope && entry.action === 'pricing.policy.update');
  const meta = db.layerMeta[`${scope}:${scopeId}`] ?? (audited ? { updatedBy: audited.actorId, updatedAt: audited.createdAt } : null);
  return {
    scope,
    scopeId,
    ...Object.fromEntries(PARAM_KEYS.map((key) => [key, values[key] ?? null])),
    updatedBy: meta?.updatedBy ?? null,
    updatedAt: meta?.updatedAt ?? null,
  };
}
