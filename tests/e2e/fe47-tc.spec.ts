import { expect, test, type Browser, type Page } from '@playwright/test';
import { addMockSiteComplaint, mockComplaints } from '../../src/mocks/handlers/complaints';
import { setMockRemoteAllowed } from '../../src/mocks/remoteWork';
import { configureMockTelephony, setMockOperatorPhone } from '../../src/mocks/telephony';
import { openStaffLogin } from './support/auth';
import { findClippedBlocks } from './support/layout';
import { installMockApi } from './support/mockApi';

/**
 * FE-47 «Shikoyatlar»: operator lid kartasida «Mijoz shikoyati» oynasi (operator-shikoyat, №109) va admin «Mijoz
 * shikoyatlari» (№178 — firibgarlik markazi namunasida). Mock (src/mocks/handlers/complaints.ts) backend BE-67 bilan bir
 * xil. Namuna: #15 yangi (L-1209, kreativ bilan), #14 yangi (L-1183, kreativsiz), #13 ko'rilmoqda (L-1270),
 * #12 chorali yopilgan, #11 chorasiz yopilgan. Operator — Dilnoza R. (U-0003), admin — Nodira K. (U-0007).
 */
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  test.setTimeout(90_000);
  await installMockApi(context);
});

async function signIn(page: Page, phone: string) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function signInOperator(page: Page) {
  await signIn(page, '900000003');
  await expect(page).toHaveURL(/\/operator$/);
  const online = page.getByRole('radio', { name: 'Onlayn' });
  await online.click();
  await expect(online).toHaveAttribute('aria-checked', 'true');
}

/** Admin — alohida brauzer konteksti, mock baza umumiy. */
async function adminPage(browser: Browser, viewport = { width: 1440, height: 1000 }) {
  const context = await browser.newContext({ viewport, hasTouch: viewport.width < 768 });
  await installMockApi(context, { reset: false });
  const page = await context.newPage();
  await signIn(page, '900000007');
  return { context, page };
}

const card = (page: Page) => page.getByTestId('lead-card');
const dialog = (page: Page) => page.getByTestId('complaint-dialog');
const panel = (page: Page) => page.getByTestId('complaint-panel');
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function openComplaintDialog(page: Page) {
  await card(page).getByRole('button', { name: /^Lid amallari/ }).click();
  const items = page.getByRole('menuitem');
  // Dizayn: ikkinchi band — «Mijoz shikoyati».
  await expect(items).toHaveText(['Mahsulot ma’lumoti', 'Mijoz shikoyati', /Tezkor tugmalar va qoidalar/]);
  await items.nth(1).click();
  await expect(dialog(page)).toBeVisible();
}

/** `POST /admin/complaints/{id}/close` so'rovlari — tekshiruv o'tmasa so'rov ketmasligi kerak (TC2). */
function trackClose(page: Page): string[] {
  const calls: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && /\/admin\/complaints\/\d+\/close$/.test(new URL(request.url()).pathname)) calls.push(request.url());
  });
  return calls;
}

test('TC1: operator lid kartasidan shikoyat yozdi — admin «Mijoz shikoyatlari» ro‘yxatida ko‘radi', async ({ page, browser }) => {
  await signInOperator(page);
  await page.getByRole('button', { name: /^Aziza/ }).first().click();
  await expect(card(page).getByRole('heading', { level: 2 })).toContainText('Aziza');
  await openComplaintDialog(page);

  const box = dialog(page);
  await expect(box.getByRole('heading', { name: 'Mijoz shikoyati' })).toBeVisible();
  await expect(box).toContainText('Aziza · lid L-1284 ·');
  await expect(box).toContainText('Lid natijasi alohida kiritiladi: shikoyat uni o‘zgartirmaydi.');
  const send = box.getByRole('button', { name: 'Shikoyatni yuborish' });
  await expect(send).toBeDisabled();
  const summary = box.getByTestId('complaint-summary');
  await expect(summary).toContainText('Shikoyatga o‘zi qo‘shiladi');
  await expect(summary).toContainText('L-1284 · Aziza · ariza');
  await expect(summary).toContainText('sotuvchi sahifasi');
  await expect(summary).toContainText('Dilnoza R.');

  // Oyna ochiq — tezkor tugmalar ishlamaydi (Alt+1 natija tanlamaydi).
  await page.keyboard.press('Alt+1');
  await expect(page.getByTestId('order-form')).toHaveCount(0);

  await box.getByText('Soxta chegirma yoki «faqat bugun»').click();
  await box.getByLabel('Reklamani qayerda ko‘rgan').selectOption({ label: 'Instagram' });
  await box.getByLabel('Mijoz so‘zlari').fill('Videoda «faqat bugun 50%» deyilgan, narx esa odatdagidek.');
  await expect(send).toBeEnabled();
  const [request] = await Promise.all([
    page.waitForRequest((req) => req.method() === 'POST' && new URL(req.url()).pathname === '/api/v1/admin/complaints'),
    send.click(),
  ]);
  // Backend DTO (forbidNonWhitelisted): operator faqat lid va matn yuboradi.
  expect(request.postDataJSON()).toEqual({
    leadId: 'L-1284',
    text: 'Soxta chegirma yoki «faqat bugun»\nReklama: Instagram\nMijoz so‘zlari: Videoda «faqat bugun 50%» deyilgan, narx esa odatdagidek.',
  });

  await expect(dialog(page)).toHaveCount(0);
  const toast = page.locator('.ant-notification-notice').filter({ hasText: 'Shikoyat yuborildi' });
  await expect(toast).toContainText('Admin «Mijoz shikoyatlari»da ko‘radi');
  await expect(card(page).getByTestId('complaint-badge')).toContainText(/^Shikoyat yuborildi · \d{2}:\d{2}$/);
  await expect(card(page).getByTestId('complaint-history')).toContainText('Shikoyat yuborildi — soxta chegirma yoki «faqat bugun» · Dilnoza R.');
  expect(mockComplaints()[0]).toMatchObject({ id: '16', status: 'NEW', source: 'OPERATOR_CALL', leadId: 'L-1284', createdBy: 'U-0003' });

  const admin = await adminPage(browser);
  await admin.page.getByRole('navigation', { name: 'Asosiy menyu' }).getByRole('link', { name: 'Murojaatlar', exact: true }).click();
  await expect(admin.page).toHaveURL(/\/admin\/complaints$/);
  await expect(admin.page.getByRole('heading', { level: 1 })).toHaveText('Mijoz shikoyatlari');
  await expect(admin.page.getByTestId('complaint-tab-NEW')).toContainText('Yangi3');
  const item = admin.page.getByTestId('complaint-item-16');
  await expect(item).toContainText('Soxta chegirma yoki «faqat bugun»');
  await expect(item).toContainText('#16 · L-1284');
  await expect(item).toContainText('Yangi');
  await expect(panel(admin.page)).toContainText('Shikoyat #16');
  await expect(panel(admin.page).getByTestId('complaint-text')).toHaveText('Videoda «faqat bugun 50%» deyilgan, narx esa odatdagidek.');
  await expect(panel(admin.page)).toContainText('Operator qo‘ng‘irog‘i');
  await expect(panel(admin.page)).toContainText('Instagram');
  await expect(panel(admin.page).getByTestId('complaint-lead-link')).toHaveText('L-1284');
  await expect(panel(admin.page)).toContainText('****');
  await admin.context.close();
});

test('Oyna holatlari: «Boshqa» — so‘zlar majburiy; aloqa yo‘q — matn saqlanadi, «Qayta yuborish»', async ({ page }) => {
  await signInOperator(page);
  await page.getByRole('button', { name: /^Aziza/ }).first().click();
  await openComplaintDialog(page);
  const box = dialog(page);
  await box.getByText('Boshqa', { exact: true }).click();
  await expect(box).toContainText('«Boshqa» tanlanganda izoh majburiy');
  await expect(box.getByLabel(/Mijoz so‘zlari/)).toHaveAttribute('aria-invalid', 'true');
  await expect(box.getByRole('button', { name: 'Shikoyatni yuborish' })).toBeDisabled();
  await box.getByLabel(/Mijoz so‘zlari/).fill('Kuryer qo‘pol gapirdi');
  await expect(box).not.toContainText('«Boshqa» tanlanganda izoh majburiy');

  await page.route('**/api/v1/admin/complaints', (route) => route.abort('internetdisconnected'));
  await box.getByRole('button', { name: 'Shikoyatni yuborish' }).click();
  await expect(box.getByTestId('complaint-error')).toContainText('Shikoyat yuborilmadi');
  await expect(box.getByTestId('complaint-error')).toContainText('Server bilan aloqa yo‘q. Yozganlaringiz saqlanib qoldi — qayta yuboring.');
  await expect(box.getByLabel(/Mijoz so‘zlari/)).toHaveValue('Kuryer qo‘pol gapirdi');
  await page.unroute('**/api/v1/admin/complaints');
  await box.getByRole('button', { name: 'Qayta yuborish' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(card(page).getByTestId('complaint-history')).toContainText('Shikoyat yuborildi — boshqa · Dilnoza R.');
  expect(mockComplaints()[0].text).toBe('Boshqa\nMijoz so‘zlari: Kuryer qo‘pol gapirdi');
});

test('TC2: yopishda chora majburiy — tanlovsiz va izohsiz yopilmaydi, so‘rov ketmaydi', async ({ page }) => {
  await signIn(page, '900000007');
  const closes = trackClose(page);
  await page.goto('/admin/complaints?id=14');
  await expect(panel(page)).toContainText('Shikoyat #14');
  const form = page.getByTestId('complaint-close-form');
  // Kreativ bog'lanmagan — «Kreativni o'chirish» o'chiq.
  await expect(form.getByTestId('measure-REMOVE_CREATIVE')).toBeDisabled();
  await expect(form).toContainText('Shikoyatga kreativ bog‘lanmagan');

  await form.getByTestId('complaint-close').click();
  await expect(form).toContainText('Chorani tanlang yoki «Chorasiz yopish»ni belgilang');
  await expect(form).toContainText('Izoh yozing — izohsiz shikoyat yopilmaydi');
  await form.getByTestId('complaint-comment').fill('Yozuv tinglandi');
  await form.getByTestId('complaint-close').click();
  await expect(form).toContainText('Chorani tanlang yoki «Chorasiz yopish»ni belgilang');
  await form.getByTestId('measure-MISLEADING_AD').check();
  await form.getByTestId('measure-none').check();
  // «Chorasiz» choralarni olib tashlaydi (ikkalasi birga emas).
  await expect(form.getByTestId('measure-MISLEADING_AD')).not.toBeChecked();
  await form.getByTestId('complaint-comment').fill('   ');
  await form.getByTestId('complaint-close').click();
  await expect(form).toContainText('Izoh yozing — izohsiz shikoyat yopilmaydi');
  await expect(form).not.toContainText('Chorani tanlang');
  expect(closes).toEqual([]);
  await expect(page.getByTestId('complaint-status')).toHaveText('Yangi');
  expect(mockComplaints().find((item) => item.id === '14')?.status).toBe('NEW');
});

test('TC4: admin izoh bilan hal qildi — «Hal qilindi», chora firibgarlik markazida', async ({ page }) => {
  await signIn(page, '900000007');
  await page.goto('/admin/complaints?status=IN_REVIEW');
  await expect(page.getByTestId('complaint-tab-CLOSED')).toContainText('Hal qilindi2');
  await expect(panel(page)).toContainText('Shikoyat #13');
  await expect(page.getByTestId('complaint-status')).toHaveText('Ko‘rib chiqilmoqda');
  const form = page.getByTestId('complaint-close-form');
  await form.getByTestId('measure-MISLEADING_AD').check();
  await form.getByTestId('complaint-comment').fill('Yozuv tinglandi: «bepul yetkazish» sahifada yo‘q. Sotuvchi ogohlantiriladi.');
  await form.getByTestId('complaint-close').click();

  await expect(page.locator('.ant-notification-notice').filter({ hasText: 'Shikoyat hal qilindi' })).toContainText('#13 «Hal qilindi»ga o‘tdi. Chora firibgarlik markazida qayd etildi.');
  await expect(page.getByTestId('complaint-status')).toHaveText('Hal qilindi');
  const decision = page.getByTestId('complaint-decision');
  await expect(decision).toContainText('Nodira K.');
  await expect(decision.getByTestId('complaint-measures')).toHaveText('Aldovli reklama deb belgilash');
  await expect(decision.getByTestId('complaint-close-comment')).toHaveText('Yozuv tinglandi: «bepul yetkazish» sahifada yo‘q. Sotuvchi ogohlantiriladi.');
  await expect(decision.getByRole('link', { name: /Firibgarlik hodisasi #\d+/ })).toBeVisible();
  await expect(page.getByTestId('complaint-tab-CLOSED')).toContainText('Hal qilindi3');

  // «Hal qilindi» tabida — yangi yopilgani tepada.
  await page.getByTestId('complaint-tab-CLOSED').click();
  await expect(page.getByTestId('complaint-item-13')).toContainText('Hal qilindi');

  // Yangi shikoyat: «Ko'rib chiqishga olish», keyin chorasiz yopish.
  await page.goto('/admin/complaints?id=15');
  await page.getByTestId('complaint-review').click();
  await expect(page.getByTestId('complaint-status')).toHaveText('Ko‘rib chiqilmoqda');
  await expect(page.getByTestId('complaint-review')).toHaveCount(0);
  const next = page.getByTestId('complaint-close-form');
  await next.getByTestId('measure-none').check();
  await next.getByTestId('complaint-comment').fill('Mijozga narx tushuntirildi — asossiz.');
  await next.getByTestId('complaint-close').click();
  await expect(page.getByTestId('complaint-status')).toHaveText('Hal qilindi');
  await expect(page.getByTestId('complaint-measures')).toHaveText('Chorasiz');
  expect(mockComplaints().find((item) => item.id === '15')).toMatchObject({ status: 'CLOSED', measures: [], closedBy: 'U-0007', fraudIncidentId: null });
});

test('BE-137: saytdan kelgan lidsiz shikoyat — sotuvchisiz, tasdiqlanmagan; faqat izoh bilan yopiladi', async ({ page }) => {
  const site = addMockSiteComplaint({ text: 'Kuryer kelmadi, pulni qaytarishmayapti', phone: '+998901112233', orderNumber: 'L-999' });
  await signIn(page, '900000007');
  await page.goto(`/admin/complaints?id=${site.id}`);
  await expect(page.getByTestId(`complaint-item-${site.id}`)).toContainText('sotuvchisiz');
  await expect(page.getByTestId(`complaint-item-${site.id}`)).toContainText('lid topilmadi');
  const box = panel(page);
  await expect(box).toContainText(`Shikoyat #${site.id}`);
  await expect(box).toContainText('Mijozning o‘zi · Sayt formasi');
  await expect(box.locator('dd', { hasText: 'sotuvchisiz' })).toBeVisible();
  await expect(box.locator('dd', { hasText: 'aniqlanmagan' })).toBeVisible();
  await expect(box.locator('dd', { hasText: 'lid topilmadi' })).toBeVisible();
  await expect(box.locator('dd', { hasText: '— · ****2233' })).toBeVisible();
  await expect(box.locator('dt:has-text("Mijoz yozgan raqam") + dd')).toHaveText('L-999');
  await expect(box.getByTestId('complaint-unverified')).toContainText('kim yozgani tasdiqlanmagan');
  // Sotuvchi va lid havolasi yo'q (`/admin/users/null` emas), qo'ng'iroq yozuvlari eslatmasi ham.
  await expect(box.locator('a[href^="/admin/users/"], a[href^="/admin/leads/"]')).toHaveCount(0);
  const form = page.getByTestId('complaint-close-form');
  for (const measure of ['REMOVE_CREATIVE', 'MISLEADING_AD', 'BLOCK_AFFILIATE']) await expect(form.getByTestId(`measure-${measure}`)).toBeDisabled();
  await expect(form).toContainText('Shikoyat sotuvchiga bog‘lanmagan — faqat izoh bilan yopiladi');
  await form.getByTestId('measure-none').check();
  await form.getByTestId('complaint-comment').fill('Mijozga qo‘ng‘iroq qilindi, kuryer xizmatiga yuborildi');
  await form.getByTestId('complaint-close').click();
  await expect(page.getByTestId('complaint-status')).toHaveText('Hal qilindi');
  expect(mockComplaints().find((item) => item.id === site.id)).toMatchObject({ status: 'CLOSED', measures: [], fraudIncidentId: null });
});

test('Mezon 2: shikoyat lid va buyurtma kartasida ko‘rinadi; lid kartasidan admin yozadi', async ({ page }) => {
  await signIn(page, '900000007');
  await page.goto('/admin/leads/L-1209');
  const lead = page.getByTestId('related-complaints');
  await expect(lead.getByTestId('related-complaint-15')).toContainText('Soxta chegirma yoki «faqat bugun»');
  await expect(lead.getByTestId('related-complaint-15')).toContainText('Yangi');

  await page.getByTestId('complaint-write').click();
  const box = dialog(page);
  await expect(box.getByLabel('Manba')).toHaveValue('SUPERVISOR');
  await box.getByText('Davolash va’dasi').click();
  await box.getByLabel('Kreativ').selectOption({ index: 1 });
  const [request] = await Promise.all([
    page.waitForRequest((req) => req.method() === 'POST' && new URL(req.url()).pathname === '/api/v1/admin/complaints'),
    box.getByRole('button', { name: 'Shikoyatni yuborish' }).click(),
  ]);
  expect(request.postDataJSON()).toMatchObject({ leadId: 'L-1209', text: 'Davolash va’dasi', source: 'SUPERVISOR', creativeId: expect.any(String) });
  await expect(lead.getByTestId('related-complaint-16')).toContainText('Davolash va’dasi');

  // Ro'yxatdan shu shikoyat ochiladi.
  await lead.getByTestId('related-complaint-16').getByRole('link').click();
  await expect(page).toHaveURL(/\/admin\/complaints\?id=16/);
  await expect(panel(page)).toContainText('Shikoyat #16');
  await expect(panel(page)).toContainText('Nazoratchi yoki admin');

  await page.goto('/admin/orders/O-1183');
  const order = page.getByTestId('related-complaints');
  await expect(order.getByTestId('related-complaint-14')).toContainText('Davolash va’dasi');
  await expect(order.getByTestId('related-complaint-15')).toHaveCount(0);

  // Shikoyatsiz lid — bo'sh holat.
  await page.goto('/admin/leads/L-1267');
  await expect(page.getByTestId('related-complaints')).toContainText('Shikoyat yo‘q');
});

test('TC3 (360): admin telefonda — ro‘yxat, shikoyat sahifasi va yopish gorizontal aylantirishsiz', async ({ browser }) => {
  const { context, page } = await adminPage(browser, { width: 360, height: 780 });
  await page.goto('/admin/complaints');
  await expect(page.getByTestId('complaint-list')).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  expect(await findClippedBlocks(page)).toEqual([]);
  await page.getByTestId('complaint-item-15').click();
  await expect(page).toHaveURL(/\/admin\/complaints\/15$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Shikoyat #15');
  const form = page.getByTestId('complaint-close-form');
  await form.getByTestId('complaint-close').click();
  await expect(form).toContainText('Chorani tanlang yoki «Chorasiz yopish»ni belgilang');
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  expect(await findClippedBlocks(page)).toEqual([]);
  await form.getByTestId('measure-none').check();
  await form.getByTestId('complaint-comment').fill('Asossiz');
  await form.getByTestId('complaint-close').click();
  await expect(page.getByTestId('complaint-status')).toHaveText('Hal qilindi');
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await context.close();
});

test('TC3 (360): masofaviy operator telefonda shikoyat oynasi — pastdan varaq, sig‘adi', async ({ browser }) => {
  setMockOperatorPhone('U-0003', 'MOBILE', '+998904123715', 'U-0007');
  setMockRemoteAllowed('U-0003', true);
  configureMockTelephony({ configured: true, scale: 0.2, recordingReadyMs: 0 });
  const context = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true });
  await installMockApi(context, { reset: false });
  const page = await context.newPage();
  await signIn(page, '900000003');
  // Bron qilingan Aziza (L-1284) — «Bronlarim» dan ochiladi.
  await page.getByRole('button', { name: 'Onlayn bo‘lish' }).click();
  await page.getByRole('button', { name: /Aziza/ }).first().click();
  await expect(card(page).getByRole('heading', { level: 2 })).toHaveText('Aziza');
  await openComplaintDialog(page);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  const box = dialog(page);
  const width = await box.evaluate((node) => node.getBoundingClientRect().width);
  expect(width).toBeLessThanOrEqual(360);
  await box.getByText('Narx yoki yetkazish boshqacha aytilgan').click();
  await box.getByRole('button', { name: 'Shikoyatni yuborish' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(card(page).getByTestId('complaint-badge')).toBeVisible();
  await context.close();
});
