import { describe, expect, it } from 'vitest';
import {
  deliveryView,
  isPostbackUrlFormat,
  leadIdFromSearch,
  maskedKey,
  newPostbackSecret,
  partnerLeadsUrl,
  periodRange,
  withoutFieldName,
} from './integrations';

// 2027-01-14 23:30 Toshkent (+05:00) = 18:30 UTC — kun chegarasi Toshkent bo'yicha.
const NOW = Date.parse('2027-01-14T18:30:00.000Z');

describe('integrations qoidalari (FE-28)', () => {
  it('holat: FAILED va urinishsiz — «O‘tkazib yuborildi», qolgani backenddagidek', () => {
    expect(deliveryView({ status: 'FAILED', attempts: 0 })).toBe('SKIPPED');
    expect(deliveryView({ status: 'FAILED', attempts: 5 })).toBe('FAILED');
    expect(deliveryView({ status: 'PENDING', attempts: 2 })).toBe('PENDING');
    expect(deliveryView({ status: 'SENT', attempts: 1 })).toBe('SENT');
  });

  it('davr Toshkent kuni bilan: bugun, 7 kun (bugun ham kiradi), 30 kun, hammasi — chegarasiz', () => {
    expect(periodRange('today', NOW)).toEqual({ from: '2027-01-14', to: '2027-01-14' });
    expect(periodRange('7d', NOW)).toEqual({ from: '2027-01-08', to: '2027-01-14' });
    expect(periodRange('30d', NOW)).toEqual({ from: '2026-12-16', to: '2027-01-14' });
    expect(periodRange('all', NOW)).toEqual({});
    // 19:05 UTC — Toshkentda ertasi kun.
    expect(periodRange('today', Date.parse('2027-01-14T19:05:00.000Z'))).toEqual({ from: '2027-01-15', to: '2027-01-15' });
  });

  it('postback siri: «pbs_» + 32 belgi, faqat lotin harf va raqam; 248 dan katta bayt tashlanadi', () => {
    let call = 0;
    const random = (bytes: Uint8Array) => {
      call += 1;
      // Birinchi to'plamda yarmi chegaradan yuqori — ikkinchi to'plamdan to'ldiriladi.
      return bytes.map((_, index) => (call === 1 && index % 2 ? 250 : index));
    };
    const secret = newPostbackSecret(random);
    expect(secret).toMatch(/^pbs_[A-Za-z0-9]{32}$/);
    expect(call).toBe(2);
    expect(newPostbackSecret()).not.toBe(newPostbackSecret());
  });

  it('postback manzili formati: http/https va host; ichki IP formatdan o‘tadi — uni backend rad etadi', () => {
    expect(isPostbackUrlFormat('https://trk.example.uz/postback?status={status}')).toBe(true);
    expect(isPostbackUrlFormat(' http://10.0.0.5/postback ')).toBe(true);
    expect(isPostbackUrlFormat('trk.example.uz/postback')).toBe(false);
    expect(isPostbackUrlFormat('ftp://trk.example.uz')).toBe(false);
    expect(isPostbackUrlFormat('https://trk example.uz')).toBe(false);
    expect(isPostbackUrlFormat('https://')).toBe(false);
  });

  it('backend matnidan maydon nomi olinadi', () => {
    expect(withoutFieldName("postbackUrl Ichki/xususiy manzilga so'rov taqiqlangan (SSRF)", 'postbackUrl')).toBe("Ichki/xususiy manzilga so'rov taqiqlangan (SSRF)");
    expect(withoutFieldName('postbackUrl must be a URL address', 'postbackUrl')).toBe('Must be a URL address');
    expect(withoutFieldName('Internet uzildi', 'postbackUrl')).toBe('Internet uzildi');
  });

  it('kalit niqobi: oxirgi 4 belgi bo‘lsa «••••7Q2m», bo‘lmasa boshi «elk_7Qm2••••» — to‘liq kalit hech qachon', () => {
    expect(maskedKey({ prefix: 'elk_7Qm2', last4: '7Q2m' })).toBe('••••7Q2m');
    expect(maskedKey({ prefix: 'elk_7Qm2', last4: null })).toBe('elk_7Qm2••••');
  });

  it('qidiruvdagi lid raqami', () => {
    expect(leadIdFromSearch('L-1284')).toBe('1284');
    expect(leadIdFromSearch(' l1284 ')).toBe('1284');
    expect(leadIdFromSearch('1284')).toBe('1284');
    expect(leadIdFromSearch('k7m2qa')).toBeUndefined();
    expect(leadIdFromSearch('')).toBeUndefined();
  });

  it('lid API manzili: nisbiy baza — joriy domen bilan, to‘liq baza — o‘zi', () => {
    expect(partnerLeadsUrl(undefined, 'https://kabinet.elchi.uz')).toBe('https://kabinet.elchi.uz/api/v1/partner/leads');
    expect(partnerLeadsUrl('https://api.elchi.uz/api/v1/', 'https://kabinet.elchi.uz')).toBe('https://api.elchi.uz/api/v1/partner/leads');
  });
});
