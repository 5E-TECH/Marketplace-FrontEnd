import { describe, expect, it } from 'vitest';
import { db } from '../db';
import { findMockUserById } from '../fixtures/users';
import { attachMockOwnOperator, mockMayTakeLead, setMockDistributionSettings } from '../leadDistributionStore';
import { mockNow } from '../mockClock';
import { mockStreamOf } from './operator';

/**
 * FE-56 mocki backend BE-82 (`lead-distribution`) javoblari va xatolarida (QOIDALAR: mock = backend): rollar, 404
 * «Sahifa topilmadi», `ValidationPipe` va servis matnlari, faol operatorlar ro'yxati, o'z operatori (OWN) va navbat
 * qoidasi (TC1, TC2, TC4). Nazoratchi yo'llari — taklif. Mijoz raqami javoblarda yo'q (mezon 2).
 */
const API = 'http://localhost/api/v1';
const JASUR = 'mock.900000001';
const SEVARA = 'mock.900000010';
const SHERZOD = 'mock.900101000';
const SUPERVISOR = 'mock.900000004';
const ADMIN = 'mock.900000007';
const SARDOR = 'mock.900005701';
const MINUTE = 60_000;

type Json = { data?: unknown; message?: string | string[]; errorCode?: string; details?: Array<{ field: string; error: string }> };

async function call(path: string, token: string | null, init: { method?: string; body?: unknown } = {}) {
  const response = await globalThis.fetch(`${API}${path}`, {
    method: init.method ?? 'GET',
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const text = await response.text();
  return { status: response.status, json: (text ? JSON.parse(text) : {}) as Json, text };
}

type Row = Record<string, unknown>;
const put = (streamId: string, body: unknown, token = JASUR) => call(`/affiliate/streams/${streamId}/distribution`, token, { method: 'PUT', body });
const get = (streamId: string, token = JASUR) => call(`/affiliate/streams/${streamId}/distribution`, token);
const list = (json: Json) => (json.data ?? []) as Row[];
const items = (json: Json) => ((json.data as { items?: Row[] } | undefined)?.items ?? []);
const operatorIds = async (token = JASUR) => list((await call('/affiliate/distribution-operators', token)).json).map((item) => item.id);
const rejection = (json: Json) => ({ errorCode: json.errorCode, details: json.details });
const FULL_PHONE = /\+?998\d{9}/;

describe('leadDistribution mock = backend BE-82', () => {
  it('rollar: sotuvchi yo‘llari faqat AFFILIATE (403), kirmagan — 401; nazoratchi yo‘llari SUPERVISOR/ADMIN', async () => {
    expect((await call('/affiliate/distribution-operators', null)).status).toBe(401);
    expect((await call('/affiliate/distribution-operators', SUPERVISOR)).json).toMatchObject({ errorCode: 'FORBIDDEN' });
    expect((await get('332', ADMIN)).status).toBe(403);
    expect((await call('/supervisor/distribution', JASUR)).status).toBe(403);
    expect((await call('/supervisor/operator-groups', SARDOR)).status).toBe(403);
    expect((await call('/supervisor/distribution', ADMIN)).status).toBe(200);
    expect((await call('/supervisor/operator-groups', ADMIN, { method: 'POST', body: { name: 'Test', note: null, operatorIds: ['U-1058'] } })).status).toBe(403);
  });

  it('faol operatorlar: ID bo‘yicha, faqat {id, name, own}; bloklangan va boshqa sotuvchining o‘z operatori yo‘q; telefon yo‘q', async () => {
    const response = await call('/affiliate/distribution-operators', JASUR);
    expect(response.status).toBe(200);
    const operators = list(response.json);
    expect(operators.length).toBeGreaterThan(5);
    expect(operators.every((item) => Object.keys(item).sort().join() === 'id,name,own' && item.own === false)).toBe(true);
    expect(operators.slice(0, 2)).toEqual([{ id: 'U-0003', name: 'Dilnoza Rahimova', own: false }, { id: 'U-1053', name: 'Jamshid Eshonqulov', own: false }]);
    // Shahnoza Q. — Sherzod A. ning o'z operatori: boshqa sotuvchida yo'q, unda esa `own`.
    expect(operators.map((item) => item.id)).not.toContain('U-5704');
    expect(list((await call('/affiliate/distribution-operators', SHERZOD)).json)).toContainEqual({ id: 'U-5704', name: 'Shahnoza Qodirova', own: true });
    expect(response.text).not.toMatch(FULL_PHONE);
    const temur = findMockUserById('U-1062');
    if (temur) temur.isBlocked = true;
    expect(await operatorIds()).not.toContain('U-1062');
  });

  it('TC1: SELECTED, 2 operator → saqlandi (GET = PUT javobi); rejimsiz sahifa — ALL (mezon 3)', async () => {
    expect((await get('332')).json.data).toEqual({ streamId: '332', mode: 'ALL', operators: [], fallbackMinutes: 10, ownModeEnabled: false });
    const saved = await put('332', { mode: 'SELECTED', operatorIds: ['U-5701', 'U-1058'] });
    expect(saved.status).toBe(200);
    const expected = {
      streamId: '332', mode: 'SELECTED', fallbackMinutes: 10, ownModeEnabled: false,
      operators: [{ id: 'U-5701', name: 'Sardor Aliyev', own: false }, { id: 'U-1058', name: 'Sanjar Boboyev', own: false }],
    };
    expect(saved.json.data).toEqual(expected);
    expect((await get('332')).json.data).toEqual(expected);
    expect((await get('331')).json.data).toMatchObject({ mode: 'ALL', operators: [] });
    // Umumiy navbatga qaytarish: ALL da `operatorIds` berilmaydi.
    expect((await put('332', { mode: 'ALL' })).json.data).toMatchObject({ mode: 'ALL', operators: [] });
  });

  it('PUT xatolari: backend matnlari, `details[].field`, 404 va 400 (ID)', async () => {
    expect(rejection((await put('332', { mode: 'BEST', note: 'x' })).json)).toEqual({
      errorCode: 'VALIDATION_ERROR',
      details: [{ field: 'note', error: 'property note should not exist' }, { field: 'mode', error: 'mode must be one of the following values: ALL, SELECTED, OWN' }],
    });
    const only = async (body: unknown) => (await put('332', body)).json.details;
    expect(await only({ mode: 'SELECTED', operatorIds: [] })).toEqual([{ field: 'operatorIds', error: 'operatorIds SELECTED rejimida 1–20 ta operator tanlanadi' }]);
    expect(await only({ mode: 'SELECTED' })).toEqual([{ field: 'operatorIds', error: 'operatorIds SELECTED rejimida 1–20 ta operator tanlanadi' }]);
    expect(await only({ mode: 'ALL', operatorIds: ['U-5701'] })).toEqual([{ field: 'operatorIds', error: 'operatorIds faqat SELECTED rejimida beriladi (ALL — hamma operator, OWN — sotuvchining o‘z operatorlari)' }]);
    expect(await only({ mode: 'SELECTED', operatorIds: ['U-5701', 'U-5701'] })).toEqual([{ field: 'operatorIds', error: "All operatorIds's elements must be unique" }]);
    expect(await only({ mode: 'SELECTED', operatorIds: Array.from({ length: 21 }, (_, index) => `U-${(1000 + index).toString()}`) })).toEqual([{ field: 'operatorIds', error: 'operatorIds must contain no more than 20 elements' }]);
    expect(await only({ mode: 'SELECTED', operatorIds: ['abc'] })).toEqual([{ field: 'operatorIds', error: 'operatorIds musbat son bo‘lishi kerak' }]);
    expect(await only({ mode: 'SELECTED', operatorIds: ['U-9999'] })).toEqual([{ field: 'operatorIds', error: 'operatorIds faqat faol operator tanlanadi: U-9999' }]);
    expect(await only({ mode: 'SELECTED', operatorIds: ['U-5701', 'U-5704'] })).toEqual([{ field: 'operatorIds', error: 'operatorIds boshqa sotuvchining operatori tanlanmaydi: U-5704' }]);
    expect(await only({ mode: 'OWN' })).toEqual([{ field: 'mode', error: 'mode OWN (sotuvchining o‘z operatori) hali yoqilmagan (EQ-23)' }]);
    setMockDistributionSettings({ ownModeEnabled: true });
    expect(await only({ mode: 'OWN' })).toEqual([{ field: 'mode', error: 'mode OWN uchun sotuvchining o‘z operatori kerak — hali biriktirilmagan' }]);
    // Sevara Y. ning sahifasi — 404; noto'g'ri ID — 400.
    expect((await put('3391', { mode: 'ALL' })).json).toMatchObject({ errorCode: 'NOT_FOUND', message: 'Sahifa topilmadi' });
    expect((await get('3391')).status).toBe(404);
    expect((await get('abc')).json.details).toEqual([{ field: 'id', error: 'id musbat son bo‘lishi kerak' }]);
    // To'xtatilgan sahifa: backend rad etmaydi (interfeys o'zi faqat ko'rsatadi).
    const stream = db.streams.find((item) => item.id === '332');
    if (stream) stream.status = 'STOPPED';
    expect((await put('332', { mode: 'ALL' })).status).toBe(200);
  });

  it('TC2: tanlangan operator bloklandi → tanlovda qoladi, faol ro‘yxatda yo‘q, qayta saqlash rad etiladi; lid muddatdan keyin umumiy navbatga', async () => {
    expect((await put('332', { mode: 'SELECTED', operatorIds: ['U-5701', 'U-1058'] })).status).toBe(200);
    const sanjar = findMockUserById('U-1058');
    if (sanjar) sanjar.isBlocked = true;
    expect((await get('332')).json.data).toMatchObject({ operators: [{ id: 'U-5701' }, { id: 'U-1058', name: 'Sanjar Boboyev' }] });
    expect(await operatorIds()).not.toContain('U-1058');
    expect((await put('332', { mode: 'SELECTED', operatorIds: ['U-5701', 'U-1058'] })).json.details).toEqual([{ field: 'operatorIds', error: 'operatorIds faqat faol operator tanlanadi: U-1058' }]);
    expect((await put('332', { mode: 'SELECTED', operatorIds: ['U-5701'] })).status).toBe(200);
    // Hammasi bloklansa ham lid yo'qolmaydi: 10 daqiqadan keyin istalgan operator oladi.
    const sardor = findMockUserById('U-5701');
    if (sardor) sardor.isBlocked = true;
    const since = mockNow();
    const at = new Date(since).toISOString();
    expect(mockMayTakeLead('p3v9tx', at, 'U-0003', since + 9 * MINUTE)).toBe(false);
    expect(mockMayTakeLead('p3v9tx', at, 'U-0003', since + 10 * MINUTE)).toBe(true);
  });

  it('TC4: o‘z operatori (administrator biriktirdi, rejim yoqilgan) → sahifa lidini muddat ichida faqat u oladi', async () => {
    // Sevara Y. Sardor A. ni tanlagan; administrator uni Jasur T. ga biriktirsa — Sevara tanlovidan chiqadi (backenddagidek).
    expect((await put('3391', { mode: 'SELECTED', operatorIds: ['U-5701', 'U-1058'] }, SEVARA)).status).toBe(200);
    setMockDistributionSettings({ ownModeEnabled: true });
    expect(attachMockOwnOperator('U-5701', 'U-0001')).toBe(true);
    expect(attachMockOwnOperator('U-5701', 'U-0010')).toBe(false);
    expect((await get('3391', SEVARA)).json.data).toMatchObject({ operators: [{ id: 'U-1058' }] });
    expect(list((await call('/affiliate/distribution-operators', JASUR)).json)).toContainEqual({ id: 'U-5701', name: 'Sardor Aliyev', own: true });
    expect(await operatorIds(SEVARA)).not.toContain('U-5701');

    expect((await put('331', { mode: 'OWN' })).json.data).toEqual({ streamId: '331', mode: 'OWN', operators: [], fallbackMinutes: 10, ownModeEnabled: true });
    const since = mockNow();
    const at = new Date(since).toISOString();
    expect(mockMayTakeLead('k7m2qa', at, 'U-5701', since)).toBe(true);
    expect(mockMayTakeLead('k7m2qa', at, 'U-0003', since + 9 * MINUTE)).toBe(false);
    expect(mockMayTakeLead('k7m2qa', at, 'U-0003', since + 10 * MINUTE)).toBe(true);
    // O'z operatori boshqa sotuvchi lidini olmaydi.
    expect(mockMayTakeLead('s4n8yd', at, 'U-5701', since)).toBe(false);
    expect(mockMayTakeLead('d2h6va', at, 'U-5701', since + 60 * MINUTE)).toBe(false);

    // Operator navbati: Sardor A. faqat Jasur T. sahifalari lidlarini oladi.
    db.operator.maxBookings = 100;
    expect((await call('/operator/state', SARDOR, { method: 'PUT', body: { state: 'ONLINE' } })).status).toBe(200);
    const taken: string[] = [];
    for (let step = 0; step < 60; step += 1) {
      const next = await call('/operator/leads/next', SARDOR, { method: 'POST' });
      if (next.status !== 200) {
        expect(next.json.errorCode).toBe('LEAD_QUEUE_EMPTY');
        break;
      }
      taken.push(String((next.json.data as Row | undefined)?.id));
    }
    expect(taken.length).toBeGreaterThan(0);
    expect(new Set(taken.map(mockStreamOf))).toEqual(new Set(taken.map(mockStreamOf).filter((code) => code === 'k7m2qa' || code === 'p3v9tx')));

    // Rejim o'chirilsa — o'z operatori oddiy operator: OWN sahifa lidi hammaga.
    setMockDistributionSettings({ ownModeEnabled: false });
    expect(mockMayTakeLead('k7m2qa', at, 'U-0003', since)).toBe(true);
    expect(mockMayTakeLead('d2h6va', at, 'U-5701', since)).toBe(true);
    // Sevara Y. sahifasi SELECTED (Sanjar B.) — oddiy operator kabi muddatdan keyin.
    expect(mockMayTakeLead('s4n8yd', at, 'U-5701', since)).toBe(false);
    expect(mockMayTakeLead('s4n8yd', at, 'U-5701', since + 10 * MINUTE)).toBe(true);
  });

  it('nazoratchi (taklif): rejimlar, cheklangan sahifalar (mijoz ma’lumotisiz), guruh yaratish va o‘chirish', async () => {
    const view = await call('/supervisor/distribution', SUPERVISOR);
    expect(view.status).toBe(200);
    expect(view.json.data).toMatchObject({ fallbackMinutes: 10, total: 3 });
    const modes = (view.json.data as { modes: Array<{ mode: string; pages: number }> }).modes;
    expect(modes.map((item) => [item.mode, item.pages > 0])).toEqual([['ALL', true], ['SELECTED', true], ['OWN', true]]);
    expect(items(view.json).map((item) => item.code)).toEqual(['t8b2pj', 'v5d8nq', 'm6w3ze']);
    expect(view.text).not.toMatch(FULL_PHONE);
    const own = items((await call('/supervisor/distribution?mode=OWN', SUPERVISOR)).json);
    expect(own.map((item) => item.code)).toEqual(['m6w3ze']);
    expect(own[0]?.operators).toEqual([expect.objectContaining({ id: 'U-5704', name: 'Shahnoza Qodirova', availability: 'ACTIVE' })]);
    expect((await call('/supervisor/distribution?mode=ALL', SUPERVISOR)).status).toBe(400);
    // Sotuvchi saqlagan rejim nazoratchida darhol ko'rinadi.
    await put('331', { mode: 'SELECTED', operatorIds: ['U-1058'] });
    expect(items((await call('/supervisor/distribution?mode=SELECTED', SUPERVISOR)).json).map((item) => item.sellerName)).toContain('Jasur Toshmatov');

    const candidates = items((await call('/supervisor/distribution/operators', SUPERVISOR)).json);
    expect(candidates.map((item) => item.id)).toEqual(expect.arrayContaining(['U-0003', 'U-1058', 'U-5701']));
    const create = (body: Record<string, unknown>) => call('/supervisor/operator-groups', SUPERVISOR, { method: 'POST', body });
    expect((await create({ name: 'A', note: 'x'.repeat(201), operatorIds: [], extra: 1 })).json.details?.map((item) => item.field)).toEqual(['name', 'note', 'operatorIds', 'extra']);
    expect((await create({ name: 'Kechki smena', note: null, operatorIds: ['U-1058'] })).json.errorCode).toBe('GROUP_NAME_TAKEN');
    expect((await create({ name: 'Yangi guruh', note: null, operatorIds: ['U-9999'] })).status).toBe(400);
    const created = await create({ name: '  Tungi navbat ', note: '', operatorIds: ['U-1058', 'U-5701'] });
    expect(created).toMatchObject({ status: 201, json: { data: { name: 'Tungi navbat', note: null, createdBy: 'Rustam Qodirov' } } });
    const groups = items((await call('/supervisor/operator-groups', SUPERVISOR)).json);
    expect(groups.map((item) => item.name)).toEqual(['Tungi navbat', 'Kechki smena', 'Rus tilli lidlar']);
    const id = String((created.json.data as Row | undefined)?.id);
    expect((await call(`/supervisor/operator-groups/${id}`, SUPERVISOR, { method: 'DELETE' })).status).toBe(200);
    expect((await call(`/supervisor/operator-groups/${id}`, SUPERVISOR, { method: 'DELETE' })).status).toBe(404);
  });
});
