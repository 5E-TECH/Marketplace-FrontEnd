import { http } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetMockDb } from '../../../mocks/db';
import { server } from '../../../mocks/node';
import { API, fail } from '../../../mocks/utils';
import { mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { getApiErrorMessage, getApiErrorStatus } from '../../../shared/api/apiError';
import { httpClient } from '../../../shared/api/httpClient';
import { addDays, tashkentDate } from '../../../shared/lib/tashkentTime';
import { getElchiForecast, getForecastSends, sendElchiForecast } from './forecastApi';

/**
 * FE-79 (ELC-7): Elchi prognozi — taklif API (BE-101) mocki: viloyatlar × 7 kun, kunlik yuborish jurnali (TC5),
 * qo'lda yuborish, validatsiya (`days`, ortiqcha maydon) va 404 — «server hali bermaydi».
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

describe('FE-79: Elchi prognozi + MSW', () => {
  beforeEach(() => {
    resetMockDb();
    as('ADMIN');
  });
  afterEach(() => {
    delete httpClient.defaults.headers.common.Authorization;
  });

  it('prognoz: ertadan 7 kun, viloyatlar ko‘pidan ozga, jami = kunlar yig‘indisi', async () => {
    const result = await getElchiForecast();
    if (!result.available) throw new Error('prognoz kutilgan');
    const forecast = result.data;
    expect(forecast.dates).toHaveLength(7);
    expect(forecast.dates[0]).toBe(addDays(tashkentDate(), 1));
    expect(forecast.regions.length).toBeGreaterThanOrEqual(14);
    for (let index = 1; index < forecast.regions.length; index += 1) {
      expect(forecast.regions[index - 1].total).toBeGreaterThanOrEqual(forecast.regions[index].total);
    }
    forecast.dates.forEach((_, day) => {
      expect(forecast.totals[day]).toBe(forecast.regions.reduce((sum, region) => sum + region.parcels[day], 0));
    });
    expect(forecast.total).toBe(forecast.totals.reduce((sum, value) => sum + value, 0));
    expect(forecast.schedule.time).toBe('18:00');
  });

  it('TC5 + ELC-7: jurnalda har kun bitta jadval yuborishi (yangisi oldin)', async () => {
    const result = await getForecastSends(1);
    if (!result.available) throw new Error('jurnal kutilgan');
    const days = result.data.items.map((send) => send.day);
    expect(result.data.total).toBe(14);
    expect(new Set(days).size).toBe(days.length);
    days.slice(1).forEach((day, index) => expect(day).toBe(addDays(days[index], -1)));
    expect(result.data.items.every((send) => send.trigger === 'SCHEDULE' && send.status === 'SENT')).toBe(true);
  });

  it('qo‘lda yuborish jurnalga «MANUAL» bo‘lib tushadi va oxirgi yuborish bo‘ladi', async () => {
    const sent = await sendElchiForecast();
    expect(sent).toMatchObject({ status: 'SENT', trigger: 'MANUAL', day: tashkentDate(), actorName: 'Nodira Karimova' });
    const forecast = await getElchiForecast();
    expect(forecast.available && forecast.data.lastSend?.id).toBe(sent.id);
    const journal = await getForecastSends(1);
    expect(journal.available && journal.data.items[0].id).toBe(sent.id);
  });

  it('validatsiya: days 1..14, ortiqcha parametr va tana maydoni — 400', async () => {
    const days = await rejected(httpClient.get('/admin/integration/elchi-forecast', { params: { days: 30 } }));
    expect(getApiErrorStatus(days)).toBe(400);
    const extra = await rejected(httpClient.get('/admin/integration/elchi-forecast', { params: { region: '1726' } }));
    expect(getApiErrorMessage(extra)).toContain('property region should not exist');
    const body = await rejected(httpClient.post('/admin/integration/elchi-forecast/send', { force: true }));
    expect(getApiErrorMessage(body)).toContain('property force should not exist');
  });

  it('backendda yo‘q (404) — `available: false`; FINANCE — 403', async () => {
    // Backend hali qo'shmagan holat (mockdagi `mockElchiForecast=missing` ssenariysi bilan bir xil javob).
    server.use(
      http.get(`${API}/admin/integration/elchi-forecast`, () => fail(404, 'NOT_FOUND', 'Cannot GET')),
      http.get(`${API}/admin/integration/elchi-forecast/sends`, () => fail(404, 'NOT_FOUND', 'Cannot GET')),
    );
    expect(await getElchiForecast()).toEqual({ available: false });
    expect(await getForecastSends(1)).toEqual({ available: false });
    server.resetHandlers();
    as('FINANCE');
    expect(getApiErrorStatus(await rejected(getElchiForecast()))).toBe(403);
  });
});
