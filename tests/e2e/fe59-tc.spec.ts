import { expect, test, type Browser, type BrowserContext, type Page, type Request } from '@playwright/test';
import { resetMockNotifications, pushMockSellerOrderNotification, pushMockNotification } from '../../src/mocks/handlers/common';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import {
  MOCK_TELEGRAM_BOT_TEXT,
  mockTelegramDelivery,
  mockTelegramSent,
  mockTelegramStart,
  mockTelegramUpdate,
  runMockTelegramDispatch,
} from '../../src/mocks/handlers/telegramBot';
import { setMockNow } from '../../src/mocks/mockClock';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-59 «Bildirishnoma sozlamalari va Telegram ulash» (SOT-10, TZ 6.12; umumiy-bildirishnoma-sozlama №51 — taxta
 * chizilmagan, sotuvchi-profil / optovik-profil kartalari uslubida). Mock = real BE-84 (backend 22a9115):
 * `GET|DELETE /notifications/telegram`, `POST …/link`, `PATCH …/topics/{topic}` — faqat AFFILIATE va WHOLESALER.
 * Telegram tomoni (webhook) — `mockTelegramStart` / `mockTelegramUpdate` (botda «Start», `/stop`, bloklash), navbat
 * ishchisi — `runMockTelegramDispatch`, botdan ketgan xabarlar — `mockTelegramSent`.
 * Namuna vaqti — 23.12.2026, 14:37 (Toshkent). Sotuvchi — Jasur Toshmatov (900000001), optovik — Namuna Savdo MChJ
 * (900000002), admin — 900000007, moliya — 900000006.
 */
const NOW = Date.parse('2026-12-23T09:37:00Z');
const STATUS = '/notifications/telegram';
const BOT_URL = /^https:\/\/t\.me\/elchi_market_bot\?start=[A-Za-z0-9_-]{43}$/;

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context, page }) => {
  test.setTimeout(90_000);
  await installMockApi(context);
  resetMockNotifications(NOW);
  setMockNow(NOW);
  await page.clock.setFixedTime(NOW);
  // Telegram havolasi tashqariga chiqmasin: «Telegramni ochish» — bot sahifasi o'rnida oddiy sahifa.
  await context.route('https://t.me/**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>Telegram</title><p>elchi_market_bot</p>' }));
});

async function loginSeller(page: Page, phone = '900000001') {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(phone === '900000002' ? /\/wholesaler$/ : /\/affiliate$/);
}

async function loginStaff(page: Page, phone: string) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Ikkinchi foydalanuvchi — o'sha mock bazada (reset yo'q). */
async function secondPage(browser: Browser, viewport = { width: 1440, height: 1000 }) {
  const context = await browser.newContext({ viewport });
  await installMockApi(context, { reset: false });
  const page = await context.newPage();
  await page.clock.setFixedTime(NOW);
  return page;
}

/** Server javobi — sahifa o'zi ishlatadigan sessiya bilan. */
async function api<T>(page: Page, path: string, init: { method?: string; body?: unknown } = {}): Promise<{ status: number; body: T; message: unknown; errorCode: unknown }> {
  return page.evaluate(async ({ url, method, body }) => {
    const token = sessionStorage.getItem('elchi_access_token');
    const response = await fetch(url, {
      method,
      credentials: 'include',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = (await response.json().catch(() => null)) as { data?: unknown; message?: unknown; errorCode?: unknown } | null;
    return {
      status: response.status,
      body: (json && typeof json === 'object' && 'data' in json ? json.data : json) as T,
      message: json && typeof json === 'object' ? json.message : null,
      errorCode: json && typeof json === 'object' ? json.errorCode : null,
    };
  }, { url: `/api/v1${path}`, method: init.method ?? 'GET', body: init.body });
}

interface StatusDto { available: boolean; status: string; username: string | null; linkedAt: string | null; disconnectReason: string | null; topics: Array<{ key: string; title: string; enabled: boolean }> }

async function scenario(context: BrowserContext, value: string) {
  await context.addCookies([{ name: 'mockTelegram', value, url: test.info().project.use.baseURL }]);
}

const card = (page: Page) => page.getByTestId('tg-card');
const toast = (page: Page) => page.locator('.ant-message-notice').last();
const isStatusGet = (request: Request) => request.method() === 'GET' && new URL(request.url()).pathname === `/api/v1${STATUS}`;

async function noHorizontalScroll(page: Page) {
  const size = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(size.scroll).toBeLessThanOrEqual(size.client);
}

/** Sotuvchini API orqali ulash (havola + botda «Start»); ulangan vaqt — namuna vaqti (14:37). */
async function connectViaApi(page: Page, chat = { chatId: '510001', username: 'jasur_savdo' }) {
  setMockNow(NOW);
  const link = await api<{ url: string }>(page, `${STATUS}/link`, { method: 'POST' });
  expect(link.status).toBe(200);
  expect(mockTelegramStart(link.body.url, chat)).toBe(MOCK_TELEGRAM_BOT_TEXT.linked);
}

test('TC1 «Ulash» → QR va havola, botda /start → «Ulangan» (profil sahifasi)', async ({ page }) => {
  await loginSeller(page);
  await page.goto('/profile');
  await expect(card(page)).toHaveAttribute('data-state', 'notLinked');
  await expect(card(page).getByTestId('tg-status')).toHaveText('Ulanmagan');
  await expect(card(page)).toContainText('Kabinet xabarlari Telegram’ga ham keladi — odatda bir daqiqa ichida.');
  await expect(card(page).getByTestId('tg-settings-link')).toHaveText('Xabar turlari: 6 / 6 yoqilgan');

  const linkResponse = page.waitForResponse((response) => response.url().endsWith(`${STATUS}/link`) && response.request().method() === 'POST');
  await card(page).getByRole('button', { name: 'Telegramni ulash' }).click();
  expect((await linkResponse).status()).toBe(200);

  const dialog = page.getByTestId('tg-link-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Telegramni ulash' })).toBeVisible();
  await expect(dialog.getByRole('img', { name: 'Telegram bot havolasining QR kodi' }).locator('svg')).toBeVisible();
  const open = dialog.getByRole('link', { name: 'Telegramni ochish' });
  const href = await open.getAttribute('href');
  expect(href).toMatch(BOT_URL);
  await expect(open).toHaveAttribute('target', '_blank');
  await expect(open).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(dialog.getByRole('button', { name: 'Havolani nusxalash' })).toBeVisible();
  await expect(dialog.getByTestId('tg-link-wait')).toContainText('Botda «Start» kutilmoqda…');
  // Mock soati real vaqtda oqadi (kirish bir necha soniya) — qolgan vaqt 10:00 atrofida.
  await expect(dialog.getByTestId('tg-link-wait')).toContainText(/Havola 14:47 gacha amal qiladi · (?:10:0\d|9:5\d) qoldi/);
  await expect(dialog).toContainText('Havola bir martalik — boshqa odamga bermang');

  // Botda «Start» (webhook `/start <token>`) — bot «Ulandi» deydi, kabinet o'zi «Ulangan» bo'ladi.
  setMockNow(NOW);
  expect(mockTelegramStart(String(href), { chatId: '510001', username: 'jasur_savdo' })).toBe(MOCK_TELEGRAM_BOT_TEXT.linked);
  await expect(dialog).toBeHidden({ timeout: 10_000 });
  await expect(toast(page)).toContainText('Telegram ulandi: @jasur_savdo');
  await expect(card(page)).toHaveAttribute('data-state', 'active');
  await expect(card(page).getByTestId('tg-status')).toHaveText('Ulangan');
  await expect(card(page).getByTestId('tg-username')).toHaveText('@jasur_savdo');
  await expect(card(page).getByTestId('tg-linked-at')).toHaveText('23.12.2026, 14:37');
  await expect(card(page).getByRole('button', { name: 'Uzish' })).toBeVisible();
  expect((await api<StatusDto>(page, STATUS)).body).toMatchObject({ status: 'ACTIVE', username: 'jasur_savdo' });
});

test('TC2 «Uzish» → tasdiq oynasi, holat «Uzilgan», xabarlar Telegram’ga to‘xtadi', async ({ page }) => {
  await loginSeller(page);
  await connectViaApi(page);
  pushMockSellerOrderNotification({ status: 'CONFIRMED', orderId: '1183', orderNumber: 'L-1183', productName: 'Simsiz quloqchinlar', streamCode: 'k7m2qa', fee: 65_000, createdAt: new Date(NOW + 60_000).toISOString() });
  expect(runMockTelegramDispatch()).toHaveLength(1);

  await page.goto('/profile');
  await expect(card(page)).toHaveAttribute('data-state', 'active');
  await card(page).getByRole('button', { name: 'Uzish' }).click();
  const dialog = page.getByTestId('tg-unlink-dialog');
  await expect(dialog.getByRole('heading', { name: 'Telegramni uzasizmi?' })).toBeVisible();
  await expect(dialog).toContainText('Navbatdagi xabarlar ham yuborilmaydi.');
  // Bekor qilish — hech narsa o'zgarmaydi
  await dialog.getByRole('button', { name: 'Bekor qilish' }).click();
  await expect(dialog).toBeHidden();
  await expect(card(page)).toHaveAttribute('data-state', 'active');

  await card(page).getByRole('button', { name: 'Uzish' }).click();
  setMockNow(NOW);
  const deleted = page.waitForResponse((response) => response.url().endsWith(STATUS) && response.request().method() === 'DELETE');
  await page.getByTestId('tg-unlink-dialog').getByRole('button', { name: 'Uzish' }).click();
  expect((await deleted).status()).toBe(200);
  await expect(page.getByTestId('tg-unlink-dialog')).toBeHidden();
  await expect(toast(page)).toContainText('Telegram uzildi — xabarlar endi faqat kabinetda');
  await expect(card(page)).toHaveAttribute('data-state', 'disconnected');
  await expect(card(page).getByTestId('tg-status')).toHaveText('Uzilgan');
  await expect(card(page).getByTestId('tg-disconnected')).toContainText('Kabinetdan uzildi');
  await expect(card(page).getByTestId('tg-disconnected')).toContainText('Uzilgan vaqti: 23.12.2026, 14:37.');
  await expect(card(page).getByRole('button', { name: 'Qayta ulash' })).toBeVisible();

  // Yangi sotuv — kabinetda bor, Telegram’ga ketmaydi.
  const after = pushMockSellerOrderNotification({ status: 'CONFIRMED', orderId: '1184', orderNumber: 'L-1184', productName: 'Oshxona tarozisi', streamCode: 'k7m2qa', fee: 40_000, createdAt: new Date(NOW + 120_000).toISOString() });
  const sentBefore = mockTelegramSent('510001').length;
  expect(runMockTelegramDispatch()).toEqual([]);
  expect(mockTelegramSent('510001')).toHaveLength(sentBefore);
  expect(mockTelegramDelivery(after.id)).toBeNull();
  expect((await api<{ items: Array<{ id: string }> }>(page, '/notifications?page=1&limit=20')).body.items.map((item) => item.id)).toContain(after.id);
});

test('TC3 ulash holati yangilanadi: havola ochiq — so‘raladi, ulangach to‘xtaydi; botda /stop — oynaga qaytganda «Uzilgan»; havola eskiradi', async ({ page }) => {
  await loginSeller(page);
  await page.goto('/profile');
  await expect(card(page)).toHaveAttribute('data-state', 'notLinked');

  // Oyna yopiq — holat so'ralmaydi.
  const idle: Request[] = [];
  page.on('request', (request) => { if (isStatusGet(request)) idle.push(request); });
  await page.waitForTimeout(4_000);
  expect(idle).toHaveLength(0);

  await card(page).getByRole('button', { name: 'Telegramni ulash' }).click();
  const dialog = page.getByTestId('tg-link-dialog');
  await expect(dialog).toBeVisible();
  await expect.poll(() => idle.length, { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
  const href = String(await dialog.getByRole('link', { name: 'Telegramni ochish' }).getAttribute('href'));
  mockTelegramStart(href, { chatId: '510002', username: null });
  await expect(dialog).toBeHidden({ timeout: 10_000 });
  await expect(toast(page)).toContainText('Telegram ulandi');
  await expect(card(page).getByTestId('tg-username')).toHaveText('Nomi ko‘rsatilmagan');
  const settled = idle.length;
  await page.waitForTimeout(4_500);
  expect(idle.length).toBe(settled);

  // Botda /stop — kabinetga qaytganda (oyna fokusi) holat yangilanadi, sahifa qayta yuklanmaydi.
  expect(mockTelegramUpdate({ kind: 'STOP', chatId: '510002' })).toBe(MOCK_TELEGRAM_BOT_TEXT.stopped);
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  await expect(card(page)).toHaveAttribute('data-state', 'disconnected');
  await expect(card(page).getByTestId('tg-disconnected')).toContainText('Telegram’da /stop yuborildi');

  // Havola 10 daqiqada eskiradi: QR xiralashadi, «Yangi havola» — yangi bir martalik havola.
  setMockNow(NOW);
  await card(page).getByRole('button', { name: 'Qayta ulash' }).click();
  await expect(dialog).toBeVisible();
  const firstHref = String(await dialog.getByRole('link', { name: 'Telegramni ochish' }).getAttribute('href'));
  await page.clock.setFixedTime(NOW + 10 * 60_000 + 5_000);
  setMockNow(NOW + 10 * 60_000 + 5_000);
  await expect(dialog.getByTestId('tg-link-expired')).toContainText('Havola muddati tugadi');
  await expect(dialog.getByTestId('tg-qr')).toContainText('Havola eskirdi');
  await expect(dialog.getByRole('link', { name: 'Telegramni ochish' })).toHaveCount(0);
  expect(mockTelegramStart(firstHref, { chatId: '510002' })).toBe(MOCK_TELEGRAM_BOT_TEXT.invalidLink);
  const renewed = page.waitForResponse((response) => response.url().endsWith(`${STATUS}/link`) && response.request().method() === 'POST');
  await dialog.getByRole('button', { name: 'Yangi havola' }).click();
  expect((await renewed).status()).toBe(200);
  await expect(dialog.getByTestId('tg-link-wait')).toContainText(/Havola 14:57 gacha amal qiladi · (?:10:0\d|9:5\d) qoldi/);
  const secondHref = String(await dialog.getByRole('link', { name: 'Telegramni ochish' }).getAttribute('href'));
  expect(secondHref).not.toBe(firstHref);
  expect(mockTelegramStart(secondHref, { chatId: '510002', username: 'jasur_2' })).toBe(MOCK_TELEGRAM_BOT_TEXT.linked);
  await expect(dialog).toBeHidden({ timeout: 10_000 });
  await expect(card(page).getByTestId('tg-username')).toHaveText('@jasur_2');
});

test('TC4 tur o‘chirildi → botga kelmaydi; kanal va hodisa jadvali, kabinet doim', async ({ page }) => {
  await loginSeller(page);
  await connectViaApi(page);
  await page.goto('/profile');
  await card(page).getByTestId('tg-settings-link').click();
  await expect(page).toHaveURL(/\/profile\/notifications$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Bildirishnoma sozlamalari' })).toBeVisible();

  const table = page.getByTestId('tg-topics');
  await expect(table.getByRole('columnheader')).toHaveText(['Hodisa', 'Kabinet', 'Telegram']);
  const rows = table.getByTestId('tg-topic');
  await expect(rows).toHaveCount(6);
  await expect(rows.locator('th')).toHaveText([
    /^Yangi sotuvOperator buyurtmani tasdiqladi$/, /^Buyurtma yetkazildi/, /^Buyurtma rad etildi/, /^To‘lovlar/, /^Offer tugashi va narxi/, /^Ogohlantirish va choralar/,
  ]);
  const cabinet = table.getByRole('checkbox', { name: 'Buyurtma yetkazildi — kabinetda doim' });
  await expect(cabinet).toBeChecked();
  await expect(cabinet).toBeDisabled();
  const delivered = table.getByRole('checkbox', { name: 'Buyurtma yetkazildi — Telegram’ga yuborish' });
  await expect(delivered).toBeChecked();

  const patch = page.waitForRequest((request) => request.method() === 'PATCH' && request.url().endsWith(`${STATUS}/topics/delivered`));
  await delivered.click();
  expect((await patch).postDataJSON()).toEqual({ enabled: false });
  await expect(toast(page)).toContainText('«Buyurtma yetkazildi» endi Telegram’ga yuborilmaydi');
  await expect(delivered).not.toBeChecked();
  expect((await api<StatusDto>(page, STATUS)).body.topics.find((topic) => topic.key === 'delivered')?.enabled).toBe(false);
  await page.reload();
  await expect(page.getByTestId('tg-topics').getByRole('checkbox', { name: 'Buyurtma yetkazildi — Telegram’ga yuborish' })).not.toBeChecked();

  // «Yetkazildi» — Telegram’ga ketmaydi (SKIPPED), «Yangi sotuv» — ketadi.
  const skipped = pushMockSellerOrderNotification({ status: 'DELIVERED', orderId: '1180', orderNumber: 'L-1180', productName: 'Elektr choynak', streamCode: 'k7m2qa', fee: 52_000, createdAt: new Date(NOW + 60_000).toISOString() });
  const sale = pushMockSellerOrderNotification({ status: 'CONFIRMED', orderId: '1185', orderNumber: 'L-1185', productName: 'Elektr choynak', streamCode: 'k7m2qa', fee: 52_000, createdAt: new Date(NOW + 90_000).toISOString() });
  expect(runMockTelegramDispatch().map((item) => item.notificationId)).toEqual([sale.id]);
  expect(mockTelegramDelivery(skipped.id)).toBe('SKIPPED');
  expect(mockTelegramSent('510001').map((item) => item.text)).toEqual(['<b>Yangi sotuv</b>\nL-1185 · Elektr choynak ×1. Sotuvchi haqi: 52 000 so‘m']);

  // Qayta yoqish — keyingi «Yetkazildi» ketadi.
  const enable = page.waitForRequest((request) => request.method() === 'PATCH' && request.url().endsWith(`${STATUS}/topics/delivered`));
  await page.getByTestId('tg-topics').getByRole('checkbox', { name: 'Buyurtma yetkazildi — Telegram’ga yuborish' }).click();
  expect((await enable).postDataJSON()).toEqual({ enabled: true });
  await expect(toast(page)).toContainText('«Buyurtma yetkazildi» Telegram’ga yuboriladi');
  const next = pushMockSellerOrderNotification({ status: 'DELIVERED', orderId: '1181', orderNumber: 'L-1181', productName: 'Elektr choynak', streamCode: 'k7m2qa', fee: 52_000, createdAt: new Date(NOW + 120_000).toISOString() });
  expect(runMockTelegramDispatch().map((item) => item.notificationId)).toEqual([next.id]);
  // Profil kartasidagi son — server holati
  await page.goto('/profile');
  await expect(card(page).getByTestId('tg-settings-link')).toHaveText('Xabar turlari: 6 / 6 yoqilgan');
});

test('TC4 xato: server rad etsa belgi avvalgi holatiga qaytadi', async ({ page }) => {
  await loginSeller(page);
  await page.goto('/profile/notifications');
  await page.route('**/api/v1/notifications/telegram/topics/payout', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ statusCode: 500, message: 'Ichki xato. Birozdan so‘ng qayta urinib ko‘ring', errorCode: 'INTERNAL_ERROR', requestId: 'r-1' }) }));
  const payout = page.getByTestId('tg-topics').getByRole('checkbox', { name: 'To‘lovlar — Telegram’ga yuborish' });
  await payout.click();
  await expect(toast(page)).toContainText('Ichki xato. Birozdan so‘ng qayta urinib ko‘ring');
  await expect(payout).toBeChecked();
  await expect(page.getByTestId('tg-topics-pending')).toHaveText('Telegram hali ulanmagan — belgilar ulangandan keyin kuchga kiradi.');
});

test('TC5 tugma → bot ochildi → kabinetda «Ulangan» (telefon, 360 px)', async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await loginSeller(page);
  await page.goto('/profile/notifications');
  await expect(page.getByTestId('tg-settings-page')).toBeVisible();
  await noHorizontalScroll(page);
  await card(page).getByRole('button', { name: 'Telegramni ulash' }).click();
  const dialog = page.getByTestId('tg-link-dialog');
  await expect(dialog).toBeVisible();
  const open = dialog.getByRole('link', { name: 'Telegramni ochish' });
  const box = await open.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
  await noHorizontalScroll(page);

  const popupPromise = context.waitForEvent('page');
  await open.click();
  const bot = await popupPromise;
  await bot.waitForLoadState();
  expect(bot.url()).toMatch(BOT_URL);
  expect(bot.url()).toBe(await open.getAttribute('href'));
  // Botda «Start»
  expect(mockTelegramStart(bot.url(), { chatId: '510003', username: 'jasur_tel' })).toBe(MOCK_TELEGRAM_BOT_TEXT.linked);
  await bot.close();
  await page.bringToFront();
  await expect(dialog).toBeHidden({ timeout: 10_000 });
  await expect(card(page).getByTestId('tg-status')).toHaveText('Ulangan');
  await expect(card(page).getByTestId('tg-username')).toHaveText('@jasur_tel');
  await noHorizontalScroll(page);
});

test('TC6 Telegram ulandi → yangi sotuv xabari bir daqiqa ichida botga keldi; xodim yozgan sabab ketmaydi', async ({ page }) => {
  await loginSeller(page);
  await connectViaApi(page, { chatId: '510004', username: 'jasur_savdo' });
  await page.goto('/profile/notifications');
  await expect(card(page)).toHaveAttribute('data-state', 'active');
  await expect(page.getByTestId('tg-topics').getByRole('checkbox', { name: 'Yangi sotuv — Telegram’ga yuborish' })).toBeChecked();

  const createdAt = NOW + 30_000;
  const sale = pushMockSellerOrderNotification({ status: 'CONFIRMED', orderId: '1190', orderNumber: 'L-1190', productName: 'Simsiz quloqchinlar', streamCode: 'k7m2qa', fee: 65_000, createdAt: new Date(createdAt).toISOString() });
  setMockNow(createdAt + 5_000); // navbat ishchisi har 5 soniyada
  const sent = runMockTelegramDispatch();
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ chatId: '510004', notificationId: sale.id, text: '<b>Yangi sotuv</b>\nL-1190 · Simsiz quloqchinlar ×1. Sotuvchi haqi: 65 000 so‘m' });
  expect(sent[0].at - createdAt).toBeLessThanOrEqual(60_000);
  expect(mockTelegramDelivery(sale.id)).toBe('SENT');
  // Takror ishchi — ikkinchi nusxa yo'q
  expect(runMockTelegramDispatch()).toEqual([]);

  // Choralar xabarida xodim yozgan sabab — Telegram’da «Sabab — kabinetda.»
  pushMockNotification({ userId: 'U-0001', type: 'fraud_measure', title: 'Ogohlantirish', body: 'k7m2qa sahifasi bo‘yicha ogohlantirish. Sabab: mijoz Aliyev qayta qo‘ng‘iroq qildi', isRead: false, data: { reason: 'mijoz Aliyev qayta qo‘ng‘iroq qildi' }, createdAt: new Date(createdAt + 10_000).toISOString() });
  expect(runMockTelegramDispatch()[0]?.text).toBe('<b>Ogohlantirish</b>\nk7m2qa sahifasi bo‘yicha ogohlantirish. Sabab — kabinetda.');
});

test('Optovik: profilda karta, o‘z turlari (postavka, partiya…), ulash va uzish', async ({ page }) => {
  await loginSeller(page, '900000002');
  await page.goto('/wholesaler/profile');
  await expect(page.getByTestId('profile-page')).toBeVisible({ timeout: 15_000 });
  await expect(card(page)).toHaveAttribute('data-state', 'notLinked');
  await card(page).getByTestId('tg-settings-link').click();
  await expect(page).toHaveURL(/\/wholesaler\/profile\/notifications$/);
  const rows = page.getByTestId('tg-topics').getByTestId('tg-topic');
  await expect(rows).toHaveCount(6);
  expect(await rows.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-key')))).toEqual(['payout', 'inbound', 'stock', 'lot_return', 'product', 'account']);
  await expect(page.getByTestId('tg-topics')).not.toContainText('Yangi sotuv');
  await expect(rows.first()).toContainText('To‘lovlar');
  await expect(rows.nth(1)).toContainText('Postavka qabul qilindi, brak topildi, e’tirozga javob');

  await card(page).getByRole('button', { name: 'Telegramni ulash' }).click();
  const href = String(await page.getByTestId('tg-link-dialog').getByRole('link', { name: 'Telegramni ochish' }).getAttribute('href'));
  setMockNow(NOW);
  mockTelegramStart(href, { chatId: '520001', username: 'namuna_savdo' });
  await expect(card(page).getByTestId('tg-username')).toHaveText('@namuna_savdo', { timeout: 10_000 });
  // Optovik «Postavka qabuli» xabari ketadi
  pushMockNotification({ userId: 'U-0002', type: 'inbound_received', title: 'Postavka qabul qilindi', body: 'P-0412: 120 dona qabul qilindi', isRead: false, data: {}, createdAt: new Date(NOW + 60_000).toISOString() });
  expect(runMockTelegramDispatch().map((item) => item.chatId)).toEqual(['520001']);

  await card(page).getByRole('button', { name: 'Uzish' }).click();
  await page.getByTestId('tg-unlink-dialog').getByRole('button', { name: 'Uzish' }).click();
  await expect(card(page)).toHaveAttribute('data-state', 'disconnected');
  // Sotuvchi sahifasi optovikka yopiq
  await page.goto('/profile/notifications');
  await expect(page.getByText('Xato 403')).toBeVisible();
});

test('Holatlar: bot o‘chiq — ulash yo‘q, ulangan bo‘lsa ogohlantirish; bot bloklandi; Telegram javob bermadi; 429', async ({ page, context }) => {
  await loginSeller(page);
  await scenario(context, 'off');
  await page.goto('/profile/notifications');
  await expect(card(page)).toHaveAttribute('data-state', 'unavailable');
  await expect(card(page).getByTestId('tg-unavailable')).toContainText('Telegram bot hali yoqilmagan');
  await expect(card(page).getByRole('button', { name: 'Telegramni ulash' })).toHaveCount(0);
  await expect(page.getByTestId('tg-topics').getByTestId('tg-topic')).toHaveCount(6);
  const off = await api<unknown>(page, `${STATUS}/link`, { method: 'POST' });
  expect(off).toMatchObject({ status: 503, errorCode: 'TELEGRAM_NOT_CONFIGURED' });

  // Ulangan, lekin bot o'chirilgan — holat va ogohlantirish, uzish ishlaydi.
  await context.clearCookies({ name: 'mockTelegram' });
  await connectViaApi(page, { chatId: '510005', username: 'jasur_savdo' });
  await scenario(context, 'off');
  await page.reload();
  await expect(card(page)).toHaveAttribute('data-state', 'active');
  await expect(card(page).getByTestId('tg-bot-off')).toContainText('Telegram bot hozir o‘chiq');
  expect(runMockTelegramDispatch({ available: false })).toEqual([]);

  // Bot Telegram’da bloklandi
  await context.clearCookies({ name: 'mockTelegram' });
  mockTelegramUpdate({ kind: 'BLOCKED', chatId: '510005' });
  await page.reload();
  await expect(card(page).getByTestId('tg-disconnected')).toHaveAttribute('data-reason', 'BLOCKED');
  await expect(card(page).getByTestId('tg-disconnected')).toContainText('Bot Telegram’da bloklangan');
  await expect(card(page).getByTestId('tg-disconnected')).toContainText('Qayta ulash uchun Telegram’da botni blokdan chiqaring va yangi havola oling.');

  // Telegram javob bermadi (503 TELEGRAM_UNAVAILABLE) — oyna ochilmaydi, tushunarli xabar
  await scenario(context, 'down');
  await card(page).getByRole('button', { name: 'Qayta ulash' }).click();
  await expect(toast(page)).toContainText('Telegram hozir javob bermayapti. Birozdan keyin qayta urinib ko‘ring.');
  await expect(page.getByTestId('tg-link-dialog')).toHaveCount(0);

  // Bot shu orada o'chirildi (503 TELEGRAM_NOT_CONFIGURED) — karta «hali yoqilmagan»ga o'tadi
  await scenario(context, 'off');
  await card(page).getByRole('button', { name: 'Qayta ulash' }).click();
  await expect(toast(page)).toContainText('Telegram bot hali yoqilmagan. Xabarlar kabinetda keladi.');
  await expect(card(page)).toHaveAttribute('data-state', 'unavailable');

  // Daqiqasiga 5 tadan ko'p havola — 429
  await context.clearCookies({ name: 'mockTelegram' });
  await page.reload();
  // Yuqorida shu daqiqada 4 ta so'rov bo'ldi (2 muvaffaqiyatli, 2 ta 503)
  await card(page).getByRole('button', { name: 'Qayta ulash' }).click();
  await expect(page.getByTestId('tg-link-dialog')).toBeVisible();
  await page.getByTestId('tg-link-dialog').getByRole('button', { name: 'Yopish' }).filter({ hasText: 'Yopish' }).click(); // pastki tugma (yuqoridagi × ham «Yopish»)
  await card(page).getByRole('button', { name: 'Qayta ulash' }).click();
  await expect(toast(page)).toContainText('Havola juda ko‘p so‘raldi. Bir daqiqadan keyin qayta urinib ko‘ring.');
});

test('Yuklanish va xato: holat 500 — qayta urinish; kutilayotganda skelet', async ({ page, context }) => {
  await loginSeller(page);
  await scenario(context, 'error');
  await page.goto('/profile/notifications');
  await expect(card(page)).toHaveAttribute('data-state', 'error');
  await expect(card(page)).toContainText('Telegram holati yuklanmadi');
  await expect(page.getByTestId('tg-topics')).toContainText('Xabar turlari yuklanmadi');
  await context.clearCookies({ name: 'mockTelegram' });
  await card(page).getByRole('button', { name: /Qayta urinish/ }).click();
  await expect(card(page)).toHaveAttribute('data-state', 'notLinked');
  await expect(page.getByTestId('tg-topics').getByTestId('tg-topic')).toHaveCount(6);

  await scenario(context, 'slow');
  await page.reload();
  await expect(card(page)).toHaveAttribute('data-state', 'loading');
  await expect(card(page)).toHaveAttribute('aria-busy', 'true');
});

test('Rollar: admin va moliya — sahifa 403 va server 403; sotuvchi optovik sahifasini ochmaydi', async ({ page, browser }) => {
  await loginSeller(page);
  await page.goto('/wholesaler/profile/notifications');
  await expect(page.getByText('Xato 403')).toBeVisible();

  const admin = await secondPage(browser);
  await loginStaff(admin, '900000007');
  await admin.goto('/profile/notifications');
  await expect(admin.getByText('Xato 403')).toBeVisible();
  expect(await api<unknown>(admin, STATUS)).toMatchObject({ status: 403, message: 'Bu amal uchun ruxsat yetarli emas' });
  expect((await api<unknown>(admin, `${STATUS}/link`, { method: 'POST' })).status).toBe(403);
  // Admin umumiy profilida Telegram kartasi yo'q
  await admin.goto('/admin/profile');
  await expect(admin.getByTestId('tg-card')).toHaveCount(0);

  const finance = await secondPage(browser);
  await loginStaff(finance, '900000006');
  await finance.goto('/profile');
  await expect(finance.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(finance.getByTestId('tg-card')).toHaveCount(0);
  expect((await api<unknown>(finance, STATUS, { method: 'DELETE' })).status).toBe(403);
  await admin.context().close();
  await finance.context().close();

  // Tur belgisi — backend validatsiyasi
  expect(await api<unknown>(page, `${STATUS}/topics/new_sale`, { method: 'PATCH', body: { enabled: true, extra: 1 } })).toMatchObject({ status: 400, message: ['property extra should not exist'] });
  expect(await api<unknown>(page, `${STATUS}/topics/inbound`, { method: 'PATCH', body: { enabled: false } })).toMatchObject({ status: 404, message: 'Xabar turi topilmadi' });
});

test('360 px: sotuvchi profili va optovik sozlamalari ekranga sig‘adi, jadval kartaga aylanadi', async ({ page, browser }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await loginSeller(page);
  await page.goto('/profile');
  await expect(card(page)).toHaveAttribute('data-state', 'notLinked');
  await noHorizontalScroll(page);
  await page.goto('/profile/notifications');
  await expect(page.getByTestId('tg-topics').getByTestId('tg-topic')).toHaveCount(6);
  await expect(page.getByTestId('tg-topics').locator('thead')).toBeHidden();
  await noHorizontalScroll(page);
  // Telefonda Telegram kartasi jadvaldan oldin
  const cardTop = (await card(page).boundingBox())?.y ?? 0;
  const tableTop = (await page.getByTestId('tg-topics').boundingBox())?.y ?? 0;
  expect(cardTop).toBeLessThan(tableTop);

  const wholesaler = await secondPage(browser, { width: 360, height: 780 });
  await loginSeller(wholesaler, '900000002');
  await wholesaler.goto('/wholesaler/profile');
  await expect(wholesaler.getByTestId('profile-page')).toBeVisible({ timeout: 15_000 });
  await expect(card(wholesaler)).toHaveAttribute('data-state', 'notLinked');
  await noHorizontalScroll(wholesaler);
  await wholesaler.goto('/wholesaler/profile/notifications');
  await expect(wholesaler.getByTestId('tg-topics').getByTestId('tg-topic')).toHaveCount(6);
  await noHorizontalScroll(wholesaler);
  await wholesaler.context().close();
});
