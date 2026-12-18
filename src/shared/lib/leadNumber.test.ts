import { describe, expect, it } from 'vitest';
import { leadIdFromText, leadNumber } from './leadNumber';

describe('leadNumber', () => {
  it('backend raqami — «L-» bilan; tayyor ko‘rinish va bo‘sh qiymat o‘zgarmaydi', () => {
    expect(leadNumber('6')).toBe('L-6');
    expect(leadNumber(1272)).toBe('L-1272');
    expect(leadNumber('L-1272')).toBe('L-1272');
    expect(leadNumber(null)).toBe('');
    expect(leadNumber('')).toBe('');
  });
});

describe('leadIdFromText', () => {
  it('lid raqami (L-…, kichik harf, faqat son) — backend `leadId`; ism, nol va juda uzun son — null', () => {
    expect(leadIdFromText('L-1276')).toBe('1276');
    expect(leadIdFromText(' l 1276 ')).toBe('1276');
    expect(leadIdFromText('1276')).toBe('1276');
    expect(leadIdFromText('L-0083')).toBe('83');
    expect(leadIdFromText('Rustam')).toBeNull();
    expect(leadIdFromText('L-12 Rustam')).toBeNull();
    expect(leadIdFromText('L-0')).toBeNull();
    expect(leadIdFromText('1234567890123456789')).toBeNull();
    expect(leadIdFromText('')).toBeNull();
  });
});
