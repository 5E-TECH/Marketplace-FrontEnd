import { describe, expect, it } from 'vitest';
import { leadNumber } from './leadNumber';

describe('leadNumber', () => {
  it('backend raqami — «L-» bilan; tayyor ko‘rinish va bo‘sh qiymat o‘zgarmaydi', () => {
    expect(leadNumber('6')).toBe('L-6');
    expect(leadNumber(1272)).toBe('L-1272');
    expect(leadNumber('L-1272')).toBe('L-1272');
    expect(leadNumber(null)).toBe('');
    expect(leadNumber('')).toBe('');
  });
});
