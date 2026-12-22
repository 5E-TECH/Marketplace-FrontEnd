import { describe, expect, it } from 'vitest';
import type { components } from '../../generated/api-types';
import { db } from '../db';
import { addMockReceivedLot } from '../fixtures/wholesalerAnalytics';
import { setMockNow } from '../mockClock';
import { mockWholesalerShares } from './wholesalerAnalytics';

/**
 * FE-76 mocki backend bilan bir xil javob berishi (QOIDALAR: mock = backend): BE-99 tahlil va BE-98 sotilmayotgan
 * partiyalar — validatsiya xabarlari (real serverdan olingan), egalik, hisob qoidalari va haftalik xabar.
 */
const BASE = 'http://localhost/api/v1';
const WHOLESALER = 'mock.900000002';
const ADMIN = 'mock.900000007';
/** 14.01.2027 14:37 Toshkent (payshanba) — e2e bilan bir xil. */
const NOW = Date.parse('2027-01-14T09:37:00Z');
const DAY = 86_400_000;

type Json = { data?: Record<string, unknown>; message?: string | string[]; errorCode?: string; details?: Array<{ field: string; error: string }> };

async function call(path: string, token = WHOLESALER, method = 'GET', body?: unknown) {
  const response = await globalThis.fetch(`${BASE}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, json: (await response.json()) as Json };
}

/** Postavka qabul vaqtini «NOW dan N kun oldin» ga qo'yish (real tekshiruvdagi SQL siljitish bilan bir xil). */
function receiveDaysAgo(shipmentId: string, days: number) {
  const shipment = db.inbound.shipments.find((item) => item.id === shipmentId);
  if (!shipment) throw new Error(`postavka ${shipmentId} yo‘q`);
  shipment.receivedAt = new Date(NOW - days * DAY).toISOString();
}

type Analytics = components['schemas']['WholesalerAnalyticsDto'];
type Sales = components['schemas']['WholesalerProductSalesDto'];
const analyticsOf = async (query: string) => (await call(`/wholesaler/analytics?${query}`)).json.data as unknown as Analytics;

type Lot = { id: string; productId: string; daysWithoutSale: number; onHand: number; lastSaleAt: string | null; notifiedAt: string | null; returnRequest: unknown };
const staleItems = async (query = '') => ((await call(`/wholesaler/stock/stale-lots${query}`)).json.data?.items ?? []) as Lot[];

describe('BE-99 tahlil mocki', () => {
  it('validatsiya: ortiqcha parametr avval, keyin sana va mahsulot (real javob shakli)', async () => {
    setMockNow(NOW);
    const extras = await call('/wholesaler/analytics?from=x&b=1&a=2');
    expect(extras.status).toBe(400);
    expect(extras.json.message).toEqual(['property b should not exist', 'property a should not exist', 'from YYYY-MM-DD sana bo‘lishi kerak', 'to YYYY-MM-DD sana bo‘lishi kerak']);
    expect(extras.json.details?.[0]).toEqual({ field: 'b', error: 'property b should not exist' });
    expect((await call('/wholesaler/analytics?from=2026-02-30&to=2026-03-01')).json.message).toEqual(['from YYYY-MM-DD sana bo‘lishi kerak']);
    for (const id of ['abc', '0', '']) {
      expect((await call(`/wholesaler/analytics?from=2027-01-01&to=2027-01-14&productId=${id}`)).json.message).toEqual(['productId musbat son bo‘lishi kerak']);
    }
    const order = await call('/wholesaler/analytics?from=2027-01-14&to=2027-01-01');
    expect(order.json).toMatchObject({ message: 'Davr noto‘g‘ri: from to dan keyin', details: [{ field: 'from', error: 'from to dan keyin bo‘lmasin' }] });
    const long = await call('/wholesaler/analytics?from=2026-01-13&to=2027-01-14');
    expect(long.json).toMatchObject({ message: 'Davr 366 kundan oshmasin', details: [{ field: 'to', error: 'Davr 366 kundan oshmasin' }] });
    expect((await call('/wholesaler/analytics?from=2026-01-14&to=2027-01-14')).status).toBe(200);
  });

  it('egalik: yo‘q mahsulot 404, boshqa optovikniki 403, admin — 403', async () => {
    setMockNow(NOW);
    expect((await call('/wholesaler/analytics?from=2027-01-01&to=2027-01-14&productId=999999')).json).toMatchObject({ errorCode: 'NOT_FOUND', message: 'Mahsulot topilmadi' });
    // Boshqa optovikning mahsuloti: 506 ni Namuna Farm (8) ga o'tkazamiz.
    const foreign = db.adminProducts.find((item) => item.id === '506');
    if (!foreign) throw new Error('506 yo‘q');
    foreign.shopId = '8';
    expect((await call('/wholesaler/analytics?from=2027-01-01&to=2027-01-14&productId=506')).json).toMatchObject({ errorCode: 'FORBIDDEN', message: 'Boshqa optovikning mahsuloti' });
    expect((await call('/wholesaler/analytics?from=2027-01-01&to=2027-01-14', ADMIN)).status).toBe(403);
  });

  it('mahsulot bilan jami = mahsulot kartasi «Sotuv»; viloyat va haftalar yig‘indisi = jami; har hafta (bo‘sh ham)', async () => {
    setMockNow(NOW);
    const range = 'from=2026-10-26&to=2027-01-14';
    const analytics = await analyticsOf(`${range}&productId=501`);
    const sales = (await call(`/wholesaler/products/501/sales?${range}`)).json.data as unknown as Sales;
    const { orders, delivered, refused, saleRate, inProgress, cancelled } = sales;
    expect(analytics.total).toEqual({ orders, delivered, refused, saleRate, inProgress, cancelled });
    expect(analytics.total.orders).toBeGreaterThan(10);
    const sum = (rows: ReadonlyArray<{ orders: number; delivered: number; refused: number }>, key: 'orders' | 'delivered' | 'refused') =>
      rows.reduce((total, row) => total + row[key], 0);
    for (const key of ['orders', 'delivered', 'refused'] as const) {
      expect(sum(analytics.regions, key)).toBe(analytics.total[key]);
      expect(sum(analytics.weeks, key)).toBe(analytics.total[key]);
    }
    expect(analytics.weeks).toHaveLength(12);
    expect(analytics.weeks[0]).toMatchObject({ week: '2026-10-26', from: '2026-10-26', to: '2026-11-01' });
    expect(analytics.weeks[11]).toMatchObject({ week: '2027-01-11', from: '2027-01-11', to: '2027-01-14' });
    const regionOrders = analytics.regions.map((row) => row.orders);
    expect(regionOrders).toEqual([...regionOrders].sort((a, b) => b - a));
    expect(analytics.refreshAt).toBe('2027-01-17T19:00:00.000Z');
    const reasons = analytics.rejectReasons;
    expect(reasons.items.map((row) => row.reason)).toEqual(['TOO_EXPENSIVE', 'NOT_NEEDED', 'BOUGHT_ELSEWHERE', 'OTHER', 'ELCHI_REFUSED']);
    expect(reasons.elchi).toBe(analytics.total.refused);
    expect(reasons.total).toBe(reasons.operator + reasons.elchi);
    expect(reasons.items.reduce((total, row) => total + (row.share ?? 0), 0)).toBe(100);
  });

  it('hamma mahsulot: ikki mahsulotli buyurtma bir marta; sotuvsiz mahsulot — nol va null', async () => {
    setMockNow(NOW);
    const range = 'from=2026-10-26&to=2027-01-14';
    const all = await analyticsOf(range);
    const perProduct = await Promise.all(['501', '502', '503', '504'].map(async (id) => (await analyticsOf(`${range}&productId=${id}`)).total.orders));
    // L-0950 (quloqchin + termos) — mahsulot bo'yicha ikki marta, jamida bir marta.
    expect(all.total.orders).toBe(perProduct.reduce((total, n) => total + n, 0) - 1);
    const empty = await analyticsOf(`${range}&productId=505`);
    expect(empty.total).toMatchObject({ orders: 0, saleRate: null });
    expect(empty.regions).toEqual([]);
    expect(empty.rejectReasons.items.every((row) => row.share === null)).toBe(true);
  });

  it('ulush: yig‘indi 100 (eng katta qoldiq), teng qoldiqda oldingi qator; rad yo‘q — null', () => {
    expect(mockWholesalerShares([1, 1, 1, 0, 0])).toEqual([34, 33, 33, 0, 0]);
    expect(mockWholesalerShares([2, 1, 0, 0, 3])).toEqual([33, 17, 0, 0, 50]);
    expect(mockWholesalerShares([0, 0, 0, 0, 0])).toEqual([null, null, null, null, null]);
  });
});

describe('BE-98 sotilmayotgan partiyalar mocki', () => {
  it('90 kun — ro‘yxatda, 89 — yo‘q; yaqinda sotilgan mahsulot — yo‘q; productId validatsiyasi', async () => {
    setMockNow(NOW);
    expect(await staleItems()).toEqual([]);
    addMockReceivedLot(db.inbound, { shipmentId: '120', receivedAt: new Date(NOW - 89 * DAY).toISOString(), quantity: 12 });
    expect(await staleItems()).toEqual([]);
    receiveDaysAgo('120', 90);
    // 501 qabuli 200 kun oldin, lekin kecha sotilgan — ro'yxatga kirmaydi.
    receiveDaysAgo('88', 200);
    receiveDaysAgo('97', 200);
    addMockReceivedLot(db.inbound, { shipmentId: '121', receivedAt: new Date(NOW - 130 * DAY).toISOString(), quantity: 5 });
    const items = await staleItems();
    expect(items.map((item) => [item.id, item.daysWithoutSale, item.onHand, item.lastSaleAt, item.notifiedAt, item.returnRequest])).toEqual([
      ['121-505', 130, 5, null, null, null],
      ['120-505', 90, 12, null, null, null],
    ]);
    expect(await staleItems('?productId=505')).toHaveLength(2);
    expect(await staleItems('?productId=501')).toEqual([]);
    expect(await staleItems('?productId=999999')).toEqual([]);
    expect((await call('/wholesaler/stock/stale-lots?productId=abc')).json.message).toEqual(['productId musbat son bo‘lishi kerak']);
    expect((await call('/wholesaler/stock/stale-lots?productId=')).status).toBe(400);
    expect((await call('/wholesaler/stock/stale-lots?foo=1')).json.message).toEqual(['property foo should not exist']);
  });

  it('haftalik xabar: optovikka bitta, takror — 0; ochiq so‘rovli partiya xabarga kirmaydi, ro‘yxatda holati bilan', async () => {
    setMockNow(NOW);
    addMockReceivedLot(db.inbound, { shipmentId: '120', receivedAt: new Date(NOW - 120 * DAY).toISOString(), quantity: 12 });
    expect((await call('/admin/inventory/stale-lots/notify', WHOLESALER, 'POST')).status).toBe(403);
    const first = await call('/admin/inventory/stale-lots/notify', ADMIN, 'POST');
    expect(first.json.data).toEqual({ ran: true, weekStart: '2027-01-11', wholesalers: 1, lots: 1 });
    const notice = db.notifications.filter((item) => item.type === 'lot_stale_weekly');
    expect(notice).toHaveLength(1);
    expect(notice[0]).toMatchObject({
      userId: 'U-0002', title: 'Sotilmayotgan tovar: 1 ta partiya',
      body: '90 kundan beri sotilmagan 1 ta partiya, jami 12 dona: «Aqlli soat» (P-0120, 12 dona, 120 kun). Qaytarib olishni so‘rashingiz mumkin — Qoldiq → Sotilmayotgan tovar.',
      data: { weekStart: '2027-01-11', staleDays: 90, lotCount: 1, quantity: 12, listPath: '/wholesaler/stock/stale-lots' },
    });
    expect((await call('/admin/inventory/stale-lots/notify', ADMIN, 'POST')).json.data).toMatchObject({ wholesalers: 0, lots: 0 });
    expect(Math.abs(Date.parse(String((await staleItems())[0].notifiedAt)) - NOW)).toBeLessThan(60_000);

    const sent = await call('/wholesaler/stock/lots/120-505/return-request', WHOLESALER, 'POST', { quantity: 10 });
    expect(sent.status).toBe(201);
    expect((await staleItems())[0].returnRequest).toMatchObject({ quantity: 10, status: 'REQUESTED', pickupDate: null });
    setMockNow(NOW + 7 * DAY);
    expect((await call('/admin/inventory/stale-lots/notify', ADMIN, 'POST')).json.data).toEqual({ ran: true, weekStart: '2027-01-18', wholesalers: 0, lots: 0 });
  });
});
