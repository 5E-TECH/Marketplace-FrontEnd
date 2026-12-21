import { HttpResponse, http } from 'msw';
import { db } from '../db';
import type { MockAdjustRequest, MockCell } from '../fixtures/skuCells';
import { API, fail, ok, pageOf, tashkentDate } from '../utils';
import { currentMockUser } from './auth';
import { guard, isBlocked, lotDto, recordMovement } from './warehouse';

/**
 * «SKU va yacheykalar» (FE-39). Real (BE-16): `GET /admin/inventory/movements` — bu yerda faqat omborchi uchun
 * (admin va boshqa sahifalar `admin.ts` dagi umumiy javobni oladi). Taklif (BE-59, docs/api-taklif/fe-39-ombor-sku.md):
 * yacheykalar ma'lumotnomasi (§2–§5), SKU ko'chirish (§6), partiyalar (§7), tuzatish so'rovi (§8) — mock taklifni
 * aynan takrorlaydi.
 */
const WAREHOUSE_ROLES = ['WAREHOUSE', 'SUPERADMIN'];
const CELL = /^([A-Z])-(\d{2})-(\d{1,2})$/;
const ID = /^[1-9]\d{0,18}$/;
const MOVEMENT_TYPES = ['INBOUND', 'OUTBOUND', 'RESERVE', 'RELEASE', 'COMMIT', 'ADJUST', 'TRANSFER', 'RETURN', 'DEFECT', 'WRITE_OFF', 'RETURN_TO_SUPPLIER'];

const inbound = () => db.inbound;
const text = (value: unknown) => (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '');
const normalize = (value: unknown) => text(value).replace(/\s+/g, '').toUpperCase();
const cellCode = (zone: string, rack: number, level: number) => `${zone}-${String(rack).padStart(2, '0')}-${level}`;
const findSku = (variantId: unknown) => inbound().skus.find((item) => item.variantId === text(variantId));

/** Yacheykadagi tovar: qoldig'i bor SKU lar (qoldiqdagi `cell`). */
const occupantsOf = (code: string) => inbound().skus.filter((item) => item.cell?.toUpperCase() === code && item.onHand > 0);

/** Qabulda yozilgan, ma'lumotnomada yo'q manzil — avtomatik qo'shiladi (yorlig'i chop etilmagan). */
function ensureStockCells() {
  inbound().skus.forEach((item) => {
    const code = item.cell?.toUpperCase();
    if (!code || inbound().cells.some((cell) => cell.code === code)) return;
    const match = CELL.exec(code);
    inbound().cells.push({
      code, zone: match?.[1] ?? '', rack: Number(match?.[2] ?? 0), level: Number(match?.[3] ?? 0), createdAt: new Date().toISOString(), labelPrintedAt: null,
    });
  });
}

function cellDto(cell: MockCell) {
  return {
    ...cell,
    skus: occupantsOf(cell.code).map((item) => ({ variantId: item.variantId, productName: item.name, barcode: item.barcode, sku: `SKU-${item.productId}`, onHand: item.onHand })),
  };
}

const sortedCells = () => [...inbound().cells].sort((a, b) => a.zone.localeCompare(b.zone) || a.rack - b.rack || a.level - b.level || a.code.localeCompare(b.code));

/** Javon raqami ombor bo'yicha takrorlanmaydi: shu raqamli javon boshqa zonada bormi. */
const rackZone = (rack: number) => inbound().cells.find((cell) => cell.rack === rack)?.zone ?? null;

function readAddress(body: Record<string, unknown>) {
  const zone = text(body.zone).toUpperCase();
  const rack = Number(body.rack);
  if (!/^[A-Z]$/.test(zone)) return { error: 'Zona — bitta lotin harfi (A–Z)' };
  if (!Number.isInteger(rack) || rack < 1 || rack > 99) return { error: 'Javon raqami 1–99' };
  return { zone, rack };
}

/** Partiyalar: qabul qilingan postavkalar (eng yangisidan qoldiq taqsimlanadi), muddatli partiyalar va kutilayotganlar. */
function batchesOf(variantId: string) {
  const sku = findSku(variantId);
  if (!sku) return null;
  const lots = inbound().lots.filter((lot) => lot.variantId === variantId);
  let left = sku.onHand - lots.reduce((sum, lot) => sum + lot.quantity, 0);
  const received = inbound().shipments
    .filter((shipment) => (shipment.status === 'RECEIVED' || shipment.status === 'DISCREPANCY') && shipment.receivedAt)
    .sort((a, b) => (b.receivedAt ?? '').localeCompare(a.receivedAt ?? ''));
  const rows: Record<string, unknown>[] = [];
  received.forEach((shipment) => {
    shipment.items.filter((item) => item.variantId === variantId && !item.expiryDate).forEach((item) => {
      const good = Math.max(0, (item.receivedQty ?? 0) - (item.defectiveQty ?? 0));
      const quantity = Math.max(0, Math.min(good, left));
      left -= quantity;
      rows.push({
        batch: item.batch ?? shipment.number, shipmentNumber: shipment.number, receivedAt: shipment.receivedAt, quantity, expiryDate: null,
        sellableUntil: null, blocked: false, state: quantity > 0 ? 'IN_STOCK' : 'EMPTY', lotId: null,
      });
    });
  });
  const today = tashkentDate();
  lots.forEach((lot) => {
    const dto = lotDto(lot);
    rows.push({
      batch: lot.batch ?? '', shipmentNumber: null, receivedAt: null, quantity: lot.quantity, expiryDate: lot.expiryDate, sellableUntil: dto.sellableUntil,
      blocked: isBlocked(lot, today), state: lot.quantity > 0 ? 'IN_STOCK' : 'EMPTY', lotId: lot.id,
    });
  });
  inbound().shipments
    .filter((shipment) => shipment.status === 'DECLARED' || shipment.status === 'IN_TRANSIT')
    .forEach((shipment) => shipment.items.filter((item) => item.variantId === variantId).forEach((item) => rows.push({
      batch: shipment.number, shipmentNumber: shipment.number, receivedAt: `${shipment.expectedAt}T00:00:00.000Z`, quantity: item.declaredQty,
      expiryDate: null, sellableUntil: null, blocked: false, state: 'RECEIVING', lotId: null,
    })));
  return rows.sort((a, b) => text(a.receivedAt ?? '9').localeCompare(text(b.receivedAt ?? '9')) || Number(a.lotId ?? 0) - Number(b.lotId ?? 0));
}

export const skuCellsHandlers = [
  // BE-16 harakatlar jurnali (omborchi): bitta SKU, davr va tur filtri, yangisi tepada.
  http.get(`${API}/admin/inventory/movements`, ({ request, cookies }) => {
    const user = currentMockUser(request, cookies);
    if (user?.role !== 'WAREHOUSE') return undefined;
    const url = new URL(request.url);
    const variantId = url.searchParams.get('variantId');
    const type = url.searchParams.get('type');
    const dateFrom = url.searchParams.get('dateFrom');
    const dateTo = url.searchParams.get('dateTo');
    if (variantId !== null && !ID.test(variantId)) return fail(400, 'VALIDATION_ERROR', 'variantId must match /^[1-9]\\d*$/ regular expression');
    if (type !== null && !MOVEMENT_TYPES.includes(type)) return fail(400, 'VALIDATION_ERROR', 'type must be one of the following values');
    if ((dateFrom !== null && Number.isNaN(Date.parse(dateFrom))) || (dateTo !== null && Number.isNaN(Date.parse(dateTo)))) {
      return fail(400, 'VALIDATION_ERROR', 'dateFrom must be a valid ISO 8601 date string');
    }
    const rows = inbound().movements
      .filter((item) => (!variantId || item.variantId === variantId) && (!type || item.type === type)
        && (!dateFrom || item.createdAt >= new Date(dateFrom).toISOString()) && (!dateTo || item.createdAt <= new Date(dateTo).toISOString()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || Number(b.id) - Number(a.id))
      .map((item) => {
        const sku = findSku(item.variantId);
        return {
          ...item, productId: sku?.productId ?? null, productName: sku?.name ?? null, variantName: null, sku: sku ? `SKU-${sku.productId}` : null,
          catalogMissing: false, shopId: sku?.wholesalerId ?? null, warehouseId: '1', warehouseName: 'Toshkent ombori', warehouseActive: true,
        };
      });
    return ok({ ...pageOf(rows, url, 20), warnings: [] });
  }),

  http.get(`${API}/warehouse/cells`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    ensureStockCells();
    return ok({ items: sortedCells().map(cellDto) });
  }),

  http.post(`${API}/warehouse/cells`, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies, WAREHOUSE_ROLES);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const address = readAddress(body);
    if ('error' in address) return fail(400, 'VALIDATION_ERROR', address.error ?? '');
    const levelFrom = Number(body.levelFrom);
    const levelTo = body.levelTo === undefined ? levelFrom : Number(body.levelTo);
    if (!Number.isInteger(levelFrom) || !Number.isInteger(levelTo) || levelFrom < 1 || levelTo > 20 || levelTo < levelFrom) {
      return fail(400, 'VALIDATION_ERROR', 'Qavatlar 1–20, «gacha» «dan»dan kichik emas');
    }
    ensureStockCells();
    const otherZone = rackZone(address.rack);
    if (otherZone && otherZone !== address.zone) {
      return fail(409, 'RACK_TAKEN', `${address.rack}-javon ${otherZone} zonada bor — javon raqami ombor bo‘yicha takrorlanmaydi`);
    }
    const codes = Array.from({ length: levelTo - levelFrom + 1 }, (_, index) => cellCode(address.zone, address.rack, levelFrom + index));
    const taken = codes.find((code) => inbound().cells.some((cell) => cell.code === code));
    if (taken) return fail(409, 'CELL_EXISTS', `${taken} manzili band`);
    const now = new Date().toISOString();
    const created = codes.map((code, index) => ({ code, zone: address.zone, rack: address.rack, level: levelFrom + index, createdAt: now, labelPrintedAt: null }));
    inbound().cells.push(...created);
    return ok({ items: created.map(cellDto) }, 201);
  }),

  http.post(`${API}/warehouse/cells/labels`, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies, WAREHOUSE_ROLES);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as { codes?: unknown };
    const codes = Array.isArray(body.codes) ? body.codes.map(normalize) : [];
    if (!codes.length || codes.length > 200) return fail(400, 'VALIDATION_ERROR', 'codes: 1–200 ta manzil');
    const cells = codes.map((code) => inbound().cells.find((cell) => cell.code === code));
    const missing = codes.find((_, index) => !cells[index]);
    if (missing) return fail(404, 'CELL_NOT_FOUND', `${missing} yacheykasi topilmadi`);
    const now = new Date().toISOString();
    cells.forEach((cell) => { if (cell) cell.labelPrintedAt = now; });
    return ok({ items: cells.filter((cell): cell is MockCell => Boolean(cell)).map(cellDto) });
  }),

  http.patch(`${API}/warehouse/cells/:code`, async ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies, WAREHOUSE_ROLES);
    if (denied) return denied;
    const cell = inbound().cells.find((item) => item.code === normalize(params.code));
    if (!cell) return fail(404, 'CELL_NOT_FOUND', 'Yacheyka topilmadi');
    if (occupantsOf(cell.code).length) return fail(409, 'CELL_OCCUPIED', 'Tovar bor yacheyka manzili o‘zgarmaydi — avval tovarni ko‘chiring');
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const address = readAddress(body);
    if ('error' in address) return fail(400, 'VALIDATION_ERROR', address.error ?? '');
    const level = Number(body.level);
    if (!Number.isInteger(level) || level < 1 || level > 20) return fail(400, 'VALIDATION_ERROR', 'Qavat 1–20');
    const code = cellCode(address.zone, address.rack, level);
    if (code === cell.code) return ok(cellDto(cell));
    const otherZone = inbound().cells.find((item) => item.rack === address.rack && item !== cell)?.zone;
    if (otherZone && otherZone !== address.zone) {
      return fail(409, 'RACK_TAKEN', `${address.rack}-javon ${otherZone} zonada bor — javon raqami ombor bo‘yicha takrorlanmaydi`);
    }
    if (inbound().cells.some((item) => item.code === code)) return fail(409, 'CELL_EXISTS', `${code} manzili band`);
    // Manzil o'zgardi — eski yorliq endi o'qilmaydi, yangisini chop etish kerak.
    Object.assign(cell, { code, zone: address.zone, rack: address.rack, level, labelPrintedAt: null });
    return ok(cellDto(cell));
  }),

  http.delete(`${API}/warehouse/cells/:code`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies, WAREHOUSE_ROLES);
    if (denied) return denied;
    const code = normalize(params.code);
    const index = inbound().cells.findIndex((item) => item.code === code);
    if (index < 0) return fail(404, 'CELL_NOT_FOUND', 'Yacheyka topilmadi');
    if (occupantsOf(code).length) return fail(409, 'CELL_OCCUPIED', 'Tovar bor yacheyka o‘chirilmaydi');
    inbound().cells.splice(index, 1);
    return new HttpResponse(null, { status: 204 });
  }),

  // Taklif §6: SKU ning hamma donasi boshqa (bo'sh) yacheykaga; harakatlar jurnaliga TRANSFER yoziladi.
  http.post(`${API}/warehouse/skus/:variantId/move`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies, WAREHOUSE_ROLES);
    if (denied) return denied;
    const sku = findSku(params.variantId);
    if (!sku) return fail(404, 'NOT_FOUND', 'SKU topilmadi');
    const body = (await request.json().catch(() => ({}))) as { toCell?: unknown; comment?: unknown };
    const toCell = normalize(body.toCell);
    const comment = text(body.comment);
    if (comment.length > 500) return fail(400, 'VALIDATION_ERROR', 'Izoh 500 belgigacha');
    const cell = inbound().cells.find((item) => item.code === toCell);
    if (!cell) return fail(404, 'CELL_NOT_FOUND', `${toCell || '—'} yacheykasi ma’lumotnomada yo‘q`);
    if (sku.cell?.toUpperCase() === toCell) return fail(400, 'VALIDATION_ERROR', `Tovar allaqachon ${toCell} da`);
    const occupant = occupantsOf(toCell).find((item) => item.variantId !== sku.variantId);
    if (occupant) return fail(409, 'CELL_OCCUPIED', `${toCell} da ${occupant.name} turibdi`);
    const fromCell = sku.cell;
    sku.cell = toCell;
    const movement = recordMovement({
      variantId: sku.variantId, type: 'TRANSFER', quantity: sku.onHand, onHandAfter: sku.onHand, reservedAfter: sku.reserved,
      referenceType: 'CELL_MOVE', referenceId: null, reason: comment || null, actorId: user.id, actorName: user.name, fromCell, toCell,
    });
    return ok({ variantId: sku.variantId, cell: toCell, fromCell, movementId: movement.id });
  }),

  http.get(`${API}/warehouse/skus/:variantId/batches`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const items = batchesOf(text(params.variantId));
    return items ? ok({ items }) : fail(404, 'NOT_FOUND', 'SKU topilmadi');
  }),

  // Taklif §8: omborchi qoldiqni o'zi o'zgartirmaydi — so'rov adminga, tasdiqlangach `adjust` (BE-16).
  http.post(`${API}/warehouse/stock-adjust-requests`, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies, WAREHOUSE_ROLES);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const key = text(body.idempotencyKey);
    if (key && inbound().replies.has(key)) return ok(inbound().replies.get(key), 201);
    const sku = findSku(body.variantId);
    if (!sku) return fail(404, 'NOT_FOUND', 'SKU topilmadi');
    const kind: MockAdjustRequest['kind'] | null = body.kind === 'CORRECTION' || body.kind === 'WRITE_OFF' ? body.kind : null;
    if (!kind) return fail(400, 'VALIDATION_ERROR', 'kind: CORRECTION yoki WRITE_OFF');
    const quantity = Number(body.quantity);
    const reason = text(body.reason);
    if (!Number.isSafeInteger(quantity) || quantity < 0) return fail(400, 'VALIDATION_ERROR', 'Soni — 0 yoki musbat butun son');
    if (reason.length < 3 || reason.length > 500) return fail(400, 'VALIDATION_ERROR', 'Sabab 3–500 belgi');
    if (kind === 'CORRECTION' && quantity === sku.onHand) return fail(400, 'VALIDATION_ERROR', 'Haqiqiy son qoldiq bilan bir xil — tuzatish kerak emas');
    if (kind === 'CORRECTION' && quantity < sku.reserved) return fail(409, 'BELOW_RESERVED', `Qoldiq band qilingandan (${sku.reserved}) kam bo‘lmaydi`);
    if (kind === 'WRITE_OFF' && (quantity < 1 || quantity > sku.onHand - sku.reserved)) {
      return fail(409, 'BELOW_RESERVED', `Hisobdan ${Math.max(0, sku.onHand - sku.reserved)} donagacha chiqariladi (band tovar chiqmaydi)`);
    }
    const created = {
      id: String(inbound().adjustRequests.length + 1), variantId: sku.variantId, kind, quantity, batch: text(body.batch) || null,
      lotId: text(body.lotId) || null, reason, status: 'PENDING' as const, requestedBy: user.id, requestedByName: user.name, createdAt: new Date().toISOString(),
    };
    inbound().adjustRequests.push(created);
    if (key) inbound().replies.set(key, created);
    return ok(created, 201);
  }),
];
