import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { mockOperatorLeads } from '../../src/mocks/handlers/operator';
import { mockRemoteAllowed, setMockRemoteAllowed } from '../../src/mocks/remoteWork';
import { configureMockTelephony, setMockOperatorPhone } from '../../src/mocks/telephony';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-50 (DZ-11) «Operator ish joyi telefon va planshetda va admin «Masofadan ishlash» ruxsati» — kartadagi TC1–TC7 va
 * qabul mezonlari, backend BE-78 bo'yicha: ruxsat `GET/PUT /admin/operators/{id}/remote-access`, masofaviy so'rov —
 * `X-Client-Platform: mobile` yoki telefon User-Agent; ruxsatsiz operator — 403 `REMOTE_ACCESS_DENIED`, ruxsat olinsa —
 * sessiyalar tugaydi (401). Operator — Dilnoza R. (U-0003), admin — Nodira K. (U-0007); mock baza umumiy (ikki brauzer).
 */
const PHONE = { width: 390, height: 844 };
const TABLET = { width: 768, height: 1024 };
const MOBILE = '+998904123715';
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPAD_UA = 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const DENIED = 'Telefon yoki planshetdan ishlashga ruxsat yo‘q. Kompyuterdan kiring yoki adminga murojaat qiling';

test.use({ viewport: PHONE, hasTouch: true, userAgent: IPHONE_UA });

/**
 * Kompyuter brauzeri (odatiy User-Agent). `browser.newContext()` ham `test.use` dagi iPhone User-Agent ini oladi — server
 * uni masofaviy deb biladi, shuning uchun kompyuter kontekstlarida User-Agent va sensor aniq beriladi.
 */
async function desktopContext(browser: Browser, viewport = { width: 1440, height: 1000 }, hasTouch = false): Promise<BrowserContext> {
  const context = await browser.newContext({ viewport, hasTouch, userAgent: DESKTOP_UA });
  await installMockApi(context, { reset: false });
  return context;
}

test.beforeEach(async ({ context }) => {
  // Ikki brauzer, qo'ng'iroq bosqichlari va 10 soniyalik holat so'rovi — odatdagi 30 s yetmaydi.
  test.setTimeout(120_000);
  await installMockApi(context);
  configureMockTelephony({ configured: true, scale: 0.2, recordingReadyMs: 0 });
});

async function fillLogin(page: Page, phone: string) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
}

async function signIn(page: Page, phone: string) {
  await fillLogin(page, phone);
  await expect(page).not.toHaveURL(/\/login/);
}

/** Admin ruxsat bergan holat: qo'ng'iroq keladigan mobil raqam va `remote_allowed`. */
function allowRemote() {
  setMockOperatorPhone('U-0003', 'MOBILE', MOBILE, 'U-0007');
  setMockRemoteAllowed('U-0003', true);
}

/** `/api/v1/operator/*` so'rovlari va ularning `X-Client-Platform` sarlavhasi. */
function trackOperatorCalls(page: Page): Array<{ call: string; platform: string | undefined }> {
  const calls: Array<{ call: string; platform: string | undefined }> = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/v1/operator/')) calls.push({ call: `${request.method()} ${url.pathname}`, platform: request.headers()['x-client-platform'] });
  });
  return calls;
}

/** Admin — kompyuter brauzeri (odatiy User-Agent), Dilnoza R. kartasi. */
async function adminCard(browser: Browser, viewport = { width: 1440, height: 1000 }, user = 'U-0003'): Promise<{ context: BrowserContext; page: Page }> {
  const context = await desktopContext(browser, viewport);
  const page = await context.newPage();
  await signIn(page, '900000007');
  await page.goto(`/admin/users/${user}`);
  await expect(page.getByTestId('staff-remote')).toHaveAttribute('data-state', /on|off/);
  return { context, page };
}

/** Telefon: «Onlayn bo‘lish» → «Keyingi lid» → Sarvar (L-1275). */
async function takeLeadOnPhone(page: Page, name = 'Sarvar') {
  await page.getByRole('button', { name: 'Onlayn bo‘lish' }).click();
  await page.getByRole('button', { name: /Keyingi lid/ }).click();
  await expect(page.getByTestId('lead-card').getByRole('heading', { level: 2 })).toHaveText(name);
}

/** Qo'ng'iroq: avval operator telefoni (ulanmoqda), keyin suhbat. */
async function startTalk(page: Page) {
  const footer = page.getByTestId('remote-footer');
  await footer.getByTestId('call-start').click();
  await expect(footer).toHaveAttribute('data-phase', /connecting|ringing|talk/);
  await expect(footer).toHaveAttribute('data-phase', 'talk', { timeout: 10_000 });
}

/** Admin brauzeridan API (mock cookie sessiyasi bilan). */
async function api(page: Page, method: string, path: string, body?: unknown) {
  return page.evaluate(async ({ method, path, body }) => {
    const response = await fetch(`/api/v1${path}`, {
      method, credentials: 'include', headers: { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  }, { method, path, body });
}

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('TC1 ruxsatsiz operator telefondan — kirish rad etiladi; tor oynada «Faqat kompyuterda», server so‘rovlarni yopadi; planshetda ham', async ({ page, browser }) => {
  // Telefon brauzeri (User-Agent): sessiya ochilmaydi — 403, kirish sahifasida sababi.
  await fillLogin(page, '900000003');
  const notice = page.getByRole('alert').filter({ hasText: 'Ish joyi faqat kompyuterda' });
  await expect(notice).toContainText(DENIED);
  await expect(page).toHaveURL(/\/login/);
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  // Kompyuter brauzerining tor oynasi (390, sensorli): kirish bor, ish joyi — «Faqat kompyuterda»; `/operator/*` so'rovlari
  // `X-Client-Platform: mobile` bilan, server ularni 403 bilan yopadi — holat bloki ko'rsatilmaydi (soxta «Oflayn 0/3» yo'q).
  const narrow = await desktopContext(browser, PHONE, true);
  const narrowPage = await narrow.newPage();
  const calls = trackOperatorCalls(narrowPage);
  await signIn(narrowPage, '900000003');
  await expect(narrowPage).toHaveURL(/\/operator$/);
  const stub = narrowPage.getByTestId('operator-phone');
  await expect(stub.getByTestId('desktop-only')).toContainText('Ish joyi faqat kompyuterda');
  await expect(stub).toContainText('Admin ruxsat bersa telefondan ham ishlaysiz.');
  await expect(stub.getByText('Holat telefondan o‘zgarmaydi.')).toHaveCount(0);
  await expect(narrowPage.getByRole('button', { name: /Keyingi lid/ })).toHaveCount(0);
  await expect(narrowPage.getByTestId('lead-card')).toHaveCount(0);
  expect(await overflow(narrowPage)).toBeLessThanOrEqual(0);
  expect(calls.length).toBeGreaterThan(0);
  expect(calls.every((item) => item.platform === 'mobile')).toBe(true);
  expect(calls.map((item) => item.call)).not.toContain('POST /api/v1/operator/leads/next');
  const refused = await narrowPage.evaluate(async () => {
    const response = await fetch('/api/v1/operator/leads/L-1284', { headers: { 'X-Client-Platform': 'mobile' }, credentials: 'include' });
    return { status: response.status, code: ((await response.json()) as { errorCode?: string }).errorCode };
  });
  expect(refused).toEqual({ status: 403, code: 'REMOTE_ACCESS_DENIED' });
  await narrow.close();

  // Planshet brauzeri (iPad, 768): kirish ham rad etiladi.
  const tablet = await browser.newContext({ viewport: TABLET, hasTouch: true, userAgent: IPAD_UA });
  await installMockApi(tablet, { reset: false });
  const tabletPage = await tablet.newPage();
  await fillLogin(tabletPage, '900000003');
  await expect(tabletPage.getByRole('alert').filter({ hasText: 'Ish joyi faqat kompyuterda' })).toContainText(DENIED);
  // Sensorli planshet o'lchamidagi kompyuter oynasi — planshet matni.
  const narrowTablet = await desktopContext(browser, TABLET, true);
  const narrowTabletPage = await narrowTablet.newPage();
  await signIn(narrowTabletPage, '900000003');
  await expect(narrowTabletPage.getByTestId('desktop-only')).toContainText('Ish joyi faqat kompyuterda');
  await expect(narrowTabletPage.getByTestId('operator-phone')).toContainText('Admin ruxsat bersa planshet va telefondan ham ishlaysiz.');
  await tablet.close();
  await narrowTablet.close();
});

test('TC2 ruxsat bor — telefonda ish joyi ochiladi: ruxsat kartasi, «Onlayn bo‘lish», navbat va lid kartasi', async ({ page }) => {
  allowRemote();
  await signIn(page, '900000003');
  const granted = page.getByTestId('remote-granted');
  await expect(granted).toContainText('Telefondan ishlashga ruxsat berildi');
  await expect(granted).toContainText('Admin masofadan ishlashni yoqdi.');
  await expect(granted).toContainText('Qo‘ng‘iroq avval mobil raqamingizga keladi');
  await expect(page.getByTestId('remote-status')).toContainText('Bronlarim: 1/5');
  await expect(page.getByTestId('desktop-only')).toHaveCount(0);

  await takeLeadOnPhone(page);
  await expect(page.getByTestId('remote-status')).toContainText('Bronlarim: 2/5');
  // Qo'ng'iroq telefon orqali: brauzer softfoni yo'q, pastda «Qo‘ng‘iroq qilish».
  await expect(page.getByTestId('softphone')).toHaveCount(0);
  await expect(page.getByTestId('remote-footer').getByTestId('call-start')).toHaveText('Qo‘ng‘iroq qilish');
  await expect(page.getByTestId('remote-footer')).toContainText('Avval telefoningiz jiringlaydi');
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test('TC2 planshetda ruxsat bilan — ish joyi ochiladi, qo‘ng‘iroq telefon orqali', async ({ browser }) => {
  allowRemote();
  const tablet = await browser.newContext({ viewport: TABLET, hasTouch: true, userAgent: IPAD_UA });
  await installMockApi(tablet, { reset: false });
  const page = await tablet.newPage();
  await signIn(page, '900000003');
  // Planshet (operator-masofaviy.planshet): odatdagi ish joyi, yuqori qatorda holat menyusi, «Qo‘ng‘iroq: telefoningiz orqali».
  await expect(page.getByTestId('remote-call-status')).toContainText('Qo‘ng‘iroq: telefoningiz orqali');
  await expect(page.getByTestId('desktop-only')).toHaveCount(0);
  await page.getByRole('button', { name: /Oflayn/ }).click();
  await page.getByRole('menuitemradio', { name: 'Onlayn' }).click();
  await page.getByRole('button', { name: /Keyingi lid/ }).click();
  await expect(page.getByTestId('lead-card').getByRole('heading', { level: 2 })).toHaveText('Sarvar');
  await expect(page.getByTestId('lead-phone-digits')).toHaveText(/^\*{4}\d{4}$/);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await tablet.close();
});

test('TC3 qo‘ng‘iroq tugadi — natija varag‘i o‘zi ochiladi; «O‘ylab ko‘radi» saqlanadi', async ({ page }) => {
  allowRemote();
  await signIn(page, '900000003');
  await takeLeadOnPhone(page);
  await startTalk(page);
  await expect(page.getByTestId('call-result-sheet')).toHaveCount(0);
  await page.getByRole('button', { name: 'Qo‘ng‘iroqni tugatish' }).click();

  const sheet = page.getByTestId('call-result-sheet');
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText('Qo‘ng‘iroq tugadi · natija');
  await expect(sheet).toContainText(/Sarvar · L-1275 · \d{2}:\d{2} · yozuv saqlandi/);
  await expect(sheet.getByRole('radio', { name: /Javob bermadi/ })).toBeDisabled();
  await expect(sheet.getByRole('button', { name: 'Davom etish' })).toBeDisabled();
  await sheet.getByRole('radio', { name: /O‘ylab ko‘radi/ }).click();
  await sheet.getByRole('button', { name: 'Davom etish' }).click();
  await expect(sheet).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button', { name: /Rejalashtirish/ }).click();
  await expect(page.getByText(/L-1275 · Sarvar → «Qayta qo‘ng‘iroq»/)).toBeVisible();
  await expect(page.getByTestId('lead-card')).toHaveCount(0);
});

test('TC3 mijoz javob bermadi — varaqda tizim natijasi tanlangan, «Tasdiqlash» saqlaydi', async ({ page }) => {
  allowRemote();
  configureMockTelephony({ scenario: 'NO_ANSWER' });
  await signIn(page, '900000003');
  await takeLeadOnPhone(page);
  await page.getByTestId('remote-footer').getByTestId('call-start').click();
  const sheet = page.getByTestId('call-result-sheet');
  await expect(sheet).toBeVisible({ timeout: 15_000 });
  await expect(sheet).toContainText('mijoz javob bermadi');
  const radios = sheet.getByRole('radio');
  await expect(radios.first()).toHaveAttribute('aria-checked', 'true');
  await expect(radios.first()).toBeDisabled();
  await expect(sheet.getByTestId('sheet-next')).toContainText('Lid navbatga qaytadi');
  await sheet.getByRole('button', { name: 'Tasdiqlash' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('lead-card')).toHaveCount(0);
});

test('TC4 ruxsat olindi — telefon sahifasi yopiladi («Sessiya tugadi»), suhbatsiz bron navbatga qaytadi, qayta kirish rad etiladi', async ({ page, browser }) => {
  allowRemote();
  await signIn(page, '900000003');
  // Bronlarda: namunadagi Aziza (L-1284) va olingan Sarvar (L-1275) — Sarvar bilan suhbat.
  await takeLeadOnPhone(page);
  await startTalk(page);

  const admin = await adminCard(browser);
  const section = admin.page.getByTestId('staff-remote');
  await expect(section.getByTestId('remote-badge')).toHaveText('Yoqilgan');
  await expect(section.getByTestId('staff-remote-call')).toContainText('+998 90 412 37 15');
  await section.getByRole('button', { name: 'Ruxsatni o‘chirish' }).click();
  const dialog = admin.page.getByTestId('remote-revoke-dialog');
  await expect(dialog).toContainText('Dilnoza R. — masofadan ishlashni o‘chirish');
  // BE-78 faqat darhol o'chiradi: «Suhbatdan keyin» ko'rinadi, tanlab bo'lmaydi; izoh saqlanmaydi.
  await expect(dialog.getByRole('radio', { name: 'Suhbatdan keyin' })).toBeDisabled();
  await expect(dialog.getByTestId('remote-mode-after-call')).toContainText('hozircha yo‘q');
  await expect(dialog.getByRole('radio', { name: 'Hozir' })).toBeChecked();
  await expect(dialog.getByLabel('Izoh')).toBeDisabled();
  const consequences = dialog.getByTestId('remote-revoke-consequences');
  await expect(consequences).toContainText('Hamma sessiyalar tugaydi — kompyuterda ham qayta kirish kerak bo‘ladi.');
  await expect(consequences).toContainText('Suhbatsiz bronlar natijasiz navbatga qaytadi, holat «Oflayn» bo‘ladi.');
  await expect(consequences).toContainText('Joriy suhbat uzilmaydi');
  await dialog.getByRole('button', { name: 'Hozir o‘chirish' }).click();
  await expect(admin.page.getByText('Dilnoza R. — masofadan ishlash o‘chirildi')).toBeVisible();
  await expect(admin.page.getByText('1 ta bron navbatga qaytdi, hamma sessiyalar tugadi.')).toBeVisible();
  await expect(section).toHaveAttribute('data-state', 'off');
  expect(mockRemoteAllowed('U-0003')).toBe(false);
  expect(db.userAudit[0]).toMatchObject({ action: 'user.remote-access.update', entityId: 'U-0003', meta: { from: true, to: false, sessionsEnded: true } });
  // Aziza navbatga qaytdi, suhbatdagi Sarvar operatorda qoldi; holat — «Oflayn».
  const status = (id: string) => mockOperatorLeads().find((lead) => lead.id === id)?.status;
  expect(status('L-1284')).not.toBe('BOOKED');
  expect(status('L-1275')).toBe('BOOKED');
  expect(db.operator.state).toBe('OFFLINE');

  // Telefon: keyingi so'rov 401 → «Sessiya tugadi»; qayta kirish — 403 sababi bilan.
  const expired = page.getByTestId('session-expired');
  await expect(expired).toBeVisible({ timeout: 15_000 });
  await expect(expired).toContainText('Sessiya tugadi');
  await expired.getByLabel('Parol').fill('Secure123');
  await expired.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(expired).toContainText(DENIED);
  await admin.context.close();
});

test('TC5 390 px: holat qatori, navbat, lid kartasi, pastki panel va natija varag‘i DZ-11 tartibida; 360 da gorizontal aylantirish yo‘q', async ({ page }) => {
  allowRemote();
  await signIn(page, '900000003');
  await takeLeadOnPhone(page);
  const status = page.getByTestId('remote-status');
  const card = page.getByTestId('lead-card');
  const footer = page.getByTestId('remote-footer');
  // Holat qatori — sarlavha ostida, butun kenglikda; lid kartasi — undan keyin; pastki panel — yopishqoq.
  const statusBox = await status.boundingBox();
  const cardBox = await card.boundingBox();
  expect(statusBox && cardBox && statusBox.y < cardBox.y).toBe(true);
  expect(statusBox?.width).toBeGreaterThanOrEqual(PHONE.width - 1);
  expect(await footer.evaluate((node) => getComputedStyle(node).position)).toBe('sticky');
  await expect(page.getByRole('heading', { name: /Bronlarim/ })).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  await startTalk(page);
  await page.getByRole('button', { name: 'Qo‘ng‘iroqni tugatish' }).click();
  const sheet = page.getByTestId('call-result-sheet');
  await expect(sheet).toBeVisible();
  // Varaq pastdan (R7): yuqorisi ekran o'rtasidan pastda boshlanmaydi, pastki cheti ekran pastida (16 px ichki chekka).
  // Oyna ochilish animatsiyasi bilan chiqadi — sekin mashinada (CI) o'lchov joyiga tushguncha kutiladi.
  await expect.poll(async () => {
    const box = await sheet.boundingBox();
    return Boolean(box && box.y > 80 && PHONE.height - (box.y + box.height) <= 24);
  }).toBe(true);
  for (const name of ['Buyurtma tasdiqlandi', 'Keyinroq qiling', 'O‘ylab ko‘radi', 'Aniq rad etdi']) await expect(sheet.getByRole('radio', { name: new RegExp(name) })).toBeVisible();
  await sheet.getByRole('button', { name: 'Skriptga qaytish' }).click();

  await page.setViewportSize({ width: 360, height: 780 });
  await expect(card).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test('TC6 mijoz raqami ****4567: faqat oxirgi 4 raqam, belgilanmaydi va nusxalanmaydi', async ({ page }) => {
  allowRemote();
  await signIn(page, '900000003');
  // Bron qilingan Aziza (L-1284, …4567) — «Bronlarim» dan ochiladi.
  await page.getByRole('button', { name: 'Onlayn bo‘lish' }).click();
  await page.getByRole('button', { name: /Aziza/ }).first().click();
  const digits = page.getByTestId('lead-phone-digits');
  await expect(digits).toHaveText('****4567');
  await expect(page.getByTestId('lead-phone-masked')).toContainText('yashirin, nusxalanmaydi');
  expect(await digits.evaluate((node) => getComputedStyle(node).userSelect)).toBe('none');
  const blocked = await digits.evaluate((node) => ['copy', 'cut', 'contextmenu', 'dragstart'].map((type) => {
    const event = type === 'copy' || type === 'cut' ? new ClipboardEvent(type, { bubbles: true, cancelable: true }) : new MouseEvent(type, { bubbles: true, cancelable: true });
    node.dispatchEvent(event);
    return event.defaultPrevented;
  }));
  expect(blocked).toEqual([true, true, true, true]);
  // Nusxa taqiqi faqat raqamda — kartaning boshqa joyida emas.
  const elsewhere = await page.getByTestId('lead-card').getByRole('heading', { level: 2 }).evaluate((node) => {
    const event = new ClipboardEvent('copy', { bubbles: true, cancelable: true });
    node.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(elsewhere).toBe(false);
  // To'liq raqam DOM da yo'q.
  const text = await page.locator('body').innerText();
  expect(text).not.toMatch(/(\+?998)?[\s-]?\(?\d{2}\)?[\s-]?\d{3}[\s-]?\d{2}[\s-]?67/);
  expect(text.match(/\*{4}4567/g)?.length).toBeGreaterThanOrEqual(1);
});

test('TC7 admin ruxsat beradi → telefondan kirish ochiladi va «Keyingi lid» ishlaydi', async ({ page, browser }) => {
  setMockOperatorPhone('U-0003', 'MOBILE', MOBILE, 'U-0007');
  await fillLogin(page, '900000003');
  await expect(page.getByRole('alert').filter({ hasText: 'Ish joyi faqat kompyuterda' })).toBeVisible();

  const admin = await adminCard(browser);
  const section = admin.page.getByTestId('staff-remote');
  await expect(section.getByTestId('remote-badge')).toHaveText('O‘chiq');
  await expect(section.getByTestId('staff-remote-call')).toContainText('+998 90 412 37 15');
  await section.getByRole('button', { name: 'Ruxsat berish' }).click();
  const dialog = admin.page.getByTestId('remote-grant-dialog');
  await expect(dialog).toContainText('Dilnoza R. ga masofadan ishlash ruxsati');
  await expect(dialog).toContainText('Mijoz raqami ko‘rinmaydi — faqat oxirgi 4 raqam, nusxalab bo‘lmaydi.');
  await expect(dialog.getByTestId('remote-grant-call')).toContainText('+998 90 412 37 15');
  await dialog.getByRole('button', { name: 'Ruxsat berish' }).click();
  await expect(admin.page.getByText('Dilnoza R. — masofadan ishlash yoqildi')).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(section.getByTestId('remote-badge')).toHaveText('Yoqilgan');
  expect(mockRemoteAllowed('U-0003')).toBe(true);
  expect(db.userAudit[0]).toMatchObject({ action: 'user.remote-access.update', entityId: 'U-0003', meta: { from: false, to: true, sessionsEnded: false } });

  // Telefondan qayta kirish — ish joyi ochiladi, «Keyingi lid» lid beradi. (Tugmadagi yuklanish belgisi antd chiqish
  // animatsiyasida qoladi — nomi «loading Kirish» bo'lishi mumkin, shuning uchun forma tugmasi.)
  await page.locator('form button[type="submit"]').click();
  await expect(page).not.toHaveURL(/\/login/);
  await expect(page.getByTestId('remote-granted')).toBeVisible();
  await takeLeadOnPhone(page);
  // Ro'yxatda «masofadan» belgisi.
  await admin.page.goto('/admin/users?place=remote');
  await expect(admin.page.getByTestId('staff-table').getByTestId('staff-row-U-0003')).toContainText('U-0003 · masofadan');
  await admin.context.close();
});

test('TC7 mobil raqam biriktirilmagan — «Keyingi lid» 409, «Qo‘ng‘iroq ulanmagan»; admin kartasida «mobil raqam yo‘q»', async ({ page, browser }) => {
  // Ruxsat bor, telefoni — ofis ichki raqami (1003): telefondan lid berilmaydi.
  setMockRemoteAllowed('U-0003', true);
  await signIn(page, '900000003');
  await expect(page.getByTestId('remote-granted')).toBeVisible();
  await page.getByRole('button', { name: 'Onlayn bo‘lish' }).click();
  const next = page.getByRole('button', { name: /Keyingi lid/ });
  await next.click();
  await expect(page.getByTestId('remote-no-call')).toContainText('Qo‘ng‘iroq ulanmagan');
  await expect(page.getByTestId('remote-no-call')).toContainText('Mobil raqamingiz qo‘ng‘iroq tizimiga biriktirilmagan');
  await expect(next).toBeDisabled();
  await expect(page.getByTestId('lead-card')).toHaveCount(0);

  const admin = await adminCard(browser);
  const call = admin.page.getByTestId('staff-remote-call');
  await expect(call).toContainText('mobil raqam yo‘q');
  await expect(call).toContainText('«Qo‘ng‘iroq telefoni» da mobil raqam kiriting');
  await admin.context.close();
});

test('Mezon 6: kompyuterda ish joyi o‘zgarmaydi — ruxsat bor-yo‘qligidan qat’i nazar, sarlavha yuborilmaydi', async ({ browser }) => {
  // Ruxsat yoqilgan, telefoni — ofis ichki raqami (1003, stol telefoni): kompyuterda hammasi avvalgidek.
  setMockRemoteAllowed('U-0003', true);
  configureMockTelephony({ softphone: false });
  const desktop = await desktopContext(browser);
  const page = await desktop.newPage();
  const calls = trackOperatorCalls(page);
  await signIn(page, '900000003');
  await expect(page.getByRole('heading', { name: 'Bronlarim (1/5)' })).toBeVisible();
  await expect(page.getByTestId('remote-status')).toHaveCount(0);
  await expect(page.getByTestId('remote-granted')).toHaveCount(0);
  await page.getByRole('radio', { name: 'Onlayn' }).click();
  await page.getByRole('button', { name: /Keyingi lid/ }).click();
  await expect(page.getByTestId('lead-card').getByRole('heading', { level: 2 })).toHaveText('Sarvar');
  // To'liq (niqoblangan) raqam odatdagidek, nusxa taqiqi yo'q; softfon — brauzerda.
  await expect(page.getByTestId('lead-phone-masked')).toHaveCount(0);
  await expect(page.getByTestId('softphone')).toBeVisible();
  expect(calls.length).toBeGreaterThan(0);
  expect(calls.every((item) => item.platform === undefined)).toBe(true);
  // 768 sensorsiz (noutbuk oynasi) — ham kompyuter.
  await page.setViewportSize({ width: 768, height: 1000 });
  await expect(page.getByTestId('lead-card')).toBeVisible();
  await expect(page.getByTestId('desktop-only')).toHaveCount(0);
  await desktop.close();
  // Ruxsatsiz ham kompyuterda o'zgarishsiz.
  setMockRemoteAllowed('U-0003', false);
  const second = await desktopContext(browser);
  const secondPage = await second.newPage();
  await signIn(secondPage, '900000003');
  await expect(secondPage.getByRole('heading', { name: /Bronlarim/ })).toBeVisible();
  await expect(secondPage.getByTestId('desktop-only')).toHaveCount(0);
  await second.close();
});

test('Mezon 4: holat so‘rovi yiqilsa — tor oynada «Faqat kompyuterda» barqaror, so‘rovlar aylanib ketmaydi', async ({ browser }) => {
  allowRemote();
  const narrow = await desktopContext(browser, PHONE, true);
  const page = await narrow.newPage();
  let calls = 0;
  await page.route('**/api/v1/operator/state', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    calls += 1;
    await route.fulfill({ status: 502, json: { statusCode: 502, message: 'Bad Gateway', errorCode: 'BAD_GATEWAY', requestId: 'e2e' } });
  });
  await signIn(page, '900000003');
  const stub = page.getByTestId('desktop-only');
  await expect(stub).toContainText('Ish joyi faqat kompyuterda');
  const before = calls;
  // 3 soniya: sahifa «yuklanmoqda» ga qaytmaydi va har soniyada qayta so'ramaydi (10 s davr).
  await page.waitForTimeout(3_000);
  await expect(stub).toBeVisible();
  await expect(page.getByTestId('remote-loading')).toHaveCount(0);
  expect(calls - before).toBeLessThanOrEqual(2);
  await narrow.close();
});

test('Mock = backend: PUT …/remote-access tekshiruvlari, 403/404/400, bir xil qiymat auditsiz, rol o‘zgarsa ruxsat o‘chadi', async ({ browser }) => {
  const admin = await adminCard(browser);
  const { page } = admin;
  // Javob — umumiy qobiq (`{ statusCode, message, data }`), xato — `message` massivi (ValidationPipe).
  expect(await api(page, 'GET', '/admin/operators/U-1062/remote-access')).toEqual({ status: 200, body: { statusCode: 200, message: 'OK', data: { operatorId: 'U-1062', allowed: true, mobileReady: true, releasedBookings: 0 } } });
  const empty = await api(page, 'PUT', '/admin/operators/U-0003/remote-access', {});
  expect(empty.status).toBe(400);
  expect(empty.body.message).toEqual(['allowed must be a boolean value']);
  const extra = await api(page, 'PUT', '/admin/operators/U-0003/remote-access', { allowed: false, comment: 'x', mode: 'NOW' });
  expect(extra.body.message).toEqual(['property comment should not exist', 'property mode should not exist']);
  const mode = await api(page, 'PUT', '/admin/operators/U-0003/remote-access', { mode: 'NOW' });
  expect(mode.body.message).toEqual(['property mode should not exist', 'allowed must be a boolean value']);
  expect(await api(page, 'PUT', '/admin/operators/U-9999/remote-access', { allowed: true })).toMatchObject({ status: 404, body: { message: 'Foydalanuvchi topilmadi' } });
  expect(await api(page, 'GET', '/admin/operators/U-0007/remote-access')).toMatchObject({ status: 400, body: { message: 'Masofadan ishlash ruxsati faqat operatorga beriladi' } });
  // Bir xil qiymat — yozuvsiz; `false` bronlarni baribir qaytaradi.
  const audits = db.userAudit.length;
  expect(await api(page, 'PUT', '/admin/operators/U-0003/remote-access', { allowed: false })).toMatchObject({ status: 200, body: { data: { allowed: false } } });
  expect(db.userAudit.length).toBe(audits);
  // Bloklangan operatorga backend beradi (blok ruxsatni o'zgartirmaydi).
  expect(await api(page, 'PUT', '/admin/operators/U-1078/remote-access', { allowed: true })).toMatchObject({ status: 200, body: { data: { allowed: true } } });
  await admin.context.close();

  // Operator — 403 (faqat ADMIN, SUPERADMIN).
  const operator = await desktopContext(browser);
  const operatorPage = await operator.newPage();
  await signIn(operatorPage, '900000003');
  expect(await api(operatorPage, 'PUT', '/admin/operators/U-0003/remote-access', { allowed: true })).toMatchObject({ status: 403, body: { errorCode: 'FORBIDDEN' } });
  await operator.close();

  // Rol o'zgarsa (superadmin) — ruxsat o'chadi.
  const superadmin = await desktopContext(browser);
  const superPage = await superadmin.newPage();
  await signIn(superPage, '900000008');
  expect(mockRemoteAllowed('U-1062')).toBe(true);
  expect((await api(superPage, 'PATCH', '/admin/users/U-1062/role', { role: 'SUPERVISOR' })).status).toBe(200);
  expect(mockRemoteAllowed('U-1062')).toBe(false);
  await superadmin.close();
});

test('Admin ro‘yxati: «Ish joyi» filtri, «masofadan» belgisi va bo‘sh natija (DZ-11 14–17); bloklanganga ruxsat yo‘q', async ({ browser }) => {
  const context = await desktopContext(browser);
  const page = await context.newPage();
  await signIn(page, '900000007');
  await page.goto('/admin/users?place=remote');
  const table = page.getByTestId('staff-table');
  await expect(table.getByTestId('staff-remote-mark')).toHaveCount(1);
  await expect(table.getByTestId('staff-row-U-1062')).toContainText('U-1062 · masofadan');
  await expect(table).toContainText('Operator · 1 ta — ruxsati bor operator');
  await expect(page.getByText('Filtr faqat operatorlarga tegishli: boshqa rollarda ish joyi yo‘q.')).toBeVisible();

  await page.getByPlaceholder('Ism, telefon yoki ID').fill('Marjona');
  const empty = page.getByTestId('staff-empty');
  await expect(empty).toContainText('Masofadan ishlaydigan Marjona yo‘q');
  await expect(empty).toContainText('Marjona I. ga ruxsat berilmagan. Qidiruvni yoki «Ish joyi» filtrini tozalang.');
  await empty.getByRole('button', { name: 'Filtrlarni tozalash' }).click();
  await expect(page).toHaveURL(/\/admin\/users$/);

  await page.goto('/admin/users?place=desktop&role=OPERATOR_LEAD');
  await expect(table.getByTestId('staff-remote-mark')).toHaveCount(0);
  await expect(table.getByTestId('staff-row-U-1062')).toHaveCount(0);

  // Bloklangan Kamron D. (U-1078): «Ruxsat berish» o'chiq, sababi bilan.
  await page.goto('/admin/users/U-1078');
  const section = page.getByTestId('staff-remote');
  await expect(section).toContainText('Ish joyi ochilmaydi — xodim bloklangan.');
  await expect(section.getByRole('button', { name: 'Ruxsat berish' })).toBeDisabled();
  await expect(section).toContainText('Bloklangan xodimga ruxsat berib bo‘lmaydi.');
  await context.close();
});

test('Admin telefonda (360): karta bo‘limi va «Ruxsat berish» varag‘i gorizontal aylantirishsiz', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true, userAgent: IPHONE_UA });
  await installMockApi(context, { reset: false });
  const page = await context.newPage();
  await signIn(page, '900000007');
  await page.goto('/admin/users/U-1055');
  const section = page.getByTestId('staff-remote');
  await expect(section).toContainText(/Ish joyi faqat kompyuterda ochiladi\.|sukut bo‘yicha o‘chiq/);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await section.getByRole('button', { name: 'Ruxsat berish' }).click();
  await expect(page.getByTestId('remote-grant-dialog')).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await context.close();
});
