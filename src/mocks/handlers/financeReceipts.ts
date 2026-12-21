import { http } from 'msw';
import {
  fiscalProblem,
  isProblem,
  matchesFilters,
  receiptCounts,
  receiptStatus,
  type ElchiReceiptState,
  type FiscalOrder,
} from '../../features/financeReceipts/lib/receiptRules';
import {
  RECEIPT_ISSUERS,
  RECEIPT_STATUSES,
  type FiscalReceipt,
  type ReceiptIssuer,
  type ReceiptStatus,
  type ReceiptSummary,
} from '../../features/financeReceipts/model/receiptTypes';
import { samplePdf } from '../samplePdf';
import { addDays, API, fail, ok, seeded, tashkentDate } from '../utils';
import { guard } from './staff';

/**
 * Fiskal cheklar (FE-44) — taklif endpointlari (docs/api-taklif/fe-44-moliya-bonus-cheklar.md §4–§6), faqat GET
 * (moliya uchun faqat o'qish). Mock = backend: chek ma'lumoti `fiscalProblem()` (parcel.service.ts) bilan tekshiriladi —
 * yetmasa chek maydonlari Elchi'ga yuborilmaydi → «Chek yo'q»; to'liq bo'lsa holat Elchi javobidan (EQ-09: chekni Elchi
 * kuryeri chiqaradi). Rollar: FINANCE, SUPERADMIN (taklif); qolgani 403.
 */

const VIEW_ROLES = ['FINANCE', 'SUPERADMIN'];
const DAY = 86_400_000;
const HOUR = 3_600_000;
const LIMIT_MAX = 100;

const WHOLESALERS = [
  { name: 'Namuna Savdo MChJ', tin: '307418562' },
  { name: 'Baraka Trade MChJ', tin: '305112233' },
] as const;

const CATALOG = [
  { id: '501', name: 'Simsiz quloqchinlar', price: 262_000, mxik: '08517001001000000', pack: '1511287', wholesaler: 0 },
  { id: '502', name: 'Bolalar termos shishasi', price: 180_000, mxik: '09617002002000000', pack: '1501462', wholesaler: 0 },
  { id: '503', name: 'Aqlli soat', price: 287_000, mxik: '08517003003000000', pack: '1511288', wholesaler: 1 },
  { id: '504', name: 'Massaj qurilmasi', price: 345_000, mxik: '09019004004000000', pack: '1502117', wholesaler: 1 },
] as const;

const DELIVERY = { HUB: 30_000, DOOR: 50_000 } as const;

/** Mock buyurtma: chek ma'lumoti (`fiscal`), COD va Elchi javobi. */
export interface MockReceiptOrder {
  orderId: string;
  orderNumber: string;
  deliveredAt: string;
  deliveryType: 'HUB' | 'DOOR';
  lines: Array<{ productId: string; name: string; quantity: number; salePrice: number; mxikCode: string | null; packageCode: string | null; wholesalerTin: string | null }>;
  deliveryCost: number;
  codAmount: number;
  wholesaler: { name: string; tin: string };
  elchi: ElchiReceiptState;
  number: string | null;
  issuedAt: string | null;
  errorMessage: string | null;
}

interface Store {
  orders: MockReceiptOrder[];
  seq: number;
}

const iso = (time: number) => new Date(time).toISOString();
const tashkentDayStart = (day: string) => Date.parse(`${day}T00:00:00+05:00`);

let clockOffset = 0;
const mockNow = () => Date.now() + clockOffset;
let store: Store = seed(Date.now());

function order(target: Store, deliveredAt: number, productIndex: number, deliveryType: 'HUB' | 'DOOR', extra = false): MockReceiptOrder {
  target.seq += 1;
  const main = CATALOG[productIndex % CATALOG.length];
  const picked = extra ? [main, CATALOG[(productIndex + 1) % CATALOG.length]] : [main];
  const wholesaler = WHOLESALERS[main.wholesaler];
  const lines = picked.map((product) => ({
    productId: product.id, name: product.name, quantity: 1, salePrice: product.price, mxikCode: product.mxik, packageCode: product.pack, wholesalerTin: WHOLESALERS[product.wholesaler].tin,
  }));
  const deliveryCost: number = DELIVERY[deliveryType];
  const codAmount = lines.reduce<number>((sum, line) => sum + line.salePrice * line.quantity, deliveryCost);
  const item: MockReceiptOrder = {
    orderId: String(60_000 + target.seq),
    orderNumber: `L-${1100 + target.seq}`,
    deliveredAt: iso(deliveredAt),
    deliveryType,
    lines,
    deliveryCost,
    codAmount,
    wholesaler,
    elchi: { state: 'ISSUED', amount: codAmount },
    number: `CH-${String(target.seq).padStart(4, '0')}`,
    issuedAt: iso(deliveredAt + 2 * 60_000),
    errorMessage: null,
  };
  target.orders.push(item);
  return item;
}

/**
 * Namuna: oxirgi 21 kun, kuniga 7–12 ta yetkazilgan buyurtma (bugun — hozirgacha). Har kuni ko'pi chiqarilgan; bugungi
 * oxirgisi Elchi javobini kutmoqda; har 3-kunda bittasi Elchi rad etgan (xato), har 4-kunda eshikkacha buyurtma cheki
 * markazgacha summa bilan chiqqan (summa farq qiladi), har 5-kunda tovarning MXIK kodi yo'q — chek so'ralmagan.
 */
function seed(now: number): Store {
  const target: Store = { orders: [], seq: 0 };
  const today = tashkentDate(now);
  for (let back = 20; back >= 0; back -= 1) {
    const day = addDays(today, -back);
    const count = seeded(`receipts-${day}`, 7, 12);
    const dayStart = tashkentDayStart(day);
    const made: MockReceiptOrder[] = [];
    for (let index = 0; index < count; index += 1) {
      const at = dayStart + 8 * HOUR + 50 * 60_000 + index * 48 * 60_000;
      if (at > now) break;
      const roll = seeded(`receipt-${day}-${index}`, 0, 99);
      made.push(order(target, at, roll, roll % 6 === 0 ? 'DOOR' : 'HUB', roll % 9 === 0));
    }
    if (!made.length) continue;
    const pick = (offset: number) => made[(seeded(`receipt-pick-${day}-${offset}`, 0, 99) % made.length)];
    if (back % 3 === 0 && made.length > 2) {
      const failed = pick(1);
      failed.elchi = { state: 'REJECTED' };
      failed.number = null;
      failed.issuedAt = null;
      failed.errorMessage = 'qadoq kodi MXIK ga mos emas (Elchi kassasi)';
    }
    if (back % 4 === 0 && made.length > 3) {
      const mismatch = made.find((item) => item.deliveryType === 'DOOR' && item.elchi?.state === 'ISSUED') ?? null;
      if (mismatch) mismatch.elchi = { state: 'ISSUED', amount: mismatch.codAmount - (DELIVERY.DOOR - DELIVERY.HUB) };
    }
    if (back % 5 === 0 && made.length > 4) {
      const missing = made.find((item) => item.elchi?.state === 'ISSUED' && item.lines.length === 1 && item.deliveryType === 'HUB') ?? null;
      if (missing) {
        missing.lines[0] = { ...missing.lines[0], mxikCode: null };
        missing.elchi = null;
        missing.number = null;
        missing.issuedAt = null;
      }
    }
    if (back === 0) {
      const last = [...made].reverse().find((item) => item.elchi?.state === 'ISSUED' && item.elchi.amount === item.codAmount);
      if (last) {
        last.elchi = { state: 'PENDING' };
        last.number = null;
        last.issuedAt = null;
      }
    }
  }
  return target;
}

/** e2e va skrinshot: namunani boshqa «hozir» bilan qayta yaratish. */
export function resetMockReceipts(now = Date.now()): void {
  clockOffset = now - Date.now();
  store = seed(now);
}

/**
 * e2e (TC5): yangi yetkazilgan buyurtma. `mxikCode: null` (yoki qadoq kodi, STIR yo'q) — backend `fiscalProblem` → chek
 * maydonlari yuborilmaydi → «Chek yo'q».
 */
export function addMockReceiptOrder(patch: { mxikCode?: string | null; packageCode?: string | null; at?: number } = {}): MockReceiptOrder {
  const item = order(store, patch.at ?? mockNow() - 5 * 60_000, 0, 'HUB');
  item.lines[0] = { ...item.lines[0], ...('mxikCode' in patch ? { mxikCode: patch.mxikCode ?? null } : {}), ...('packageCode' in patch ? { packageCode: patch.packageCode ?? null } : {}) };
  const problem = fiscalProblem(fiscalOf(item));
  if (problem) {
    item.elchi = null;
    item.number = null;
    item.issuedAt = null;
  }
  return item;
}

export const mockReceiptOrders = (): readonly MockReceiptOrder[] => store.orders;

const fiscalOf = (item: MockReceiptOrder): FiscalOrder => ({
  items: item.lines.map((line) => ({ productId: line.productId, quantity: line.quantity, salePrice: line.salePrice, fiscal: { mxikCode: line.mxikCode, packageCode: line.packageCode, wholesalerTin: line.wholesalerTin } })),
  deliveryCost: item.deliveryCost,
  codAmount: item.codAmount,
});

/** Buyurtma → chek DTO (taklif §4). Holat — `fiscalProblem` va Elchi javobidan (`receiptStatus`). */
export function toReceipt(item: MockReceiptOrder): FiscalReceipt {
  const problem = fiscalProblem(fiscalOf(item));
  const status = receiptStatus(problem, item.elchi, item.codAmount);
  const issued = status === 'ISSUED' || status === 'AMOUNT_MISMATCH';
  return {
    id: item.orderId,
    orderId: item.orderId,
    orderNumber: item.orderNumber,
    status,
    number: issued ? item.number : null,
    issuer: problem ? null : 'ELCHI_COURIER',
    issuedAt: issued ? item.issuedAt : null,
    deliveredAt: item.deliveredAt,
    deliveryType: item.deliveryType,
    items: item.lines.map((line) => ({ productId: line.productId, name: line.name, quantity: line.quantity, price: line.salePrice, mxikCode: line.mxikCode, packageCode: line.packageCode })),
    deliveryAmount: item.deliveryCost,
    orderAmount: item.codAmount,
    receiptAmount: item.elchi?.state === 'ISSUED' ? item.elchi.amount : null,
    wholesalerName: item.wholesaler.name,
    wholesalerTin: item.wholesaler.tin,
    paymentMethod: 'CASH',
    fiscalSign: issued ? `FB-${item.orderId}${item.orderNumber.slice(2)}` : null,
    receiptUrl: null,
    errorMessage: status === 'ERROR' ? item.errorMessage : null,
    problem,
  };
}

const sorted = () => [...store.orders].sort((a, b) => Date.parse(b.deliveredAt) - Date.parse(a.deliveredAt)).map(toReceipt);
const dayOf = (value: string) => tashkentDate(Date.parse(value));
const validDay = (value: string | null) => value === null || (/^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value));
const invalid = (field: string, message: string) => fail(400, 'VALIDATION_ERROR', message, undefined, { details: [{ field, error: message }] });

/** Xulosa (taklif §5): sana bo'yicha. */
export function mockReceiptSummary(date: string | null): ReceiptSummary {
  const items = sorted().filter((item) => !date || dayOf(item.deliveredAt) === date);
  const issuedTimes = items.map((item) => item.issuedAt).filter((value): value is string => value !== null).sort();
  return {
    date,
    total: items.length,
    issued: items.filter((item) => item.status === 'ISSUED').length,
    pending: items.filter((item) => item.status === 'PENDING').length,
    problems: items.filter((item) => isProblem(item.status)).length,
    deliveredOrders: items.length,
    ordersAmount: items.reduce((sum, item) => sum + item.orderAmount, 0),
    lastIssuedAt: issuedTimes.at(-1) ?? null,
    attention: items.filter((item) => isProblem(item.status)).slice(0, 5),
  };
}

export const financeReceiptHandlers = [
  http.get(`${API}/admin/finance/receipts/summary`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, VIEW_ROLES);
    if (denied) return denied;
    const date = new URL(request.url).searchParams.get('date');
    if (!validDay(date)) return invalid('date', 'date — YYYY-MM-DD');
    return ok(mockReceiptSummary(date));
  }),

  http.get(`${API}/admin/finance/receipts/export`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, VIEW_ROLES);
    if (denied) return denied;
    const url = new URL(request.url);
    const date = url.searchParams.get('date');
    if (!validDay(date)) return invalid('date', 'date — YYYY-MM-DD');
    if (url.searchParams.get('format') !== 'pdf') return invalid('format', 'format — pdf');
    const status = url.searchParams.get('status');
    const issuer = url.searchParams.get('issuer') as ReceiptIssuer | null;
    const items = sorted()
      .filter((item) => matchesFilters(item, { date, issuer, search: url.searchParams.get('search') ?? '' }, dayOf))
      .filter((item) => !status || item.status === status);
    const pdf = samplePdf([`Fiskal cheklar ${date ?? ''}`, `${items.length} ta chek`, ...items.slice(0, 30).map((item) => `${item.number ?? '-'} ${item.orderNumber} ${item.orderAmount} ${item.status}`)]);
    return new Response(pdf.buffer as ArrayBuffer, { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="cheklar_${date ?? 'hammasi'}.pdf"` } });
  }),

  http.get(`${API}/admin/finance/receipts`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, VIEW_ROLES);
    if (denied) return denied;
    const url = new URL(request.url);
    const date = url.searchParams.get('date');
    const status = url.searchParams.get('status');
    const issuer = url.searchParams.get('issuer');
    const page = Number(url.searchParams.get('page') ?? '1');
    const limit = Number(url.searchParams.get('limit') ?? '20');
    if (!validDay(date)) return invalid('date', 'date — YYYY-MM-DD');
    if (status !== null && !RECEIPT_STATUSES.includes(status as ReceiptStatus)) return invalid('status', `status — ${RECEIPT_STATUSES.join(', ')}`);
    if (issuer !== null && !RECEIPT_ISSUERS.includes(issuer as ReceiptIssuer)) return invalid('issuer', `issuer — ${RECEIPT_ISSUERS.join(', ')}`);
    if (!Number.isInteger(page) || page < 1) return invalid('page', 'page — 1 dan katta butun son');
    if (!Number.isInteger(limit) || limit < 1 || limit > LIMIT_MAX) return invalid('limit', `limit — 1…${LIMIT_MAX}`);
    const filtered = sorted().filter((item) => matchesFilters(item, { date, issuer: issuer as ReceiptIssuer | null, search: url.searchParams.get('search') ?? '' }, dayOf));
    const counts = receiptCounts(filtered);
    const items = status ? filtered.filter((item) => item.status === status) : filtered;
    const start = (page - 1) * limit;
    return ok({ items: items.slice(start, start + limit), total: items.length, page, limit, totalPages: Math.max(1, Math.ceil(items.length / limit)), counts });
  }),
];

/** Bir kundan oldingi sana — e2e uchun yordamchi. */
export const mockReceiptDay = (offsetDays = 0) => tashkentDate(mockNow() - offsetDays * DAY);
