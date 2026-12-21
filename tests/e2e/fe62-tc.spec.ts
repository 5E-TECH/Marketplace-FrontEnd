import { expect, test, type Browser, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { mockSegmentRecipients, seedMockBroadcast, setMockBroadcastSms } from '../../src/mocks/handlers/broadcasts';
import { pushMockBroadcastNotification } from '../../src/mocks/handlers/common';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { findMockUserById } from '../../src/mocks/fixtures/users';
import { openStaffLogin } from './support/auth';
import { findClippedBlocks } from './support/layout';
import { installMockApi } from './support/mockApi';

/**
 * FE-62: admin «Ommaviy xabarlar» (Sotuvchilar bo'limidagi tab) va sotuvchi «E’lonlar» (bildirishnomalar panelidagi
 * tab). Mock — backend BE-87 qoidalari (`src/mocks/handlers/broadcasts.ts`): preview va yuborish faqat SUPERADMIN,
 * tarix ADMIN va SUPERADMIN; token bo'yicha 409; fonda 50 talik bo'laklar (har tarix so'rovi — bir qadam).
 * Superadmin — Akmal S. (900000008), admin — Nodira K. (900000007), sotuvchilar — Jasur (900000001; oxirgi lid kecha,
 * sifati Yaxshi), Sevara (900000010; oxirgi lid 12 kun oldin, sifati Past).
 */
test.use({ viewport: { width: 1440, height: 900 } });

const PAGE = '/admin/sellers/broadcasts';
const INTERNAL = /\[taklif\]|\bBE-\d|\bFE-\d|\bTZ\b|API da yo/;

test.beforeEach(async ({ context }) => {
  await installMockApi(context);
});

async function signIn(page: Page, phone = '900000008') {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function loginSeller(page: Page, phone = '900000001') {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/affiliate$/);
}

/** Ikkinchi foydalanuvchi — o'sha mock bazada (reset yo'q). */
async function secondPage(browser: Browser, viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport });
  await installMockApi(context, { reset: false });
  return context.newPage();
}

/** Brauzerdan to'g'ridan-to'g'ri API (sahifa sessiyasi bilan). */
function callApi(page: Page, method: string, path: string, body?: unknown) {
  return page.evaluate(async ({ method: verb, path: url, body: payload }) => {
    const token = sessionStorage.getItem('elchi_access_token');
    const headers: Record<string, string> = { 'content-type': 'application/json', 'X-Requested-With': 'XMLHttpRequest', ...(token ? { authorization: `Bearer ${token}` } : {}) };
    const response = await fetch(`/api/v1${url}`, { method: verb, headers, credentials: 'include', body: payload === undefined ? undefined : JSON.stringify(payload) });
    return { status: response.status, body: (await response.json()) as { data?: Record<string, unknown>; message?: unknown; errorCode?: string } };
  }, { method, path, body });
}

const composer = (page: Page) => page.getByTestId('broadcast-composer');
const previewCard = (page: Page) => page.getByTestId('broadcast-preview-card');
const sendButton = (page: Page) => page.getByTestId('broadcast-send');
const rows = (page: Page) => page.getByTestId('broadcast-row');

async function writeMessage(page: Page, title: string, body: string) {
  await page.getByTestId('broadcast-title').fill(title);
  await page.getByTestId('broadcast-body').fill(body);
}

async function chooseSegment(page: Page, { days, quality }: { days?: string; quality?: string }) {
  await page.getByTestId('broadcast-segment-edit').click();
  const dialog = page.getByTestId('segment-dialog');
  await expect(dialog).toBeVisible();
  if (days !== undefined) await dialog.getByTestId('segment-days').fill(days);
  if (quality) await dialog.getByTestId('segment-quality').getByRole('radio', { name: quality }).click();
  await dialog.getByRole('button', { name: 'Qo‘llash' }).click();
  await expect(dialog).toHaveCount(0);
}

async function chooseOffer(page: Page, name: string) {
  await composer(page).getByRole('combobox', { name: 'Offer' }).click();
  await page.getByRole('option', { name: new RegExp(`^${name}`) }).click();
}

/** «Ko‘rib chiqish» → server javobi (preview). */
async function runPreview(page: Page) {
  const response = page.waitForResponse((item) => new URL(item.url()).pathname === '/api/v1/admin/broadcast/preview');
  await page.getByTestId('broadcast-preview').click();
  return (await (await response).json()) as { data: { recipientsCount: number; previewToken: string } };
}

const historyResponse = (page: Page) => page.waitForResponse((item) => new URL(item.url()).pathname === '/api/v1/admin/broadcasts' && item.request().method() === 'GET');

test('TC1: ko‘rib chiqish — segmentdagi sotuvchilar soni ko‘rsatiladi va server bilan bir xil', async ({ page }) => {
  await signIn(page);
  await page.goto(PAGE);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ommaviy xabarlar');
  await expect(page.getByTestId('broadcast-history-empty')).toContainText('Hali xabar yuborilmagan');
  await expect(previewCard(page)).toContainText('«Ko‘rib chiqish»ni bosing — segmentdagi sotuvchilar soni hisoblanadi.');
  await expect(sendButton(page)).toBeDisabled();
  await expect(page.getByTestId('broadcast-segment')).toContainText('Barcha sotuvchilar');

  // Bo'sh forma — so'rov ketmaydi, maydon xatolari.
  await page.getByTestId('broadcast-preview').click();
  await expect(composer(page).getByText('Sarlavhani yozing.')).toBeVisible();
  await expect(composer(page).getByText('Xabar matnini yozing.')).toBeVisible();

  await writeMessage(page, 'Yangi offer: Elektr choynak', 'Bugundan ochiq. Sahifa yarating va birinchi lidlarni oling.');
  await expect(page.getByTestId('broadcast-draft')).toHaveText('Qoralama');
  await expect(page.getByTestId('announcement-preview')).toContainText('Yangi offer: Elektr choynak');

  const all = mockSegmentRecipients({});
  const result = await runPreview(page);
  expect(result.data.recipientsCount).toBe(all.length);
  expect(result.data.previewToken).toMatch(/^[a-f0-9]{64}$/);
  await expect(page.getByTestId('broadcast-count')).toContainText(`${all.length} ta sotuvchi`);
  await expect(sendButton(page)).toHaveText(`${all.length} ta sotuvchiga yuborish`);
  await expect(sendButton(page)).toBeEnabled();

  // Segment toraydi — eski son yaroqsiz; qayta ko'rib chiqilganda yangi son.
  await chooseSegment(page, { days: '7' });
  await expect(page.getByTestId('broadcast-segment')).toContainText('Oxirgi 7 kunda faol');
  await expect(page.getByTestId('broadcast-stale')).toContainText('Forma o‘zgardi — yuborishdan oldin qayta ko‘rib chiqing.');
  await expect(sendButton(page)).toBeDisabled();
  const active = mockSegmentRecipients({ activeDays: 7 });
  expect(active.length).toBeLessThan(all.length);
  const narrow = await runPreview(page);
  expect(narrow.data.recipientsCount).toBe(active.length);
  await expect(page.getByTestId('broadcast-count')).toContainText(`${active.length} ta sotuvchi`);

  // Qoralama sahifa yangilansa ham qoladi.
  await page.reload();
  await expect(page.getByTestId('broadcast-title')).toHaveValue('Yangi offer: Elektr choynak');
  await expect(page.getByTestId('broadcast-segment')).toContainText('Oxirgi 7 kunda faol');
  expect(await page.locator('body').innerText()).not.toMatch(INTERNAL);
});

test('TC4 + mezon 2: segment (7 kun, sifat Yaxshi) — xabar faqat shu sotuvchilarga; Sevara olmaydi', async ({ page, browser }) => {
  const segment = { activeDays: 7, quality: 'OK' } as const;
  const expected = mockSegmentRecipients(segment);
  expect(expected).toContain('U-0001');
  expect(expected).not.toContain('U-0010');
  expect(expected.length).toBeLessThan(mockSegmentRecipients({}).length);

  await page.clock.install();
  await signIn(page);
  await page.goto(PAGE);
  await writeMessage(page, 'Yangi offer: Elektr choynak', 'Bugundan ochiq. Sahifa yarating.');
  await chooseOffer(page, 'Elektr choynak');
  await chooseSegment(page, { days: '7', quality: 'Yaxshi' });
  await expect(page.getByTestId('broadcast-segment')).toContainText('Oxirgi 7 kunda faol');
  await expect(page.getByTestId('broadcast-segment')).toContainText('Sifat: Yaxshi');
  const result = await runPreview(page);
  expect(result.data.recipientsCount).toBe(expected.length);
  await expect(page.getByTestId('announcement-preview')).toContainText('Offer: Elektr choynak');

  await sendButton(page).click();
  const dialog = page.getByTestId('broadcast-send-dialog');
  await expect(dialog).toContainText(`Xabar ${expected.length} ta sotuvchiga yuboriladi.`);
  await expect(dialog).toContainText('Oxirgi 7 kunda faol · Sifat: Yaxshi');
  await expect(dialog).toContainText('Elektr choynak');
  await expect(dialog).toContainText('Kabinet');
  const sent = page.waitForResponse((item) => new URL(item.url()).pathname === '/api/v1/admin/broadcast' && item.request().method() === 'POST');
  await dialog.getByRole('button', { name: `${expected.length} ta sotuvchiga yuborish` }).click();
  expect((await sent).status()).toBe(202);
  await expect(page.getByText(`Xabar navbatga qo‘yildi: ${expected.length} ta sotuvchi.`)).toBeVisible();
  await expect(page.getByTestId('broadcast-title')).toHaveValue('');
  await expect(page.getByTestId('broadcast-draft')).toHaveCount(0);

  // Yuborilmoqda → (5 s polling) → Yuborildi.
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toHaveAttribute('data-status', 'SENDING');
  await expect(rows(page).first()).toContainText('Yuborilmoqda');
  await expect(rows(page).first()).toContainText(`0 / ${expected.length}`);
  const polled = historyResponse(page);
  await page.clock.fastForward('00:06');
  await polled;
  await expect(rows(page).first()).toHaveAttribute('data-status', 'DONE');
  await expect(rows(page).first()).toContainText(`${expected.length} / ${expected.length}`);

  // Mock bazasi: kabinet xabari aynan segmentdagilarga, backend `data` shaklida.
  const delivered = db.notifications.filter((item) => item.type === 'broadcast');
  expect(delivered.map((item) => item.userId).sort()).toEqual([...expected].sort());
  expect(delivered[0].data).toMatchObject({ offerId: '503', offerName: 'Elektr choynak', action: 'CREATE_STREAM' });

  const jasur = await secondPage(browser);
  await loginSeller(jasur);
  await jasur.getByTestId('notification-bell').click();
  await jasur.getByTestId('notification-tab-announcements').click();
  const item = jasur.getByTestId('announcement-item').filter({ hasText: 'Yangi offer: Elektr choynak' });
  await expect(item).toBeVisible();
  await expect(item.getByTestId('announcement-create')).toHaveText('Sahifa yaratish');

  const sevara = await secondPage(browser);
  await loginSeller(sevara, '900000010');
  await sevara.getByTestId('notification-bell').click();
  await sevara.getByTestId('notification-tab-announcements').click();
  await expect(sevara.getByTestId('announcements-empty')).toContainText('E’lonlar yo‘q');
  await expect(sevara.getByTestId('announcement-item')).toHaveCount(0);
});

test('TC2: sotuvchi e’londan sahifa yaratadi — «Sahifani sozlash» ochiladi; yopiq offer — tushunarli xato', async ({ page }) => {
  const at = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  pushMockBroadcastNotification('U-0001', { title: 'Platforma yangiligi', body: 'Sotuvchi kabinetida yangi «Statistika» bo‘limi.', data: { broadcastId: '903' } }, at(90));
  pushMockBroadcastNotification('U-0001', { title: 'Termos — so‘nggi imkoniyat', body: 'Qoldiq kam.', data: { broadcastId: '902', offerId: '504', offerName: 'Bolalar termos shishasi', action: 'CREATE_STREAM' } }, at(30));
  pushMockBroadcastNotification('U-0001', { title: 'Yangi offer: Elektr choynak', body: 'Bugundan ochiq.\nKomissiya — 65 000 so‘m.', data: { broadcastId: '901', offerId: '503', offerName: 'Elektr choynak', action: 'CREATE_STREAM' } }, at(5));
  const before = db.streams.length;

  await loginSeller(page);
  await page.getByTestId('notification-bell').click();
  const panel = page.getByTestId('notification-panel');
  await expect(page.getByTestId('notification-tab-announcements')).toContainText('3');
  // «Hammasi» tabidagi e’lon — belgi bilan; bosilsa «E’lonlar» tabi shu e’longa ochiladi.
  const row = panel.getByTestId('notification-item').filter({ hasText: 'Yangi offer: Elektr choynak' });
  await expect(row).toContainText('Yangi offer');
  await row.getByRole('button').first().click();
  await expect(page.getByTestId('notification-tab-announcements')).toHaveAttribute('aria-selected', 'true');
  const items = panel.getByTestId('announcement-item');
  await expect(items).toHaveCount(3);
  const choynak = items.filter({ hasText: 'Yangi offer: Elektr choynak' });
  await expect(choynak).toHaveAttribute('data-focused', 'true');
  await expect(choynak).toContainText('Offer: Elektr choynak');
  await expect(items.filter({ hasText: 'Platforma yangiligi' }).getByTestId('announcement-create')).toHaveCount(0);

  // Qoldiq yo'q (backend 409) — sahifa yaratilmaydi, sababi yoziladi.
  const termos = items.filter({ hasText: 'Termos — so‘nggi imkoniyat' });
  await termos.getByTestId('announcement-create').click();
  await expect(termos).toContainText('Bu offer hozir yopiq yoki omborda qolmagan — sahifa yaratib bo‘lmaydi.');
  expect(db.streams.length).toBe(before);

  await choynak.getByTestId('announcement-create').click();
  await expect(page).toHaveURL(/\/affiliate\/pages\/\d+$/);
  await expect(panel).toHaveCount(0);
  expect(db.streams.length).toBe(before + 1);
  expect(db.streams[0].productId).toBe('503');
  expect(page.url()).toContain(`/affiliate/pages/${db.streams[0].id}`);
});

test('TC3: 360 px — admin forma, segment oynasi, tarix kartalari va sotuvchi «E’lonlar» varag‘i sig‘adi', async ({ page, browser }) => {
  seedMockBroadcast({ title: 'Yangi offer: Simsiz quloqchinlar', body: 'Ochiq.', status: 'DONE', recipientsCount: 12, sentCount: 12, segment: { activeDays: 7 }, offer: { id: '501', name: 'Simsiz quloqchinlar' } });
  seedMockBroadcast({ title: 'Aksiya: haftalik bonus', body: 'Bonus.', status: 'SENDING', recipientsCount: 120, sentCount: 50, segment: {} });
  await page.setViewportSize({ width: 360, height: 780 });
  await signIn(page);
  await page.goto(PAGE);
  await expect(composer(page)).toBeVisible();
  await expect(page.getByTestId('broadcast-history-cards')).toBeVisible();
  await expect(rows(page)).toHaveCount(2);
  await writeMessage(page, 'Yangi offer', 'Matn');
  await runPreview(page);
  await expect(page.getByTestId('broadcast-count')).toBeVisible();
  const widths = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
  expect(widths.doc).toBeLessThanOrEqual(360);
  expect(widths.body).toBeLessThanOrEqual(360);
  expect(await findClippedBlocks(page)).toEqual([]);
  const send = await sendButton(page).boundingBox();
  expect(send && send.x + send.width).toBeLessThanOrEqual(360);

  await page.getByTestId('broadcast-segment-edit').click();
  const dialog = page.getByTestId('segment-dialog');
  await expect(dialog).toBeVisible();
  const box = await dialog.getByRole('button', { name: 'Qo‘llash' }).boundingBox();
  expect(box && box.x + box.width).toBeLessThanOrEqual(360);
  await page.keyboard.press('Escape');

  pushMockBroadcastNotification('U-0001', { title: 'Yangi offer: Elektr choynak', body: 'Bugundan ochiq.', data: { broadcastId: '901', offerId: '503', offerName: 'Elektr choynak', action: 'CREATE_STREAM' } });
  const seller = await secondPage(browser, { width: 360, height: 780 });
  await loginSeller(seller);
  await seller.getByTestId('notification-bell').click();
  await expect(seller.getByTestId('notification-panel')).toHaveAttribute('data-variant', 'sheet');
  await seller.getByTestId('notification-tab-announcements').click();
  const create = seller.getByTestId('announcement-create');
  await expect(create).toBeVisible();
  const createBox = await create.boundingBox();
  expect(createBox && createBox.x + createBox.width).toBeLessThanOrEqual(360);
  expect(createBox?.height ?? 0).toBeGreaterThanOrEqual(40);
  expect(await seller.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('Tarix holatlari: yuklanmadi → qayta urinish; yuborilmoqda, yuborildi (o‘tkazib yuborilgan), xato, eski xabar; batafsil va nusxa', async ({ page }) => {
  seedMockBroadcast({ title: 'Eski e’lon', body: 'Hammaga.', status: 'DONE', audience: 'all', segment: null, recipientsCount: 40, sentCount: 40, createdAt: new Date(Date.now() - 9 * 86_400_000).toISOString() });
  seedMockBroadcast({ title: 'SMS bilan aksiya', body: 'Faqat bugun: 20% bonus.', status: 'FAILED', channels: ['sms'], recipientsCount: 30, sentCount: 10, segment: { quality: 'LOW' }, lastError: 'SMS provayder javob bermadi', createdAt: new Date(Date.now() - 3 * 86_400_000).toISOString() });
  seedMockBroadcast({ title: 'Yangi offer: Simsiz quloqchinlar', body: 'Ochiq.', status: 'DONE', recipientsCount: 12, sentCount: 11, segment: { activeDays: 7 }, offer: { id: '501', name: 'Simsiz quloqchinlar' }, createdAt: new Date(Date.now() - 86_400_000).toISOString() });
  seedMockBroadcast({ title: 'Haftalik bonus', body: 'Bonus.', status: 'SENDING', recipientsCount: 120, sentCount: 50, segment: {} });
  let failures = 0;
  await page.route('**/api/v1/admin/broadcasts**', async (route) => {
    if (failures < 2) {
      failures += 1;
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ statusCode: 500, message: 'Ichki xato', errorCode: 'INTERNAL_ERROR', requestId: 'e2e-1' }) });
      return;
    }
    await route.fallback();
  });

  await signIn(page);
  await page.goto(PAGE);
  const error = page.getByTestId('broadcast-history-error');
  await expect(error).toContainText('Tarix yuklanmadi');
  await error.getByRole('button', { name: 'Qayta urinish' }).click();
  await expect(page.getByTestId('broadcast-history-table')).toBeVisible();
  await expect(rows(page)).toHaveCount(4);
  await expect(page.getByTestId('broadcast-history')).toContainText('Yuborilgan xabarlar — 4');
  await expect(page.getByTestId('broadcast-history')).toContainText('Yuborilayotgan xabarlar holati o‘zi yangilanadi.');
  await expect(rows(page).nth(0)).toHaveAttribute('data-status', 'SENDING');
  await expect(rows(page).nth(0)).toContainText('50 / 120');
  await expect(rows(page).nth(1)).toHaveAttribute('data-status', 'DONE');
  await expect(rows(page).nth(1)).toContainText('11 / 12');
  await expect(rows(page).nth(1)).toContainText('1 tasi o‘tkazib yuborildi');
  await expect(rows(page).nth(1)).toContainText('Offer: Simsiz quloqchinlar');
  await expect(rows(page).nth(2)).toHaveAttribute('data-status', 'FAILED');
  await expect(rows(page).nth(2)).toContainText('SMS provayder javob bermadi');
  await expect(rows(page).nth(2)).toContainText('Kabinet, SMS');
  await expect(rows(page).nth(3)).toContainText('Barcha foydalanuvchilar');

  await rows(page).nth(2).getByRole('button', { name: '«SMS bilan aksiya» — batafsil' }).click();
  const detail = page.getByTestId('broadcast-detail');
  await expect(detail).toContainText('Faqat bugun: 20% bonus.');
  await expect(detail).toContainText('Sifat: Past');
  await detail.getByRole('button', { name: 'Formaga ko‘chirish' }).click();
  await expect(detail).toHaveCount(0);
  await expect(page.getByTestId('broadcast-title')).toHaveValue('SMS bilan aksiya');
  await expect(page.getByTestId('broadcast-channel-sms')).toBeChecked();
  await expect(page.getByTestId('broadcast-segment')).toContainText('Sifat: Past');
  expect(await page.locator('body').innerText()).not.toMatch(INTERNAL);
});

test('Xatolar: 409 — qayta ko‘rib chiqish; 0 ta sotuvchi — yuborib bo‘lmaydi; SMS o‘chiq; segment oynasi tekshiruvi', async ({ page }) => {
  setMockBroadcastSms(false);
  await signIn(page);
  await page.goto(PAGE);
  await writeMessage(page, 'Aksiya', 'Faqat bugun.');
  await page.getByTestId('broadcast-channel-sms').check();
  const first = await runPreview(page);
  await expect(page.getByTestId('broadcast-sms-off')).toContainText('SMS hozir o‘chiq');

  // Ko'rib chiqilgandan keyin bitta sotuvchi bloklandi — son o'zgardi, backend 409.
  const sevara = findMockUserById('U-0010');
  if (!sevara) throw new Error('U-0010 yo‘q');
  sevara.isBlocked = true;
  await sendButton(page).click();
  await page.getByTestId('broadcast-send-dialog').getByRole('button', { name: `${first.data.recipientsCount} ta sotuvchiga yuborish` }).click();
  await expect(page.getByTestId('broadcast-send-dialog')).toHaveCount(0);
  await expect(previewCard(page)).toContainText('Ko‘rib chiqilgandan keyin segmentdagi sotuvchilar soni o‘zgardi. Qayta ko‘rib chiqing.');
  await expect(sendButton(page)).toBeDisabled();
  const again = await runPreview(page);
  expect(again.data.recipientsCount).toBe(first.data.recipientsCount - 1);
  expect(db.notifications.filter((item) => item.type === 'broadcast')).toHaveLength(0);

  // Segment oynasi: 1..90 kun.
  await page.getByTestId('broadcast-segment-edit').click();
  const dialog = page.getByTestId('segment-dialog');
  await dialog.getByTestId('segment-days').fill('95');
  await dialog.getByRole('button', { name: 'Qo‘llash' }).click();
  await expect(dialog).toContainText('Kunlar soni 1 dan 90 gacha bo‘lsin.');
  await dialog.getByTestId('segment-days').fill('');
  // Bo'sh kategoriya — segmentda sotuvchi yo'q.
  expect(mockSegmentRecipients({ categoryId: '16' })).toEqual([]);
  await dialog.getByRole('combobox', { name: 'Kategoriya' }).click();
  await page.getByRole('option', { name: /Kosmetika/ }).click();
  await dialog.getByRole('button', { name: 'Qo‘llash' }).click();
  await expect(page.getByTestId('broadcast-segment')).toContainText('Kategoriya: Kosmetika');
  await runPreview(page);
  await expect(page.getByTestId('broadcast-count')).toContainText('0 ta sotuvchi');
  await expect(page.getByTestId('broadcast-count')).toContainText('Segmentda sotuvchi yo‘q — shartlarni kengaytiring.');
  await expect(sendButton(page)).toBeDisabled();
});

test('Mezon 2 (server): segment tekshiruvi, token, takror yuborish — backend qoidalari', async ({ page }) => {
  await signIn(page);
  await page.goto(PAGE);
  const message = { title: 'Yangi offer', body: 'Matn', segment: { activeDays: 7 } };
  expect((await callApi(page, 'POST', '/admin/broadcast/preview', { ...message, segment: { activeDays: 91 } })).status).toBe(400);
  expect((await callApi(page, 'POST', '/admin/broadcast/preview', { ...message, segment: { categoryId: '999' } })).status).toBe(404);
  expect((await callApi(page, 'POST', '/admin/broadcast/preview', { ...message, segment: { registeredFrom: '2026-12-18', registeredTo: '2026-11-01' } })).status).toBe(400);
  expect((await callApi(page, 'POST', '/admin/broadcast/preview', { ...message, audience: 'all' })).status).toBe(400);
  expect((await callApi(page, 'POST', '/admin/broadcast/preview', { ...message, offerId: '508' })).status).toBe(400);
  expect((await callApi(page, 'POST', '/admin/broadcast', message)).status).toBe(400);

  const preview = await callApi(page, 'POST', '/admin/broadcast/preview', message);
  expect(preview.status).toBe(200);
  const token = String(preview.body.data?.previewToken);
  expect((await callApi(page, 'POST', '/admin/broadcast', { ...message, body: 'Boshqa matn', previewToken: token })).status).toBe(409);
  const sent = await callApi(page, 'POST', '/admin/broadcast', { ...message, previewToken: token });
  expect(sent.status).toBe(202);
  expect(sent.body.data).toMatchObject({ status: 'QUEUED', recipientsCount: mockSegmentRecipients({ activeDays: 7 }).length, segment: { activeDays: 7 } });
  const twice = await callApi(page, 'POST', '/admin/broadcast', { ...message, previewToken: token });
  expect(twice.body.data).toMatchObject({ id: sent.body.data?.id, idempotent: true });
});

test('Rollar: ADMIN — faqat tarix (forma yo‘q, server 403); moliya — 403 sahifa; sotuvchi — server 403', async ({ page, browser }) => {
  seedMockBroadcast({ title: 'Yangi offer: Simsiz quloqchinlar', body: 'Ochiq.', status: 'DONE', recipientsCount: 12, sentCount: 12, segment: { activeDays: 7 } });
  await signIn(page, '900000007');
  await page.goto(PAGE);
  await expect(page.getByTestId('broadcast-admin-note')).toContainText('Xabarni faqat bosh admin yuboradi.');
  await expect(composer(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
  await rows(page).first().getByRole('button', { name: '«Yangi offer: Simsiz quloqchinlar» — batafsil' }).click();
  await expect(page.getByTestId('broadcast-detail').getByRole('button', { name: 'Formaga ko‘chirish' })).toHaveCount(0);
  const denied = await callApi(page, 'POST', '/admin/broadcast/preview', { title: 'A', body: 'B' });
  expect(denied.status).toBe(403);
  expect(denied.body.errorCode).toBe('FORBIDDEN');
  expect((await callApi(page, 'GET', '/admin/broadcasts')).status).toBe(200);

  const finance = await secondPage(browser);
  await signIn(finance, '900000006');
  await finance.goto(PAGE);
  await expect(finance.getByText('Xato 403')).toBeVisible();
  await expect(finance.getByTestId('broadcast-history')).toHaveCount(0);

  const seller = await secondPage(browser);
  await loginSeller(seller);
  expect((await callApi(seller, 'GET', '/admin/broadcasts')).status).toBe(403);
});
