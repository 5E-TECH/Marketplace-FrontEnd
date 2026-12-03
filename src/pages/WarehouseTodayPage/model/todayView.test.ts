import { describe, expect, it } from 'vitest';
import type { PickList, PickTask, WarehouseReturn } from '../../../features/fulfillment/model/fulfillmentTypes';
import type { InboundShipment, StockLot, WarehouseStockRow } from '../../../features/inbound/model/inboundTypes';
import { arrivalKind, attentionLots, defectRows, lateDays, routeScan, stockTotals, waveSummary } from './todayView';

const task = (taskId: string, status: PickTask['status'], extra: Partial<PickTask> = {}): PickTask => ({
  taskId, orderId: taskId, orderNumber: `L-${taskId}`, status, pickDate: '2026-12-03', overdue: false, quantity: 1, pickedQty: 0, lines: [],
  parcel: { elchiState: 'CREATED', shipmentId: `EL${taskId}`, labelReady: true, error: null, qrCodeToken: `qr-${taskId}` },
  customerName: null, regionName: null, districtName: null, deliveryMode: null, codAmount: null, confirmedAt: null, packedAt: null, ...extra,
});

const row = (variantId: string, extra: Partial<WarehouseStockRow> = {}): WarehouseStockRow => ({
  variantId, productId: null, name: `Tovar ${variantId}`, wholesalerId: null, wholesalerName: null, sku: `PRODUCT-${variantId}-DEFAULT`, barcode: null, cell: `A-0${variantId}`,
  onHand: 10, reserved: 2, available: 8, blocked: 0, defect: 0, reservedToday: 1, reservedTomorrow: 1, ...extra,
});

const lot = (id: string, expiryDate: string, extra: Partial<StockLot> = {}): StockLot => ({
  id, variantId: '1', sku: 'PRODUCT-1-DEFAULT', productName: 'Tovar 1', batch: null, expiryDate, sellableUntil: expiryDate, quantity: 5, blocked: false, ...extra,
});

describe('ombor-bugun ko‘rinishi', () => {
  it('to‘lqin: qadoqlandi / yig‘ilmoqda / navbatda, bekor qilingan hisobga kirmaydi', () => {
    const list = { date: '2026-12-03', counts: { toPick: 0, picked: 0, packed: 0, overdue: 0 }, truncated: false, items: [
      task('1', 'PACKED'), task('2', 'HANDED_OVER'), task('3', 'PICKED'), task('4', 'TO_PICK', { pickedQty: 1, quantity: 2 }),
      task('5', 'TO_PICK', { overdue: true }), task('6', 'CANCELLED'),
    ] } as PickList;
    const wave = waveSummary(list);
    expect(wave).toMatchObject({ total: 5, packed: 2, picking: 2, pickingOrder: 'L-3', queued: 1, overdue: 1 });
    expect(wave.segments).toEqual(['packed', 'packed', 'picking', 'picking', 'queued']);
    expect(waveSummary(undefined)).toMatchObject({ total: 0, packed: 0, picking: 0, pickingOrder: null, queued: 0, overdue: 0, segments: [] });
  });

  it('to‘lqin: bugun topshirilgan (ro‘yxatdan chiqqan) posilkalar «Qadoqlandi»ga qo‘shiladi, ro‘yxatdagisi ikki marta sanalmaydi', () => {
    const list = { date: '2026-12-03', counts: { toPick: 0, picked: 0, packed: 0, overdue: 0 }, truncated: false, items: [task('1', 'PACKED'), task('5', 'TO_PICK')] } as PickList;
    const acts = [{ items: [{ orderId: '1' }, { orderId: '2' }, { orderId: '3' }] }] as unknown as Parameters<typeof waveSummary>[1];
    expect(waveSummary(list, acts)).toMatchObject({ total: 4, packed: 3, queued: 1 });
  });

  it('postavka kelishi: qabulda, kechikdi (necha kun), bugun, ertaga, keyin', () => {
    expect(arrivalKind({ expectedAt: '2026-12-01' }, '2026-12-03', '2026-12-04', true)).toBe('receiving');
    expect(arrivalKind({ expectedAt: '2026-12-01' }, '2026-12-03', '2026-12-04', false)).toBe('late');
    expect(arrivalKind({ expectedAt: '2026-12-03' }, '2026-12-03', '2026-12-04', false)).toBe('today');
    expect(arrivalKind({ expectedAt: '2026-12-04' }, '2026-12-03', '2026-12-04', false)).toBe('tomorrow');
    expect(arrivalKind({ expectedAt: '2026-12-09' }, '2026-12-03', '2026-12-04', false)).toBe('later');
    expect(lateDays('2026-12-01', '2026-12-03')).toBe(2);
    expect(lateDays('2026-12-03', '2026-12-03')).toBe(1);
  });

  it('brak (optovikka) — eng ko‘pi tepada; diqqat partiyalari — muddati o‘tgan yoki bloklangan, eng yaqini tepada', () => {
    expect(defectRows([row('1'), row('2', { defect: 1 }), row('3', { defect: 4 })]).map((item) => item.variantId)).toEqual(['3', '2']);
    const lots = [lot('a', '2027-06-01'), lot('b', '2027-01-10', { blocked: true }), lot('c', '2026-11-30'), lot('d', '2026-11-01', { quantity: 0 })];
    expect(attentionLots(lots, '2026-12-03').map((item) => item.id)).toEqual(['c', 'b']);
  });

  it('qoldiq jami: SKU va yacheyka faqat omborda bor qatorlardan, bir yacheyka bir marta', () => {
    const totals = stockTotals([row('1'), row('2', { cell: 'A-01', defect: 2 }), row('3', { onHand: 0, reserved: 0, available: 0, reservedToday: 0, reservedTomorrow: 0 })]);
    expect(totals).toEqual({ onHand: 20, skus: 2, cells: 1, reserved: 4, reservedToday: 2, reservedTomorrow: 2, available: 16, defect: 2 });
  });

  it('umumiy skan: kod turiga qarab sahifa', () => {
    const shipment = (id: string, sku: string) => ({ id, items: [{ barcode: null, sku }] }) as unknown as InboundShipment;
    const returns = [{ orderId: '41', shipmentId: 'EL41UZ', items: [] }] as unknown as WarehouseReturn[];
    const sources = { awaiting: [shipment('7', 'PRODUCT-9-DEFAULT'), shipment('8', 'PRODUCT-5-DEFAULT'), shipment('9', 'PRODUCT-5-DEFAULT')], tasks: [task('12', 'PACKED')], returns, stock: [row('1')] };
    expect(routeScan('  product-9-default ', sources)).toBe('/warehouse?shipment=7');
    expect(routeScan('PRODUCT-5-DEFAULT', sources)).toBe('/warehouse');
    expect(routeScan('qr-12', sources)).toBe('/warehouse/handover');
    expect(routeScan('l-12', sources)).toBe('/warehouse/handover');
    expect(routeScan('EL41UZ', sources)).toBe('/warehouse/returns');
    expect(routeScan('L-41', sources)).toBe('/warehouse/returns');
    expect(routeScan('A-01', sources)).toBe('/warehouse/stock?q=A-01');
    expect(routeScan('PRODUCT-1-DEFAULT', sources)).toBe('/warehouse/stock?q=PRODUCT-1-DEFAULT');
    expect(routeScan('NOMA’LUM', sources)).toBeNull();
    expect(routeScan('   ', sources)).toBeNull();
  });
});
