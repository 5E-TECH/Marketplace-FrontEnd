import { describe, expect, it } from 'vitest';
import type { CabinetShipment, CabinetShipmentStatus } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import {
  activeFilterCount,
  authorKind,
  EMPTY_FILTERS,
  matchesFilters,
  presetOf,
  presetRange,
  productOptions,
  shipmentActions,
  shipmentKpis,
  sortShipments,
  tabCounts,
} from './shipmentRows';

function shipment(number: string, status: CabinetShipmentStatus, extra: Partial<CabinetShipment> = {}): CabinetShipment {
  return {
    id: number.slice(2),
    number,
    status,
    wholesaler: { id: '7', name: 'Namuna Savdo MChJ' },
    expectedAt: '2027-01-14',
    note: null,
    createdAt: '2027-01-12T12:00:00.000Z',
    declaredBy: { id: '1', name: null, role: 'WHOLESALER' },
    receivedBy: null,
    receivedAt: null,
    receiveComment: null,
    items: [{ id: `${number}-1`, productId: '501', productName: 'Simsiz quloqchinlar', variantId: 'v1', sku: 'SKU-501', barcode: '4780012345677', declared: 100, accepted: 0, defect: 0, batch: null, expiryDate: null, cell: null, expiryTracked: false }],
    declared: 100,
    accepted: 0,
    defect: 0,
    cancelReason: null,
    cancelledAt: null,
    inTransitAt: null,
    receivingStartedAt: null,
    ...extra,
  };
}

const termos = (number: string, status: CabinetShipmentStatus, extra: Partial<CabinetShipment> = {}) =>
  shipment(number, status, {
    items: [{ id: `${number}-1`, productId: '504', productName: 'Bolalar termos shishasi', variantId: 'v4', sku: 'SKU-504', barcode: '4780012345707', declared: 63, accepted: 61, defect: 2, batch: null, expiryDate: null, cell: null, expiryTracked: false }],
    ...extra,
  });

describe('shipmentRows', () => {
  const items = [
    termos('P-0113', 'IN_TRANSIT', { declared: 60 }),
    shipment('P-0112', 'DECLARED'),
    shipment('P-0111', 'DECLARED', { declared: 50 }),
    termos('P-0098', 'DISCREPANCY', { declared: 63, accepted: 61, defect: 2, declaredBy: { id: '2', name: 'Nodira Karimova', role: 'ADMIN' } }),
    shipment('P-0097', 'RECEIVED', { declared: 200, accepted: 200 }),
  ];

  it('counts every tab, zero included', () => {
    expect(tabCounts(items)).toEqual({ ALL: 5, DECLARED: 2, IN_TRANSIT: 1, RECEIVED: 1, DISCREPANCY: 1, CANCELLED: 0 });
  });

  it('sums incoming, received (without defects) and defects', () => {
    expect(shipmentKpis(items)).toEqual({
      incoming: { quantity: 210, numbers: ['P-0111', 'P-0112', 'P-0113'] },
      received: { quantity: 261, count: 2 },
      defect: { quantity: 2, numbers: ['P-0098'] },
    });
  });

  it('filters by number, product name, barcode, product and arrival range', () => {
    expect(matchesFilters(items[0], { ...EMPTY_FILTERS, query: 'p-0113' })).toBe(true);
    expect(matchesFilters(items[0], { ...EMPTY_FILTERS, query: 'termos' })).toBe(true);
    expect(matchesFilters(items[0], { ...EMPTY_FILTERS, query: '345707' })).toBe(true);
    expect(matchesFilters(items[1], { ...EMPTY_FILTERS, query: 'termos' })).toBe(false);
    expect(matchesFilters(items[1], { ...EMPTY_FILTERS, productId: '504' })).toBe(false);
    expect(matchesFilters(items[1], { ...EMPTY_FILTERS, from: '2027-01-15' })).toBe(false);
    expect(matchesFilters(items[1], { ...EMPTY_FILTERS, from: '2027-01-14', to: '2027-01-14' })).toBe(true);
  });

  it('maps date ranges to presets', () => {
    const today = '2027-01-14';
    expect(presetRange('week', today)).toEqual({ from: '2027-01-14', to: '2027-01-21' });
    expect(presetOf({ from: '', to: '' }, today)).toBe('');
    expect(presetOf(presetRange('month', today), today)).toBe('month');
    expect(presetOf({ from: '2027-01-01', to: '' }, today)).toBe('custom');
    expect(activeFilterCount({ ...EMPTY_FILTERS, productId: '501', from: '2027-01-01' })).toBe(2);
  });

  it('offers edit, sent and cancel only for a declared request', () => {
    expect(shipmentActions(items[1], true)).toEqual(['open', 'edit', 'sent', 'cancel']);
    expect(shipmentActions(items[1], false)).toEqual(['open']);
    expect(shipmentActions(items[0], true)).toEqual(['open']);
    expect(shipmentActions(items[3], true)).toEqual(['open', 'act']);
  });

  it('sorts newest first, lists products and authors', () => {
    const older = shipment('P-0001', 'RECEIVED', { createdAt: '2026-12-01T10:00:00.000Z' });
    expect(sortShipments([older, items[1]]).map((item) => item.number)).toEqual(['P-0112', 'P-0001']);
    expect(productOptions(items)).toEqual([{ value: '504', label: 'Bolalar termos shishasi' }, { value: '501', label: 'Simsiz quloqchinlar' }]);
    expect(authorKind(items[1])).toBe('byYou');
    expect(authorKind(items[3])).toBe('byAdmin');
  });
});
