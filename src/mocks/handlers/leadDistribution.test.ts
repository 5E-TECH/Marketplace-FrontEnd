import { describe, expect, it } from 'vitest';
import { db } from '../db';
import { leaveMockMarket } from '../leadDistributionStore';
import { mockStreamOf } from './operator';

/**
 * FE-56 mocki taklif (docs/api-taklif/fe-56-lid-taqsimoti.md) bo'yicha backend uslubida javob berishi (QOIDALAR: mock =
 * backend): rollar, `forbidNonWhitelisted`, maydon xatolari, o'z operatori chegaralari, navbat qoidasi (TC4) va
 * bozordan chiqqan operator (TC2). Mijoz raqami javoblarda yo'q (mezon 2).
 */
const API = 'http://localhost/api/v1';
const JASUR = 'mock.900000001';
const SEVARA = 'mock.900000010';
const SUPERVISOR = 'mock.900000004';
const ADMIN = 'mock.900000007';
const SARDOR = 'mock.900005701';
const AZIZ = 'mock.900005710';

type Json = { data?: Record<string, unknown>; message?: string | string[]; errorCode?: string; details?: Array<{ field: string; error: string }> };

async function call(path: string, token: string | null, init: { method?: string; body?: unknown } = {}) {
  const response = await globalThis.fetch(`${API}${path}`, {
    method: init.method ?? 'GET',
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const text = await response.text();
  return { status: response.status, json: (text ? JSON.parse(text) : {}) as Json, text };
}

const put = (streamId: string, body: unknown, token = JASUR) => call(`/affiliate/streams/${streamId}/distribution`, token, { method: 'PUT', body });
const items = (json: Json) => (json.data?.items ?? []) as Array<Record<string, unknown>>;
const FULL_PHONE = /\+?998\d{9}/;

describe('leadDistribution mock = taklif backend', () => {
  it('rollar: sotuvchi yo‘llari faqat AFFILIATE, nazoratchi yo‘llari SUPERVISOR/ADMIN, kirmagan — 401', async () => {
    expect((await call('/affiliate/operators', null)).status).toBe(401);
    expect((await call('/affiliate/operators', SUPERVISOR)).status).toBe(403);
    expect((await call('/affiliate/own-operators', ADMIN)).status).toBe(403);
    expect((await call('/supervisor/distribution', JASUR)).status).toBe(403);
    expect((await call('/supervisor/operator-groups', SARDOR)).status).toBe(403);
    expect((await call('/supervisor/distribution', ADMIN)).status).toBe(200);
    // Guruh yaratish va o'chirish — faqat nazoratchi.
    expect((await call('/supervisor/operator-groups', ADMIN, { method: 'POST', body: { name: 'Test', note: null, operatorIds: ['U-1058'] } })).status).toBe(403);
  });

  it('katalog: faqat bozorda faol va egasiz YaTT operatorlar, reyting bo‘yicha; telefon yo‘q', async () => {
    const catalogue = await call('/affiliate/operators', JASUR);
    expect(catalogue.status).toBe(200);
    // Aziz va Farrux — o'z operatorlari, Malika/Shahnoza — tekshiruvda, Bekzod — rad etilgan, Javohir — eski shartnoma.
    expect(items(catalogue.json).map((item) => item.name)).toEqual(['Sardor Aliyev', 'Ulug‘bek Nazarov', 'Dildora Yusupova', 'Nigora Rasulova', 'Mohira Saidova']);
    expect(catalogue.text).not.toMatch(FULL_PHONE);
    expect(items((await call('/affiliate/operators?sort=CALLS&search=dil', JASUR)).json).map((item) => item.id)).toEqual(['U-5707']);
    expect((await call('/affiliate/operators?sort=NAME&phone=1', JASUR)).json.details?.map((item) => item.field)).toEqual(['phone']);
    expect((await call('/affiliate/operators?sort=NAME', JASUR)).json.details?.map((item) => item.field)).toEqual(['sort']);
  });

  it('TC1: SELECTED, 2 operator → saqlandi va sahifalar ro‘yxatida ko‘rinadi (mezon 1); rejimsiz sahifa — umumiy navbat (mezon 3)', async () => {
    const before = items((await call('/affiliate/streams', JASUR)).json);
    expect(before.map((item) => item.distribution)).toEqual([
      { mode: 'ALL', operatorCount: 0, operatorNames: [], unavailable: 0 },
      { mode: 'ALL', operatorCount: 0, operatorNames: [], unavailable: 0 },
    ]);
    const saved = await put('332', { mode: 'SELECTED', operatorIds: ['U-5701', 'U-5707'] });
    expect(saved.status).toBe(200);
    expect(saved.json.data).toMatchObject({ streamId: '332', mode: 'SELECTED', fallbackMinutes: 15, operators: [{ id: 'U-5701', availability: 'ACTIVE' }, { id: 'U-5707', availability: 'ACTIVE' }] });
    expect((await call('/affiliate/streams/332/distribution', JASUR)).json.data).toMatchObject({ mode: 'SELECTED' });
    const after = items((await call('/affiliate/streams', JASUR)).json).find((item) => item.id === '332');
    expect(after?.distribution).toEqual({ mode: 'SELECTED', operatorCount: 2, operatorNames: ['Sardor Aliyev', 'Dildora Yusupova'], unavailable: 0 });
    // Umumiy navbatga qaytarish.
    expect((await put('332', { mode: 'ALL', operatorIds: [] })).json.data).toMatchObject({ mode: 'ALL', operators: [] });
  });

  it('PUT tekshiruvlari: rejim, bo‘sh/ortiqcha ro‘yxat, ortiqcha maydon, o‘zgasining sahifasi, bozorda yo‘q operator', async () => {
    expect((await put('332', { mode: 'BEST', operatorIds: [], note: 'x' })).json.details?.map((item) => item.field)).toEqual(['mode', 'note']);
    expect((await put('332', { mode: 'SELECTED', operatorIds: [] })).json.details?.map((item) => item.field)).toEqual(['operatorIds']);
    expect((await put('332', { mode: 'ALL', operatorIds: ['U-5701'] })).status).toBe(400);
    expect((await put('332', { mode: 'SELECTED', operatorIds: ['U-5701', 'U-5701'] })).status).toBe(400);
    const eleven = Array.from({ length: 11 }, (_, index) => `U-${(5701 + index).toString()}`);
    expect((await put('332', { mode: 'SELECTED', operatorIds: eleven })).json.details?.[0]?.error).toMatch(/no more than 10/);
    // Sevara Y. ning sahifasi emas — 404.
    expect((await put('332', { mode: 'ALL', operatorIds: [] }, SEVARA)).json).toMatchObject({ errorCode: 'NOT_FOUND', message: 'Sahifa bu sotuvchiniki emas' });
    // Javohir — shartnomaning yangi versiyasini qabul qilmagan; Aziz — boshqa (o'z) operator, katalogda yo'q.
    expect((await put('332', { mode: 'SELECTED', operatorIds: ['U-5705'] })).json.errorCode).toBe('OPERATOR_NOT_AVAILABLE');
    expect((await put('332', { mode: 'SELECTED', operatorIds: ['U-5710'] })).json.errorCode).toBe('OPERATOR_NOT_AVAILABLE');
    // Shtatdagi operator — bozorda emas.
    expect((await put('332', { mode: 'SELECTED', operatorIds: ['U-1058'] })).json.errorCode).toBe('OPERATOR_NOT_AVAILABLE');
    // Boshqa sotuvchining o'z operatori (Farrux — Sherzod A. niki) — 400.
    expect((await put('332', { mode: 'OWN', operatorIds: ['U-5708'] })).json.errorCode).toBe('OPERATOR_NOT_OWN');
    // To'xtatilgan sahifa — 409.
    const stream = db.streams.find((item) => item.id === '332');
    if (stream) stream.status = 'STOPPED';
    expect((await put('332', { mode: 'ALL', operatorIds: [] })).json.errorCode).toBe('STREAM_STOPPED');
  });

  it('o‘z operatori: qo‘shish (raqam bilan), xatolar, o‘chirish — OWN sahifa umumiy navbatga qaytadi', async () => {
    const list = await call('/affiliate/own-operators', JASUR);
    expect(items(list.json)).toEqual([expect.objectContaining({ id: 'U-5710', name: 'Aziz Rahmonov', phoneLast4: '5710', availability: 'ACTIVE', streams: 0 })]);
    expect(list.text).not.toMatch(FULL_PHONE);
    const add = (phone: unknown, extra: Record<string, unknown> = {}) => call('/affiliate/own-operators', JASUR, { method: 'POST', body: { phone, ...extra } });
    expect((await add('+99890123')).json.details?.map((item) => item.field)).toEqual(['phone']);
    expect((await add('+998900005711', { name: 'x' })).json.details?.map((item) => item.field)).toEqual(['name']);
    expect((await add('+998901234567')).json).toMatchObject({ errorCode: 'OPERATOR_NOT_FOUND' });
    expect((await add('+998900000003')).json.errorCode).toBe('OPERATOR_IS_STAFF');
    expect((await add('+998900005710')).json.errorCode).toBe('OPERATOR_ALREADY_ADDED');
    expect((await add('+998900005708')).json.errorCode).toBe('OPERATOR_TAKEN');
    const created = await add('+998 90 000 57 11');
    expect(created).toMatchObject({ status: 201, json: { data: { id: 'U-5711', name: 'Mohira Saidova', phoneLast4: '5711' } } });
    // Endi Mohira katalogda yo'q (o'z operatori faqat bir sotuvchiniki).
    expect(items((await call('/affiliate/operators', SEVARA)).json).map((item) => item.id)).not.toContain('U-5711');
    // Tekshiruvdagi operator — qo'shiladi, lekin lid ololmaydi.
    expect((await add('+998900005702')).json.data).toMatchObject({ availability: 'NOT_APPROVED' });
    expect((await put('331', { mode: 'OWN', operatorIds: ['U-5702'] })).json.errorCode).toBe('OPERATOR_NOT_AVAILABLE');
    await add('+998900005704');
    await add('+998900005703');
    expect((await add('+998900005709')).json.errorCode).toBe('OWN_OPERATOR_LIMIT');

    expect((await put('331', { mode: 'OWN', operatorIds: ['U-5711'] })).status).toBe(200);
    expect(items((await call('/affiliate/own-operators', JASUR)).json).find((item) => item.id === 'U-5711')).toMatchObject({ streams: 1 });
    expect((await call('/affiliate/own-operators/U-5711', JASUR, { method: 'DELETE' })).json.data).toEqual({ removed: true, streamsReset: 1 });
    expect((await call('/affiliate/streams/331/distribution', JASUR)).json.data).toMatchObject({ mode: 'ALL', operators: [] });
    expect((await call('/affiliate/own-operators/U-5711', JASUR, { method: 'DELETE' })).status).toBe(404);
  });

  it('TC4: sotuvchi o‘z operatorini tanladi → sahifa lidini faqat shu operator oladi', async () => {
    expect((await put('331', { mode: 'OWN', operatorIds: ['U-5710'] })).status).toBe(200);
    db.operator.maxBookings = 100;
    expect((await call('/operator/state', SARDOR, { method: 'PUT', body: { state: 'ONLINE' } })).status).toBe(200);
    const sardor: string[] = [];
    for (let step = 0; step < 60; step += 1) {
      const next = await call('/operator/leads/next', SARDOR, { method: 'POST' });
      if (next.status !== 200) {
        expect(next.json.errorCode).toBe('LEAD_QUEUE_EMPTY');
        break;
      }
      sardor.push(String(next.json.data?.id));
    }
    expect(sardor.length).toBeGreaterThan(0);
    expect(sardor.map(mockStreamOf)).not.toContain('k7m2qa');
    const aziz = await call('/operator/leads/next', AZIZ, { method: 'POST' });
    expect(aziz.status).toBe(200);
    expect(mockStreamOf(String(aziz.json.data?.id))).toBe('k7m2qa');
  });

  it('TC2: operator bozordan chiqdi → sahifada holati LEFT_MARKET, ro‘yxatda «lid ololmaydi» soni; hammasi chiqsa — lid umumiy navbatga', async () => {
    expect((await put('332', { mode: 'SELECTED', operatorIds: ['U-5701', 'U-5707'] })).status).toBe(200);
    leaveMockMarket('U-5707');
    expect((await call('/affiliate/streams/332/distribution', JASUR)).json.data).toMatchObject({
      operators: [{ id: 'U-5701', availability: 'ACTIVE' }, { id: 'U-5707', availability: 'LEFT_MARKET' }],
    });
    expect(items((await call('/affiliate/streams', JASUR)).json).find((item) => item.id === '332')?.distribution).toMatchObject({ unavailable: 1 });
    // Chiqqan operator katalogda yo'q va qayta saqlashda rad etiladi.
    expect(items((await call('/affiliate/operators', JASUR)).json).map((item) => item.id)).not.toContain('U-5707');
    expect((await put('332', { mode: 'SELECTED', operatorIds: ['U-5701', 'U-5707'] })).json.errorCode).toBe('OPERATOR_NOT_AVAILABLE');
    expect((await put('332', { mode: 'SELECTED', operatorIds: ['U-5701'] })).status).toBe(200);
  });

  it('nazoratchi: rejimlar soni, cheklangan sahifalar (mijoz ma’lumotisiz), guruh yaratish va o‘chirish', async () => {
    const view = await call('/supervisor/distribution', SUPERVISOR);
    expect(view.status).toBe(200);
    expect(view.json.data).toMatchObject({ fallbackMinutes: 15, total: 3 });
    const modes = view.json.data?.modes as Array<{ mode: string; pages: number }>;
    expect(modes.map((item) => [item.mode, item.pages > 0])).toEqual([['ALL', true], ['SELECTED', true], ['OWN', true]]);
    expect(items(view.json).map((item) => item.code)).toEqual(['t8b2pj', 'v5d8nq', 'm6w3ze']);
    expect(view.text).not.toMatch(FULL_PHONE);
    expect(items((await call('/supervisor/distribution?mode=OWN', SUPERVISOR)).json).map((item) => item.code)).toEqual(['m6w3ze']);
    expect((await call('/supervisor/distribution?mode=ALL', SUPERVISOR)).status).toBe(400);
    // Sotuvchi saqlagan rejim nazoratchida darhol ko'rinadi.
    await put('331', { mode: 'OWN', operatorIds: ['U-5710'] });
    expect(items((await call('/supervisor/distribution?mode=OWN', SUPERVISOR)).json).map((item) => item.sellerName)).toContain('Jasur Toshmatov');

    const candidates = items((await call('/supervisor/distribution/operators', SUPERVISOR)).json);
    expect(candidates.some((item) => item.kind === 'STAFF')).toBe(true);
    expect(candidates.some((item) => item.kind === 'INDEPENDENT')).toBe(true);
    const create = (body: Record<string, unknown>) => call('/supervisor/operator-groups', SUPERVISOR, { method: 'POST', body });
    expect((await create({ name: 'A', note: 'x'.repeat(201), operatorIds: [], extra: 1 })).json.details?.map((item) => item.field)).toEqual(['name', 'note', 'operatorIds', 'extra']);
    expect((await create({ name: 'Kechki smena', note: null, operatorIds: ['U-1058'] })).json.errorCode).toBe('GROUP_NAME_TAKEN');
    expect((await create({ name: 'Yangi guruh', note: null, operatorIds: ['U-9999'] })).status).toBe(400);
    const created = await create({ name: '  Tungi navbat ', note: '', operatorIds: ['U-1058', 'U-5701'] });
    expect(created).toMatchObject({ status: 201, json: { data: { name: 'Tungi navbat', note: null, createdBy: 'Rustam Qodirov' } } });
    const groups = items((await call('/supervisor/operator-groups', SUPERVISOR)).json);
    expect(groups.map((item) => item.name)).toEqual(['Tungi navbat', 'Kechki smena', 'Rus tilli lidlar']);
    const id = String(created.json.data?.id);
    expect((await call(`/supervisor/operator-groups/${id}`, SUPERVISOR, { method: 'DELETE' })).status).toBe(200);
    expect((await call(`/supervisor/operator-groups/${id}`, SUPERVISOR, { method: 'DELETE' })).status).toBe(404);
  });
});
