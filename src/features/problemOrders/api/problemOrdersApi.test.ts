import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetMockDb } from '../../../mocks/db';
import { mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { addMockProblemSignal } from '../../../mocks/handlers/problemOrders';
import { orderStore } from '../../../mocks/orderStore';
import { getApiErrorCode, getApiErrorFields, getApiErrorMessage, getApiErrorStatus } from '../../../shared/api/apiError';
import { httpClient } from '../../../shared/api/httpClient';
import { getProblemOrderHistory, getProblemOrders, resolveProblemOrder } from './problemOrdersApi';

/** FE-74: nazoratchi «Muammoli buyurtmalar» (BE-96) — mock backend qoidalari va xato javoblari bilan. */
const as = (role: string) => {
  httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(mockUserByRole(role as never))}`;
};

async function rejected(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('So‘rov rad etilishi kerak edi');
}

const DAY = 86_400_000;
const REASKED = '1190';
const messages = (error: unknown) => ((error as { response?: { data?: { message?: unknown } } }).response?.data?.message);

describe('FE-74 muammoli buyurtmalar + MSW', () => {
  beforeEach(() => resetMockDb());
  afterEach(() => {
    delete httpClient.defaults.headers.common.Authorization;
  });

  it('ro‘yxat: tab sonlari, eng eski muammo tepada, raqamli ID va niqoblangan telefon', async () => {
    as('SUPERVISOR');
    const page = await getProblemOrders({});
    expect(page.counts).toEqual({ STALE_STATUS: 1, ADDRESS_INVALID: 1, CUSTOMER_REASKED: 2, orders: 4 });
    expect(page.total).toBe(4);
    expect(page.items.map((item) => `${item.orderNumber}:${item.reason}`)).toEqual([
      'L-1017:STALE_STATUS', 'L-1235:CUSTOMER_REASKED', 'L-1190:CUSTOMER_REASKED', 'L-1245:ADDRESS_INVALID',
    ]);
    const stale = page.items[0];
    expect(stale).toMatchObject({ orderId: '1017', status: 'DELIVERED', daysInStatus: 12, signal: { source: 'STATUS_HISTORY' } });
    expect(stale.customer.phoneMasked).toMatch(/^\*{4}\d{4}$/);
    expect(stale.customer.addressLine).toBeNull();
    expect(page.items[3].customer.addressLine).toBe('19-mavze, 4-uy, 27-xonadon');
    expect(page.items[3].signal).toMatchObject({ source: 'OPERATOR', note: expect.stringContaining('mo‘ljal') as string });
  });

  it('TC1: sabab filtri — faqat shu sabab; sonlar o‘zgarmaydi; qayta so‘rov — signallar soni va oxirgi ariza', async () => {
    as('SUPERVISOR');
    const page = await getProblemOrders({ reason: 'CUSTOMER_REASKED' });
    expect(page.total).toBe(2);
    expect(page.items.every((item) => item.reason === 'CUSTOMER_REASKED')).toBe(true);
    expect(page.counts.orders).toBe(4);
    expect(page.items[0]).toMatchObject({ orderId: '1235', signalCount: 2, signal: { source: 'LEAD', leadId: 'L-1300' } });
    expect(Date.parse(page.items[0].problemSince)).toBeLessThan(Date.parse(page.items[0].signal.at));
  });

  it('TC2: «Hal qilindi» — izohsiz 400, izoh bilan 200 (kim, qachon); qator chiqadi, tarixda; takror — 409', async () => {
    as('SUPERVISOR');
    const missing = await rejected(httpClient.post(`/supervisor/problem-orders/${REASKED}/resolve`, { reason: 'CUSTOMER_REASKED' }));
    expect(getApiErrorStatus(missing)).toBe(400);
    expect(messages(missing)).toEqual(['note must be shorter than or equal to 1000 characters', 'note izoh majburiy', 'note izoh majburiy']);
    const blank = await rejected(resolveProblemOrder({ orderId: '1190', reason: 'CUSTOMER_REASKED', note: '   ' }));
    expect(getApiErrorCode(blank)).toBe('VALIDATION_ERROR');
    expect(getApiErrorFields(blank)).toEqual(['note']);
    expect(getApiErrorMessage(blank)).toContain('note izoh majburiy');

    const result = await resolveProblemOrder({ orderId: '1190', reason: 'CUSTOMER_REASKED', note: 'Mijozga aytildi: buyurtma yo‘lda, ertaga yetadi' });
    expect(result).toMatchObject({ orderId: '1190', reason: 'CUSTOMER_REASKED', orderStatus: 'IN_TRANSIT', resolvedByName: 'Rustam Qodirov', resolvedRole: 'SUPERVISOR' });
    const page = await getProblemOrders({ reason: 'CUSTOMER_REASKED' });
    expect(page.items.map((item) => item.orderId)).toEqual(['1235']);
    expect(page.counts).toMatchObject({ CUSTOMER_REASKED: 1, orders: 3 });
    const history = await getProblemOrderHistory('1190');
    expect(history.resolutions[0]).toMatchObject({ resolvedByName: 'Rustam Qodirov', note: 'Mijozga aytildi: buyurtma yo‘lda, ertaga yetadi' });
    expect(history.signals[0]).toMatchObject({ reason: 'CUSTOMER_REASKED', source: 'LEAD', leadId: 'L-1297' });

    const again = await rejected(resolveProblemOrder({ orderId: '1190', reason: 'CUSTOMER_REASKED', note: 'Yana bir bor' }));
    expect(getApiErrorStatus(again)).toBe(409);
    expect(getApiErrorCode(again)).toBe('INVALID_STATE');
  });

  it('hal qilingandan keyin yangi ariza kelsa — qator qaytadi (faqat yangi signal hisoblanadi)', async () => {
    as('SUPERVISOR');
    await resolveProblemOrder({ orderId: '1190', reason: 'CUSTOMER_REASKED', note: 'Gaplashildi' });
    addMockProblemSignal({ orderKey: 'O-1190', reason: 'CUSTOMER_REASKED', source: 'LEAD', at: new Date(Date.now() + 1000).toISOString(), leadId: 'L-1301' });
    const page = await getProblemOrders({ reason: 'CUSTOMER_REASKED' });
    expect(page.items.find((item) => item.orderId === '1190')).toMatchObject({ signalCount: 1, signal: { leadId: 'L-1301' } });
  });

  it('TC4: bir holatda 3 kun 23 soat — ro‘yxatda yo‘q, 4 × 24 soat — bor; hal qilinsa sanoq qaytadan', async () => {
    as('SUPERVISOR');
    const order = orderStore().orders.get('O-1222');
    if (!order) throw new Error('O-1222 yo‘q');
    order.statusAt = new Date(Date.now() - 4 * DAY + 60 * 60_000).toISOString();
    expect((await getProblemOrders({ reason: 'STALE_STATUS' })).items.map((item) => item.orderId)).toEqual(['1017']);
    order.statusAt = new Date(Date.now() - 4 * DAY - 1000).toISOString();
    const page = await getProblemOrders({ reason: 'STALE_STATUS' });
    expect(page.items.map((item) => item.orderId)).toEqual(['1017', '1222']);
    expect(page.items[1]).toMatchObject({ status: 'PACKED', daysInStatus: 4 });
    await resolveProblemOrder({ orderId: '1222', reason: 'STALE_STATUS', note: 'Ombor bilan gaplashildi' });
    expect((await getProblemOrders({ reason: 'STALE_STATUS' })).items.map((item) => item.orderId)).toEqual(['1017']);
  });

  it('so‘rov tekshiruvi backend kabi: limit ≤ 100, sabab ro‘yxatdan, ortiqcha maydon yo‘q; ID — musbat son', async () => {
    as('SUPERVISOR');
    const limit = await rejected(getProblemOrders({ limit: 101 }));
    expect(messages(limit)).toEqual(['limit must not be greater than 100']);
    expect(getApiErrorFields(limit)).toEqual(['limit']);
    const query = await rejected(httpClient.get('/supervisor/problem-orders', { params: { foo: 1, reason: 'X', page: 0 } }));
    expect(messages(query)).toEqual([
      'property foo should not exist',
      'reason must be one of the following values: STALE_STATUS, ADDRESS_INVALID, CUSTOMER_REASKED',
      'page must not be less than 1',
    ]);
    const body = await rejected(httpClient.post(`/supervisor/problem-orders/${REASKED}/resolve`, { reason: 'X', note: 'abc', extra: 1 }));
    expect(messages(body)).toEqual(['property extra should not exist', 'reason must be one of the following values: STALE_STATUS, ADDRESS_INVALID, CUSTOMER_REASKED']);
    const long = await rejected(resolveProblemOrder({ orderId: '1190', reason: 'CUSTOMER_REASKED', note: 'a'.repeat(1001) }));
    expect(messages(long)).toEqual(['note must be shorter than or equal to 1000 characters']);
    const badId = await rejected(getProblemOrderHistory('abc'));
    expect(getApiErrorStatus(badId)).toBe(400);
    expect(getApiErrorMessage(badId)).toBe('id musbat son bo‘lishi kerak');
    const missing = await rejected(getProblemOrderHistory('999999'));
    expect(getApiErrorStatus(missing)).toBe(404);
    expect(getApiErrorMessage(missing)).toBe('Buyurtma #999999 topilmadi');
  });

  it('rollar: nazoratchi va admin — ruxsat; sotuvchi va operator — 403', async () => {
    as('ADMIN');
    expect((await getProblemOrders({})).total).toBe(4);
    for (const role of ['AFFILIATE', 'OPERATOR_LEAD']) {
      as(role);
      expect(getApiErrorStatus(await rejected(getProblemOrders({})))).toBe(403);
      expect(getApiErrorStatus(await rejected(resolveProblemOrder({ orderId: '1190', reason: 'CUSTOMER_REASKED', note: 'abc' })))).toBe(403);
    }
  });
});
