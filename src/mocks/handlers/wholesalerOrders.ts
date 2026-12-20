import { http, type HttpHandler } from 'msw';
import { nextSettlementDay } from '../../features/wholesalerCabinet/lib/panelStats';
import { db } from '../db';
import { mockStockDefects } from '../fixtures/wholesalerStock';
import { mockWholesalerOrders, type MockWholesalerOrder } from '../fixtures/wholesalerOrders';
import { mockNow } from '../mockClock';
import { API, fail, ok, pageOf, tashkentDate } from '../utils';
import { guard } from './wholesalerCabinet';

/**
 * Optovik buyurtmalari va brakni topshirish aktlari (FE-41) — taklif docs/api-taklif/fe-41-optovik-buyurtmalar.md
 * §1–§3 ning aynan shakli: faqat o'z tovari tushgan buyurtmalar (boshqa optovikning qatori va mijoz ma'lumoti yo'q),
 * tablar soni holatdan boshqa filtrlar bilan, xatolar backend kabi (400 `details[field]`, 403 boshqa optovik
 * mahsuloti, 404 — boshqa optovik buyurtmasi).
 */

type Tab = 'ALL' | 'WAREHOUSE' | 'TRANSIT' | 'DELIVERED' | 'RETURN' | 'CANCELLED';
const TAB_STATUSES: Record<Exclude<Tab, 'ALL'>, readonly MockWholesalerOrder['status'][]> = {
  WAREHOUSE: ['CONFIRMED', 'PICKING', 'PACKED'],
  TRANSIT: ['HANDED_TO_ELCHI', 'IN_TRANSIT'],
  DELIVERED: ['DELIVERED', 'REMITTED', 'SETTLED'],
  RETURN: ['RETURN_REQUESTED', 'REFUSED', 'RETURNING', 'RETURNED_GRADED'],
  CANCELLED: ['CANCELLED'],
};
const TABS = Object.keys(TAB_STATUSES) as Exclude<Tab, 'ALL'>[];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const RETURN_WINDOW_DAYS = 10;

const invalid = (field: string, message: string) => fail(400, 'VALIDATION_ERROR', message, undefined, { details: [{ field, message }] });
const validDay = (value: string) => DAY.test(value) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);
const priceOf = (productId: string) => db.adminProducts.find((item) => item.id === productId)?.basePrice ?? 0;
const dayOf = (iso: string) => tashkentDate(Date.parse(iso));

/** Taklif §1 qatori: viloyat (tumansiz), o'z tovarlari, holat va «Sizga» (moliya yozuvidan). */
function rowOf(order: MockWholesalerOrder) {
  const price = priceOf(order.productId);
  const amount = price * order.quantity;
  const saleState = order.elchiPaidAt ? 'PAYABLE' : 'HELD';
  const money = order.reversedAt ? { state: 'REVERSED', amount: -amount }
    : order.deliveredAt ? { state: saleState, amount }
      : [...TAB_STATUSES.WAREHOUSE, ...TAB_STATUSES.TRANSIT].includes(order.status) ? { state: 'PENDING', amount: 0 } : { state: 'NONE', amount: 0 };
  return {
    id: order.id, number: order.number, confirmedAt: order.confirmedAt, regionCode: order.regionCode, regionName: order.regionName,
    lines: [{ productId: order.productId, productName: order.productName, quantity: order.quantity, unitPrice: price }],
    status: order.status, statusAt: order.statusAt, grade: order.grade, money,
  };
}

/** Taklif §2: holat tarixi (holat va vaqt) va pul yozuvlari (sotuv, teskari). */
function detailOf(order: MockWholesalerOrder) {
  const price = priceOf(order.productId);
  const entries = [
    ...(order.deliveredAt ? [{
      id: `${order.id}-sale`, kind: 'SALE', amount: price * order.quantity, quantity: order.quantity, unitPrice: price,
      state: order.elchiPaidAt ? 'PAYABLE' : 'HELD', at: order.deliveredAt, settlementNumber: null,
    }] : []),
    ...(order.reversedAt ? [{
      id: `${order.id}-reversal`, kind: 'REVERSAL', amount: -price * order.quantity, quantity: -order.quantity, unitPrice: price,
      state: 'REVERSED', at: order.reversedAt, settlementNumber: null,
    }] : []),
  ];
  return { ...rowOf(order), history: order.history, entries, nextSettlementDate: nextSettlementDay(mockNow()), returnWindowDays: RETURN_WINDOW_DAYS };
}

const ordersOf = (wholesalerId: string) => (wholesalerId === '7' ? mockWholesalerOrders() : []);

export const wholesalerOrdersHandlers: HttpHandler[] = [
  // §1: ro'yxat. Tekshiruv tartibi: status → sana → davr → sahifa → mahsulot (404 / 403).
  http.get(`${API}/wholesaler/orders`, ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const status = url.searchParams.get('status') ?? 'ALL';
    if (status !== 'ALL' && !TABS.includes(status as Exclude<Tab, 'ALL'>)) return invalid('status', 'status — ALL, WAREHOUSE, TRANSIT, DELIVERED, RETURN yoki CANCELLED');
    const from = url.searchParams.get('from') ?? '';
    const to = url.searchParams.get('to') ?? '';
    if (from && !validDay(from)) return invalid('from', 'from — YYYY-MM-DD sana bo‘lishi kerak');
    if (to && !validDay(to)) return invalid('to', 'to — YYYY-MM-DD sana bo‘lishi kerak');
    if (from && to && from > to) return invalid('from', 'from to dan keyin bo‘lmasin');
    const page = url.searchParams.get('page');
    const limit = url.searchParams.get('limit');
    if (page !== null && !/^[1-9]\d*$/.test(page)) return invalid('page', 'page — 1 dan katta butun son');
    if (limit !== null && (!/^[1-9]\d*$/.test(limit) || Number(limit) > 100)) return invalid('limit', 'limit — 1…100');
    const productId = url.searchParams.get('productId') ?? '';
    if (productId) {
      const product = db.adminProducts.find((item) => item.id === productId);
      if (!product) return fail(404, 'NOT_FOUND', 'Mahsulot topilmadi');
      if (product.shopId !== wholesaler.id) return fail(403, 'FORBIDDEN', 'Boshqa optovikning mahsuloti');
    }
    const regionCode = url.searchParams.get('regionCode') ?? '';
    const search = (url.searchParams.get('search') ?? '').trim().toLowerCase().replace(/^l-?/, '');
    const filtered = ordersOf(wholesaler.id).filter((order) => {
      const day = dayOf(order.confirmedAt);
      if (from && day < from) return false;
      if (to && day > to) return false;
      if (productId && order.productId !== productId) return false;
      if (regionCode && order.regionCode !== regionCode) return false;
      return !search || order.number.toLowerCase().replace(/^l-?/, '').includes(search);
    });
    const counts = { ALL: filtered.length, ...Object.fromEntries(TABS.map((tab) => [tab, filtered.filter((order) => TAB_STATUSES[tab].includes(order.status)).length])) };
    // «Qaytish» tarkibi (taklif §1) — nishon kabi: bugun rad etilgani «rad etildi», oldin rad etilib Elchi'da turgani va
    // omborda saralanayotgani «qaytmoqda».
    const today = tashkentDate(mockNow());
    const groupOf = (order: MockWholesalerOrder) => (order.status === 'REFUSED' && dayOf(order.statusAt) !== today ? 'RETURNING' : order.status);
    const returnCounts = Object.fromEntries(TAB_STATUSES.RETURN.map((item) => [item, filtered.filter((order) => groupOf(order) === item).length]));
    const items = (status === 'ALL' ? filtered : filtered.filter((order) => TAB_STATUSES[status as Exclude<Tab, 'ALL'>].includes(order.status)))
      .sort((a, b) => b.statusAt.localeCompare(a.statusAt) || b.number.localeCompare(a.number));
    const paged = pageOf(items, url, 10);
    return ok({ items: paged.items.map(rowOf), total: paged.total, page: paged.page, limit: paged.limit, counts, returnCounts });
  }),

  // §2: buyurtma — faqat o'ziniki (boshqasi 404, borligi ham bilinmaydi).
  http.get(`${API}/wholesaler/orders/:id`, ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const order = ordersOf(wholesaler.id).find((item) => item.id === String(params.id));
    return order ? ok(detailOf(order)) : fail(404, 'ORDER_NOT_FOUND', 'Buyurtma topilmadi');
  }),

  // §3: brakni optovikka topshirish aktlari — OT-0001 tayyor (vakil imzosi kutilmoqda), imzolangani hali yo'q.
  http.get(`${API}/wholesaler/stock/return-acts`, ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    if (wholesaler.id !== '7' || cookies.mockStockScenario) return ok({ items: [] });
    const defects = mockStockDefects(tashkentDate(mockNow()), () => null);
    const act = defects.returnAct;
    return ok({
      items: act ? [{
        id: act.id, number: act.number, status: 'READY', readyAt: act.readyAt, signedAt: null, quantity: act.quantity,
        lines: defects.items.map((item) => ({
          defectId: item.id, productId: item.productId, productName: item.productName, quantity: item.quantity, origin: item.origin,
          basis: item.origin === 'RETURN' ? item.act?.number ?? null : item.shipmentNumber, orderNumber: item.orderNumber,
        })),
      }] : [],
    });
  }),
];
