import { describe, expect, it } from 'vitest';
import { deviceOf } from '../../../shared/lib/clientDevice';
import { lastFourMasked, OPERATOR_MOBILE_MISSING, REMOTE_ACCESS_DENIED, remoteGate } from './remoteWork';

describe('qurilma turi (FE-50)', () => {
  it('telefon — tor ekran; planshet — faqat sensorli; tor oyna sichqoncha bilan — kompyuter', () => {
    expect(deviceOf(true, false)).toBe('PHONE');
    expect(deviceOf(true, true)).toBe('PHONE');
    expect(deviceOf(false, true)).toBe('TABLET');
    expect(deviceOf(false, false)).toBe('DESKTOP');
  });
});

describe('remoteGate (BE-78) — TC1, TC2, TC4', () => {
  const data = { hasData: true, error: null };
  it('kompyuterda server javobi ahamiyatsiz — ish joyi o‘zgarmaydi (mezon 6)', () => {
    expect(remoteGate('DESKTOP', { hasData: false, error: null })).toBe('desktop');
    expect(remoteGate('DESKTOP', { hasData: false, error: { code: REMOTE_ACCESS_DENIED } })).toBe('desktop');
  });

  it('holat hali kelmagan — yuklanmoqda', () => {
    expect(remoteGate('PHONE', { hasData: false, error: null })).toBe('loading');
  });

  it('TC1: server rad etdi (403) yoki holat so‘rovi yiqildi — yopiq, soxta ruxsat yo‘q', () => {
    expect(remoteGate('PHONE', { hasData: false, error: { code: REMOTE_ACCESS_DENIED } })).toBe('blocked');
    expect(remoteGate('TABLET', { hasData: false, error: { code: null } })).toBe('blocked');
  });

  it('TC2: telefondan holat keldi — ruxsat bor, ish joyi ochiq; boshqa xato eski javobni yopmaydi', () => {
    expect(remoteGate('PHONE', data)).toBe('open');
    expect(remoteGate('TABLET', data)).toBe('open');
    expect(remoteGate('PHONE', { hasData: true, error: { code: OPERATOR_MOBILE_MISSING } })).toBe('open');
  });

  it('TC4: ruxsat olingach server rad etsa — eski javob bilan ham yopiq', () => {
    expect(remoteGate('PHONE', { hasData: true, error: { code: REMOTE_ACCESS_DENIED } })).toBe('blocked');
  });
});

describe('TC6 — mijoz raqami faqat oxirgi 4 raqam', () => {
  it('backend shakli o‘zgarmaydi; boshqa shakldan ham faqat oxirgi 4 raqam', () => {
    expect(lastFourMasked('****4567')).toBe('****4567');
    expect(lastFourMasked('+998 ** *** 45 67')).toBe('****4567');
    expect(lastFourMasked('+998901234567')).toBe('****4567');
    expect(lastFourMasked(null)).toBe('****');
  });
});
