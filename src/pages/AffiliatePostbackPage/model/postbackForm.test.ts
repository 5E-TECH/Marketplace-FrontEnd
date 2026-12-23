import { describe, expect, it } from 'vitest';
import type { AffiliateStream } from '../../../features/affiliate/api/offersApi';
import { needsFirstSecret, postbackFormErrors, postbackFormOf, postbackPatch, streamIntegrations } from './postbackForm';

const stream = {
  id: '331', code: 'k7m2qa', link: 'https://elchi.example/k7m2qa', productId: '501', productName: 'Simsiz quloqchinlar',
  template: 'STANDART', salePrice: 262_000, status: 'ACTIVE', sub1: null, sub2: null, sub3: null, sub4: null, sub5: null,
  metaPixelId: null, tiktokPixelId: null, postbackUrl: null, hasPostbackSecret: false, hasCapiToken: false,
  postbackSecretSetAt: null, capiTokenSetAt: null, hasTiktokToken: false, tiktokTokenSetAt: null,
  clicks: 0, leads: 0, sales: null, createdAt: '2027-01-14T09:37:00.000Z',
} satisfies AffiliateStream;

const URL_A = 'https://trk.example.uz/postback?status={status}&lead={lead_id}';

describe('postbackForm (FE-28)', () => {
  it('faqat o‘zgargan maydon; manzil o‘chirilsa — null (bo‘sh satrni backend rad etadi)', () => {
    expect(postbackPatch(stream, postbackFormOf(stream))).toEqual({});
    expect(postbackPatch(stream, { ...postbackFormOf(stream), postbackUrl: ` ${URL_A} `, metaPixelId: ' 784512093361245 ' }))
      .toEqual({ postbackUrl: URL_A, metaPixelId: '784512093361245' });
    const configured = { ...stream, postbackUrl: URL_A, hasPostbackSecret: true };
    expect(postbackPatch(configured, { ...postbackFormOf(configured), postbackUrl: '  ' })).toEqual({ postbackUrl: null });
  });

  it('format xatolari: manzil (bo‘sh — xato emas), Meta faqat raqam, TikTok lotin va raqam', () => {
    expect(postbackFormErrors(postbackFormOf(stream))).toEqual({ url: false, meta: false, tiktok: false });
    expect(postbackFormErrors({ postbackUrl: 'trk.example.uz', metaPixelId: '12ab', tiktokPixelId: 'C4X9-1' })).toEqual({ url: true, meta: true, tiktok: true });
    expect(postbackFormErrors({ postbackUrl: 'http://127.0.0.1/pb', metaPixelId: '', tiktokPixelId: 'C4X9' }).url).toBe(false);
  });

  it('birinchi manzil saqlanganda sir yaratiladi; siri bor yoki manzil o‘chirilsa — yo‘q', () => {
    expect(needsFirstSecret(stream, { postbackUrl: URL_A })).toBe(true);
    expect(needsFirstSecret({ hasPostbackSecret: true }, { postbackUrl: URL_A })).toBe(false);
    expect(needsFirstSecret(stream, { postbackUrl: null })).toBe(false);
    expect(needsFirstSecret(stream, { metaPixelId: '1' })).toBe(false);
  });

  it('sahifa kartasidagi belgilar', () => {
    expect(streamIntegrations({ ...stream, postbackUrl: URL_A, hasCapiToken: true })).toEqual({ postback: true, meta: false, capi: true, tiktok: false });
  });
});
