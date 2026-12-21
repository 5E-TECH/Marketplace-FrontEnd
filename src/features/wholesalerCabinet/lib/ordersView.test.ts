import { describe, expect, it } from 'vitest';
import type { ProductSales } from '../model/cabinetTypes';
import type { WholesalerOrderDetail, WholesalerOrderRow, WholesalerReturnRow } from '../model/orderTypes';
import type { StockDefect } from '../model/stockTypes';
import {
  allTimeSummary, defectRowOf, detailMoneyState, historySteps, inTab, localOrders, matchesOrderNumber, matchesReturn, moneyCell, periodChunks, pickupOf, pilotStart, reportLine,
  returnRowOf, statusBreakdown, statusHint, sumSales,
} from './ordersView';

const at = (day: string, clock: string) => new Date(`${day}T${clock}:00+05:00`).toISOString();

const sales = (patch: Partial<ProductSales>): ProductSales => ({
  from: '2027-01-08', to: '2027-01-14', orders: 0, delivered: 0, refused: 0, saleRate: null, inProgress: { warehouse: 0, transit: 0 }, cancelled: 0,
  credited: { amount: 0, units: 0, unitPrice: 0, reversedOrders: [] }, lifetime: { units: 0, amount: 0 }, ...patch,
});

describe('optovik buyurtmalari ko‘rinishi (FE-41)', () => {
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


  const row = (patch: Partial<WholesalerOrderRow>): WholesalerOrderRow => ({
    orderId: '1276', orderNumber: 'L-1276', createdAt: at('2027-01-14', '13:55'), productId: '501', productName: 'Simsiz quloqchinlar', quantity: 1,
    regionName: 'Samarqand viloyati', status: 'WAREHOUSE', orderStatus: 'PICKING', amount: 140_000, ...patch,
  });

  it('«Sizga» ustuni BE-61 yorlig‘i bo‘yicha: omborda — yetkazilgach, yetkazildi — yozildi, mijoz qaytardi — teskari', () => {
    expect(moneyCell(row({}))).toEqual({ amount: null, note: 'PENDING', tone: 'muted' });
    expect(moneyCell(row({ status: 'TRANSIT', orderStatus: 'IN_TRANSIT' }))).toMatchObject({ amount: null, note: 'PENDING' });
    expect(moneyCell(row({ status: 'DELIVERED', orderStatus: 'REMITTED' }))).toEqual({ amount: 140_000, note: 'CREDITED', tone: 'neutral' });
    expect(moneyCell(row({ status: 'DELIVERED', orderStatus: 'RETURN_REQUESTED' }))).toEqual({ amount: 140_000, note: 'REQUESTED', tone: 'warning' });
    expect(moneyCell(row({ status: 'RETURNED', orderStatus: 'RETURNED_GRADED' }))).toEqual({ amount: -140_000, note: 'REVERSED', tone: 'danger' });
    // Mijoz olmadi va bekor: summa bor (bazaviy), lekin sizga yozilmaydi.
    expect(moneyCell(row({ status: 'REFUSED', orderStatus: 'REFUSED' }))).toEqual({ amount: null, note: 'NONE', tone: 'muted' });
    expect(moneyCell(row({ status: 'CANCELLED', orderStatus: 'CANCELLED' }))).toMatchObject({ note: 'NONE' });
  });

  it('holat izohi: Elchi’da, saralanmoqda (mijoz olmadi / qaytardi), saralandi, ko‘rib chiqilmoqda', () => {
    expect(statusHint(row({ status: 'REFUSED', orderStatus: 'REFUSED' }))).toBe('refused');
    expect(statusHint(row({ status: 'REFUSED', orderStatus: 'RETURNING' }))).toBe('sorting');
    expect(statusHint(row({ status: 'RETURNED', orderStatus: 'RETURNING' }))).toBe('customerReturn');
    expect(statusHint(row({ status: 'RETURNED', orderStatus: 'RETURNED_GRADED' }))).toBe('graded');
    expect(statusHint(row({ status: 'DELIVERED', orderStatus: 'RETURN_REQUESTED' }))).toBe('requested');
    expect(statusHint(row({}))).toBeNull();
    expect(statusBreakdown([row({ orderStatus: 'REFUSED' }), row({ orderStatus: 'RETURNING' }), row({ orderStatus: 'REFUSED' })])).toEqual([['REFUSED', 2], ['RETURNING', 1]]);
    expect(inTab(row({ status: 'REFUSED' }), 'ALL')).toBe(true);
    expect(inTab(row({ status: 'REFUSED' }), 'RETURNED')).toBe(false);
  });

  it('qidiruv va viloyat — faqat hamma qator bitta sahifada bo‘lsa; sonlar shu qatorlardan', () => {
    expect(matchesOrderNumber('L-0912', '912')).toBe(true);
    expect(matchesOrderNumber('L-912', 'L-0912')).toBe(true);
    expect(matchesOrderNumber('L-1276', 'l-12')).toBe(true);
    expect(matchesOrderNumber('L-1276', '913')).toBe(false);
    const items = [
      row({}),
      row({ orderId: '950', orderNumber: 'L-950', productId: '501', status: 'CANCELLED', orderStatus: 'CANCELLED', regionName: 'Farg‘ona viloyati' }),
      row({ orderId: '950', orderNumber: 'L-950', productId: '504', status: 'CANCELLED', orderStatus: 'CANCELLED', regionName: 'Farg‘ona viloyati' }),
    ];
    expect(localOrders({ items, total: 4 }, { search: '', regionName: null })).toBeNull();
    const local = localOrders({ items, total: 3 }, { search: '950', regionName: "Farg'ona viloyati" });
    expect(local?.rows.map((item) => `${item.orderNumber}:${item.productId}`)).toEqual(['L-950:501', 'L-950:504']);
    expect(local?.counts).toEqual({ ALL: 2, WAREHOUSE: 0, TRANSIT: 0, DELIVERED: 0, REFUSED: 0, RETURNED: 0, CANCELLED: 2 });
  });

  it('holat tarixi: yetkazilgan — keyingisi «Pul o‘tkazildi», qaytarish — «qaror kutilmoqda»', () => {
    const delivered: Pick<WholesalerOrderDetail, 'orderStatus' | 'statusAt' | 'history' | 'createdAt'> = {
      orderStatus: 'DELIVERED', statusAt: at('2027-01-14', '13:42'), createdAt: at('2027-01-13', '12:41'),
      history: [{ status: 'CONFIRMED', at: at('2027-01-13', '12:41') }, { status: 'IN_TRANSIT', at: at('2027-01-14', '08:30') }, { status: 'DELIVERED', at: at('2027-01-14', '13:42') }],
    };
    const steps = historySteps(delivered);
    expect(steps.map((step) => step.state)).toEqual(['done', 'done', 'done', 'done', 'done', 'current', 'todo', 'todo']);
    expect(steps[0].at).toBe(at('2027-01-13', '12:41'));
    expect(steps[1].at).toBeNull();
    expect(steps[6]).toMatchObject({ status: 'REMITTED', hint: 'whenRemitted' });

    const requested = historySteps({
      ...delivered, orderStatus: 'RETURN_REQUESTED', statusAt: at('2027-01-14', '11:42'),
      history: [...delivered.history, { status: 'REMITTED', at: at('2027-01-14', '13:50') }, { status: 'RETURN_REQUESTED', at: at('2027-01-14', '14:00') }],
    });
    expect(requested.map((step) => step.status)).toEqual(['CONFIRMED', 'PICKING', 'PACKED', 'HANDED_TO_ELCHI', 'IN_TRANSIT', 'DELIVERED', 'RETURN_REQUESTED', 'WAITING']);
    expect(requested[5].at).toBe(at('2027-01-14', '13:42'));
    expect(requested[6].state).toBe('current');

    const cancelled = historySteps({ orderStatus: 'CANCELLED', statusAt: at('2027-01-14', '11:50'), createdAt: at('2027-01-14', '11:24'), history: [{ status: 'CONFIRMED', at: at('2027-01-14', '11:24') }, { status: 'CANCELLED', at: at('2027-01-14', '11:50') }] });
    expect(cancelled.map((step) => `${step.status}:${step.state}`)).toEqual(['CONFIRMED:done', 'CANCELLED:current']);
  });


  it('oynadagi pul holati yozuvlardan', () => {
    const entry = { id: 's', kind: 'SALE' as const, amount: 140_000, quantity: 1, unitPrice: 140_000, state: 'PAYABLE' as const, at: at('2027-01-10', '14:30'), settlementNumber: null };
    expect(detailMoneyState({ status: 'DELIVERED', entries: [entry] })).toBe('PAYABLE');
    expect(detailMoneyState({ status: 'RETURNED', entries: [entry, { ...entry, id: 'r', kind: 'REVERSAL', amount: -140_000, state: 'REVERSED' }] })).toBe('REVERSED');
    expect(detailMoneyState({ status: 'TRANSIT', entries: [] })).toBe('PENDING');
    expect(detailMoneyState({ status: 'REFUSED', entries: [] })).toBe('NONE');
  });

  it('qaytganlar: bosqich va saralash natijasi, brak yozuvi, OT-akt holati, qidiruv', () => {
    const defect: StockDefect = { id: 'RET-2', productId: '503', productName: 'Elektr choynak', quantity: 1, origin: 'RETURN', shipmentId: null, shipmentNumber: null, orderNumber: 'L-1031', act: { id: 'BA-0042', number: 'BA-0042' }, at: at('2027-01-14', '10:30'), comment: 'Korpusda yoriq' };
    const sorting = { restocked: 0, defective: 1, sortedAt: at('2027-01-14', '10:30'), defectAct: 'BA-0042', handedToWholesaler: 0, returnAct: 'OT-0001' };
    const base: WholesalerReturnRow = {
      orderId: '1031', orderNumber: 'L-1031', kind: 'REFUSED', stage: 'SORTED', returnedAt: at('2027-01-13', '15:00'), productId: '503', productName: 'Elektr choynak',
      quantity: 1, regionName: 'Toshkent shahri', amount: null, sorting,
    };
    const sorted = returnRowOf(base, [defect]);
    expect(sorted).toMatchObject({ id: '1031:503', source: 'RETURN', state: 'DEFECT', defect: { id: 'RET-2' } });
    expect(returnRowOf({ ...base, stage: 'AT_COURIER', sorting: null }, [defect])).toMatchObject({ state: 'AT_COURIER', defect: null });
    expect(returnRowOf({ ...base, stage: 'SORTING', sorting: null }, []).state).toBe('SORTING');
    expect(returnRowOf({ ...base, sorting: null }, []).state).toBe('SORTED');
    expect(returnRowOf({ ...base, kind: 'CUSTOMER_RETURN', amount: 140_000, sorting: { ...sorting, restocked: 1, defective: 0, defectAct: null, returnAct: null } }, []).state).toBe('RESTOCKED');

    const acts = [{ id: '5', number: 'OT-0001', status: 'AWAITING_SIGNATURE' as const, createdAt: at('2027-01-14', '14:30'), handedAt: null, quantity: 4, defective: 4, lotReturn: 0, lines: 3, signed: false }];
    expect(pickupOf(sorted, acts, null)).toEqual({ key: 'ready', act: 'OT-0001' });
    expect(pickupOf(sorted, [{ ...acts[0], status: 'HANDED', handedAt: at('2027-01-14', '16:00') }], null)).toEqual({ key: 'done', act: 'OT-0001', at: at('2027-01-14', '16:00') });
    expect(pickupOf(sorted, [], null)).toEqual({ key: 'act', act: 'OT-0001' });
    expect(pickupOf(returnRowOf({ ...base, sorting: { ...sorting, returnAct: null } }, [defect]), acts, null)).toEqual({ key: 'waiting' });
    const receiving = defectRowOf({ ...defect, id: 'RCV-1', origin: 'RECEIVING', orderNumber: null, act: null, shipmentId: '98', shipmentNumber: 'P-0098' });
    expect(pickupOf(receiving, acts, { number: 'OT-0001' })).toEqual({ key: 'ready', act: 'OT-0001' });
    expect(receiving).toMatchObject({ id: 'defect-RCV-1', source: 'DEFECT', state: 'DEFECT', kind: null });

    expect(matchesReturn(sorted, 'ba-0042')).toBe(true);
    expect(matchesReturn(sorted, 'OT-0001')).toBe(true);
    expect(matchesReturn(sorted, '1031')).toBe(true);
    expect(matchesReturn(receiving, 'p-0098')).toBe(true);
    expect(matchesReturn(sorted, '1044')).toBe(false);
  });
});
