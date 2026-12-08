import { describe, expect, it } from 'vitest';
import { callResultOf } from './callResult';

describe('callResultOf', () => {
  it('natijani lid holati guruhiga o‘giradi: tasdiq, rad, yaroqsiz; qolgani — qayta qo‘ng‘iroq', () => {
    expect(callResultOf('CONFIRMED')).toBe('CONFIRMED');
    expect(callResultOf('REJECTED')).toBe('REJECTED');
    expect(callResultOf('INVALID')).toBe('INVALID');
    expect(callResultOf('DUPLICATE')).toBe('INVALID');
    expect(callResultOf('NO_ANSWER')).toBe('CALLBACK');
    expect(callResultOf('CALL_LATER')).toBe('CALLBACK');
    expect(callResultOf('PHONE_OFF')).toBe('CALLBACK');
  });

  it('natija hali kiritilmagan (jonli suhbat) — null', () => {
    expect(callResultOf(null)).toBeNull();
    expect(callResultOf(undefined)).toBeNull();
  });
});
