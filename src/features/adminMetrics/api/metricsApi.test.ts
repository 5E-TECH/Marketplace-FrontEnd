import axios from 'axios';
import { http } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { setMockMetricsToday } from '../../../mocks/handlers/metrics';
import { server } from '../../../mocks/node';
import { API, fail, ok } from '../../../mocks/utils';
import { httpClient } from '../../../shared/api/httpClient';
import { isMissing, type MetricsRow } from '../model/metricsTypes';
import { offerRows, topEpc, topSeller } from '../model/rowsView';
import {
  getAffiliateBalances,
  getAffiliateMetrics,
  getOfferRefusals,
  getOfferRegions,
  getPlatformMetrics,
  getStreamMetrics,
  getSupervisorMetrics,
  parsePlatformMetrics,
} from './metricsApi';

/** FE-22: BE-46 javobi o'zgarmay o'qiladi; taklif endpointlari 404 bo'lsa — `MISSING` (sahifa ishlayveradi). */
const TODAY = '2027-01-14';
const as = (role: string) => {
  httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(mockUserByRole(role as never))}`;
};
const statusOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    return axios.isAxiosError(error) ? error.response?.status : 'not-axios';
  }
  return 'ok';
};

afterEach(() => {
  delete httpClient.defaults.headers.common.Authorization;
});

describe('getPlatformMetrics (BE-46)', () => {
  it('bugun: jami va foizlar serverdan, moliya qismi kun kesimida', async () => {
    as('ADMIN');
    setMockMetricsToday(TODAY);
    const metrics = await getPlatformMetrics({ from: TODAY, to: TODAY, groupBy: 'DAY' });
    expect(metrics.totals).toMatchObject({ leads: 193, validLeads: 170, confirmed: 72, delivered: 11, validLeadRate: 88, approveRate: 42, saleRate: 85, epc: 1310 });
    expect(metrics.rows).toHaveLength(1);
    expect(metrics.finance?.totals).toMatchObject({ reconciliationDiff: -4000, withdrawalMedianHours: 5.12, contributionPerSale: null });
  });

  it('davr: kunlar qatori, so‘rov parametrlari serverga ketadi', async () => {
    as('SUPERADMIN');
    setMockMetricsToday(TODAY);
    let seen: URLSearchParams | null = null;
    server.events.on('request:start', ({ request }) => {
      if (request.url.includes('/admin/metrics')) seen = new URL(request.url).searchParams;
    });
    const metrics = await getPlatformMetrics({ from: '2027-01-08', to: TODAY, groupBy: 'DAY' });
    server.events.removeAllListeners();
    expect(seen && Object.fromEntries(seen as URLSearchParams)).toEqual({ from: '2027-01-08', to: TODAY, groupBy: 'DAY' });
    expect(metrics.rows.map((row) => row.key)).toEqual(['2027-01-08', '2027-01-09', '2027-01-10', '2027-01-11', '2027-01-12', '2027-01-13', TODAY]);
    expect(metrics.totals).toMatchObject({ leads: 404, validLeads: 322, confirmed: 151, delivered: 84 });
  });

  it('nazoratchi va 366 kundan uzun davr — rad etiladi', async () => {
    as('SUPERVISOR');
    expect(await statusOf(getPlatformMetrics({ from: TODAY, to: TODAY, groupBy: 'DAY' }))).toBe(403);
    as('ADMIN');
    expect(await statusOf(getPlatformMetrics({ from: '2026-01-01', to: TODAY, groupBy: 'DAY' }))).toBe(400);
  });

  it('kutilmagan javob — xato (jim nol emas)', () => {
    expect(() => parsePlatformMetrics({ leads: { rows: [] } }, { from: TODAY, to: TODAY, groupBy: 'DAY' })).toThrow();
    expect(() => parsePlatformMetrics({ leads: { rows: [{ key: 'x' }], totals: { key: 'T', confirmed: 0, delivered: 0, refused: 0 } } }, { from: TODAY, to: TODAY, groupBy: 'DAY' })).toThrow();
  });
});

describe('sotuvchilar kesimi — taklif filtrlari', () => {
  it('mahsulot filtri serverda qo‘llanadi', async () => {
    as('ADMIN');
    const { metrics, dropped } = await getAffiliateMetrics({ from: '2027-01-08', to: TODAY, productId: '504' });
    expect(dropped).toEqual([]);
    expect(metrics.rows.map((row) => row.key).sort()).toEqual(['U-0105', 'U-0106', 'U-0108', 'U-0109']);
    expect(metrics.totals.leads).toBe(100);
  });

  it('backend filtrni rad etsa (400) — filtrsiz qayta so‘rov va `dropped`', async () => {
    as('ADMIN');
    server.use(http.get(`${API}/admin/metrics`, ({ request }) => {
      const url = new URL(request.url);
      if (url.searchParams.has('affiliateStatus')) return fail(400, 'VALIDATION_ERROR', 'Validation failed', undefined, { details: [{ field: 'affiliateStatus', error: 'property affiliateStatus should not exist' }] });
      return ok({ from: TODAY, to: TODAY, groupBy: 'AFFILIATE', leads: { rows: [], totals: { key: '', confirmed: 0, delivered: 0, refused: 0 } }, finance: null });
    }));
    const { dropped } = await getAffiliateMetrics({ from: TODAY, to: TODAY, affiliateStatus: 'HOLD' });
    expect(dropped).toEqual(['affiliateStatus']);
  });
});

describe('taklif endpointlari', () => {
  it('mock bilan: sahifalar, rad sabablari, viloyatlar, balans', async () => {
    as('ADMIN');
    setMockMetricsToday(TODAY);
    const streams = await getStreamMetrics({ from: '2027-01-08', to: TODAY, affiliateId: 'U-0001' });
    expect(isMissing(streams) ? [] : streams.map((row) => row.code)).toEqual(['k7m2qa', 'p3v9tx', 'w4n8re']);
    const refusals = await getOfferRefusals({ from: '2027-01-08', to: TODAY, productId: '501' });
    expect(refusals).toMatchObject({ validLeads: 204, notTaken: 27, outcomes: { confirmed: 102 } });
    const regions = await getOfferRegions({ from: '2027-01-08', to: TODAY, productId: '501' });
    expect(isMissing(regions) ? 0 : regions.length).toBe(9);
    expect(await getAffiliateBalances()).toMatchObject({ held: 1_277_500, available: 8_752_500, transferDay: TODAY, transferReceivedAt: null });
  });

  it('404 — MISSING, boshqa xato — tashlanadi', async () => {
    as('ADMIN');
    const notFound = () => fail(404, 'NOT_FOUND', 'Cannot GET');
    server.use(
      http.get(`${API}/supervisor/metrics`, notFound),
      http.get(`${API}/admin/metrics/streams`, notFound),
      http.get(`${API}/admin/reports/offers/:id/refusals`, notFound),
      http.get(`${API}/admin/reports/offers/:id/regions`, notFound),
      http.get(`${API}/admin/finance/affiliate-balances`, () => fail(500, 'INTERNAL_ERROR', 'Ichki xato')),
    );
    expect(isMissing(await getSupervisorMetrics({ from: TODAY, to: TODAY, groupBy: 'DAY' }))).toBe(true);
    expect(isMissing(await getStreamMetrics({ from: TODAY, to: TODAY, affiliateId: 'U-0001' }))).toBe(true);
    expect(isMissing(await getOfferRefusals({ from: TODAY, to: TODAY, productId: '501' }))).toBe(true);
    expect(isMissing(await getOfferRegions({ from: TODAY, to: TODAY, productId: '501' }))).toBe(true);
    expect(await statusOf(getAffiliateBalances())).toBe(500);
  });

  it('nazoratchi o‘z ko‘rsatkichlarini oladi (taklif), OFFER kesimi yopiq', async () => {
    as('SUPERVISOR');
    setMockMetricsToday(TODAY);
    const metrics = await getSupervisorMetrics({ from: TODAY, to: TODAY, groupBy: 'OPERATOR' });
    expect(isMissing(metrics) ? null : metrics.totals).toMatchObject({ attempts: 312, confirmed: 72, approveRate: 42 });
    expect(await statusOf(getSupervisorMetrics({ from: TODAY, to: TODAY, groupBy: 'OFFER' }))).toBe(400);
  });

  it('FE-54: nazoratchi qatorlari — jamoa, ism va admin qatori bilan bir xil sonlar', async () => {
    setMockMetricsToday(TODAY);
    const query = { from: '2027-01-08', to: TODAY, groupBy: 'OPERATOR' as const };
    as('ADMIN');
    const admin = await getPlatformMetrics(query);
    as('SUPERVISOR');
    const own = await getSupervisorMetrics(query);
    if (isMissing(own) || isMissing(admin)) throw new Error('kutilmagan MISSING');
    expect(own.team).toEqual({ id: 'T-1', supervisorId: 'U-0004', supervisorName: 'Rustam Qodirov' });
    expect(own.operators?.find((item) => item.id === 'U-1062')).toEqual({ id: 'U-1062', name: 'Temur Komilov' });
    const temur = own.rows.find((row) => row.key === 'U-1062');
    expect(temur?.name).toBe('Temur Komilov');
    // Nazoratchi qatori = admin qatori (hisobot va KPI faylidagi hamma son).
    const numbers = (row: MetricsRow | undefined) => row && {
      attempts: row.attempts, worked: row.worked, confirmed: row.confirmed, delivered: row.delivered, refused: row.refused,
      approveRate: row.approveRate, saleRate: row.saleRate, firstCallMedianMinutes: row.firstCallMedianMinutes,
    };
    expect(own.rows.length).toBeGreaterThan(0);
    for (const row of own.rows) expect(numbers(admin.rows.find((item) => item.key === row.key))).toEqual(numbers(row));
    // Admin va nazoratchidan boshqa rol — 403 (BE-55 `@Roles(SUPERVISOR)`).
    for (const role of ['ADMIN', 'SUPERADMIN', 'OPERATOR_LEAD', 'FINANCE']) {
      as(role);
      expect(await statusOf(getSupervisorMetrics(query))).toBe(403);
    }
  });

  it('FE-54: jamoa yo‘q — `team: null`, qatorlar bo‘sh, jami nol', async () => {
    server.use(http.get(`${API}/supervisor/metrics`, () => ok({
      from: TODAY, to: TODAY, groupBy: 'OPERATOR', finance: null, team: null, operators: [],
      leads: { rows: [], totals: { key: 'TOTAL', attempts: 0, worked: 0, confirmed: 0, delivered: 0, refused: 0, approveRate: null, saleRate: null, firstCallMedianMinutes: null } },
    })));
    as('SUPERVISOR');
    const metrics = await getSupervisorMetrics({ from: TODAY, to: TODAY, groupBy: 'OPERATOR' });
    if (isMissing(metrics)) throw new Error('kutilmagan MISSING');
    expect(metrics.team).toBeNull();
    expect(metrics.operators).toEqual([]);
    expect(metrics.rows).toEqual([]);
    expect(metrics.totals).toMatchObject({ attempts: 0, confirmed: 0, approveRate: null });
  });
});

describe('offer qatorlari', () => {
  it('nom taklif maydonidan yoki katalogdan; statistikasiz offer oxirida', async () => {
    as('ADMIN');
    const metrics = await getPlatformMetrics({ from: '2027-01-08', to: TODAY, groupBy: 'OFFER' });
    const products = new Map([['502', { name: 'Oshxona tarozisi', price: 221_000 }], ['501', { name: 'Katalog nomi', price: 1 }]]);
    const rows = offerRows(metrics.rows, products);
    // Server tartibi saqlanadi, katalogdagi statistikasiz offer — oxirida.
    expect(rows.map((item) => item.name)).toEqual(['Simsiz quloqchinlar', 'Elektr choynak', 'Bolalar termos shishasi', 'Oshxona tarozisi']);
    expect(rows.at(-1)?.row).toBeNull();
    expect(topEpc(rows)?.id).toBe('501');
    expect(topSeller(rows)?.id).toBe('501');
  });
});
