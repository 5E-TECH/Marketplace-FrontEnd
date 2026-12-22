import { http } from 'msw';
import { db } from '../db';
import type { MockLot, MockSku } from '../fixtures/inbound';
import type { MockAdjustRequest, MockCell } from '../fixtures/skuCells';
import { samplePdf } from '../samplePdf';
import { API, fail, ok, pageOf, tashkentDate } from '../utils';
import { currentMockUser } from './auth';
import { findCell, hasStock, mainCell, placementsOf, setPlacement, trimPlacements } from './cellPlacements';
import { guard, isBlocked, lotDto, recordMovement } from './warehouse';

/**
 * «SKU va yacheykalar» (FE-39). Real: BE-16 `GET /admin/inventory/movements` (bu yerda faqat omborchi uchun — admin va
 * boshqa sahifalar `admin.ts` dagi umumiy javobni oladi) va BE-59 (`WarehouseSkuController`, dev 1c296dd): kod skani
 * `GET /warehouse/sku/{code}`, ko'chirish `POST /warehouse/sku/{variantId}/move`, SKU yorlig'i PDF, yacheykalar
 * ma'lumotnomasi `GET|POST /warehouse/cells`, `PATCH /warehouse/cells/{id}` va yorliq o'lchami. Mock backend qoidalarini
 * aynan takrorlaydi: rollar (ADMIN, WAREHOUSE, SUPERADMIN), `ValidationPipe` (forbidNonWhitelisted) xatolari, servis
 * xato kodlari va joylashish modeli — `stock.cell` asosiy yacheyka, `stock_cell` boshqa yacheykalardagi dona.
 * Taklif (backendda yo'q, docs/api-taklif/fe-39-ombor-sku.md): yorliq chop etilgani, partiyalar, tuzatish so'rovi.
 */
const ID = /^[1-9]\d{0,18}$/;
const CELL_CODE = /^[A-Za-z0-9][A-Za-z0-9-]{0,31}$/;
const ZONE = /^[A-Za-z0-9][A-Za-z0-9 -]{0,31}$/;
const CELL_MESSAGE = 'Yacheyka kodi: harf, raqam va «-», 32 belgigacha (masalan A-01)';
const ZONE_MESSAGE = 'Zona: harf, raqam, 32 belgigacha';
const LABEL_SIZE = { widthMm: 100, heightMm: 60 };
const MAX_COPIES = 100;
const SKU_MOVEMENTS = 10;
const MOVEMENT_TYPES = ['INBOUND', 'OUTBOUND', 'RESERVE', 'RELEASE', 'COMMIT', 'ADJUST', 'TRANSFER', 'RETURN', 'DEFECT', 'WRITE_OFF', 'RETURN_TO_SUPPLIER'];

const inbound = () => db.inbound;
const text = (value: unknown) => (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '');
const skuCode = (sku: MockSku) => `SKU-${sku.productId}`;
const findSku = (variantId: unknown) => inbound().skus.find((item) => item.variantId === text(variantId));
const badId = () => fail(400, 'VALIDATION_ERROR', 'id musbat son bo‘lishi kerak');

/** `ValidationPipe` xatosi: `message` — massiv, `details.field` — xabarning birinchi so'zi (backend filtri). */
const rejected = (messages: string[]) =>
  fail(400, 'VALIDATION_ERROR', messages, undefined, { details: messages.map((error) => ({ field: error.split(' ')[0], error })) });
const extraKeys = (keys: Iterable<string>, allowed: readonly string[]) =>
  [...new Set(keys)].filter((key) => !allowed.includes(key)).map((key) => `property ${key} should not exist`);

/** `@Transform(upper) @IsString() @Matches(...)` — xatolar backend tartibida (avval `Matches`, keyin `IsString`). */
function codeErrors(value: unknown, field: string, message: string, pattern = CELL_CODE) {
  if (typeof value !== 'string') return [message, `${field} must be a string`];
  return pattern.test(value.trim().toUpperCase()) ? [] : [message];
}
/** `@Type(Number) @IsInt() @Min() @Max()` — xatolar teskari tartibda (`Max`, `Min`, `IsInt`). */
function intErrors(value: unknown, field: string, min: number, max: number | null) {
  const number = value === undefined || value === null ? Number.NaN : Number(value);
  const errors: string[] = [];
  if (max !== null && !(number <= max)) errors.push(`${field} must not be greater than ${max}`);
  if (!(number >= min)) errors.push(`${field} must not be less than ${min}`);
  if (!Number.isInteger(number)) errors.push(`${field} must be an integer number`);
  return errors;
}

/** Partiya yacheykasi: yozilmagan bo'lsa — SKU ning asosiy yacheykasi (ma'lumotnomada bo'lsa). */
function lotCell(lot: MockLot) {
  if (lot.cellId) return inbound().cells.find((cell) => cell.id === lot.cellId) ?? null;
  const sku = findSku(lot.variantId);
  return (sku?.cell && findCell(sku.cell)) || null;
}

function lotsOf(variantId: string, cellId?: string) {
  const today = tashkentDate();
  return inbound().lots
    .filter((lot) => lot.variantId === variantId && lot.quantity > 0 && (!cellId || lotCell(lot)?.id === cellId))
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate) || Number(a.id) - Number(b.id))
    .map((lot) => ({
      id: lot.id, batch: lot.batch, expiryDate: lot.expiryDate, sellableUntil: lotDto(lot).sellableUntil, quantity: lot.quantity,
      cell: lotCell(lot)?.code ?? null, blocked: isBlocked(lot, today),
    }));
}

function skuView(sku: MockSku) {
  const stocked = hasStock(sku);
  const cells = stocked ? placementsOf(sku).map((row) => ({ code: row.cell.code, zone: row.cell.zone, quantity: row.quantity, primary: row.primary })) : [];
  const lots = lotsOf(sku.variantId);
  const blocked = lots.filter((lot) => lot.blocked).reduce((sum, lot) => sum + lot.quantity, 0);
  const onHand = stocked ? sku.onHand : 0;
  const reserved = stocked ? sku.reserved : 0;
  const movements = stocked
    ? inbound().movements
      .filter((item) => item.variantId === sku.variantId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || Number(b.id) - Number(a.id))
      .slice(0, SKU_MOVEMENTS)
      .map((item) => ({
        id: item.id, type: item.type, quantity: item.quantity, onHandAfter: item.onHandAfter, reason: item.reason, referenceType: item.referenceType,
        referenceId: item.referenceId, actorId: item.actorId, createdAt: item.createdAt,
      }))
    : [];
  return {
    variantId: sku.variantId, productId: sku.productId, productName: sku.name, variantName: null, sku: skuCode(sku), barcode: sku.barcode,
    scanCode: sku.barcode.trim() || skuCode(sku), onHand, reserved, blocked, available: Math.max(0, onHand - reserved - blocked),
    cell: mainCell(cells, stocked ? sku.cell : null), cells, lots, movements,
  };
}

function cellRows(cell: MockCell) {
  return inbound().skus.flatMap((sku) => (hasStock(sku) ? placementsOf(sku).filter((row) => row.cell.id === cell.id).map((row) => ({ sku, ...row })) : []));
}

/** `WarehouseCellView` — yorliq holati (`labelPrintedAt`) backendda yo'q, javobga kirmaydi. */
function cellView(cell: MockCell) {
  const rows = cellRows(cell);
  return {
    id: cell.id, code: cell.code, zone: cell.zone, isActive: cell.isActive, quantity: rows.reduce((sum, row) => sum + row.quantity, 0),
    skuCount: new Set(rows.filter((row) => row.quantity > 0).map((row) => row.sku.variantId)).size, createdAt: cell.createdAt, updatedAt: cell.updatedAt,
  };
}

function cellItems(cell: MockCell) {
  return cellRows(cell)
    .filter((row) => row.quantity > 0)
    .sort((a, b) => Number(a.sku.variantId) - Number(b.sku.variantId))
    .map((row) => ({
      variantId: row.sku.variantId, productName: row.sku.name, sku: skuCode(row.sku), quantity: row.quantity, primary: row.primary,
      lots: lotsOf(row.sku.variantId, cell.id),
    }));
}

const sortedCells = () => [...inbound().cells].sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : Number(a.id) - Number(b.id)));

/** Partiyalar (taklif §7): qabul qilingan postavkalar (eng yangisidan qoldiq taqsimlanadi), muddatli partiyalar va kutilayotganlar. */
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

const readBody = async (request: Request) => {
  const body: unknown = await request.json().catch(() => ({}));
  return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
};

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
          id: item.id, variantId: item.variantId, productId: sku?.productId ?? null, productName: sku?.name ?? null, variantName: null,
          sku: sku ? skuCode(sku) : null, catalogMissing: false, shopId: sku?.wholesalerId ?? null, warehouseId: '1', warehouseName: 'Toshkent ombori',
          warehouseActive: true, type: item.type, quantity: item.quantity, onHandAfter: item.onHandAfter, reservedAfter: item.reservedAfter,
          referenceType: item.referenceType, referenceId: item.referenceId, reason: item.reason, actorId: item.actorId, createdAt: item.createdAt,
        };
      });
    return ok({ ...pageOf(rows, url, 20), warnings: [] });
  }),

  // Kod skani: `type` berilmasa — avval yacheyka (katta-kichik harf farqsiz), keyin SKU / shtrix-kod (aniq moslik).
  http.get(`${API}/warehouse/sku/:code`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const type = url.searchParams.get('type');
    const errors = extraKeys(url.searchParams.keys(), ['type']);
    if (type !== null && type !== 'sku' && type !== 'cell') errors.push('type must be one of the following values: sku, cell');
    if (errors.length) return rejected(errors);
    const code = text(params.code);
    if (!code || code.length > 100) return fail(400, 'VALIDATION_ERROR', 'Kod bo‘sh yoki juda uzun');
    if (type !== 'sku') {
      const cell = findCell(code);
      if (cell) return ok({ type: 'CELL', code, cell: cellView(cell), items: cellItems(cell) });
    }
    if (type !== 'cell') {
      const variants = inbound().skus.filter((sku) => skuCode(sku) === code || (sku.barcode.trim() !== '' && sku.barcode.trim() === code));
      if (variants.length > 1) {
        return fail(409, 'AMBIGUOUS_CODE', `«${code}» bir nechta tovarda bor (${variants.map(skuCode).join(', ')}) — SKU ni skanerlang`);
      }
      if (variants.length === 1) return ok({ type: 'SKU', code, sku: skuView(variants[0]) });
    }
    const what = type === 'cell' ? 'yacheyka' : type === 'sku' ? 'SKU yoki shtrix-kod' : 'SKU, shtrix-kod yoki yacheyka';
    return fail(404, 'CODE_NOT_FOUND', `Kod topilmadi: «${code}» — bunday ${what} yo‘q`);
  }),

  // Ko'chirish: `fromCell` dagi donadan `quantity` ni `toCell` ga; qoldiq o'zgarmaydi, jurnalda TRANSFER (`CELL_MOVE`).
  http.post(`${API}/warehouse/sku/:variantId/move`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    if (!ID.test(text(params.variantId))) return badId();
    const body = await readBody(request);
    const errors = [
      ...extraKeys(Object.keys(body), ['fromCell', 'toCell', 'quantity', 'lotId']),
      ...codeErrors(body.fromCell, 'fromCell', 'fromCell — yacheyka kodi'),
      ...codeErrors(body.toCell, 'toCell', 'toCell — yacheyka kodi'),
      ...intErrors(body.quantity, 'quantity', 1, 1_000_000),
    ];
    if (body.lotId !== undefined && body.lotId !== null) {
      if (typeof body.lotId !== 'string') errors.push('lotId — musbat butun son', 'lotId must be a string');
      else if (!ID.test(body.lotId)) errors.push('lotId — musbat butun son');
    }
    if (errors.length) return rejected(errors);
    const fromCode = text(body.fromCell).toUpperCase();
    const toCode = text(body.toCell).toUpperCase();
    const quantity = Number(body.quantity);
    const lotId = typeof body.lotId === 'string' ? body.lotId : null;
    if (fromCode === toCode) return fail(400, 'VALIDATION_ERROR', 'Yacheykalar bir xil — ko‘chirish yo‘q');
    const sku = findSku(params.variantId);
    if (!sku || !hasStock(sku)) return fail(404, 'SKU_NOT_IN_STOCK', 'Bu tovar omborda yo‘q');
    const from = findCell(fromCode);
    if (!from) return fail(404, 'CELL_NOT_FOUND', `Yacheyka topilmadi: ${fromCode}`);
    const to = findCell(toCode);
    if (!to) return fail(404, 'CELL_NOT_FOUND', `Yacheyka topilmadi: ${toCode}`);
    if (!to.isActive) return fail(409, 'CELL_INACTIVE', `Yacheyka ${to.code} faol emas — unga joylab bo‘lmaydi`);
    const others = trimPlacements(sku);
    const primary = sku.cell ? findCell(sku.cell) : undefined;
    const inOthers = (cellId: string) => others.find((row) => row.cellId === cellId)?.quantity ?? 0;
    const primaryQty = sku.onHand - others.reduce((sum, row) => sum + row.quantity, 0);
    const fromIsPrimary = primary?.id === from.id;
    const toIsPrimary = primary?.id === to.id;
    const inFrom = fromIsPrimary ? primaryQty : inOthers(from.id);
    if (quantity > inFrom) return fail(409, 'INSUFFICIENT_IN_CELL', `${from.code} da bu tovardan ${inFrom} dona bor — ${quantity} ko‘chirib bo‘lmaydi`);
    if (lotId) {
      const lot = inbound().lots.find((item) => item.id === lotId && item.variantId === sku.variantId);
      if (!lot || lot.quantity <= 0) return fail(404, 'LOT_NOT_FOUND', 'Bu tovarda bunday partiya yo‘q');
      if ((lot.cellId ?? primary?.id ?? null) !== from.id) return fail(409, 'LOT_NOT_IN_CELL', `Partiya #${lot.id} ${from.code} da emas`);
      if (quantity > lot.quantity) return fail(409, 'INSUFFICIENT_IN_LOT', `Partiyada ${lot.quantity} dona — ${quantity} ko‘chirib bo‘lmaydi`);
      if (quantity === lot.quantity) lot.cellId = to.id;
      else {
        lot.quantity -= quantity;
        inbound().lots.push({ ...lot, id: String(Math.max(0, ...inbound().lots.map((item) => Number(item.id) || 0)) + 1), quantity, cellId: to.id });
      }
    }
    if (!fromIsPrimary) setPlacement(sku.variantId, from.id, inFrom - quantity);
    if (!toIsPrimary) setPlacement(sku.variantId, to.id, inOthers(to.id) + quantity);
    recordMovement({
      variantId: sku.variantId, type: 'TRANSFER', quantity, onHandAfter: sku.onHand, reservedAfter: sku.reserved, referenceType: 'CELL_MOVE',
      referenceId: to.id, reason: `Yacheyka ${from.code} → ${to.code}${lotId ? ` (partiya #${lotId})` : ''}`, actorId: user.id,
    });
    return ok(skuView(sku));
  }),

  // SKU yorlig'i (termo, sukut 100×60 mm): Code128 — shtrix-kod, bo'lmasa SKU; yacheyka — berilgani yoki asosiysi.
  http.get(`${API}/warehouse/sku/:variantId/label`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (!ID.test(text(params.variantId))) return badId();
    const url = new URL(request.url);
    const copiesParam = url.searchParams.get('copies');
    const cellParam = url.searchParams.get('cell');
    const errors = [
      ...extraKeys(url.searchParams.keys(), ['copies', 'cell']),
      ...(copiesParam === null ? [] : intErrors(copiesParam, 'copies', 1, MAX_COPIES)),
      ...(cellParam === null ? [] : codeErrors(cellParam, 'cell', 'cell — yacheyka kodi')),
    ];
    if (errors.length) return rejected(errors);
    const sku = findSku(params.variantId);
    if (!sku) return fail(404, 'SKU_NOT_FOUND', 'Tovar katalogda topilmadi');
    const scanCode = sku.barcode.trim() || skuCode(sku);
    if (!/^[\x20-\x7e]{1,48}$/.test(scanCode)) {
      return fail(400, 'CODE_NOT_ENCODABLE', `«${scanCode}» Code128 ga sig‘maydi: 1–48 belgi, lotin harf, raqam va ASCII belgilar`);
    }
    let cell = skuView(sku).cell;
    if (cellParam) {
      const found = findCell(cellParam);
      if (!found) return fail(404, 'CELL_NOT_FOUND', `Yacheyka topilmadi: ${cellParam.trim().toUpperCase()}`);
      cell = found.code;
    }
    const copies = copiesParam === null ? 1 : Number(copiesParam);
    const lines = [sku.name, `SKU ${skuCode(sku)}`, `Kod ${scanCode}`, `Yacheyka ${cell ?? '-'}`, `${LABEL_SIZE.widthMm}x${LABEL_SIZE.heightMm} mm, ${copies} nusxa`];
    return new Response(samplePdf(lines).buffer as ArrayBuffer, {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="sku-${skuCode(sku).replace(/[^A-Za-z0-9_-]+/g, '_')}.pdf"` },
    });
  }),

  http.get(`${API}/warehouse/settings/sku-label`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    return denied ?? ok(LABEL_SIZE);
  }),

  // Ma'lumotnoma: kod bo'yicha qidiruv, zona, faollik; sahifa 1…, `limit` 1–200 (sukut 50); tartib — kod.
  http.get(`${API}/warehouse/cells`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const query = Object.fromEntries(url.searchParams.entries());
    const errors = extraKeys(url.searchParams.keys(), ['search', 'zone', 'active', 'page', 'limit']);
    if (query.search !== undefined && query.search.trim().length > 32) errors.push('search must be shorter than or equal to 32 characters');
    if (query.zone !== undefined && query.zone.trim().length > 32) errors.push('zone must be shorter than or equal to 32 characters');
    if (query.active !== undefined && query.active !== 'true' && query.active !== 'false') errors.push('active must be a boolean value');
    if (query.page !== undefined) errors.push(...intErrors(query.page, 'page', 1, null));
    if (query.limit !== undefined) errors.push(...intErrors(query.limit, 'limit', 1, 200));
    if (errors.length) return rejected(errors);
    const page = Number(query.page ?? 1);
    const limit = Number(query.limit ?? 50);
    const search = query.search?.trim().toUpperCase();
    const zone = query.zone?.trim().toUpperCase();
    const rows = sortedCells().filter((cell) => (!search || cell.code.toUpperCase().includes(search)) && (!zone || cell.zone?.toUpperCase() === zone)
      && (query.active === undefined || cell.isActive === (query.active === 'true')));
    return ok({ items: rows.slice((page - 1) * limit, page * limit).map(cellView), total: rows.length, page, limit });
  }),

  // Yangi yacheyka: kod katta harfga, zona berilmasa — koddagi birinchi «-» gacha; takror (harf farqsiz) — 409.
  http.post(`${API}/warehouse/cells`, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const body = await readBody(request);
    const errors = [
      ...extraKeys(Object.keys(body), ['code', 'zone']),
      ...codeErrors(body.code, 'code', CELL_MESSAGE),
      ...(body.zone === undefined || body.zone === null ? [] : codeErrors(body.zone, 'zone', ZONE_MESSAGE, ZONE)),
    ];
    if (errors.length) return rejected(errors);
    const code = text(body.code).toUpperCase();
    if (findCell(code)) return fail(409, 'CELL_EXISTS', `Yacheyka ${code} allaqachon bor`);
    const now = new Date().toISOString();
    const cell: MockCell = {
      id: String(Math.max(0, ...inbound().cells.map((item) => Number(item.id))) + 1), code,
      zone: (typeof body.zone === 'string' ? body.zone.trim().toUpperCase() : '') || code.split('-')[0] || null, isActive: true,
      createdAt: now, updatedAt: now, labelPrintedAt: null,
    };
    inbound().cells.push(cell);
    return ok(cellView(cell), 201);
  }),

  // Taklif §5: yorliqlari chop etildi deb belgilash (backendda yo'q — real 404, sahifa jim o'tadi).
  http.post(`${API}/warehouse/cells/labels`, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const body = await readBody(request);
    const codes = Array.isArray(body.codes) ? body.codes.map((code) => text(code).toUpperCase()) : [];
    if (!codes.length || codes.length > 200) return fail(400, 'VALIDATION_ERROR', 'codes: 1–200 ta manzil');
    const cells = codes.map((code) => findCell(code));
    const missing = codes.find((_, index) => !cells[index]);
    if (missing) return fail(404, 'CELL_NOT_FOUND', `Yacheyka topilmadi: ${missing}`);
    const now = new Date().toISOString();
    cells.forEach((cell) => { if (cell) cell.labelPrintedAt = now; });
    return ok({ items: cells.filter((cell): cell is MockCell => Boolean(cell)).map((cell) => ({ ...cellView(cell), labelPrintedAt: cell.labelPrintedAt })) });
  }),

  // Tahrir: kod (takrori — 409; SKU larning asosiy yacheykasi ham yangilanadi), zona, faollik. O'chirish yo'q.
  http.patch(`${API}/warehouse/cells/:id`, async ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (!ID.test(text(params.id))) return badId();
    const body = await readBody(request);
    const errors = [
      ...extraKeys(Object.keys(body), ['code', 'zone', 'isActive']),
      ...(body.code === undefined || body.code === null ? [] : codeErrors(body.code, 'code', CELL_MESSAGE)),
      ...(body.zone === undefined || body.zone === null ? [] : codeErrors(body.zone, 'zone', ZONE_MESSAGE, ZONE)),
      ...(body.isActive === undefined || body.isActive === null || typeof body.isActive === 'boolean' ? [] : ['isActive must be a boolean value']),
    ];
    if (errors.length) return rejected(errors);
    const cell = inbound().cells.find((item) => item.id === text(params.id));
    if (!cell) return fail(404, 'CELL_NOT_FOUND', 'Yacheyka topilmadi');
    const now = new Date().toISOString();
    if (typeof body.code === 'string') {
      const code = body.code.trim().toUpperCase();
      if (code !== cell.code) {
        if (inbound().cells.some((item) => item !== cell && item.code.toUpperCase() === code)) return fail(409, 'CELL_EXISTS', `Yacheyka ${code} allaqachon bor`);
        inbound().skus.forEach((sku) => { if (sku.cell?.trim().toUpperCase() === cell.code.toUpperCase()) sku.cell = code; });
        Object.assign(cell, { code, updatedAt: now });
      }
    }
    if (typeof body.zone === 'string') Object.assign(cell, { zone: body.zone.trim().toUpperCase() || null, updatedAt: now });
    if (typeof body.isActive === 'boolean') Object.assign(cell, { isActive: body.isActive, updatedAt: now });
    return ok(cellView(cell));
  }),

  // Taklif §7: SKU partiyalari (muddatsiz postavkalar ham, kutilayotganlar ham) — backendda yo'q.
  http.get(`${API}/warehouse/skus/:variantId/batches`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const items = batchesOf(text(params.variantId));
    return items ? ok({ items }) : fail(404, 'NOT_FOUND', 'SKU topilmadi');
  }),

  // Taklif §8: omborchi qoldiqni o'zi o'zgartirmaydi — so'rov adminga, tasdiqlangach `adjust` (BE-16).
  http.post(`${API}/warehouse/stock-adjust-requests`, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies, ['WAREHOUSE', 'SUPERADMIN']);
    if (denied) return denied;
    const body = await readBody(request);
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
