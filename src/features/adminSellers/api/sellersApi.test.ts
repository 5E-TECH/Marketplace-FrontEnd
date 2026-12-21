import axios from 'axios';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { server } from '../../../mocks/node';
import { httpClient } from '../../../shared/api/httpClient';
import { addDays, tashkentDate } from '../../../shared/lib/tashkentTime';
import { isMissing } from '../../adminMetrics/model/metricsTypes';
import { getAffiliateMetrics } from '../../adminMetrics/api/metricsApi';
import { getSelfEmployed, getSellerDirectory } from '../../selfEmployedReview/api/selfEmployedApi';
import { blockUser } from '../../staff/api/staffApi';
import { statsFromMetrics } from '../lib/sellerRules';
import {
  getSellerProfile,
  getSellersPage,
  getStreamCounts,
  getStreams,
  holdSellerFee,
  resumeStream,
  SellerNotFoundError,
  stopStream,
  warnSeller,
} from './sellersApi';

/** FE-35: BE-55 (mock = backend b0e9ab7) va eski backendda (yo'l yo'q, 404 «Cannot GET») yig'ish — sonlar bir manbadan. */
const as = (role: string) => {
  httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(mockUserByRole(role as never))}`;
};

const to = tashkentDate(Date.now());
const from = addDays(to, -6);
const query = { from, to, sort: 'leads' as const, page: 1, limit: 25 };
const routeMissing = ({ request }: { request: Request }) =>
  HttpResponse.json({ statusCode: 404, message: `Cannot GET ${new URL(request.url).pathname}`, errorCode: 'NOT_FOUND' }, { status: 404 });

const statusOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    return axios.isAxiosError(error) ? error.response?.status : error instanceof SellerNotFoundError ? 'not-found' : 'other';
  }
  return 'ok';
};
const errorOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    return axios.isAxiosError(error) ? error.response?.data as Record<string, unknown> : null;
  }
  return null;
};

/** Davr ko'rsatkichlari (BE-46 bilan bir manba): daromad va EPC ro'yxatda yo'q — solishtirilmaydi. */
const SKIP = new Set(['income', 'epc', 'inTransit', 'inReview']);
const funnel = (stats: object | null | undefined) => (stats ? Object.fromEntries(Object.entries(stats).filter(([key]) => !SKIP.has(key))) : stats);

afterEach(() => {
  delete httpClient.defaults.headers.common.Authorization;
});

describe('sotuvchilar ro‘yxati (BE-55)', () => {
  it('statistika «Hisobot: sotuvchi» (BE-46) bilan bir xil; holat sonlari — filtrlarsiz; telefon faqat oxirgi 4 raqam', async () => {
    as('ADMIN');
    const page = await getSellersPage(query);
    expect(page.source).toBe('server');
    expect(page.counts?.ALL).toBe(page.total);
    const metrics = await getAffiliateMetrics({ from, to });
    const report = statsFromMetrics(metrics.metrics.rows.find((row) => String(row.key) === 'U-0001'));
    expect(funnel(page.items.find((row) => row.id === 'U-0001')?.stats)).toEqual(funnel(report));
    expect(page.items.every((row) => /^\*{4}\d{4}$/.test(row.phone))).toBe(true);
    const blocked = await getSellersPage({ ...query, status: 'BLOCKED' });
    expect(blocked.items.every((row) => row.status === 'BLOCKED')).toBe(true);
    expect(blocked.counts).toEqual(page.counts);
  });

  it('backend qabul qilmaydigan parametr yuborilmaydi: saralash va JShShIR filtri — brauzerda (100 tagacha)', async () => {
    as('ADMIN');
    const urls: string[] = [];
    server.events.on('request:start', ({ request }) => { if (request.url.includes('/admin/sellers')) urls.push(request.url); });
    const page = await getSellersPage({ ...query, selfEmployed: 'VERIFIED', sort: 'balance' });
    server.events.removeAllListeners();
    expect(urls.length).toBeGreaterThan(0);
    expect(urls.every((url) => !/[?&](sort|selfEmployed)=/.test(url))).toBe(true);
    expect(page.items.every((row) => row.selfEmployed?.status === 'VERIFIED')).toBe(true);
    const balances = page.items.map((row) => row.balance?.available ?? 0);
    expect(balances).toEqual([...balances].sort((a, b) => b - a));
    expect(page.unapplied).toEqual([]);
  });

  it('server: ortiqcha parametr — 400 «property … should not exist»; davr 92 kundan oshmasin', async () => {
    as('ADMIN');
    const extra = await errorOf(httpClient.get('/admin/sellers', { params: { sort: 'leads' } }));
    expect(extra).toMatchObject({ statusCode: 400, errorCode: 'VALIDATION_ERROR', message: ['property sort should not exist'] });
    const long = await errorOf(httpClient.get('/admin/sellers', { params: { from: addDays(to, -92), to } }));
    expect(long).toMatchObject({ message: 'Davr 92 kundan oshmasin', details: [{ field: 'to', error: 'Davr 92 kundan oshmasin' }] });
    const half = await errorOf(httpClient.get('/admin/sellers', { params: { from } }));
    expect(half).toMatchObject({ message: 'from va to birga beriladi', details: [{ field: 'to' }] });
  });

  it('server yo‘lni bilmasa (eski backend) — hisoblar, BE-46, JShShIR va choralardan yig‘iladi: sonlar bir xil, balans yo‘q', async () => {
    as('ADMIN');
    const fromServer = await getSellersPage(query);
    server.use(http.get('*/api/v1/admin/sellers', routeMissing));
    const composed = await getSellersPage(query);
    expect(composed.source).toBe('composed');
    expect(composed.counts).toEqual(fromServer.counts);
    expect(composed.total).toBe(fromServer.total);
    const pick = (rows: typeof composed.items) => rows.find((row) => row.id === 'U-0001');
    expect(funnel(pick(composed.items)?.stats)).toEqual(funnel(pick(fromServer.items)?.stats));
    expect(pick(composed.items)?.selfEmployed?.status).toBe(pick(fromServer.items)?.selfEmployed?.status);
    expect(pick(composed.items)?.balance).toBeNull();
    const found = await getSellersPage({ ...query, search: 'Jasur' });
    expect(found.items.map((row) => row.id)).toContain('U-0001');
  });

  it('sotuvchi bo‘lmagan rol — 403', async () => {
    as('OPERATOR_LEAD');
    expect(await statusOf(getSellersPage(query))).toBe(403);
  });
});

describe('sotuvchi kartasi (BE-55)', () => {
  it('karta: balans sotuvchi kabinetidagi shaklda, sahifalar kartaning o‘zida, telefon niqoblangan', async () => {
    as('ADMIN');
    const profile = await getSellerProfile('U-0001');
    expect(profile.source).toBe('server');
    expect(profile.phone).toMatch(/^\*{4}\d{4}$/);
    expect(profile.streams?.map((item) => item.code)).toEqual(expect.arrayContaining(['k7m2qa', 'p3v9tx']));
    expect(profile.streamsTotal).toBe(profile.streams?.length);
    expect(profile.balance.hold).toBe(302_500);
    expect(profile.payoutCard).toBeUndefined();
  });

  it('server yo‘lni bilmasa — karta yig‘iladi: «Mavjud» JShShIR arizasidagi BE-22 qiymati, ushlab turilgan — yo‘q', async () => {
    as('ADMIN');
    server.use(http.get('*/api/v1/admin/sellers/:id', routeMissing));
    const profile = await getSellerProfile('U-0001');
    expect(profile.source).toBe('composed');
    const entry = (await getSellerDirectory()).get('U-0001');
    const detail = entry ? await getSelfEmployed(entry.applicationId) : null;
    expect(profile.balance.available).toBe(detail?.available ?? null);
    expect(profile.balance.hold).toBeNull();
    expect(await statusOf(getSellerProfile('U-0003'))).toBe('not-found');
  });

  it('sotuvchi yo‘q — 404 «Sotuvchi topilmadi», qayta yig‘ilmaydi', async () => {
    as('ADMIN');
    expect(await statusOf(getSellerProfile('U-9999'))).toBe('not-found');
  });
});

describe('jazo zinasi va sahifalar (BE-55)', () => {
  it('ogohlantirish (mavjud API: hodisa + WARN) — holat «Ogohlantirilgan»', async () => {
    as('ADMIN');
    await warnSeller({ id: 'U-0001', rule: 'QUALITY', reason: 'Yaroqli lid 55%' });
    expect((await getSellerProfile('U-0001')).status).toBe('WARNING');
    expect(await statusOf(warnSeller({ id: 'U-0001', rule: 'QUALITY', reason: 'yana' }))).toBe('ok');
  });

  it('haqni ushlash (taklif): sababsiz — 400, bloklanganga — 409', async () => {
    as('ADMIN');
    expect(await statusOf(holdSellerFee({ id: 'U-0001', rule: 'QUALITY', days: 14, reason: ' ' }))).toBe(400);
    expect(await statusOf(holdSellerFee({ id: 'U-0001', rule: 'QUALITY', days: 31, reason: 'x' }))).toBe(400);
    expect(await statusOf(holdSellerFee({ id: 'U-0110', rule: 'QUALITY', days: 14, reason: 'x' }))).toBe(409);
    await holdSellerFee({ id: 'U-0001', rule: 'QUALITY', days: 14, reason: 'Sifat' });
    expect((await getSellerProfile('U-0001')).status).toBe('HOLD');
  });

  it('to‘xtatish: sababsiz — 400 «reason sabab majburiy»; ikkinchi marta — 409; blokda yoqib bo‘lmaydi (409 AFFILIATE_BLOCKED)', async () => {
    as('ADMIN');
    const streams = await getStreams({ affiliateId: 'U-0001', page: 1, limit: 25 });
    if (isMissing(streams)) throw new Error('sahifalar kutilgan');
    const first = streams.items[0];
    expect(await errorOf(stopStream({ id: first.id, reason: ' ' }))).toMatchObject({ message: ['reason sabab majburiy'] });
    const stopped = await stopStream({ id: first.id, reason: 'Sifatsiz trafik' });
    expect(stopped).toMatchObject({ status: 'STOPPED', stop: { kind: 'ADMIN', reason: 'Sifatsiz trafik' } });
    expect(await errorOf(stopStream({ id: first.id, reason: 'yana' }))).toMatchObject({ errorCode: 'STREAM_ALREADY_STOPPED' });
    await blockUser({ id: 'U-0001', reason: 'Aldovli reklama: kreativda soxta chegirma' });
    const after = await getStreams({ affiliateId: 'U-0001', page: 1, limit: 25 });
    if (isMissing(after)) throw new Error('sahifalar kutilgan');
    expect(after.items.every((item) => item.status === 'STOPPED')).toBe(true);
    expect(after.items.find((item) => item.id === first.id)?.stop?.kind).toBe('ADMIN');
    expect(after.items.find((item) => item.id !== first.id)?.stop).toMatchObject({ kind: 'BLOCK', at: null });
    expect(await errorOf(resumeStream({ id: first.id, reason: 'Tuzatildi' }))).toMatchObject({ errorCode: 'AFFILIATE_BLOCKED' });
  });

  it('bloklash tanasi — faqat `reason`: `rule` yuborilsa 400', async () => {
    as('ADMIN');
    const id = 'U-0105';
    const error = await errorOf(httpClient.post(`/admin/users/${id}/block`, { reason: 'x', rule: 'QUALITY' }));
    expect(error).toMatchObject({ statusCode: 400, message: ['property rule should not exist'] });
  });

  it('firibgarlik qarori bilan to‘xtatilgan sahifa — `overrideFraud` siz 409, bilan — ochiladi', async () => {
    as('ADMIN');
    const list = await getStreams({ code: 'v5d8nq', page: 1, limit: 1 });
    if (isMissing(list)) throw new Error('sahifalar kutilgan');
    const stream = list.items[0];
    expect(stream.stop).toMatchObject({ kind: 'FRAUD' });
    expect(await errorOf(resumeStream({ id: stream.id, reason: 'Tekshirildi' }))).toMatchObject({ errorCode: 'STREAM_FRAUD_STOPPED' });
    expect(await resumeStream({ id: stream.id, reason: 'Tekshirildi', overrideFraud: true })).toMatchObject({ status: 'ACTIVE', stop: null });
  });

  it('sahifalar: davr va qidiruv yuborilmaydi; holat sonlari — har holatga `limit=1`', async () => {
    as('ADMIN');
    const extra = await errorOf(httpClient.get('/admin/streams', { params: { from, to } }));
    expect(extra).toMatchObject({ message: ['property from should not exist', 'property to should not exist'] });
    const counts = await getStreamCounts({});
    if (isMissing(counts)) throw new Error('sonlar kutilgan');
    expect(counts.ACTIVE + counts.STOPPED).toBe(counts.ALL);
  });

  it('sahifalar ro‘yxati server bermasa (eski backend) — MISSING (soxta son yo‘q)', async () => {
    as('ADMIN');
    server.use(http.get('*/api/v1/admin/streams', routeMissing));
    expect(isMissing(await getStreams({ page: 1, limit: 25 }))).toBe(true);
  });
});
