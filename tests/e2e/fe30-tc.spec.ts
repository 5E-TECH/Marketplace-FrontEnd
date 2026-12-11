import { expect, test, type Browser, type Page } from '@playwright/test';
import { depleteMockOfferStock, pushMockSellerOrderNotification, resetMockNotifications } from '../../src/mocks/handlers/common';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-30: xabarlar — sotuvchi va admin panelida qo‘ng‘iroqcha (TZ 6.12; umumiy-bildirishnomalar, xabar-sotuvchi,
 * xabar-xodim). Mock (src/mocks/fixtures/notifications.ts): Jasur (U-0001) — 2 ta yangi (Yetkazildi 13:42, 13:05),
 * o'qilgan Yangi sotuv, Kecha — Rad etildi, 12.01 — Qoldiq tugadi; admin va superadmin — «Bolalar termos shishasi»
 * qoldig'i; Sevara (U-0010) — o'zining «Oshxona tarozisi». Vaqt qat'iy: 14.01.2027, 14:39 (Toshkent).
 */
const NOW = Date.parse('2027-01-14T09:39:00.000Z');

test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ context }) => {
  await installMockApi(context);
  resetMockNotifications(NOW);
});

async function startClock(page: Page) {
  await page.clock.install({ time: NOW });
}

async function loginSeller(page: Page, phone = '900000001') {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/affiliate$/);
}

async function loginStaff(page: Page, phone = '900000007') {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\//);
}

/** Ikkinchi foydalanuvchi — o'sha mock bazada (reset yo'q), o'z vaqti bilan. */
async function secondPage(browser: Browser, viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport });
  await installMockApi(context, { reset: false });
  const page = await context.newPage();
  await startClock(page);
  return page;
}

const bell = (page: Page) => page.getByTestId('notification-bell');
const panel = (page: Page) => page.getByTestId('notification-panel');
const items = (page: Page) => panel(page).getByTestId('notification-item');
const item = (page: Page, text: string) => items(page).filter({ hasText: text });

/** FE-02 polling: 60 s — sahifa soati bir daqiqa oldinga. */
async function nextPoll(page: Page) {
  const polled = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/v1/notifications');
  await page.clock.fastForward('01:01');
  await polled;
}

test('TC1: buyurtma yetkazildi — sotuvchi qo‘ng‘iroqchasida «Yetkazildi», o‘qilmaganlar 1 ga oshadi (polling)', async ({ page }) => {
  await startClock(page);
  await loginSeller(page);
  await expect(bell(page)).toHaveAccessibleName('Bildirishnomalar: 2');
  await expect(bell(page).getByTestId('notification-count')).toHaveText('2');
  // Sotuvchi-bosh «Bugungi xabarlar» — shu turlar va matnlar.
  const news = page.getByRole('region', { name: 'Bugungi xabarlar' });
  await expect(news.getByRole('listitem').first()).toContainText('Yetkazildi');
  await expect(news.getByRole('listitem').first()).toContainText('Simsiz quloqchinlar · k7m2qa');
  await expect(news.getByRole('listitem').first()).toContainText('+65 000 so‘m');
  await expect(news).toContainText('Operator buyurtmani tasdiqladi. Haqingiz 86 250 so‘m — mijoz to‘lagach yoziladi.');

  // Backend `order.status.changed` DELIVERED → shu buyurtma sotuvchisiga kabinet xabari.
  pushMockSellerOrderNotification({
    status: 'DELIVERED', orderId: '9290', orderNumber: 'L-1290', productName: 'Simsiz quloqchinlar', streamCode: 'k7m2qa', fee: 65_000,
    createdAt: new Date(NOW + 30_000).toISOString(),
  });
  await nextPoll(page);
  await expect(bell(page)).toHaveAccessibleName('Bildirishnomalar: 3');
  await expect(bell(page).getByTestId('notification-count')).toHaveText('3');
  await expect(bell(page)).toHaveAttribute('title', /^Bildirishnomalar: 3 — Simsiz quloqchinlar · k7m2qa — yetkazildi, \+65\u00a0000\u00a0so‘m/);

  await bell(page).click();
  await expect(panel(page).getByRole('heading', { level: 2 })).toHaveText('Bildirishnomalar · 3 ta yangi');
  const first = items(page).first();
  await expect(first).toHaveAttribute('data-type', 'seller_delivered');
  await expect(first).toHaveAttribute('data-unread', 'true');
  await expect(first).toContainText('Yetkazildi');
  await expect(first).toContainText('Simsiz quloqchinlar · k7m2qa');
  await expect(first).toContainText('+65 000 so‘m');
  await expect(first).toContainText('L-1290 · ushlab turilgan: odatda 1–2 kunda «mavjud»ga o‘tadi');
  // Kunlar bo'yicha: Bugun (4), Kecha (1), 12.01.2027 (1).
  await expect(panel(page).getByRole('heading', { level: 3 })).toHaveText(['Bugun', 'Kecha', '12.01.2027']);
  await expect(items(page)).toHaveCount(6);
  // Mijoz raqami va manzili yo'q (BE-28).
  await expect(panel(page)).not.toContainText('+998');
});

test('TC2: xabar bosilsa tegishli sahifa ochiladi va o‘qilmaganlar kamayadi', async ({ page }) => {
  await startClock(page);
  await loginSeller(page);
  await bell(page).click();
  const read = page.waitForRequest((request) => request.method() === 'PATCH' && new URL(request.url()).pathname === '/api/v1/notifications/101/read');
  await item(page, 'L-1183').getByRole('link').click();
  await read;
  await expect(page).toHaveURL(/\/affiliate\/balance\?order=9183$/);
  await expect(panel(page)).toHaveCount(0);
  await expect(bell(page)).toHaveAccessibleName('Bildirishnomalar: 1');

  // Yangi sotuv (o'qilgan) → Lidlar, shu lid; son o'zgarmaydi, PATCH yo'q.
  await bell(page).click();
  await expect(item(page, 'L-1183')).not.toHaveAttribute('data-unread');
  await item(page, 'Operator buyurtmani tasdiqladi').getByRole('link').click();
  await expect(page).toHaveURL(/\/affiliate\/leads\?lead=L-1201$/);
  await expect(bell(page)).toHaveAccessibleName('Bildirishnomalar: 1');
});

test('TC3: offer qoldig‘i 0 — «Offer qoldig‘i tugadi» sotuvchiga va adminga', async ({ page, browser }) => {
  await startClock(page);
  await loginSeller(page);
  const admin = await secondPage(browser);
  await loginStaff(admin);
  await expect(bell(admin)).toHaveAccessibleName('Bildirishnomalar: 1');

  // Backend `stock.depleted` (501 — Jasurning k7m2qa, p3v9tx sahifalari shu offerda).
  depleteMockOfferStock('501', new Date(NOW + 30_000).toISOString());
  await nextPoll(page);
  await expect(bell(page)).toHaveAccessibleName('Bildirishnomalar: 3');
  await bell(page).click();
  const seller = item(page, 'Qoldiq tugadi').first();
  await expect(seller).toHaveAttribute('data-type', 'offer_out_of_stock');
  await expect(seller).toContainText('Simsiz quloqchinlar');
  await expect(seller).toContainText('Offer qoldig‘i tugadi: yangi sahifa ochib bo‘lmaydi.');
  await seller.getByRole('link').click();
  await expect(page).toHaveURL(/\/affiliate\/offers\/501$/);
  await expect(bell(page)).toHaveAccessibleName('Bildirishnomalar: 2');

  await nextPoll(admin);
  await expect(bell(admin)).toHaveAccessibleName('Bildirishnomalar: 2');
  await bell(admin).click();
  await expect(items(admin)).toHaveCount(2);
  const staff = items(admin).first();
  await expect(staff).toContainText('Qoldiq tugadi');
  await expect(staff).toContainText('Simsiz quloqchinlar');
  await expect(staff).toContainText('Namuna Savdo MChJ · qoldiq 0 — offer sotuvchilarga yopildi');
  await expect(items(admin).nth(1)).toContainText('Bolalar termos shishasi');
  await staff.getByRole('link').click();
  await expect(admin).toHaveURL(/\/admin\/inventory$/);
  await expect(bell(admin)).toHaveAccessibleName('Bildirishnomalar: 1');
  await admin.context().close();
});

test('TC4: A sotuvchi B sotuvchining xabarlarini ko‘rmaydi — ro‘yxat faqat o‘z foydalanuvchisi endpointidan', async ({ page, browser }) => {
  const urls: URL[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname === '/api/v1/notifications') urls.push(url);
  });
  await startClock(page);
  await loginSeller(page);
  await bell(page).click();
  await expect(items(page)).toHaveCount(5);
  await expect(panel(page)).not.toContainText('Oshxona tarozisi');
  await expect(panel(page)).not.toContainText('L-1244');
  // So'rovda foydalanuvchi ID si yo'q — faqat sahifa (token egasi backendda).
  expect(urls.length).toBeGreaterThan(0);
  for (const url of urls) expect([...url.searchParams.keys()].sort()).toEqual(['limit', 'page']);

  const other = await secondPage(browser);
  await loginSeller(other, '900000010');
  await expect(bell(other)).toHaveAccessibleName('Bildirishnomalar: 1');
  await bell(other).click();
  await expect(items(other)).toHaveCount(1);
  await expect(items(other)).toContainText('Oshxona tarozisi · r8d2wf');
  await expect(panel(other)).not.toContainText('k7m2qa');
  // B o'qisa — A ning soni o'zgarmaydi.
  await items(other).getByRole('link').click();
  await expect(bell(other)).toHaveAccessibleName('Bildirishnomalar: 0');
  await nextPoll(page);
  await expect(bell(page)).toHaveAccessibleName('Bildirishnomalar: 2');
  await other.context().close();
});

test('TC5: 360 px kenglikda ro‘yxat varaq bo‘lib ochiladi', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await startClock(page);
  await loginSeller(page);
  await bell(page).click();
  const sheet = panel(page);
  await expect(sheet).toHaveAttribute('data-variant', 'sheet');
  await expect(page.getByRole('dialog', { name: 'Bildirishnomalar' })).toBeVisible();
  const box = await sheet.boundingBox();
  expect(box && Math.round(box.width)).toBe(360);
  expect(box && Math.round(box.height)).toBe(740);
  await expect(sheet.getByRole('heading', { level: 2 })).toHaveText('Bildirishnomalar');
  await expect(sheet).toContainText('2 ta yangi');
  // Qator — 44 px dan kam emas (teginish).
  const row = await items(page).first().getByRole('link').boundingBox();
  expect(row?.height ?? 0).toBeGreaterThanOrEqual(44);

  // «Hammasi o‘qildi» → tasdiq oynasi → o'qilgan.
  await sheet.getByRole('button', { name: 'Hammasi o‘qildi' }).click();
  const confirm = page.getByTestId('notification-mark-all');
  await expect(confirm).toContainText('Yetkazildi · k7m2qa · 13:42');
  await expect(confirm).toContainText('Yetkazildi · p3v9tx · 13:05');
  await confirm.getByRole('button', { name: 'O‘qilgan qilish' }).click();
  await expect(confirm).toHaveCount(0);
  await expect(bell(page)).toHaveAccessibleName('Bildirishnomalar: 0');
  await expect(sheet.getByRole('button', { name: 'Hammasi o‘qildi' })).toHaveCount(0);

  await sheet.getByRole('button', { name: 'Yopish' }).click();
  await expect(panel(page)).toHaveCount(0);
  await expect(bell(page)).toBeFocused();
});

test('planshet (900 px): panel qo‘ng‘iroqcha ostida, oynaga sig‘adi; Esc yopadi, fokus qo‘ng‘iroqchaga', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await startClock(page);
  await loginSeller(page);
  await bell(page).click();
  const box = await panel(page).boundingBox();
  const bellBox = await bell(page).boundingBox();
  expect(box && Math.round(box.width)).toBe(400);
  expect(box && bellBox && box.y).toBeGreaterThan(bellBox?.y ?? 0);
  expect(box && Math.round(box.x + box.width)).toBe(900 - 12);
  expect(box && box.y + box.height).toBeLessThanOrEqual(700 - 16 + 1);
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);
  await expect(bell(page)).toBeFocused();
});

test('admin: «Hammasi o‘qildi» oynasi ro‘yxatni ko‘rsatadi, bekor qilinsa o‘zgarmaydi', async ({ page }) => {
  await startClock(page);
  await loginStaff(page, '900000008');
  await bell(page).click();
  await expect(panel(page).getByRole('heading', { level: 2 })).toHaveText('Bildirishnomalar · 1 ta yangi');
  await expect(items(page)).toContainText('Namuna Savdo MChJ · qoldiq 0 — offer sotuvchilarga yopildi');
  await panel(page).getByRole('button', { name: 'Hammasi o‘qildi' }).click();
  const confirm = page.getByTestId('notification-mark-all');
  await expect(confirm).toContainText('Bolalar termos shishasi');
  await confirm.getByRole('button', { name: 'Bekor qilish' }).click();
  await expect(confirm).toHaveCount(0);
  await expect(bell(page)).toHaveAccessibleName('Bildirishnomalar: 1');
  // Tashqariga bosish — panel yopiladi.
  await page.mouse.click(400, 500);
  await expect(panel(page)).toHaveCount(0);
});
