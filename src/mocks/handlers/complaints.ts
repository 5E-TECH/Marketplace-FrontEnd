import { http, HttpResponse } from 'msw';
import type { Complaint, ComplaintMeasure, ComplaintSource, ComplaintStatus } from '../../features/complaints/model/complaintTypes';
import { COMPLAINT_LIMITS, COMPLAINT_MEASURES, COMPLAINT_STATUSES } from '../../features/complaints/model/complaintTypes';
import { creativesOf } from '../catalog';
import { db } from '../db';
import { findMockUserById, type MockAccount } from '../fixtures/users';
import { MOCK_AFFILIATES, orderStore } from '../orderStore';
import { API, fail, ok, tashkentDate } from '../utils';
import { currentMockUser } from './auth';
import { openMockComplaintIncident } from './fraud';
import { mockAdminLeadCard, mockLeadStoredPhone } from './leadOrders';

/**
 * FE-47: mijoz shikoyatlari mocki — backend BE-67 (`AdminComplaintsController` + `ComplaintService`, dev b0e9ab7) bilan
 * bir xil: rollar, `forbidNonWhitelisted`, DTO va RPC tekshiruvlari, xato kodlari va matnlari, niqoblangan raqam,
 * yopishdagi choralar (firibgarlik markaziga hodisa). Mock lid, buyurtma va foydalanuvchi ID lari prefiksli
 * («L-1284», «O-1183», «U-0001») — backendda raqam; ID tekshiruvi prefiksdan keyingi raqamga backend qoidasini qo'llaydi.
 */

const WRITE = ['OPERATOR_LEAD', 'SUPERVISOR', 'ADMIN', 'SUPERADMIN'];
const ADMIN = ['ADMIN', 'SUPERADMIN'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const BIGINT = /^[1-9]\d{0,18}$/;
const MAX = BigInt('9223372036854775807');
const MINUTE = 60_000;

/** Backend `isLeadBigintId`; mock ID dagi «L-», «O-», «U-» prefiksi olib tashlanadi. */
const isId = (value: unknown) => typeof value === 'string' && BIGINT.test(value.replace(/^[LOU]-0*/, '')) && BigInt(value.replace(/^[LOU]-0*/, '')) <= MAX;

/** e2e: tashqi servis xatolari — katalog (kreativ o'chmadi → 502, shikoyat ochiq) va identity (blok → 502, yopilgan). */
export const mockComplaintFailures = { catalog: false, blockIdentity: false };

interface MockComplaint extends Omit<Complaint, 'customerPhone' | 'affiliateName' | 'createdByName' | 'closedByName'> {
  phone: string;
}

interface LeadRef {
  id: string;
  affiliateId: string | null;
  stream: { id: string; code: string } | null;
  productId: string;
  productName: string | null;
  orderId: string | null;
  customerName: string;
  phone: string;
}

let store: MockComplaint[] | null = null;
let nextId = 16;

const nameOf = (id: string | null) => {
  if (!id) return null;
  const affiliate = MOCK_AFFILIATES.find((item) => item.id === id);
  return affiliate ? affiliate.fullName : findMockUserById(id)?.name ?? null;
};

/** Lid kartasi (FE-26 mocki) — sotuvchi, sahifa, mahsulot, buyurtma; sayt lidida sotuvchi yo'q (backend: `affiliate_id` null). */
function leadRef(id: string): LeadRef | null {
  const card = mockAdminLeadCard(id);
  if (!card) return null;
  const affiliateId = card.source === 'SITE' ? null : card.stream?.affiliateId ?? null;
  return {
    id,
    affiliateId,
    stream: card.source === 'LANDING' && card.stream ? { id: `S-${card.stream.code}`, code: card.stream.code } : null,
    productId: card.product.id,
    productName: card.product.name || null,
    orderId: card.orderId ?? card.order?.id ?? null,
    customerName: card.customerName,
    // Shikoyat bazadagi raqamni saqlaydi (javobda niqob) — kartadagi `phone` (BE-139, faqat bron davomida) emas.
    phone: mockLeadStoredPhone(id),
  };
}

const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE).toISOString();

interface Seed {
  id: string; lead: string; status: ComplaintStatus; source: ComplaintSource; text: string; minutesAgo: number; by: string;
  creative?: boolean; reviewed?: { by: string; minutesAgo: number }; closed?: { by: string; minutesAgo: number; comment: string; measures: ComplaintMeasure[] };
}

/** Namuna: yangi, ko'rilmoqda, chorali va chorasiz yopilgan (lidlar — admin-lidlar va buyurtmalar mockidagilar). */
const SEEDS: readonly Seed[] = [
  { id: '15', lead: 'L-1209', status: 'NEW', source: 'OPERATOR_CALL', minutesAgo: 25, by: 'U-0003', creative: true,
    text: 'Soxta chegirma yoki «faqat bugun»\nReklama: Instagram\nMijoz so‘zlari: Videoda «faqat bugun 50% chegirma» deyilgan, narx esa odatdagidek ekan.' },
  { id: '14', lead: 'L-1183', status: 'NEW', source: 'OPERATOR_CALL', minutesAgo: 70, by: 'U-0003',
    text: 'Davolash va’dasi\nReklama: Telegram\nMijoz so‘zlari: Kanalda «bosh og‘rig‘ini davolaydi» deb yozilgan, quloqchin uchun g‘alati va’da.' },
  { id: '13', lead: 'L-1270', status: 'IN_REVIEW', source: 'SUPERVISOR', minutesAgo: 190, by: 'U-0004', reviewed: { by: 'U-0007', minutesAgo: 150 },
    text: 'Narx yoki yetkazish boshqacha aytilgan\nMijoz so‘zlari: Reklamada «bepul yetkazish» deyilgan, operator 30 000 so‘m dedi.' },
  { id: '12', lead: 'L-1157', status: 'CLOSED', source: 'OPERATOR_CALL', minutesAgo: 1600, by: 'U-0003', reviewed: { by: 'U-0007', minutesAgo: 1500 },
    closed: { by: 'U-0007', minutesAgo: 1440, comment: 'Yozuv tinglandi: reklamadagi aksiya sahifada yo‘q. Sotuvchi ogohlantiriladi.', measures: ['MISLEADING_AD'] },
    text: 'Soxta chegirma yoki «faqat bugun»\nReklama: Facebook\nMijoz so‘zlari: «Oxirgi 3 dona» deyilgan, ertasi kuni yana shu reklama chiqdi.' },
  { id: '11', lead: 'L-1019', status: 'CLOSED', source: 'SITE_FORM', minutesAgo: 6000, by: 'U-0007',
    closed: { by: 'U-0007', minutesAgo: 5900, comment: 'Reklama va sahifa bir xil — mijozga narx tushuntirildi, asossiz.', measures: [] },
    text: 'Mijoz sayt aloqa formasidan yozdi: reklamadagi rang boshqacha ko‘ringan.' },
];

function seed(): MockComplaint[] {
  return SEEDS.flatMap((item) => {
    const lead = leadRef(item.lead);
    if (!lead?.affiliateId) return [];
    const creativeId = item.creative ? creativesOf(lead.productId)[0]?.id ?? null : null;
    return [{
      id: item.id, status: item.status, source: item.source, text: item.text, leadId: lead.id, orderId: lead.orderId,
      // Xodim yozgani (admin qo'lda kiritgan SITE_FORM ham) — doim tasdiqlangan, mijoz yozgan raqam yo'q (BE-137).
      verified: true, claimedOrderNumber: null,
      customerName: lead.customerName, phone: lead.phone, productId: lead.productId, productName: lead.productName, affiliateId: lead.affiliateId, stream: lead.stream,
      creativeId, createdBy: item.by, createdAt: ago(item.minutesAgo),
      reviewedBy: item.reviewed?.by ?? null, reviewedAt: item.reviewed ? ago(item.reviewed.minutesAgo) : null,
      closedBy: item.closed?.by ?? null, closedAt: item.closed ? ago(item.closed.minutesAgo) : null,
      closeComment: item.closed?.comment ?? null, measures: item.closed?.measures ?? [],
      fraudIncidentId: item.closed?.measures.length ? '9' : null,
    }];
  });
}

const complaints = () => (store ??= seed());

/** e2e: bo'sh holat. */
export function clearMockComplaints(): void {
  store = [];
}

export function resetMockComplaints(): void {
  store = null;
  nextId = 16;
  Object.assign(mockComplaintFailures, { catalog: false, blockIdentity: false });
}

/** e2e: boshqa admin «Ko'rilmoqda»ga oldi yoki yopdi (409 tekshiruvi). */
export function setMockComplaintStatus(id: string, status: ComplaintStatus): void {
  const item = complaints().find((complaint) => complaint.id === id);
  if (!item) return;
  const now = new Date().toISOString();
  Object.assign(item, status === 'NEW' ? { status } : status === 'IN_REVIEW' ? { status, reviewedBy: 'U-0008', reviewedAt: now }
    : { status, closedBy: 'U-0008', closedAt: now, closeComment: 'Boshqa admin yopdi', measures: [] });
}

export const mockComplaints = (): readonly MockComplaint[] => complaints();

/**
 * e2e: saytdagi ochiq formadan kelgan shikoyat (BE-137 `SiteComplaintService`; `POST /storefront/complaints` — do'kon
 * frontendi): yozuvchisiz (`createdBy` null), manba SITE_FORM. Lid topilmasa — lidsiz: sotuvchi, mahsulot, buyurtma va
 * sahifa bo'sh, aloqa — formadagi, `verified` doim false. Lid bo'lsa aloqa — lidniki; `verified` — havola tokeni bilan.
 */
export function addMockSiteComplaint(input: { text: string; phone: string; name?: string | null; orderNumber?: string | null; leadId?: string; verified?: boolean }): MockComplaint {
  const lead = input.leadId ? leadRef(input.leadId) : null;
  const item: MockComplaint = {
    id: String(nextId), status: 'NEW', source: 'SITE_FORM', text: input.text, leadId: lead?.id ?? null, orderId: lead?.orderId ?? null,
    verified: lead ? input.verified ?? false : false, claimedOrderNumber: input.orderNumber ?? null,
    customerName: lead ? lead.customerName : input.name ?? null, phone: lead ? lead.phone : input.phone,
    productId: lead?.productId ?? null, productName: lead?.productName ?? null, affiliateId: lead?.affiliateId ?? null, stream: lead?.stream ?? null,
    creativeId: null, createdBy: null, createdAt: new Date().toISOString(),
    reviewedBy: null, reviewedAt: null, closedBy: null, closedAt: null, closeComment: null, measures: [], fraudIncidentId: null,
  };
  nextId += 1;
  complaints().unshift(item);
  return item;
}

/** Har javobda raqam niqoblangan (backend `maskPhone`). */
const dto = (item: MockComplaint): Complaint => {
  const { phone, ...rest } = item;
  return {
    ...rest,
    customerPhone: `****${phone.replace(/\D/g, '').slice(-4)}`,
    affiliateName: nameOf(item.affiliateId),
    createdByName: nameOf(item.createdBy),
    closedByName: nameOf(item.closedBy),
  };
};

// ── Tekshiruv (global ValidationPipe va RPC payload) ──

/** class-validator xatosi: `message[]` va `details[{ field, error }]` (AllExceptionsFilter). */
let requestCounter = 0;
const invalid = (field: string, error: string) => {
  requestCounter += 1;
  return HttpResponse.json(
    { statusCode: 400, message: [error], errorCode: 'VALIDATION_ERROR', details: [{ field, error }], requestId: `mock-c${String(requestCounter)}` },
    { status: 400 },
  );
};

function unknownField(body: Record<string, unknown>, allowed: readonly string[]) {
  const extra = Object.keys(body).find((key) => !allowed.includes(key));
  return extra ? invalid(extra, `property ${extra} should not exist`) : null;
}

const trimmed = (value: unknown) => (typeof value === 'string' ? value.trim() : value);
const hasNul = (value: unknown) => typeof value === 'string' && value.includes('\u0000');

function textError(field: string, value: unknown, max: number, empty: string) {
  if (typeof value !== 'string') return invalid(field, field === 'comment' ? empty : `${field} must be a string`);
  if (!value) return invalid(field, empty);
  if (value.length > max) return invalid(field, `${field} must be shorter than or equal to ${max} characters`);
  if (hasNul(value)) return invalid(field, `${field} da NUL belgisi bo‘lmasin`);
  return null;
}

function guard(request: Request, cookies: Record<string, string>, roles: readonly string[]): { actor: MockAccount; denied: null } | { actor: null; denied: Response } {
  const actor = currentMockUser(request, cookies);
  if (!actor) return { actor: null, denied: fail(401, 'UNAUTHENTICATED', 'Token bekor qilingan, qayta tizimga kiring') };
  if (!roles.includes(actor.role)) return { actor: null, denied: fail(403, 'FORBIDDEN', 'Bu amal uchun ruxsat yetarli emas') };
  return { actor, denied: null };
}

/** `ParseLeadIdPipe`: raqam emas — 400. */
const badId = (id: string) => (isId(id) ? null : fail(400, 'VALIDATION_ERROR', 'id musbat son bo‘lishi kerak'));

const conflict = (status: ComplaintStatus) => fail(409, 'COMPLAINT_STATUS_CONFLICT', status === 'CLOSED' ? 'Shikoyat allaqachon yopilgan' : 'Shikoyat allaqachon ko‘rib chiqilmoqda');

/** Toshkent kuni boshi (UTC+5). */
const dayStart = (day: string, plus = 0) => Date.parse(`${day}T00:00:00+05:00`) + plus * 24 * 60 * MINUTE;

export const complaintHandlers = [
  http.post(`${API}/admin/complaints`, async ({ request, cookies }) => {
    const { actor, denied } = guard(request, cookies, WRITE);
    if (denied) return denied;
    const raw = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const body = typeof raw === 'object' && raw !== null ? raw : {};
    const extra = unknownField(body, ['leadId', 'orderId', 'creativeId', 'source', 'text']);
    if (extra) return extra;
    for (const field of ['leadId', 'orderId', 'creativeId'] as const) {
      if (body[field] !== undefined && !isId(body[field])) return invalid(field, `${field} musbat son bo‘lishi kerak`);
    }
    if (body.source !== undefined && !(typeof body.source === 'string' && ['OPERATOR_CALL', 'SUPERVISOR', 'SITE_FORM'].includes(body.source))) {
      return invalid('source', 'source must be one of the following values: OPERATOR_CALL, SUPERVISOR, SITE_FORM');
    }
    const text = trimmed(body.text);
    const textProblem = textError('text', text, COMPLAINT_LIMITS.text, 'text shikoyat matni majburiy');
    if (textProblem) return textProblem;
    const leadId = body.leadId as string | undefined;
    const orderId = body.orderId as string | undefined;
    if (!leadId === !orderId) return invalid('leadId', 'leadId yoki orderId — bittasi kerak');
    // Lid: berilgani yoki buyurtma yaratilgan lid.
    const order = orderId ? orderStore().orders.get(orderId) ?? null : null;
    const lead = leadId ? leadRef(leadId) : order ? leadRef(order.leadId) : null;
    if (!lead) return fail(404, 'NOT_FOUND', leadId ? 'Lid topilmadi' : 'Buyurtma topilmadi yoki sotuvchi lididan yaratilmagan');
    if (!lead.affiliateId) return fail(409, 'COMPLAINT_NO_AFFILIATE', 'Lid sotuvchi sahifasidan emas — shikoyat sotuvchiga bog‘lanmaydi');
    const creativeId = body.creativeId as string | undefined;
    if (creativeId && !creativesOf(lead.productId).some((creative) => creative.id === creativeId)) {
      return invalid('creativeId', 'creativeId lid mahsulotining kreativi emas');
    }
    const source: ComplaintSource = actor.role === 'OPERATOR_LEAD' ? 'OPERATOR_CALL' : actor.role === 'SUPERVISOR' ? 'SUPERVISOR' : (body.source as ComplaintSource | undefined) ?? 'SUPERVISOR';
    const item: MockComplaint = {
      id: String(nextId), status: 'NEW', source, text: String(text), leadId: lead.id, orderId: orderId ?? lead.orderId,
      verified: true, claimedOrderNumber: null, customerName: lead.customerName, phone: lead.phone, productId: lead.productId, productName: lead.productName, affiliateId: lead.affiliateId, stream: lead.stream,
      creativeId: creativeId ?? null, createdBy: actor.id, createdAt: new Date().toISOString(),
      reviewedBy: null, reviewedAt: null, closedBy: null, closedAt: null, closeComment: null, measures: [], fraudIncidentId: null,
    };
    nextId += 1;
    complaints().unshift(item);
    // Backend: sotuvchi bo'yicha 30 kunda ≥ 3 shikoyat — firibgarlik markazida signal (mockda hodisa ochilmaydi).
    return ok(dto(item), 201);
  }),

  http.get(`${API}/admin/complaints`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, ADMIN);
    if (denied) return denied;
    const params = new URL(request.url).searchParams;
    const query = Object.fromEntries(params.entries());
    const extra = unknownField(query, ['page', 'limit', 'status', 'affiliateId', 'verified', 'from', 'to']);
    if (extra) return extra;
    const int = (field: string, min: number, max?: number) => {
      const value = query[field];
      if (value === undefined) return null;
      const number = Number(value);
      if (!Number.isInteger(number)) return invalid(field, `${field} must be an integer number`);
      if (number < min) return invalid(field, `${field} must not be less than ${min}`);
      if (max !== undefined && number > max) return invalid(field, `${field} must not be greater than ${max}`);
      return null;
    };
    const numberProblem = int('page', 1) ?? int('limit', 1, 100);
    if (numberProblem) return numberProblem;
    if (query.status !== undefined && !(COMPLAINT_STATUSES as readonly string[]).includes(query.status)) {
      return invalid('status', 'status must be one of the following values: NEW, IN_REVIEW, CLOSED');
    }
    if (query.affiliateId !== undefined && !isId(query.affiliateId)) return invalid('affiliateId', 'affiliateId musbat son bo‘lishi kerak');
    // BE-137: `verified=false` — saytdan havolasiz yuborilganlar.
    if (query.verified !== undefined && !['true', 'false'].includes(query.verified)) return invalid('verified', 'verified must be one of the following values: true, false');
    for (const field of ['from', 'to'] as const) {
      const value = query[field];
      if (value === undefined) continue;
      if (!Number.isFinite(Date.parse(value))) return invalid(field, `${field} must be a valid ISO 8601 date string`);
      if (!DAY.test(value)) return invalid(field, `${field} YYYY-MM-DD ko‘rinishida bo‘lsin`);
    }
    if (query.from && query.to && query.from > query.to) return invalid('from', 'from to dan keyin bo‘lmasin');
    const page = Number(query.page ?? 1);
    const limit = Number(query.limit ?? 20);
    const rows = complaints()
      .filter((item) => !query.status || item.status === query.status)
      .filter((item) => !query.affiliateId || item.affiliateId === query.affiliateId)
      .filter((item) => query.verified === undefined || item.verified === (query.verified === 'true'))
      .filter((item) => !query.from || Date.parse(item.createdAt) >= dayStart(query.from))
      .filter((item) => !query.to || Date.parse(item.createdAt) < dayStart(query.to, 1))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || Number(b.id) - Number(a.id));
    return ok({ items: rows.slice((page - 1) * limit, page * limit).map(dto), total: rows.length, page, limit, totalPages: Math.ceil(rows.length / limit) });
  }),

  http.get(`${API}/admin/complaints/:id`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies, ADMIN);
    if (denied) return denied;
    const id = String(params.id);
    const wrong = badId(id);
    if (wrong) return wrong;
    const item = complaints().find((complaint) => complaint.id === id);
    return item ? ok(dto(item)) : fail(404, 'NOT_FOUND', 'Shikoyat topilmadi');
  }),

  http.post(`${API}/admin/complaints/:id/review`, ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies, ADMIN);
    if (denied) return denied;
    const id = String(params.id);
    const wrong = badId(id);
    if (wrong) return wrong;
    const item = complaints().find((complaint) => complaint.id === id);
    if (!item) return fail(404, 'NOT_FOUND', 'Shikoyat topilmadi');
    if (item.status !== 'NEW') return conflict(item.status);
    Object.assign(item, { status: 'IN_REVIEW', reviewedBy: actor.id, reviewedAt: new Date().toISOString() });
    return ok(dto(item));
  }),

  http.post(`${API}/admin/complaints/:id/close`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies, ADMIN);
    if (denied) return denied;
    const id = String(params.id);
    const wrong = badId(id);
    if (wrong) return wrong;
    const raw = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const body = typeof raw === 'object' && raw !== null ? raw : {};
    const extra = unknownField(body, ['comment', 'measures']);
    if (extra) return extra;
    const comment = trimmed(body.comment);
    const commentProblem = textError('comment', comment, COMPLAINT_LIMITS.comment, 'comment izoh majburiy');
    if (commentProblem) return commentProblem;
    if (body.measures !== undefined) {
      if (!Array.isArray(body.measures)) return invalid('measures', 'measures must be an array');
      if (new Set(body.measures).size !== body.measures.length) return invalid('measures', 'All measures\'s elements must be unique');
      if (body.measures.some((value) => !(COMPLAINT_MEASURES as readonly unknown[]).includes(value))) {
        return invalid('measures', 'each value in measures must be one of the following values: REMOVE_CREATIVE, MISLEADING_AD, BLOCK_AFFILIATE');
      }
    }
    const measures = (body.measures ?? []) as ComplaintMeasure[];
    const item = complaints().find((complaint) => complaint.id === id);
    if (!item) return fail(404, 'NOT_FOUND', 'Shikoyat topilmadi');
    if (item.status === 'CLOSED') return conflict(item.status);
    const { creativeId, productId, affiliateId } = item;
    if (measures.includes('REMOVE_CREATIVE')) {
      if (!creativeId || !productId) return fail(400, 'COMPLAINT_MEASURE_NOT_APPLICABLE', 'Shikoyatda kreativ yo‘q — «Kreativni o‘chirish» mumkin emas');
      if (mockComplaintFailures.catalog) return fail(502, 'INTERNAL_ERROR', 'Kreativ o‘chirilmadi (katalog javob bermadi) — shikoyat yopilmadi, qayta urinib ko‘ring');
      // Kreativ katalogda o'chadi (offerdan chiqadi); allaqachon o'chirilgan bo'lsa — yopish davom etadi.
      db.creatives[productId] = creativesOf(productId).filter((creative) => creative.id !== creativeId);
    }
    // BE-137: saytdan kelgan, sotuvchiga bog'lanmagan shikoyat — chora qo'llanmaydi, faqat izoh bilan yopiladi.
    if (measures.length && !affiliateId) return fail(400, 'COMPLAINT_MEASURE_NOT_APPLICABLE', 'Shikoyat sotuvchiga bog‘lanmagan — chora qo‘llanmaydi, faqat izoh bilan yoping');
    const now = new Date().toISOString();
    const incident = measures.length && affiliateId
      ? openMockComplaintIncident({
        complaintId: item.id, text: item.text, comment: String(comment), affiliateId, affiliateName: nameOf(affiliateId), leadId: item.leadId,
        streamCode: item.stream?.code ?? null, productName: item.productName,
        creativeId: item.creativeId, measures, actor: { id: actor.id, name: actor.name },
      })
      : null;
    Object.assign(item, { status: 'CLOSED', closedBy: actor.id, closedAt: now, closeComment: String(comment), measures, fraudIncidentId: incident });
    if (measures.includes('BLOCK_AFFILIATE') && affiliateId) {
      if (mockComplaintFailures.blockIdentity) {
        return fail(502, 'INTERNAL_ERROR', 'Shikoyat yopildi, sahifalar to‘xtatildi va chora tarixga yozildi, lekin akkaunt bloklanmadi — «Foydalanuvchilar» bo‘limida bloklang');
      }
      const account = findMockUserById(affiliateId);
      if (account) Object.assign(account, { isBlocked: true, authVersion: account.authVersion + 1 });
    }
    return ok(dto(item));
  }),
];

/** Bugungi Toshkent kuni (e2e filtrlari uchun). */
export const mockComplaintToday = () => tashkentDate(Date.now());
