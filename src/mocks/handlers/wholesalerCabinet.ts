import { http } from 'msw';
import { hasContract } from '../../features/wholesalers/lib/wholesalerRules';
import { db, type MockCabinetDocument } from '../db';
import { mockDelivery, mockPricing, type MockAdminProduct } from '../fixtures/adminProducts';
import type { MockInboundWholesaler, MockShipment } from '../fixtures/inbound';
import type { MockAccount } from '../fixtures/users';
import { profileExtras } from '../fixtures/wholesalerProfile';
import { MOCK_PRODUCT_SALES, MOCK_SALES_STATS, mockProductReturns, mockWholesalerMoney } from '../fixtures/wholesalerFinance';
import { samplePdf } from '../samplePdf';
import { API, fail, ok, pageOf, tashkentDate } from '../utils';
import { currentMockUser } from './auth';
import { skuOf, warehouseStockRows } from './warehouse';
import { mockShipmentTimes } from './wholesalerShipmentCard';

/**
 * Optovik kabineti (FE-23): BE-30 `/wholesaler/*` qoidalari (`wholesaler-cabinet.controller.ts`, `wholesaler-cabinet.service.ts`)
 * — optovik JWT foydalanuvchisidan (`ownerUserId`), yozuv yo'q — profil 404, boshqa yo'llar 403; mahsulot taklifi faqat
 * shartnomali, rad etilmagan va to'xtatilmagan optovikka; postavka — faqat faol optovik va faol o'z mahsuloti.
 * Raqamlar admin (FE-25) va ombor (FE-16) mocklari bilan bitta manbadan. Taklif endpointlari —
 * docs/api-taklif/fe-23-optovik-kabineti.md.
 */
const ROLE = 'WHOLESALER';
const DAY = /^\d{4}-\d{2}-\d{2}$/;

type Guarded = { denied: Response; user: null; wholesaler: null } | { denied: null; user: MockAccount; wholesaler: MockInboundWholesaler };

const ownerOf = (user: MockAccount) => db.inbound.wholesalers.find((item) => item.ownerUserId === user.id) ?? null;

/** Kabinet yo'llari: faqat optovik; yozuv yo'q — 403 (backend `ownWholesaler`), `active` — faqat faol optovik. */
export function guard(request: Request, cookies: Record<string, string>, options: { active?: boolean } = {}): Guarded {
  const user = currentMockUser(request, cookies);
  if (!user) return { denied: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan'), user: null, wholesaler: null };
  if (user.role !== ROLE) return { denied: fail(403, 'FORBIDDEN', 'Bu bo‘lim optovik uchun'), user: null, wholesaler: null };
  const wholesaler = ownerOf(user);
  if (!wholesaler) return { denied: fail(403, 'FORBIDDEN', 'Optovik yozuvi yo‘q — ro‘yxatni yakunlang (POST /wholesaler/profile)'), user: null, wholesaler: null };
  if (options.active && wholesaler.status !== 'ACTIVE') {
    return { denied: fail(403, 'FORBIDDEN', `Optovik holati ${wholesaler.status} — admin tasdig‘idan keyin`), user: null, wholesaler: null };
  }
  return { denied: null, user, wholesaler };
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const linkOf = (name: string) => ({ url: `https://files.elchi.example/signed/${name}`, expiresAt: new Date(Date.now() + 10 * 60_000).toISOString() });

/** `WholesalerProfileDto` + taklif maydonlari (rahbar, kabinet, holat sababi, bank so'rovi, hujjat so'rovi). */
export function cabinetProfile(item: MockInboundWholesaler) {
  return {
    id: item.id, name: item.name, slug: `${item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${item.id}`, status: item.status,
    legalType: item.legalType, tin: item.tin, bankName: item.bankName, bankAccount: item.bankAccount, bankMfo: item.bankMfo,
    contractNumber: item.contractNumber, contractDate: item.contractDate, phone: item.phone, address: item.address, description: item.description,
    ownerUserId: item.ownerUserId, contractVersion: item.contractVersion, contractAcceptedAt: item.contractAcceptedAt, moderationNote: item.moderationNote,
    createdAt: item.createdAt, directorName: item.directorName, cabinet: item.cabinet, statusChangedAt: item.statusChangedAt, statusChangedBy: item.statusChangedBy,
    suspendReason: item.suspendReason, bankChangeRequest: item.bankChangeRequest, documentRequest: item.documentRequest ?? null,
    // Profil takliflari (optovik-profil): shartnoma fayli va rekvizit o'zgartirish so'rovi.
    ...profileExtras(item),
  };
}

// ── Mahsulotlar ─────────────────────────────────────────────────────────────

const ownProducts = (wholesaler: MockInboundWholesaler) => db.adminProducts.filter((item) => item.shopId === wholesaler.id && item.status !== 'ARCHIVED');

/** BE-30 `withoutMarket`: bozor narxi va admin uchun mock maydonlari berilmaydi. */
/** Admin uchun mock maydonlari — optovik javobida yo'q (BE-30 `withoutMarket`). */
const HIDDEN_PRODUCT_KEYS = ['marketTotal', 'marketSource', 'marketCheckedAt', 'results', 'stock', 'shop', 'fixedMaxSalePrice', 'priceQueuedAt', 'deliveryModeSource', 'certificate'] as const;

function productView(product: MockAdminProduct) {
  const view: Record<string, unknown> = { ...product };
  HIDDEN_PRODUCT_KEYS.forEach((key) => delete view[key]);
  // Taklif §4: «Narx — mijoz ko'radi» — tasdiqlangan narx yoki tizim tavsiyasi, ko'rinadigan yetkazish va rejim.
  const layer = db.categoryPolicies[product.categoryId ?? ''] ?? {};
  const listPrice = product.basePrice && product.weightGrams ? {
    customer: product.approvedPrice ?? mockPricing(product, {}, layer).calculation.recommended,
    recommended: product.approvedPrice === null,
    delivery: mockDelivery(product, layer).visibleCenter,
    deliveryMode: product.deliveryMode,
  } : null;
  // Taklif §7: sotuvchi ustama bilan qo'ya oladigan eng yuqori narx (kartadagi izoh).
  return { ...view, listPrice, maxSalePrice: product.fixedMaxSalePrice };
}

function ownProduct(wholesaler: MockInboundWholesaler, id: unknown) {
  const product = db.adminProducts.find((item) => item.id === String(id));
  if (!product) return { error: fail(404, 'NOT_FOUND', 'Mahsulot topilmadi'), product: null };
  if (product.shopId !== wholesaler.id) return { error: fail(403, 'FORBIDDEN', 'Boshqa optovikning mahsuloti'), product: null };
  return { error: null, product };
}

/** `GET …/pricing` (NRX-2): admin hisobi, ichki siyosat, tarif, yaxlitlanmagan tavsiya va eng katta haqsiz. */
function pricingView(product: MockAdminProduct, price?: number) {
  const full = mockPricing(product, { price }, db.categoryPolicies[product.categoryId ?? ''] ?? {});
  const calculation: Record<string, unknown> = { ...full.calculation };
  delete calculation.recommendedBaseExact;
  const evaluation: Record<string, unknown> | null = full.evaluation ? { ...full.evaluation } : null;
  if (evaluation) delete evaluation.maxAffiliateFee;
  return { productId: product.id, basePrice: product.basePrice, affiliateFee: product.affiliateFee, calculation, evaluation, approvedPrice: full.approvedPrice, priceStatus: full.priceStatus };
}

interface Problem { field: string; message: string }

/** `CreateProductDto` (optovik taklifi): nom, bazaviy narx, og'irlik va o'lcham, kamida bitta rasm. */
function validateProposal(body: Record<string, unknown>): Problem[] {
  const problems: Problem[] = [];
  const positive = (field: string, label: string) => {
    if (!Number.isSafeInteger(body[field]) || Number(body[field]) <= 0) problems.push({ field, message: `${label} musbat butun son bo‘lishi kerak` });
  };
  if (!text(body.name)) problems.push({ field: 'name', message: 'name bo‘sh bo‘lmasligi kerak' });
  positive('basePrice', 'basePrice');
  positive('weightGrams', 'weightGrams');
  positive('lengthMm', 'lengthMm');
  positive('widthMm', 'widthMm');
  positive('heightMm', 'heightMm');
  if (!Array.isArray(body.images) || !body.images.length) problems.push({ field: 'images', message: 'Kamida bitta rasm kerak' });
  if (body.categoryId !== undefined && !db.categories.some((item) => item.id === String(body.categoryId))) problems.push({ field: 'categoryId', message: 'Kategoriya topilmadi' });
  // Backend kabi (`forbidNonWhitelisted`): optovik admin belgilarini yubora olmaydi.
  const allowed = ['name', 'categoryId', 'description', 'basePrice', 'weightGrams', 'lengthMm', 'widthMm', 'heightMm', 'imageUrl', 'images', 'subtitle', 'affiliateFee'];
  Object.keys(body).filter((key) => !allowed.includes(key)).forEach((field) => problems.push({ field, message: `property ${field} should not exist` }));
  return problems;
}

const invalid = (problems: Problem[]) => fail(400, 'VALIDATION_ERROR', problems[0].message, undefined, { details: problems });

// ── Panel ───────────────────────────────────────────────────────────────────

const awaiting = (shipment: MockShipment) => shipment.status === 'DECLARED' || shipment.status === 'IN_TRANSIT';

/**
 * `GET /wholesaler/dashboard`: optovikning har varianti — ombor (inventory), «Yo'lda» (e'lon qilingan postavka), «Mijozga
 * yo'lda», sotilgan, qaytgan (moliya hisobi) va brak. Tasdiqlanmagan mahsulot ham — nollar bilan.
 */
export function cabinetDashboard(wholesaler: MockInboundWholesaler) {
  const stock = warehouseStockRows(wholesaler.id);
  const shipments = db.inbound.shipments.filter((item) => item.wholesalerId === wholesaler.id && awaiting(item));
  const products = new Map<string, { name: string }>();
  ownProducts(wholesaler).forEach((item) => products.set(item.id, { name: item.name }));
  db.inbound.skus.filter((item) => item.wholesalerId === wholesaler.id).forEach((item) => products.set(item.productId, { name: item.name }));
  const rows = [...products.entries()].sort(([a], [b]) => Number(a) - Number(b)).map(([productId, { name }]) => {
    const sku = db.inbound.skus.find((item) => item.productId === productId);
    const row = stock.find((item) => item.productId === productId);
    const sales = MOCK_PRODUCT_SALES[productId];
    return {
      productId, productName: name, variantId: sku?.variantId ?? `${productId}01`, sku: `SKU-${productId}`,
      onHand: row?.onHand ?? 0, reserved: row?.reserved ?? 0, available: row?.available ?? 0,
      inTransit: shipments.reduce((sum, item) => sum + item.items.filter((entry) => entry.productId === productId).reduce((total, entry) => total + entry.declaredQty, 0), 0),
      outForDelivery: sales?.inTransit ?? 0, sold: sales?.sold ?? 0, returned: sales?.returned ?? 0, defective: sku?.defect ?? 0,
    };
  });
  const keys = ['onHand', 'reserved', 'available', 'inTransit', 'outForDelivery', 'sold', 'returned', 'defective'] as const;
  const stockTotals = Object.fromEntries(keys.map((key) => [key, rows.reduce((sum, row) => sum + row[key], 0)])) as Record<(typeof keys)[number], number>;
  const money = mockWholesalerMoney(wholesaler.id);
  return { stock: rows, stockTotals, money: { held: money?.held ?? 0, payable: money?.payable ?? 0, paid: money?.paid ?? 0 } };
}

// ── Taklif §7–§8: sotuv, qaytganlar, partiyalar ─────────────────────────────

/** Partiya = qabul qilingan postavka; qoldiq eng yangisidan taqsimlanadi (eski partiya avval chiqadi). */
export function cabinetLots(wholesaler: MockInboundWholesaler, productId?: string | null) {
  const received = db.inbound.shipments
    .filter((item) => item.wholesalerId === wholesaler.id && item.receivedAt && (item.status === 'RECEIVED' || item.status === 'DISCREPANCY'))
    .sort((a, b) => Date.parse(b.receivedAt ?? '') - Date.parse(a.receivedAt ?? ''));
  const left = new Map(db.inbound.skus.filter((item) => item.wholesalerId === wholesaler.id).map((item) => [item.productId, item.onHand]));
  return received.flatMap((shipment) => shipment.items.map((line) => {
    const accepted = (line.receivedQty ?? line.declaredQty) - (line.defectiveQty ?? 0);
    const onHand = Math.min(Math.max(0, accepted), left.get(line.productId) ?? 0);
    left.set(line.productId, (left.get(line.productId) ?? 0) - onHand);
    return {
      id: `${shipment.id}-${line.productId}`, number: shipment.number, shipmentId: shipment.id, productId: line.productId, productName: line.productName,
      receivedAt: shipment.receivedAt ?? shipment.createdAt, declared: line.declaredQty, received: line.receivedQty ?? line.declaredQty, defective: line.defectiveQty ?? 0,
      onHand, status: onHand > 0 ? 'ON_SALE' : 'EMPTY', expiryDate: line.expiryDate, daysLeft: null, saleUntil: null, cell: line.cell,
    };
  })).filter((lot) => !productId || lot.productId === productId);
}

function salesOf(product: MockAdminProduct, from: string, to: string) {
  const stats = MOCK_SALES_STATS[product.id];
  const price = product.basePrice ?? 0;
  if (!stats || product.status !== 'ACTIVE') {
    return { from, to, orders: 0, delivered: 0, refused: 0, saleRate: null, inProgress: { warehouse: 0, transit: 0 }, cancelled: 0, credited: { amount: 0, units: 0, unitPrice: price, reversedOrders: [] }, lifetime: { units: 0, amount: 0 } };
  }
  const units = stats.delivered - stats.reversed.length;
  const decided = stats.delivered + stats.refused;
  return {
    from, to, orders: stats.orders, delivered: stats.delivered, refused: stats.refused, saleRate: decided ? Math.round((stats.delivered / decided) * 100) : null,
    inProgress: { warehouse: stats.warehouse, transit: stats.transit }, cancelled: stats.cancelled,
    credited: { amount: units * price, units, unitPrice: price, reversedOrders: stats.reversed },
    lifetime: { units: stats.lifetime, amount: stats.lifetime * price },
  };
}

// ── Postavkalar ─────────────────────────────────────────────────────────────

const SHIPMENT_FILTERS = ['DECLARED', 'IN_TRANSIT', 'RECEIVED', 'DISCREPANCY', 'CANCELLED'];

function shipmentMatches(item: MockShipment, url: URL): boolean {
  const search = text(url.searchParams.get('search')).toLowerCase();
  const from = url.searchParams.get('expectedFrom');
  const to = url.searchParams.get('expectedTo');
  const receivedOn = url.searchParams.get('receivedOn');
  if (search && !item.number.toLowerCase().includes(search) && !item.items.some((row) => row.productName.toLowerCase().includes(search) || (row.barcode ?? '').includes(search))) return false;
  if (from && item.expectedAt < from) return false;
  if (to && item.expectedAt > to) return false;
  if (receivedOn && (!item.receivedAt || tashkentDate(Date.parse(item.receivedAt)) !== receivedOn)) return false;
  return true;
}

function nextShipmentId() {
  return Math.max(0, ...db.inbound.shipments.map((item) => Number(item.id))) + 1;
}

/** Taklif §6 (OMB-3): muddatli kategoriyada qatorga partiya va yaroqlilik muddati. */
interface ShipmentLine { productId: string; quantity: number; batch: string | null; expiryDate: string | null }

function readLines(wholesaler: MockInboundWholesaler, value: unknown): { error: Response | null; lines: ShipmentLine[] } {
  const rows = Array.isArray(value) ? (value as { productId?: unknown; quantity?: unknown; batch?: unknown; expiryDate?: unknown }[]) : [];
  if (!rows.length || rows.length > 100) return { error: fail(400, 'VALIDATION_ERROR', 'Postavkada 1…100 mahsulot bo‘lishi kerak'), lines: [] };
  if (new Set(rows.map((row) => String(row.productId))).size !== rows.length) return { error: fail(400, 'VALIDATION_ERROR', 'Mahsulot takrorlangan'), lines: [] };
  for (const row of rows) {
    if (!Number.isSafeInteger(row.quantity) || Number(row.quantity) < 1) return { error: fail(400, 'VALIDATION_ERROR', 'Soni musbat butun son bo‘lishi kerak'), lines: [] };
    const product = db.adminProducts.find((item) => item.id === String(row.productId));
    if (!product || product.shopId !== wholesaler.id) return { error: fail(400, 'VALIDATION_ERROR', `Mahsulot ${String(row.productId)} topilmadi`), lines: [] };
    // Backend matni (wholesaler-shipments.controller): «… hali tasdiqlanmagan (PENDING_REVIEW) — postavka faqat tasdiqlangan mahsulotga».
    if (product.status !== 'ACTIVE' || product.isBlocked) return { error: fail(400, 'VALIDATION_ERROR', `«${product.name}» hali tasdiqlanmagan (${product.isBlocked ? 'BLOCKED' : product.status}) — postavka faqat tasdiqlangan mahsulotga`), lines: [] };
    if (row.expiryDate !== undefined && !(typeof row.expiryDate === 'string' && DAY.test(row.expiryDate))) return { error: fail(400, 'VALIDATION_ERROR', 'expiryDate YYYY-MM-DD bo‘lishi kerak'), lines: [] };
  }
  return {
    error: null,
    lines: rows.map((row) => ({
      productId: String(row.productId),
      quantity: Number(row.quantity),
      batch: typeof row.batch === 'string' && row.batch.trim() ? row.batch.trim().slice(0, 64) : null,
      expiryDate: typeof row.expiryDate === 'string' ? row.expiryDate : null,
    })),
  };
}

function shipmentItems(id: string, lines: ShipmentLine[]) {
  return lines.map((line, index) => {
    const sku = skuOf(line.productId);
    const product = db.adminProducts.find((item) => item.id === line.productId);
    return {
      id: `${id}${index + 1}`, productId: line.productId, productName: product?.name ?? sku?.name ?? '', variantId: sku?.variantId ?? `${line.productId}01`,
      sku: `SKU-${line.productId}`, barcode: sku?.barcode ?? null, declaredQty: line.quantity, receivedQty: null, defectiveQty: null,
      batch: line.batch, expiryDate: line.expiryDate, cell: null, expiryTracked: sku?.expiryTracked ?? false,
    };
  });
}

function ownShipment(wholesaler: MockInboundWholesaler, id: unknown) {
  const shipment = db.inbound.shipments.find((item) => item.id === String(id));
  if (!shipment || shipment.wholesalerId !== wholesaler.id) return null;
  return shipment;
}

// ── Akt-sverka (BE-33) ──────────────────────────────────────────────────────

function settlementsOf(wholesaler: MockInboundWholesaler) {
  const act = mockWholesalerMoney(wholesaler.id)?.lastAct;
  if (!act) return [];
  return [{
    id: act.id, number: act.code, wholesalerId: wholesaler.id, periodStart: act.periodFrom, periodEnd: act.periodTo, returnWindowDays: 10,
    status: 'READY', totalAmount: act.transfer, exportedTotal: null, debtDeducted: 0, exportedAt: null, itemsCount: 0, createdAt: act.preparedAt, paidAt: null, paidBy: null,
  }];
}

export const wholesalerCabinetHandlers = [
  // Profil: yozuv yo'q — 404 (ro'yxatni kabinetda yakunlash).
  http.get(`${API}/wholesaler/profile`, ({ request, cookies }) => {
    const user = currentMockUser(request, cookies);
    if (!user) return fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan');
    if (user.role !== ROLE) return fail(403, 'FORBIDDEN', 'Bu bo‘lim optovik uchun');
    const wholesaler = ownerOf(user);
    if (!wholesaler) return fail(404, 'NOT_FOUND', 'Optovik yozuvi yo‘q — ro‘yxatni yakunlang (rekvizitlar)');
    if (wholesaler.cabinet) wholesaler.cabinet = { ...wholesaler.cabinet, openedAt: wholesaler.cabinet.openedAt ?? new Date().toISOString(), lastActiveAt: new Date().toISOString() };
    return ok(cabinetProfile(wholesaler));
  }),

  // Ro'yxatni yakunlash / rad etilganni qayta yuborish. Boshqa holatda — o'sha yozuv o'zgarmaydi.
  http.post(`${API}/wholesaler/profile`, async ({ request, cookies }) => {
    const user = currentMockUser(request, cookies);
    if (!user) return fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan');
    if (user.role !== ROLE) return fail(403, 'FORBIDDEN', 'Bu bo‘lim optovik uchun');
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const problems = validateRequisites(body);
    if (problems.length) return invalid(problems);
    if (text(body.contractVersion) !== WHOLESALER_CONTRACT_VERSION || text(body.consentVersion) !== '1.0') {
      return fail(400, 'OFFER_NOT_ACCEPTED', 'Komissiya shartnomasi va rozilikning joriy versiyasini qabul qiling');
    }
    const existing = ownerOf(user);
    if (existing && existing.status !== 'REJECTED') return ok(cabinetProfile(existing));
    if (db.inbound.wholesalers.some((item) => item.tin === text(body.tin) && item.status !== 'REJECTED' && item !== existing)) {
      return fail(409, 'CONFLICT', 'Bu STIR bilan optovik allaqachon bor');
    }
    const saved = saveSelfWholesaler(user, body, existing);
    return ok(cabinetProfile(saved), existing ? 200 : 201);
  }),

  // Taklif §3: admin kiritgan optovik shartnomani kabinetda elektron imzolaydi.
  http.post(`${API}/wholesaler/contract/accept`, async ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    if (text(body.contractVersion) !== WHOLESALER_CONTRACT_VERSION || text(body.consentVersion) !== '1.0') {
      return fail(400, 'OFFER_NOT_ACCEPTED', 'Komissiya shartnomasi va rozilikning joriy versiyasini qabul qiling');
    }
    if (wholesaler.status === 'REJECTED' || wholesaler.status === 'SUSPENDED') return fail(403, 'FORBIDDEN', `Optovik holati ${wholesaler.status}`);
    wholesaler.contractVersion = WHOLESALER_CONTRACT_VERSION;
    wholesaler.contractAcceptedAt = new Date().toISOString();
    // Qog'oz shartnomasi yo'q (raqam/sana bo'sh) — elektron imzo shartnoma bo'ladi: `OPT-E-<id>`, sana — bugun (o'zi
    // ro'yxatdan o'tgandagi kabi); bo'lmasa `hasContract` yopiq qolib, imzodan keyin ham mahsulot qo'shib bo'lmasdi.
    if (!hasContract(wholesaler)) {
      wholesaler.contractNumber = `OPT-E-${wholesaler.id}`;
      wholesaler.contractDate = tashkentDate();
    }
    wholesaler.history.push({ id: `H-${wholesaler.id}-${wholesaler.history.length + 1}-${Date.now()}`, at: wholesaler.contractAcceptedAt, actorName: wholesaler.name, action: 'wholesaler.contract.accept', meta: { contractVersion: WHOLESALER_CONTRACT_VERSION } });
    return ok(cabinetProfile(wholesaler));
  }),

  http.post(`${API}/wholesaler/contract/link`, ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    if (!wholesaler.contractVersion) return fail(409, 'CONFLICT', 'Elektron shartnoma yo‘q — qog‘oz shartnoma');
    return ok(linkOf(`komissiya-shartnomasi-${wholesaler.contractVersion}.pdf`));
  }),

  http.get(`${API}/wholesaler/dashboard`, ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    return denied ?? ok(cabinetDashboard(wholesaler));
  }),

  // ── Mahsulotlar ──
  http.get(`${API}/wholesaler/products`, ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const items = ownProducts(wholesaler).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || Number(b.id) - Number(a.id)).map(productView);
    const page = pageOf(items, url, 20);
    return ok({ ...page, totalPages: Math.max(1, Math.ceil(page.total / page.limit)) });
  }),

  // Taklif §5: yaratishdan oldingi tizim hisobi (formada) — kategoriya qatlami va yetkazish rejimi bilan.
  http.get(`${API}/wholesaler/products/pricing-preview`, ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const basePrice = Number(url.searchParams.get('basePrice'));
    const weightGrams = Number(url.searchParams.get('weightGrams'));
    if (!Number.isSafeInteger(basePrice) || basePrice <= 0 || !Number.isSafeInteger(weightGrams) || weightGrams <= 0) {
      return fail(400, 'VALIDATION_ERROR', 'basePrice va weightGrams musbat butun son bo‘lishi kerak');
    }
    const categoryId = url.searchParams.get('categoryId');
    const draft = { ...db.adminProducts[0], id: 'preview', shopId: wholesaler.id, categoryId, basePrice, weightGrams, approvedPrice: null, priceStatus: null, affiliateFee: null, deliveryModeSource: 'GLOBAL' as const, marketTotal: null };
    return ok({ ...pricingView(draft), productId: null });
  }),

  http.post(`${API}/wholesaler/products/media`, async ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    if (!hasContract(wholesaler) || !['ACTIVE', 'PENDING'].includes(wholesaler.status)) return fail(403, 'FORBIDDEN', 'Mahsulot taklifi yopiq: shartnoma yo‘q yoki optovik to‘xtatilgan');
    const form = await request.formData().catch(() => null);
    const file = form?.get('file');
    if (!(file instanceof File)) return fail(400, 'VALIDATION_ERROR', 'Fayl tanlanmagan');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return fail(400, 'VALIDATION_ERROR', 'Faqat JPEG, PNG yoki WEBP rasm');
    if (file.size > 10 * 1024 * 1024) return fail(400, 'VALIDATION_ERROR', 'Rasm 10 MB dan katta');
    const name = `${Date.now().toString(36)}-${file.name.replace(/[^\w.-]+/g, '-')}`;
    return ok({ url: `https://cdn.elchi.example/products/${name}`, type: 'IMAGE', fileName: file.name, contentType: file.type, size: file.size }, 201);
  }),

  http.post(`${API}/wholesaler/products`, async ({ request, cookies }) => {
    const { denied, user, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    if (wholesaler.status === 'REJECTED' || wholesaler.status === 'SUSPENDED') return fail(403, 'FORBIDDEN', `Optovik holati ${wholesaler.status} — mahsulot taklif qilib bo‘lmaydi`);
    if (!hasContract(wholesaler)) return fail(403, 'FORBIDDEN', 'Komissiya shartnomasi yo‘q — mahsulot taklif qilib bo‘lmaydi (OPT-1)');
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const problems = validateProposal(body);
    if (problems.length) return invalid(problems);
    const id = String(Math.max(...db.adminProducts.map((item) => Number(item.id))) + 1);
    const now = new Date().toISOString();
    const images = (body.images as unknown[]).filter((url): url is string => typeof url === 'string');
    const base = db.adminProducts.find((item) => item.id === '506') ?? db.adminProducts[0];
    const created: MockAdminProduct = {
      ...base, id, shopId: wholesaler.id, ownerUserId: user.id, name: text(body.name), slug: `${text(body.name).toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${id}`,
      status: 'PENDING_REVIEW', categoryId: typeof body.categoryId === 'string' || typeof body.categoryId === 'number' ? String(body.categoryId) : null, description: text(body.description) || null,
      subtitle: text(body.subtitle) || null, basePrice: Number(body.basePrice), weightGrams: Number(body.weightGrams), lengthMm: Number(body.lengthMm),
      widthMm: Number(body.widthMm), heightMm: Number(body.heightMm), images, imageUrl: text(body.imageUrl) || images[0] || null,
      // BE-30: sotuvchi haqi va admin belgilari optovikdan olinmaydi — admin tasdiqda belgilaydi.
      affiliateFee: null, approvedPrice: null, price: 0, priceStatus: null, isBlocked: false, moderationNote: null, mxikCode: null, packageCode: null,
      createdAt: now, updatedAt: now, submittedAt: now, statusChangedAt: now, statusChangedBy: null, createdByName: wholesaler.name, createdByRole: 'WHOLESALER',
      certificate: null, stock: null, results: null, hasVideo: false, marketTotal: null, marketSource: null, marketCheckedAt: null, priceQueuedAt: now,
      deliveryMode: 'PARTIAL', deliveryModeSource: 'GLOBAL', fixedMaxSalePrice: null,
    };
    db.adminProducts.unshift(created);
    db.productAudit.push({ id: `A-${id}-1`, entityId: id, at: now, actorName: wholesaler.name, action: 'product.create', meta: { status: 'PENDING_REVIEW' } });
    return ok(productView(created), 201);
  }),

  // Taklif §7: mahsulot bo'yicha sotuv (davr) va qaytganlar.
  http.get(`${API}/wholesaler/products/:id/sales`, ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const { error, product } = ownProduct(wholesaler, params.id);
    if (error) return error;
    const url = new URL(request.url);
    const from = url.searchParams.get('from') ?? '';
    const to = url.searchParams.get('to') ?? '';
    if (!DAY.test(from) || !DAY.test(to) || from > to) return fail(400, 'VALIDATION_ERROR', 'from va to — YYYY-MM-DD, from ≤ to');
    return ok(salesOf(product, from, to));
  }),
  http.get(`${API}/wholesaler/products/:id/returns`, ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const { error, product } = ownProduct(wholesaler, params.id);
    if (error) return error;
    return ok(product.status === 'ACTIVE' ? mockProductReturns(product.id) : { items: [], defective: 0 });
  }),
  // Taklif §8: partiyalar (postavka bo'yicha qoldiq va yaroqlilik muddati).
  http.get(`${API}/wholesaler/stock/lots`, ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    return ok({ items: cabinetLots(wholesaler, new URL(request.url).searchParams.get('productId')) });
  }),
  http.get(`${API}/wholesaler/products/:id/pricing`, ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const { error, product } = ownProduct(wholesaler, params.id);
    if (error) return error;
    const url = new URL(request.url);
    const price = url.searchParams.has('price') ? Number(url.searchParams.get('price')) : undefined;
    if (price !== undefined && (!Number.isSafeInteger(price) || price < 0)) return fail(400, 'VALIDATION_ERROR', 'price butun son bo‘lishi kerak');
    if (product.basePrice === null || !product.weightGrams) return fail(400, 'VALIDATION_ERROR', 'Bazaviy narx yoki og‘irlik yo‘q — hisoblab bo‘lmaydi');
    return ok(pricingView(product, price));
  }),

  http.get(`${API}/wholesaler/products/:id`, ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const { error, product } = ownProduct(wholesaler, params.id);
    return error ?? ok(productView(product));
  }),

  // ── Postavkalar ──
  http.get(`${API}/wholesaler/shipments`, ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    if (status && !SHIPMENT_FILTERS.includes(status)) return fail(400, 'VALIDATION_ERROR', 'status noto‘g‘ri');
    const filtered = db.inbound.shipments
      .filter((item) => item.wholesalerId === wholesaler.id && shipmentMatches(item, url))
      .sort((a, b) => Number(b.id) - Number(a.id));
    const counts = Object.fromEntries(SHIPMENT_FILTERS.map((key) => [key, filtered.filter((item) => item.status === key).length]));
    const page = pageOf(filtered.filter((item) => !status || item.status === status), url, 20);
    return ok({ ...page, items: page.items.map((item) => ({ ...item, ...mockShipmentTimes(item) })), counts });
  }),

  http.post(`${API}/wholesaler/shipments`, async ({ request, cookies }) => {
    const { denied, user, wholesaler } = guard(request, cookies, { active: true });
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as { expectedAt?: unknown; note?: unknown; items?: unknown };
    const expectedAt = text(body.expectedAt);
    if (!DAY.test(expectedAt)) return fail(400, 'VALIDATION_ERROR', 'expectedAt YYYY-MM-DD bo‘lishi kerak');
    // Taklif §6: o'tgan kelish sanasi rad etiladi (backend hozir faqat formatni tekshiradi).
    if (expectedAt < tashkentDate()) return invalid([{ field: 'expectedAt', message: 'Kelish sanasi bugundan oldin bo‘lmaydi' }]);
    const { error, lines } = readLines(wholesaler, body.items);
    if (error) return error;
    const id = String(nextShipmentId());
    const created: MockShipment = {
      id, number: `P-${id.padStart(4, '0')}`, wholesalerId: wholesaler.id, wholesalerName: wholesaler.name, status: 'DECLARED', expectedAt,
      note: text(body.note) || null, declaredBy: user.id, declaredByName: wholesaler.name, declaredByRole: 'WHOLESALER',
      receivedBy: null, receivedByName: null, receivedAt: null, receiveComment: null, createdAt: new Date().toISOString(), items: shipmentItems(id, lines),
    };
    db.inbound.shipments.unshift(created);
    return ok(created, 201);
  }),

  // Taklif §6: «Jo'natdim» — e'lon qilingan ariza «Yo'lda».
  http.post(`${API}/wholesaler/shipments/:id/in-transit`, ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies, { active: true });
    if (denied) return denied;
    const shipment = ownShipment(wholesaler, params.id);
    if (!shipment) return fail(404, 'NOT_FOUND', 'Postavka topilmadi');
    if (shipment.status !== 'DECLARED' && shipment.status !== 'IN_TRANSIT') return fail(409, 'CONFLICT', `Postavka holati ${shipment.status}`);
    shipment.status = 'IN_TRANSIT';
    return ok(shipment);
  }),

  // Taklif §6: qabulgacha bekor qilish (sabab bilan).
  http.post(`${API}/wholesaler/shipments/:id/cancel`, async ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies, { active: true });
    if (denied) return denied;
    const shipment = ownShipment(wholesaler, params.id);
    if (!shipment) return fail(404, 'NOT_FOUND', 'Postavka topilmadi');
    if (!awaiting(shipment)) return fail(409, 'CONFLICT', 'Qabul qilingan postavka bekor qilinmaydi');
    const body = (await request.json().catch(() => ({}))) as { reason?: unknown };
    if (!text(body.reason)) return invalid([{ field: 'reason', message: 'Bekor qilish sababi majburiy' }]);
    Object.assign(shipment, { status: 'CANCELLED', cancelReason: text(body.reason), cancelledAt: new Date().toISOString() });
    return ok(shipment);
  }),

  // Taklif §6: qabulgacha tahrirlash (sana, miqdor, izoh).
  http.patch(`${API}/wholesaler/shipments/:id`, async ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies, { active: true });
    if (denied) return denied;
    const shipment = ownShipment(wholesaler, params.id);
    if (!shipment) return fail(404, 'NOT_FOUND', 'Postavka topilmadi');
    if (shipment.status !== 'DECLARED') return fail(409, 'CONFLICT', 'Faqat e’lon qilingan (hali jo‘natilmagan) ariza tahrirlanadi');
    const body = (await request.json().catch(() => ({}))) as { expectedAt?: unknown; note?: unknown; items?: unknown };
    const expectedAt = text(body.expectedAt);
    if (!DAY.test(expectedAt)) return fail(400, 'VALIDATION_ERROR', 'expectedAt YYYY-MM-DD bo‘lishi kerak');
    const { error, lines } = readLines(wholesaler, body.items);
    if (error) return error;
    Object.assign(shipment, { expectedAt, note: text(body.note) || null, items: shipmentItems(shipment.id, lines) });
    return ok(shipment);
  }),

  http.get(`${API}/wholesaler/shipments/:id/act.pdf`, ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const shipment = ownShipment(wholesaler, params.id);
    if (!shipment) return fail(404, 'NOT_FOUND', 'Postavka topilmadi');
    if (shipment.status !== 'RECEIVED' && shipment.status !== 'DISCREPANCY') return fail(409, 'CONFLICT', 'Akt qabuldan keyin tuziladi');
    const lines = shipment.items.map((item) => `${item.productName}: ${item.declaredQty} / ${(item.receivedQty ?? 0) - (item.defectiveQty ?? 0)} / ${item.defectiveQty ?? 0}`);
    return new Response(samplePdf([`Qabul akti ${shipment.number}`, wholesaler.name, ...lines]).buffer as ArrayBuffer, {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="qabul-akti-${shipment.number}.pdf"` },
    });
  }),

  http.get(`${API}/wholesaler/shipments/:id`, ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const shipment = ownShipment(wholesaler, params.id);
    return shipment ? ok(shipment) : fail(404, 'NOT_FOUND', 'Postavka topilmadi');
  }),

  // ── Yopiq hujjatlar ──
  http.get(`${API}/wholesaler/documents`, ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    return denied ?? ok(cabinetDocumentsOf(wholesaler));
  }),

  http.post(`${API}/wholesaler/documents/upload-policy`, async ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    if (body.kind !== 'KYC' && body.kind !== 'CERTIFICATE') return fail(400, 'VALIDATION_ERROR', 'kind noto‘g‘ri');
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(text(body.contentType))) return fail(400, 'VALIDATION_ERROR', 'Faqat PDF, JPEG yoki PNG');
    if (!Number.isSafeInteger(body.size) || Number(body.size) <= 0 || Number(body.size) > 10 * 1024 * 1024) return fail(400, 'VALIDATION_ERROR', 'Fayl 10 MB dan katta');
    const objectKey = `private-uploads/${wholesaler.id}/${Date.now().toString(36)}-${text(body.fileName).replace(/[^\w.-]+/g, '-')}`;
    db.cabinetUploads.set(objectKey, { contentType: text(body.contentType), size: Number(body.size) });
    return ok({ url: '/api/v1/mock-storage/private', fields: { key: objectKey, policy: 'mock' }, objectKey, expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(), maxSize: 10 * 1024 * 1024 });
  }),

  // Yopiq joy (MinIO) o'rniga: imzolangan POST policy — mockda shu manzil qabul qiladi.
  http.post(`${API}/mock-storage/private`, () => new Response(null, { status: 204 })),

  http.post(`${API}/wholesaler/documents`, async ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const upload = db.cabinetUploads.get(text(body.objectKey));
    if (!upload) return fail(400, 'VALIDATION_ERROR', 'Fayl yuklanmagan yoki muddati o‘tgan');
    if (body.kind === 'CERTIFICATE') {
      const { error } = ownProduct(wholesaler, body.productId);
      if (error) return fail(400, 'VALIDATION_ERROR', 'Sertifikat uchun o‘z mahsulotingiz kerak');
    }
    db.cabinetUploads.delete(text(body.objectKey));
    const document: MockCabinetDocument = {
      id: String(9000 + db.cabinetDocuments.length + 1), wholesalerId: wholesaler.id, kind: body.kind === 'CERTIFICATE' ? 'CERTIFICATE' : 'KYC',
      productId: body.kind === 'CERTIFICATE' ? String(body.productId) : null, fileName: text(body.fileName) || 'hujjat.pdf',
      contentType: upload.contentType as MockCabinetDocument['contentType'], size: upload.size, createdAt: new Date().toISOString(),
    };
    db.cabinetDocuments.push(document);
    return ok(document, 201);
  }),

  http.post(`${API}/wholesaler/documents/:id/link`, ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const document = cabinetDocumentsOf(wholesaler).find((item) => item.id === String(params.id));
    return document ? ok(linkOf(document.fileName)) : fail(404, 'NOT_FOUND', 'Hujjat topilmadi');
  }),

  // ── Akt-sverka (FE-24 sahifasi; bosh sahifa banneri) ──
  http.get(`${API}/wholesaler/settlements`, ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    const items = settlementsOf(wholesaler).filter((item) => !status || item.status === status);
    const page = pageOf(items, url);
    return ok({ ...page, totalPages: Math.max(1, Math.ceil(page.total / page.limit)) });
  }),

  http.get(`${API}/wholesaler/settlements/:id`, ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const settlement = settlementsOf(wholesaler).find((item) => item.id === String(params.id));
    if (!settlement) return fail(404, 'NOT_FOUND', 'Akt topilmadi');
    return ok({ settlement: { ...settlement, items: [] }, acceptedAt: null, acceptedBy: null, acceptedAmount: null, disputes: [] });
  }),
];

// ── Ro'yxat (OPT-1) ─────────────────────────────────────────────────────────

/** Joriy komissiya shartnomasi versiyasi (mock `GET /legal/documents/wholesaler-contract`). */
export const WHOLESALER_CONTRACT_VERSION = '1.0';

/** `CompleteWholesalerProfileDto` rekvizitlari (class-validator xabarlari bilan). */
export function validateRequisites(body: Record<string, unknown>): Problem[] {
  const problems: Problem[] = [];
  const check = (field: string, valid: boolean, message: string) => {
    if (!valid) problems.push({ field, message });
  };
  check('name', text(body.name).length > 0, 'name bo‘sh bo‘lmasligi kerak');
  check('legalType', body.legalType === 'LEGAL_ENTITY' || body.legalType === 'SOLE_PROPRIETOR', 'legalType noto‘g‘ri');
  check('tin', /^\d{9}$/.test(text(body.tin)), 'STIR 9 raqamdan iborat bo‘lishi kerak');
  check('bankName', text(body.bankName).length > 0, 'bankName bo‘sh bo‘lmasligi kerak');
  check('bankAccount', /^\d{20}$/.test(text(body.bankAccount)), 'Hisob raqami 20 raqamdan iborat bo‘lishi kerak');
  check('bankMfo', /^\d{5}$/.test(text(body.bankMfo)), 'MFO 5 raqamdan iborat bo‘lishi kerak');
  return problems;
}

/** O'zi ro'yxatdan o'tgan optovik: PENDING, elektron shartnoma `OPT-E-<id>`, sana — bugun (BE-30 `selfRegister`). */
export function saveSelfWholesaler(user: MockAccount, body: Record<string, unknown>, existing: MockInboundWholesaler | null = null): MockInboundWholesaler {
  const now = new Date().toISOString();
  const requisites = {
    name: text(body.name), legalType: body.legalType as MockInboundWholesaler['legalType'], tin: text(body.tin), bankName: text(body.bankName),
    bankAccount: text(body.bankAccount), bankMfo: text(body.bankMfo), address: text(body.address) || null, description: text(body.description) || null,
    directorName: text(body.directorName) || null, status: 'PENDING' as const, contractVersion: WHOLESALER_CONTRACT_VERSION, contractAcceptedAt: now,
    contractDate: tashkentDate(), moderationNote: null, statusChangedAt: now,
  };
  if (existing) {
    Object.assign(existing, requisites);
    existing.history.push({ id: `H-${existing.id}-${existing.history.length + 1}-${Date.now()}`, at: now, actorName: existing.name, action: 'wholesaler.resubmit', meta: {} });
    return existing;
  }
  const id = String(Math.max(...db.inbound.wholesalers.map((item) => Number(item.id))) + 1);
  const created: MockInboundWholesaler = {
    ...requisites, id, contractNumber: `OPT-E-${id}`, ownerUserId: user.id, phone: user.phone, createdAt: now, createdBy: null, statusChangedBy: null,
    suspendReason: null, bankChangeRequest: null, acts: [], contractFile: null, documentRequest: null,
    cabinet: { phone: user.phone, invitedAt: now, openedAt: now, lastActiveAt: now },
    history: [{ id: `H-${id}-1`, at: now, actorName: text(body.name), action: 'wholesaler.self-register', meta: {} }],
  };
  db.inbound.wholesalers.push(created);
  return created;
}

// ── Hujjatlar ───────────────────────────────────────────────────────────────

/** Yuklangan KYC va sertifikatlar + mahsulot sertifikatlari (admin moderatsiyasi ko'radigan). */
function cabinetDocumentsOf(wholesaler: MockInboundWholesaler) {
  const certificates = db.adminProducts.filter((product) => product.shopId === wholesaler.id && product.certificate).map((product) => ({
    id: `C-${product.id}`, wholesalerId: wholesaler.id, kind: 'CERTIFICATE' as const, productId: product.id, fileName: product.certificate?.name ?? '',
    contentType: 'application/pdf' as const, size: 240_000, createdAt: product.certificate?.uploadedAt ?? wholesaler.createdAt,
  }));
  return [...db.cabinetDocuments.filter((item) => item.wholesalerId === wholesaler.id).reverse(), ...certificates];
}
