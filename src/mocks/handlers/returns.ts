import { http } from 'msw';
import { db } from '../db';
import type { MockSku } from '../fixtures/inbound';
import { onMockOrdersReset, orderStore, type MockOrder } from '../orderStore';
import { samplePdf } from '../samplePdf';
import type { components } from '../../generated/api-types';
import { addDays, API, fail, ok, tashkentDate } from '../utils';
import { currentMockUser } from './auth';
import { recordMovement } from './warehouse';

/**
 * FE-18: qaytganlarni saralash va optovikka topshirish. Real BE-17 qoidalari: ro'yxat — «Qaytmoqda» (RETURNING);
 * saralash — faqat WAREHOUSE/SUPERADMIN, jami = posilkadagi son, «Qaytmoqda» emas — 409, saralangan qayta yuborilsa —
 * o'sha natija; sotuvga yaroqli — qoldiqqa, brak — brak qoldig'iga va akt (PDF). Taklif (docs/api-taklif/
 * fe-18-ombor-qaytganlar.md): kelish vaqti, qabul aktlari (QQ), saralanganlar, brak aktlari. Optovikka topshirish (OT) —
 * FE-38, real BE-57 (backend b0e9ab7): qator ID lari RCV-/RET-/RR-, akt OT-000001 (yo'lda `OT-0001` va `1` ham),
 * rollar, tekshiruv va xato matnlari — backend kabi; topshirishda brak (yoki qoldiq) kamayadi va `RETURN_TO_SUPPLIER`.
 * Vaqtlar «bugun»: N daqiqa oldin, lekin kun boshidan oldin emas — test yarim tunda ham bir kunda qoladi.
 */
const ROLES = ['ADMIN', 'SUPERADMIN', 'WAREHOUSE'];
const GRADERS = ['WAREHOUSE', 'SUPERADMIN'];
const MINUTE = 60_000;
const OFFSET = 5 * 60 * MINUTE;

function guard(request: Request, cookies: Record<string, string>, roles = ROLES) {
  const user = currentMockUser(request, cookies);
  if (!user) return { denied: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan'), user: null };
  if (!roles.includes(user.role)) return { denied: fail(403, 'FORBIDDEN', 'Bu amal uchun ruxsat yetarli emas'), user: null };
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
/** BE-25 FE-18 (backend 0d2c3b2): akt qatori — faqat qabul qilingan (skanerlangan) posilka; kutilgan son — `expectedCount`. */
interface ReceiptLine { orderId: string; scannedAt: string }
interface Receipt { id: string; status: 'OPEN' | 'DONE' | 'SHORT' | 'CANCELLED'; arrivedAt: string; finishedAt: string | null; elchiListNo: string | null; expectedCount: number | null; courierNote: string | null; lines: ReceiptLine[] }
/** BE-57 qatori (+ ichki `productId` — qoldiqni topish uchun, javobga chiqmaydi). */
interface WholesalerLine {
  id: string; productId: string; source: 'INBOUND' | 'RETURN' | 'LOT_RETURN'; productName: string; sku: string; barcode: string; lot: string | null;
  basis: string; basisAt: string; orderId: string | null; note: string | null; quantity: number; pickupDate: string | null; variantId: string;
}
/** BE-57 akti; raqam `OT-` + 6 xona (`seq`). */
interface WholesalerAct {
  seq: number; wholesalerId: string; wholesalerName: string; status: 'AWAITING_SIGNATURE' | 'HANDED' | 'CANCELLED';
  createdAt: string; createdBy: string; createdById: string; handedAt: string | null; handedBy: string | null; handedById: string | null;
  representative: string | null; proxyNo: string | null; objection: string | null; cancelledAt: string | null;
  signedScan: Schemas['WholesalerReturnSignedScanDto'] | null; lines: WholesalerLine[];
}
type Schemas = components['schemas'];

interface ReturnsState {
  arrivals: Map<string, Arrival>;
  graded: Map<string, Graded>;
  acts: DefectAct[];
  receipts: Receipt[];
  wholesalerActs: WholesalerAct[];
  /** Postavka qabulidagi brak (RCV-…) — aktlarga kirgani `readyLines` da ayiriladi. */
  inboundDefects: WholesalerLine[];
  /** Optovikning partiyani qaytarib olish so'rovlari (RR-…), sotuvdagi qoldiqdan. */
  lotReturns: WholesalerLine[];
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
  const ba41: DefectAct = { number: 'BA-0041', orderId: '1012', productId: '502', productName: 'Oshxona tarozisi', quantity: 1, createdAt: yesterdayAt('16:10'), note: null, wholesalerActId: 'OT-000001', handoverState: 'AWAITING_SIGNATURE' };
  const ba42: DefectAct = { number: 'BA-0042', orderId: '1031', productId: '503', productName: 'Elektr choynak', quantity: 1, createdAt: todayAgo(247, 3), note: 'Korpusda yoriq, qopqoq yopilmaydi', wholesalerActId: 'OT-000001', handoverState: 'AWAITING_SIGNATURE' };
  const thermos: WholesalerLine = {
    ...productLine('504'), id: 'RCV-98', source: 'INBOUND', lot: 'P-0098', basis: 'P-0098', basisAt: daysAgoAt(16, '11:00'), orderId: null,
    note: '2 ta shishaning qopqog‘i singan', quantity: 2, pickupDate: null,
  };
  // Optovik so'ragan partiya (sotuvdagi qoldiq, brak emas): bugun olib ketadi — tayyor ro'yxatda.
  const pickup = tashkentDate();
  const lotReturn: WholesalerLine = {
    ...productLine('501'), id: 'RR-000003', source: 'LOT_RETURN', lot: 'P-0097', basis: 'RR-000003', basisAt: daysAgoAt(1, '11:20'), orderId: null,
    note: `Qaytarib olish so‘rovi RR-000003 · sotuvdagi partiya, brak emas · olib ketish ${pickup.split('-').reverse().join('.')}`, quantity: 5, pickupDate: pickup,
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
      { id: 'QQ-0018', status: 'SHORT', arrivedAt: qq18, finishedAt: todayAgo(270, 2), elchiListNo: 'ER-2207', expectedCount: 4, courierNote: 'Bitta posilka Elchi omborida qoldi — keyingi tashrifda', lines: [{ orderId: '1031', scannedAt: qq18 }, { orderId: '1047', scannedAt: todayAgo(271, 1) }, { orderId: '1029', scannedAt: todayAgo(270, 2) }] },
      { id: 'QQ-0019', status: 'DONE', arrivedAt: qq19, finishedAt: todayAgo(15, 13), elchiListNo: null, expectedCount: 3, courierNote: null, lines: [{ orderId: '1044', scannedAt: qq19 }, { orderId: '1036', scannedAt: todayAgo(16, 11) }, { orderId: '1056', scannedAt: todayAgo(16, 12) }] },
    ],
    wholesalerActs: [{
      seq: 1, wholesalerId: '7', wholesalerName: 'Namuna Savdo MChJ', status: 'AWAITING_SIGNATURE', createdAt: todayAgo(7, 14), createdBy: 'Otabek N.', createdById: '5',
      handedAt: null, handedBy: null, handedById: null, representative: null, proxyNo: null, objection: null, cancelledAt: null, signedScan: null,
      lines: [thermos, wholesalerLineFromAct(ba41), wholesalerLineFromAct(ba42)],
    }],
    inboundDefects: [thermos],
    lotReturns: [lotReturn],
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

/** `ReturnReceiptDto` (backend): qatorlar — qabul qilinganlar, kim skanerlagani bilan. */
function receiptView(receipt: Receipt) {
  return {
    id: receipt.id, status: receipt.status, arrivedAt: receipt.arrivedAt, finishedAt: receipt.finishedAt, elchiListNo: receipt.elchiListNo,
    expectedCount: receipt.expectedCount, courierNote: receipt.courierNote, createdBy: null,
    lines: receipt.lines.map((line) => {
      const order = orderOf(line.orderId);
      return {
        orderId: line.orderId, productName: order?.product.name ?? '', barcode: order ? skuOf(order.product.id)?.barcode ?? null : null,
        shipmentId: null, qrCodeToken: `QR${line.orderId}`, scannedAt: line.scannedAt, scannedBy: returns().arrivals.get(line.orderId)?.scannedBy ?? null,
      };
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

/** Qator mahsulot maydonlari — backend kabi: SKU, skan kodi (shtrix-kod, bo'lmasa SKU; bo'shliqsiz, katta harf), variant. */
function productLine(productId: string) {
  const sku = skuOf(productId);
  const code = `SKU-${productId}`;
  return { productId, productName: sku?.name ?? productId, sku: code, barcode: scanCode(sku?.barcode || code), variantId: sku?.variantId ?? productId };
}

/** Saralashdagi brak (brak akti BA-…) → `RET-<buyurtma>`: partiya yo'q, asos — brak akti. */
function wholesalerLineFromAct(act: DefectAct): WholesalerLine {
  return {
    ...productLine(act.productId), productName: act.productName, id: `RET-${act.orderId}`, source: 'RETURN', lot: null, basis: act.number, basisAt: act.createdAt,
    orderId: act.orderId, note: act.note, quantity: act.quantity, pickupDate: null,
  };
}

const otNumber = (seq: number) => `OT-${String(seq).padStart(6, '0')}`;
/** Yo'ldagi akt: `OT-000001`, `OT-0001` yoki `1`; boshqasi — topilmaydi (404). */
const actByRef = (ref: unknown) => {
  const match = /^(?:OT-)?0*([1-9]\d{0,18})$/i.exec(typeof ref === 'string' ? ref.trim() : '');
  return match ? returns().wholesalerActs.find((act) => act.seq === Number(match[1])) : undefined;
};
const scanCode = (value: string) => value.replace(/\s+/g, '').toUpperCase();
/** `RCV-012` → `RCV-12`, `rr-7` → `RR-000007`; noto'g'ri — null. */
function canonicalLine(id: unknown): string | null {
  const match = /^(RCV|RET|RR)-0*([1-9]\d{0,18})$/i.exec(typeof id === 'string' ? id.trim() : '');
  if (!match) return null;
  const prefix = (match[1] ?? '').toUpperCase();
  return prefix === 'RR' ? `RR-${(match[2] ?? '').padStart(6, '0')}` : `${prefix}-${match[2] ?? ''}`;
}

/** Hamma manba qatorlari: qabuldagi brak, saralashdagi brak (BA-…) va qaytarib olish so'rovlari. */
const sourceLines = (): WholesalerLine[] => [...returns().inboundDefects, ...returns().acts.map(wholesalerLineFromAct), ...returns().lotReturns];

/** Tayyor ro'yxat: bekor qilinmagan aktlardagi son ayirilgan qatorlar (qolgani 0 — chiqmaydi). */
function readyLines(): WholesalerLine[] {
  const used = new Map<string, number>();
  returns().wholesalerActs.filter((act) => act.status !== 'CANCELLED').forEach((act) => act.lines.forEach((line) => used.set(line.id, (used.get(line.id) ?? 0) + line.quantity)));
  return sourceLines().map((line) => ({ ...line, quantity: line.quantity - (used.get(line.id) ?? 0) })).filter((line) => line.quantity > 0);
}

/** Brak aktlari ro'yxati (`/warehouse/defect-acts`) uchun: qaysi OT-aktda va holati. */
function syncDefectActs(act: WholesalerAct, state: DefectAct['handoverState']) {
  const orders = new Set(act.lines.filter((line) => line.source === 'RETURN').map((line) => line.orderId));
  returns().acts.forEach((item) => {
    if (orders.has(item.orderId)) Object.assign(item, { wholesalerActId: state === 'NEXT' ? null : otNumber(act.seq), handoverState: state });
  });
}

function wholesalerActView(act: WholesalerAct): Schemas['WholesalerReturnActDto'] {
  const sum = (lot: boolean | null) => act.lines.filter((line) => lot === null || (line.source === 'LOT_RETURN') === lot).reduce((total, line) => total + line.quantity, 0);
  const number = otNumber(act.seq);
  return {
    id: number, number, wholesalerId: act.wholesalerId, wholesalerName: act.wholesalerName, status: act.status, createdAt: act.createdAt, createdBy: act.createdBy,
    createdById: act.createdById, handedAt: act.handedAt, handedBy: act.handedBy, handedById: act.handedById, representative: act.representative,
    proxyNo: act.proxyNo, objection: act.objection, cancelledAt: act.cancelledAt, totalQuantity: sum(null), defectQuantity: sum(false), lotReturnQuantity: sum(true),
    signedScan: act.signedScan, lines: act.lines.map((line) => without(line, 'productId')),
  };
}

const SIGNED_MAX_BYTES = 10 * 1024 * 1024;
/** Fayl turi tarkibidan (backend kabi): PDF, JPG, PNG; boshqasi — null. */
function fileTypeOf(head: Uint8Array): string | null {
  if (head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46) return 'application/pdf';
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'image/jpeg';
  if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return 'image/png';
  return null;
}
const fileError = (message: string, errorCode: string) => fail(400, errorCode, message, undefined, { details: [{ field: 'file', error: message }] });

/** Backend ValidationPipe (`forbidNonWhitelisted`): `message` — massiv, `details` — maydonlar. */
const validationError = (details: Array<{ field: string; error: string }>, message?: string) =>
  fail(400, 'VALIDATION_ERROR', '', undefined, { message: message ?? details.map((item) => item.error), details });
const jsonBody = async (request: Request): Promise<Record<string, unknown>> => {
  const body: unknown = await request.json().catch(() => ({}));
  return body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : {};
};
const extraFields = (body: Record<string, unknown>, allowed: readonly string[]) =>
  Object.keys(body).filter((key) => !allowed.includes(key)).map((key) => ({ field: key, error: `property ${key} should not exist` }));
function lineIdsProblems(value: unknown): Array<{ field: string; error: string }> {
  if (!Array.isArray(value)) return [{ field: 'lineIds', error: 'lineIds — ro‘yxat' }];
  if (!value.length) return [{ field: 'lineIds', error: 'lineIds — kamida bitta qator' }];
  if (value.length > 200) return [{ field: 'lineIds', error: 'lineIds — 200 tagacha' }];
  if (value.some((id) => typeof id !== 'string')) return [{ field: 'lineIds', error: 'lineIds — har biri matn' }];
  if (value.some((id: string) => id.length > 32)) return [{ field: 'lineIds', error: 'lineIds — har biri 32 belgigacha' }];
  if (new Set(value).size !== value.length) return [{ field: 'lineIds', error: 'lineIds — qatorlar takrorlanmasin' }];
  return [];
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
    // Backend: shu kuni (Toshkent) ochilganlar va oldingi kunlardan ochiq qolganlari, yangisi tepada.
    const items = returns().receipts.filter((item) => tashkentDate(new Date(item.arrivedAt)) === day || (item.status === 'OPEN' && tashkentDate(new Date(item.arrivedAt)) < day))
      .sort((a, b) => Date.parse(b.arrivedAt) - Date.parse(a.arrivedAt)).map(receiptView);
    return ok({ items, atCourier: notArrived().length });
  }),

  /** `CreateReturnReceiptDto`: `{ elchiListNo?, expectedCount? (1…1000) }` — akt bo'sh ochiladi. */
  http.post(`${API}/warehouse/return-receipts`, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies, GRADERS);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as { elchiListNo?: unknown; expectedCount?: unknown };
    const expected = body.expectedCount;
    if (expected !== undefined && expected !== null && (typeof expected !== 'number' || !Number.isSafeInteger(expected) || expected < 1 || expected > 1000)) {
      return fail(400, 'VALIDATION_ERROR', 'Kutilgan son 1…1000 bo‘lishi kerak', undefined, { details: [{ field: 'expectedCount', error: '1…1000' }] });
    }
    const listNo = typeof body.elchiListNo === 'string' ? body.elchiListNo.trim().slice(0, 60) || null : null;
    const receipt: Receipt = {
      id: nextNumber('QQ', returns().receipts.map((item) => item.id), 0), status: 'OPEN', arrivedAt: new Date().toISOString(), finishedAt: null,
      elchiListNo: listNo, expectedCount: typeof expected === 'number' ? expected : null, courierNote: null, lines: [],
    };
    returns().receipts.push(receipt);
    return ok(receiptView(receipt), 201);
  }),

  http.post(`${API}/warehouse/return-receipts/:id/scans`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies, GRADERS);
    if (denied) return denied;
    const receipt = returns().receipts.find((item) => item.id === params.id);
    if (!receipt) return fail(404, 'NOT_FOUND', 'Qabul akti topilmadi');
    if (receipt.status !== 'OPEN') return fail(409, 'INVALID_STATE', 'Akt ochiq emas');
    const body = (await request.json().catch(() => ({}))) as { code?: string };
    const order = orderByCode(body.code ?? '');
    const id = order ? digits(order.leadId) : null;
    // Backend: shu yoki boshqa aktda qabul qilingan — DUPLICATE; qaytish yo'lida emas yoki topilmadi — NOT_LISTED.
    if (id && returns().arrivals.has(id)) return ok({ result: 'DUPLICATE', orderId: id, receipt: receiptView(receipt) });
    if (!id || !notArrived().some((item) => digits(item.leadId) === id)) return ok({ result: 'NOT_LISTED', orderId: id, receipt: receiptView(receipt) });
    const scannedAt = new Date().toISOString();
    receipt.lines.push({ orderId: id, scannedAt });
    returns().arrivals.set(id, { arrivedAt: scannedAt, receiptId: receipt.id, scannedBy: shortName(user.name) });
    return ok({ result: 'ACCEPTED', orderId: id, receipt: receiptView(receipt) });
  }),

  http.post(`${API}/warehouse/return-receipts/:id/finish`, async ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies, GRADERS);
    if (denied) return denied;
    const receipt = returns().receipts.find((item) => item.id === params.id);
    if (!receipt) return fail(404, 'NOT_FOUND', 'Qabul akti topilmadi');
    if (receipt.status === 'DONE' || receipt.status === 'SHORT') return ok(receiptView(receipt));
    if (receipt.status !== 'OPEN') return fail(409, 'INVALID_STATE', 'Akt ochiq emas');
    if (!receipt.lines.length) return fail(409, 'INVALID_STATE', 'Birorta posilka qabul qilinmagan — aktni bekor qiling');
    const body = (await request.json().catch(() => ({}))) as { note?: string };
    const note = body.note?.trim() || null;
    const short = receipt.expectedCount !== null && receipt.lines.length < receipt.expectedCount;
    if (short && (!note || note.length < 3)) {
      return fail(400, 'VALIDATION_ERROR', `Kuryer ro‘yxatida ${receipt.expectedCount} ta, qabul qilindi ${receipt.lines.length} ta — kuryer izohini yozing`, undefined, { details: [{ field: 'note', error: 'Yetishmaganda izoh majburiy' }] });
    }
    receipt.status = short ? 'SHORT' : 'DONE';
    receipt.finishedAt = new Date().toISOString();
    receipt.courierNote = note?.slice(0, 1000) ?? null;
    return ok(receiptView(receipt));
  }),

  http.post(`${API}/warehouse/return-receipts/:id/cancel`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies, GRADERS);
    if (denied) return denied;
    const receipt = returns().receipts.find((item) => item.id === params.id);
    if (!receipt) return fail(404, 'NOT_FOUND', 'Qabul akti topilmadi');
    // Backend: faqat skansiz ochiq akt bekor qilinadi (qabul qilingan posilka qaydi o'chmaydi); takror — o'sha akt.
    if (receipt.status === 'CANCELLED') return ok(receiptView(receipt));
    if (receipt.status !== 'OPEN') return fail(409, 'INVALID_STATE', 'Akt ochiq emas');
    if (receipt.lines.length) return fail(409, 'INVALID_STATE', 'Aktda qabul qilingan posilka bor — yakunlang');
    receipt.status = 'CANCELLED';
    return ok(receiptView(receipt));
  }),

  http.get(`${API}/warehouse/return-receipts/:id/pdf`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const receipt = returns().receipts.find((item) => item.id === params.id);
    if (!receipt) return fail(404, 'NOT_FOUND', 'Qabul akti topilmadi');
    const expected = receipt.expectedCount ?? receipt.lines.length;
    return pdf(`qaytgan-qabul-akti_${receipt.id}.pdf`, [`Qaytgan posilkalarni qabul qilish akti ${receipt.id}`, `Kuryer royxatida ${expected} · qabul qilindi ${receipt.lines.length}`, ...receipt.lines.map((line) => `L-${line.orderId} · qabul qilindi`), ...(receipt.courierNote ? [`Kuryer izohi: ${receipt.courierNote}`] : [])]);
  }),

  /**
   * BE-57 `GET /warehouse/wholesaler-returns`: tayyor qatorlar (qabuldagi brak RCV-, saralashdagi RET-, qaytarib olish
   * RR-) optovik bo'yicha, imzo kutayotgan aktlar (eskisi birinchi), `upcoming` doim bo'sh, topshirilganlar (yangisi tepada).
   */
  http.get(`${API}/warehouse/wholesaler-returns`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const ready = readyLines();
    const sorting = [...orderStore().orders.values()].filter((order) => order.status === 'RETURNING' && returns().arrivals.has(digits(order.leadId))).length;
    const acts = returns().wholesalerActs;
    return ok({
      ready: ready.length ? [{ wholesalerId: '7', wholesalerName: 'Namuna Savdo MChJ', lines: ready.map((line) => without(line, 'productId')) }] : [],
      acts: acts.filter((act) => act.status === 'AWAITING_SIGNATURE').sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)).map(wholesalerActView),
      upcoming: [],
      sortingReturns: sorting,
      handed: acts.filter((act) => act.status === 'HANDED').sort((a, b) => Date.parse(b.handedAt ?? '') - Date.parse(a.handedAt ?? '')).map(wholesalerActView),
      truncated: false,
    } satisfies Schemas['WholesalerReturnBoardDto']);
  }),

  /** BE-57: akt tuzish — qoldiq hali o'zgarmaydi; qator boshqa aktda yoki qolganidan ko'p — 409. */
  http.post(`${API}/warehouse/wholesaler-returns/acts`, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const body = await jsonBody(request);
    const problems = [
      ...extraFields(body, ['wholesalerId', 'lineIds', 'quantities']),
      ...(typeof body.wholesalerId === 'string' && /^[1-9]\d{0,18}$/.test(body.wholesalerId) ? [] : [{ field: 'wholesalerId', error: 'wholesalerId musbat son bo‘lishi kerak' }]),
      ...lineIdsProblems(body.lineIds),
    ];
    if (problems.length) return validationError(problems);
    const raw = body.lineIds as string[];
    const bad = raw.find((id) => !canonicalLine(id));
    if (bad) return validationError([{ field: 'lineIds', error: `Qator ID si noto‘g‘ri: ${bad}` }], `Qator ID si noto‘g‘ri: ${bad}`);
    const lineIds = raw.map((id) => canonicalLine(id) ?? id);
    const quantities = new Map((Array.isArray(body.quantities) ? body.quantities as Array<{ lineId?: unknown; quantity?: unknown }> : []).map((item) => [String(item.lineId), Number(item.quantity)]));
    const all = sourceLines();
    const ready = readyLines();
    const picked: WholesalerLine[] = [];
    for (const id of lineIds) {
      const line = all.find((item) => item.id === id);
      if (!line) return fail(404, 'NOT_FOUND', `Qator topilmadi: ${id}`);
      if (body.wholesalerId !== '7') return fail(409, 'CONFLICT', `Qator boshqa optovikka tegishli: ${id}`);
      const free = ready.find((item) => item.id === id);
      if (!free) {
        const holder = returns().wholesalerActs.find((act) => act.status !== 'CANCELLED' && act.lines.some((item) => item.id === id));
        return fail(409, 'CONFLICT', `Qator allaqachon ${holder ? otNumber(holder.seq) : ''} aktida: ${id}`);
      }
      const quantity = quantities.get(id) ?? free.quantity;
      if (quantity > free.quantity) return fail(409, 'CONFLICT', `Mavjud brakdan ko‘p: ${id} — ${free.quantity} dona bor, ${quantity} so‘raldi`);
      picked.push({ ...free, quantity });
    }
    const act: WholesalerAct = {
      seq: Math.max(0, ...returns().wholesalerActs.map((item) => item.seq)) + 1, wholesalerId: '7', wholesalerName: 'Namuna Savdo MChJ', status: 'AWAITING_SIGNATURE',
      createdAt: new Date().toISOString(), createdBy: shortName(user.name), createdById: user.id, handedAt: null, handedBy: null, handedById: null,
      representative: null, proxyNo: null, objection: null, cancelledAt: null, signedScan: null, lines: picked,
    };
    returns().wholesalerActs.push(act);
    syncDefectActs(act, 'AWAITING_SIGNATURE');
    return ok(wholesalerActView(act), 201);
  }),

  /**
   * BE-57: vakilga topshirish (faqat omborchi va superadmin). Skanlar aktdagi kod va son bilan aynan mos bo'lsin
   * (aktda yo'q kod — 409 `WRONG_ITEM`, son farqi — 409); qayta yuborilsa — o'sha akt. Har qatorga `RETURN_TO_SUPPLIER`
   * harakati: brak qatori qoldiqni o'zgartirmaydi (brak kamayadi), qaytarib olish qatori qoldiqni kamaytiradi.
   */
  http.post(`${API}/warehouse/wholesaler-returns/acts/:id/handover`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies, GRADERS);
    if (denied) return denied;
    const body = await jsonBody(request);
    const representative = typeof body.representative === 'string' ? body.representative.trim() : '';
    const scans = Array.isArray(body.scans) ? body.scans as Array<{ barcode?: unknown; quantity?: unknown }> : null;
    const problems = [
      ...extraFields(body, ['representative', 'proxyNo', 'objection', 'scans']),
      ...(representative && representative.length <= 120 ? [] : [{ field: 'representative', error: 'representative — vakil F.I.Sh. ni yozing' }]),
      ...(body.proxyNo == null || (typeof body.proxyNo === 'string' && body.proxyNo.length <= 60) ? [] : [{ field: 'proxyNo', error: 'proxyNo — 60 belgigacha' }]),
      ...(body.objection == null || (typeof body.objection === 'string' && body.objection.length <= 1000) ? [] : [{ field: 'objection', error: 'objection — 1000 belgigacha' }]),
      ...(scans && scans.length >= 1 && scans.length <= 1000 ? [] : [{ field: 'scans', error: 'scans — kamida bitta skan' }]),
      ...(scans ?? []).some((scan) => typeof scan.barcode !== 'string' || !scan.barcode.trim() || !Number.isInteger(scan.quantity) || Number(scan.quantity) < 1 || Number(scan.quantity) > 100_000)
        ? [{ field: 'scans', error: 'scans — shtrix-kod va son (1–100000)' }] : [],
    ];
    if (problems.length) return validationError(problems);
    const act = actByRef(params.id);
    if (!act) return fail(404, 'NOT_FOUND', 'Akt topilmadi');
    if (act.status === 'CANCELLED') return fail(409, 'CONFLICT', 'Akt bekor qilingan');
    if (act.status === 'HANDED') return ok(wholesalerActView(act));
    const scanned = new Map<string, number>();
    (scans ?? []).forEach((scan) => {
      const code = scanCode(String(scan.barcode));
      scanned.set(code, (scanned.get(code) ?? 0) + Number(scan.quantity));
    });
    const expected = new Map<string, number>();
    act.lines.forEach((line) => expected.set(scanCode(line.barcode), (expected.get(scanCode(line.barcode)) ?? 0) + line.quantity));
    const unknown = [...scanned.keys()].filter((code) => !expected.has(code));
    if (unknown.length) {
      const message = `Aktda yo‘q tovar skanerlandi: ${unknown.slice(0, 5).join(', ')}${unknown.length > 5 ? ` va yana ${unknown.length - 5} ta` : ''}`;
      return fail(409, 'WRONG_ITEM', message, undefined, { details: unknown.slice(0, 20).map((code) => ({ field: 'scans', error: `Aktda yo‘q tovar skanerlandi: ${code}` })) });
    }
    const errors = [...expected].filter(([code, quantity]) => (scanned.get(code) ?? 0) !== quantity)
      .map(([code, quantity]) => `Skanerlangan son aktdagi bilan mos emas: ${code} — aktda ${quantity}, skanerlandi ${scanned.get(code) ?? 0}`);
    if (errors.length) {
      return fail(409, 'CONFLICT', errors.length > 1 ? `${errors[0]} (yana ${errors.length - 1} ta kod)` : errors[0] ?? '', undefined, { details: errors.slice(0, 20).map((error) => ({ field: 'scans', error })) });
    }
    act.lines.forEach((line) => {
      const sku = skuOf(line.productId);
      if (!sku) return;
      if (line.source === 'LOT_RETURN') sku.onHand = Math.max(0, sku.onHand - line.quantity);
      else sku.defect = Math.max(0, sku.defect - line.quantity);
      recordMovement({
        variantId: sku.variantId, type: 'RETURN_TO_SUPPLIER', quantity: -line.quantity, onHandAfter: sku.onHand, reservedAfter: sku.reserved,
        referenceType: 'WHOLESALER_RETURN_LINE', referenceId: line.id, reason: null, actorId: user.id,
      });
    });
    Object.assign(act, {
      status: 'HANDED', handedAt: new Date().toISOString(), handedBy: shortName(user.name), handedById: user.id, representative,
      proxyNo: typeof body.proxyNo === 'string' ? body.proxyNo.trim() || null : null, objection: typeof body.objection === 'string' ? body.objection.trim() || null : null,
    });
    syncDefectActs(act, 'HANDED');
    return ok(wholesalerActView(act));
  }),

  /** BE-57: imzo kutayotgan aktni bekor qilish — qatorlar yana tayyor ro'yxatga; bekor qilingan — o'sha akt, topshirilgan — 409. */
  http.post(`${API}/warehouse/wholesaler-returns/acts/:id/cancel`, async ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const body = await jsonBody(request);
    const problems = [
      ...extraFields(body, ['reason']),
      ...(body.reason == null || (typeof body.reason === 'string' && body.reason.length <= 500) ? [] : [{ field: 'reason', error: 'reason — 500 belgigacha' }]),
    ];
    if (problems.length) return validationError(problems);
    const act = actByRef(params.id);
    if (!act) return fail(404, 'NOT_FOUND', 'Akt topilmadi');
    if (act.status === 'HANDED') return fail(409, 'CONFLICT', 'Topshirilgan aktni bekor qilib bo‘lmaydi');
    if (act.status === 'AWAITING_SIGNATURE') {
      Object.assign(act, { status: 'CANCELLED', cancelledAt: new Date().toISOString() });
      syncDefectActs(act, 'NEXT');
    }
    return ok(wholesalerActView(act));
  }),

  /** BE-57: ikki imzoli aktning skani — bitta `file` (PDF/JPG/PNG tarkibidan, 10 MB gacha); topshirilmagan yoki bor — 409. */
  http.post(`${API}/warehouse/wholesaler-returns/acts/:id/signed`, async ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies, GRADERS);
    if (denied) return denied;
    const form = await request.formData().catch(() => null);
    const entries = form ? [...form.entries()] : [];
    if (entries.length > 1 || entries.some(([key, value]) => key !== 'file' || !(value instanceof File))) return fileError('Bitta fayl yuboring — `file` maydonida', 'VALIDATION_ERROR');
    const act = actByRef(params.id);
    if (!act || act.status === 'CANCELLED') return fail(404, 'NOT_FOUND', 'Akt topilmadi');
    if (act.status !== 'HANDED') return fail(409, 'CONFLICT', 'Akt hali topshirilmagan');
    if (act.signedScan) return fail(409, 'CONFLICT', 'Imzolangan akt allaqachon yuklangan');
    const file = form?.get('file');
    if (!(file instanceof File)) return fileError('Imzolangan akt faylini tanlang (JPG, PNG yoki PDF)', 'FILE_REQUIRED');
    if (!file.size) return fileError('Fayl bo‘sh', 'FILE_REQUIRED');
    if (file.size > SIGNED_MAX_BYTES) return fileError('Fayl 10 MB gacha bo‘lsin', 'FILE_TOO_LARGE');
    const contentType = fileTypeOf(new Uint8Array(await file.slice(0, 8).arrayBuffer()));
    if (!contentType) return fileError('Fayl JPG, PNG yoki PDF bo‘lsin', 'FILE_TYPE_INVALID');
    act.signedScan = { fileName: file.name, contentType, size: file.size, uploadedAt: new Date().toISOString() };
    return ok({ id: otNumber(act.seq), signedScan: act.signedScan } satisfies Schemas['WholesalerReturnSignedResultDto'], 201);
  }),

  /** BE-57: akt PDF (imzo kutayotgan va topshirilgan); bekor qilingan yoki yo'q — 404. */
  http.get(`${API}/warehouse/wholesaler-returns/acts/:id/pdf`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const act = actByRef(params.id);
    if (!act || act.status === 'CANCELLED') return fail(404, 'NOT_FOUND', 'Akt topilmadi');
    const number = otNumber(act.seq);
    return pdf(`optovikka-topshirish-akti_${number}.pdf`, [`Tovarni optovikka topshirish akti ${number}`, act.wholesalerName, ...act.lines.map((line) => `${line.productName} · ${line.quantity} dona · ${line.basis}`)]);
  }),
];
