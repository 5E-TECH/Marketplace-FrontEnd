import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '../../../mocks/db';
import { mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { server } from '../../../mocks/node';
import { httpClient } from '../../../shared/api/httpClient';
import { getAffiliateLeads } from '../../affiliate/api/affiliateApi';
import { fetchSellerLeadsForCsv, getSellerLeadDetail, getSellerLeads, parseSellerLead } from './sellerLeadsApi';

const API = '*/api/v1/affiliate/leads';
const SELLER_A = mockUserByRole('AFFILIATE');
const SELLER_B = { phone: '+998900000010' };
const asSeller = (user: { phone: string }) => {
  httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(user)}`;
};
const week = { from: '2027-01-08', to: '2027-01-14' };

// Mock buyurtma bosqichini lid yoshidan oladi — «bugun» qotiriladi (14.01.2027, 14:37 Toshkent); faqat `Date`.
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-01-14T09:37:00Z'));
});
afterAll(() => {
  vi.useRealTimers();
});

/** Brauzer yuborgan so'rovlar (parametrlar bilan) — backendga faqat ruxsat etilganlari ketadi. */
function recordRequests() {
  const urls: URL[] = [];
  server.events.on('request:start', ({ request }) => {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/v1/affiliate/leads')) urls.push(url);
  });
  return urls;
}

describe('parseSellerLead — raqam faqat ****4567, manzil va variant yo‘q', () => {
  it('backend qatori aynan; to‘liq raqam kelib qolsa ham faqat oxirgi 4 raqam; ortiqcha maydonlar olinmaydi', () => {
    const lead = parseSellerLead({
      id: '7001', createdAt: '2027-01-14T09:32:00.000Z', streamCode: 'k7Qm2x', sub1: 'kampaniya-1', sub2: null, sub3: null, sub4: null, sub5: null,
      phoneLast4: '+998 90 123 45 67', status: 'CONFIRMED', orderStatus: 'DELIVERED', commission: 65000, commissionState: 'HOLD',
      name: 'Aziza', addressLine: 'Turkiston ko‘chasi, 27-uy', variant: 'S3',
    });
    expect(lead.phoneLast4).toBe('****4567');
    expect(JSON.stringify(lead)).not.toMatch(/Aziza|Turkiston|S3|998/);
    expect(lead.underReview).toBe(false);
  });

  it('tekshiruvdagi ariza: backend «****» beradi — raqam ham, lid raqami ham ko‘rsatilmaydi; noma’lum holat sahifani buzmaydi', () => {
    const lead = parseSellerLead({ id: '9', createdAt: '2027-01-14T07:31:00Z', streamCode: 'p3v9tx', phoneLast4: '****', status: 'SOMETHING_NEW' });
    expect(lead.underReview).toBe(true);
    expect(lead.phoneLast4).toBe('****');
    expect(lead.status).toBe('NEW');
  });
});

describe('getSellerLeads — backend parametrlari (BE-28) va mahalliy filtrlar', () => {
  afterEach(() => {
    delete httpClient.defaults.headers.common.Authorization;
    server.events.removeAllListeners();
    server.resetHandlers();
  });

  it('filtrsiz: bitta so‘rov — from, to, page, limit (sotuvchi ID si yo‘q); javob mock = backend shakli', async () => {
    asSeller(SELLER_A);
    const urls = recordRequests();
    const page = await getSellerLeads({ ...week, page: 1, limit: 10 });
    expect(urls).toHaveLength(1);
    expect([...urls[0].searchParams.keys()].sort()).toEqual(['from', 'limit', 'page', 'to']);
    expect(page.items).toHaveLength(10);
    expect(page.totalPages).toBe(Math.ceil(page.total / 10));
    expect(page.items.every((lead) => /^\*{4}\d{4}$/.test(lead.phoneLast4) && /^\d+$/.test(lead.id))).toBe(true);
  });

  it('TC2: «Lid holati» — serverda (`status`); «Buyurtma: Yetkazildi» — davrdagi hamma lid 100 tadan, shu yerda saralanadi', async () => {
    asSeller(SELLER_A);
    const urls = recordRequests();
    const confirmed = await getSellerLeads({ ...week, page: 1, limit: 10, status: 'CONFIRMED' });
    expect(urls[0].searchParams.get('status')).toBe('CONFIRMED');
    expect(confirmed.items.every((lead) => lead.status === 'CONFIRMED')).toBe(true);

    urls.length = 0;
    const delivered = await getSellerLeads({ ...week, page: 1, limit: 10, order: 'DELIVERED' });
    expect(delivered.local).toBe(true);
    expect(urls.every((url) => !url.searchParams.has('order') && url.searchParams.get('limit') === '100')).toBe(true);
    expect(delivered.total).toBeGreaterThan(0);
    expect(delivered.items.every((lead) => ['DELIVERED', 'REMITTED', 'SETTLED', 'RETURN_REQUESTED'].includes(lead.orderStatus ?? ''))).toBe(true);
    const all = await getAffiliateLeads({ ...week, page: 1, limit: 100 });
    expect(delivered.total).toBe(all.items.filter((lead) => ['DELIVERED', 'REMITTED', 'SETTLED', 'RETURN_REQUESTED'].includes(lead.orderStatus ?? '')).length);
  });

  it('mock backenddagidek rad etadi: noma’lum parametr, limit > 100, noto‘g‘ri holat — 400 VALIDATION_ERROR', async () => {
    asSeller(SELLER_A);
    const call = (params: Record<string, string | number>) => httpClient.get('/affiliate/leads', { params: { ...week, ...params } });
    await expect(call({ affiliateId: 1 })).rejects.toMatchObject({ response: { status: 400, data: { errorCode: 'VALIDATION_ERROR', message: ['property affiliateId should not exist'], details: [{ field: 'affiliateId', error: 'property affiliateId should not exist' }] } } });
    await expect(call({ limit: 101 })).rejects.toMatchObject({ response: { status: 400, data: { message: ['limit must not be greater than 100'] } } });
    await expect(call({ status: 'DELIVERED' })).rejects.toMatchObject({ response: { status: 400, data: { details: [{ field: 'status' }] } } });
    await expect(call({ from: '2027-01-14', to: '2027-01-08' })).rejects.toMatchObject({ response: { status: 400, data: { message: 'from to dan katta' } } });
  });

  it('TC4: A va B sotuvchi bir-birining lidini ko‘rmaydi; B ning so‘rovida A sahifasi — bo‘sh ro‘yxat', async () => {
    asSeller(SELLER_A);
    const a = await getAffiliateLeads({ ...week, page: 1, limit: 100 });
    asSeller(SELLER_B);
    const b = await getAffiliateLeads({ ...week, page: 1, limit: 100 });
    const ids = new Set(a.items.map((lead) => lead.id));
    expect(b.items.length).toBeGreaterThan(0);
    expect(b.items.filter((lead) => ids.has(lead.id))).toEqual([]);
    const aCodes = new Set(db.streams.map((stream) => stream.code));
    expect(b.items.filter((lead) => aCodes.has(lead.streamCode))).toEqual([]);
    const foreign = await getAffiliateLeads({ ...week, page: 1, limit: 100, streamId: db.streams[0].id });
    expect(foreign).toMatchObject({ items: [], total: 0, totalPages: 0 });
  });

  it('CSV manbasi: backend qatorlari aynan, filtr qo‘llangan; manzil va variant maydoni yo‘q', async () => {
    asSeller(SELLER_A);
    const { items } = await fetchSellerLeadsForCsv({ ...week, page: 1, limit: 100, order: 'DELIVERED' });
    expect(items.length).toBeGreaterThan(0);
    for (const row of items) {
      expect(Object.keys(row).sort()).toEqual(['commission', 'commissionState', 'createdAt', 'id', 'orderStatus', 'phoneLast4', 'status', 'streamCode', 'sub1', 'sub2', 'sub3', 'sub4', 'sub5']);
    }
  });
});

describe('getSellerLeadDetail — taklif endpointi, backendda 404', () => {
  afterEach(() => {
    delete httpClient.defaults.headers.common.Authorization;
    server.resetHandlers();
  });

  it('404 — tafsilot ro‘yxat qatoridan; 500 — xato', async () => {
    asSeller(SELLER_A);
    const row = parseSellerLead({ id: '260114101', createdAt: '2027-01-14T07:00:00Z', streamCode: 'k7m2qa', phoneLast4: '****1234', status: 'BOOKED' });
    const detail = await getSellerLeadDetail('260114101', row, '2027-01-14');
    expect(detail).toMatchObject({ fromRow: true, events: [], lead: { id: '260114101' } });
    server.use(http.get(`${API}/:id`, () => HttpResponse.json({ statusCode: 500, message: 'x', errorCode: 'INTERNAL' }, { status: 500 })));
    await expect(getSellerLeadDetail('260114101', row, '2027-01-14')).rejects.toMatchObject({ response: { status: 500 } });
  });

  it('keshda qator yo‘q (telefon havolasi): oxirgi 90 kundan qidiriladi; boshqa sotuvchining lidi — topilmaydi', async () => {
    asSeller(SELLER_A);
    const own = (await getAffiliateLeads({ from: '2027-01-14', to: '2027-01-14', page: 1, limit: 1 })).items[0];
    const found = await getSellerLeadDetail(own.id, null, '2027-01-14');
    expect(found.lead.id).toBe(own.id);
    asSeller(SELLER_B);
    await expect(getSellerLeadDetail(own.id, null, '2027-01-14')).rejects.toMatchObject({ response: { status: 404 } });
  });
});
