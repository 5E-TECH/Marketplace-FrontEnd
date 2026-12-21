import { describe, expect, it } from 'vitest';
import { mockComplaintFailures } from './complaints';

/**
 * FE-47 mocki backend BE-67 bilan bir xil javob berishi (QOIDALAR: mock = backend): rollar, `forbidNonWhitelisted`,
 * DTO xabarlari, xato kodlari, holat o'tishlari.
 */
const URL_BASE = 'http://localhost/api/v1/admin/complaints';
const ADMIN = 'mock.900000007';
const OPERATOR = 'mock.900000003';

/** Mock javobini to'g'ridan-to'g'ri o'qish (ilova chaqiruvi emas — endpointlar `complaintsApi.ts` da kontraktga tekshiriladi). */
async function call(path: string, token: string, init: { method?: string; body?: unknown } = {}) {
  const response = await globalThis.fetch(`${URL_BASE}${path}`, {
    method: init.method ?? 'GET',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const json = (await response.json()) as { data?: Record<string, unknown>; message?: string | string[]; errorCode?: string; details?: Array<{ field: string }> };
  return { status: response.status, json };
}

describe('complaints mock = backend', () => {
  it('operator yozadi (manba OPERATOR_CALL), ro‘yxatni o‘qiy olmaydi (403)', async () => {
    const created = await call('', OPERATOR, { method: 'POST', body: { leadId: 'L-1284', text: 'Soxta chegirma yoki «faqat bugun»' } });
    expect(created.status).toBe(201);
    expect(created.json.data).toMatchObject({ status: 'NEW', source: 'OPERATOR_CALL', leadId: 'L-1284', measures: [], creativeId: null });
    expect(String(created.json.data?.customerPhone)).toMatch(/^\*{4}\d{4}$/);
    expect((await call('', OPERATOR)).status).toBe(403);
  });

  it('ortiqcha maydon, lid/buyurtma ikkalasi yoki hech biri, bo‘sh matn — 400', async () => {
    const extra = await call('', OPERATOR, { method: 'POST', body: { leadId: 'L-1284', text: 'x', reason: 'OTHER' } });
    expect(extra).toMatchObject({ status: 400, json: { errorCode: 'VALIDATION_ERROR', message: ['property reason should not exist'] } });
    expect((await call('', OPERATOR, { method: 'POST', body: { text: 'x' } })).json.message).toEqual(['leadId yoki orderId — bittasi kerak']);
    expect((await call('', OPERATOR, { method: 'POST', body: { leadId: 'L-1284', orderId: 'O-1183', text: 'x' } })).status).toBe(400);
    expect((await call('', OPERATOR, { method: 'POST', body: { leadId: 'L-1284', text: '   ' } })).json.message).toEqual(['text shikoyat matni majburiy']);
    expect((await call('', OPERATOR, { method: 'POST', body: { leadId: 'L-1284', text: 'a'.repeat(2001) } })).status).toBe(400);
  });

  it('ro‘yxat: lid filtri yo‘q (400), limit ≤ 100, holat bo‘yicha', async () => {
    expect((await call('?leadId=L-1284', ADMIN)).json.message).toEqual(['property leadId should not exist']);
    expect((await call('?limit=101', ADMIN)).status).toBe(400);
    expect((await call('?status=OPEN', ADMIN)).status).toBe(400);
    const fresh = await call('?status=NEW&limit=100', ADMIN);
    expect(fresh.status).toBe(200);
    const items = fresh.json.data?.items as Array<{ status: string }>;
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((item) => item.status === 'NEW')).toBe(true);
  });

  it('ko‘rib chiqish faqat NEW dan; yopilganini qayta yopish — 409', async () => {
    expect((await call('/15/review', ADMIN, { method: 'POST' })).json.data).toMatchObject({ status: 'IN_REVIEW', reviewedBy: 'U-0007' });
    expect((await call('/15/review', ADMIN, { method: 'POST' })).json).toMatchObject({ errorCode: 'COMPLAINT_STATUS_CONFLICT', message: 'Shikoyat allaqachon ko‘rib chiqilmoqda' });
    expect((await call('/12/close', ADMIN, { method: 'POST', body: { comment: 'x', measures: [] } })).status).toBe(409);
  });

  it('yopish: izoh majburiy, kreativsiz «Kreativni o‘chirish» — 400, chorasiz — bo‘sh ro‘yxat', async () => {
    expect((await call('/14/close', ADMIN, { method: 'POST', body: { measures: [] } })).json.message).toEqual(['comment izoh majburiy']);
    expect((await call('/14/close', ADMIN, { method: 'POST', body: { comment: 'x', measures: ['REMOVE_CREATIVE'] } })).json.errorCode).toBe('COMPLAINT_MEASURE_NOT_APPLICABLE');
    expect((await call('/14/close', ADMIN, { method: 'POST', body: { comment: 'x', measures: ['MISLEADING_AD', 'MISLEADING_AD'] } })).status).toBe(400);
    const closed = await call('/14/close', ADMIN, { method: 'POST', body: { comment: '  Asossiz  ', measures: [] } });
    expect(closed.json.data).toMatchObject({ status: 'CLOSED', closeComment: 'Asossiz', measures: [], fraudIncidentId: null, closedBy: 'U-0007' });
  });

  it('chora bilan yopish — firibgarlik hodisasi; katalog ishlamasa 502 va shikoyat ochiq qoladi', async () => {
    mockComplaintFailures.catalog = true;
    const failed = await call('/15/close', ADMIN, { method: 'POST', body: { comment: 'Kreativ aldovli', measures: ['REMOVE_CREATIVE'] } });
    expect(failed).toMatchObject({ status: 502, json: { errorCode: 'INTERNAL_ERROR' } });
    expect((await call('/15', ADMIN)).json.data?.status).toBe('NEW');
    mockComplaintFailures.catalog = false;
    const closed = await call('/15/close', ADMIN, { method: 'POST', body: { comment: 'Kreativ aldovli', measures: ['REMOVE_CREATIVE', 'MISLEADING_AD'] } });
    expect(closed.json.data).toMatchObject({ status: 'CLOSED', measures: ['REMOVE_CREATIVE', 'MISLEADING_AD'] });
    expect(closed.json.data?.fraudIncidentId).toEqual(expect.any(String));
  });
});
