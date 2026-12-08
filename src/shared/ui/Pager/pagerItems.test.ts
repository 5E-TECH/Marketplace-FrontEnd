import { describe, expect, it } from 'vitest';
import { compactPageItems, pageItems } from './pagerItems';

describe('sahifa raqamlari', () => {
  it('oddiy: 7 tagacha hammasi, ko‘prog‘ida joriy atrofi', () => {
    expect(pageItems(1, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(pageItems(5, 24)).toEqual([1, 'gap', 4, 5, 6, 'gap', 24]);
  });

  it('ixcham: birinchi, joriy, bitta qo‘shni va oxirgi', () => {
    expect(compactPageItems(1, 1)).toEqual([1]);
    expect(compactPageItems(1, 5)).toEqual([1, 2, 'gap', 5]);
    expect(compactPageItems(3, 5)).toEqual([1, 'gap', 3, 'gap', 5]);
    expect(compactPageItems(5, 5)).toEqual([1, 'gap', 4, 5]);
    expect(compactPageItems(2, 4)).toEqual([1, 2, 3, 4]);
  });
});
