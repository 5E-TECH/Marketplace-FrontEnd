import { afterEach, describe, expect, it, vi } from 'vitest';
import { db } from '../db';
import { answerMockMonitor, configureMockLiveMonitor, MOCK_MONITOR_RING_MS } from '../liveMonitorStore';
import { advanceMockCall, configureMockTelephony, deleteMockOperatorPhone, getMockCall, hangupMockCall, startMockCall } from '../telephony';

/**
 * FE-67 mocki = taklif (docs/api-taklif/fe-67-jonli-qongiroqlar.md) backend tartibida: rollar, `ParseIntPipe`,
 * `ValidationPipe` (`@IsIn`, `forbidNonWhitelisted`), telefoniya/telefon, suhbat holati, band, seans bosqichlari, audit.
 * Mijoz raqami — faqat oxirgi 4 raqam.
 */
const API = 'http://localhost/api/v1';
const SUPERVISOR = 'mock.900000004';
const ADMIN = 'mock.900000007';
const OPERATOR = 'mock.900000003';
/** «Qo‘ng‘iroq yozuvlari» dagi jonli qo'ng'iroq (L-1249, Shohruh M.). */
const L1249 = '9001';
/** Nodira K. tinglayotgan suhbat (L-1246, Temur K.). */
const L1246 = '981246';
const FULL_PHONE = /\+?998\d{9}/;

type Json = { data?: unknown; message?: string | string[]; errorCode?: string; details?: Array<{ field: string; error: string }> };
type Row = Record<string, unknown> & { id: string; leadId: string; status: string; monitor: Record<string, unknown> | null };
type Live = { items: Row[]; monitor: { enabled: boolean; reason: string | null; phone: { kind: string; value: string } | null }; session: Record<string, unknown> | null };

async function call(path: string, token: string | null, init: { method?: string; body?: unknown } = {}) {
  const response = await globalThis.fetch(`${API}${path}`, {
    method: init.method ?? 'GET',
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const text = await response.text();
  return { status: response.status, json: (text ? JSON.parse(text) : {}) as Json, text };
}

const live = async (token = SUPERVISOR) => {
  const response = await call('/supervisor/live-calls', token);
  return { ...response, data: response.json.data as Live };
};
const monitor = (callId: string, method: 'POST' | 'PATCH' | 'DELETE', body?: unknown, token = SUPERVISOR) =>
  call(`/supervisor/live-calls/${callId}/monitor`, token, { method, body });
const audits = () => db.userAudit.filter((entry) => entry.action.startsWith('call.monitor.'));

afterEach(() => {
  vi.useRealTimers();
});

describe('jonli qo‘ng‘iroqlar mocki = taklif (FE-67)', () => {
  it('rollar: kirmagan — 401, operator — 403; nazoratchi va admin — 200; noma’lum parametr — 400', async () => {
    expect((await call('/supervisor/live-calls', null)).status).toBe(401);
    expect((await call('/supervisor/live-calls', OPERATOR)).json).toMatchObject({ errorCode: 'FORBIDDEN' });
    expect((await monitor(L1249, 'POST', { mode: 'LISTEN' }, OPERATOR)).status).toBe(403);
    expect((await live(ADMIN)).status).toBe(200);
    expect((await live()).status).toBe(200);
    const extra = await call('/supervisor/live-calls?state=ringing', SUPERVISOR);
    expect(extra.status).toBe(400);
    expect(extra.json.details).toEqual([{ field: 'state', error: 'property state should not exist' }]);
  });

  it('ro‘yxat: suhbatdagilar va ulanayotganlar, L-1249 — yozuvlardagi o‘sha qo‘ng‘iroq, band qator, raqam — ****NNNN', async () => {
    const { data, text } = await live();
    const byLead = new Map(data.items.map((item) => [item.leadId, item]));
    expect([...byLead.keys()].sort()).toEqual(['L-1246', 'L-1249', 'L-1254', 'L-1257', 'L-1267']);
    expect(byLead.get('L-1249')).toMatchObject({ id: L1249, operatorName: 'Shohruh M.', customerName: 'Gavhar', productName: 'Oshxona tarozisi', status: 'CONNECTED', monitor: null });
    // `GET /calls?recording=LIVE` (zaxira ro'yxat) bilan bir xil qo'ng'iroq va vaqt.
    const report = (await call('/calls?recording=LIVE&limit=100', SUPERVISOR)).json.data as { items: Row[] };
    expect(report.items.map((item) => [item.id, item.answeredAt])).toEqual([[L1249, byLead.get('L-1249')?.answeredAt]]);
    expect(byLead.get('L-1246')).toMatchObject({ id: L1246, status: 'CONNECTED', monitor: { supervisorId: 'U-0007', supervisorName: 'Nodira K.', mode: 'LISTEN', state: 'ACTIVE' } });
    expect(byLead.get('L-1254')).toMatchObject({ status: 'RINGING_CUSTOMER', answeredAt: null });
    expect(byLead.get('L-1267')).toMatchObject({ status: 'RINGING_OPERATOR', answeredAt: null });
    expect(data.items.every((item) => /^\*{4}\d{4}$/.test(String(item.customerPhoneMasked)))).toBe(true);
    expect(text).not.toMatch(FULL_PHONE);
    expect(data.session).toBeNull();
  });

  it('kim tinglay oladi: telefoniya ulanmagan → provayder bermaydi → telefon yo‘q; tayyor — ichki raqam 1004', async () => {
    expect((await live()).data.monitor).toEqual({ enabled: false, reason: 'TELEPHONY_NOT_CONFIGURED', phone: { kind: 'EXTENSION', value: '1004' } });
    expect((await monitor(L1249, 'POST', { mode: 'LISTEN' })).json).toMatchObject({ errorCode: 'TELEPHONY_NOT_CONFIGURED' });
    configureMockTelephony({ configured: true });
    expect((await live()).data.monitor).toEqual({ enabled: true, reason: null, phone: { kind: 'EXTENSION', value: '1004' } });
    configureMockLiveMonitor({ supported: false });
    expect((await live()).data.monitor.reason).toBe('MONITOR_UNSUPPORTED');
    const unsupported = await monitor(L1249, 'POST', { mode: 'LISTEN' });
    expect([unsupported.status, unsupported.json.errorCode]).toEqual([503, 'MONITOR_UNSUPPORTED']);
    configureMockLiveMonitor({ supported: true });
    deleteMockOperatorPhone('U-0004');
    expect((await live()).data.monitor).toEqual({ enabled: false, reason: 'PHONE_MISSING', phone: null });
    const missing = await monitor(L1249, 'POST', { mode: 'LISTEN' });
    expect([missing.status, missing.json.errorCode]).toEqual([409, 'OPERATOR_PHONE_MISSING']);
    // Admin ham telefonsiz.
    expect((await live(ADMIN)).data.monitor.reason).toBe('PHONE_MISSING');
  });

  it('validatsiya: callId, mode (@IsIn), ortiqcha maydon — 400 backend matnlari bilan; holat va band — 409, yo‘q — 404', async () => {
    configureMockTelephony({ configured: true });
    expect((await monitor('abc', 'POST', { mode: 'LISTEN' })).json).toMatchObject({ errorCode: 'VALIDATION_ERROR', message: 'Validation failed (numeric string is expected)' });
    const noMode = await monitor(L1249, 'POST', {});
    expect(noMode.json.details).toEqual([{ field: 'mode', error: 'mode must be one of the following values: LISTEN, WHISPER, BARGE' }]);
    const extra = await monitor(L1249, 'POST', { mode: 'LISTEN', note: 'x' });
    expect(extra.json.details).toEqual([{ field: 'note', error: 'property note should not exist' }]);
    expect((await monitor(L1249, 'PATCH', { mode: 'SPY' })).status).toBe(400);
    const busy = await monitor(L1246, 'POST', { mode: 'LISTEN' });
    expect([busy.status, busy.json.errorCode, busy.json.message]).toEqual([409, 'MONITOR_BUSY', 'Bu suhbatni Nodira K. kuzatyapti']);
    const ringing = (await live()).data.items.find((item) => item.leadId === 'L-1254');
    expect((await monitor(String(ringing?.id), 'POST', { mode: 'LISTEN' })).json).toMatchObject({ errorCode: 'CALL_NOT_ACTIVE', message: 'Mijoz hali javob bermagan' });
    expect((await monitor('9002', 'POST', { mode: 'LISTEN' })).json).toMatchObject({ errorCode: 'CALL_NOT_ACTIVE', message: 'Suhbat tugagan' });
    expect((await monitor('424242', 'POST', { mode: 'LISTEN' })).json).toMatchObject({ errorCode: 'NOT_FOUND' });
    expect((await monitor(L1249, 'PATCH', { mode: 'WHISPER' })).json).toMatchObject({ errorCode: 'MONITOR_NOT_FOUND' });
    expect((await monitor(L1249, 'DELETE')).status).toBe(404);
    configureMockLiveMonitor({ failStart: true });
    expect((await monitor(L1249, 'POST', { mode: 'LISTEN' })).json).toMatchObject({ errorCode: 'TELEPHONY_FAILED' });
    expect(audits()).toEqual([]);
  });

  it('TC1: tinglash → telefon jiringlaydi (CONNECTING) → oldi (ACTIVE) → shivirlash → to‘xtatish; har amal auditda', async () => {
    configureMockTelephony({ configured: true });
    configureMockLiveMonitor({ answerMs: null });
    const started = await monitor(L1249, 'POST', { mode: 'LISTEN' });
    expect(started.status).toBe(201);
    expect(started.json.data).toMatchObject({ callId: L1249, mode: 'LISTEN', state: 'CONNECTING', connectedAt: null, endReason: null });
    // Bir kishi — bitta suhbat; band suhbatni boshqasi ham ololmaydi.
    expect((await monitor('981257', 'POST', { mode: 'LISTEN' })).json).toMatchObject({ errorCode: 'MONITOR_ACTIVE' });
    expect((await monitor(L1249, 'POST', { mode: 'LISTEN' }, ADMIN)).json).toMatchObject({ errorCode: 'OPERATOR_PHONE_MISSING' });
    let state = await live();
    expect(state.data.session).toMatchObject({ callId: L1249, state: 'CONNECTING' });
    expect(state.data.items.find((item) => item.id === L1249)?.monitor).toMatchObject({ supervisorId: 'U-0004', supervisorName: 'Rustam Q.', state: 'CONNECTING' });
    answerMockMonitor();
    state = await live();
    expect(state.data.session).toMatchObject({ state: 'ACTIVE', mode: 'LISTEN' });
    expect((await monitor(L1249, 'PATCH', { mode: 'WHISPER' })).json.data).toMatchObject({ mode: 'WHISPER', state: 'ACTIVE' });
    // O'sha rejim — o'zgarishsiz, audit yozilmaydi.
    expect((await monitor(L1249, 'PATCH', { mode: 'WHISPER' })).status).toBe(200);
    const stopped = await monitor(L1249, 'DELETE');
    expect(stopped.json.data).toMatchObject({ state: 'ENDED', endReason: 'STOPPED' });
    state = await live();
    expect(state.data.session).toMatchObject({ state: 'ENDED', endReason: 'STOPPED' });
    expect(state.data.items.find((item) => item.id === L1249)?.monitor).toBeNull();
    expect(audits().map((entry) => [entry.action, entry.entityType, entry.entityId, entry.meta.leadId, entry.meta.before, entry.meta.after])).toEqual([
      ['call.monitor.stop', 'Call', L1249, 'L-1249', { mode: 'WHISPER' }, undefined],
      ['call.monitor.mode', 'Call', L1249, 'L-1249', { mode: 'LISTEN' }, { mode: 'WHISPER' }],
      ['call.monitor.start', 'Call', L1249, 'L-1249', undefined, { mode: 'LISTEN' }],
    ]);
  });

  it('telefon olinmasa — 30 s dan keyin NO_ANSWER; tugagan seans 60 s javobda qoladi', async () => {
    configureMockTelephony({ configured: true });
    configureMockLiveMonitor({ answerMs: null });
    vi.useFakeTimers({ toFake: ['Date'] });
    expect((await monitor(L1249, 'POST', { mode: 'BARGE' })).status).toBe(201);
    vi.setSystemTime(Date.now() + MOCK_MONITOR_RING_MS + 1_000);
    expect((await live()).data.session).toMatchObject({ state: 'ENDED', endReason: 'NO_ANSWER', mode: 'BARGE' });
    vi.setSystemTime(Date.now() + 61_000);
    expect((await live()).data.session).toBeNull();
  });

  it('operator ish joyidagi qo‘ng‘iroq: ro‘yxatda, ulangan seans operator ekranida («Rustam Q.»), suhbat tugasa — CALL_ENDED', async () => {
    configureMockTelephony({ configured: true, auto: false });
    const desk = startMockCall({ leadId: 'L-1284', operatorId: 'U-0003', operatorName: 'Dilnoza R.', customerName: 'Aziza' });
    if (!('id' in desk)) throw new Error('qo‘ng‘iroq boshlanmadi');
    let row = (await live()).data.items.find((item) => item.id === desk.id);
    expect(row).toMatchObject({ leadId: 'L-1284', operatorName: 'Dilnoza R.', status: 'REQUESTED' });
    expect(String(row?.customerPhoneMasked)).toMatch(/^\*{4}\d{4}$/);
    expect((await monitor(desk.id, 'POST', { mode: 'LISTEN' })).json).toMatchObject({ errorCode: 'CALL_NOT_ACTIVE' });
    advanceMockCall('CONNECTED');
    expect((await monitor(desk.id, 'POST', { mode: 'LISTEN' })).status).toBe(201);
    // Telefon hali jiringlayapti — operatorga hech narsa ko'rinmaydi.
    expect(getMockCall('U-0003', desk.id)?.supervisor).toBeUndefined();
    answerMockMonitor();
    expect(getMockCall('U-0003', desk.id)?.supervisor).toMatchObject({ name: 'Rustam Q.', mode: 'LISTEN' });
    await monitor(desk.id, 'PATCH', { mode: 'BARGE' });
    expect(getMockCall('U-0003', desk.id)?.supervisor).toMatchObject({ mode: 'BARGE' });
    hangupMockCall('U-0003', desk.id);
    const after = await live();
    row = after.data.items.find((item) => item.id === desk.id);
    expect(row).toBeUndefined();
    expect(after.data.session).toMatchObject({ callId: desk.id, state: 'ENDED', endReason: 'CALL_ENDED' });
  });
});
