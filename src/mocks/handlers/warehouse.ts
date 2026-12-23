import { http } from 'msw';
import { saleUntil } from '../../features/inbound/lib/expiry';
import { SHIPMENT_STATUSES, type ShipmentAuthorRole } from '../../features/inbound/model/inboundTypes';
import { db } from '../db';
import type { MockLot, MockShipment, MockShipmentItem } from '../fixtures/inbound';
import type { MockMovement } from '../fixtures/skuCells';
import { samplePdf } from '../samplePdf';
import { API, fail, ok, pageOf, tashkentDate } from '../utils';
import { currentMockUser } from './auth';
import { findCell, receiveIntoCell } from './cellPlacements';

/**
 * Ombor: postavka e'loni va qabuli (FE-16) — BE-17 (PR #132) qoidalari: e'lonni omborchi, admin yoki superadmin
 * optovik nomidan ochadi (mahsulot shu optovikniki, CPA, faol); qabul — faqat omborchi va superadmin, hamma qator
 * bitta so'rovda; qoldiqqa yaroqli soni (kelgan − brak); muddat kiritilsa — partiya, sotuvdan chiqish = muddat − 60
 * kun; farq yoki brak — DISCREPANCY; takroriy qabul — o'sha natija. Taklif maydonlari — docs/api-taklif/fe-16-ombor.md.
 */
const STAFF_ROLES = ['ADMIN', 'SUPERADMIN', 'WAREHOUSE'];
const ID = /^[1-9]\d{0,18}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const CELL = /^[A-Za-z0-9][A-Za-z0-9-]{0,31}$/;

export function guard(request: Request, cookies: Record<string, string>, roles = STAFF_ROLES) {
  const user = currentMockUser(request, cookies);
  if (!user) return { denied: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan'), user: null };
  if (!roles.includes(user.role)) return { denied: fail(403, 'FORBIDDEN', 'Bu amal sizning rolingizga ruxsat etilmagan'), user: null };
  return { denied: null, user };
}

const inbound = () => db.inbound;
const findShipment = (id: unknown) => inbound().shipments.find((item) => item.id === String(id));
/** Mahsulot SKU si: FE-16 fixture'ida yo'q bo'lsa — admin mahsulotidan (Namuna Savdo) yaratiladi. */
export function skuOf(productId: string) {
  const found = inbound().skus.find((item) => item.productId === productId);
  if (found) return found;
  const product = db.adminProducts.find((item) => item.id === productId);
  if (!product) return undefined;
  const created = {
    productId, variantId: `${productId}01`, name: product.name, barcode: `4780012${productId}000`, cell: null, wholesalerId: product.shopId,
    status: product.status === 'ACTIVE' && product.cpaEnabled ? 'ACTIVE' as const : 'PENDING_REVIEW' as const, expiryTracked: product.isBad,
    onHand: 0, reserved: 0, defect: 0, reservedTomorrow: 0,
  };
  inbound().skus.push(created);
  return created;
}
/** JSON qiymati — satr yoki son bo'lsa matn, aks holda bo'sh. */
const text = (value: unknown) => (typeof value === 'string' || typeof value === 'number' ? String(value) : '');

/** Sotuvdan chiqqan (sotuv oxiri o'tgan) partiya «mavjud»ga kirmaydi. */
export const isBlocked = (lot: MockLot, today = tashkentDate()) => saleUntil(lot.expiryDate) < today;
export const lotDto = (lot: MockLot) => ({ ...lot, sellableUntil: saleUntil(lot.expiryDate), blocked: isBlocked(lot) });
export const blockedOf = (variantId: string) => inbound().lots.filter((lot) => lot.variantId === variantId && isBlocked(lot)).reduce((sum, lot) => sum + lot.quantity, 0);

/** Admin mahsulotlari ro'yxatiga qo'shimcha: boshqa optoviklarning (Namuna Farm) SKU lari — `shopId` bo'yicha. */
export function inboundProductRecords(shopId: string) {
  return inbound().skus.filter((item) => item.wholesalerId === shopId).map((item) => ({
    id: item.productId, shopId: item.wholesalerId, name: item.name, status: item.status, isBlocked: false, cpaEnabled: true,
    approvedPrice: null, isBad: item.expiryTracked, expiryTracked: item.expiryTracked, images: [], createdAt: '2027-01-05T05:00:00.000Z',
  }));
}

/**
 * `GET /admin/inventory/stock` — omborchi ko'rinishi (BE-16, BE-17 `cell`, `blocked`, BE-57 `defect` — b0e9ab7) + taklif
 * maydonlari: `reservedToday`, `reservedTomorrow` (FE-16), turkum, og'irlik, muddat kuzatiladimi (FE-39).
 */
export function warehouseStockRows(shopId?: string | null) {
  const data = inbound();
  return data.skus.filter((item) => (item.onHand > 0 || item.defect > 0) && (!shopId || item.wholesalerId === shopId)).map((item) => {
    const blocked = blockedOf(item.variantId);
    return {
      shopId: item.wholesalerId, shopName: data.wholesalers.find((entry) => entry.id === item.wholesalerId)?.name ?? null,
      warehouseId: '1', warehouseName: 'Toshkent ombori', warehouseActive: true, variantId: item.variantId, productId: item.productId,
      productName: item.name, variantName: null, sku: `SKU-${item.productId}`, catalogMissing: false, barcode: item.barcode, cell: item.cell,
      onHand: item.onHand, reserved: item.reserved, available: Math.max(0, item.onHand - item.reserved - blocked), blocked, lowStockThreshold: 5,
      defect: item.defect, reservedToday: item.reserved - item.reservedTomorrow, reservedTomorrow: item.reservedTomorrow,
      // Taklif (FE-39 §1): turkum, og'irlik, muddat kuzatiladimi.
      categoryName: item.category ?? null, weightKg: item.weightKg ?? null, expiryTracked: item.expiryTracked,
    };
  });
}

/** Harakatlar jurnali (BE-16 `stock_movement`): qabul, tuzatish va ko'chirish yozadi (FE-39 «Harakatlar»). */
export function recordMovement(entry: Omit<MockMovement, 'id' | 'createdAt'>) {
  const movement: MockMovement = {
    ...entry, id: String(Math.max(0, ...inbound().movements.map((item) => Number(item.id))) + 1), createdAt: new Date().toISOString(),
  };
  inbound().movements.push(movement);
  return movement;
}

function nextId() {
  return Math.max(0, ...inbound().shipments.map((item) => Number(item.id))) + 1;
}

export const warehouseHandlers = [
  http.get(`${API}/admin/inventory/shipments`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    const wholesalerId = url.searchParams.get('wholesalerId');
    if (status && !SHIPMENT_STATUSES.some((item) => item === status)) return fail(400, 'VALIDATION_ERROR', 'status noto‘g‘ri');
    const items = inbound().shipments
      .filter((item) => (!status || item.status === status) && (!wholesalerId || item.wholesalerId === wholesalerId))
      .sort((a, b) => Number(b.id) - Number(a.id));
    const { items: list, total, page, limit } = pageOf(items, url, 20);
    return ok({ items: list, total, page, limit });
  }),

  http.get(`${API}/admin/inventory/shipments/:id`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const shipment = findShipment(params.id);
    return shipment ? ok(shipment) : fail(404, 'NOT_FOUND', 'Postavka topilmadi');
  }),

  http.post(`${API}/admin/inventory/shipments`, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as { wholesalerId?: unknown; expectedAt?: unknown; note?: unknown; items?: unknown };
    const wholesaler = inbound().wholesalers.find((item) => item.id === text(body.wholesalerId));
    if (!wholesaler) return fail(400, 'VALIDATION_ERROR', 'Optovik topilmadi');
    const expectedAt = typeof body.expectedAt === 'string' ? body.expectedAt : '';
    if (!DAY.test(expectedAt)) return fail(400, 'VALIDATION_ERROR', 'expectedAt YYYY-MM-DD bo‘lishi kerak');
    const rows = Array.isArray(body.items) ? (body.items as { productId?: unknown; quantity?: unknown }[]) : [];
    if (!rows.length) return fail(400, 'VALIDATION_ERROR', 'Kamida bitta mahsulot kerak');
    if (new Set(rows.map((row) => text(row.productId))).size !== rows.length) return fail(400, 'VALIDATION_ERROR', 'Mahsulot takrorlangan');
    for (const row of rows) {
      if (!Number.isSafeInteger(row.quantity) || Number(row.quantity) < 1) return fail(400, 'VALIDATION_ERROR', 'Soni musbat butun son bo‘lishi kerak');
      const product = skuOf(text(row.productId));
      if (!product || product.status !== 'ACTIVE') return fail(400, 'VALIDATION_ERROR', `Mahsulot ${text(row.productId)} topilmadi yoki faol varianti yo‘q`);
      if (product.wholesalerId !== wholesaler.id) return fail(400, 'VALIDATION_ERROR', `Mahsulot ${product.productId} boshqa optovikniki`);
    }
    const id = String(nextId());
    const created: MockShipment = {
      id, number: `P-${id.padStart(4, '0')}`, wholesalerId: wholesaler.id, wholesalerName: wholesaler.name, status: 'DECLARED', expectedAt,
      note: typeof body.note === 'string' && body.note.trim() ? body.note.trim() : null,
      declaredBy: user.id, declaredByName: user.name, declaredByRole: user.role as ShipmentAuthorRole,
      receivedBy: null, receivedByName: null, receivedAt: null, receiveComment: null, createdAt: new Date().toISOString(),
      items: rows.map((row, index): MockShipmentItem => {
        const product = skuOf(text(row.productId));
        return {
          id: `${id}${index + 1}`, productId: text(row.productId), productName: product?.name ?? '', variantId: product?.variantId ?? '', sku: `SKU-${text(row.productId)}`,
          barcode: product?.barcode ?? null, declaredQty: Number(row.quantity), receivedQty: null, defectiveQty: null, batch: null, expiryDate: null, cell: null,
          expiryTracked: product?.expiryTracked ?? false,
        };
      }),
    };
    inbound().shipments.unshift(created);
    return ok(created, 201);
  }),

  http.post(`${API}/admin/inventory/shipments/:id/in-transit`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const shipment = findShipment(params.id);
    if (!shipment) return fail(404, 'NOT_FOUND', 'Postavka topilmadi');
    if (shipment.status !== 'DECLARED' && shipment.status !== 'IN_TRANSIT') return fail(409, 'CONFLICT', `Postavka holati ${shipment.status}`);
    shipment.status = 'IN_TRANSIT';
    return ok(shipment);
  }),

  http.post(`${API}/admin/inventory/shipments/:id/receive`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies, ['WAREHOUSE', 'SUPERADMIN']);
    if (denied) return denied;
    const shipment = findShipment(params.id);
    if (!shipment) return fail(404, 'NOT_FOUND', 'Postavka topilmadi');
    // Takroriy yuborish — o'sha natija.
    if (shipment.status === 'RECEIVED' || shipment.status === 'DISCREPANCY') return ok(shipment);
    const body = (await request.json().catch(() => ({}))) as { items?: unknown; comment?: unknown };
    const lines = Array.isArray(body.items) ? (body.items as Record<string, unknown>[]) : [];
    const seen = new Set<string>();
    for (const line of lines) {
      const itemId = text(line.itemId);
      if (!shipment.items.some((item) => item.id === itemId) || seen.has(itemId)) return fail(400, 'VALIDATION_ERROR', `Postavka qatori noto‘g‘ri: ${itemId}`);
      seen.add(itemId);
      const received = line.receivedQty;
      const defect = line.defectiveQty;
      if (!Number.isSafeInteger(received) || !Number.isSafeInteger(defect) || Number(received) < 0 || Number(defect) < 0 || Number(defect) > Number(received)) {
        return fail(400, 'VALIDATION_ERROR', 'Qabul va brak soni: butun, 0 dan katta, brak ≤ qabul');
      }
      if (!CELL.test(text(line.cell))) return fail(400, 'VALIDATION_ERROR', 'Yacheyka manzili kerak (masalan B-02-1)');
      if (line.expiryDate !== undefined && !DAY.test(text(line.expiryDate))) return fail(400, 'VALIDATION_ERROR', 'expiryDate YYYY-MM-DD bo‘lishi kerak');
    }
    if (seen.size !== shipment.items.length) return fail(400, 'VALIDATION_ERROR', 'Postavkaning hamma qatori qabul qilinishi kerak');
    // BE-59: yacheyka ma'lumotnomadan — nofaol yacheykaga qabul yo'q (tranzaksiya: hech narsa yozilmaydi).
    const inactive = lines.map((line) => findCell(text(line.cell))).find((cell) => cell && !cell.isActive);
    if (inactive) return fail(400, 'VALIDATION_ERROR', `Yacheyka ${inactive.code} faol emas — boshqa yacheyka tanlang`);
    let discrepancy = false;
    for (const line of lines) {
      const item = shipment.items.find((row) => row.id === text(line.itemId));
      if (!item) continue;
      const received = Number(line.receivedQty);
      const defect = Number(line.defectiveQty);
      const good = received - defect;
      if (received !== item.declaredQty || defect > 0) discrepancy = true;
      Object.assign(item, {
        receivedQty: received, defectiveQty: defect, cell: text(line.cell),
        batch: typeof line.batch === 'string' && line.batch.trim() ? line.batch.trim() : null,
        expiryDate: typeof line.expiryDate === 'string' ? line.expiryDate : null,
      });
      const stock = skuOf(item.productId);
      // BE-59: yacheyka ma'lumotnomaga bog'lanadi, eski asosiy yacheykadagi dona o'sha joyida qoladi.
      if (stock && item.cell) receiveIntoCell(stock, item.cell);
      const cellId = item.cell ? findCell(item.cell)?.id ?? null : null;
      if (stock) {
        stock.onHand += good;
        stock.defect += defect;
        if (good > 0) {
          recordMovement({
            variantId: stock.variantId, type: 'INBOUND', quantity: good, onHandAfter: stock.onHand, reservedAfter: stock.reserved,
            referenceType: 'INBOUND_SHIPMENT', referenceId: shipment.id, reason: `Postavka ${shipment.number}`, actorId: user.id,
          });
        }
      }
      if (good > 0 && item.expiryDate) {
        inbound().lots.push({
          id: `${item.id}0`, variantId: item.variantId, sku: item.sku, productName: item.productName, batch: item.batch, expiryDate: item.expiryDate, quantity: good, cellId,
        });
      }
    }
    Object.assign(shipment, {
      status: discrepancy ? 'DISCREPANCY' : 'RECEIVED', receivedBy: user.id, receivedByName: user.name, receivedAt: new Date().toISOString(),
      receiveComment: typeof body.comment === 'string' && body.comment.trim() ? body.comment.trim() : null,
    });
    return ok(shipment);
  }),

  // Server tuzadigan PDF — mockda kichik namuna fayl.
  http.get(`${API}/admin/inventory/shipments/:id/act.pdf`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const shipment = findShipment(params.id);
    if (!shipment) return fail(404, 'NOT_FOUND', 'Postavka topilmadi');
    if (shipment.status !== 'RECEIVED' && shipment.status !== 'DISCREPANCY') return fail(409, 'CONFLICT', 'Akt qabuldan keyin tuziladi');
    const lines = shipment.items.map((item) => `${item.productName}: ${item.declaredQty} / ${(item.receivedQty ?? 0) - (item.defectiveQty ?? 0)} / ${item.defectiveQty ?? 0}`);
    return new Response(samplePdf([`Qabul akti ${shipment.number}`, ...lines]).buffer as ArrayBuffer, {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="qabul-akti-${shipment.number}.pdf"` },
    });
  }),

  http.get(`${API}/admin/inventory/lots`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const state = new URL(request.url).searchParams.get('state') ?? 'ALL';
    const today = tashkentDate();
    const lots = inbound().lots
      .filter((lot) => lot.quantity > 0 && (state === 'ALL' || (state === 'BLOCKED') === isBlocked(lot, today)))
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))
      .map(lotDto);
    return ok(lots);
  }),

  // BE-16 tuzatish; BE-17: partiyadan hisobdan chiqarish — `lotId` (sotuvdan chiqqan partiya bo'lsa `lotId` yoki
  // `goodStock`). Backend (dev 5b740fc, real javoblar bilan solishtirilgan) tartibi: ValidationPipe (400) → delta 0,
  // bo'sh sabab, musbatda lot — 409 INVALID_STATE → takroriy kalit — o'sha javob → qoldiq yo'q — 409 → band qilingandan
  // kam — 422 INSUFFICIENT_STOCK → partiya. Javob 201 `{ operation, stockId, onHand, reserved }`; jurnalda `ADJUST`.
  http.post(`${API}/admin/inventory/adjust`, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const raw = (await request.json().catch(() => ({}))) as unknown;
    const body = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
    const errors = adjustDtoErrors(body);
    if (errors.length) return fail(400, 'VALIDATION_ERROR', errors.map((item) => item.error), undefined, { details: errors });
    const delta = body.delta as number;
    const reason = body.reason as string;
    const lotId = typeof body.lotId === 'string' ? body.lotId : undefined;
    const goodStock = body.goodStock === true;
    if (delta === 0) return fail(409, 'INVALID_STATE', 'quantityDelta noldan farqli butun son bo‘lishi kerak');
    if (!reason.trim()) return fail(409, 'INVALID_STATE', 'Sabab majburiy');
    if (delta > 0 && (lotId || goodStock)) return fail(409, 'INVALID_STATE', 'lotId va goodStock faqat hisobdan chiqarishda (manfiy tuzatish)');
    const key = typeof body.idempotencyKey === 'string' ? body.idempotencyKey : '';
    if (key && inbound().replies.has(key)) return ok(inbound().replies.get(key), 201);
    const stock = inbound().skus.find((item) => item.variantId === body.variantId);
    if (!stock) return fail(409, 'INVALID_STATE', 'Stock topilmadi');
    const next = stock.onHand + delta;
    if (next < stock.reserved || next < 0) return fail(422, 'INSUFFICIENT_STOCK', 'Tuzatish band qilingan qoldiq invariantini buzadi');
    const lot = lotId ? inbound().lots.find((item) => item.id === lotId && item.variantId === stock.variantId) : undefined;
    if (delta < 0) {
      if (lotId && !lot) return fail(409, 'INVALID_STATE', 'Partiya topilmadi');
      if (lot && lot.quantity < -delta) return fail(409, 'INVALID_STATE', 'Partiyada buncha tovar yo‘q');
      if (!lot && !goodStock && blockedOf(stock.variantId) > 0) {
        return fail(409, 'INVALID_STATE', 'Bu SKU da sotuvdan chiqqan partiya bor: lotId (muddati o‘tgan partiya) yoki goodStock: true (yaxshi tovar) ni ko‘rsating');
      }
    }
    stock.onHand = next;
    if (lot) lot.quantity += delta;
    else if (delta < 0) trimLots(stock.variantId, stock.onHand);
    recordMovement({
      variantId: stock.variantId, type: 'ADJUST', quantity: delta, onHandAfter: stock.onHand, reservedAfter: stock.reserved,
      referenceType: null, referenceId: null, reason, actorId: user.id,
    });
    const result = { operation: 'ADJUST', stockId: stock.variantId, onHand: stock.onHand, reserved: stock.reserved };
    if (key) inbound().replies.set(key, result);
    return ok(result, 201);
  }),
];

/** `AdminStockAdjustDto` (class-validator, `forbidNonWhitelisted`) — xabarlar backend kabi. */
function adjustDtoErrors(body: Record<string, unknown>): { field: string; error: string }[] {
  const allowed = ['variantId', 'delta', 'reason', 'idempotencyKey', 'lotId', 'goodStock'];
  const errors = Object.keys(body).filter((key) => !allowed.includes(key)).map((field) => ({ field, error: `property ${field} should not exist` }));
  if (typeof body.variantId !== 'string' || !/^[1-9]\d*$/.test(body.variantId)) errors.push({ field: 'variantId', error: "variantId musbat son bo'lishi kerak" });
  const delta = body.delta;
  if (typeof delta !== 'number' || !Number.isInteger(delta)) errors.push({ field: 'delta', error: 'delta must be an integer number' });
  else if (delta < -1_000_000) errors.push({ field: 'delta', error: 'delta must not be less than -1000000' });
  else if (delta > 1_000_000) errors.push({ field: 'delta', error: 'delta must not be greater than 1000000' });
  if (typeof body.reason !== 'string') {
    errors.push({ field: 'reason', error: 'reason must be shorter than or equal to 500 characters' }, { field: 'reason', error: 'reason must be longer than or equal to 1 characters' }, { field: 'reason', error: 'reason must be a string' });
  } else if (body.reason.length < 1) errors.push({ field: 'reason', error: 'reason must be longer than or equal to 1 characters' });
  else if (body.reason.length > 500) errors.push({ field: 'reason', error: 'reason must be shorter than or equal to 500 characters' });
  if (body.idempotencyKey !== undefined && (typeof body.idempotencyKey !== 'string' || body.idempotencyKey.length > 255)) errors.push({ field: 'idempotencyKey', error: 'idempotencyKey must be shorter than or equal to 255 characters' });
  if (body.lotId !== undefined && (typeof body.lotId !== 'string' || !ID.test(body.lotId))) errors.push({ field: 'lotId', error: 'lotId must match /^[1-9]\\d{0,18}$/ regular expression' });
  if (body.goodStock !== undefined && typeof body.goodStock !== 'boolean') errors.push({ field: 'goodStock', error: 'goodStock must be a boolean value' });
  return errors;
}

/** BE-17 `trimLots(preferSellable)`: partiyalar jami qoldiqdan oshmasin — avval sotuvdagi partiyalar kamayadi. */
function trimLots(variantId: string, onHand: number) {
  const lots = inbound().lots.filter((lot) => lot.variantId === variantId && lot.quantity > 0);
  let excess = lots.reduce((sum, lot) => sum + lot.quantity, 0) - onHand;
  for (const lot of [...lots.filter((item) => !isBlocked(item)), ...lots.filter((item) => isBlocked(item))]) {
    if (excess <= 0) break;
    const take = Math.min(excess, lot.quantity);
    lot.quantity -= take;
    excess -= take;
  }
}

/** Testlar uchun: qabul qilingan partiya — qoldiqqa qo'shiladi; muddatiga 60 kundan kam qolgan bo'lsa «mavjud»ga kirmaydi. */
export function seedLot(productId: string, quantity: number, expiryDate: string, batch: string | null = null) {
  const stock = skuOf(productId);
  if (!stock) return;
  stock.onHand += quantity;
  inbound().lots.push({ id: String(900 + inbound().lots.length), variantId: stock.variantId, sku: `SKU-${productId}`, productName: stock.name, batch, expiryDate, quantity });
}

