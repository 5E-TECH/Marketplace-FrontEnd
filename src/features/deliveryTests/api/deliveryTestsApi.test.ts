import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetMockDb } from '../../../mocks/db';
import { compareMeans, compareProportions } from '../../../mocks/deliveryTestStats';
import { mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { mockActiveStreamIds } from '../../../mocks/handlers/adminSellers';
import { getApiErrorCode, getApiErrorMessage, getApiErrorStatus } from '../../../shared/api/apiError';
import { httpClient } from '../../../shared/api/httpClient';
import { createDeliveryTest, deliveryTestErrorCode, getDeliveryTestReport, getDeliveryTests, stopDeliveryTest } from './deliveryTestsApi';

/**
 * FE-79 (NRX-11): A/B sinovi API si va mock — backend BE-102 (dev 5d1d54a) bilan bir xil: yaratish validatsiyasi
 * (400), davri kesishgan sinov (409 `DELIVERY_TEST_OVERLAP`), to'xtatish (409 `DELIVERY_TEST_CLOSED`), sahifalar
 * bo'linishi (TC4) va statistika (backend `delivery-test-stats.spec.ts` dagi TC2 sonlari).
 */
const as = (role: Parameters<typeof mockUserByRole>[0]) => {
  httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(mockUserByRole(role))}`;
};

async function rejected(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('So‘rov rad etilishi kerak edi');
}

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

describe('FE-79: A/B sinovi + MSW', () => {
  beforeEach(() => {
    resetMockDb();
    as('ADMIN');
  });
  afterEach(() => {
    delete httpClient.defaults.headers.common.Authorization;
  });

  it('ro‘yxat yangisi oldin; holat vaqtdan (ishlayapti, tugagan, to‘xtatilgan)', async () => {
    const tests = await getDeliveryTests();
    expect(tests.map((test) => [test.id, test.state])).toEqual([['3', 'RUNNING'], ['2', 'FINISHED'], ['1', 'STOPPED']]);
    expect((await getDeliveryTests('503')).map((test) => test.id)).toEqual(['2']);
    const error = await rejected(getDeliveryTests('abc'));
    expect(getApiErrorStatus(error)).toBe(400);
    expect(getApiErrorMessage(error)).toContain('productId noto‘g‘ri');
  });

  it('TC1 + NRX-11: hisobot — backend statistikasi (tasdiq % farqi ishonchli, p ≈ 0,0015)', async () => {
    const report = await getDeliveryTestReport('3');
    const [a, b] = report.arms;
    expect([a.arm, a.mode, a.leads, a.confirmed, a.confirmRate]).toEqual(['A', 'PARTIAL', 500, 250, 50]);
    expect([b.arm, b.mode, b.leads, b.confirmed, b.confirmRate]).toEqual(['B', 'FREE', 500, 200, 40]);
    expect(a.saleRate).toBe(81.8);
    expect(report.comparison.confirmRate.verdict).toBe('SIGNIFICANT');
    expect(report.comparison.confirmRate.difference).toBeCloseTo(0.1, 10);
    expect(report.comparison.confirmRate.pValue).toBeGreaterThan(0.0014);
    expect(report.comparison.confirmRate.pValue).toBeLessThan(0.0017);
    expect(report.comparison.saleRate.verdict).toBe('INSUFFICIENT');
    expect(report.comparison.platformResultPerLead.verdict).toBe('INSUFFICIENT');
    // Kichik tanlov: hammasi «yetarli emas».
    const small = await getDeliveryTestReport('2');
    expect([small.comparison.confirmRate, small.comparison.saleRate, small.comparison.platformResultPerLead].map((item) => item.verdict)).toEqual(['INSUFFICIENT', 'INSUFFICIENT', 'INSUFFICIENT']);
    // Lidsiz sinov: ulushlar null.
    const empty = await getDeliveryTestReport('1');
    expect(empty.arms.map((arm) => arm.confirmRate)).toEqual([null, null]);
  });

  it('statistika moduli backend TC lari bilan bir xil', () => {
    expect(compareProportions(250, 500, 200, 500).verdict).toBe('SIGNIFICANT');
    expect(compareProportions(5, 10, 4, 10).verdict).toBe('INSUFFICIENT');
    expect(compareProportions(0, 0, 4, 10)).toMatchObject({ difference: null, verdict: 'INSUFFICIENT' });
    expect(compareMeans({ n: 1, sum: 10, sumSquares: 100 }, { n: 5, sum: 50, sumSquares: 600 })).toMatchObject({ difference: null, verdict: 'INSUFFICIENT' });
  });

  it('TC4: yaratish — faol sahifalar ID tartibida A, B, A … (teng bo‘lindi)', async () => {
    const active = mockActiveStreamIds('504').length;
    const created = await createDeliveryTest({ productId: '504', modeA: 'SEPARATE', modeB: 'FREE', startsAt: new Date().toISOString(), endsAt: inDays(14) });
    expect(created).toMatchObject({ id: '4', productId: '504', modeA: 'SEPARATE', modeB: 'FREE', state: 'RUNNING' });
    expect(created.pagesA + created.pagesB).toBe(active);
    expect(created.pagesA - created.pagesB).toBeGreaterThanOrEqual(0);
    expect(created.pagesA - created.pagesB).toBeLessThanOrEqual(1);
    const report = await getDeliveryTestReport(created.id);
    expect(report.balanced).toBe(true);
    expect(report.arms.map((arm) => arm.leads)).toEqual([0, 0]);
  });

  it('yaratish validatsiyasi backend xabarlari bilan', async () => {
    const same = await rejected(createDeliveryTest({ productId: '504', modeA: 'FREE', modeB: 'FREE', startsAt: new Date().toISOString(), endsAt: inDays(5) }));
    expect(getApiErrorStatus(same)).toBe(400);
    expect(getApiErrorMessage(same)).toContain('Ikki rejim har xil bo‘lishi kerak');
    const past = await rejected(createDeliveryTest({ productId: '504', modeA: 'PARTIAL', modeB: 'FREE', startsAt: inDays(-5), endsAt: inDays(-1) }));
    expect(getApiErrorMessage(past)).toContain('endsAt boshlanishdan (va hozirdan) keyin bo‘lishi kerak');
    const overlap = await rejected(createDeliveryTest({ productId: '501', modeA: 'SEPARATE', modeB: 'FREE', startsAt: inDays(1), endsAt: inDays(3) }));
    expect(getApiErrorStatus(overlap)).toBe(409);
    expect(deliveryTestErrorCode(overlap)).toBe('DELIVERY_TEST_OVERLAP');
    expect(getApiErrorMessage(overlap)).toContain('#3');
    const bad = await rejected(httpClient.post('/admin/delivery-tests', { productId: '504', modeA: 'PARTIAL', modeB: 'FREE', startsAt: inDays(0), endsAt: inDays(2), name: 'x' }));
    expect(getApiErrorCode(bad)).toBe('VALIDATION_ERROR');
    expect(getApiErrorMessage(bad)).toContain('property name should not exist');
  });

  it('TC2: to‘xtatish — holat STOPPED; qayta to‘xtatish 409 `DELIVERY_TEST_CLOSED`', async () => {
    const stopped = await stopDeliveryTest('3');
    expect(stopped.state).toBe('STOPPED');
    expect(stopped.stoppedAt).not.toBeNull();
    const again = await rejected(stopDeliveryTest('3'));
    expect(getApiErrorStatus(again)).toBe(409);
    expect(deliveryTestErrorCode(again)).toBe('DELIVERY_TEST_CLOSED');
    const finished = await rejected(stopDeliveryTest('2'));
    expect(deliveryTestErrorCode(finished)).toBe('DELIVERY_TEST_CLOSED');
    expect(getApiErrorStatus(await rejected(stopDeliveryTest('999')))).toBe(404);
    expect(getApiErrorStatus(await rejected(getDeliveryTestReport('x')))).toBe(400);
  });

  it('faqat ADMIN va SUPERADMIN', async () => {
    as('SUPERADMIN');
    expect((await getDeliveryTests()).length).toBe(3);
    as('FINANCE');
    expect(getApiErrorStatus(await rejected(getDeliveryTests()))).toBe(403);
  });
});
