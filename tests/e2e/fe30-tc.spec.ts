import { expect, test, type Browser, type Page } from '@playwright/test';
import { depleteMockOfferStock, pushMockSellerOrderNotification, pushMockWithdrawalNotification, resetMockNotifications } from '../../src/mocks/handlers/common';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { setMockSellerFinanceNow } from '../../src/mocks/handlers/sellerFinance';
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

  // Yangi sotuv (o'qilgan) → Lidlar; backend `leadId` yubormaydi (`{orderId, orderNumber, status}`) — filtrsiz ro'yxat.
  // Son o'zgarmaydi, PATCH yo'q.
  await bell(page).click();
  await expect(item(page, 'L-1183')).not.toHaveAttribute('data-unread');
  await item(page, 'Operator buyurtmani tasdiqladi').getByRole('link').click();
  await expect(page).toHaveURL(/\/affiliate\/leads$/);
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

/**
 * QA 12-16 (TC2): «Pul o‘tkazildi» va «To‘lov o‘tmadi» → Balans, «Pul yechish so‘rovlari» tabi, shu so'rov ajratilgan.
 * Xabar backenddagidek: `data: { withdrawalId }` (order-sms.controller.ts onWithdrawalPaid/onWithdrawalFailed).
 * Sotuvchi moliyasi namunasi «statuses»: 7 ta so'rov — wd-4004 To‘landi (650 000), wd-4002 To‘lov o‘tmadi (130 000).
 */
test.describe('QA 12-16: pul xabari «Pul yechish so‘rovlari» tabini ochadi', () => {
  test.beforeEach(async ({ context }) => {
    await context.addCookies([{ name: 'mockSellerFinance', value: 'statuses', url: test.info().project.use.baseURL }]);
    setMockSellerFinanceNow(NOW);
  });

  const paid = (createdAt = new Date(NOW - 60_000).toISOString()) =>
    pushMockWithdrawalNotification('PAID', { withdrawalId: 'wd-4004', amount: 650_000, net: 643_500, cardMask: '9860 **** **** 5130', createdAt });
  const failed = (createdAt = new Date(NOW - 120_000).toISOString()) =>
    pushMockWithdrawalNotification('FAILED', { withdrawalId: 'wd-4002', amount: 130_000, net: 128_700, cardMask: '9860 **** **** 8825', createdAt });
  const moneyItem = (page: Page, type: 'withdrawal_paid' | 'withdrawal_failed') => panel(page).locator(`[data-testid="notification-item"][data-type="${type}"]`);
  const history = (page: Page) => page.getByTestId('history');
  const withdrawalRow = (page: Page, id: string) => history(page).locator(`[data-testid="withdrawal-row"][data-id="${id}"]`);

  /** «Pul yechish so‘rovlari» tabi tanlangan, 7 ta so'rov; `id` bo'lsa — faqat u ajratilgan (fon, aria-current, ko'rinadi). */
  async function expectWithdrawalsTab(page: Page, id: string | null) {
    await expect(history(page).getByRole('tab', { name: /Pul yechish so‘rovlari/ })).toHaveAttribute('aria-selected', 'true');
    await expect(history(page).getByRole('tab', { name: /Balans harakatlari/ })).toHaveAttribute('aria-selected', 'false');
    await expect(page.getByTestId('movements-unavailable')).toHaveCount(0);
    await expect(history(page).getByTestId('withdrawal-row')).toHaveCount(7);
    if (!id) {
      await expect(history(page).locator('[aria-current]')).toHaveCount(0);
      await expect(history(page).locator('[data-selected]')).toHaveCount(0);
      return;
    }
    await expect(history(page).locator('[aria-current="true"]')).toHaveCount(1);
    await expect(withdrawalRow(page, id)).toHaveAttribute('aria-current', 'true');
    await expect(withdrawalRow(page, id)).toBeInViewport();
  }

  test('QA 12-16: «Pul o‘tkazildi» bosilsa — URL tab=withdrawals&withdrawal=<id>, tab ochiq, shu so‘rov ajratilgan', async ({ page }) => {
    paid();
    await startClock(page);
    await loginSeller(page);
    await expect(bell(page)).toHaveAccessibleName('Bildirishnomalar: 3');
    await bell(page).click();
    const row = moneyItem(page, 'withdrawal_paid');
    await expect(row).toContainText('Pul o‘tkazildi');
    await expect(row).toContainText('Pul kartangizga o‘tkazildi: 643 500 so‘m. So‘rov 650 000 so‘m, 1% soliq 6 500 so‘m.');
    await expect(row.getByRole('link')).toHaveAttribute('href', '/affiliate/balance?tab=withdrawals&withdrawal=wd-4004');
    const read = page.waitForRequest((request) => request.method() === 'PATCH' && /\/api\/v1\/notifications\/\d+\/read$/.test(new URL(request.url()).pathname));
    await row.getByRole('link').click();
    await read;
    await expect(page).toHaveURL(/\/affiliate\/balance\?tab=withdrawals&withdrawal=wd-4004$/);
    await expect(panel(page)).toHaveCount(0);
    await expect(bell(page)).toHaveAccessibleName('Bildirishnomalar: 2');
    await expectWithdrawalsTab(page, 'wd-4004');
    const selected = withdrawalRow(page, 'wd-4004');
    await expect(selected).toHaveAttribute('data-stage', 'PAID');
    await expect(selected).toContainText('650 000 so‘m');
    await expect(selected).toHaveAttribute('data-selected', 'true');
    // Dizayn (moliya-yechish «so‘rov tanlangan»): qator foni #e8edfd; boshqa qator — oq.
    await expect(selected.locator('td').first()).toHaveCSS('background-color', 'rgb(232, 237, 253)');
    await expect(withdrawalRow(page, 'wd-4008').locator('td').first()).not.toHaveCSS('background-color', 'rgb(232, 237, 253)');
    // Klaviatura shu so'rovdan davom etadi: qatordagi «tafsilot» tugmasi fokusda.
    await expect(selected.getByRole('button')).toBeFocused();
    // Qator bosilsa — tafsilot oynasi (FE-07) o'sha so'rov bilan.
    await selected.click();
    await expect(page.getByTestId('withdrawal-detail')).toContainText('To‘landi');
    await expect(page.getByTestId('withdrawal-detail')).toContainText('650 000 so‘m');
  });

  test('QA 12-16: «To‘lov o‘tmadi» bosilsa — shu tab va so‘rov; sahifada turganda boshqa xabar — ajratish o‘tadi', async ({ page }) => {
    paid();
    failed();
    await startClock(page);
    await loginSeller(page);
    // Balans ochiq, «Balans harakatlari» tabida turibdi.
    await page.goto('/affiliate/balance');
    await expect(history(page).getByRole('tab', { name: /Balans harakatlari/ })).toHaveAttribute('aria-selected', 'true');

    await bell(page).click();
    const row = moneyItem(page, 'withdrawal_failed');
    await expect(row).toContainText('To‘lov o‘tmadi');
    await expect(row).toContainText('128 700 so‘m kartangizga (karta *8825) o‘tmadi. Pul balansingizda qoldi — kartani tekshirib, yangi so‘rov yuboring.');
    await row.getByRole('link').click();
    await expect(page).toHaveURL(/\/affiliate\/balance\?tab=withdrawals&withdrawal=wd-4002$/);
    await expectWithdrawalsTab(page, 'wd-4002');
    await expect(withdrawalRow(page, 'wd-4002')).toHaveAttribute('data-stage', 'FAILED');
    await expect(withdrawalRow(page, 'wd-4002')).toContainText('130 000 so‘m');

    // Shu sahifada «Pul o‘tkazildi» — ajratish wd-4004 ga o'tadi, wd-4002 endi oddiy.
    await bell(page).click();
    await moneyItem(page, 'withdrawal_paid').getByRole('link').click();
    await expect(page).toHaveURL(/\/affiliate\/balance\?tab=withdrawals&withdrawal=wd-4004$/);
    await expectWithdrawalsTab(page, 'wd-4004');
    await expect(withdrawalRow(page, 'wd-4002')).not.toHaveAttribute('aria-current');

    // «Balans harakatlari» tabiga o'tilsa — ajratish URL dan tushadi; qaytilganda hech narsa ajratilmagan.
    await history(page).getByRole('tab', { name: /Balans harakatlari/ }).click();
    await expect(page).toHaveURL(/\/affiliate\/balance$/);
    await history(page).getByRole('tab', { name: /Pul yechish so‘rovlari/ }).click();
    await expect(page).toHaveURL(/\/affiliate\/balance\?tab=withdrawals$/);
    await expectWithdrawalsTab(page, null);
  });

  test('QA 12-16: xabarda so‘rov ID si yo‘q — baribir «Pul yechish so‘rovlari» tabi ochiladi', async ({ page }) => {
    const notification = paid();
    notification.data = {};
    await startClock(page);
    await loginSeller(page);
    await bell(page).click();
    await expect(moneyItem(page, 'withdrawal_paid').getByRole('link')).toHaveAttribute('href', '/affiliate/balance?tab=withdrawals');
    await moneyItem(page, 'withdrawal_paid').getByRole('link').click();
    await expect(page).toHaveURL(/\/affiliate\/balance\?tab=withdrawals$/);
    await expectWithdrawalsTab(page, null);
  });

  test('QA 12-16: so‘rov yuklangan sahifada yo‘q — ro‘yxat odatdagidek, xato va qayta so‘rov sikli yo‘q', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    let listCalls = 0;
    page.on('request', (request) => { if (new URL(request.url()).pathname === '/api/v1/affiliate/withdrawals') listCalls += 1; });
    pushMockWithdrawalNotification('PAID', { withdrawalId: 'wd-9999', amount: 80_000, net: 79_200, createdAt: new Date(NOW - 60_000).toISOString() });
    await startClock(page);
    await loginSeller(page);
    await bell(page).click();
    await moneyItem(page, 'withdrawal_paid').getByRole('link').click();
    await expect(page).toHaveURL(/\/affiliate\/balance\?tab=withdrawals&withdrawal=wd-9999$/);
    await expectWithdrawalsTab(page, null);
    await expect(history(page)).toContainText('7 ta so‘rov');
    // Sikl yo'q: ro'yxat qayta-qayta so'ralmaydi (birinchi sahifa va «to‘langanlar» jami — bir martadan).
    await page.waitForLoadState('networkidle');
    const settled = listCalls;
    await page.clock.runFor(2_000);
    await page.waitForLoadState('networkidle');
    expect(listCalls).toBe(settled);
    expect(errors).toEqual([]);
  });

  test('QA 12-16: telefonda (390 px) — varaqdan bosilsa so‘rov kartasi ajratilgan', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    paid();
    await startClock(page);
    await loginSeller(page);
    await bell(page).click();
    await expect(panel(page)).toHaveAttribute('data-variant', 'sheet');
    await moneyItem(page, 'withdrawal_paid').getByRole('link').click();
    await expect(page).toHaveURL(/\/affiliate\/balance\?tab=withdrawals&withdrawal=wd-4004$/);
    await expect(history(page).getByTestId('withdrawals-list')).toBeVisible();
    await expectWithdrawalsTab(page, 'wd-4004');
    // Varaq (oyna) yopilganda fokusni qo'ng'iroqchaga qaytaradi (umumiy-bildirishnomalar qoidasi) — telefonda karta
    // fokusda emas, lekin ajratilgan va ko'rinadigan joyda qoladi.
    await expect(history(page).locator('li[data-selected]')).toHaveCount(1);
    await expect(history(page).locator('li[data-selected]')).toHaveCSS('background-color', 'rgb(232, 237, 253)');
    await expect(history(page).locator('li[data-selected]')).toContainText('650 000 so‘m');
    await expect(withdrawalRow(page, 'wd-4004')).toBeInViewport();
  });
});
