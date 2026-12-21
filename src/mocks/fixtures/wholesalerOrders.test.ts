import { afterEach, describe, expect, it } from 'vitest';
import { addDays, tashkentDate } from '../../shared/lib/tashkentTime';
import { resetMockClock, setMockNow } from '../mockClock';
import { MOCK_PRODUCT_SALES, mockProductReturns } from './wholesalerFinance';
import { mockOrderSales, mockWholesalerOrders, resetMockWholesalerOrders } from './wholesalerOrders';

const NOW = Date.parse('2027-01-14T09:37:00Z');

describe('optovik buyurtmalari mocki (FE-41)', () => {
  afterEach(() => {
    resetMockWholesalerOrders();
    resetMockClock();
  });

  it('dizayn haftasi (08.01–14.01): 501 — 102 · 63 · 27 · 70% · 62 × narx, L-0912 teskari', () => {
    setMockNow(NOW);
    resetMockWholesalerOrders();
    const sales = mockOrderSales(mockWholesalerOrders(), '501', '2027-01-08', '2027-01-14', 140_000);
    expect(sales).toMatchObject({ orders: 102, delivered: 63, refused: 27, saleRate: 70, inProgress: { warehouse: 8, transit: 3 }, cancelled: 1 });
    expect(sales.credited).toEqual({ amount: 8_680_000, units: 62, unitPrice: 140_000, reversedOrders: ['L-0912'] });
    expect(mockOrderSales(mockWholesalerOrders(), '504', '2027-01-08', '2027-01-14', 60_000)).toMatchObject({ orders: 31, delivered: 20, refused: 9, inProgress: { warehouse: 1, transit: 1 } });
    expect(mockOrderSales(mockWholesalerOrders(), '503', '2027-01-08', '2027-01-14', 200_000)).toMatchObject({ orders: 6, delivered: 0, refused: 1, inProgress: { warehouse: 2, transit: 3 } });
  });

  it('pilot boshidan yozilgan dona panel «Sotilgan» bilan bir xil (OPT-3)', () => {
    const today = tashkentDate();
    for (const productId of ['501', '503', '504']) {
      const sales = mockOrderSales(mockWholesalerOrders(), productId, addDays(today, -60), today, 1);
      expect(sales.lifetime.units).toBe(MOCK_PRODUCT_SALES[productId].sold);
      expect(sales.credited.units).toBe(MOCK_PRODUCT_SALES[productId].sold);
    }
  });

  it('ochiq qaytishlar mahsulot «Qaytganlar» javobi bilan bir xil; qator (buyurtma × mahsulot) takrorlanmaydi', () => {
    const orders = mockWholesalerOrders();
    expect(new Set(orders.map((order) => `${order.number}:${order.productId}`)).size).toBe(orders.length);
    // Ko'p mahsulotli buyurtma — bitta ID, ikki qator (BE-61 qatori).
    expect(orders.filter((order) => order.number === 'L-0950').map((order) => [order.id, order.productId, order.quantity])).toEqual([['950', '501', 1], ['950', '504', 2]]);
    // Bir raqam — bir ID: buyurtma raqami va ID bir-biriga mos.
    for (const order of orders) expect(order.number.slice(2).replace(/^0+/, '')).toBe(order.id);
    for (const productId of ['501', '503', '504']) {
      const open = mockProductReturns(productId).items.filter((item) => item.state === 'SORTING' || item.state === 'AT_COURIER');
      for (const item of open) {
        const status = item.state === 'SORTING' ? 'RETURNING' : 'REFUSED';
        expect(orders.filter((order) => order.productId === productId && order.status === status).map((order) => order.number).sort()).toEqual([...item.orders].sort());
      }
    }
  });

  it('holat tarixi vaqt bo‘yicha o‘sadi, oxirgi qadam — joriy holat', () => {
    for (const order of mockWholesalerOrders()) {
      const times = order.history.map((step) => step.at);
      expect([...times].sort()).toEqual(times);
      expect(order.history[order.history.length - 1].status).toBe(order.status);
    }
  });
});
