import { describe, expect, it } from 'vitest';
import type { BlacklistEntry } from '../model/blacklistTypes';
import type { FraudAction } from '../model/fraudTypes';
import {
  blacklistBody,
  blacklistCounts,
  blacklistDraftValid,
  blacklistFromActions,
  blacklistValueError,
  displayValue,
  filterBlacklist,
  isValidIp,
  maskPhoneValue,
  readEvidence,
} from './blacklistLogic';

const NOW = Date.parse('2026-12-19T06:00:00Z');

const action = (patch: Partial<FraudAction>): FraudAction => ({
  id: '1', incidentId: null, action: 'BLACKLIST', rule: null, targetType: 'PHONE', target: '****4567', affiliateId: null,
  reason: 'ichki matn', evidence: { leadId: '947', rejections: 2 }, actorId: null, createdAt: '2026-12-16T05:00:00Z',
  ...patch,
});

const entry = (patch: Partial<BlacklistEntry>): BlacklistEntry => ({
  id: '1', type: 'PHONE', value: '****4567', source: 'MANUAL', status: 'ACTIVE', reason: 'Spam', evidence: { rejections: null, leadIds: [] },
  customerName: 'Rustam', createdAt: '2026-12-18T05:00:00Z', expiresAt: null, addedBy: 'U-0007', addedByName: 'Nodira Karimova',
  ...patch,
});

describe('telefon niqobi (kriteriy 3, savol 25)', () => {
  it('to‘liq raqam kelsa ham faqat oxirgi 4 raqam', () => {
    expect(maskPhoneValue('+998901234567')).toBe('****4567');
    expect(maskPhoneValue('****4567')).toBe('****4567');
    expect(maskPhoneValue('12')).toBe('****');
    expect(displayValue({ type: 'PHONE', value: '+998 93 555 01 23' })).toBe('****0123');
    expect(displayValue({ type: 'IP', value: '185.12.40.7' })).toBe('185.12.40.7');
  });
});

describe('404: choralardan ro‘yxat', () => {
  it('faqat BLACKLIST/PHONE; actorId yo‘q — avtomatik; bir raqam — bitta yozuv; dalil leadId → leadIds', () => {
    const list = blacklistFromActions([
      action({ id: '1' }),
      action({ id: '2', action: 'WARN' }),
      action({ id: '3', targetType: 'STREAM', target: '501' }),
      action({ id: '4', target: '****0123', actorId: '18', createdAt: '2026-12-17T05:00:00Z' }),
      action({ id: '5', createdAt: '2026-12-18T05:00:00Z' }),
    ]);
    expect(list.map((item) => item.id)).toEqual(['action-5', 'action-4']);
    expect(list[0]).toMatchObject({ source: 'AUTO', value: '****4567', status: 'ACTIVE', expiresAt: null, evidence: { rejections: 2, leadIds: ['947'] } });
    expect(list[1].source).toBe('MANUAL');
  });

  it('dalil: taklif shakli ham o‘qiladi', () => {
    expect(readEvidence({ leadIds: ['1', 2], rejections: '3' })).toEqual({ rejections: 3, leadIds: ['1', '2'] });
    expect(readEvidence(null)).toEqual({ rejections: null, leadIds: [] });
  });
});

describe('sonlar va filtr', () => {
  const items = [
    entry({ id: '1' }),
    entry({ id: '2', type: 'IP', value: '185.12.40.7', customerName: null }),
    entry({ id: '3', source: 'AUTO', customerName: 'Gulchehra', value: '****9999' }),
    entry({ id: '4', expiresAt: '2026-12-10T00:00:00Z' }),
  ];

  it('yorliqlarda faqat faollar, muddati o‘tganlar alohida', () => {
    expect(blacklistCounts(items, NOW)).toEqual({ all: 3, PHONE: 2, IP: 1, DEVICE: 0, expired: 1 });
  });

  it('tur, manba, holat va qidiruv (oxirgi raqamlar yoki ism)', () => {
    expect(filterBlacklist(items, { type: 'IP' }, NOW).map((item) => item.id)).toEqual(['2']);
    expect(filterBlacklist(items, { source: 'AUTO' }, NOW).map((item) => item.id)).toEqual(['3']);
    expect(filterBlacklist(items, { status: 'EXPIRED' }, NOW).map((item) => item.id)).toEqual(['4']);
    expect(filterBlacklist(items, { status: 'ACTIVE', search: '4567' }, NOW).map((item) => item.id)).toEqual(['1']);
    expect(filterBlacklist(items, { search: 'gulch' }, NOW).map((item) => item.id)).toEqual(['3']);
    expect(filterBlacklist(items, { search: '185.12' }, NOW).map((item) => item.id)).toEqual(['2']);
  });
});

describe('qo‘shish formasi (TC6)', () => {
  it('qiymat tekshiruvi: telefon operator kodi, IP, qurilma', () => {
    expect(blacklistValueError({ type: 'PHONE', value: '' })).toBe('empty');
    expect(blacklistValueError({ type: 'PHONE', value: '935550123' })).toBeNull();
    expect(blacklistValueError({ type: 'PHONE', value: '125550123' })).toBe('phone');
    expect(blacklistValueError({ type: 'IP', value: '185.12.40.700' })).toBe('ip');
    expect(isValidIp('2001:db8::1')).toBe(true);
    expect(isValidIp('2001::db8::1')).toBe(false);
    expect(blacklistValueError({ type: 'DEVICE', value: 'fp 1' })).toBe('device');
    expect(blacklistValueError({ type: 'DEVICE', value: 'fp-7d3a91c2' })).toBeNull();
  });

  it('sababsiz — «Qo‘shish» yopiq', () => {
    expect(blacklistDraftValid({ type: 'PHONE', value: '935550123', reason: '', term: null })).toBe(false);
    expect(blacklistDraftValid({ type: 'PHONE', value: '935550123', reason: '  ', term: null })).toBe(false);
    expect(blacklistDraftValid({ type: 'PHONE', value: '935550123', reason: 'Spam', term: 30 })).toBe(true);
  });

  it('server tanasi: telefon +998 bilan, muddat — hozirdan N kun', () => {
    expect(blacklistBody({ type: 'PHONE', value: '935550123', reason: ' Spam ', term: 30 }, NOW)).toEqual({
      type: 'PHONE', value: '+998935550123', reason: 'Spam', expiresAt: '2027-01-18T06:00:00.000Z',
    });
    expect(blacklistBody({ type: 'IP', value: '185.12.40.7', reason: 'Spam', term: null }, NOW).expiresAt).toBeNull();
  });
});
