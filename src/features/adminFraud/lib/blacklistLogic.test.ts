import { describe, expect, it } from 'vitest';
import { blacklistPhoneQuery, maskedPhone, releaseReasonValid } from './blacklistLogic';

describe('qora ro‘yxat (BE-64)', () => {
  it('kriteriy 3: telefon niqobda — faqat oxirgi 4 raqam', () => {
    expect(maskedPhone('****4567')).toBe('+998 ** *** 45 67');
    expect(maskedPhone('+998901234567')).toBe('+998 ** *** 45 67');
    expect(maskedPhone('')).toBe('+998 ** *** ** **');
  });

  it('qidiruv faqat to‘liq raqam bilan — server `phone=+998XXXXXXXXX`', () => {
    expect(blacklistPhoneQuery('90 123 45 67')).toBe('+998901234567');
    expect(blacklistPhoneQuery('+998 (90) 123-45-67')).toBe('+998901234567');
    expect(blacklistPhoneQuery('998901234567')).toBe('+998901234567');
    expect(blacklistPhoneQuery('4567')).toBeNull();
    expect(blacklistPhoneQuery('Gulchehra')).toBeNull();
    expect(blacklistPhoneQuery('')).toBeNull();
  });

  it('chiqarish sababi 3–500 belgi', () => {
    expect(releaseReasonValid('  ab ')).toBe(false);
    expect(releaseReasonValid('abc')).toBe(true);
    expect(releaseReasonValid('x'.repeat(500))).toBe(true);
    expect(releaseReasonValid('x'.repeat(501))).toBe(false);
  });
});
