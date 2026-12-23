import { describe, expect, it } from 'vitest';
import { displayE164Phone, toE164Phone } from './phone';

describe('FE-106: to‘liq raqam — E.164 (`tel:` havolasi, nusxa) va ekrandagi ko‘rinish', () => {
  it('O‘zbekiston raqami har shaklda bitta E.164 ga keladi', () => {
    expect(toE164Phone('+998901234567')).toBe('+998901234567');
    expect(toE164Phone('+998 90 123 45 67')).toBe('+998901234567');
    expect(toE164Phone('998901234567')).toBe('+998901234567');
    expect(toE164Phone('(90) 123-45-67')).toBe('+998901234567');
    expect(toE164Phone(' 901234567 ')).toBe('+998901234567');
  });

  it('99 kodli mahalliy raqam (998… bilan boshlanadi) — 9 raqam, prefiks qo‘shiladi', () => {
    expect(toE164Phone('998123456')).toBe('+998998123456');
    expect(toE164Phone('+998998123456')).toBe('+998998123456');
  });

  it('boshqa davlat raqami (E.164) o‘zicha qoladi', () => {
    expect(toE164Phone('+7 701 123 45 67')).toBe('+77011234567');
    expect(displayE164Phone('+77011234567')).toBe('+77011234567');
  });

  it('chala, ortiqcha, niqobli yoki bo‘sh qiymat — null (havola ham, raqam ham ko‘rsatilmaydi)', () => {
    expect(toE164Phone('+99890123456')).toBeNull();
    expect(toE164Phone('+9989012345678')).toBeNull();
    expect(toE164Phone('****4567')).toBeNull();
    expect(toE164Phone('+998 ** *** ** 67')).toBeNull();
    expect(toE164Phone('90123456')).toBeNull();
    expect(toE164Phone('+0123456789')).toBeNull();
    expect(toE164Phone('tel:+998901234567')).toBeNull();
    expect(toE164Phone('')).toBeNull();
    expect(toE164Phone(null)).toBeNull();
    expect(toE164Phone(undefined)).toBeNull();
    expect(displayE164Phone('****4567')).toBeNull();
  });

  it('ekranda «+998 90 123 45 67» (komponentlar-E §19)', () => {
    expect(displayE164Phone('+998901234567')).toBe('+998 90 123 45 67');
    expect(displayE164Phone('998331234567')).toBe('+998 33 123 45 67');
  });
});
