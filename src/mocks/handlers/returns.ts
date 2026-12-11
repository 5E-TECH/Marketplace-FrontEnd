import { http } from 'msw';
import { db } from '../db';
import type { MockSku } from '../fixtures/inbound';
import { onMockOrdersReset, orderStore, type MockOrder } from '../orderStore';
import { samplePdf } from '../samplePdf';
import { addDays, API, fail, ok, tashkentDate } from '../utils';
import { currentMockUser } from './auth';

/**
 * FE-18: qaytganlarni saralash va optovikka topshirish. Real BE-17 qoidalari: ro'yxat — «Qaytmoqda» (RETURNING);
 * saralash — faqat WAREHOUSE/SUPERADMIN, jami = posilkadagi son, «Qaytmoqda» emas — 409, saralangan qayta yuborilsa —
 * o'sha natija; sotuvga yaroqli — qoldiqqa, brak — brak qoldig'iga va akt (PDF). Taklif (docs/api-taklif/
 * fe-18-ombor-qaytganlar.md): kelish vaqti, qabul aktlari (QQ), saralanganlar, brak aktlari, optovikka topshirish (OT).
 * Vaqtlar «bugun»: N daqiqa oldin, lekin kun boshidan oldin emas — test yarim tunda ham bir kunda qoladi.
 */
const ROLES = ['ADMIN', 'SUPERADMIN', 'WAREHOUSE'];
const GRADERS = ['WAREHOUSE', 'SUPERADMIN'];
const MINUTE = 60_000;
const OFFSET = 5 * 60 * MINUTE;

function guard(request: Request, cookies: Record<string, string>, roles = ROLES) {
  const user = currentMockUser(request, cookies);
  if (!user) return { denied: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan'), user: null };
  if (!roles.includes(user.role)) return { denied: fail(403, 'FORBIDDEN', 'Bu amal faqat omborchi uchun'), user: null };
  return { denied: null, user };
}

const shortName = (name: string) => {
  const [first, last] = name.trim().split(/\s+/);
  return last ? `${first} ${last[0]}.` : first ?? '';
};
const startOfToday = () => Date.parse(`${tashkentDate()}T00:00:00Z`) - OFFSET;
/** Bugun: `minutes` daqiqa oldin, kun boshidan oldin emas (`order` — tartib saqlansin). */
const todayAgo = (minutes: number, order = 0) => new Date(Math.max(Date.now() - minutes * MINUTE, startOfToday() + (order + 1) * MINUTE)).toISOString();
/** Kecha, Toshkent soati bilan («16:10»). */
const yesterdayAt = (clock: string) => {
  const [hours, minutes] = clock.split(':').map(Number);
  return new Date(startOfToday() - 24 * 60 * MINUTE + (hours * 60 + minutes) * MINUTE).toISOString();
};
const daysAgoAt = (days: number, clock: string) => `${addDays(tashkentDate(), -days)}T${clock}:00.000+05:00`;

const LOTS: Record<string, { lot: string; note: string }> = {
  '501': { lot: 'P-0097', note: 'muddat kuzatilmaydi — elektronika' },
  '502': { lot: 'P-0104', note: 'muddat kuzatilmaydi' },
  '503': { lot: 'P-0089', note: 'muddat kuzatilmaydi' },
  '504': { lot: 'P-0098', note: 'muddat kuzatilmaydi' },
};

interface Arrival { arrivedAt: string; receiptId: string | null; scannedBy: string }
interface Graded { sellable: number; defective: number; cell: string | null; defectAct: string | null; inspectedBy: string; inspectedByName: string; inspectedAt: string; comment: string | null; items: Array<{ variantId: string; sellable: number; defective: number }> }
interface DefectAct { number: string; orderId: string; productId: string; productName: string; quantity: number; createdAt: string; note: string | null; wholesalerActId: string | null; handoverState: 'AWAITING_SIGNATURE' | 'HANDED' | 'NEXT' }
interface ReceiptLine { orderId: string; scannedAt: string | null }
interface Receipt { id: string; status: 'OPEN' | 'DONE' | 'SHORT' | 'CANCELLED'; arrivedAt: string; finishedAt: string | null; courierNote: string | null; lines: ReceiptLine[] }
interface WholesalerLine { id: string; productId: string; productName: string; barcode: string | null; lot: string; source: 'INBOUND' | 'RETURN'; basis: string; basisAt: string; orderId: string | null; note: string | null; quantity: number }
interface WholesalerAct { id: string; wholesalerId: string; wholesalerName: string; status: 'AWAITING_SIGNATURE' | 'HANDED'; createdAt: string; createdBy: string; handedAt: string | null; handedBy: string | null; representative: string | null; proxyNo: string | null; objection: string | null; lines: WholesalerLine[] }

interface ReturnsState {
  arrivals: Map<string, Arrival>;
  graded: Map<string, Graded>;
  acts: DefectAct[];
  receipts: Receipt[];
  wholesalerActs: WholesalerAct[];
  /** Akt tuzilmagan postavka braki (qabul aktidan). */
  inboundDefects: WholesalerLine[];
}

let state: ReturnsState | null = null;
onMockOrdersReset(() => { state = null; });

function createState(): ReturnsState {
  const qq18 = todayAgo(272, 0);
  const qq19 = todayAgo(17, 10);
  const arrival = (at: string, receiptId: string): Arrival => ({ arrivedAt: at, receiptId, scannedBy: 'Otabek N.' });
  const graded = (sellable: number, defective: number, cell: string | null, defectAct: string | null, at: string, variantId: string): Graded => ({
    sellable, defective, cell, defectAct, inspectedBy: 'U-0005', inspectedByName: 'Otabek N.', inspectedAt: at, comment: defectAct === 'BA-0042' ? 'Korpusda yoriq, qopqoq yopilmaydi' : null,
    items: [{ variantId, sellable, defective }],
  });
  const ba41: DefectAct = { number: 'BA-0041', orderId: '1012', productId: '502', productName: 'Oshxona tarozisi', quantity: 1, createdAt: yesterdayAt('16:10'), note: null, wholesalerActId: 'OT-0001', handoverState: 'AWAITING_SIGNATURE' };
  const ba42: DefectAct = { number: 'BA-0042', orderId: '1031', productId: '503', productName: 'Elektr choynak', quantity: 1, createdAt: todayAgo(247, 3), note: 'Korpusda yoriq, qopqoq yopilmaydi', wholesalerActId: 'OT-0001', handoverState: 'AWAITING_SIGNATURE' };
  const fromAct = (act: DefectAct): WholesalerLine => ({
    id: act.number, productId: act.productId, productName: act.productName, barcode: skuOf(act.productId)?.barcode ?? null, lot: LOTS[act.productId]?.lot ?? '—',
    source: 'RETURN', basis: act.number, basisAt: act.createdAt, orderId: act.orderId, note: act.note, quantity: act.quantity,
  });
  const thermos: WholesalerLine = {
    id: 'P-0098', productId: '504', productName: 'Bolalar termos shishasi', barcode: skuOf('504')?.barcode ?? null, lot: 'P-0098', source: 'INBOUND', basis: 'P-0098',
    basisAt: daysAgoAt(16, '11:00'), orderId: null, note: '2 ta shishaning qopqog‘i singan', quantity: 2,
  };
  return {
    arrivals: new Map([
      ['1031', arrival(qq18, 'QQ-0018')], ['1047', arrival(todayAgo(271, 1), 'QQ-0018')], ['1029', arrival(todayAgo(270, 2), 'QQ-0018')],
      ['1044', arrival(qq19, 'QQ-0019')], ['1036', arrival(todayAgo(16, 11), 'QQ-0019')], ['1056', arrival(todayAgo(16, 12), 'QQ-0019')],
      ['1012', { arrivedAt: yesterdayAt('15:40'), receiptId: 'QQ-0017', scannedBy: 'Otabek N.' }],
    ]),
    graded: new Map([
      ['1031', graded(0, 1, null, 'BA-0042', todayAgo(247, 3), '50301')],
      ['1047', graded(1, 0, 'C-03-1', null, todayAgo(251, 4), '50401')],
      ['1029', graded(1, 0, 'B-02-1', null, todayAgo(256, 5), '50101')],
      ['1012', graded(0, 1, null, 'BA-0041', yesterdayAt('16:10'), '50201')],
    ]),
    acts: [ba41, ba42],
    receipts: [
      { id: 'QQ-0018', status: 'SHORT', arrivedAt: qq18, finishedAt: todayAgo(270, 2), courierNote: null, lines: [{ orderId: '1031', scannedAt: qq18 }, { orderId: '1047', scannedAt: todayAgo(271, 1) }, { orderId: '1029', scannedAt: todayAgo(270, 2) }, { orderId: '1081', scannedAt: null }] },
      { id: 'QQ-0019', status: 'DONE', arrivedAt: qq19, finishedAt: todayAgo(15, 13), courierNote: null, lines: [{ orderId: '1044', scannedAt: qq19 }, { orderId: '1036', scannedAt: todayAgo(16, 11) }, { orderId: '1056', scannedAt: todayAgo(16, 12) }] },
    ],
    wholesalerActs: [{
      id: 'OT-0001', wholesalerId: '7', wholesalerName: 'Namuna Savdo MChJ', status: 'AWAITING_SIGNATURE', createdAt: todayAgo(7, 14), createdBy: 'Otabek N.',
      handedAt: null, handedBy: null, representative: null, proxyNo: null, objection: null, lines: [thermos, fromAct(ba41), fromAct(ba42)],
    }],
    inboundDefects: [],
  };
}

const returns = () => (state ??= createState());
const skuOf = (productId: string): MockSku | undefined => db.inbound.skus.find((item) => item.productId === productId);
const digits = (value: unknown) => (typeof value === 'string' ? value : '').replace(/^L-/i, '');
/** Javobga ichki maydonlarsiz nusxa. */
function without<T extends object, K extends keyof T>(value: T, ...keys: K[]): Omit<T, K> {
  const drop = new Set<PropertyKey>(keys);
  return Object.fromEntries(Object.entries(value).filter(([key]) => !drop.has(key))) as Omit<T, K>;
}
const orderOf = (orderId: string) => orderStore().orders.get(`O-${orderId}`);
const reasonAtOf = (order: MockOrder) => order.history.find((entry) => entry.toStatus === 'REFUSED' && entry.accepted)?.createdAt ?? null;

function lineOf(order: MockOrder) {
  const sku = skuOf(order.product.id);
  return {
    variantId: sku?.variantId ?? `${order.product.id}01`, productName: order.product.name, sku: `SKU-${order.product.id}`, barcode: sku?.barcode ?? null, quantity: order.quantity,
    wholesalerName: order.product.wholesalerName, lot: LOTS[order.product.id]?.lot ?? null, lotNote: LOTS[order.product.id]?.note ?? null, cell: sku?.cell ?? null, onHand: sku?.onHand ?? null,
  };
}

function parcelView(order: MockOrder) {
  const id = digits(order.leadId);
  const arrival = returns().arrivals.get(id) ?? null;
  const customer = order.returnRequest !== null;
  return {
    orderId: id, status: order.status, parcelId: null, shipmentId: order.track, trackingUrl: null, updatedAt: order.statusAt, items: [lineOf(order)],
    reason: customer ? 'CUSTOMER_RETURN' : 'REFUSED', reasonAt: customer ? order.returnRequest?.at ?? null : reasonAtOf(order),
    deliveredAt: customer ? order.history.find((entry) => entry.toStatus === 'DELIVERED')?.createdAt ?? null : null,
    arrivedAt: arrival?.arrivedAt ?? null, receiptId: arrival?.receiptId ?? null, qrCodeToken: `QR${id}`, scannedBy: arrival?.scannedBy ?? null, sortDeadline: null,
  };
}

function gradedView(orderId: string, row: Graded) {
  const order = orderOf(orderId);
  const arrival = returns().arrivals.get(orderId) ?? null;
  return {
    orderId, qrCodeToken: `QR${orderId}`, shipmentId: order?.track ?? null, productName: order?.product.name ?? '', quantity: order?.quantity ?? 1, reason: order?.returnRequest ? 'CUSTOMER_RETURN' : 'REFUSED', reasonAt: order ? reasonAtOf(order) : null,
    arrivedAt: arrival?.arrivedAt ?? null, receiptId: arrival?.receiptId ?? null, sellable: row.sellable, defective: row.defective, cell: row.cell, defectAct: row.defectAct,
    inspectedBy: row.inspectedByName, inspectedAt: row.inspectedAt,
  };
}

function inspectionView(orderId: string, row: Graded) {
  return { orderId, parcelId: null, items: row.items, comment: row.comment, inspectedBy: row.inspectedBy, inspectedAt: row.inspectedAt, defectAct: row.defectAct, inspectedByName: row.inspectedByName };
}

function receiptView(receipt: Receipt) {
  return {
    id: receipt.id, status: receipt.status, arrivedAt: receipt.arrivedAt, finishedAt: receipt.finishedAt, elchiListNo: null, courierNote: receipt.courierNote,
    lines: receipt.lines.map((line) => {
      const order = orderOf(line.orderId);
      return { orderId: line.orderId, productName: order?.product.name ?? '', barcode: order ? skuOf(order.product.id)?.barcode ?? null : null, scannedAt: line.scannedAt };
    }),
  };
}

const notArrived = () => [...orderStore().orders.values()].filter((order) => order.status === 'RETURNING' && !returns().arrivals.has(digits(order.leadId)));
const nextNumber = (prefix: string, numbers: readonly string[], start: number) => `${prefix}-${String(Math.max(start, ...numbers.map((item) => Number(item.replace(/\D/g, '')) || 0)) + 1).padStart(4, '0')}`;

/** Skan kodi: yorliq QR (`QR1044`), Elchi treki yoki buyurtma raqami. */
function orderByCode(code: string) {
  const value = code.trim().toUpperCase();
  return [...orderStore().orders.values()].find((order) => {
    const id = digits(order.leadId);
    return value === `QR${id}` || value === order.leadId.toUpperCase() || value === id || (order.track !== null && value === order.track.toUpperCase());
  });
}

function wholesalerLineFromAct(act: DefectAct): WholesalerLine {
  return {
    id: act.number, productId: act.productId, productName: act.productName, barcode: skuOf(act.productId)?.barcode ?? null, lot: LOTS[act.productId]?.lot ?? '—',
    source: 'RETURN', basis: act.number, basisAt: act.createdAt, orderId: act.orderId, note: act.note, quantity: act.quantity,
  };
}

function wholesalerActView(act: WholesalerAct) {
  return { ...act, lines: act.lines.map((line) => without(line, 'productId')) };
}

const pdf = (fileName: string, lines: string[]) => new Response(samplePdf(lines).buffer as ArrayBuffer, {
  headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${fileName}"` },
});

export const returnsHandlers = [
  /** BE-17 `GET /warehouse/returns` (+ taklif maydonlari): «Qaytmoqda» posilkalar, eng eskisi birinchi. */
  http.get(`${API}/warehouse/returns`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const items = [...orderStore().orders.values()]
      .filter((order) => order.status === 'RETURNING')
      .sort((a, b) => Date.parse(a.statusAt) - Date.parse(b.statusAt))
      .map(parcelView);
    return ok(items);
  }),

  /** Taklif: shu kuni saralanganlar. */
  http.get(`${API}/warehouse/returns/graded`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const day = new URL(request.url).searchParams.get('date') ?? tashkentDate();
    const items = [...returns().graded.entries()].filter(([, row]) => tashkentDate(new Date(row.inspectedAt)) === day).map(([id, row]) => gradedView(id, row));
    return ok({ items });
  }),

  http.post(`${API}/warehouse/returns/alerts`, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as { code?: string };
    return body.code ? ok({ id: `WA-${Date.now() % 10_000}` }, 201) : fail(400, 'VALIDATION_ERROR', 'Kod majburiy');
  }),

  /** BE-17: saralash. */
  http.post(`${API}/warehouse/returns/:orderId/grade`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies, GRADERS);
    if (denied) return denied;
    const id = digits(params.orderId);
    const order = orderOf(id);
    if (!order) return fail(404, 'NOT_FOUND', 'Buyurtma topilmadi');
    const existing = returns().graded.get(id);
    if (existing && order.status === 'RETURNED_GRADED') return ok(inspectionView(id, existing));
    if (order.status !== 'RETURNING') return fail(409, 'CONFLICT', `Buyurtma «Qaytmoqda» holatida emas (${order.status})`);
    const body = (await request.json().catch(() => ({}))) as { items?: Array<{ variantId?: string; sellable?: number; defective?: number }>; comment?: string };
    const items = (body.items ?? []).map((item) => ({ variantId: String(item.variantId ?? ''), sellable: Number(item.sellable ?? 0), defective: Number(item.defective ?? 0) }));
    const total = items.reduce((sum, item) => sum + item.sellable + item.defective, 0);
    if (!items.length || total !== order.quantity) return fail(400, 'VALIDATION_ERROR', 'Saralangan son posilkadagi songa teng emas');
    const sellable = items.reduce((sum, item) => sum + item.sellable, 0);
    const defective = items.reduce((sum, item) => sum + item.defective, 0);
    const sku = skuOf(order.product.id);
    if (sku) {
      sku.onHand += sellable;
      sku.defect += defective;
    }
    const now = new Date().toISOString();
    const comment = body.comment?.trim() || null;
    const actNumber = defective ? nextNumber('BA', returns().acts.map((act) => act.number), 40) : null;
    if (actNumber) returns().acts.push({ number: actNumber, orderId: id, productId: order.product.id, productName: order.product.name, quantity: defective, createdAt: now, note: comment, wholesalerActId: null, handoverState: 'NEXT' });
    const row: Graded = { sellable, defective, cell: sellable ? sku?.cell ?? null : null, defectAct: actNumber, inspectedBy: user.id, inspectedByName: shortName(user.name), inspectedAt: now, comment, items };
    returns().graded.set(id, row);
    if (!returns().arrivals.has(id)) returns().arrivals.set(id, { arrivedAt: now, receiptId: null, scannedBy: shortName(user.name) });
    order.history.push({ fromStatus: 'RETURNING', toStatus: 'RETURNED_GRADED', accepted: true, actorType: 'USER', actorId: user.id, actorRole: user.role, reason: 'Qaytgan tovar saralandi', createdAt: now, actorName: shortName(user.name), note: defective ? `brak · ${actNumber}` : 'sotuvga yaroqli — qoldiqqa qaytdi' });
    order.status = 'RETURNED_GRADED';
    order.statusAt = now;
    order.statusDetail = defective ? `brak · ${actNumber}` : 'sotuvga yaroqli';
    return ok(inspectionView(id, row));
  }),

  /** BE-17: brak akti PDF; brak yo'q — 409. */
  http.get(`${API}/warehouse/returns/:orderId/defect-act.pdf`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const id = digits(params.orderId);
    const row = returns().graded.get(id);
    if (!row?.defective) return fail(409, 'CONFLICT', 'Bu posilkada brak yo‘q');
    const order = orderOf(id);
    return pdf(`brak-akti_${id}.pdf`, [`Brak akti ${row.defectAct ?? ''}`, `L-${id} · ${order?.product.name ?? ''} · ${row.defective} dona`, `Optovik: ${order?.product.wholesalerName ?? ''}`, row.comment ?? '']);
  }),

  /** Taklif: brak rasmlari. */
  http.post(`${API}/warehouse/returns/:orderId/photos`, async ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies, GRADERS);
    if (denied) return denied;
    if (!returns().graded.get(digits(params.orderId))?.defective) return fail(409, 'CONFLICT', 'Bu posilkada brak yo‘q');
    const form = await request.formData().catch(() => null);
    const files = form?.getAll('files') ?? [];
    return files.length && files.length <= 2 ? ok({ count: files.length }, 201) : fail(400, 'VALIDATION_ERROR', '1–2 ta rasm');
  }),

  /** Taklif: brak aktlari — optovikka hali topshirilmagan. */
  http.get(`${API}/warehouse/defect-acts`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const items = returns().acts.filter((act) => act.handoverState !== 'HANDED').sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((act) => without(act, 'productId', 'note'));
    return ok({ items });
  }),

  /** Taklif: Elchi kuryeri tashriflari (QQ). */
  http.get(`${API}/warehouse/return-receipts`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const day = new URL(request.url).searchParams.get('date') ?? tashkentDate();
    const items = returns().receipts.filter((item) => item.status !== 'CANCELLED' && tashkentDate(new Date(item.arrivedAt)) === day).map(receiptView);
    return ok({ items, atCourier: notArrived().length });
  }),

  http.post(`${API}/warehouse/return-receipts`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, GRADERS);
    if (denied) return denied;
    if (returns().receipts.some((item) => item.status === 'OPEN')) return fail(409, 'CONFLICT', 'Ochiq qabul bor — avval uni yakunlang');
    const lines = notArrived().map((order) => ({ orderId: digits(order.leadId), scannedAt: null }));
    if (!lines.length) return fail(409, 'CONFLICT', 'Elchi qaytarish ro‘yxatida posilka yo‘q');
    const receipt: Receipt = { id: nextNumber('QQ', returns().receipts.map((item) => item.id), 0), status: 'OPEN', arrivedAt: new Date().toISOString(), finishedAt: null, courierNote: null, lines };
    returns().receipts.push(receipt);
    return ok(receiptView(receipt), 201);
  }),

  http.post(`${API}/warehouse/return-receipts/:id/scans`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies, GRADERS);
    if (denied) return denied;
    const receipt = returns().receipts.find((item) => item.id === params.id);
    if (!receipt) return fail(404, 'NOT_FOUND', 'Qabul akti topilmadi');
    if (receipt.status !== 'OPEN') return fail(409, 'CONFLICT', 'Qabul yakunlangan');
    const body = (await request.json().catch(() => ({}))) as { code?: string };
    const order = orderByCode(body.code ?? '');
    const id = order ? digits(order.leadId) : null;
    const line = id ? receipt.lines.find((item) => item.orderId === id) : undefined;
    if (!line || !id) return ok({ result: 'NOT_LISTED', orderId: id, receipt: receiptView(receipt) });
    if (line.scannedAt) return ok({ result: 'DUPLICATE', orderId: id, receipt: receiptView(receipt) });
    line.scannedAt = new Date().toISOString();
    returns().arrivals.set(id, { arrivedAt: line.scannedAt, receiptId: receipt.id, scannedBy: shortName(user.name) });
    return ok({ result: 'ACCEPTED', orderId: id, receipt: receiptView(receipt) });
  }),

  http.post(`${API}/warehouse/return-receipts/:id/finish`, async ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies, GRADERS);
    if (denied) return denied;
    const receipt = returns().receipts.find((item) => item.id === params.id);
    if (!receipt) return fail(404, 'NOT_FOUND', 'Qabul akti topilmadi');
    if (receipt.status !== 'OPEN') return ok(receiptView(receipt));
    if (!receipt.lines.some((line) => line.scannedAt)) return fail(409, 'CONFLICT', 'Birorta posilka skanerlanmagan — qabulni bekor qiling');
    const body = (await request.json().catch(() => ({}))) as { note?: string };
    receipt.status = receipt.lines.every((line) => line.scannedAt) ? 'DONE' : 'SHORT';
    receipt.finishedAt = new Date().toISOString();
    receipt.courierNote = body.note?.trim() || null;
    // Kelmagan posilkalar keyingi tashrif ro'yxatiga o'tadi.
    return ok(receiptView(receipt));
  }),

  http.post(`${API}/warehouse/return-receipts/:id/cancel`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies, GRADERS);
    if (denied) return denied;
    const receipt = returns().receipts.find((item) => item.id === params.id);
    if (!receipt) return fail(404, 'NOT_FOUND', 'Qabul akti topilmadi');
    if (receipt.status !== 'OPEN') return fail(409, 'CONFLICT', 'Qabul yakunlangan');
    receipt.lines.forEach((line) => {
      if (line.scannedAt && !returns().graded.has(line.orderId)) returns().arrivals.delete(line.orderId);
    });
    receipt.status = 'CANCELLED';
    return ok(null);
  }),

  http.get(`${API}/warehouse/return-receipts/:id/pdf`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const receipt = returns().receipts.find((item) => item.id === params.id);
    if (!receipt) return fail(404, 'NOT_FOUND', 'Qabul akti topilmadi');
    const scanned = receipt.lines.filter((line) => line.scannedAt);
    return pdf(`qabul-akti-${receipt.id}.pdf`, [`Qaytgan posilkalarni qabul qilish akti ${receipt.id}`, `Elchi royxatida ${receipt.lines.length} · qabul qilindi ${scanned.length}`, ...receipt.lines.map((line) => `L-${line.orderId} · ${line.scannedAt ? 'qabul qilindi' : 'kelmadi'}`)]);
  }),

  /** Taklif: optovikka topshirish — tayyor brak, imzo kutayotgan akt, keyingi aktga, topshirilganlar. */
  http.get(`${API}/warehouse/wholesaler-returns`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const inAct = new Set(returns().wholesalerActs.flatMap((act) => act.lines.map((line) => line.id)));
    const ready = [...returns().acts.filter((act) => !inAct.has(act.number) && act.handoverState !== 'HANDED').map(wholesalerLineFromAct), ...returns().inboundDefects.filter((line) => !inAct.has(line.id))];
    const sorting = [...orderStore().orders.values()].filter((order) => order.status === 'RETURNING' && returns().arrivals.has(digits(order.leadId))).length;
    return ok({
      ready: ready.length ? [{ wholesalerId: '7', wholesalerName: 'Namuna Savdo MChJ', lines: ready.map((line) => without(line, 'productId')) }] : [],
      acts: returns().wholesalerActs.filter((act) => act.status === 'AWAITING_SIGNATURE').map(wholesalerActView),
      upcoming: [{ productName: 'Simsiz quloqchinlar', quantity: 2, basis: 'P-0112', state: 'RECEIVING' }],
      sortingReturns: sorting,
      handed: returns().wholesalerActs.filter((act) => act.status === 'HANDED').sort((a, b) => Date.parse(b.handedAt ?? '') - Date.parse(a.handedAt ?? '')).map(wholesalerActView),
    });
  }),

  http.post(`${API}/warehouse/wholesaler-returns/acts`, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies, GRADERS);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as { wholesalerId?: string; lineIds?: string[] };
    const inAct = new Set(returns().wholesalerActs.flatMap((act) => act.lines.map((line) => line.id)));
    const picked = Array.isArray(body.lineIds) ? new Set(body.lineIds) : null;
    const lines = [...returns().acts.filter((act) => !inAct.has(act.number) && act.handoverState !== 'HANDED').map(wholesalerLineFromAct), ...returns().inboundDefects.filter((line) => !inAct.has(line.id))]
      .filter((line) => !picked || picked.has(line.id));
    if (body.wholesalerId !== '7' || !lines.length) return fail(409, 'CONFLICT', 'Bu optovik uchun aktga kiradigan brak yo‘q');
    const act: WholesalerAct = {
      id: nextNumber('OT', returns().wholesalerActs.map((item) => item.id), 0), wholesalerId: '7', wholesalerName: 'Namuna Savdo MChJ', status: 'AWAITING_SIGNATURE',
      createdAt: new Date().toISOString(), createdBy: shortName(user.name), handedAt: null, handedBy: null, representative: null, proxyNo: null, objection: null, lines,
    };
    returns().wholesalerActs.push(act);
    returns().acts.forEach((item) => {
      if (lines.some((line) => line.id === item.number)) Object.assign(item, { wholesalerActId: act.id, handoverState: 'AWAITING_SIGNATURE' });
    });
    return ok(wholesalerActView(act), 201);
  }),

  http.post(`${API}/warehouse/wholesaler-returns/acts/:id/handover`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies, GRADERS);
    if (denied) return denied;
    const act = returns().wholesalerActs.find((item) => item.id === params.id);
    if (!act) return fail(404, 'NOT_FOUND', 'Akt topilmadi');
    if (act.status === 'HANDED') return ok(wholesalerActView(act));
    const body = (await request.json().catch(() => ({}))) as { representative?: string; proxyNo?: string; objection?: string | null; scans?: Array<{ barcode?: string; quantity?: number }> };
    if (!body.representative?.trim()) return fail(400, 'VALIDATION_ERROR', 'Vakil F.I.Sh. majburiy', undefined, { details: [{ field: 'representative', error: 'Vakil F.I.Sh. majburiy' }] });
    const scanned = new Map((body.scans ?? []).map((scan) => [String(scan.barcode ?? ''), Number(scan.quantity ?? 0)]));
    const expected = new Map<string, number>();
    act.lines.forEach((line) => expected.set(line.barcode ?? line.id, (expected.get(line.barcode ?? line.id) ?? 0) + line.quantity));
    const mismatch = [...expected.entries()].some(([code, quantity]) => scanned.get(code) !== quantity) || [...scanned.keys()].some((code) => !expected.has(code));
    if (mismatch) return fail(409, 'CONFLICT', 'Skanerlangan tovar aktdagi bilan mos emas');
    act.lines.forEach((line) => {
      const sku = skuOf(line.productId);
      if (sku) sku.defect = Math.max(0, sku.defect - line.quantity);
    });
    returns().acts.forEach((item) => {
      if (item.wholesalerActId === act.id) item.handoverState = 'HANDED';
    });
    Object.assign(act, { status: 'HANDED', handedAt: new Date().toISOString(), handedBy: shortName(user.name), representative: body.representative.trim(), proxyNo: body.proxyNo?.trim() || null, objection: body.objection?.trim() || null });
    return ok(wholesalerActView(act));
  }),

  /** Taklif: ikki imzoli aktning skan nusxasi. */
  http.post(`${API}/warehouse/wholesaler-returns/acts/:id/signed`, async ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies, GRADERS);
    if (denied) return denied;
    const act = returns().wholesalerActs.find((item) => item.id === params.id);
    if (!act) return fail(404, 'NOT_FOUND', 'Akt topilmadi');
    if (act.status !== 'HANDED') return fail(409, 'CONFLICT', 'Akt hali topshirilmagan');
    const form = await request.formData().catch(() => null);
    if (!(form?.get('file') instanceof File)) return fail(400, 'VALIDATION_ERROR', 'Fayl tanlanmagan');
    return ok({ id: act.id, signedScan: true });
  }),

  http.get(`${API}/warehouse/wholesaler-returns/acts/:id/pdf`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const act = returns().wholesalerActs.find((item) => item.id === params.id);
    if (!act) return fail(404, 'NOT_FOUND', 'Akt topilmadi');
    return pdf(`optovikka-topshirish-${act.id}.pdf`, [`Tovarni optovikka topshirish akti ${act.id}`, act.wholesalerName, ...act.lines.map((line) => `${line.productName} · ${line.quantity} dona · ${line.basis}`)]);
  }),
];
