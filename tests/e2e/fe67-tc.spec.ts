import { expect, test, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { findMockUser } from '../../src/mocks/fixtures/users';
import { setMockSupervisorOperatorState } from '../../src/mocks/handlers/supervisor';
import { answerMockMonitor, configureMockLiveMonitor, mockMonitorRows } from '../../src/mocks/liveMonitorStore';
import { advanceMockCall, configureMockTelephony, deleteMockOperatorPhone, getMockCall, hangupMockCall, startMockCall } from '../../src/mocks/telephony';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';
import { mainNav, pageTitle } from './support/shell';

/**
 * FE-67 «Nazoratchi: «Jonli qo‘ng‘iroqlar»» (sahifalar-royxati №128 `nazoratchi-jonli`; karkas-E: «Qo‘ng‘iroq yozuvlari»
 * ichidagi «Jonli» yorlig'i) — TC1 («Faol qo‘ng‘iroq → «Tinglash»»), TC2 («Qo‘shilish» → tasdiq oynasi), holatlar
 * (ro'yxat, tinglanmoqda, shivirlanmoqda, qo'shildi, bo'sh), server hali bermaydi (404), rollar va 360 px.
 * Backend taklifi — docs/api-taklif/fe-67-jonli-qongiroqlar.md; mock (src/mocks/handlers/liveCalls.ts) — o'sha tartibda.
 * Nazoratchi — Rustam Qodirov (900000004, ichki raqam 1004). Faol qo'ng'iroqlar: Shohruh M. L-1249 (suhbatda), Temur K.
 * L-1246 (suhbatda, admin Nodira K. tinglayapti), Sanjar B. L-1257 (suhbatda), Sabina X. L-1254 (mijozga qo'ng'iroq),
 * Zarina H. L-1267 (operator telefoni jiringlayapti).
 */
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  test.setTimeout(90_000);
  await installMockApi(context);
  configureMockTelephony({ configured: true });
  // Go'shakni test o'zi oladi (`answerMockMonitor`) — «Telefoningiz jiringlayapti» holati barqaror ko'rinadi.
  configureMockLiveMonitor({ answerMs: null });
});

async function staffLogin(page: Page, phone: string, home: RegExp) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(home);
}

async function openLive(page: Page) {
  await staffLogin(page, '900000004', /\/supervisor$/);
  await mainNav(page).getByRole('link', { name: 'Qo‘ng‘iroq yozuvlari' }).click();
  await page.getByTestId('recordings-sections').getByRole('tab', { name: 'Jonli' }).click();
  await expect(page).toHaveURL(/\/supervisor\/recordings\/live$/);
  await expect(page.getByTestId('live-row').first()).toBeVisible();
}

const row = (page: Page, lead: string) => page.getByTestId('live-row').filter({ hasText: lead });
const action = (page: Page, lead: string, name: 'Tinglash' | 'Shivirlash' | 'Qo‘shilish') => row(page, lead).getByRole('button', { name: new RegExp(`^${name}: `) });
const session = (page: Page) => page.getByTestId('live-session');
const sessionState = (page: Page) => page.getByTestId('live-session-state');
const toast = (page: Page, title: string) => page.locator('.ant-notification-notice').filter({ hasText: title });
const monitorAudit = () => db.userAudit.filter((entry) => entry.action.startsWith('call.monitor.')).map((entry) => [entry.action, entry.entityId, entry.meta.after ?? entry.meta.before]);

async function expectNoOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

/** Telefon kartasidagi tugma yozuvlari to'liq ko'rinadi (kesilmaydi, «…» yo'q). */
async function expectActionLabelsFit(page: Page) {
  const cut = await page.getByTestId('live-row').first().locator('button span').evaluateAll((spans) =>
    spans.filter((span) => span.scrollWidth > span.clientWidth + 1).map((span) => span.textContent));
  expect(cut).toEqual([]);
}

test('ro‘yxat: «Qo‘ng‘iroq yozuvlari» → «Jonli»; sonlar, holatlar, band qator, mijoz raqami — oxirgi 4 raqam', async ({ page }) => {
  await openLive(page);
  await expect(pageTitle(page)).toHaveText('Qo‘ng‘iroq yozuvlari');
  await expect(mainNav(page).locator('[aria-current="page"]')).toHaveText(/^Qo‘ng‘iroq yozuvlari/);
  await expect(page.getByTestId('recordings-sections').getByRole('tab', { name: 'Jonli' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('live-tile-active')).toContainText('5');
  await expect(page.getByTestId('live-tile-active')).toContainText('suhbatda 3 · ulanmoqda 2');
  await expect(page.getByTestId('live-tile-monitored')).toContainText('1');
  await expect(page.getByTestId('live-tile-longest')).toContainText('Shohruh M. · L-1249');
  await expect(page.getByTestId('live-phone')).toHaveText('Tizim ichki raqamingizga (1004) qo‘ng‘iroq qiladi — go‘shakni oling.');
  // Tartib: suhbatdagilar (eng uzuni tepada), keyin ulanayotganlar.
  await expect(page.getByTestId('live-row')).toHaveCount(5);
  await expect(page.getByTestId('live-row').first()).toContainText('Shohruh M.');
  await expect(row(page, 'L-1249')).toContainText('Gavhar · ****');
  await expect(row(page, 'L-1249')).toContainText('Oshxona tarozisi');
  await expect(row(page, 'L-1249')).toContainText('Hech kim kuzatmayapti');
  await expect(row(page, 'L-1246')).toContainText('Nodira K. tinglayapti');
  await expect(action(page, 'L-1246', 'Tinglash')).toBeDisabled();
  await expect(action(page, 'L-1246', 'Tinglash')).toHaveAttribute('title', 'Nodira K. kuzatyapti — bir suhbatni bir kishi kuzatadi');
  await expect(row(page, 'L-1254')).toContainText('Mijozga qo‘ng‘iroq');
  await expect(action(page, 'L-1254', 'Qo‘shilish')).toHaveAttribute('title', 'Mijoz javob bergach tinglash mumkin');
  await expect(row(page, 'L-1267')).toContainText('Operator telefoni jiringlayapti');
  // Mijozning to'liq raqami yo'q.
  expect(await page.locator('[data-app-main]').innerText()).not.toMatch(/\+?998[\s-]?\d{2}[\s-]?\d{3}/);

  await page.getByRole('tab', { name: /^Ulanmoqda/ }).click();
  await expect(page.getByTestId('live-row')).toHaveCount(2);
  await expect(page).toHaveURL(/state=ringing/);
  await page.getByRole('tab', { name: /^Suhbatda/ }).click();
  await expect(page.getByTestId('live-row')).toHaveCount(3);

  await row(page, 'L-1249').getByRole('link', { name: 'L-1249' }).click();
  await expect(page).toHaveURL(/\/supervisor\/leads\/L-1249$/);
});

test('TC1: faol qo‘ng‘iroq → «Tinglash» → telefon jiringlaydi → tinglanmoqda → shivirlash → to‘xtatish; hammasi auditda', async ({ page }) => {
  await openLive(page);
  await action(page, 'L-1249', 'Tinglash').click();
  await expect(toast(page, 'Telefoningiz jiringlaydi')).toContainText('L-1249 · Shohruh M.: go‘shakni oling.');
  await expect(sessionState(page)).toHaveText('Telefoningiz jiringlayapti');
  await expect(session(page)).toContainText('L-1249 · Shohruh M. ↔ Gavhar · Oshxona tarozisi');
  await expect(session(page)).toContainText('Go‘shakni oling — suhbatni tinglaysiz.');
  await expect(row(page, 'L-1249').getByTestId('live-monitor-self')).toHaveText('Siz · telefoningiz jiringlayapti');
  // Bir kishi — bitta suhbat: boshqa qatorlar «avval to'xtating».
  await expect(action(page, 'L-1257', 'Tinglash')).toBeDisabled();
  await expect(action(page, 'L-1257', 'Tinglash')).toHaveAttribute('title', 'Avval joriy tinglashni to‘xtating');

  answerMockMonitor();
  await expect(sessionState(page)).toHaveText('Tinglanmoqda', { timeout: 6_000 });
  // Go'shak olindi — «Telefoningiz jiringlaydi» xabari yopiladi.
  await expect(toast(page, 'Telefoningiz jiringlaydi')).toHaveCount(0);
  await expect(session(page)).toContainText('Siz suhbatni eshitasiz. Operator ham, mijoz ham sizni eshitmaydi.');
  await expect(session(page)).toContainText(/suhbat \d{2}:\d{2}/);
  await expect(page.getByTestId('live-tile-monitored')).toContainText('2');

  await session(page).getByRole('radio', { name: 'Shivirlash' }).click();
  await expect(toast(page, 'Rejim: Shivirlash')).toBeVisible();
  await expect(sessionState(page)).toHaveText('Shivirlanmoqda');
  await expect(session(page).getByRole('radio', { name: 'Shivirlash' })).toHaveAttribute('aria-checked', 'true');
  await expect(row(page, 'L-1249').getByTestId('live-monitor-self')).toHaveText('Siz · shivirlanmoqda');

  await session(page).getByRole('button', { name: 'To‘xtatish' }).click();
  await expect(toast(page, 'Tinglash to‘xtatildi')).toBeVisible();
  await expect(session(page)).toHaveCount(0);
  await expect(row(page, 'L-1249')).toContainText('Hech kim kuzatmayapti');
  await expect(action(page, 'L-1257', 'Tinglash')).toBeEnabled();
  expect(monitorAudit()).toEqual([
    ['call.monitor.stop', '9001', { mode: 'WHISPER' }],
    ['call.monitor.mode', '9001', { mode: 'WHISPER' }],
    ['call.monitor.start', '9001', { mode: 'LISTEN' }],
  ]);
});

test('TC2: «Qo‘shilish» → tasdiq oynasi; «Bekor qilish» — hech narsa; tasdiq — «Suhbatga qo‘shildingiz»', async ({ page }) => {
  await openLive(page);
  await action(page, 'L-1257', 'Qo‘shilish').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Suhbatga qo‘shilasizmi?');
  await expect(dialog).toContainText('Mijoz Sherali va operator Sanjar B. sizni eshitadi. Ovozingiz suhbat yozuviga tushadi.');
  await expect(dialog).toContainText('Qo‘shilish audit jurnaliga yoziladi.');
  await dialog.getByRole('button', { name: 'Bekor qilish' }).click();
  await expect(dialog).toBeHidden();
  expect(mockMonitorRows().filter((item) => item.supervisorId === 'U-0004')).toEqual([]);
  await expect(session(page)).toHaveCount(0);

  await action(page, 'L-1257', 'Qo‘shilish').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Qo‘shilish' }).click();
  await expect(toast(page, 'Telefoningiz jiringlaydi')).toBeVisible();
  await expect(session(page)).toContainText('Go‘shakni oling — suhbatga qo‘shilasiz, mijoz ham eshitadi.');
  answerMockMonitor();
  await expect(sessionState(page)).toHaveText('Suhbatga qo‘shildingiz', { timeout: 6_000 });
  await expect(session(page)).toContainText('Mijoz va operator sizni eshitadi.');

  // Qo'shilishdan tinglashga — oynasiz; tinglashdan qayta qo'shilish — yana tasdiq bilan.
  await session(page).getByRole('radio', { name: 'Tinglash' }).click();
  await expect(sessionState(page)).toHaveText('Tinglanmoqda');
  await session(page).getByRole('radio', { name: 'Qo‘shilish' }).click();
  await expect(page.getByRole('dialog')).toContainText('Suhbatga qo‘shilasizmi?');
  await page.getByRole('dialog').getByRole('button', { name: 'Qo‘shilish' }).click();
  await expect(sessionState(page)).toHaveText('Suhbatga qo‘shildingiz');
  expect(monitorAudit().map(([name]) => name)).toEqual(['call.monitor.mode', 'call.monitor.mode', 'call.monitor.start']);
});

test('operator ish joyidagi qo‘ng‘iroq: ulangan tinglash operator ekranida, suhbat tugasa — xabar va panel yopiladi', async ({ page }) => {
  configureMockTelephony({ configured: true, auto: false });
  const desk = startMockCall({ leadId: 'L-1284', operatorId: 'U-0003', operatorName: 'Dilnoza R.', customerName: 'Aziza' });
  if (!('id' in desk)) throw new Error('qo‘ng‘iroq boshlanmadi');
  advanceMockCall('CONNECTED');
  await openLive(page);
  await expect(row(page, 'L-1284')).toContainText('Aziza · ****4567');
  await action(page, 'L-1284', 'Tinglash').click();
  await expect(sessionState(page)).toHaveText('Telefoningiz jiringlayapti');
  // Telefon jiringlayotganda operatorga hech narsa ko'rinmaydi; ulangach — «Rustam Q. tinglaydi» (FE-10 `supervisor`).
  expect(getMockCall('U-0003', desk.id)?.supervisor).toBeUndefined();
  answerMockMonitor();
  await expect(sessionState(page)).toHaveText('Tinglanmoqda', { timeout: 6_000 });
  expect(getMockCall('U-0003', desk.id)?.supervisor).toMatchObject({ name: 'Rustam Q.', mode: 'LISTEN' });

  hangupMockCall('U-0003', desk.id);
  await expect(toast(page, 'Suhbat tugadi — tinglash to‘xtadi')).toBeVisible({ timeout: 8_000 });
  await expect(session(page)).toHaveCount(0);
  await expect(row(page, 'L-1284')).toHaveCount(0);
});

test('cheklovlar: telefon biriktirilmagan — izoh va tugmalar o‘chiq; telefoniya bermaydi — izoh', async ({ page }) => {
  deleteMockOperatorPhone('U-0004');
  await openLive(page);
  await expect(page.getByTestId('live-off')).toContainText('Sizga telefon biriktirilmagan');
  await expect(page.getByTestId('live-off')).toContainText('admin sizga ichki raqam yoki mobil raqam biriktiradi');
  await expect(action(page, 'L-1249', 'Tinglash')).toBeDisabled();
  await expect(action(page, 'L-1249', 'Tinglash')).toHaveAttribute('title', 'Sizga telefon biriktirilmagan');
  await expect(page.getByTestId('live-phone')).toHaveCount(0);

  configureMockLiveMonitor({ supported: false });
  await page.reload();
  await expect(page.getByTestId('live-off')).toContainText('Telefoniya bu amallarni bermaydi');
  await expect(action(page, 'L-1257', 'Qo‘shilish')).toBeDisabled();
});

test('bo‘sh holat: faol qo‘ng‘iroq yo‘q — «Hozir faol qo‘ng‘iroq yo‘q», sonlar nol', async ({ page }) => {
  for (const id of ['U-1059', 'U-1062', 'U-1058', 'U-1057', 'U-1060']) setMockSupervisorOperatorState(id, 'BREAK');
  await staffLogin(page, '900000004', /\/supervisor$/);
  await page.goto('/supervisor/recordings/live');
  await expect(page.getByTestId('live-empty')).toContainText('Hozir faol qo‘ng‘iroq yo‘q');
  await expect(page.getByTestId('live-empty')).toContainText('Operator mijozga qo‘ng‘iroq qilganda u shu yerda chiqadi.');
  await expect(page.getByTestId('live-row')).toHaveCount(0);
  await expect(page.getByTestId('live-tile-active')).toContainText('0');
  await expect(page.getByTestId('live-tile-longest')).toContainText('hozir suhbat yo‘q');
  await page.getByRole('tab', { name: /^Ulanmoqda/ }).click();
  await expect(page.getByTestId('live-empty')).toContainText('Ulanayotgan qo‘ng‘iroq yo‘q');
  await expect(page.locator('.ant-notification-notice')).toHaveCount(0);
});

test('server hali bermaydi (404): ro‘yxat qo‘ng‘iroqlar hisobotidan, halol izoh, tugmalar o‘chiq, sahifa ishlaydi', async ({ page, context }) => {
  const hits: string[] = [];
  await context.route(/\/api\/v1\/supervisor\/live-calls/, (route) => {
    const url = new URL(route.request().url());
    hits.push(`${route.request().method()} ${url.pathname}`);
    return route.fulfill({ status: 404, json: { statusCode: 404, message: `Cannot ${route.request().method()} ${url.pathname}`, errorCode: 'NOT_FOUND' } });
  });
  await openLive(page);
  await expect(page.getByTestId('live-missing')).toContainText('Tinglash, shivirlash va qo‘shilish hali ishlamaydi');
  await expect(page.getByTestId('live-missing')).toContainText('Server bu amallarni hali bermaydi.');
  // Haqiqiy ma'lumot: `GET /calls?recording=LIVE` dagi suhbat (L-1249) — boshqa operatorlar holati soxta emas.
  await expect(page.getByTestId('live-row')).toHaveCount(1);
  await expect(row(page, 'L-1249')).toContainText('Gavhar');
  await expect(row(page, 'L-1249')).toContainText('Suhbatda');
  await expect(page.getByTestId('live-tile-monitored')).toContainText('kuzatuv ma’lumoti hali yo‘q');
  for (const name of ['Tinglash', 'Shivirlash', 'Qo‘shilish'] as const) await expect(action(page, 'L-1249', name)).toBeDisabled();
  await expect(action(page, 'L-1249', 'Tinglash')).toHaveAttribute('title', 'Server tinglashni hali bermaydi');
  await expect(page.getByTestId('live-phone')).toHaveCount(0);
  // 5 s dan keyingi yangilanish ham 404 yo'lni qayta so'ramaydi (yo'q yo'l eslab qolinadi), xato xabari yo'q.
  const first = hits.length;
  expect(new Set(hits)).toEqual(new Set(['GET /api/v1/supervisor/live-calls']));
  await page.waitForTimeout(6_000);
  expect(hits).toHaveLength(first);
  await expect(page.locator('.ant-notification-notice')).toHaveCount(0);
  await page.getByTestId('recordings-sections').getByRole('tab', { name: 'Yozuvlar' }).click();
  await expect(page).toHaveURL(/\/supervisor\/recordings$/);
  await expect(page.getByTestId('supervisor-recordings')).toBeVisible();
});

test('rollar: faqat nazoratchi; operator va admin — «Ruxsat yo‘q»; menyuda yangi band yo‘q', async ({ page }) => {
  await staffLogin(page, '900000004', /\/supervisor$/);
  await expect(mainNav(page).getByRole('link', { name: /Jonli/ })).toHaveCount(0);
  await page.context().clearCookies();
  await page.evaluate(() => sessionStorage.clear());
  await staffLogin(page, '900000003', /\/operator$/);
  await page.goto('/supervisor/recordings/live');
  await expect(pageTitle(page)).toHaveText('Ruxsat yo‘q');

  await page.context().clearCookies();
  await page.evaluate(() => sessionStorage.clear());
  await staffLogin(page, '900000007', /\/admin/);
  await page.goto('/supervisor/recordings/live');
  await expect(pageTitle(page)).toHaveText('Ruxsat yo‘q');
  // Admin «Qo‘ng‘iroq yozuvlari» da «Jonli» yorlig'i yo'q (admin ekrani — taklif savoli).
  await page.goto('/admin/recordings');
  await expect(page.getByTestId('supervisor-recordings')).toBeVisible();
  await expect(page.getByTestId('recordings-sections')).toHaveCount(0);
});

test.describe('360 px', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('kartalar, seans paneli va tasdiq oynasi — gorizontal siljish yo‘q', async ({ page }) => {
    await staffLogin(page, '900000004', /\/supervisor$/);
    await page.goto('/supervisor/recordings');
    await expect(page.getByTestId('recordings-sections')).toBeVisible();
    await expectNoOverflow(page);
    await page.goto('/supervisor/recordings/live');
    await expect(page.getByTestId('live-row')).toHaveCount(5);
    await expectNoOverflow(page);
    await action(page, 'L-1249', 'Tinglash').click();
    answerMockMonitor();
    await expect(sessionState(page)).toHaveText('Tinglanmoqda', { timeout: 6_000 });
    await expectNoOverflow(page);
    await session(page).getByRole('radio', { name: 'Qo‘shilish' }).click();
    await expect(page.getByRole('dialog')).toContainText('Suhbatga qo‘shilasizmi?');
    await expectNoOverflow(page);
    await page.getByRole('dialog').getByRole('button', { name: 'Qo‘shilish' }).click();
    await expect(sessionState(page)).toHaveText('Suhbatga qo‘shildingiz');
    await expectNoOverflow(page);
  });

  test('karta tugmalari — yozuv to‘liq: o‘zbekcha, ruscha (profil tili) va inglizcha', async ({ page }) => {
    await staffLogin(page, '900000004', /\/supervisor$/);
    await page.goto('/supervisor/recordings/live');
    await expect(action(page, 'L-1249', 'Qo‘shilish')).toContainText('Qo‘shilish');
    await expectActionLabelsFit(page);
    // Ruscha — profil tili (`/auth/me` dagi `language`), sahifa qayta ochilganda.
    findMockUser('900000004')!.language = 'ru';
    await page.reload();
    await expect(row(page, 'L-1249').getByRole('button', { name: /^Подключиться: / })).toContainText('Подключиться');
    await expectActionLabelsFit(page);
    await expectNoOverflow(page);
    // Inglizcha — faqat brauzer tanlovi (profil ustidan yozmaydi).
    await page.evaluate(() => window.localStorage.setItem('markethub_language', 'en'));
    await page.reload();
    await expect(row(page, 'L-1249').getByRole('button', { name: /^Barge in: / })).toContainText('Barge in');
    await expectActionLabelsFit(page);
    await expectNoOverflow(page);
  });
});
