import { describe, expect, it } from 'vitest';
import { deviceOf } from '../../../shared/lib/clientDevice';
import { lastFourMasked, parseRemoteActivity, parseRemoteWork, remoteGate, type RemoteWork } from './remoteWork';

const NOW = Date.parse('2027-01-14T09:41:00.000Z'); // 14:41 Toshkent
const actor = { id: 'U-0007', name: 'Nodira Karimova', role: 'ADMIN' };
const base: RemoteWork = {
  allowed: false, pending: null, grantedAt: null, grantedBy: null, revokedAt: null, revokedBy: null, revokeMode: null, closedAt: null, lastRemoteAt: null, callPhone: null,
};

describe('qurilma turi (FE-50)', () => {
  it('telefon — tor ekran; planshet — faqat sensorli; tor oyna sichqoncha bilan — kompyuter', () => {
    expect(deviceOf(true, false)).toBe('PHONE');
    expect(deviceOf(true, true)).toBe('PHONE');
    expect(deviceOf(false, true)).toBe('TABLET');
    expect(deviceOf(false, false)).toBe('DESKTOP');
  });
});

describe('remoteGate — TC1–TC4', () => {
  it('kompyuterda ruxsat ahamiyatsiz — ish joyi o‘zgarmaydi (mezon 6)', () => {
    expect(remoteGate('DESKTOP', undefined, NOW)).toBe('desktop');
    expect(remoteGate('DESKTOP', { remoteWork: base }, NOW)).toBe('desktop');
  });

  it('holat kelmagan — yuklanmoqda; maydon yo‘q (hozirgi backend) — yopiq, soxta ruxsat yo‘q', () => {
    expect(remoteGate('PHONE', undefined, NOW)).toBe('loading');
    expect(remoteGate('PHONE', {}, NOW)).toBe('blocked');
    expect(remoteGate('TABLET', { remoteWork: null }, NOW)).toBe('blocked');
  });

  it('TC1 ruxsatsiz — yopiq; TC2 ruxsat — ochiq; «Suhbatdan keyin» — tugatilmoqda', () => {
    expect(remoteGate('PHONE', { remoteWork: base }, NOW)).toBe('blocked');
    expect(remoteGate('PHONE', { remoteWork: { ...base, allowed: true, grantedAt: '2027-01-14T09:38:00.000Z', grantedBy: actor } }, NOW)).toBe('open');
    expect(remoteGate('TABLET', { remoteWork: { ...base, allowed: true, pending: { at: '2027-01-14T09:39:00.000Z', by: actor, comment: null } } }, NOW)).toBe('ending');
  });

  it('TC4 o‘chirildi — shu kuni «ish joyi yopildi», ertasiga oddiy yopiq sahifa', () => {
    const closed = { ...base, revokedAt: '2027-01-14T09:39:00.000Z', revokedBy: actor, revokeMode: 'NOW' as const, closedAt: '2027-01-14T09:39:00.000Z' };
    expect(remoteGate('PHONE', { remoteWork: closed }, NOW)).toBe('closed');
    expect(remoteGate('PHONE', { remoteWork: closed }, NOW + 24 * 3_600_000)).toBe('blocked');
  });
});

describe('parseRemoteWork / parseRemoteActivity', () => {
  it('taklif shakli o‘qiladi; noto‘g‘ri yoki yo‘q — null', () => {
    expect(parseRemoteWork(undefined)).toBeNull();
    expect(parseRemoteWork({ allowed: 'yes' })).toBeNull();
    expect(parseRemoteWork({
      allowed: true, pending: { at: '2027-01-14T09:39:00.000Z', by: actor, comment: '' }, grantedAt: '2027-01-10T05:12:00.000Z', grantedBy: actor,
      revokedAt: '2027-01-14T09:39:00.000Z', revokedBy: actor, revokeMode: 'AFTER_CALL', closedAt: null, lastRemoteAt: '2027-01-14T08:15:00.000Z',
      callPhone: '+998904123715',
    })).toEqual({
      allowed: true, pending: { at: '2027-01-14T09:39:00.000Z', by: actor, comment: null }, grantedAt: '2027-01-10T05:12:00.000Z', grantedBy: actor,
      revokedAt: '2027-01-14T09:39:00.000Z', revokedBy: actor, revokeMode: 'AFTER_CALL', closedAt: null, lastRemoteAt: '2027-01-14T08:15:00.000Z',
      callPhone: '+998904123715',
    });
  });

  it('faollik: qurilma va vaqt majburiy', () => {
    expect(parseRemoteActivity({ device: 'DESKTOP', seenAt: 'x' })).toBeNull();
    expect(parseRemoteActivity({
      device: 'PHONE', seenAt: '2027-01-14T09:37:00.000Z', state: 'ONLINE', bookings: 1, maxBookings: 5,
      lead: { id: 'L-1284', customerName: 'Aziza', bookedUntil: '2027-01-14T09:46:00.000Z' },
      call: { requestedAt: '2027-01-14T09:35:00.000Z', answeredAt: '2027-01-14T09:35:30.000Z' }, callbacksToday: ['2027-01-14T10:00:00.000Z', 3],
    })).toMatchObject({ device: 'PHONE', state: 'ONLINE', lead: { id: 'L-1284' }, call: { answeredAt: '2027-01-14T09:35:30.000Z' }, callbacksToday: ['2027-01-14T10:00:00.000Z'] });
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
