import { http, type HttpHandler } from 'msw';
import { adjustKey, adjustReason } from '../../features/inventoryCount/lib/countAdjust';
import { summarize } from '../../features/inventoryCount/lib/countDifference';
import { COUNT_STATUSES, COUNT_TYPES, type CountStatus, type CountType } from '../../features/inventoryCount/model/inventoryCountTypes';
import { db } from '../db';
import type { MockSku } from '../fixtures/inbound';
import { samplePdf } from '../samplePdf';
import { API, addDays, fail, ok, pageOf, tashkentDate } from '../utils';
import { extraFields, guard, rejected } from './staff';
import { recordMovement } from './warehouse';

/**
 * Inventarizatsiya (FE-75, OMB-7) — taklif (docs/api-taklif/fe-75-inventarizatsiya.md), backendda hali yo'q. Mock qat'iy
 * NestJS kabi: `forbidNonWhitelisted` (ortiqcha maydon/parametr — 400), class-validator xabarlari, rol — 403, yo'q vazifa —
 * 404 `COUNT_NOT_FOUND`, holat xatolari — 409, band qilingandan kam tuzatish — 422 `INSUFFICIENT_STOCK` (BE-16 qoidasi).
 * - Ro'yxat va karta, natija PDF — ADMIN, WAREHOUSE, SUPERADMIN; vazifa ochish, tasdiq, bekor — ADMIN, SUPERADMIN;
 *   boshlash, skan, son, yakunlash — WAREHOUSE, SUPERADMIN.
 * - Tizimdagi son (`expected`) — qator birinchi sanalganda qoldiqdan yoziladi, sanash tugaguncha javobda `null`.
 * - Yakunlash: hamma qator sanalgan bo'lishi shart (409 `COUNT_INCOMPLETE`); farq bor — REVIEW, yo'q — COMPLETED.
 * - Tasdiq: farqi bor har qator uchun `ADJUST` harakati (`referenceType: INVENTORY_COUNT`), bitta tranzaksiya kabi —
 *   bittasi o'tmasa hech biri yozilmaydi. Tuzatish kaliti `inventory-count:{id}:{variantId}` — BE-16 `adjust` javoblari
 *   bilan umumiy (`replies`): oldin shu kalit bilan tuzatilgan qator qayta o'zgarmaydi.
 * Ssenariy cookie `mockInventoryCounts=missing` — hamma yo'l 404 «Cannot …» (backend hali bermaydi).
 */
interface MockCountLine {
  variantId: string;
  expected: number | null;
  counted: number | null;
  countedAt: string | null;
  adjustedAt: string | null;
}

interface Person { id: string; name: string }

interface MockCount {
  id: string;
  type: CountType;
  status: CountStatus;
  source: 'SCHEDULE' | 'MANUAL';
  plannedFor: string;
  note: string | null;
  createdAt: string;
  createdBy: Person | null;
  startedAt: string | null;
  startedBy: Person | null;
  finishedAt: string | null;
  finishedBy: Person | null;
  approvedAt: string | null;
  approvedBy: Person | null;
  approvalComment: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  lines: MockCountLine[];
}

const READ = ['ADMIN', 'WAREHOUSE', 'SUPERADMIN'];
const MANAGE = ['ADMIN', 'SUPERADMIN'];
const COUNT = ['WAREHOUSE', 'SUPERADMIN'];
const ID = /^[1-9]\d{0,18}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SAMPLE_MAX = 50;
const PLAN_AHEAD_DAYS = 62;
const WORKER: Person = { id: 'U-0005', name: 'Otabek Nurmatov' };
const ADMIN: Person = { id: 'U-0007', name: 'Nodira Karimova' };

/** Toshkent vaqti bo'yicha ISO: kun + «HH:MM». */
const at = (day: string, clock: string) => new Date(`${day}T${clock}:00+05:00`).toISOString();
const firstOfMonth = (day: string) => `${day.slice(0, 7)}-01`;
const nextMonthFirst = (day: string) => {
  const [year, month] = day.split('-').map(Number);
  return month === 12 ? `${String(year + 1)}-01-01` : `${String(year)}-${String(month + 1).padStart(2, '0')}-01`;
};

const line = (variantId: string, expected: number | null, counted: number | null, countedAt: string | null, adjustedAt: string | null = null): MockCountLine => ({ variantId, expected, counted, countedAt, adjustedAt });

/**
 * Namuna (Namuna Savdo MChJ SKU lari, `fixtures/inbound`): bugungi tanlab sanash rejada; kechagisi — farq bilan, tasdiq
 * kutmoqda (Oshxona tarozisi −1, 2% — chegaradan oshgan); oy boshidagi to'liq — farqsiz yakunlangan; 2 kun oldingisi —
 * tasdiqlangan (Elektr choynak −1); keyingi oy boshidagi to'liq — rejada.
 */
function seed(): MockCount[] {
  const today = tashkentDate();
  const yesterday = addDays(today, -1);
  const twoDays = addDays(today, -2);
  // Oy boshidagi to'liq sanash: bugun 1-kun bo'lsa — o'tgan oyniki (kelajakdagi vaqt yozilmasin).
  const first = firstOfMonth(today) === today ? firstOfMonth(addDays(today, -1)) : firstOfMonth(today);
  const base = { source: 'SCHEDULE' as const, note: null, createdBy: null, startedAt: null, startedBy: null, finishedAt: null, finishedBy: null, approvedAt: null, approvedBy: null, approvalComment: null, cancelledAt: null, cancelReason: null };
  return [
    { ...base, id: '15', type: 'FULL', status: 'PLANNED', plannedFor: nextMonthFirst(today), createdAt: at(today, '00:05'), lines: ['50101', '50201', '50301', '50401'].map((id) => line(id, null, null, null)) },
    { ...base, id: '14', type: 'SAMPLE', status: 'PLANNED', plannedFor: today, createdAt: at(today, '00:05'), lines: ['50101', '50201', '50301'].map((id) => line(id, null, null, null)) },
    {
      ...base, id: '13', type: 'SAMPLE', status: 'REVIEW', plannedFor: yesterday, createdAt: at(yesterday, '00:05'),
      startedAt: at(yesterday, '17:40'), startedBy: WORKER, finishedAt: at(yesterday, '17:52'), finishedBy: WORKER,
      lines: [line('50401', 1, 1, at(yesterday, '17:44')), line('50201', 49, 48, at(yesterday, '17:50'))],
    },
    {
      ...base, id: '12', type: 'FULL', status: 'COMPLETED', plannedFor: first, createdAt: at(first, '00:05'),
      startedAt: at(first, '18:10'), startedBy: WORKER, finishedAt: at(first, '19:02'), finishedBy: WORKER,
      lines: [line('50101', 128, 128, at(first, '18:31')), line('50201', 49, 49, at(first, '18:40')), line('50301', 28, 28, at(first, '18:47')), line('50401', 1, 1, at(first, '18:55'))],
    },
    {
      ...base, id: '11', type: 'SAMPLE', status: 'COMPLETED', plannedFor: twoDays, createdAt: at(twoDays, '00:05'),
      startedAt: at(twoDays, '17:35'), startedBy: WORKER, finishedAt: at(twoDays, '17:44'), finishedBy: WORKER,
      approvedAt: at(twoDays, '18:20'), approvedBy: ADMIN, approvalComment: 'Qayta sanaldi — bitta quti bo‘sh chiqdi',
      lines: [line('50301', 29, 28, at(twoDays, '17:41'), at(twoDays, '18:20')), line('50101', 128, 128, at(twoDays, '17:38'))],
    },
  ] as MockCount[];
}

let counts: MockCount[] = seed();

export function resetMockInventoryCounts(): void {
  counts = seed();
}

/** E2E: vazifa qo'shish yoki o'zgartirish. */
export function mockInventoryCounts(): MockCount[] {
  return counts;
}

const numberOf = (count: Pick<MockCount, 'id'>) => `INV-${count.id.padStart(6, '0')}`;
const skuOfVariant = (variantId: string): MockSku | undefined => db.inbound.skus.find((item) => item.variantId === variantId);
const wholesalerName = (sku: MockSku | undefined) => (sku ? db.inbound.wholesalers.find((item) => item.id === sku.wholesalerId)?.name ?? null : null);
const blind = (count: MockCount) => count.status === 'PLANNED' || count.status === 'COUNTING';

function lineView(count: MockCount, entry: MockCountLine) {
  const sku = skuOfVariant(entry.variantId);
  return {
    variantId: entry.variantId, productName: sku?.name ?? `#${entry.variantId}`, sku: sku ? `SKU-${sku.productId}` : null, barcode: sku?.barcode ?? null,
    cell: sku?.cell ?? null, wholesalerId: sku?.wholesalerId ?? null, wholesalerName: wholesalerName(sku),
    expected: blind(count) ? null : entry.expected, counted: entry.counted, countedAt: entry.countedAt, adjustedAt: entry.adjustedAt,
  };
}

function summaryOf(count: MockCount) {
  return summarize(count.lines.map((entry) => ({ expected: blind(count) ? null : entry.expected, counted: entry.counted })));
}

function view(count: MockCount, withLines = true) {
  return {
    id: count.id, number: numberOf(count), type: count.type, status: count.status, source: count.source, plannedFor: count.plannedFor, note: count.note,
    createdAt: count.createdAt, createdBy: count.createdBy, startedAt: count.startedAt, startedBy: count.startedBy, finishedAt: count.finishedAt,
    finishedBy: count.finishedBy, approvedAt: count.approvedAt, approvedBy: count.approvedBy, approvalComment: count.approvalComment,
    cancelledAt: count.cancelledAt, cancelReason: count.cancelReason, summary: summaryOf(count),
    ...(withLines ? { lines: count.lines.map((entry) => lineView(count, entry)) } : {}),
  };
}

const progress = (count: MockCount) => ({ lines: count.lines.length, counted: count.lines.filter((entry) => entry.counted !== null).length });
const routeMissing = (request: Request) => fail(404, 'NOT_FOUND', `Cannot ${request.method} ${new URL(request.url).pathname}`);
const missing = (cookies: Record<string, string>) => cookies.mockInventoryCounts === 'missing';
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isInt = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value);
const person = (actor: { id: string; name: string }): Person => ({ id: actor.id, name: actor.name });

/** `ParseIdPipe` + topish: noto'g'ri id — 400, yo'q — 404. */
function findCount(id: unknown): { count: MockCount; error?: undefined } | { count?: undefined; error: Response } {
  const value = String(id);
  if (!ID.test(value)) return { error: rejected([{ field: 'id', error: 'id musbat butun son bo‘lishi kerak' }]) };
  const count = counts.find((item) => item.id === value);
  return count ? { count } : { error: fail(404, 'COUNT_NOT_FOUND', 'Inventarizatsiya topilmadi') };
}

async function bodyOf(request: Request): Promise<Record<string, unknown>> {
  const raw = (await request.text().catch(() => '')).trim();
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return isObject(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/** Kod: shtrix-kod yoki SKU (`SKU-502`), harf farqsiz — HQ ombordagi faol SKU lardan. */
function findByCode(code: string): MockSku | undefined {
  const value = code.trim().toUpperCase();
  return db.inbound.skus.find((item) => item.barcode === code.trim() || `SKU-${item.productId}` === value);
}

const notCounting = (count: MockCount) => fail(409, 'COUNT_NOT_COUNTING', count.status === 'PLANNED' ? 'Sanash hali boshlanmagan' : 'Sanash yakunlangan — son o‘zgarmaydi');

/** Birinchi sanoqda tizimdagi son yoziladi (o'sha paytdagi «omborda»). */
function countLine(entry: MockCountLine, counted: number) {
  if (entry.expected === null) entry.expected = skuOfVariant(entry.variantId)?.onHand ?? 0;
  entry.counted = counted;
  entry.countedAt = new Date().toISOString();
}

const textField = (body: Record<string, unknown>, field: string, min: number, max: number, required: boolean) => {
  const value = body[field];
  if (value === undefined && !required) return [];
  if (typeof value !== 'string') return [{ field, error: `${field} must be a string` }];
  const trimmed = value.trim();
  if (trimmed.length < min) return [{ field, error: `${field} must be longer than or equal to ${String(min)} characters` }];
  if (value.length > max) return [{ field, error: `${field} must be shorter than or equal to ${String(max)} characters` }];
  return [];
};

export const inventoryCountHandlers: HttpHandler[] = [
  http.get(`${API}/admin/inventory/counts`, ({ request, cookies }) => {
    if (missing(cookies)) return routeMissing(request);
    const { denied } = guard(request, cookies, READ);
    if (denied) return denied;
    const url = new URL(request.url);
    const errors = extraFields(url.searchParams.keys(), ['page', 'limit', 'status', 'type']);
    const status = url.searchParams.get('status');
    const type = url.searchParams.get('type');
    const limit = url.searchParams.get('limit');
    if (status !== null && !(COUNT_STATUSES as readonly string[]).includes(status)) errors.push({ field: 'status', error: `status must be one of the following values: ${COUNT_STATUSES.join(', ')}` });
    if (type !== null && !(COUNT_TYPES as readonly string[]).includes(type)) errors.push({ field: 'type', error: `type must be one of the following values: ${COUNT_TYPES.join(', ')}` });
    if (limit !== null && Number(limit) > 100) errors.push({ field: 'limit', error: 'limit must not be greater than 100' });
    if (errors.length) return rejected(errors);
    const list = counts
      .filter((item) => (!status || item.status === status) && (!type || item.type === type))
      .sort((a, b) => b.plannedFor.localeCompare(a.plannedFor) || Number(b.id) - Number(a.id));
    const tally = Object.fromEntries([...COUNT_STATUSES, 'OVER_THRESHOLD'].map((key) => [key, 0])) as Record<CountStatus | 'OVER_THRESHOLD', number>;
    counts.forEach((item) => {
      tally[item.status] += 1;
      if (item.status === 'REVIEW' && summaryOf(item).overThreshold) tally.OVER_THRESHOLD += 1;
    });
    const page = pageOf(list, url, 20);
    return ok({ ...page, items: page.items.map((item) => view(item, false)), counts: tally });
  }),

  http.post(`${API}/admin/inventory/counts`, async ({ request, cookies }) => {
    if (missing(cookies)) return routeMissing(request);
    const { denied, actor } = guard(request, cookies, MANAGE);
    if (denied) return denied;
    const body = await bodyOf(request);
    const errors = extraFields(Object.keys(body), ['type', 'plannedFor', 'sampleSize', 'note']);
    const today = tashkentDate();
    if (!(COUNT_TYPES as readonly unknown[]).includes(body.type)) errors.push({ field: 'type', error: `type must be one of the following values: ${COUNT_TYPES.join(', ')}` });
    const plannedFor = typeof body.plannedFor === 'string' ? body.plannedFor : '';
    if (!DAY.test(plannedFor) || Number.isNaN(Date.parse(`${plannedFor}T00:00:00Z`))) errors.push({ field: 'plannedFor', error: 'plannedFor must be a valid ISO 8601 date string' });
    else if (plannedFor < today) errors.push({ field: 'plannedFor', error: 'Reja kuni bugundan oldin bo‘lmasin' });
    else if (plannedFor > addDays(today, PLAN_AHEAD_DAYS)) errors.push({ field: 'plannedFor', error: `Reja kuni ${String(PLAN_AHEAD_DAYS)} kundan uzoq bo‘lmasin` });
    if (body.type === 'SAMPLE') {
      if (!isInt(body.sampleSize)) errors.push({ field: 'sampleSize', error: 'sampleSize must be an integer number' });
      else if (body.sampleSize < 1) errors.push({ field: 'sampleSize', error: 'sampleSize must not be less than 1' });
      else if (body.sampleSize > SAMPLE_MAX) errors.push({ field: 'sampleSize', error: `sampleSize must not be greater than ${String(SAMPLE_MAX)}` });
    } else if (body.type === 'FULL' && body.sampleSize !== undefined) {
      errors.push({ field: 'sampleSize', error: 'sampleSize faqat tanlab sanashda beriladi' });
    }
    if (body.note !== undefined && body.note !== null) errors.push(...textField(body, 'note', 0, 500, false));
    if (errors.length) return rejected(errors);
    const type = body.type as CountType;
    if (type === 'FULL') {
      const same = counts.find((item) => item.type === 'FULL' && item.status !== 'CANCELLED' && item.plannedFor.slice(0, 7) === plannedFor.slice(0, 7));
      if (same) return fail(409, 'FULL_COUNT_EXISTS', `Bu oy uchun to‘liq inventarizatsiya allaqachon bor: ${numberOf(same)}`);
    }
    const stocked = db.inbound.skus.filter((item) => item.onHand > 0);
    if (!stocked.length) return fail(409, 'NOTHING_TO_COUNT', 'Omborda sanaladigan tovar yo‘q');
    // Tanlab sanash: eng uzoq sanalmaganlari oldin (hech sanalmagan — eng oldin), keyin SKU tartibi.
    const lastCounted = (variantId: string) => counts.flatMap((item) => item.lines).filter((entry) => entry.variantId === variantId && entry.countedAt).reduce((max, entry) => ((entry.countedAt ?? '') > max ? entry.countedAt ?? '' : max), '');
    const chosen = type === 'FULL'
      ? stocked
      : [...stocked].sort((a, b) => lastCounted(a.variantId).localeCompare(lastCounted(b.variantId)) || a.variantId.localeCompare(b.variantId)).slice(0, body.sampleSize as number);
    const count: MockCount = {
      id: String(Math.max(0, ...counts.map((item) => Number(item.id))) + 1), type, status: 'PLANNED', source: 'MANUAL', plannedFor,
      note: typeof body.note === 'string' && body.note.trim() ? body.note.trim() : null, createdAt: new Date().toISOString(), createdBy: person(actor),
      startedAt: null, startedBy: null, finishedAt: null, finishedBy: null, approvedAt: null, approvedBy: null, approvalComment: null, cancelledAt: null, cancelReason: null,
      lines: chosen.map((item) => line(item.variantId, null, null, null)),
    };
    counts.push(count);
    return ok(view(count), 201);
  }),

  http.get(`${API}/admin/inventory/counts/:id/result.pdf`, ({ request, cookies, params }) => {
    if (missing(cookies)) return routeMissing(request);
    const { denied } = guard(request, cookies, READ);
    if (denied) return denied;
    const { count, error } = findCount(params.id);
    if (error) return error;
    if (count.status !== 'REVIEW' && count.status !== 'COMPLETED') return fail(409, 'COUNT_NOT_FINISHED', 'Natija sanash yakunlangach tuziladi');
    const lines = count.lines.map((entry) => lineView(count, entry));
    const groups = [...new Set(lines.map((entry) => entry.wholesalerName ?? '—'))];
    const text = [`Inventarizatsiya natijasi ${numberOf(count)}`, ...groups.flatMap((name) => [name, ...lines.filter((entry) => (entry.wholesalerName ?? '—') === name).map((entry) => `${entry.productName}: ${String(entry.expected)} / ${String(entry.counted)}`)])];
    return new Response(samplePdf(text).buffer as ArrayBuffer, {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="inventarizatsiya-${numberOf(count)}.pdf"` },
    });
  }),

  http.get(`${API}/admin/inventory/counts/:id`, ({ request, cookies, params }) => {
    if (missing(cookies)) return routeMissing(request);
    const { denied } = guard(request, cookies, READ);
    if (denied) return denied;
    const errors = extraFields(new URL(request.url).searchParams.keys(), []);
    if (errors.length) return rejected(errors);
    const { count, error } = findCount(params.id);
    return error ?? ok(view(count));
  }),

  http.post(`${API}/admin/inventory/counts/:id/start`, async ({ request, cookies, params }) => {
    if (missing(cookies)) return routeMissing(request);
    const { denied, actor } = guard(request, cookies, COUNT);
    if (denied) return denied;
    const errors = extraFields(Object.keys(await bodyOf(request)), []);
    if (errors.length) return rejected(errors);
    const { count, error } = findCount(params.id);
    if (error) return error;
    if (count.status !== 'PLANNED') return fail(409, 'COUNT_NOT_PLANNED', 'Sanash allaqachon boshlangan yoki yakunlangan');
    if (count.plannedFor > tashkentDate()) return fail(409, 'COUNT_NOT_DUE', `Sanash ${count.plannedFor.split('-').reverse().join('.')} kuni boshlanadi`);
    count.status = 'COUNTING';
    count.startedAt = new Date().toISOString();
    count.startedBy = person(actor);
    return ok(view(count));
  }),

  http.post(`${API}/admin/inventory/counts/:id/scans`, async ({ request, cookies, params }) => {
    if (missing(cookies)) return routeMissing(request);
    const { denied } = guard(request, cookies, COUNT);
    if (denied) return denied;
    const body = await bodyOf(request);
    const errors = [...extraFields(Object.keys(body), ['code', 'quantity']), ...textField(body, 'code', 1, 100, true)];
    if (body.quantity !== undefined && (!isInt(body.quantity) || body.quantity < 1 || body.quantity > 1000)) errors.push({ field: 'quantity', error: 'quantity must be an integer between 1 and 1000' });
    if (errors.length) return rejected(errors);
    const { count, error } = findCount(params.id);
    if (error) return error;
    if (count.status !== 'COUNTING') return notCounting(count);
    const code = String(body.code).trim();
    const sku = findByCode(code);
    if (!sku) return fail(404, 'CODE_NOT_FOUND', `Kod topilmadi: ${code}`);
    let entry = count.lines.find((item) => item.variantId === sku.variantId);
    if (!entry) {
      // Tanlab sanashda ro'yxatdagi tovar sanaladi; to'liqda — ro'yxatda yo'q (tizimda 0) tovar ham qo'shiladi.
      if (count.type === 'SAMPLE') return fail(409, 'NOT_IN_COUNT', `${sku.name} bu sanashda yo‘q`);
      entry = line(sku.variantId, null, null, null);
      count.lines.push(entry);
    }
    countLine(entry, (entry.counted ?? 0) + (isInt(body.quantity) ? body.quantity : 1));
    return ok({ line: lineView(count, entry), progress: progress(count) });
  }),

  http.put(`${API}/admin/inventory/counts/:id/lines/:variantId`, async ({ request, cookies, params }) => {
    if (missing(cookies)) return routeMissing(request);
    const { denied } = guard(request, cookies, COUNT);
    if (denied) return denied;
    const body = await bodyOf(request);
    const errors = extraFields(Object.keys(body), ['counted']);
    if (!isInt(body.counted)) errors.push({ field: 'counted', error: 'counted must be an integer number' });
    else if (body.counted < 0) errors.push({ field: 'counted', error: 'counted must not be less than 0' });
    else if (body.counted > 1_000_000) errors.push({ field: 'counted', error: 'counted must not be greater than 1000000' });
    if (errors.length) return rejected(errors);
    const { count, error } = findCount(params.id);
    if (error) return error;
    if (count.status !== 'COUNTING') return notCounting(count);
    const entry = count.lines.find((item) => item.variantId === String(params.variantId));
    if (!entry) return fail(404, 'LINE_NOT_FOUND', 'Bu tovar sanash ro‘yxatida yo‘q');
    countLine(entry, body.counted as number);
    return ok({ line: lineView(count, entry), progress: progress(count) });
  }),

  http.post(`${API}/admin/inventory/counts/:id/finish`, async ({ request, cookies, params }) => {
    if (missing(cookies)) return routeMissing(request);
    const { denied, actor } = guard(request, cookies, COUNT);
    if (denied) return denied;
    const errors = extraFields(Object.keys(await bodyOf(request)), []);
    if (errors.length) return rejected(errors);
    const { count, error } = findCount(params.id);
    if (error) return error;
    if (count.status !== 'COUNTING') return notCounting(count);
    const left = count.lines.filter((entry) => entry.counted === null).length;
    if (left) return fail(409, 'COUNT_INCOMPLETE', `${String(left)} ta tovar hali sanalmagan`, undefined, { uncounted: left });
    count.finishedAt = new Date().toISOString();
    count.finishedBy = person(actor);
    count.status = count.lines.some((entry) => entry.counted !== entry.expected) ? 'REVIEW' : 'COMPLETED';
    return ok(view(count));
  }),

  http.post(`${API}/admin/inventory/counts/:id/approve`, async ({ request, cookies, params }) => {
    if (missing(cookies)) return routeMissing(request);
    const { denied, actor } = guard(request, cookies, MANAGE);
    if (denied) return denied;
    const body = await bodyOf(request);
    const errors = [...extraFields(Object.keys(body), ['comment']), ...textField(body, 'comment', 3, 500, true)];
    if (errors.length) return rejected(errors);
    const { count, error } = findCount(params.id);
    if (error) return error;
    if (count.status !== 'REVIEW') return fail(409, 'COUNT_NOT_IN_REVIEW', 'Farqni faqat tasdiq kutayotgan inventarizatsiyada tasdiqlash mumkin');
    const comment = String(body.comment).trim();
    const changes = count.lines.filter((entry) => entry.counted !== null && entry.expected !== null && entry.counted !== entry.expected);
    // Bitta tranzaksiya: avval hammasi tekshiriladi (BE-16 invarianti: omborda ≥ band).
    for (const entry of changes) {
      const sku = skuOfVariant(entry.variantId);
      if (!sku) return fail(409, 'INVALID_STATE', 'Stock topilmadi');
      if (db.inbound.replies.has(adjustKey(count.id, entry.variantId))) continue;
      const next = sku.onHand + (entry.counted as number) - (entry.expected as number);
      if (next < sku.reserved || next < 0) return fail(422, 'INSUFFICIENT_STOCK', `${sku.name}: tuzatishdan keyin omborda ${String(next)} dona — band qilingan ${String(sku.reserved)} dan kam bo‘lmaydi`);
    }
    const now = new Date().toISOString();
    for (const entry of changes) {
      const sku = skuOfVariant(entry.variantId) as MockSku;
      const key = adjustKey(count.id, entry.variantId);
      if (!db.inbound.replies.has(key)) {
        const delta = (entry.counted as number) - (entry.expected as number);
        sku.onHand += delta;
        recordMovement({
          variantId: sku.variantId, type: 'ADJUST', quantity: delta, onHandAfter: sku.onHand, reservedAfter: sku.reserved,
          referenceType: 'INVENTORY_COUNT', referenceId: count.id, reason: adjustReason({ number: numberOf(count) }, entry, comment), actorId: actor.id,
        });
        db.inbound.replies.set(key, { operation: 'ADJUST', stockId: sku.variantId, onHand: sku.onHand, reserved: sku.reserved });
      }
      entry.adjustedAt = now;
    }
    count.status = 'COMPLETED';
    count.approvedAt = now;
    count.approvedBy = person(actor);
    count.approvalComment = comment;
    return ok(view(count));
  }),

  http.post(`${API}/admin/inventory/counts/:id/cancel`, async ({ request, cookies, params }) => {
    if (missing(cookies)) return routeMissing(request);
    const { denied } = guard(request, cookies, MANAGE);
    if (denied) return denied;
    const body = await bodyOf(request);
    const errors = [...extraFields(Object.keys(body), ['reason']), ...textField(body, 'reason', 3, 500, true)];
    if (errors.length) return rejected(errors);
    const { count, error } = findCount(params.id);
    if (error) return error;
    if (count.status !== 'PLANNED' && count.status !== 'COUNTING') return fail(409, 'COUNT_NOT_CANCELLABLE', 'Yakunlangan inventarizatsiyani bekor qilib bo‘lmaydi');
    count.status = 'CANCELLED';
    count.cancelledAt = new Date().toISOString();
    count.cancelReason = String(body.reason).trim();
    return ok(view(count));
  }),
];
