import { beforeEach, describe, expect, it } from 'vitest';
import { resetMockDb } from '../db';
import { resetMockFraud, setMockFraudNow } from './fraud';

/**
 * FE-58 mocki backend BE-83 bilan bir xil (QOIDALAR: mock = backend): kunlik hisob Toshkent 00:40 da kechagi kun uchun,
 * NOT_RATED — lid chegaradan kam (sababsiz), sotilish chegarasi 0 — `salePercent: null`, lid/natija yo'q kun — yozuvsiz,
 * past reyting — QUALITY hodisasi (`affiliate:<id>`), boshqa rol — 403, taklif ro'yxati — qat'iy validatsiya.
 */
const API = 'http://localhost/api/v1';
const NOW = Date.parse('2027-01-14T09:37:00Z');
const DIYOR = 'mock.930000107';
const KAMOLA = 'mock.900102000';
const FIRDAVS = 'mock.900104000';
const ADMIN = 'mock.900000007';

interface Day { day: string; from: string; to: string; leads: number; quality: string; lowReasons: string[]; rules: { salePercent: number | null }; computedAt: string }
interface Body { data?: Record<string, unknown> & { rating?: Day | null; ratingHistory?: Day[]; items?: Array<Record<string, unknown>> }; message?: unknown }

async function call(path: string, token: string, cookie = '') {
  const response = await globalThis.fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}`, ...(cookie ? { cookie } : {}) } });
  return { status: response.status, json: (await response.json()) as Body };
}

const ratingIncidents = (items: Array<Record<string, unknown>> = []) =>
  items.filter((item) => (item.evidence as Record<string, unknown> | null)?.source === 'AFFILIATE_DAILY_RATING');

describe('sellerRating mock = backend BE-83', () => {
  beforeEach(() => {
    resetMockDb();
    resetMockFraud(NOW);
  });

  it('GET /affiliate/quality: oxirgi kun — kecha (00:42 da yozilgan), 30 qator yangisi oldin, sotilish chegarasi null', async () => {
    const { status, json } = await call('/affiliate/quality', DIYOR);
    expect(status).toBe(200);
    const rating = json.data?.rating as Day;
    expect(rating).toMatchObject({ day: '2027-01-13', quality: 'LOW', lowReasons: ['VALID'], computedAt: '2027-01-13T19:42:00.000Z' });
    // Davr — [kun − 6, kun + 1) Toshkent yarim tuni.
    expect(rating).toMatchObject({ from: '2027-01-06T19:00:00.000Z', to: '2027-01-13T19:00:00.000Z' });
    expect(rating.rules.salePercent).toBeNull();
    expect((json.data?.rules as { salePercent: number | null }).salePercent).toBeNull();
    const history = json.data?.ratingHistory ?? [];
    expect(history).toHaveLength(30);
    expect(history[0]).toEqual(rating);
    expect(history.map((item) => item.day)).toEqual([...history.map((item) => item.day)].sort().reverse());
  });

  it('lid kam — NOT_RATED sababsiz; lid ham natija ham yo‘q kun — yozuv yo‘q', async () => {
    const few = (await call('/affiliate/quality', KAMOLA)).json.data?.rating as Day;
    expect(few).toMatchObject({ quality: 'NOT_RATED', lowReasons: [] });
    expect(few.leads).toBeLessThan(50);
    const days = ((await call('/affiliate/quality', FIRDAVS)).json.data?.ratingHistory ?? []).map((item) => item.day);
    expect(days).toContain('2027-01-06');
    expect(days).not.toContain('2027-01-03');
    expect(days).toContain('2026-12-30');
  });

  it('kunlik hisob: 00:40 gacha — oldingi kun, 00:42 dan keyin — yangi kun; past kunda QUALITY hodisasi (dalil — oxirgi past kun)', async () => {
    setMockFraudNow(Date.parse('2027-01-14T19:30:00Z'));
    expect(((await call('/affiliate/quality', DIYOR)).json.data?.rating as Day).day).toBe('2027-01-13');
    setMockFraudNow(Date.parse('2027-01-14T19:50:00Z'));
    const rating = (await call('/affiliate/quality', DIYOR)).json.data?.rating as Day;
    expect(rating).toMatchObject({ day: '2027-01-14', quality: 'LOW' });
    const incidents = ratingIncidents((await call('/admin/fraud/incidents?page=1&limit=100&rule=QUALITY', ADMIN)).json.data?.items);
    const own = incidents.filter((item) => item.affiliateId === 'U-0107');
    expect(own).toHaveLength(1);
    expect(own[0]).toMatchObject({ status: 'OPEN', proposedAction: 'WARN', streamId: null });
    expect(own[0].evidence).toMatchObject({ day: '2027-01-14', leads: rating.leads, lowReasons: rating.lowReasons });
  });

  it('rollar va eski backend: admin — 403; `legacy` — reyting maydonlarisiz; taklif ro‘yxati — qat’iy 400', async () => {
    expect((await call('/affiliate/quality', ADMIN)).status).toBe(403);
    expect((await call('/admin/seller-ratings', DIYOR)).status).toBe(403);
    const legacy = (await call('/affiliate/quality', DIYOR, 'mockSellerRating=legacy')).json.data ?? {};
    expect('rating' in legacy).toBe(false);
    expect('salePercent' in (legacy.rules as object)).toBe(false);
    const missing = await call('/admin/seller-ratings', ADMIN, 'mockSellerRating=missing');
    expect(missing).toMatchObject({ status: 404, json: { message: 'Cannot GET /api/v1/admin/seller-ratings' } });
    const bad = await call('/admin/seller-ratings?level=LOW&quality=BAD&limit=0', ADMIN);
    expect(bad.status).toBe(400);
    expect(bad.json.message).toEqual(['property level should not exist', 'quality must be one of the following values: NOT_RATED, OK, LOW', 'limit must not be less than 1']);
    const list = await call('/admin/seller-ratings?quality=LOW&page=1&limit=100', ADMIN);
    expect(list.json.data).toMatchObject({ day: '2027-01-13', latest: '2027-01-13' });
    expect((list.json.data?.items ?? []).every((item) => item.quality === 'LOW')).toBe(true);
  });
});
