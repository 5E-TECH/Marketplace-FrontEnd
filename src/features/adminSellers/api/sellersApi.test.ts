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
  getStreams,
  holdSellerFee,
  pauseStream,
  resumeStream,
  SellerNotFoundError,
  warnSeller,
} from './sellersApi';

/** FE-35: taklif endpointlari (mock) va server bermaganda (404) mavjud endpointlardan yig'ish — sonlar bir manbadan. */
const as = (role: string) => {
  httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(mockUserByRole(role as never))}`;
};

const to = tashkentDate(Date.now());
const from = addDays(to, -6);
const query = { from, to, sort: 'leads' as const, page: 1, limit: 25 };
const notFound = () => HttpResponse.json({ statusCode: 404, message: 'Cannot GET', errorCode: 'NOT_FOUND' }, { status: 404 });

const statusOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    return axios.isAxiosError(error) ? error.response?.status : error instanceof SellerNotFoundError ? 'not-found' : 'other';
  }
  return 'ok';
};

afterEach(() => {
  delete httpClient.defaults.headers.common.Authorization;
});

describe('sotuvchilar ro‘yxati', () => {
  it('server (taklif): statistika «Hisobot: sotuvchi» (BE-46) bilan bir xil, sanoq filtrlarsiz', async () => {
    as('ADMIN');
    const page = await getSellersPage(query);
    expect(page.source).toBe('server');
    expect(page.counts.ALL).toBe(page.total);
    const metrics = await getAffiliateMetrics({ from, to });
    const report = statsFromMetrics(metrics.metrics.rows.find((row) => String(row.key) === 'U-0001'));
    expect(page.items.find((row) => row.id === 'U-0001')?.stats).toEqual(report);
    const blocked = await getSellersPage({ ...query, status: 'BLOCKED' });
    expect(blocked.items.every((row) => row.status === 'BLOCKED')).toBe(true);
    expect(blocked.counts).toEqual(page.counts);
  });

  it('server 404 bersa — hisoblar, BE-46, JShShIR va choralardan yig‘iladi: sonlar bir xil, balans yo‘q', async () => {
    as('ADMIN');
    const fromServer = await getSellersPage(query);
    server.use(http.get('*/api/v1/admin/sellers', notFound));
    const composed = await getSellersPage(query);
    expect(composed.source).toBe('composed');
    expect(composed.counts).toEqual(fromServer.counts);
    expect(composed.total).toBe(fromServer.total);
    const pick = (rows: typeof composed.items) => rows.find((row) => row.id === 'U-0001');
    expect(pick(composed.items)?.stats).toEqual(pick(fromServer.items)?.stats);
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

describe('sotuvchi kartasi', () => {
  it('server 404 (endpoint yo‘q) — karta yig‘iladi: «Mavjud» JShShIR arizasidagi BE-22 qiymati, ushlab turilgan — yo‘q', async () => {
    as('ADMIN');
    server.use(http.get('*/api/v1/admin/sellers/:id', notFound));
    const profile = await getSellerProfile('U-0001');
    expect(profile.source).toBe('composed');
    const entry = (await getSellerDirectory()).get('U-0001');
    const detail = entry ? await getSelfEmployed(entry.applicationId) : null;
    expect(profile.balance.available).toBe(detail?.available ?? null);
    expect(profile.balance.hold).toBeNull();
    expect(await statusOf(getSellerProfile('U-0003'))).toBe('not-found');
  });

  it('server: sotuvchi yo‘q — SELLER_NOT_FOUND, qayta yig‘ilmaydi', async () => {
    as('ADMIN');
    expect(await statusOf(getSellerProfile('U-9999'))).toBe('not-found');
  });
});

describe('jazo zinasi va sahifalar', () => {
  it('ogohlantirish (mavjud API: hodisa + WARN) — holat «Ogohlantirilgan»', async () => {
    as('ADMIN');
    await warnSeller({ id: 'U-0001', rule: 'QUALITY', reason: 'Yaroqli lid 55%' });
    expect((await getSellerProfile('U-0001')).status).toBe('WARNING');
    expect(await statusOf(warnSeller({ id: 'U-0001', rule: 'QUALITY', reason: 'yana' }))).toBe('ok');
  });

  it('haqni ushlash: sababsiz — 400, bloklanganga — 409', async () => {
    as('ADMIN');
    expect(await statusOf(holdSellerFee({ id: 'U-0001', rule: 'QUALITY', days: 14, reason: ' ' }))).toBe(400);
    expect(await statusOf(holdSellerFee({ id: 'U-0001', rule: 'QUALITY', days: 31, reason: 'x' }))).toBe(400);
    expect(await statusOf(holdSellerFee({ id: 'U-0110', rule: 'QUALITY', days: 14, reason: 'x' }))).toBe(409);
    await holdSellerFee({ id: 'U-0001', rule: 'QUALITY', days: 14, reason: 'Sifat' });
    expect((await getSellerProfile('U-0001')).status).toBe('HOLD');
  });

  it('sahifa: sababsiz to‘xtatish — 400; to‘xtatish — «To‘xtatilgan»; sotuvchi bloklansa yoqib bo‘lmaydi (409)', async () => {
    as('ADMIN');
    const streams = await getStreams({ from, to, affiliateId: 'U-0001', page: 1, limit: 25 });
    if (isMissing(streams)) throw new Error('sahifalar kutilgan');
    const first = streams.items[0];
    expect(await statusOf(pauseStream({ id: first.id, reason: '' }))).toBe(400);
    const paused = await pauseStream({ id: first.id, reason: 'Sifatsiz trafik' });
    expect(paused).toMatchObject({ status: 'STOPPED', stop: { kind: 'ADMIN', reason: 'Sifatsiz trafik' } });
    await blockUser({ id: 'U-0001', reason: 'Aldovli reklama' });
    const after = await getStreams({ from, to, affiliateId: 'U-0001', page: 1, limit: 25 });
    if (isMissing(after)) throw new Error('sahifalar kutilgan');
    expect(after.items.every((item) => item.status === 'STOPPED')).toBe(true);
    expect(after.items.find((item) => item.id === first.id)?.stop?.kind).toBe('ADMIN');
    expect(await statusOf(resumeStream({ id: first.id, reason: 'Tuzatildi' }))).toBe(409);
  });

  it('sahifalar ro‘yxati server bermasa — MISSING (soxta son yo‘q)', async () => {
    as('ADMIN');
    server.use(http.get('*/api/v1/admin/streams', notFound));
    expect(isMissing(await getStreams({ from, to, page: 1, limit: 25 }))).toBe(true);
  });
});
