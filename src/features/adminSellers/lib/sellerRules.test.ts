import { describe, expect, it } from 'vitest';
import type { FraudAction } from '../../adminFraud/model/fraudTypes';
import type { SellerRow, SellerStats } from '../model/sellerTypes';
import {
  countSellers,
  lowApproveRate,
  lowValidRate,
  maskSellerPhone,
  matchesSearch,
  matchesSelfEmployed,
  notVerifiedParts,
  sanctionFromActions,
  sellerStatusOf,
  sortSellers,
} from './sellerRules';

/** FE-35: sotuvchilar bo'limi qoidalari — niqob, holat, sifat chegarasi, qidiruv va saralash. */

const stats = (patch: Partial<SellerStats> = {}): SellerStats => ({
  clicks: 100, leads: 60, invalid: 5, duplicates: 5, validLeads: 50, validLeadRate: 83, confirmed: 25, approveRate: 50,
  delivered: 10, refused: 2, saleRate: 83, inTransit: null, inReview: null, income: 300_000, epc: 3000, ...patch,
});

const row = (patch: Partial<SellerRow> = {}): SellerRow => ({
  id: 'U-1', name: 'Jasur Toshmatov', phone: '+998901234567', status: 'ACTIVE', statusSince: null, streams: null, stoppedStreams: null,
  offerVersion: null, selfEmployed: { status: 'VERIFIED', applicationId: '1', submittedAt: null }, stats: stats(), balance: null, quality: null, lastLoginAt: null, createdAt: '2026-11-01T08:00:00Z',
  ...patch,
});

const action = (patch: Partial<FraudAction>): FraudAction => ({
  id: '1', incidentId: null, action: 'WARN', rule: 'QUALITY', targetType: 'AFFILIATE', target: 'U-1', affiliateId: 'U-1', reason: 'sabab',
  evidence: {}, actorId: 'U-9', createdAt: '2027-01-10T10:00:00Z', affiliateName: null, actorName: 'Akmal S.', streamCode: null, ...patch,
});

describe('telefon niqobi (mezon 5)', () => {
  it('operator kodi va oxirgi 4 raqam: «+998 97 *** 22 86»', () => {
    expect(maskSellerPhone('+998973152286')).toBe('+998 97 *** 22 86');
    expect(maskSellerPhone('998973152286')).toBe('+998 97 *** 22 86');
    expect(maskSellerPhone('973152286')).toBe('+998 97 *** 22 86');
  });

  it('server niqobi (BE-55 `****2286`) — faqat oxirgi 4 raqam, dizayn shaklida', () => {
    expect(maskSellerPhone('****2286')).toBe('+998 ** *** 22 86');
    expect(maskSellerPhone('*******2455')).toBe('+998 ** *** 24 55');
  });

  it('boshqa shakl — faqat oxirgi 4 raqam; bo‘sh — «—»', () => {
    expect(maskSellerPhone('+7 999 123 45 67')).toBe('****4567');
    expect(maskSellerPhone(null)).toBe('—');
    expect(maskSellerPhone('12')).toBe('—');
  });
});

describe('holat (jazo zinasi)', () => {
  it('blok ustun, keyin jazo, bo‘lmasa — faol', () => {
    expect(sellerStatusOf(true, { kind: 'HOLD' })).toBe('BLOCKED');
    expect(sellerStatusOf(false, { kind: 'WARNING' })).toBe('WARNING');
    expect(sellerStatusOf(false, null)).toBe('ACTIVE');
  });

  it('choralar tarixidan: qo‘yib yuborilmagan ushlash — «Haqi ushlangan», qo‘yib yuborilgani — oxirgi ogohlantirish', () => {
    const warn = action({ id: '1', action: 'WARN', createdAt: '2027-01-08T10:00:00Z' });
    const hold = action({ id: '2', action: 'HOLD_FEE', targetType: 'LEAD', target: '1242', createdAt: '2027-01-09T10:00:00Z' });
    const release = action({ id: '3', action: 'RELEASE_FEE', targetType: 'LEAD', target: '1242', createdAt: '2027-01-10T10:00:00Z' });
    expect(sanctionFromActions([warn, hold])).toMatchObject({ kind: 'HOLD', since: '2027-01-09T10:00:00Z' });
    expect(sanctionFromActions([release, warn, hold])).toMatchObject({ kind: 'WARNING', since: '2027-01-08T10:00:00Z', by: 'Akmal S.' });
    expect(sanctionFromActions([action({ action: 'DISMISS' })])).toBeNull();
  });
});

describe('sifat chegarasi (kamida 50 lid)', () => {
  it('yaroqli < 60% yoki tasdiq < 25% — qizil; 50 liddan kam — belgilanmaydi', () => {
    expect(lowValidRate(stats({ validLeadRate: 59 }))).toBe(true);
    expect(lowValidRate(stats({ validLeadRate: 60 }))).toBe(false);
    expect(lowApproveRate(stats({ approveRate: 24 }))).toBe(true);
    expect(lowValidRate(stats({ leads: 49, validLeadRate: 10 }))).toBe(false);
    expect(lowValidRate(null)).toBe(false);
  });
});

describe('yig‘ilgan ro‘yxat: qidiruv, JShShIR, saralash, sanoq', () => {
  it('ism (qism), telefon raqamlari (≥ 3), aniq ID', () => {
    expect(matchesSearch(row(), 'jasur')).toBe(true);
    expect(matchesSearch(row(), '90 123')).toBe(true);
    expect(matchesSearch(row(), '12')).toBe(false);
    expect(matchesSearch(row(), 'u-1')).toBe(true);
    expect(matchesSearch(row(), 'u-')).toBe(false);
  });

  it('JShShIR: tasdiqlanmagan — kiritilmagan, tekshiruvda, rad etilgan', () => {
    expect(matchesSelfEmployed(row(), 'VERIFIED')).toBe(true);
    expect(matchesSelfEmployed(row({ selfEmployed: null }), 'NOT_VERIFIED')).toBe(true);
    expect(matchesSelfEmployed(row({ selfEmployed: { status: 'PENDING', applicationId: null, submittedAt: null } }), 'VERIFIED')).toBe(false);
  });

  it('foizlar — pasti tepada, ma’lumotsiz oxirida; lidlar — ko‘pi tepada; teng bo‘lsa ism', () => {
    const a = row({ id: 'a', name: 'A', stats: stats({ leads: 10, validLeadRate: 70 }) });
    const b = row({ id: 'b', name: 'B', stats: stats({ leads: 30, validLeadRate: 40 }) });
    const c = row({ id: 'c', name: 'C', stats: null });
    expect(sortSellers([a, b, c], 'validRate').map((item) => item.id)).toEqual(['b', 'a', 'c']);
    expect(sortSellers([a, b, c], 'leads').map((item) => item.id)).toEqual(['b', 'a', 'c']);
  });

  it('holat sanog‘i va tasdiqlanmaganlar tarkibi', () => {
    const rows = [
      row({ status: 'ACTIVE' }),
      row({ status: 'BLOCKED', selfEmployed: { status: 'REVOKED', applicationId: '2', submittedAt: null } }),
      row({ status: 'WARNING', selfEmployed: { status: 'PENDING', applicationId: '3', submittedAt: null } }),
      row({ status: 'ACTIVE', selfEmployed: { status: 'NONE', applicationId: null, submittedAt: null } }),
    ];
    expect(countSellers(rows)).toEqual({ ALL: 4, ACTIVE: 2, WARNING: 1, HOLD: 0, BLOCKED: 1 });
    expect(notVerifiedParts(rows)).toEqual({ NONE: 1, PENDING: 1, REJECTED: 1 });
  });
});
