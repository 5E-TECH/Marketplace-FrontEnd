import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { updateMockOperatorLead } from '../../src/mocks/handlers/operator';
import { mockRemoteWork, setMockRemoteWork } from '../../src/mocks/remoteWork';
import { configureMockTelephony, setMockOperatorPhone } from '../../src/mocks/telephony';
import { tashkentDate } from '../../src/shared/lib/tashkentTime';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-50 (DZ-11) «Operator ish joyi telefon va planshetda va admin «Masofadan ishlash» ruxsati» — kartadagi TC1–TC7 va
 * qabul mezonlari. Operator — Dilnoza R. (U-0003), admin — Nodira K. (U-0007); mock baza umumiy (ikki brauzer).
 * Ruxsat, uni yoqish/o'chirish va qurilma tekshiruvi backendda yo'q — mock taklifni takrorlaydi
 * (docs/api-taklif/fe-50-operator-masofaviy.md); `mockRemoteWork=absent` — hozirgi backend.
 */
const PHONE = { width: 390, height: 844 };
const TABLET = { width: 768, height: 1024 };
const MOBILE = '+998904123715';
const NODIRA = { id: 'U-0007', name: 'Nodira Karimova', role: 'ADMIN' };

test.use({ viewport: PHONE, hasTouch: true });

test.beforeEach(async ({ context }) => {
  // Ikki brauzer, qo'ng'iroq bosqichlari va 10 soniyalik holat so'rovi — odatdagi 30 s yetmaydi.
  test.setTimeout(120_000);
  await installMockApi(context);
  configureMockTelephony({ configured: true, scale: 0.2, recordingReadyMs: 0 });
});

async function signIn(page: Page, phone: string) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Admin ruxsat bergan holat: qo'ng'iroq keladigan mobil raqam va `remoteWork.allowed`. */
function allowRemote() {
  setMockOperatorPhone('U-0003', 'MOBILE', MOBILE, 'U-0007');
  // Ruxsat «1 daqiqa oldin», lekin Toshkentdagi bugungi kun boshidan oldin emas: test 00:00–00:01 da yursa ham
  // «Nodira K. bugun …» chiqadi (aks holda kechagi sana chiqib, TC2 yarim tunda yiqilardi).
  const now = Date.now();
  const todayStart = Date.parse(`${tashkentDate(now)}T00:00:00+05:00`);
  setMockRemoteWork('U-0003', { allowed: true, grantedAt: new Date(Math.max(now - 60_000, todayStart)).toISOString(), grantedBy: NODIRA });
}

/** Namunadagi bron (Aziza · L-1284) muddati o'tgan — navbatga qaytadi; operatorda faqat olingan lid qoladi. */
function expireSeedBooking() {
  updateMockOperatorLead('L-1284', (lead) => ({ ...lead, bookedUntil: new Date(Date.now() - 1_000).toISOString() }));
}

/** `/api/v1/operator/*` so'rovlari va ularning `X-Client-Device` sarlavhasi. */
function trackOperatorCalls(page: Page): Array<{ call: string; device: string | undefined }> {
  const calls: Array<{ call: string; device: string | undefined }> = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/v1/operator/')) calls.push({ call: `${request.method()} ${url.pathname}`, device: request.headers()['x-client-device'] });
  });
  return calls;
}

async function adminCard(browser: Browser, viewport = { width: 1440, height: 1000 }): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport });
  await installMockApi(context, { reset: false });
  const page = await context.newPage();
  await signIn(page, '900000007');
  await page.goto('/admin/users/U-0003');
  await expect(page.getByTestId('staff-remote')).toBeVisible();
  return { context, page };
}

/** Telefon: «Onlayn bo‘lish» → «Keyingi lid» → Sarvar (L-1275) yoki navbatga qaytgan bron. */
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

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('TC1 ruxsatsiz operator telefonda — «Faqat kompyuterda», ish amallari serverda yopiq; planshetda ham', async ({ page, browser }) => {
  const calls = trackOperatorCalls(page);
  await signIn(page, '900000003');
  await expect(page).toHaveURL(/\/operator$/);
  const stub = page.getByTestId('operator-phone');
  await expect(stub.getByTestId('desktop-only')).toContainText('Ish joyi faqat kompyuterda');
  await expect(stub).toContainText('Admin ruxsat bersa telefondan ham ishlaysiz.');
  await expect(stub).toContainText('Holat telefondan o‘zgarmaydi.');
  await expect(page.getByRole('button', { name: /Keyingi lid/ })).toHaveCount(0);
  await expect(page.getByTestId('lead-card')).toHaveCount(0);
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  // Sahifa faqat ochiq o'qish yo'llarini chaqirdi (holat, bronlar, …); hammasi `X-Client-Device: PHONE` bilan.
  expect(calls.length).toBeGreaterThan(0);
  expect(calls.every((item) => item.device === 'PHONE')).toBe(true);
  expect(calls.map((item) => item.call)).not.toContain('POST /api/v1/operator/leads/next');
  // Server (taklif §3): ruxsatsiz telefondan lid kartasi — 403 REMOTE_WORK_REQUIRED.
  const refused = await page.evaluate(async () => {
    const response = await fetch('/api/v1/operator/leads/L-1284', { headers: { 'X-Client-Device': 'PHONE' }, credentials: 'include' });
    return { status: response.status, code: ((await response.json()) as { errorCode?: string }).errorCode };
  });
  expect(refused).toEqual({ status: 403, code: 'REMOTE_WORK_REQUIRED' });

  // Planshet (sensorli, 768): o'sha sahifa, planshet matni bilan.
  const tablet = await browser.newContext({ viewport: TABLET, hasTouch: true });
  await installMockApi(tablet, { reset: false });
  const tabletPage = await tablet.newPage();
  await signIn(tabletPage, '900000003');
  await expect(tabletPage.getByTestId('desktop-only')).toContainText('Ish joyi faqat kompyuterda');
  await expect(tabletPage.getByTestId('operator-phone')).toContainText('Admin ruxsat bersa planshet va telefondan ham ishlaysiz.');
  await expect(tabletPage.getByRole('button', { name: /Keyingi lid/ })).toHaveCount(0);
  await tablet.close();
});

test('TC2 ruxsat bor — telefonda ish joyi ochiladi: ruxsat kartasi, «Onlayn bo‘lish», navbat va lid kartasi', async ({ page }) => {
  allowRemote();
  await signIn(page, '900000003');
  const granted = page.getByTestId('remote-granted');
  await expect(granted).toContainText('Telefondan ishlashga ruxsat berildi');
  await expect(granted).toContainText('Nodira K. bugun');
  await expect(granted).toContainText('+998 90 412 37 15');
  await expect(page.getByTestId('remote-status')).toContainText('Bronlarim: 1/5');
  await expect(page.getByTestId('desktop-only')).toHaveCount(0);

  await takeLeadOnPhone(page);
  await expect(page.getByTestId('remote-status')).toContainText('Bronlarim: 2/5');
  // Qo'ng'iroq telefon orqali: brauzer softfoni va «Qurilma» tugmasi yo'q, pastda «Qo‘ng‘iroq qilish».
  await expect(page.getByTestId('softphone')).toHaveCount(0);
  await expect(page.getByTestId('remote-footer').getByTestId('call-start')).toHaveText('Qo‘ng‘iroq qilish');
  await expect(page.getByTestId('remote-footer')).toContainText('Avval telefoningiz jiringlaydi');
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test('TC2 planshetda ruxsat bilan — ish joyi ochiladi, qo‘ng‘iroq telefon orqali', async ({ browser }) => {
  allowRemote();
  const tablet = await browser.newContext({ viewport: TABLET, hasTouch: true });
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

test('TC4 «Hozir» o‘chirildi — ochiq telefon sahifasi yopiladi, suhbat uziladi, lid navbatga qaytadi', async ({ page, browser }) => {
  allowRemote();
  await signIn(page, '900000003');
  await takeLeadOnPhone(page);
  await startTalk(page);

  const admin = await adminCard(browser);
  const section = admin.page.getByTestId('staff-remote');
  await expect(section.getByTestId('remote-badge')).toHaveText('Yoqilgan');
  await expect(section.getByTestId('staff-remote-now')).toContainText(/telefonda · suhbatda \d{2}:\d{2} · L-1275$/);
  await section.getByRole('button', { name: 'Ruxsatni o‘chirish' }).click();
  const dialog = admin.page.getByTestId('remote-revoke-dialog');
  await expect(dialog).toContainText('Dilnoza R. — masofadan ishlashni o‘chirish');
  await expect(dialog.getByRole('radio', { name: 'Suhbatdan keyin' })).toBeChecked();
  await dialog.getByRole('radio', { name: 'Hozir' }).check();
  await expect(dialog.getByTestId('remote-revoke-consequences')).toContainText('Suhbat uziladi. L-1275 navbat boshiga qaytadi');
  await dialog.getByRole('button', { name: 'Hozir o‘chirish' }).click();
  await expect(admin.page.getByText('Dilnoza R. — masofadan ishlash o‘chirildi')).toBeVisible();
  await expect(section).toHaveAttribute('data-state', 'off');
  expect(mockRemoteWork('U-0003')).toMatchObject({ allowed: false, revokeMode: 'NOW', pending: null });
  expect(db.userAudit.slice(0, 2).map((entry) => entry.action).sort()).toEqual(['user.remote_work.close', 'user.remote_work.revoke']);

  // Operator: qo'ng'iroq so'rovi (har soniya) yoki holat so'rovi — sahifa yopiladi.
  const closed = page.getByTestId('operator-remote-closed');
  await expect(closed).toBeVisible({ timeout: 15_000 });
  await expect(closed).toContainText('Telefonda ish joyi yopildi');
  await expect(closed).toContainText('L-1275 navbatga qaytdi');
  await expect(page.getByTestId('lead-card')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Keyingi lid/ })).toHaveCount(0);
  await admin.context.close();
});

test('TC4 «Suhbatdan keyin» — yangi lid berilmaydi, natija saqlangach telefon sahifasi yopiladi', async ({ page, browser }) => {
  allowRemote();
  // Namunadagi bron navbatga qaytadi va «Keyingi lid» uni qayta beradi — operatorda bitta bron qoladi.
  expireSeedBooking();
  await signIn(page, '900000003');
  await takeLeadOnPhone(page, 'Aziza');
  await startTalk(page);

  const admin = await adminCard(browser);
  const section = admin.page.getByTestId('staff-remote');
  await section.getByRole('button', { name: 'Ruxsatni o‘chirish' }).click();
  const dialog = admin.page.getByTestId('remote-revoke-dialog');
  await expect(dialog).toContainText(/Dilnoza R\. suhbatni tugatib natijani kiritadi \(bron \d{2}:\d{2} gacha\)/);
  await dialog.getByLabel('Izoh').fill('Ofisga qaytdi');
  await dialog.getByRole('button', { name: 'Ruxsatni o‘chirish' }).click();
  await expect(admin.page.getByText('Dilnoza R. suhbatni tugatgach o‘chadi')).toBeVisible();
  await expect(section.getByTestId('remote-badge')).toHaveText('Suhbatdan keyin o‘chadi');
  await expect(section).toContainText('Yangi lid berilmaydi. L-1284 natijasi kiritilgach telefondagi ish joyi yopiladi');
  expect(mockRemoteWork('U-0003')).toMatchObject({ allowed: true, pending: { comment: 'Ofisga qaytdi' } });

  // Operatorda: ogohlantirish (holat so'rovi — 10 s ichida), suhbat davom etadi.
  await expect(page.getByTestId('remote-ending')).toContainText('Admin masofadan ishlashni o‘chirdi', { timeout: 15_000 });
  await expect(page.getByTestId('remote-footer')).toHaveAttribute('data-phase', 'talk');
  await page.getByRole('button', { name: 'Qo‘ng‘iroqni tugatish' }).click();
  const sheet = page.getByTestId('call-result-sheet');
  await sheet.getByRole('radio', { name: /O‘ylab ko‘radi/ }).click();
  await sheet.getByRole('button', { name: 'Davom etish' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Rejalashtirish/ }).click();

  const closed = page.getByTestId('operator-remote-closed');
  await expect(closed).toBeVisible({ timeout: 15_000 });
  await expect(closed).toContainText(/L-1284 · Aziza — natija \d{2}:\d{2} da saqlandi, keyin ish joyi yopildi/);
  expect(mockRemoteWork('U-0003')).toMatchObject({ allowed: false, pending: null, revokeMode: 'AFTER_CALL' });
  expect(db.userAudit[0]).toMatchObject({ action: 'user.remote_work.close', actorName: 'Tizim', meta: { mode: 'AFTER_CALL', leadId: 'L-1284' } });

  // Admin kartasi: «O‘chiq», oxirgi o'zgarish — telefonda yopilgan payt.
  await admin.page.reload();
  await expect(section.getByTestId('remote-badge')).toHaveText('O‘chiq');
  await expect(section.getByTestId('staff-remote-last')).toContainText(/o‘chirdi · telefondagi ish joyi \d{2}:\d{2} da yopildi/);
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

test('TC7 admin ruxsat beradi → ochiq telefon sahifasi ochiladi va «Keyingi lid» ishlaydi', async ({ page, browser }) => {
  setMockOperatorPhone('U-0003', 'MOBILE', MOBILE, 'U-0007');
  await signIn(page, '900000003');
  await expect(page.getByTestId('desktop-only')).toBeVisible();

  const admin = await adminCard(browser);
  const section = admin.page.getByTestId('staff-remote');
  await expect(section.getByTestId('remote-badge')).toHaveText('O‘chiq');
  await expect(section.getByTestId('staff-remote-call')).toContainText('+998 90 412 37 15');
  await section.getByRole('button', { name: 'Ruxsat berish' }).click();
  const dialog = admin.page.getByTestId('remote-grant-dialog');
  await expect(dialog).toContainText('Dilnoza R. ga masofadan ishlash ruxsati');
  await expect(dialog).toContainText('Mijoz raqami ko‘rinmaydi — faqat oxirgi 4 raqam, nusxalab bo‘lmaydi.');
  await expect(dialog).toContainText('+998 90 412 37 15');
  await dialog.getByRole('button', { name: 'Ruxsat berish' }).click();
  await expect(admin.page.getByText('Dilnoza R. — masofadan ishlash yoqildi')).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(section.getByTestId('remote-badge')).toHaveText('Yoqilgan');
  expect(db.userAudit[0]).toMatchObject({ action: 'user.remote_work.grant', entityId: 'U-0003', meta: { after: { allowed: true } } });

  // Operator sahifani yangilamaydi: holat so'rovi (10 s) — ish joyi ochiladi.
  await expect(page.getByTestId('remote-granted')).toBeVisible({ timeout: 15_000 });
  await takeLeadOnPhone(page);
  // Admin kartasida «Hozir»: telefonda, lid bronda.
  await admin.page.reload();
  await expect(section.getByTestId('staff-remote-now')).toContainText(/telefonda · lid bronda · L-12\d\d$/);
  await admin.context.close();
});

test('Mezon 6: kompyuterda ish joyi o‘zgarmaydi — ruxsat bor-yo‘qligidan qat’i nazar (sarlavha DESKTOP)', async ({ browser }) => {
  // Ruxsat yoqilgan, telefoni — ofis ichki raqami (1003, stol telefoni): kompyuterda hammasi avvalgidek.
  setMockRemoteWork('U-0003', { allowed: true, grantedAt: new Date().toISOString(), grantedBy: NODIRA });
  configureMockTelephony({ softphone: false });
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await installMockApi(desktop, { reset: false });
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
  expect(calls.every((item) => item.device === 'DESKTOP')).toBe(true);
  // 768 sensorsiz (noutbuk oynasi) — ham kompyuter.
  await page.setViewportSize({ width: 768, height: 1000 });
  await expect(page.getByTestId('lead-card')).toBeVisible();
  await expect(page.getByTestId('desktop-only')).toHaveCount(0);
  await desktop.close();
});

test('Mezon 4: hozirgi backend (maydon yo‘q) — soxta ruxsat yo‘q: telefonda «Faqat kompyuterda», admin bo‘limi «ko‘rinmaydi»', async ({ page, browser, context }) => {
  allowRemote();
  const baseURL = test.info().project.use.baseURL;
  await context.addCookies([{ name: 'mockRemoteWork', value: 'absent', url: baseURL }]);
  await signIn(page, '900000003');
  await expect(page.getByTestId('desktop-only')).toContainText('Ish joyi faqat kompyuterda');
  await expect(page.getByTestId('remote-granted')).toHaveCount(0);

  const adminContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await adminContext.addCookies([{ name: 'mockRemoteWork', value: 'absent', url: baseURL }]);
  await installMockApi(adminContext, { reset: false });
  const admin = await adminContext.newPage();
  await signIn(admin, '900000007');
  await admin.goto('/admin/users/U-0003');
  const section = admin.getByTestId('staff-remote');
  await expect(section).toHaveAttribute('data-state', 'unavailable');
  await expect(section).toContainText('Ruxsat holati hozircha ko‘rinmaydi');
  await expect(section.getByRole('button', { name: 'Ruxsat berish' })).toBeDisabled();
  // Ro'yxatda «Ish joyi» filtri va «masofadan» belgisi yo'q.
  await admin.goto('/admin/users');
  await expect(admin.getByTestId('staff-table')).toBeVisible();
  await expect(admin.getByLabel(/^Ish joyi/)).toHaveCount(0);
  await expect(admin.getByTestId('staff-remote-mark')).toHaveCount(0);
  await adminContext.close();
});

test('Mezon 4: holat so‘rovi yiqilsa — telefonda «Faqat kompyuterda» barqaror, so‘rovlar aylanib ketmaydi', async ({ page }) => {
  allowRemote();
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
});

test('Admin ro‘yxati: «Ish joyi» filtri, «masofadan» belgisi va bo‘sh natija (DZ-11 14–17); bloklanganga ruxsat yo‘q', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await installMockApi(context, { reset: false });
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
  const context = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true });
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
