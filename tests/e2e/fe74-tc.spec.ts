import { expect, test, type Browser, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { addMockProblemSignal, resolveMockProblem } from '../../src/mocks/handlers/problemOrders';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { orderStore } from '../../src/mocks/orderStore';
import { openStaffLogin } from './support/auth';
import { fixClock } from './support/clock';
import { installMockApi } from './support/mockApi';
import { mainNav, pageTitle } from './support/shell';

/**
 * FE-74: nazoratchi «Buyurtmalar» → «Muammoli» (BE-96). Mock: L-1017 — 12 kundan beri «Yetkazildi» (3 kundan ortiq),
 * L-1245 — operator «manzil noto‘g‘ri» belgisi, L-1190 — mijoz qayta so‘radi (L-1297), L-1235 — ikki marta (L-1298,
 * L-1300). Nazoratchi — Rustam Qodirov (900000004).
 */
test.use({ viewport: { width: 1440, height: 1000 } });

fixClock();

test.beforeEach(async ({ context }) => {
  await installMockApi(context);
});

const DAY = 86_400_000;
const rows = (page: Page) => page.getByTestId('problem-row');
const row = (page: Page, text: string) => rows(page).filter({ hasText: text });
const statusTab = (page: Page, name: string) => page.getByRole('tablist', { name: 'Buyurtma holatlari' }).getByRole('tab', { name: new RegExp(`^${name}`) });
const reasonTab = (page: Page, name: string) => page.getByRole('tablist', { name: 'Muammo sabablari' }).getByRole('tab', { name: new RegExp(`^${name}`) });
const dialog = (page: Page) => page.getByTestId('resolve-problem-dialog');
const toast = (page: Page) => page.locator('.ant-notification-notice').last();

async function loginStaff(page: Page, phone = '900000004') {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function openProblems(page: Page, query = '') {
  await loginStaff(page);
  await page.goto(`/supervisor/orders/problems${query}`);
  await expect(rows(page).first()).toBeVisible();
}

const problemPage = (counts: { STALE_STATUS: number; ADDRESS_INVALID: number; CUSTOMER_REASKED: number; orders: number }) => ({
  statusCode: 200, message: 'OK', data: { items: [], total: 0, page: 1, limit: 20, totalPages: 0, counts, asOf: new Date().toISOString() },
});

test('«Buyurtmalar» holat tablari oxirida ochiq «Muammoli» (sanog‘i bilan); bosilsa — o‘z yo‘li, menyu «Buyurtmalar»', async ({ page }) => {
  await loginStaff(page);
  await page.goto('/supervisor/orders');
  await expect(page.getByTestId('order-row').first()).toBeVisible();
  await expect(statusTab(page, 'Muammoli')).toBeEnabled();
  await expect(statusTab(page, 'Muammoli')).toContainText('4');
  await expect(page.getByText('2-bosqich')).toHaveCount(0);

  await statusTab(page, 'Muammoli').click();
  await expect(page).toHaveURL(/\/supervisor\/orders\/problems$/);
  await expect(statusTab(page, 'Muammoli')).toHaveAttribute('aria-selected', 'true');
  await expect(statusTab(page, 'Hammasi')).toHaveAttribute('aria-selected', 'false');
  await expect(rows(page)).toHaveCount(4);
  await expect(pageTitle(page)).toHaveText('Buyurtmalar');
  await expect(mainNav(page).locator('[aria-current="page"]')).toHaveText('Buyurtmalar');
  await expect(page.getByTestId('customer-requests')).toBeVisible();
  // Eng eski muammo tepada; buyurtma kartasiga havola — backend ID si bilan.
  await expect(rows(page).first()).toContainText('L-1017');
  await expect(rows(page).first().getByRole('link', { name: /^L-1017, Dilfuza — buyurtmani ochish/ })).toHaveAttribute('href', '/supervisor/orders/1017');
  await expect(page.getByText('/ 4 ta muammo')).toBeVisible();
  await expect(page.getByText(/Har kuni 08:00 da kunlik ro‘yxat bildirishnoma bo‘lib keladi/)).toBeVisible();

  // Boshqa holat tabi — Buyurtmalar ro'yxatiga.
  await statusTab(page, 'Qadoqlandi').click();
  await expect(page).toHaveURL(/\/supervisor\/orders\?status=PACKED$/);
  await expect(page.getByTestId('order-row').first()).toBeVisible();
  await expect(statusTab(page, 'Qadoqlandi')).toHaveAttribute('aria-selected', 'true');
});

test('TC1: sabab tablari bo‘yicha filtr — sonlar, URL, qatorlar faqat shu sabab', async ({ page }) => {
  await openProblems(page);
  await expect(reasonTab(page, 'Hammasi')).toHaveAttribute('aria-selected', 'true');
  await expect(reasonTab(page, 'Hammasi')).toContainText('4');
  await expect(reasonTab(page, '3 kundan ortiq')).toContainText('1');
  await expect(reasonTab(page, 'Manzil noto‘g‘ri')).toContainText('1');
  await expect(reasonTab(page, 'Qayta so‘ragan')).toContainText('2');

  await reasonTab(page, 'Qayta so‘ragan').click();
  await expect(page).toHaveURL(/reason=CUSTOMER_REASKED/);
  await expect(rows(page)).toHaveCount(2);
  for (const item of await rows(page).all()) await expect(item).toHaveAttribute('data-reason', 'CUSTOMER_REASKED');
  await expect(row(page, 'L-1235')).toContainText('Yangi ariza L-1300');
  await expect(row(page, 'L-1235')).toContainText('jami 2 ta ariza');
  await expect(row(page, 'L-1235').getByRole('link', { name: 'Yangi ariza L-1300 — lidni ochish' })).toHaveAttribute('href', '/supervisor/leads/L-1300');

  await reasonTab(page, '3 kundan ortiq').click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('«Yetkazildi» holatida 12 kun');

  await reasonTab(page, 'Manzil noto‘g‘ri').click();
  await expect(page).toHaveURL(/reason=ADDRESS_INVALID/);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Operator belgisi: «Mijoz «19-mavze» dedi');
  await expect(rows(page).first()).toContainText('Manzil: 19-mavze, 4-uy, 27-xonadon');
  // Sahifa yangilansa ham sabab saqlanadi; «Manzilni tuzatish» — buyurtma kartasi (manzil oynasi o'sha yerda).
  await page.reload();
  await expect(rows(page)).toHaveCount(1);
  await expect(reasonTab(page, 'Manzil noto‘g‘ri')).toHaveAttribute('aria-selected', 'true');
  await rows(page).first().getByRole('link', { name: 'Manzilni tuzatish: L-1245 — buyurtma kartasi' }).click();
  await expect(page).toHaveURL(/\/supervisor\/orders\/1245$/);
  await expect(page.getByTestId('order-not-found')).toHaveCount(0);
  await expect(page.getByText('Lola').first()).toBeVisible();
});

test('TC2: «Hal qilindi» — izohsiz yuborilmaydi; izoh bilan — toast (kim), qator ro‘yxatdan chiqadi, sonlar kamayadi', async ({ page }) => {
  await openProblems(page, '?reason=CUSTOMER_REASKED');
  await row(page, 'L-1190').getByRole('button', { name: 'Hal qilindi: L-1190 — Mijoz qayta so‘ragan' }).click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page)).toContainText('L-1190 · Mijoz qayta so‘ragan');
  await expect(dialog(page).getByTestId('problem-history')).toContainText('Mijoz qayta ariza qoldirdi (L-1297)');

  await dialog(page).getByRole('button', { name: 'Hal qilindi' }).click();
  await expect(dialog(page)).toContainText('Nima qilinganini yozing — kamida 3 belgi');
  await expect(dialog(page).getByLabel('Nima qilindi')).toHaveAttribute('aria-invalid', 'true');

  await dialog(page).getByLabel('Nima qilindi').fill('Mijozga aytildi: buyurtma yo‘lda, ertaga yetadi');
  await dialog(page).getByRole('button', { name: 'Hal qilindi' }).click();
  await expect(toast(page)).toContainText('L-1190 — muammo hal qilindi');
  await expect(toast(page)).toContainText('Rustam Qodirov');
  await expect(dialog(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, 'L-1190')).toHaveCount(0);
  await expect(reasonTab(page, 'Qayta so‘ragan')).toContainText('1');
  await expect(statusTab(page, 'Muammoli')).toContainText('3');

  // Tarixda — kim va izoh (oyna qayta ochilganda boshqa qator uchun ham tarix ishlaydi).
  await row(page, 'L-1235').getByRole('button', { name: /^Hal qilindi/ }).click();
  await expect(dialog(page).getByTestId('problem-history')).toContainText('Mijoz qayta ariza qoldirdi (L-1300)');
  await expect(dialog(page).getByTestId('problem-history')).toContainText('Mijoz qayta ariza qoldirdi (L-1298)');
});

test('TC2: boshqa nazoratchi allaqachon hal qilgan — 409: «Allaqachon hal qilingan», ro‘yxat yangilanadi', async ({ page }) => {
  await openProblems(page, '?reason=ADDRESS_INVALID');
  await rows(page).first().getByRole('button', { name: /^Hal qilindi/ }).click();
  await dialog(page).getByLabel('Nima qilindi').fill('Mo‘ljal yozildi, Elchi bilan kelishildi');
  resolveMockProblem('O-1245', 'ADDRESS_INVALID');
  await dialog(page).getByRole('button', { name: 'Hal qilindi' }).click();
  await expect(toast(page)).toContainText('Allaqachon hal qilingan');
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByTestId('problems-empty')).toContainText('«Manzil noto‘g‘ri» bo‘yicha muammo yo‘q');
  await page.getByRole('button', { name: 'Hammasini ko‘rsatish' }).click();
  await expect(page).toHaveURL(/\/supervisor\/orders\/problems$/);
  await expect(rows(page)).toHaveCount(3);
});

test('TC4: bir holatda 3 kun 23 soat — ro‘yxatda yo‘q; 4 kun — bor (yangi signal kelsa ham qaytadi)', async ({ page }) => {
  const order = orderStore().orders.get('O-1222');
  if (!order) throw new Error('O-1222 yo‘q');
  order.statusAt = new Date(Date.now() - 4 * DAY + 60 * 60_000).toISOString();
  await openProblems(page, '?reason=STALE_STATUS');
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, 'L-1222')).toHaveCount(0);

  order.statusAt = new Date(Date.now() - 4 * DAY - 60_000).toISOString();
  await page.reload();
  await expect(rows(page)).toHaveCount(2);
  await expect(row(page, 'L-1222')).toContainText('«Qadoqlandi» holatida 4 kun');
  await expect(reasonTab(page, '3 kundan ortiq')).toContainText('2');

  // Elchi «tuman topilmadi» — manzil sababi Elchi xatosi bilan.
  addMockProblemSignal({ orderKey: 'O-1176', reason: 'ADDRESS_INVALID', source: 'ELCHI', at: new Date(Date.now() - 5 * 60_000).toISOString(), note: 'DISTRICT_NOT_FOUND: Tuman topilmadi: SOATO 1712401' });
  await reasonTab(page, 'Manzil noto‘g‘ri').click();
  await expect(row(page, 'L-1176')).toContainText('Elchi posilkani yaratmadi: Tuman topilmadi: SOATO 1712401');
});

test('TC3: 360 px — gorizontal siljish yo‘q, qatorlar ustma-ust, oyna pastdan', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openProblems(page);
  await expect(rows(page)).toHaveCount(4);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  // Holat tablari bir qatorda aylanadi — tanlangan «Muammoli» (oxirgi) ekranda ko'rinadi.
  const problemBox = await page.getByRole('tablist', { name: 'Buyurtma holatlari' }).getByRole('tab', { name: /^Muammoli/ }).boundingBox();
  expect(problemBox && problemBox.x >= 0 && problemBox.x + problemBox.width <= 360).toBe(true);
  await expect(rows(page).first().getByRole('link', { name: /^L-1017, Dilfuza — buyurtmani ochish/ })).toBeVisible();
  await expect(page.getByText('4 / 4 ta muammo — hammasi ko‘rsatildi')).toBeVisible();
  await reasonTab(page, 'Qayta so‘ragan').click();
  await expect(rows(page)).toHaveCount(2);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await rows(page).first().getByRole('button', { name: /^Hal qilindi/ }).click();
  await expect(dialog(page)).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
  const box = await rows(page).first().getByRole('button', { name: /^Hal qilindi/ }).boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
});

test('bo‘sh va xato holatlari', async ({ page }) => {
  await loginStaff(page);
  await page.route('**/api/v1/supervisor/problem-orders?**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(problemPage({ STALE_STATUS: 0, ADDRESS_INVALID: 0, CUSTOMER_REASKED: 0, orders: 0 })) }));
  await page.goto('/supervisor/orders/problems');
  await expect(page.getByTestId('problems-empty')).toContainText('Muammoli buyurtma yo‘q');
  await expect(statusTab(page, 'Muammoli')).toContainText('0');
  await expect(reasonTab(page, 'Hammasi')).toContainText('0');

  await page.unroute('**/api/v1/supervisor/problem-orders?**');
  await page.route('**/api/v1/supervisor/problem-orders?**', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ statusCode: 500, message: 'Ichki xato', errorCode: 'INTERNAL_ERROR' }) }));
  await page.reload();
  await expect(page.getByText('Muammoli buyurtmalar yuklanmadi')).toBeVisible();
  await page.unroute('**/api/v1/supervisor/problem-orders?**');
  await page.getByRole('button', { name: /^Qayta urinish/ }).click();
  await expect(rows(page)).toHaveCount(4);
});

/** Boshqa rol — o'sha mock bazada (reset yo'q), o'z sessiyasi bilan. */
async function otherPage(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await installMockApi(context, { reset: false });
  return context.newPage();
}

test('rollar: sotuvchi va operator — 403 sahifa; admin «Buyurtmalar» da tab hali yopiq', async ({ page, browser }) => {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill('900000001');
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/affiliate$/);
  await page.goto('/supervisor/orders/problems');
  await expect(page.getByTestId('forbidden-page')).toBeVisible();
  await expect(rows(page)).toHaveCount(0);

  const operator = await otherPage(browser);
  await loginStaff(operator, '900000003');
  await operator.goto('/supervisor/orders/problems');
  await expect(operator.getByTestId('forbidden-page')).toBeVisible();
  await operator.context().close();

  const admin = await otherPage(browser);
  await loginStaff(admin, '900000007');
  await admin.goto('/admin/orders');
  await expect(admin.getByTestId('order-row').first()).toBeVisible();
  await expect(statusTab(admin, 'Muammoli')).toBeDisabled();
  await admin.context().close();
});

test('kunlik bildirishnoma (08:00) — bosilsa «Muammoli» tabi ochiladi', async ({ page }) => {
  db.notifications.push({
    id: '974', userId: 'U-0004', type: 'problem_orders_daily', title: 'Muammoli buyurtmalar: 4 ta', isRead: false, createdAt: new Date(Date.now() - 60_000).toISOString(),
    body: '2026-12-16: 3 kundan ortiq bir holatda — 1, manzil noto‘g‘ri — 1, mijoz qayta so‘ragan — 2. Ro‘yxat: Nazoratchi → Muammoli buyurtmalar.',
    data: { date: '2026-12-16', total: 4, counts: { STALE_STATUS: 1, ADDRESS_INVALID: 1, CUSTOMER_REASKED: 2 }, path: '/supervisor/problem-orders' },
  });
  await loginStaff(page);
  await page.getByTestId('notification-bell').click();
  const item = page.getByTestId('notification-panel').getByTestId('notification-item').filter({ hasText: 'Muammoli buyurtmalar: 4 ta' });
  await item.getByRole('link').click();
  await expect(page).toHaveURL(/\/supervisor\/orders\/problems$/);
  await expect(rows(page)).toHaveCount(4);
});
