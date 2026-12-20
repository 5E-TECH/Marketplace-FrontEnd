import { describe, expect, it } from 'vitest';
import type { ProductSales } from '../model/cabinetTypes';
import type { WholesalerOrderDetail } from '../model/orderTypes';
import type { StockDefect } from '../model/stockTypes';
import { allTimeSummary, badgeStatus, historySteps, matchesReturn, moneyCell, periodChunks, pilotStart, reportLine, returnCounts, returnRows, statusLine, sumSales, tabOf } from './ordersView';

const NOW = Date.parse('2027-01-14T09:37:00Z');
const at = (day: string, clock: string) => new Date(`${day}T${clock}:00+05:00`).toISOString();

const sales = (patch: Partial<ProductSales>): ProductSales => ({
  from: '2027-01-08', to: '2027-01-14', orders: 0, delivered: 0, refused: 0, saleRate: null, inProgress: { warehouse: 0, transit: 0 }, cancelled: 0,
  credited: { amount: 0, units: 0, unitPrice: 0, reversedOrders: [] }, lifetime: { units: 0, amount: 0 }, ...patch,
});

describe('optovik buyurtmalari ko‘rinishi (FE-41)', () => {
  it('tablar backend guruhlari bilan', () => {
    expect(tabOf('PICKING')).toBe('WAREHOUSE');
    expect(tabOf('HANDED_TO_ELCHI')).toBe('TRANSIT');
    expect(tabOf('REMITTED')).toBe('DELIVERED');
    expect(tabOf('RETURN_REQUESTED')).toBe('RETURN');
    expect(tabOf('CANCELLED')).toBe('CANCELLED');
  });

  it('davr 366 kunlik bo‘laklarga bo‘linadi', () => {
    expect(periodChunks('2027-01-08', '2027-01-14')).toEqual([{ from: '2027-01-08', to: '2027-01-14' }]);
    const long = periodChunks('2026-01-01', '2027-06-30');
    expect(long).toHaveLength(2);
    expect(long[0]).toEqual({ from: '2026-01-01', to: '2027-01-01' });
    expect(long[1]).toEqual({ from: '2027-01-02', to: '2027-06-30' });
    expect(periodChunks('2027-01-14', '2027-01-08')).toEqual([]);
  });

  it('pilot boshi — birinchi mahsulot kuni (Toshkent)', () => {
    expect(pilotStart([{ createdAt: '2026-12-29T20:00:00Z' }, { createdAt: '2027-01-05T09:00:00Z' }], '2027-01-14')).toBe('2026-12-30');
    expect(pilotStart([], '2027-01-14')).toBe('2027-01-14');
  });

  it('sotuv yig‘indisi: bo‘laklar qo‘shiladi, pilot boshidan — mahsulotga bir marta', () => {
    const summary = sumSales([
      { ...sales({ orders: 102, delivered: 63, refused: 27, inProgress: { warehouse: 8, transit: 3 }, cancelled: 1, credited: { amount: 8_680_000, units: 62, unitPrice: 140_000, reversedOrders: ['L-0912'] }, lifetime: { units: 141, amount: 19_740_000 } }), productId: '501' },
      { ...sales({ orders: 31, delivered: 20, refused: 9, inProgress: { warehouse: 1, transit: 1 }, credited: { amount: 1_200_000, units: 20, unitPrice: 60_000, reversedOrders: [] }, lifetime: { units: 46, amount: 2_760_000 } }), productId: '504' },
      { ...sales({ orders: 1, credited: { amount: 0, units: 0, unitPrice: 60_000, reversedOrders: [] }, lifetime: { units: 46, amount: 2_760_000 } }), productId: '504' },
    ]);
    expect(summary).toMatchObject({ orders: 134, delivered: 83, refused: 36, saleRate: 70, warehouse: 9, transit: 4, cancelled: 1 });
    expect(summary.credited).toMatchObject({ amount: 9_880_000, units: 82, reversedOrders: ['L-0912'], parts: [{ units: 62, price: 140_000 }, { units: 20, price: 60_000 }] });
    expect(summary.lifetime).toEqual({ units: 187, amount: 22_500_000, parts: [{ units: 141, price: 140_000 }, { units: 46, price: 60_000 }] });
    // «Barchasi»: sizga yozilgan — pilotdan beri (panel «Sotilgan» va moliya bilan bir xil).
    expect(allTimeSummary(summary).credited).toMatchObject({ amount: 22_500_000, units: 187, parts: [{ units: 141, price: 140_000 }, { units: 46, price: 60_000 }] });
    expect(allTimeSummary({ ...summary, lifetime: { ...summary.lifetime, amount: 22_500_001 } }).credited.parts).toEqual([]);
    expect(reportLine(summary)).toMatchObject({ sent: 83 + 36 + 13, inProgress: 13 });
  });

  it('«Sizga» ustuni holat bo‘yicha', () => {
    expect(moneyCell({ state: 'PENDING', amount: 0 })).toMatchObject({ amount: null, note: 'PENDING' });
    expect(moneyCell({ state: 'HELD', amount: 140_000 })).toMatchObject({ amount: 140_000, tone: 'warning' });
    expect(moneyCell({ state: 'REVERSED', amount: -140_000 })).toMatchObject({ amount: -140_000, tone: 'danger' });
  });

  it('holat satri: davom etayotgan, Elchi’da, saralanmoqda, ko‘rib chiqilmoqda', () => {
    const base = { grade: null, money: { state: 'NONE' as const, amount: 0 } };
    expect(statusLine({ ...base, status: 'PICKING', statusAt: at('2027-01-14', '14:36') }, NOW)).toMatchObject({ key: 'since', time: '14:36' });
    expect(statusLine({ ...base, status: 'REFUSED', statusAt: at('2027-01-14', '11:04') }, NOW)).toMatchObject({ key: 'refusedToday', time: '11:04' });
    expect(statusLine({ ...base, status: 'REFUSED', statusAt: at('2027-01-13', '12:37') }, NOW)).toMatchObject({ key: 'refusedAtElchi', day: '13.01' });
    expect(statusLine({ ...base, status: 'RETURNING', statusAt: at('2027-01-14', '14:21') }, NOW)).toMatchObject({ key: 'sorting' });
    expect(statusLine({ ...base, status: 'RETURNED_GRADED', statusAt: at('2027-01-14', '10:30'), grade: { sellable: 0, defective: 1 } }, NOW).key).toBe('gradedDefective');
    expect(statusLine({ ...base, status: 'RETURN_REQUESTED', statusAt: at('2027-01-14', '10:12'), money: { state: 'HELD', amount: 1 } }, NOW).key).toBe('requested');
    expect(statusLine({ ...base, status: 'PACKED', statusAt: at('2027-01-13', '18:40') }, NOW)).toMatchObject({ key: 'plain', time: '13.01, 18:40' });
  });

  it('nishon: bugun rad etilgan — «Rad etildi», oldin rad etilib Elchi’da turgan — «Qaytmoqda»', () => {
    expect(badgeStatus({ status: 'REFUSED', statusAt: at('2027-01-14', '11:04') }, NOW)).toBe('REFUSED');
    expect(badgeStatus({ status: 'REFUSED', statusAt: at('2027-01-13', '12:37') }, NOW)).toBe('RETURNING');
    expect(badgeStatus({ status: 'DELIVERED', statusAt: at('2027-01-13', '12:37') }, NOW)).toBe('DELIVERED');
  });

  it('holat tarixi: yetkazilgan — keyingisi «Pul o‘tkazildi», qaytarish — «qaror kutilmoqda»', () => {
    const delivered: Pick<WholesalerOrderDetail, 'status' | 'statusAt' | 'history' | 'confirmedAt'> = {
      status: 'DELIVERED', statusAt: at('2027-01-14', '13:42'), confirmedAt: at('2027-01-13', '12:41'),
      history: [{ status: 'CONFIRMED', at: at('2027-01-13', '12:41') }, { status: 'IN_TRANSIT', at: at('2027-01-14', '08:30') }, { status: 'DELIVERED', at: at('2027-01-14', '13:42') }],
    };
    const steps = historySteps(delivered);
    expect(steps.map((step) => step.state)).toEqual(['done', 'done', 'done', 'done', 'done', 'current', 'todo', 'todo']);
    expect(steps[0].at).toBe(at('2027-01-13', '12:41'));
    expect(steps[1].at).toBeNull();
    expect(steps[6]).toMatchObject({ status: 'REMITTED', hint: 'whenRemitted' });

    const requested = historySteps({
      ...delivered, status: 'RETURN_REQUESTED', statusAt: at('2027-01-14', '11:42'),
      history: [...delivered.history, { status: 'REMITTED', at: at('2027-01-14', '13:50') }, { status: 'RETURN_REQUESTED', at: at('2027-01-14', '14:00') }],
    });
    expect(requested.map((step) => step.status)).toEqual(['CONFIRMED', 'PICKING', 'PACKED', 'HANDED_TO_ELCHI', 'IN_TRANSIT', 'DELIVERED', 'RETURN_REQUESTED', 'WAITING']);
    expect(requested[5].at).toBe(at('2027-01-14', '13:42'));
    expect(requested[6].state).toBe('current');

    const cancelled = historySteps({ status: 'CANCELLED', statusAt: at('2027-01-14', '11:50'), confirmedAt: at('2027-01-14', '11:24'), history: [{ status: 'CONFIRMED', at: at('2027-01-14', '11:24') }, { status: 'CANCELLED', at: at('2027-01-14', '11:50') }] });
    expect(cancelled.map((step) => `${step.status}:${step.state}`)).toEqual(['CONFIRMED:done', 'CANCELLED:current']);
  });

  it('qaytganlar va brak — bitta ro‘yxat, tablar va qidiruv', () => {
    const defect: StockDefect = { id: 'DF-0042', productId: '503', productName: 'Elektr choynak', quantity: 1, origin: 'RETURN', shipmentId: null, shipmentNumber: null, orderNumber: 'L-1031', act: { id: 'BA-0042', number: 'BA-0042' }, at: at('2027-01-14', '10:30'), comment: null };
    const rows = returnRows([
      { productId: '501', items: [{ state: 'SORTING', orders: ['L-1044', 'L-1056'], at: at('2027-01-14', '14:20'), quantity: 2, amount: null }, { state: 'REFUNDED', orders: ['L-0912'], at: at('2027-01-14', '11:42'), quantity: 1, amount: 140_000 }] },
    ], new Map([['501', 'Simsiz quloqchinlar']]), [defect]);
    expect(rows.map((row) => row.kind)).toEqual(['SORTING', 'REFUNDED', 'DEFECT']);
    expect(rows[0].productName).toBe('Simsiz quloqchinlar');
    expect(returnCounts(rows)).toEqual({ ALL: 3, OPEN: 1, RESTOCKED: 0, REFUNDED: 1, DEFECT: 1 });
    expect(matchesReturn(rows[2], 'ba-0042', '')).toBe(true);
    expect(matchesReturn(rows[0], 'L-1056', '501')).toBe(true);
    expect(matchesReturn(rows[0], '', '503')).toBe(false);
  });
});
