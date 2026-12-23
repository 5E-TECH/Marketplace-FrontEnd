import { beforeEach, describe, expect, it } from 'vitest';
import { db, resetMockDb } from '../db';
import { deliverMockRepeatOrder, mockRepeatGrantedCustomer, releaseMockRepeatShares, setMockRepeatSharePercent } from './repeatPurchase';

/**
 * FE-83 mocki backend bilan bir xil (QOIDALAR: mock = backend): BE-110 `GET /affiliate/stats/repeat-share` (faqat
 * AFFILIATE, sotuvchi tokendan, sana xatolari backend matni bilan), BE-108 rozilik (ADMIN/SUPERADMIN, telefon formati,
 * takror bekor qilish o'zgarishsiz), BE-109 taklifi — qat'iy (notanish maydon 400, rol 403, eski token 409).
 */
const API = 'http://localhost/api/v1';
const JASUR = 'mock.900000001';
const SEVARA = 'mock.900000010';
const ADMIN = 'mock.900000007';
const SUPER = 'mock.900000008';

interface Body { data?: Record<string, unknown>; message?: unknown; errorCode?: string; details?: Array<{ field: string }> }

async function call(method: string, path: string, token: string, body?: unknown, cookie = '') {
  const response = await globalThis.fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, json: (await response.json()) as Body };
}

const product = () => db.adminProducts.find((item) => item.status === 'ACTIVE' && item.cpaEnabled && item.approvedPrice);

describe('repeatPurchase mock = backend (BE-110, BE-108, BE-109 taklifi)', () => {
  beforeEach(() => resetMockDb());

  it('BE-110 stats: sukut — nol, foiz null; yetkazilgan takroriy buyurtma — HOLD, joriy foizda; faqat o‘z ulushi', async () => {
    expect((await call('GET', '/affiliate/stats/repeat-share', JASUR)).json.data).toEqual({ orders: 0, total: 0, hold: 0, available: 0, reversed: 0, lastSharePercent: null });
    setMockRepeatSharePercent(2);
    const record = deliverMockRepeatOrder({ affiliateId: 'U-0001' });
    expect(record).toMatchObject({ state: 'HOLD', sharePercent: 2 });
    const stats = (await call('GET', '/affiliate/stats/repeat-share', JASUR)).json.data;
    expect(stats).toEqual({ orders: 1, total: record?.amount, hold: record?.amount, available: 0, reversed: 0, lastSharePercent: 2 });
    releaseMockRepeatShares('U-0001');
    expect((await call('GET', '/affiliate/stats/repeat-share', JASUR)).json.data).toMatchObject({ hold: 0, available: record?.amount });
    // Sevara Jasurning ulushini ko'rmaydi.
    expect((await call('GET', '/affiliate/stats/repeat-share', SEVARA)).json.data).toMatchObject({ orders: 0, total: 0 });
  });

  it('BE-110 xatolari: noto‘g‘ri sana, from > to, notanish parametr (affiliateId ham), admin — 403', async () => {
    const shape = await call('GET', '/affiliate/stats/repeat-share?from=2026-1-1', JASUR);
    expect(shape).toMatchObject({ status: 400, json: { message: ['from: YYYY-MM-DD sana kerak'] } });
    expect((await call('GET', '/affiliate/stats/repeat-share?from=2026-02-30', JASUR)).json.message).toBe('from: YYYY-MM-DD sana kerak');
    expect((await call('GET', '/affiliate/stats/repeat-share?from=2026-12-10&to=2026-12-01', JASUR)).json.message).toBe('from to dan katta bo‘lmasin');
    const foreign = await call('GET', '/affiliate/stats/repeat-share?affiliateId=U-0010', JASUR);
    expect(foreign).toMatchObject({ status: 400, json: { message: ['property affiliateId should not exist'] } });
    expect((await call('GET', '/affiliate/stats/repeat-share', ADMIN)).status).toBe(403);
  });

  it('history cookie: davr bo‘yicha, uch holat; yozuvlar ro‘yxati statistikaga teng; records-missing — 404 «Cannot GET»', async () => {
    const cookie = 'mockRepeatPurchase=history';
    const stats = (await call('GET', '/affiliate/stats/repeat-share', JASUR, undefined, cookie)).json.data as Record<string, number>;
    const page = (await call('GET', '/affiliate/stats/repeat-share/orders?limit=100', JASUR, undefined, cookie)).json.data as { items: Array<{ amount: number; state: string }>; total: number };
    expect(page.total).toBe(stats.orders);
    expect(page.items.reduce((sum, item) => sum + item.amount, 0)).toBe(stats.total);
    expect(page.items.filter((item) => item.state === 'REVERSED').reduce((sum, item) => sum + item.amount, 0)).toBe(stats.reversed);
    expect(page.items[0]).not.toHaveProperty('affiliateId');
    const missing = await call('GET', '/affiliate/stats/repeat-share/orders', JASUR, undefined, 'mockRepeatPurchase=records-missing');
    expect(missing).toMatchObject({ status: 404, json: { message: 'Cannot GET /api/v1/affiliate/stats/repeat-share/orders' } });
  });

  it('BE-108: telefon formati, yozuvsiz raqam — status null, bekor qilish — REVOKED + tarix, takror — o‘zgarishsiz, sotuvchi — 403', async () => {
    expect((await call('GET', '/admin/marketing-consents?phone=901234567', ADMIN)).json.message).toEqual(["phone +998XXXXXXXXX formatida bo'lishi kerak"]);
    expect((await call('GET', '/admin/marketing-consents?phone=%2B998901234567', ADMIN)).json.data).toMatchObject({ status: null, history: [] });
    expect((await call('GET', '/admin/marketing-consents?phone=%2B998935551122', SUPER)).json.data).toMatchObject({ status: 'GRANTED', source: 'LANDING' });
    const revoked = await call('POST', '/admin/marketing-consents/revoke', ADMIN, { phone: '+998935551122', note: 'Mijoz so‘radi' });
    expect(revoked.json.data).toMatchObject({ status: 'REVOKED', history: [{ status: 'REVOKED', source: 'ADMIN', note: 'Mijoz so‘radi' }, { status: 'GRANTED' }] });
    const again = await call('POST', '/admin/marketing-consents/revoke', ADMIN, { phone: '+998935551122' });
    expect((again.json.data?.history as unknown[]).length).toBe(2);
    expect((await call('POST', '/admin/marketing-consents/revoke', ADMIN, { phone: '+998935551122', reason: 'x' })).json.message).toEqual(['property reason should not exist']);
    expect((await call('GET', '/admin/marketing-consents?phone=%2B998935551122', JASUR)).status).toBe(403);
  });

  it('BE-109 taklifi: rozilik filtri majburiy — bekor qilingan mijoz chiqariladi; eski namuna tokeni — 409; yaratish → SCHEDULED; bekor qilish', async () => {
    const item = product();
    expect(item).toBeTruthy();
    const input = { productId: item?.id, segment: { source: 'SAME_PRODUCT' }, channels: ['SMS'], offerTtlHours: 72 };
    const first = (await call('POST', '/admin/repeat-campaigns/preview', ADMIN, input)).json.data as { recipients: number; candidates: number; excluded: { noConsent: number; revoked: number; noChannel: number }; previewToken: string; offer: { sharePercent: number } };
    expect(first.candidates).toBe(first.recipients + first.excluded.noConsent + first.excluded.revoked + first.excluded.noChannel);
    expect(first.offer.sharePercent).toBe(3);
    const phone = mockRepeatGrantedCustomer(item?.id ?? '');
    expect(phone).toBeTruthy();
    await call('POST', '/admin/marketing-consents/revoke', ADMIN, { phone });
    const second = (await call('POST', '/admin/repeat-campaigns/preview', ADMIN, input)).json.data as typeof first;
    expect(second.recipients).toBe(first.recipients - 1);
    expect(second.excluded.revoked).toBe(first.excluded.revoked + 1);
    const stale = await call('POST', '/admin/repeat-campaigns', ADMIN, { ...input, name: 'Sinov', previewToken: first.previewToken });
    expect(stale).toMatchObject({ status: 409, json: { errorCode: 'PREVIEW_STALE' } });
    const created = await call('POST', '/admin/repeat-campaigns', ADMIN, { ...input, name: 'Sinov', previewToken: second.previewToken });
    expect(created.status).toBe(201);
    expect(created.json.data).toMatchObject({ status: 'SCHEDULED', results: { recipients: second.recipients, excludedNoConsent: second.excluded.noConsent + second.excluded.revoked } });
    const id = String(created.json.data?.id);
    expect((await call('POST', `/admin/repeat-campaigns/${id}/cancel`, ADMIN)).json.data).toMatchObject({ status: 'CANCELLED' });
    expect((await call('POST', `/admin/repeat-campaigns/${id}/cancel`, ADMIN)).json.errorCode).toBe('CAMPAIGN_NOT_SCHEDULED');
    expect((await call('GET', '/admin/repeat-campaigns/999', ADMIN)).json.message).toBe('Kampaniya topilmadi');
  });

  it('BE-109 taklifi: qat‘iy validatsiya, Telegram ulanmagan, ulush 0 — NO_OFFER, sozlama faqat SUPERADMIN; campaigns-missing — 404', async () => {
    const item = product();
    const input = { productId: item?.id, segment: { source: 'SAME_PRODUCT' }, channels: ['SMS'], offerTtlHours: 72 };
    expect((await call('POST', '/admin/repeat-campaigns/preview', ADMIN, { ...input, consent: false })).json.message).toEqual(['property consent should not exist']);
    expect((await call('POST', '/admin/repeat-campaigns/preview', ADMIN, { ...input, offerTtlHours: 12 })).status).toBe(400);
    expect((await call('POST', '/admin/repeat-campaigns/preview', ADMIN, { ...input, channels: ['TELEGRAM'] })).json.errorCode).toBe('CHANNEL_UNAVAILABLE');
    expect((await call('POST', '/admin/repeat-campaigns/preview', JASUR, input)).status).toBe(403);
    expect((await call('PATCH', '/admin/repeat-campaigns/settings', ADMIN, { sharePercent: 2 })).status).toBe(403);
    expect((await call('PATCH', '/admin/repeat-campaigns/settings', SUPER, { sharePercent: 2.005 })).status).toBe(400);
    expect((await call('PATCH', '/admin/repeat-campaigns/settings', SUPER, { sharePercent: 2.07 })).json.data).toMatchObject({ sharePercent: 2.07, updatedBy: { name: 'Akmal Sobirov' } });
    expect((await call('PATCH', '/admin/repeat-campaigns/settings', SUPER, { sharePercent: 0 })).status).toBe(200);
    const preview = (await call('POST', '/admin/repeat-campaigns/preview', ADMIN, input)).json.data as { offer: unknown; previewToken: string };
    expect(preview.offer).toBeNull();
    expect((await call('POST', '/admin/repeat-campaigns', ADMIN, { ...input, name: 'Sinov', previewToken: preview.previewToken })).json.errorCode).toBe('NO_OFFER');
    const missing = await call('GET', '/admin/repeat-campaigns', ADMIN, undefined, 'mockRepeatPurchase=campaigns-missing');
    expect(missing).toMatchObject({ status: 404, json: { message: 'Cannot GET /api/v1/admin/repeat-campaigns' } });
  });
});
