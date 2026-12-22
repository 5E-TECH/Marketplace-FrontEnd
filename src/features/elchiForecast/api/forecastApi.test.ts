import { http } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetMockDb } from '../../../mocks/db';
import { server } from '../../../mocks/node';
import { API, fail } from '../../../mocks/utils';
import { mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { getApiErrorMessage, getApiErrorStatus } from '../../../shared/api/apiError';
import { httpClient } from '../../../shared/api/httpClient';
import { addDays, tashkentDate } from '../../../shared/lib/tashkentTime';
import { getElchiForecast, getForecastDispatches, retryForecastDispatch } from './forecastApi';

/**
 * FE-79 (ELC-7): Elchi prognozi — BE-101 mocki (mock = backend): ertadan 3 kun × viloyatlar, kunlik yuborish tarixi
 * (TC5), class-validator xabarlari, rollar va 404 — «server hali bermaydi»; qo'lda qayta yuborish — taklif.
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

/** Backend `ValidationPipe` javobi: `message` — massiv, `details` — har xato. */
const validation = (error: unknown) => (error as { response?: { data?: { message?: unknown; errorCode?: string } } }).response?.data;

describe('FE-79: Elchi prognozi + MSW (BE-101)', () => {
  beforeEach(() => {
    resetMockDb();
    as('ADMIN');
  });
  afterEach(() => {
    delete httpClient.defaults.headers.common.Authorization;
    document.cookie = 'mockElchiForecast=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  });

  it('prognoz: ertadan 3 kun; har kunda bir xil viloyatlar (SOATO tartibida); prognoz = tasdiqlangan + ⌈o‘rtacha⌉, jami = yig‘indi', async () => {
    const result = await getElchiForecast();
    if (!result.available) throw new Error('prognoz kutilgan');
    const forecast = result.data;
    const today = tashkentDate();
    expect(forecast).toMatchObject({ key: `elchi-forecast:${today}`, asOfDate: today, method: 'PENDING_PLUS_WEEKDAY_AVG_4W', weeks: 4 });
    expect(forecast.days.map((day) => day.date)).toEqual([1, 2, 3].map((n) => addDays(today, n)));
    const codes = forecast.days[0].regions.map((region) => region.regionSoato);
    expect(codes).toEqual([...codes].sort());
    forecast.days.forEach((day, index) => {
      expect(day.regions.map((region) => region.regionSoato)).toEqual(codes);
      expect(day.total).toBe(day.regions.reduce((sum, region) => sum + region.forecast, 0));
      for (const region of day.regions) {
        expect(region.forecast).toBe(region.pending + Math.ceil(region.average));
        if (index > 0) expect(region.pending).toBe(0);
      }
    });
    expect(forecast.days[0].regions.some((region) => region.pending > 0)).toBe(true);
  });

  it('TC5 + ELC-7: tarixda kunga bitta qator, yangisi tepada; sukut kanal o‘chiq — SKIPPED, nusxa o‘sha kuni muzlatilgan', async () => {
    const result = await getForecastDispatches(1);
    if (!result.available) throw new Error('tarix kutilgan');
    const { items, total, page, limit, totalPages } = result.data;
    expect({ total, page, limit, totalPages }).toEqual({ total: 14, page: 1, limit: 20, totalPages: 1 });
    items.slice(1).forEach((item, index) => expect(item.date).toBe(addDays(items[index].date, -1)));
    for (const item of items) {
      expect(item).toMatchObject({ status: 'SKIPPED', channel: 'off', attempts: 0, sentAt: null, lastError: null });
      expect(item.forecast.asOfDate).toBe(item.date);
      expect(item.forecast.days[0].date).toBe(addDays(item.date, 1));
      expect(item.nextDayTotal).toBe(item.forecast.days[0].total);
    }
  });

  it('tarix validatsiyasi = backend: limit > 100, page < 1, butun emas, takror, ortiqcha parametr — 400 (class-validator tartibida)', async () => {
    const cases: Array<[string, string[]]> = [
      ['limit=101', ['limit must not be greater than 100']],
      ['page=0', ['page must not be less than 1']],
      ['page=x&limit=2.5', ['page must not be less than 1', 'page must be an integer number', 'limit must be an integer number']],
      ['limit=x', ['limit must not be greater than 100', 'limit must not be less than 1', 'limit must be an integer number']],
      ['page=', ['page must not be less than 1']],
      ['page=1&page=2', ['page must not be less than 1', 'page must be an integer number']],
      ['foo=1', ['property foo should not exist']],
    ];
    for (const [query, messages] of cases) {
      const body = validation(await rejected(httpClient.get('/admin/elchi-forecast/dispatches', { params: new URLSearchParams(query) })));
      expect([query, body?.errorCode, body?.message]).toEqual([query, 'VALIDATION_ERROR', messages]);
    }
    // Katta sahifa — server 1 000 000 ga qisadi (bo'sh); prognozda query DTO yo'q — parametr e'tiborsiz.
    const far = await httpClient.get<{ data: { page: number; items: unknown[] } }>('/admin/elchi-forecast/dispatches', { params: { page: 2_000_000 } });
    expect([far.data.data.page, far.data.data.items.length]).toEqual([1_000_000, 0]);
    expect((await httpClient.get('/admin/elchi-forecast', { params: { days: 7 } })).status).toBe(200);
  });

  it('taklif: qayta yuborish faqat FAILED kunga (SKIPPED — 409, yo‘q kun — 404, tana maydoni — 400); FAILED → SENT', async () => {
    const skipped = await rejected(retryForecastDispatch(addDays(tashkentDate(), -1)));
    expect([getApiErrorStatus(skipped), validation(skipped)?.errorCode]).toEqual([409, 'ELCHI_FORECAST_NOT_FAILED']);
    expect(getApiErrorStatus(await rejected(retryForecastDispatch('2020-01-01')))).toBe(404);
    const extra = await rejected(httpClient.post(`/admin/elchi-forecast/dispatches/${addDays(tashkentDate(), -1)}/retry`, { force: true }));
    expect(getApiErrorMessage(extra)).toContain('property force should not exist');

    document.cookie = 'mockElchiForecast=failed; path=/';
    const journal = await getForecastDispatches(1);
    if (!journal.available) throw new Error('tarix kutilgan');
    const failed = journal.data.items[0];
    expect(failed).toMatchObject({ status: 'FAILED', attempts: 4, channel: 'stub' });
    expect(failed.alertedAt).not.toBeNull();
    const sent = await retryForecastDispatch(failed.date);
    expect(sent).toMatchObject({ date: failed.date, status: 'SENT', attempts: 5 });
    const after = await getForecastDispatches(1);
    expect(after.available && after.data.items[0].status).toBe('SENT');
  });

  it('server hali bermaydi (404) — `available: false`; FINANCE — 403; tokensiz — 401', async () => {
    // Eski backend (yo'l yo'q) — mockdagi `mockElchiForecast=missing` ssenariysi bilan bir xil javob.
    server.use(
      http.get(`${API}/admin/elchi-forecast`, () => fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/admin/elchi-forecast')),
      http.get(`${API}/admin/elchi-forecast/dispatches`, () => fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/admin/elchi-forecast/dispatches')),
    );
    expect(await getElchiForecast()).toEqual({ available: false });
    expect(await getForecastDispatches(1)).toEqual({ available: false });
    server.resetHandlers();
    as('FINANCE');
    expect(getApiErrorStatus(await rejected(getElchiForecast()))).toBe(403);
    expect(getApiErrorStatus(await rejected(getForecastDispatches(1)))).toBe(403);
    delete httpClient.defaults.headers.common.Authorization;
    expect(getApiErrorStatus(await rejected(getElchiForecast()))).toBe(401);
  });
});
