import { describe, expect, it } from 'vitest';
import { pushMockNotification, pushMockSellerOrderNotification } from './common';
import { MOCK_TELEGRAM_BOT_TEXT, mockTelegramDelivery, mockTelegramSent, mockTelegramStart, mockTelegramUpdate, runMockTelegramDispatch, withoutFreeText } from './telegramBot';

/**
 * FE-59 mocki backend BE-84 (22a9115) bilan bir xil javob berishi (QOIDALAR: mock = backend): rollar, konvert, havola,
 * `/start`, `/stop`, bloklash, tur belgisi validatsiyasi va navbat qoidalari. Real javoblar 23.12.2026 da lokal backenddan
 * olingan (real/fe59-check.mjs).
 */
const URL_BASE = 'http://localhost/api/v1/notifications/telegram';
const SELLER = 'mock.900000001';
const WHOLESALER = 'mock.900000002';
const ADMIN = 'mock.900000007';

type Json = { data?: Record<string, unknown>; message?: string | string[]; errorCode?: string; details?: Array<{ field: string; error: string }> };

async function call(path: string, token: string, init: { method?: string; body?: unknown; cookie?: string } = {}) {
  const response = await globalThis.fetch(`${URL_BASE}${path}`, {
    method: init.method ?? 'GET',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.cookie ? { Cookie: init.cookie } : {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  return { status: response.status, json: (await response.json()) as Json };
}

describe('telegram mock = backend', () => {
  it('holat: sotuvchi va optovik turlari backend tartibida, ulanmagan; boshqa rol — 403', async () => {
    const seller = await call('', SELLER);
    expect(seller.status).toBe(200);
    expect(seller.json.data).toEqual({
      available: true, status: 'NOT_LINKED', username: null, linkedAt: null, disconnectedAt: null, disconnectReason: null,
      topics: [
        { key: 'new_sale', title: 'Yangi sotuv', enabled: true },
        { key: 'delivered', title: 'Buyurtma yetkazildi', enabled: true },
        { key: 'refused', title: 'Buyurtma rad etildi', enabled: true },
        { key: 'payout', title: 'To‘lovlar', enabled: true },
        { key: 'offer', title: 'Offer tugashi va narxi', enabled: true },
        { key: 'measure', title: 'Ogohlantirish va choralar', enabled: true },
      ],
    });
    const wholesaler = await call('', WHOLESALER);
    expect((wholesaler.json.data?.topics as Array<{ key: string }>).map((topic) => topic.key)).toEqual(['payout', 'inbound', 'stock', 'lot_return', 'product', 'account']);
    for (const [method, path] of [['GET', ''], ['POST', '/link'], ['DELETE', ''], ['PATCH', '/topics/new_sale']]) {
      const denied = await call(path, ADMIN, { method, body: method === 'PATCH' ? { enabled: false } : undefined });
      expect(denied).toMatchObject({ status: 403, json: { errorCode: 'FORBIDDEN', message: 'Bu amal uchun ruxsat yetarli emas' } });
    }
  });

  it('bot o‘chiq: available false, havola 503 TELEGRAM_NOT_CONFIGURED (matn yashirilgan); Telegram javob bermadi — TELEGRAM_UNAVAILABLE', async () => {
    expect((await call('', SELLER, { cookie: 'mockTelegram=off' })).json.data?.available).toBe(false);
    expect(await call('/link', SELLER, { method: 'POST', cookie: 'mockTelegram=off' })).toMatchObject({ status: 503, json: { errorCode: 'TELEGRAM_NOT_CONFIGURED', message: 'Ichki xato. Birozdan so‘ng qayta urinib ko‘ring' } });
    expect(await call('/link', SELLER, { method: 'POST', cookie: 'mockTelegram=down' })).toMatchObject({ status: 503, json: { errorCode: 'TELEGRAM_UNAVAILABLE' } });
  });

  it('havola → /start → ACTIVE; takror /start shu chatdan — «allaqachon», boshqa chatdan — «eskirgan»; yangi havola eskisini bekor qiladi', async () => {
    const first = await call('/link', SELLER, { method: 'POST' });
    expect(first.status).toBe(200);
    const firstUrl = String(first.json.data?.url);
    expect(firstUrl).toMatch(/^https:\/\/t\.me\/elchi_market_bot\?start=[A-Za-z0-9_-]{43}$/);
    const second = String((await call('/link', SELLER, { method: 'POST' })).json.data?.url);
    expect(mockTelegramStart(firstUrl, { chatId: '501', username: 'jasur_t' })).toBe(MOCK_TELEGRAM_BOT_TEXT.invalidLink);
    expect(mockTelegramStart(second, { chatId: '501', username: 'jasur_t' })).toBe(MOCK_TELEGRAM_BOT_TEXT.linked);
    expect(mockTelegramStart(second, { chatId: '501' })).toBe(MOCK_TELEGRAM_BOT_TEXT.alreadyLinked);
    expect(mockTelegramStart(second, { chatId: '777' })).toBe(MOCK_TELEGRAM_BOT_TEXT.invalidLink);
    expect(mockTelegramUpdate({ kind: 'START', chatId: '501' })).toBe(MOCK_TELEGRAM_BOT_TEXT.help);
    const status = await call('', SELLER);
    expect(status.json.data).toMatchObject({ status: 'ACTIVE', username: 'jasur_t', disconnectReason: null });
    expect(typeof status.json.data?.linkedAt).toBe('string');
  });

  it('boshqa kabinetga ulangan chat — «boshqa kabinetga ulangan», token sarflanmaydi', async () => {
    const seller = String((await call('/link', SELLER, { method: 'POST' })).json.data?.url);
    mockTelegramStart(seller, { chatId: '600' });
    const wholesaler = String((await call('/link', WHOLESALER, { method: 'POST' })).json.data?.url);
    expect(mockTelegramStart(wholesaler, { chatId: '600' })).toBe(MOCK_TELEGRAM_BOT_TEXT.chatTaken);
    expect(mockTelegramStart(wholesaler, { chatId: '601' })).toBe(MOCK_TELEGRAM_BOT_TEXT.linked);
  });

  it('uzish: kabinetdan — CABINET, botda /stop — BOT, bloklash — BLOCKED; turlar sozlamasi qoladi', async () => {
    await call('/topics/payout', SELLER, { method: 'PATCH', body: { enabled: false } });
    const url = String((await call('/link', SELLER, { method: 'POST' })).json.data?.url);
    mockTelegramStart(url, { chatId: '700', username: 'a' });
    const off = await call('', SELLER, { method: 'DELETE' });
    expect(off.status).toBe(200);
    expect(off.json.data).toMatchObject({ status: 'DISCONNECTED', username: null, disconnectReason: 'CABINET' });
    expect((off.json.data?.topics as Array<{ key: string; enabled: boolean }>).find((topic) => topic.key === 'payout')?.enabled).toBe(false);
    // ulanmagan foydalanuvchi uzsa — holat o'zgarmaydi
    expect((await call('', WHOLESALER, { method: 'DELETE' })).json.data).toMatchObject({ status: 'NOT_LINKED', disconnectedAt: null });

    mockTelegramStart(String((await call('/link', SELLER, { method: 'POST' })).json.data?.url), { chatId: '700' });
    expect(mockTelegramUpdate({ kind: 'STOP', chatId: '700' })).toBe(MOCK_TELEGRAM_BOT_TEXT.stopped);
    expect(mockTelegramUpdate({ kind: 'STOP', chatId: '700' })).toBe(MOCK_TELEGRAM_BOT_TEXT.notLinked);
    expect((await call('', SELLER)).json.data).toMatchObject({ status: 'DISCONNECTED', disconnectReason: 'BOT' });

    mockTelegramStart(String((await call('/link', SELLER, { method: 'POST' })).json.data?.url), { chatId: '700' });
    expect(mockTelegramUpdate({ kind: 'BLOCKED', chatId: '700' })).toBeNull();
    expect((await call('', SELLER)).json.data).toMatchObject({ status: 'DISCONNECTED', disconnectReason: 'BLOCKED' });
  });

  it('havola daqiqasiga 5 ta — 6-si 429', async () => {
    for (let index = 0; index < 5; index += 1) expect((await call('/link', WHOLESALER, { method: 'POST' })).status).toBe(200);
    expect(await call('/link', WHOLESALER, { method: 'POST' })).toMatchObject({ status: 429, json: { errorCode: 'RATE_LIMITED' } });
  });

  it('tur belgisi: boolean emas va ortiqcha maydon — 400 (backend matni), begona tur — 404', async () => {
    expect(await call('/topics/new_sale', SELLER, { method: 'PATCH', body: { enabled: 'x' } })).toMatchObject({ status: 400, json: { errorCode: 'VALIDATION_ERROR', message: ['enabled must be a boolean value'], details: [{ field: 'enabled', error: 'enabled must be a boolean value' }] } });
    expect((await call('/topics/new_sale', SELLER, { method: 'PATCH', body: {} })).json.message).toEqual(['enabled must be a boolean value']);
    expect((await call('/topics/new_sale', SELLER, { method: 'PATCH', body: { enabled: true, extra: 1 } })).json.message).toEqual(['property extra should not exist']);
    expect(await call('/topics/inbound', SELLER, { method: 'PATCH', body: { enabled: false } })).toMatchObject({ status: 404, json: { errorCode: 'NOT_FOUND', message: 'Xabar turi topilmadi' } });
    expect((await call('/topics/nope', WHOLESALER, { method: 'PATCH', body: { enabled: false } })).status).toBe(404);
    const done = await call('/topics/inbound', WHOLESALER, { method: 'PATCH', body: { enabled: false } });
    expect((done.json.data?.topics as Array<{ key: string; enabled: boolean }>).find((topic) => topic.key === 'inbound')?.enabled).toBe(false);
  });

  it('navbat: ulangandan keyingi xabar ketadi, o‘chirilgan tur — SKIPPED, uzilgandan keyin — yo‘q; sabab Telegram’ga ketmaydi', async () => {
    const url = String((await call('/link', SELLER, { method: 'POST' })).json.data?.url);
    mockTelegramStart(url, { chatId: '900' });
    const sale = pushMockSellerOrderNotification({ status: 'CONFIRMED', orderId: '1183', orderNumber: 'L-1183', productName: 'Simsiz quloqchinlar', streamCode: 'k7m2qa', fee: 65_000, createdAt: new Date(Date.now() + 1000).toISOString() });
    expect(runMockTelegramDispatch().map((item) => item.notificationId)).toEqual([sale.id]);
    expect(mockTelegramSent('900').at(-1)?.text).toBe('<b>Yangi sotuv</b>\nL-1183 · Simsiz quloqchinlar ×1. Sotuvchi haqi: 65 000 so‘m');
    expect(mockTelegramDelivery(sale.id)).toBe('SENT');
    expect(runMockTelegramDispatch()).toEqual([]);

    await call('/topics/delivered', SELLER, { method: 'PATCH', body: { enabled: false } });
    const delivered = pushMockSellerOrderNotification({ status: 'DELIVERED', orderId: '1184', orderNumber: 'L-1184', productName: 'Choynak', streamCode: 'k7m2qa', fee: 40_000, createdAt: new Date(Date.now() + 2000).toISOString() });
    expect(runMockTelegramDispatch()).toEqual([]);
    expect(mockTelegramDelivery(delivered.id)).toBe('SKIPPED');

    const warning = pushMockNotification({ userId: 'U-0001', type: 'fraud_measure', title: 'Ogohlantirish', body: 'Sahifa k7m2qa bo‘yicha ogohlantirish. Sabab: mijoz Aliyev 90 123 45 67 shikoyat qildi', isRead: false, data: { reason: 'mijoz Aliyev 90 123 45 67 shikoyat qildi' }, createdAt: new Date(Date.now() + 3000).toISOString() });
    expect(runMockTelegramDispatch().at(0)?.text).toBe('<b>Ogohlantirish</b>\nSahifa k7m2qa bo‘yicha ogohlantirish. Sabab — kabinetda.');
    expect(mockTelegramDelivery(warning.id)).toBe('SENT');

    await call('', SELLER, { method: 'DELETE' });
    const after = pushMockSellerOrderNotification({ status: 'CONFIRMED', orderId: '1185', orderNumber: 'L-1185', productName: 'Tarozi', streamCode: 'k7m2qa', fee: 30_000, createdAt: new Date(Date.now() + 4000).toISOString() });
    expect(runMockTelegramDispatch()).toEqual([]);
    expect(mockTelegramDelivery(after.id)).toBeNull();
  });

  it('withoutFreeText: «Izoh:» ham, shablonsiz sabab ham kesiladi', () => {
    expect(withoutFreeText('Rad etildi. Izoh: Toshkent, Chilonzor 5', null)).toBe('Rad etildi. Sabab — kabinetda.');
    expect(withoutFreeText('Bloklandi — soxta lidlar', 'soxta lidlar')).toBe('Bloklandi — Sabab — kabinetda.');
    expect(withoutFreeText('Pul o‘tkazildi', null)).toBe('Pul o‘tkazildi');
  });
});
