import { describe, expect, it } from 'vitest';
import type { CabinetShipment, StockRow, StockTotals } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import type { StockDefect, StockDefects, StockInProgress, StockLotView, StockMovement } from '../../../features/wholesalerCabinet/model/stockTypes';
import {
  activeFilterCount, barcodeOf, chipCounts, defectRef, filterMovements, filterSkuRows, incomingSummary, isEmptyStock, lotRows, lotReserved,
  movementKind, movementRange, quantityKey, returningSummary, signed, skuRows, skuTotals,
} from './stockView';

const row = (productId: string, values: Partial<StockRow> = {}): StockRow => ({
  productId, productName: `Mahsulot ${productId}`, variantId: `${productId}-v`, sku: `SKU-${productId}`,
  onHand: 0, reserved: 0, available: 0, inTransit: 0, outForDelivery: 0, sold: 0, returned: 0, defective: 0, ...values,
});

const shipment = (id: string, status: string, items: Array<{ productId: string; declared: number; barcode?: string | null }>): CabinetShipment => ({
  id, number: `P-0${id}`, status, declared: items.reduce((sum, item) => sum + item.declared, 0), expectedAt: '2027-01-15',
  items: items.map((item) => ({ productId: item.productId, declared: item.declared, barcode: item.barcode ?? null })),
} as unknown as CabinetShipment);

const lot = (id: string, values: Partial<StockLotView> = {}): StockLotView => ({
  id, number: `P-0${id}`, shipmentId: id, productId: '501', productName: 'Mahsulot 501', receivedAt: '2027-01-10T06:00:00Z',
  declared: 100, received: 100, defective: 0, onHand: 100, status: 'ON_SALE', expiryDate: null, daysLeft: null, saleUntil: null, cell: null, ...values,
});

const defect = (values: Partial<StockDefect>): StockDefect => ({
  id: 'DF-1', productId: '504', productName: 'Mahsulot 504', quantity: 1, origin: 'RECEIVING', shipmentId: '98', shipmentNumber: 'P-0098',
  orderNumber: null, act: null, at: '2027-01-14T07:00:00Z', comment: null, ...values,
});

const move = (id: string, values: Partial<StockMovement>): StockMovement => ({
  id, at: '2027-01-14T09:00:00Z', type: 'RECEIVED', productId: '501', productName: 'Mahsulot 501', quantity: 1, onHand: 1, reserved: 0,
  lotNumber: null, source: { kind: 'SHIPMENT', id: '1', number: 'P-0001' }, act: null, ...values,
});

const totals = (values: Partial<StockTotals> = {}): StockTotals => ({
  onHand: 0, reserved: 0, available: 0, inTransit: 0, outForDelivery: 0, sold: 0, returned: 0, defective: 0, ...values,
});

const progress: StockInProgress = {
  returning: [{ productId: '501', sorting: 2, atCourier: 2 }, { productId: '503', sorting: 1, atCourier: 0 }],
  receiving: [{ shipmentId: '112', number: 'P-0112', productId: '501', productName: 'Mahsulot 501', declared: 100, counted: 98, defective: 2 }],
  reservedOrders: [],
};

describe('defectRef', () => {
  it('uses the shipment number for receiving defects and the defect act for returned parcels', () => {
    expect(defectRef(defect({}))).toBe('P-0098');
    expect(defectRef(defect({ origin: 'RETURN', shipmentNumber: null, orderNumber: 'L-1012', act: { id: 'BA-0041', number: 'BA-0041' } }))).toBe('BA-0041');
    expect(defectRef(defect({ origin: 'RETURN', shipmentNumber: null, orderNumber: 'L-1012' }))).toBe('L-1012');
  });
});

describe('barcodeOf', () => {
  it('takes the first shipment line that carries a barcode', () => {
    const list = [shipment('1', 'RECEIVED', [{ productId: '501', declared: 1 }]), shipment('2', 'RECEIVED', [{ productId: '501', declared: 1, barcode: '4780012345677' }])];
    expect(barcodeOf('501', list)).toBe('4780012345677');
    expect(barcodeOf('999', list)).toBeNull();
  });
});

describe('skuRows', () => {
  const stock = [
    row('501', { onHand: 120, reserved: 6, available: 114, sold: 10 }),
    row('501', { onHand: 8, reserved: 2, available: 6 }),
    row('504', { onHand: 1, reserved: 1, available: 0, inTransit: 60, defective: 2 }),
    row('600'),
  ];
  const shipments = [shipment('113', 'IN_TRANSIT', [{ productId: '504', declared: 60 }]), shipment('110', 'RECEIVED', [{ productId: '504', declared: 5 }])];
  const defects: StockDefects = { items: [defect({}), defect({ id: 'DF-2' })], returnAct: null };

  it('merges variants, drops products that never moved and keeps returning unknown without the proposal endpoint', () => {
    const rows = skuRows(stock, shipments, null, defects);
    expect(rows.map((item) => item.productId)).toEqual(['501', '504']);
    expect(rows[0]).toMatchObject({ onHand: 128, reserved: 8, available: 120, returning: null, soldOut: false, incoming: [], defectRefs: [] });
    expect(rows[1]).toMatchObject({ onHand: 1, available: 0, inTransit: 60, incoming: ['P-0113'], defective: 2, defectRefs: ['P-0098'], soldOut: true });
  });

  it('counts returning parcels (sorting + at courier) per product', () => {
    const rows = skuRows(stock, shipments, progress, defects);
    expect(rows.map((item) => item.returning)).toEqual([4, 0]);
    expect(returningSummary(progress)).toEqual({ sorting: 3, atCourier: 2 });
    expect(returningSummary(null)).toBeNull();
  });

  it('sums totals and turns returning into null when any row is unknown', () => {
    expect(skuTotals(skuRows(stock, shipments, progress, defects))).toEqual({ count: 2, onHand: 129, reserved: 9, available: 120, inTransit: 60, returning: 4, defective: 2 });
    expect(skuTotals(skuRows(stock, shipments, null, defects)).returning).toBeNull();
  });

  it('filters by product and chip', () => {
    const rows = skuRows(stock, shipments, progress, defects);
    expect(filterSkuRows(rows, '', 'soldOut').map((item) => item.productId)).toEqual(['504']);
    expect(filterSkuRows(rows, '', 'defect').map((item) => item.productId)).toEqual(['504']);
    expect(filterSkuRows(rows, '501', null).map((item) => item.productId)).toEqual(['501']);
    expect(filterSkuRows(rows, '', 'expiry')).toHaveLength(2);
  });

  it('counts chips: expiry = withdrawn + warning lots with stock', () => {
    const rows = skuRows(stock, shipments, progress, defects);
    const lots = [
      lot('1', { status: 'WITHDRAWN', expiryDate: '2027-03-01' }),
      lot('2', { expiryWarning: true, expiryDate: '2027-04-01' }),
      lot('3', { status: 'WITHDRAWN', onHand: 0 }),
      lot('4', { expiryDate: '2027-12-01' }),
    ];
    expect(chipCounts(rows, lots)).toEqual({ soldOut: 1, expiry: 2, defect: 1 });
  });
});

describe('incomingSummary', () => {
  it('sums declared and announced shipments, numbers ascending', () => {
    const list = [
      shipment('113', 'IN_TRANSIT', [{ productId: '504', declared: 60 }]),
      shipment('112', 'DECLARED', [{ productId: '501', declared: 100 }]),
      shipment('110', 'RECEIVED', [{ productId: '503', declared: 20 }]),
    ];
    expect(incomingSummary(list)).toEqual({ quantity: 160, numbers: ['P-0112', 'P-0113'] });
  });
});

describe('lotRows', () => {
  it('puts counting shipments first, then newest day first and the bigger number within a day', () => {
    const lots = [
      lot('89', { receivedAt: '2026-12-29T06:00:00Z' }),
      lot('98', { receivedAt: '2026-12-29T07:20:00Z', declared: 63, received: 63, defective: 2, onHand: 1 }),
      lot('110', { receivedAt: '2027-01-14T04:40:00Z' }),
    ];
    const rows = lotRows(lots, progress.receiving, '2027-01-14');
    expect(rows.map((item) => item.number)).toEqual(['P-0112', 'P-0110', 'P-098', 'P-089']);
    expect(rows[0]).toMatchObject({ counting: true, onHand: null, accepted: 98, defective: 2, receivedAt: '2027-01-14' });
    expect(rows[2]).toMatchObject({ accepted: 61, defective: 2, onHand: 1, counting: false });
  });

  it('does not duplicate a counting shipment that already has a lot', () => {
    const rows = lotRows([lot('112', { productId: '501', status: 'COUNTING' })], progress.receiving, '2027-01-14');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ counting: true, onHand: null });
  });
});

describe('lotReserved', () => {
  it('attributes the reserve only when this is the only lot holding the product', () => {
    const single = lot('97', { onHand: 128 });
    expect(lotReserved(single, [single, lot('88', { onHand: 0 })], 8)).toBe(8);
    expect(lotReserved(single, [single, lot('120', { onHand: 5 })], 8)).toBeNull();
    expect(lotReserved(single, [single], 0)).toBeNull();
    expect(lotReserved(lot('5', { onHand: 3 }), [lot('5', { onHand: 3 })], 8)).toBe(3);
  });
});

describe('movements', () => {
  it('builds Tashkent day ranges for every period', () => {
    expect(movementRange('today', '2027-01-14')).toEqual({ from: '2027-01-14', to: '2027-01-14' });
    expect(movementRange('yesterday', '2027-01-01')).toEqual({ from: '2026-12-31', to: '2026-12-31' });
    expect(movementRange('week', '2027-01-14')).toEqual({ from: '2027-01-08', to: '2027-01-14' });
    expect(movementRange('month', '2027-01-14')).toEqual({ from: '2026-12-16', to: '2027-01-14' });
  });

  it('filters by type and product', () => {
    const items = [move('1', {}), move('2', { type: 'RETURNED' }), move('3', { type: 'RETURNED', productId: '504' })];
    expect(filterMovements(items, 'RETURNED', '').map((item) => item.id)).toEqual(['2', '3']);
    expect(filterMovements(items, '', '504').map((item) => item.id)).toEqual(['3']);
    expect(filterMovements(items, '', '')).toHaveLength(3);
  });

  it('formats signed quantities with a real minus sign and picks the unit key', () => {
    expect(signed(20)).toBe('+20');
    expect(signed(-12)).toBe('−12');
    expect(quantityKey('RESERVED')).toBe('wc.stock.moves.qtyReserved');
    expect(quantityKey('RELEASED')).toBe('wc.stock.moves.qtyReserved');
    expect(quantityKey('DEFECT')).toBe('wc.stock.moves.qtyDefect');
    expect(quantityKey('SHIPPED')).toBe('wc.stock.moves.qtyUnit');
  });

  it('shows a wholesaler OT handover as its own kind, other write-offs stay WRITTEN_OFF', () => {
    const move = (type: StockMovement['type'], kind: StockMovement['source']['kind'], act: StockMovement['act'] = null) => ({
      type, source: { kind, id: 'X', number: 'X' }, act,
    });
    expect(movementKind(move('WRITTEN_OFF', 'HANDOVER', { kind: 'HANDOVER', id: 'OT-000001', number: 'OT-000001' }))).toBe('TO_WHOLESALER');
    expect(movementKind(move('WRITTEN_OFF', 'HANDOVER'))).toBe('TO_WHOLESALER');
    expect(movementKind(move('WRITTEN_OFF', 'ADJUSTMENT'))).toBe('WRITTEN_OFF');
    // Elchi'ga topshirish (T-…) — chiqim, optovikka emas.
    expect(movementKind(move('SHIPPED', 'HANDOVER', { kind: 'HANDOVER', id: 'T-0230', number: 'T-0230' }))).toBe('SHIPPED');
    expect(movementKind(move('DEFECT', 'RETURN'))).toBe('DEFECT');
  });

  it('counts active phone filters (today is the default period)', () => {
    expect(activeFilterCount('', '', 'today')).toBe(0);
    expect(activeFilterCount('RETURNED', '501', 'week')).toBe(3);
  });
});

describe('isEmptyStock', () => {
  it('is empty only when nothing is in the warehouse or on the way', () => {
    expect(isEmptyStock(totals(), [])).toBe(true);
    expect(isEmptyStock(null, [])).toBe(true);
    expect(isEmptyStock(totals({ inTransit: 60 }), [])).toBe(false);
    expect(isEmptyStock(totals(), skuRows([row('501', { sold: 3 })], [], null, null))).toBe(false);
  });
});
