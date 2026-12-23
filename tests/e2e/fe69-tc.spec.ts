import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { mockBoundDeviceId } from '../../src/mocks/deviceBinding';
import { setMockRemoteAllowed } from '../../src/mocks/remoteWork';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-69 (TEL-10 «bitta hisob — bitta qurilma») — kartadagi TC1–TC2 va holatlar, taklif BE-94 bo'yicha
 * (docs/api-taklif/fe-69-qurilma-boglash.md): `X-Device-Id`, ikkinchi qurilmadan kirish — birinchisida 401
 * `SESSION_REPLACED` → «Hisobingizga boshqa qurilmadan kirildi» (umumiy-sessiya 11); admin «Qurilmani ajratish»
 * (admin-operatorlar-jamoasi.holatlar) — `GET /admin/operators/devices`, `DELETE /admin/operators/{id}/device`.
 * Operator — Dilnoza R. (U-0003, uydan ishlashga ruxsat berilgan), admin — Nodira K. (U-0007); mock baza umumiy.
 */
const DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const WINDOWS_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const DESKTOP = { width: 1440, height: 1000 };
const NARROW = { width: 360, height: 760 };

test.use({ viewport: DESKTOP, userAgent: DESKTOP_UA });

test.beforeEach(async ({ context }) => {
  // Ikki-uch brauzer va kirishlar — odatdagi 30 s yetmaydi.
  test.setTimeout(90_000);
  await installMockApi(context);
});

/** Boshqa qurilma — alohida brauzer konteksti (o'z `localStorage` i — o'z qurilma ID si), o'sha mock baza. */
async function otherDevice(browser: Browser, { viewport = DESKTOP, userAgent = DESKTOP_UA } = {}): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport, userAgent });
  await installMockApi(context, { reset: false });
  return { context, page: await context.newPage() };
}

async function signIn(page: Page, phone: string) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

const deviceIdOf = (page: Page) => page.evaluate(() => localStorage.getItem('elchi_device_id'));

/** Operator panelida keyingi so'rov — menyuning hali ochilmagan bo'limi (yangi so'rov ketadi). */
const SECTIONS = ['Mening qo‘ng‘iroqlarim', 'Smenam', 'Statistikam', 'Rejalashtirilgan qo‘ng‘iroqlar', 'Mening buyurtmalarim'];
const visited = new WeakMap<Page, number>();
async function nextOperatorRequest(page: Page) {
  const index = visited.get(page) ?? 0;
  visited.set(page, index + 1);
  await page.getByRole('navigation', { name: 'Asosiy menyu' }).getByRole('link', { name: SECTIONS[index % SECTIONS.length] }).click();
}

/** Sahifadagi 401 javoblar (`errorCode` bilan). */
function unauthorized(page: Page): string[] {
  const codes: string[] = [];
  page.on('response', (response) => {
    if (response.status() !== 401 || !response.url().includes('/api/v1/')) return;
    void response.json().then((body: { errorCode?: string }) => codes.push(body.errorCode ?? '—'), () => codes.push('—'));
  });
  return codes;
}

/** Admin brauzeridan API (mock cookie sessiyasi bilan; qurilma sarlavhasisiz). */
async function api(page: Page, method: string, path: string, body?: unknown) {
  return page.evaluate(async ({ method, path, body }) => {
    const response = await fetch(`/api/v1${path}`, {
      method, credentials: 'include', headers: { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  }, { method, path, body });
}

async function openTeam(page: Page) {
  await signIn(page, '900000007');
  await page.goto('/admin/users?tab=teams');
  await expect(page.getByTestId('operators-table').or(page.getByTestId('operators-cards')).first()).toBeVisible();
}

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('TC1 ikkinchi qurilmada kirish → birinchisida tushuntirish; «Shu qurilmada davom etish» qaytaradi, ikkinchisini chiqaradi', async ({ page, browser }) => {
  setMockRemoteAllowed('U-0003', true);
  await signIn(page, '900000003');
  await expect(page).toHaveURL(/\/operator$/);
  const first = await deviceIdOf(page);
  expect(first).toMatch(/^[0-9a-f-]{36}$/);
  expect(mockBoundDeviceId('U-0003')).toBe(first);

  // Ikkinchi qurilma (Windows kompyuteri) — kirish muvaffaqiyatli, endi u bog'langan.
  const second = await otherDevice(browser, { userAgent: WINDOWS_UA });
  await signIn(second.page, '900000003');
  const secondId = await deviceIdOf(second.page);
  expect(secondId).not.toBe(first);
  expect(mockBoundDeviceId('U-0003')).toBe(secondId);
  expect(db.userAudit[0]).toMatchObject({ action: 'user.device.replace', actorId: 'U-0003', entityId: 'U-0003', meta: { device: { client: 'WEB', browser: 'Chrome', os: 'Windows' }, previous: { client: 'WEB', browser: 'Chrome', os: 'Linux' } } });

  // Birinchi qurilma: keyingi so'rov — 401 SESSION_REPLACED → karkassiz tushuntirish (umumiy-sessiya 11).
  const codes = unauthorized(page);
  await nextOperatorRequest(page);
  const screen = page.getByTestId('session-replaced');
  await expect(screen).toBeVisible();
  expect(codes.length).toBeGreaterThan(0);
  expect(new Set(codes)).toEqual(new Set(['SESSION_REPLACED']));
  await expect(screen.getByRole('heading', { level: 1 })).toHaveText('Hisobingizga boshqa qurilmadan kirildi');
  await expect(screen).toContainText('Bitta hisob bir vaqtda bitta qurilmada ishlaydi, shuning uchun bu qurilmadagi sessiya tugadi.');
  await expect(screen).toContainText('HisobDilnoza R. · Operator');
  await expect(screen).toContainText(/Yangi kirishChrome · Windows · bugun, \d{2}:\d{2}/);
  await expect(screen).toContainText('Bronlar10 daqiqada navbatga qaytadi');
  await expect(screen.getByRole('note')).toContainText('Bu siz bo‘lmasangizDarhol nazoratchingizga xabar bering — parolingiz boshqa odamga ma’lum bo‘lishi mumkin.');
  // Karkassiz: menyu yo'q, tokenlar o'chirilgan, ichki belgilar («2-bosqich», TEL-10) ko'rinmaydi.
  await expect(page.getByRole('navigation')).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem('elchi_access_token'))).toBeNull();
  await expect(screen).not.toContainText(/2-bosqich|TEL-10|BE-94/);

  // «Shu qurilmada davom etish» — parol oynasi; qayta kirish bu qurilmani yana bog'laydi.
  await screen.getByRole('button', { name: 'Shu qurilmada davom etish' }).click();
  const relogin = page.getByTestId('session-expired');
  await expect(relogin).toContainText('Parolingizni kiriting — ish shu qurilmada davom etadi, boshqa qurilmadagi sessiya tugaydi.');
  await relogin.getByLabel('Parol').fill('Secure123');
  await relogin.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(relogin).toHaveCount(0);
  await expect(page).toHaveURL(/\/operator\/calls$/);
  await expect(page.getByRole('navigation', { name: 'Asosiy menyu' })).toBeVisible();
  expect(mockBoundDeviceId('U-0003')).toBe(first);

  // Endi ikkinchi qurilma chiqadi; «Chiqish» — kirish sahifasi.
  await nextOperatorRequest(second.page);
  const secondScreen = second.page.getByTestId('session-replaced');
  await expect(secondScreen).toContainText(/Yangi kirishChrome · Linux · bugun, \d{2}:\d{2}/);
  await secondScreen.getByRole('button', { name: 'Chiqish' }).click();
  await expect(second.page).toHaveURL(/\/login/);
  await second.context.close();

  // Birinchi qurilma ishlayveradi.
  const before = codes.length;
  await nextOperatorRequest(page);
  await expect(page).toHaveURL(/\/operator\/shift$/);
  await expect(page.getByTestId('session-replaced')).toHaveCount(0);
  expect(codes.length).toBe(before);
});

test('TC2 admin «Qurilmani ajratish» → qator yo‘qoladi, xabar va audit; operator qurilmasida «Sessiya tugadi»', async ({ page, browser }) => {
  setMockRemoteAllowed('U-0003', true);
  const operator = await otherDevice(browser);
  await signIn(operator.page, '900000003');
  const operatorDevice = await deviceIdOf(operator.page);
  expect(mockBoundDeviceId('U-0003')).toBe(operatorDevice);

  await openTeam(page);
  const list = page.getByRole('list', { name: 'Qurilmaga bog‘langan operatorlar' });
  const dilnoza = page.getByTestId('operator-device-U-0003');
  const temur = page.getByTestId('operator-device-U-1062');
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await expect(dilnoza).toContainText('Dilnoza R. — Chrome · Linux');
  await expect(dilnoza).toContainText(/bog‘langan bugun, \d{2}:\d{2} · oxirgi faollik bugun, \d{2}:\d{2} · bitta hisob — bitta qurilma/);
  await expect(temur).toContainText('Temur K. — Samsung Galaxy A54 · Android ilova');
  // Oxirgi faollik — 12 daqiqa oldin (yarim tunda «kecha» bo'lishi mumkin — sana yoki «bugun»).
  await expect(temur).toContainText(/bog‘langan \d{2}\.\d{2}\.\d{4} · oxirgi faollik [^·]+ · bitta hisob — bitta qurilma/);
  // Qator jadval ostida, o'sha panelda (dizayndagidek); ichki belgi yo'q.
  const tableBox = await page.getByTestId('operators-table').boundingBox();
  const stripBox = await temur.boundingBox();
  expect(tableBox && stripBox && stripBox.y > tableBox.y + tableBox.height - 1).toBe(true);
  await expect(list).not.toContainText('2-bosqich');
  await expect(page.getByTestId('operator-devices-missing')).toHaveCount(0);

  await dilnoza.getByRole('button', { name: 'Dilnoza R. ning qurilmasini ajratish' }).click();
  const dialog = page.getByTestId('unbind-device-dialog');
  await expect(dialog.getByRole('heading', { name: 'Dilnoza R. ning qurilmasini ajratish' })).toBeVisible();
  await expect(dialog).toContainText('Uydan ishlovchi operator');
  await expect(dialog).toContainText('QurilmaChrome · Linux');
  await expect(dialog).toContainText(/Bog‘langanbugun, \d{2}:\d{2}/);
  await expect(dialog).toContainText(/Oxirgi faollikbugun, \d{2}:\d{2}/);
  await expect(dialog).toContainText('Shu brauzerdagi panel darhol chiqadi.');
  await expect(dialog.locator('strong')).toHaveText('darhol chiqadi');
  await expect(dialog).toContainText('Bronlari 10 daqiqa ichida natija kiritilmasa navbatga qaytadi.');
  await expect(dialog).toContainText('Operator yangi qurilmada kirib, uni bog‘laydi — bitta hisob bir vaqtda bitta qurilmada.');

  // Sabab majburiy: bo'sh va 2 belgi — so'rov ketmaydi.
  let unbindCalls = 0;
  page.on('request', (request) => { if (request.method() === 'DELETE' && request.url().endsWith('/admin/operators/U-0003/device')) unbindCalls += 1; });
  const submit = dialog.getByRole('button', { name: 'Qurilmani ajratish' });
  await submit.click();
  await expect(dialog).toContainText('Sababni yozing — kamida 3 ta belgi');
  await dialog.getByLabel('Sabab').fill('ab');
  await submit.click();
  await expect(dialog.getByLabel('Sabab')).toHaveAttribute('aria-invalid', 'true');
  expect(unbindCalls).toBe(0);

  await dialog.getByLabel('Sabab').fill('  Telefoni almashdi ');
  await submit.click();
  await expect(dialog).toHaveCount(0);
  const toast = page.locator('.ant-notification-notice').filter({ hasText: 'Dilnoza R. qurilmasi ajratildi' });
  await expect(toast).toContainText('Brauzerdagi panel chiqdi. Bronlari 10 daqiqada navbatga qaytadi.');
  await expect(dilnoza).toHaveCount(0);
  await expect(temur).toBeVisible();
  expect(unbindCalls).toBe(1);
  expect(mockBoundDeviceId('U-0003')).toBeNull();
  expect(db.userAudit[0]).toMatchObject({
    action: 'user.device.unbind', actorId: 'U-0007', entityId: 'U-0003',
    meta: { reason: 'Telefoni almashdi', sessionsEnded: 1, device: { client: 'WEB', browser: 'Chrome', os: 'Linux' } },
  });

  // Admin kartasi «Oxirgi amallari» (o'zi qilgan amallar): amal, operator, qurilma va sabab.
  await page.goto('/admin/users/U-0007');
  await expect(page.getByText('Qurilma ajratildi · U-0003').first()).toBeVisible();
  await expect(page.getByText('Chrome · Linux · Telefoni almashdi').first()).toBeVisible();

  // Operator qurilmasi: keyingi so'rov — oddiy 401 → «Sessiya tugadi» (boshqa qurilma emas); qayta kirsa — yana bog'lanadi.
  await nextOperatorRequest(operator.page);
  const expired = operator.page.getByTestId('session-expired');
  await expect(expired).toContainText('Sessiya tugadi');
  await expect(operator.page.getByTestId('session-replaced')).toHaveCount(0);
  await expired.getByLabel('Parol').fill('Secure123');
  await expired.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(expired).toHaveCount(0);
  expect(mockBoundDeviceId('U-0003')).toBe(operatorDevice);
  await operator.context.close();
});

test('ilova qurilmasi: oyna matni ilova uchun; telefonda (360) qator va pastdan varaq, gorizontal aylantirish yo‘q', async ({ browser }) => {
  const admin = await otherDevice(browser, { viewport: NARROW });
  const page = admin.page;
  await openTeam(page);
  const temur = page.getByTestId('operator-device-U-1062');
  await expect(temur).toContainText('Temur K. — Samsung Galaxy A54 · Android ilova');
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await temur.getByRole('button', { name: 'Temur K. ning qurilmasini ajratish' }).click();
  const dialog = page.getByTestId('unbind-device-dialog');
  await expect(dialog).toContainText('Ilova shu qurilmada darhol chiqadi.');
  await expect(dialog).toContainText('QurilmaSamsung Galaxy A54 · Android ilova');
  // Telefonda — pastdan varaq: pastki cheti ekran pastida (16 px chekka).
  await expect.poll(async () => {
    const box = await dialog.boundingBox();
    return box ? Math.round(box.y + box.height) : 0;
  }).toBeGreaterThanOrEqual(NARROW.height - 18);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await dialog.getByLabel('Sabab').fill('Telefoni almashdi');
  await dialog.getByRole('button', { name: 'Qurilmani ajratish' }).click();
  await expect(page.locator('.ant-notification-notice').filter({ hasText: 'Temur K. qurilmasi ajratildi' })).toContainText('Ilova chiqdi. Bronlari 10 daqiqada navbatga qaytadi.');
  await expect(temur).toHaveCount(0);
  await admin.context.close();
});

test('360 px: «Hisobingizga boshqa qurilmadan kirildi» bir ustunda, tugmalar to‘liq, gorizontal aylantirish yo‘q', async ({ browser }) => {
  setMockRemoteAllowed('U-0003', true);
  const phone = await otherDevice(browser, { viewport: NARROW });
  await signIn(phone.page, '900000003');
  const second = await otherDevice(browser);
  await signIn(second.page, '900000003');
  await second.context.close();

  // Tor oynada ish joyining holat tugmasi boshqa joyda bo'lishi mumkin — sahifani qayta ochish ham so'rov yuboradi.
  await phone.page.reload();
  const screen = phone.page.getByTestId('session-replaced');
  await expect(screen.getByRole('heading', { level: 1 })).toHaveText('Hisobingizga boshqa qurilmadan kirildi');
  expect(await overflow(phone.page)).toBeLessThanOrEqual(0);
  // Karkassiz sahifada til tugmasi ham bor — amallar nomi bilan.
  for (const name of ['Chiqish', 'Shu qurilmada davom etish']) {
    const box = await screen.getByRole('button', { name, exact: true }).boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= NARROW.width).toBe(true);
  }
  await phone.context.close();
});

test('rollar va mock = backend: faqat admin va superadmin; DTO 400, 404, operator emas — 400, bog‘lanmagan — unbound:false', async ({ page, browser }) => {
  await signIn(page, '900000007');
  const devices = await api(page, 'GET', '/admin/operators/devices');
  expect(devices.status).toBe(200);
  expect(devices.body.data).toEqual([expect.objectContaining({ operatorId: 'U-1062', client: 'APP', model: 'Samsung Galaxy A54', browser: null, os: 'Android' })]);

  const auditBefore = db.userAudit.length;
  expect(await api(page, 'DELETE', '/admin/operators/U-1062/device', { reason: 'ab' })).toMatchObject({ status: 400, body: { message: ['reason must be longer than or equal to 3 characters'] } });
  expect(await api(page, 'DELETE', '/admin/operators/U-1062/device', { reason: 'x'.repeat(501) })).toMatchObject({ status: 400, body: { message: ['reason must be shorter than or equal to 500 characters'] } });
  expect(await api(page, 'DELETE', '/admin/operators/U-1062/device', {})).toMatchObject({
    status: 400, body: { message: ['reason must be a string', 'reason must be longer than or equal to 3 characters', 'reason must be shorter than or equal to 500 characters'] },
  });
  expect(await api(page, 'DELETE', '/admin/operators/U-1062/device', { reason: 'Telefoni almashdi', force: true })).toMatchObject({ status: 400, body: { message: ['property force should not exist'] } });
  expect(await api(page, 'DELETE', '/admin/operators/U-9999/device', { reason: 'Telefoni almashdi' })).toMatchObject({ status: 404, body: { message: 'Foydalanuvchi topilmadi' } });
  expect(await api(page, 'DELETE', '/admin/operators/U-0004/device', { reason: 'Telefoni almashdi' })).toMatchObject({ status: 400, body: { message: 'Qurilmaga faqat operator bog‘lanadi' } });
  expect(await api(page, 'DELETE', '/admin/operators/U-1055/device', { reason: 'Telefoni almashdi' })).toMatchObject({ status: 200, body: { data: { operatorId: 'U-1055', unbound: false, sessionsEnded: 0 } } });
  expect(db.userAudit.length).toBe(auditBefore);

  // Operator va nazoratchi — 403.
  for (const phone of ['900000003', '900000004']) {
    const other = await otherDevice(browser);
    await signIn(other.page, phone);
    expect((await api(other.page, 'GET', '/admin/operators/devices')).status).toBe(403);
    expect((await api(other.page, 'DELETE', '/admin/operators/U-1062/device', { reason: 'Telefoni almashdi' })).status).toBe(403);
    await other.context.close();
  }
  expect(mockBoundDeviceId('U-1062')).not.toBeNull();
});

test('ofisdagi operator (masofadan ishlash ruxsatisiz) bog‘lanmaydi — ikki kompyuterda ham ishlaydi; ruxsat olinsa bog‘lash o‘chadi', async ({ page, browser }) => {
  await signIn(page, '900000003');
  const second = await otherDevice(browser);
  await signIn(second.page, '900000003');
  expect(mockBoundDeviceId('U-0003')).toBeNull();
  const codes = unauthorized(page);
  await nextOperatorRequest(page);
  await expect(page).toHaveURL(/\/operator\/calls$/);
  await expect(page.getByTestId('session-replaced')).toHaveCount(0);
  await expect(page.getByTestId('session-expired')).toHaveCount(0);
  expect(codes).toEqual([]);
  await second.context.close();

  // Temur K. (ruxsatli, ilovaga bog'langan): admin ruxsatni olsa — bog'lash ham o'chadi.
  const admin = await otherDevice(browser);
  await signIn(admin.page, '900000007');
  expect((await api(admin.page, 'PUT', '/admin/operators/U-1062/remote-access', { allowed: false })).status).toBe(200);
  expect(mockBoundDeviceId('U-1062')).toBeNull();
  await admin.context.close();
});

test('eski server (404): jadval joyida, ostida «server hali bermaydi», soxta qurilma yo‘q va qayta so‘ralmaydi', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/v1/admin/operators/devices', async (route) => {
    calls += 1;
    await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ statusCode: 404, message: 'Cannot GET /api/v1/admin/operators/devices', error: 'Not Found' }) });
  });
  await openTeam(page);
  const note = page.getByTestId('operator-devices-missing');
  await expect(note).toHaveText('Qurilmaga bog‘lashni server hali bermaydi: operator qaysi qurilmada ishlayotgani va «Qurilmani ajratish» shu yerda chiqadi.');
  await expect(page.getByTestId('team-card-T-1')).toBeVisible();
  await expect(page.getByTestId('operators-table').locator('tbody tr')).toHaveCount(13);
  await expect(page.getByRole('list', { name: 'Qurilmaga bog‘langan operatorlar' })).toHaveCount(0);
  await expect(page.getByTestId('operator-devices-error')).toHaveCount(0);
  expect(calls).toBe(1);
});
