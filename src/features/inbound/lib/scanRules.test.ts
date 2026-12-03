import { describe, expect, it } from 'vitest';
import { DUPLICATE_WINDOW_MS, isDuplicateRead, matchesScanCode, normalizeBarcode, scanCodeOf, shipmentTally } from './scanRules';

describe('skan qoidalari', () => {
  it('bir xil kod oraliq ichida — takror (TC3), oraliqdan keyin — yangi skan', () => {
    const first = { code: '4780012345677', at: 1_000 };
    expect(isDuplicateRead(null, first)).toBe(false);
    expect(isDuplicateRead(first, { code: '4780012345677', at: 1_000 + 120 })).toBe(true);
    expect(isDuplicateRead(first, { code: '4780012345677', at: 1_000 + DUPLICATE_WINDOW_MS })).toBe(false);
    expect(isDuplicateRead(first, { code: '4780012345684', at: 1_050 })).toBe(false);
  });

  it('kod bo‘sh joysiz', () => {
    expect(normalizeBarcode(' 4780012345677\n')).toBe('4780012345677');
  });

  it('sanoq: farq = qabul − e’lon; kam va ortiq', () => {
    expect(shipmentTally({ declared: 100, accepted: 98, defect: 2 })).toEqual({ counted: 100, diff: -2, shortage: 0, surplus: 0 });
    expect(shipmentTally({ declared: 100, accepted: 97, defect: 2 })).toEqual({ counted: 99, diff: -3, shortage: 1, surplus: 0 });
    expect(shipmentTally({ declared: 100, accepted: 99, defect: 2 })).toEqual({ counted: 101, diff: -1, shortage: 0, surplus: 1 });
  });

  it('kam va ortiq — qatorma-qator (akt PDF kabi): bir qatordagi ortiq boshqasidagi kamni yopmaydi', () => {
    const lines = [{ declared: 10, accepted: 12, defect: 0 }, { declared: 10, accepted: 8, defect: 0 }];
    const total = { declared: 20, accepted: 20, defect: 0 };
    expect(shipmentTally(total, lines)).toEqual({ counted: 20, diff: 0, shortage: 2, surplus: 2 });
    expect(shipmentTally(total)).toEqual({ counted: 20, diff: 0, shortage: 0, surplus: 0 });
  });

  it('shtrix-kodsiz tovar SKU yorlig‘i bilan topiladi (katta-kichik harf farqsiz)', () => {
    const sku = { barcode: null, sku: 'PRODUCT-12-DEFAULT' };
    const coded = { barcode: '4780001112223', sku: 'QL-01' };
    expect(matchesScanCode(sku, 'product-12-default')).toBe(true);
    expect(matchesScanCode(sku, 'PRODUCT-12')).toBe(false);
    expect(matchesScanCode(coded, '4780001112223')).toBe(true);
    expect(matchesScanCode(coded, 'ql-01')).toBe(true);
    expect(scanCodeOf(sku)).toBe('PRODUCT-12-DEFAULT');
    expect(scanCodeOf(coded)).toBe('4780001112223');
  });
});
