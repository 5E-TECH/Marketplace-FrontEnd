import { describe, expect, it } from 'vitest';
import type { AdminProductListItem } from '../../../features/adminProducts/model/adminProductTypes';
import { isOutOfStock, notLoaded } from './productRows';

const product = (patch: Partial<AdminProductListItem>) => ({
  id: '1', name: 'Termos', status: 'ACTIVE', isBlocked: false, cpaEnabled: true, stock: { available: 0, onHand: 0, reserved: 0, incoming: 0 }, ...patch,
}) as AdminProductListItem;

describe('productRows (admin-mahsulotlar)', () => {
  it('«Qoldiq tugagan» — faqat sotuvdagi CPA mahsuloti (backend filtri va hisoblagichi bilan bir xil, 88-savol)', () => {
    expect(isOutOfStock(product({}))).toBe(true);
    expect(isOutOfStock(product({ cpaEnabled: false }))).toBe(false);
    expect(isOutOfStock(product({ stock: { available: 3, onHand: 3, reserved: 0, incoming: 0 } }))).toBe(false);
    expect(isOutOfStock(product({ stock: null }))).toBe(false);
    expect(isOutOfStock(product({ isBlocked: true }))).toBe(false);
  });

  it('`unavailable` — servis javob bermagan maydon «olinmadi»', () => {
    expect(notLoaded(product({ unavailable: ['stock'] }), 'stock')).toBe(true);
    expect(notLoaded(product({ unavailable: ['stock'] }), 'results')).toBe(false);
    expect(notLoaded(product({}), 'stock')).toBe(false);
  });
});
