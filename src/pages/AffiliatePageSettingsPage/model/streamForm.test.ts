import { describe, expect, it } from 'vitest';
import type { AffiliateStream } from '../../../features/affiliate/api/offersApi';
import { formOf, formPatch, linkWithSubs, pixelErrors, postbackUrlError } from './streamForm';

const stream = {
  id: '331', code: 'w4n8re', link: 'https://elchi.example/w4n8re', productId: '501', productName: 'Simsiz quloqchinlar',
  template: 'STANDART', salePrice: 262_000, status: 'ACTIVE', sub1: null, sub2: null, sub3: null, sub4: null, sub5: null,
  metaPixelId: null, tiktokPixelId: null, postbackUrl: null, hasPostbackSecret: false, hasCapiToken: false,
  postbackSecretSetAt: null, capiTokenSetAt: null, hasTiktokToken: false, tiktokTokenSetAt: null,
  clicks: 0, leads: 0, sales: null, createdAt: '2027-01-14T09:37:00.000Z',
} satisfies AffiliateStream;

describe('streamForm', () => {
  it('faqat o‘zgargan maydon yuboriladi; postback o‘zgarmasa yuborilmaydi', () => {
    const form = { ...formOf(stream), price: 287_000, metaPixelId: ' 1234567890 ', subs: { ...formOf(stream).subs, sub1: 'fb-reels-1' } };
    expect(formPatch(stream, form)).toEqual({ salePrice: 287_000, sub1: 'fb-reels-1', metaPixelId: '1234567890' });
    expect(formPatch(stream, formOf(stream))).toEqual({});
  });

  it('piksel formati va sub bilan havola', () => {
    expect(pixelErrors({ ...formOf(stream), metaPixelId: '12ab', tiktokPixelId: 'C4X9' })).toEqual({ meta: true, tiktok: false });
    expect(linkWithSubs(stream.link, { ...formOf(stream).subs, sub1: 'fb-reels-1' })).toBe('https://elchi.example/w4n8re?sub1=fb-reels-1');
    // Domen sozlanmagan (real backend, LEAD_LANDING_BASE_URL bo'sh): «/w4n8re» — yiqilmaydi, nisbiy qoladi.
    expect(linkWithSubs('/w4n8re', { ...formOf(stream).subs, sub2: 'tt 1' })).toBe('/w4n8re?sub2=tt+1');
    expect(linkWithSubs('/w4n8re', formOf(stream).subs)).toBe('/w4n8re');
  });

  it('postback: manzil, sir va token faqat yozilganda yuboriladi; manzil o‘chirilsa — null (FE-28)', () => {
    const configured = { ...stream, postbackUrl: 'https://trk.example.uz/pb?status={status}', hasPostbackSecret: true, hasCapiToken: true };
    expect(formOf(configured)).toMatchObject({ postbackUrl: configured.postbackUrl, postbackSecret: '', capiToken: '' });
    expect(formPatch(stream, { ...formOf(stream), postbackUrl: ' https://trk.example.uz/pb ', postbackSecret: ' kalit-sozi ' }))
      .toEqual({ postbackUrl: 'https://trk.example.uz/pb', postbackSecret: 'kalit-sozi' });
    expect(formPatch(configured, { ...formOf(configured), postbackUrl: '' })).toEqual({ postbackUrl: null });
    expect(formPatch(configured, { ...formOf(configured), capiToken: 'EAAG123' })).toEqual({ capiToken: 'EAAG123' });
    expect(formPatch(configured, { ...formOf(configured), postbackSecret: '   ' })).toEqual({});
  });

  it('postback manzili formati: http/https va host; ichki manzilni backend tekshiradi', () => {
    expect(postbackUrlError({ ...formOf(stream), postbackUrl: '' })).toBe(false);
    expect(postbackUrlError({ ...formOf(stream), postbackUrl: 'trk.example.uz/pb' })).toBe(true);
    expect(postbackUrlError({ ...formOf(stream), postbackUrl: 'ftp://trk.example.uz' })).toBe(true);
    expect(postbackUrlError({ ...formOf(stream), postbackUrl: 'http://10.0.0.5/postback' })).toBe(false);
  });
});
