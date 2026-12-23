import { describe, expect, it } from 'vitest';
import { readSmsLoginOverride } from '../../../shared/config/features';
import { parseLoginOptions, resolveSmsLogin } from './smsLogin';

describe('FE-107: SMS kod bilan kirish rejimi', () => {
  it('dev almashtirgichi faqat `on`/`off` ni taniydi', () => {
    expect(readSmsLoginOverride('on')).toBe(true);
    expect(readSmsLoginOverride('off')).toBe(false);
    expect(readSmsLoginOverride('false')).toBeNull();
    expect(readSmsLoginOverride('')).toBeNull();
    expect(readSmsLoginOverride(null)).toBeNull();
  });

  it('server javobi faqat boolean `smsLogin` bo‘lsa olinadi', () => {
    expect(parseLoginOptions({ smsLogin: false })).toEqual({ smsLogin: false });
    expect(parseLoginOptions({ smsLogin: true, extra: 1 })).toEqual({ smsLogin: true });
    expect(parseLoginOptions({ smsLogin: 'false' })).toBeNull();
    expect(parseLoginOptions({})).toBeNull();
    expect(parseLoginOptions(null)).toBeNull();
    expect(parseLoginOptions('off')).toBeNull();
  });

  it('tartib: dev almashtirgichi → server → build bayrog‘i', () => {
    expect(resolveSmsLogin({ override: true, server: { smsLogin: false }, env: false })).toBe(true);
    expect(resolveSmsLogin({ override: false, server: { smsLogin: true }, env: true })).toBe(false);
    expect(resolveSmsLogin({ override: null, server: { smsLogin: false }, env: true })).toBe(false);
    expect(resolveSmsLogin({ override: null, server: { smsLogin: true }, env: false })).toBe(true);
  });

  it('server javob bermasa (404, xato, hali kelmagan) — build bayrog‘i; sukut — yoqiq', () => {
    expect(resolveSmsLogin({ override: null, server: null, env: false })).toBe(false);
    expect(resolveSmsLogin({ override: null, server: undefined, env: true })).toBe(true);
  });
});
