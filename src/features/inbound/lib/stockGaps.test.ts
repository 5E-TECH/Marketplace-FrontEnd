import { describe, expect, it } from 'vitest';
import type { PickList } from '../../fulfillment/model/fulfillmentTypes';
import type { WarehouseStockRow } from '../model/inboundTypes';
import { fillStockGaps } from './stockGaps';

const row = (variantId: string, sku: string, extra: Partial<WarehouseStockRow> = {}): WarehouseStockRow => ({
  variantId, productId: variantId, name: sku, wholesalerId: '1', wholesalerName: null, sku, barcode: null, cell: null,
  onHand: 10, reserved: 3, available: 7, blocked: 0, defect: 0, reservedToday: 0, reservedTomorrow: 0, absent: ['wave'], ...extra,
});
const task = (orderId: string, status: string, pickDate: string, sku: string, quantity: number) => ({ orderId, status, pickDate, lines: [{ sku, quantity }] });
const list = (items: ReturnType<typeof task>[]) => ({ items }) as unknown as PickList;

describe('qoldiqdagi backend bermagan maydonlar', () => {
  const sources = {
    today: list([task('1', 'TO_PICK', '2026-12-02', 'product-7-default', 1), task('2', 'PACKED', '2026-12-03', 'PRODUCT-7-DEFAULT', 2), task('3', 'CANCELLED', '2026-12-03', 'PRODUCT-7-DEFAULT', 5)]),
    tomorrow: list([task('1', 'TO_PICK', '2026-12-02', 'PRODUCT-7-DEFAULT', 1), task('4', 'TO_PICK', '2026-12-04', 'PRODUCT-7-DEFAULT', 4)]),
    tomorrowDate: '2026-12-04',
  };

  it('band: bugungi ro‘yxat (kechikkan bilan, bekor qilingansiz) va faqat ertangi kun; brak — backenddagidek (b0e9ab7)', () => {
    const [filled] = fillStockGaps([row('7', 'PRODUCT-7-DEFAULT', { defect: 2 })], sources);
    expect(filled).toMatchObject({ reservedToday: 3, reservedTomorrow: 4, defect: 2 });
    // backend braki 0 bo'lsa ham postavkalardan qayta hisoblanmaydi
    expect(fillStockGaps([row('7', 'PRODUCT-7-DEFAULT')], sources)[0].defect).toBe(0);
  });

  it('backend bergan maydon o‘zgarmaydi', () => {
    const [filled] = fillStockGaps([row('7', 'PRODUCT-7-DEFAULT', { defect: 9, reservedToday: 1, reservedTomorrow: 2, absent: [] })], sources);
    expect(filled).toMatchObject({ reservedToday: 1, reservedTomorrow: 2, defect: 9 });
    const [onlyWave] = fillStockGaps([row('7', 'PRODUCT-7-DEFAULT', { defect: 9, absent: ['wave'] })], sources);
    expect(onlyWave).toMatchObject({ reservedToday: 3, reservedTomorrow: 4, defect: 9 });
  });
});
