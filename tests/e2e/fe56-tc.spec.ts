import { expect, test, type Page } from '@playwright/test';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { findMockUserById } from '../../src/mocks/fixtures/users';
import { attachMockOwnOperator, mockDistribution, mockMayTakeLead, setMockDistributionSettings } from '../../src/mocks/leadDistributionStore';
import { setMockNow } from '../../src/mocks/mockClock';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';
import { mainNav, pageTitle } from './support/shell';

/**
 * FE-56 «Sotuvchi «Lid taqsimoti» (kim qo‘ng‘iroq qiladi, operatorlar katalogi) va nazoratchi taqsimot rejimlari» —
 * TC1–TC4 va qabul mezonlari 1–3. Sotuvchi qismi — backend BE-82 (mock javob va xatolari backenddagidek), nazoratchi
 * «Taqsimot» — taklif (docs/api-taklif/fe-56-lid-taqsimoti.md). Sotuvchi Jasur T. (900000001): sahifalar 331 `k7m2qa`,
 * 332 `p3v9tx` — umumiy navbatda; «O‘z operatorim» rejimi sukut bo‘yicha o‘chiq. Faol operatorlar — Dilnoza R., shtatdagilar
 * (Sanjar Boboyev …) va YaTT operatorlar (Sardor Aliyev …); Shahnoza Qodirova — boshqa sotuvchining o‘z operatori.
 * Nazoratchi — Rustam Qodirov (900000004). Soat — 14.01.2027, 14:37 (Toshkent).
 */
const NOW = Date.parse('2027-01-14T09:37:00Z');
const MINUTE = 60_000;

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context, page }) => {
  test.setTimeout(120_000);
  await installMockApi(context);
  setMockNow(NOW);
  await page.clock.setFixedTime(NOW);
});

async function loginSeller(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill('900000001');
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/affiliate$/);
}

async function staffLogin(page: Page, phone: string, home: RegExp) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(home);
}

const card = (page: Page) => page.getByTestId('distribution-card');
const mode = (page: Page, name: string) => card(page).getByRole('radio', { name: new RegExp(`^${name}`) });
const saveButton = (page: Page) => page.getByTestId('changes-card').getByRole('button', { name: 'Saqlash' });
const toast = (page: Page, title: string) => page.locator('.ant-notification-notice').filter({ hasText: title });
const streamRow = (page: Page, code: string) => page.getByTestId('stream-row').filter({ hasText: code });

/** Mezon 2: mijoz raqami (to'liq) va manzili ekranda yo'q — faqat kontent qismi (shapkada o'z ismi). */
async function expectNoCustomerData(page: Page) {
  const text = await page.locator('main').innerText();
  expect(text).not.toMatch(/\+?998[\s-]?\d{2}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}/);
  expect(text).not.toMatch(/\b\d{2}[\s-]\d{3}[\s-]\d{2}[\s-]\d{2}\b/);
  expect(text).not.toMatch(/ko[‘'`]chasi|mahallasi|tumani|mavzesi|\buy\s+\d/i);
}

async function expectNoOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

const block = (id: string) => {
  const account = findMockUserById(id);
  if (account) account.isBlocked = true;
};
const since = new Date(NOW).toISOString();

test('TC1 + mezon 1, 3: SELECTED, 2 operator → saqlandi va sahifalar ro‘yxatida ko‘rinadi; rejimsiz sahifa — umumiy navbat', async ({ page }) => {
  await loginSeller(page);
  await mainNav(page).getByRole('link', { name: 'Mening sahifalarim' }).click();
  // Mezon 3: rejim tanlanmagan — «Umumiy navbat» (sukut), lidni har qanday operator oladi.
  await expect(streamRow(page, 'p3v9tx').getByTestId('stream-distribution')).toHaveText('Umumiy navbat');
  await expect(streamRow(page, 'k7m2qa').getByTestId('stream-distribution')).toHaveText('Umumiy navbat');
  expect(mockMayTakeLead('p3v9tx', since, 'U-0003', NOW)).toBe(true);

  await page.goto('/affiliate/pages/332');
  await expect(pageTitle(page)).toHaveText('Sahifani sozlash');
  await expect(mode(page, 'Umumiy navbat')).toBeChecked();
  // «O‘z operatorim» rejimi administrator yoqmaguncha ko'rinmaydi.
  await expect(card(page).getByRole('radio')).toHaveCount(2);
  await mode(page, 'Tanlangan operatorlar').check({ force: true });
  // Operatorsiz saqlab bo'lmaydi.
  await expect(card(page).getByRole('alert')).toHaveText('Kamida bitta operator tanlang');
  await expect(saveButton(page)).toBeDisabled();

  await card(page).getByRole('button', { name: 'Operator tanlash' }).click();
  const picker = page.getByTestId('operator-picker');
  await expect(picker.getByRole('listitem').first()).toContainText('Dilnoza Rahimova');
  // Boshqa sotuvchining o'z operatori ro'yxatda yo'q; telefon yo'q.
  await expect(picker).toContainText('Sardor Aliyev');
  await expect(picker).not.toContainText('Shahnoza Qodirova');
  await picker.getByRole('checkbox', { name: 'Sardor Aliyev — tanlash' }).check();
  await picker.getByLabel('Operator ismi').fill('sanjar');
  await expect(picker.getByRole('listitem')).toHaveCount(1);
  await picker.getByRole('checkbox', { name: 'Sanjar Boboyev — tanlash' }).check();
  await expect(picker).toContainText('Tanlandi: 2 / 20');
  await expectNoCustomerData(page);
  await picker.getByRole('button', { name: 'Tanlash', exact: true }).click();

  await expect(card(page).getByTestId('distribution-operator')).toHaveCount(2);
  await expect(card(page)).toContainText('10 daqiqada olmasa — lid umumiy navbatga o‘tadi');
  await saveButton(page).click();
  await expect(toast(page, 'Lid taqsimoti saqlandi')).toContainText('p3v9tx: Tanlangan operatorlar');
  expect(mockDistribution().rows.get('332')).toMatchObject({ mode: 'SELECTED', operatorIds: ['U-5701', 'U-1058'] });

  await page.reload();
  await expect(mode(page, 'Tanlangan operatorlar')).toBeChecked();
  await expect(card(page).getByTestId('distribution-operator')).toHaveText([/Sardor Aliyev/, /Sanjar Boboyev/]);
  await expectNoCustomerData(page);

  // Mezon 1: sahifalar ro'yxatida va «Lid taqsimoti» sahifasida.
  await page.goto('/affiliate/pages');
  await expect(streamRow(page, 'p3v9tx').getByTestId('stream-distribution')).toHaveText('Tanlangan: Sardor A., Sanjar B.');
  await expect(streamRow(page, 'k7m2qa').getByTestId('stream-distribution')).toHaveText('Umumiy navbat');
  await mainNav(page).getByRole('link', { name: 'Lid taqsimoti' }).click();
  await expect(pageTitle(page)).toHaveText('Lid taqsimoti');
  await expect(page.getByTestId('mode-tile-SELECTED')).toContainText('1sahifa');
  await expect(page.getByTestId('mode-tile-ALL')).toContainText('1sahifa');
  await expect(page.getByTestId('distribution-row').filter({ hasText: 'p3v9tx' })).toContainText('Sardor A., Sanjar B.');
  await expect(page.getByTestId('distribution-row').filter({ hasText: 'k7m2qa' })).toContainText('Hamma operator');
  await expect(page.getByText('Rejim tanlanmagan sahifa lidlari umumiy navbatga tushadi.', { exact: false })).toBeVisible();
  await expectNoCustomerData(page);

  // Navbat qoidasi (backend): tanlanmagan operator lidni faqat 10 daqiqadan keyin oladi.
  expect(mockMayTakeLead('p3v9tx', since, 'U-5701', NOW)).toBe(true);
  expect(mockMayTakeLead('p3v9tx', since, 'U-0003', NOW + 9 * MINUTE)).toBe(false);
  expect(mockMayTakeLead('p3v9tx', since, 'U-0003', NOW + 10 * MINUTE)).toBe(true);
  expect(mockMayTakeLead('k7m2qa', since, 'U-0003', NOW)).toBe(true);
});

test('TC2: tanlangan operator lid ololmaydi (bloklandi) → sozlamada ogohlantirish, olib tashlab saqlanadi', async ({ page }) => {
  const rows = mockDistribution().rows;
  rows.set('332', { streamId: '332', code: 'p3v9tx', sellerId: 'U-0001', mode: 'SELECTED', operatorIds: ['U-5701', 'U-1058'], updatedAt: new Date(NOW - 86_400_000).toISOString(), extra: null });
  block('U-1058');
  await loginSeller(page);

  await page.goto('/affiliate/pages');
  await expect(streamRow(page, 'p3v9tx').getByTestId('stream-distribution')).toContainText('Tanlangan: Sardor A., Sanjar B.');
  await expect(streamRow(page, 'p3v9tx').getByTestId('stream-distribution')).toContainText('lid ololmaydi: 1');

  await page.goto('/affiliate/pages/332');
  const warning = card(page).getByTestId('distribution-warning');
  await expect(warning).toContainText('Tanlangan operator lid ololmaydi');
  await expect(warning).toContainText('Sanjar B. — faol emas');
  await expect(card(page).getByTestId('distribution-operator').filter({ hasText: 'Sanjar Boboyev' })).toContainText('Faol emas');
  await expect(mode(page, 'Tanlangan operatorlar')).toBeChecked();

  await warning.getByRole('button', { name: 'Lid ololmaydiganlarni olib tashlash' }).click();
  await expect(card(page).getByTestId('distribution-warning')).toHaveCount(0);
  await expect(card(page).getByTestId('distribution-operator')).toHaveText([/Sardor Aliyev/]);
  await saveButton(page).click();
  await expect(toast(page, 'Lid taqsimoti saqlandi')).toBeVisible();
  expect(rows.get('332')?.operatorIds).toEqual(['U-5701']);

  // Hamma tanlangan lid ololmasa — muddatdan keyin umumiy navbatga (lid yo'qolmaydi).
  block('U-5701');
  await page.reload();
  await expect(card(page).getByTestId('distribution-warning')).toContainText('10 daqiqadan keyin umumiy navbatga o‘tadi');
  expect(mockMayTakeLead('p3v9tx', since, 'U-0003', NOW + 9 * MINUTE)).toBe(false);
  expect(mockMayTakeLead('p3v9tx', since, 'U-0003', NOW + 10 * MINUTE)).toBe(true);
  await expectNoCustomerData(page);
});

test('TC2: tanlash va saqlash orasida operator bloklandi → server rad etadi, ogohlantirish chiqadi', async ({ page }) => {
  await loginSeller(page);
  await page.goto('/affiliate/pages/331');
  await mode(page, 'Tanlangan operatorlar').check({ force: true });
  await card(page).getByRole('button', { name: 'Operator tanlash' }).click();
  const picker = page.getByTestId('operator-picker');
  await picker.getByRole('checkbox', { name: 'Sardor Aliyev — tanlash' }).check();
  await picker.getByRole('checkbox', { name: 'Sanjar Boboyev — tanlash' }).check();
  await picker.getByRole('button', { name: 'Tanlash', exact: true }).click();
  block('U-1058');
  await saveButton(page).click();
  await expect(card(page).getByTestId('distribution-save-error')).toContainText('Tanlangan operatorlardan biri endi lid ololmaydi');
  await expect(card(page).getByTestId('distribution-save-error')).not.toContainText('U-1058');
  await expect(card(page).getByTestId('distribution-warning')).toContainText('Sanjar B. — faol emas');
  expect(mockDistribution().rows.has('331')).toBe(false);
  await card(page).getByTestId('distribution-warning').getByRole('button', { name: 'Lid ololmaydiganlarni olib tashlash' }).click();
  await saveButton(page).click();
  await expect(toast(page, 'Lid taqsimoti saqlandi')).toContainText('k7m2qa: Tanlangan operatorlar');
  expect(mockDistribution().rows.get('331')?.operatorIds).toEqual(['U-5701']);
});

test('TC4: sotuvchi o‘z operatorini tanladi → lid faqat shu operatorga; nazoratchi ko‘radi', async ({ page, browser }) => {
  // Administrator rejimni yoqdi va Javohir Karimovni Jasur T. ga biriktirdi (backend: admin yo'llari).
  setMockDistributionSettings({ ownModeEnabled: true });
  expect(attachMockOwnOperator('U-5705', 'U-0001')).toBe(true);
  await loginSeller(page);
  await page.goto('/affiliate/distribution?tab=own');
  await expect(page.getByRole('tab', { name: 'O‘z operatorlarim' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('own-operator')).toHaveText([/Javohir Karimov/]);
  await expect(page.getByTestId('own-operator')).toContainText('O‘z operatori');
  await expect(page.getByTestId('own-off')).toHaveCount(0);
  await expectNoCustomerData(page);

  await page.getByRole('tab', { name: 'Operatorlar katalogi' }).click();
  await expect(page.getByTestId('catalog-operator').filter({ hasText: 'Javohir Karimov' })).toContainText('O‘z operatoringiz');
  await expect(page.getByTestId('catalog-operator').filter({ hasText: 'Sardor Aliyev' })).toContainText('Platforma operatori');
  await expect(page.getByTestId('catalog-operator').filter({ hasText: 'Shahnoza Qodirova' })).toHaveCount(0);
  await expectNoCustomerData(page);

  await page.goto('/affiliate/pages/331');
  await mode(page, 'O‘z operatorim').check({ force: true });
  await expect(card(page).getByTestId('distribution-operator')).toHaveText([/Javohir Karimov/]);
  await expect(card(page)).toContainText('O‘z operatorlaringiz lidni 10 daqiqada olmasa — lid umumiy navbatga o‘tadi.');
  await saveButton(page).click();
  await expect(toast(page, 'Lid taqsimoti saqlandi')).toContainText('k7m2qa: O‘z operatorim');
  expect(mockDistribution().rows.get('331')).toMatchObject({ mode: 'OWN', operatorIds: [] });

  // Navbat qoidasi (backend): k7m2qa lidini muddat ichida faqat Javohir oladi; u boshqa sotuvchi lidini olmaydi.
  expect(mockMayTakeLead('k7m2qa', since, 'U-5705', NOW)).toBe(true);
  expect(mockMayTakeLead('k7m2qa', since, 'U-0003', NOW + 9 * MINUTE)).toBe(false);
  expect(mockMayTakeLead('k7m2qa', since, 'U-5701', NOW + 9 * MINUTE)).toBe(false);
  expect(mockMayTakeLead('k7m2qa', since, 'U-0003', NOW + 10 * MINUTE)).toBe(true);
  expect(mockMayTakeLead('s4n8yd', since, 'U-5705', NOW)).toBe(false);

  await page.goto('/affiliate/pages');
  await expect(streamRow(page, 'k7m2qa').getByTestId('stream-distribution')).toHaveText('O‘z operatori: Javohir K.');

  // Nazoratchi «Taqsimot»: sahifa «O‘z operatorim» bilan.
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await installMockApi(context, { reset: false });
  const supervisor = await context.newPage();
  await supervisor.clock.setFixedTime(NOW);
  await staffLogin(supervisor, '900000004', /\/supervisor$/);
  await supervisor.getByTestId('queue-sections').getByRole('tab', { name: 'Taqsimot' }).click();
  await expect(supervisor).toHaveURL(/\/supervisor\/distribution$/);
  const row = supervisor.getByTestId('restricted-row').filter({ hasText: 'k7m2qa' });
  await expect(row).toContainText('Jasur T.');
  await expect(row).toContainText('O‘z operatorim');
  await expect(row).toContainText('Javohir K.');
  await expectNoCustomerData(supervisor);
  await context.close();
});

test('nazoratchi: uch rejim, cheklangan sahifalar, guruh yaratish va o‘chirish; «Navbat» yorlig‘i', async ({ page }) => {
  await staffLogin(page, '900000004', /\/supervisor$/);
  await expect(page.getByTestId('queue-sections').getByRole('tab', { name: 'Navbat' })).toHaveAttribute('aria-selected', 'true');
  await page.goto('/supervisor/distribution');
  await expect(pageTitle(page)).toHaveText('Lid taqsimlash rejimlari');
  await expect(mainNav(page).locator('[aria-current="page"]')).toHaveText(/^Navbat/);
  await expect(page.getByTestId('mode-tile-SELECTED')).toContainText('2sahifa');
  await expect(page.getByTestId('mode-tile-OWN')).toContainText('1sahifa');
  await expect(page.getByTestId('restricted-row')).toHaveCount(3);
  await expect(page.getByTestId('restricted-row').first()).toContainText('t8b2pj');
  await expect(page.getByText('Ko‘chirish va qizil ro‘yxat har qanday rejimda ishlaydi.', { exact: false })).toBeVisible();
  await page.getByLabel('Rejim:').selectOption('OWN');
  await expect(page.getByTestId('restricted-row')).toHaveCount(1);
  await expect(page.getByTestId('restricted-row')).toContainText('m6w3ze');
  await expectNoCustomerData(page);

  await expect(page.getByTestId('operator-group')).toHaveCount(2);
  await page.getByRole('button', { name: 'Guruh yaratish' }).click();
  const dialog = page.getByTestId('group-dialog');
  await dialog.getByRole('button', { name: 'Guruh yaratish' }).click();
  await expect(dialog).toContainText('Nom 2–60 belgi bo‘lsin');
  await expect(dialog).toContainText('Kamida bitta operator tanlang');
  await dialog.getByLabel('Guruh nomi').fill('Kechki smena');
  await dialog.getByRole('checkbox', { name: 'Sanjar Boboyev — tanlash' }).check();
  await dialog.getByRole('button', { name: 'Guruh yaratish' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Bu nomli guruh bor');
  await dialog.getByLabel('Guruh nomi').fill('Tungi navbat');
  await dialog.getByRole('checkbox', { name: 'Sardor Aliyev — tanlash' }).check();
  await dialog.getByRole('button', { name: 'Guruh yaratish' }).click();
  await expect(toast(page, 'Guruh yaratildi')).toContainText('«Tungi navbat» · operatorlar: 2');
  await expect(page.getByTestId('operator-group')).toHaveCount(3);
  await expect(page.getByTestId('operator-group').first()).toContainText('Tungi navbat');

  await page.getByRole('button', { name: '«Tungi navbat» — o‘chirish' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'O‘chirish' }).click();
  await expect(toast(page, 'Guruh o‘chirildi')).toBeVisible();
  await expect(page.getByTestId('operator-group')).toHaveCount(2);

  await page.getByTestId('queue-sections').getByRole('tab', { name: 'Navbat' }).click();
  await expect(page).toHaveURL(/\/supervisor$/);
  await expect(pageTitle(page)).toHaveText('Navbat');
});

test('server hali bermaydi (404): bloklar halol izoh ko‘rsatadi, sahifaning qolgani ishlaydi', async ({ page, context }) => {
  const missing = /\/api\/v1\/(affiliate\/(distribution-operators|streams\/[^/]+\/distribution)|supervisor\/(distribution|operator-groups))/;
  await context.route(missing, (route) => {
    const url = new URL(route.request().url());
    return route.fulfill({ status: 404, json: { statusCode: 404, message: `Cannot ${route.request().method()} ${url.pathname}`, errorCode: 'NOT_FOUND' } });
  });
  await loginSeller(page);
  await page.goto('/affiliate/pages/332');
  await expect(card(page).getByTestId('distribution-missing')).toContainText('Lid taqsimoti hali mavjud emas');
  await expect(card(page).getByRole('radio')).toHaveCount(0);
  // Sahifaning qolgani saqlanadi.
  await page.getByLabel('sub1', { exact: true }).fill('fb_kampaniya');
  await saveButton(page).click();
  await expect(toast(page, 'Sozlamalar saqlandi')).toBeVisible();
  await expect(page.locator('.ant-notification-notice')).toHaveCount(1);

  await page.goto('/affiliate/distribution?tab=own');
  await expect(page.getByTestId('own-missing')).toContainText('Server o‘z operatorlari ro‘yxatini hali bermaydi');
  await page.getByRole('tab', { name: 'Operatorlar katalogi' }).click();
  await expect(page.getByTestId('catalog-missing')).toContainText('Operatorlar katalogi hali mavjud emas');
  await page.getByRole('tab', { name: 'Sahifalarim' }).click();
  await expect(page.getByTestId('distribution-row')).toHaveCount(2);
  await expect(page.getByTestId('pages-missing')).toBeVisible();
  await expect(page.getByTestId('distribution-row').first()).toContainText('Umumiy navbat');

  await page.context().clearCookies();
  await page.evaluate(() => sessionStorage.clear());
  await staffLogin(page, '900000004', /\/supervisor$/);
  await page.goto('/supervisor/distribution');
  await expect(page.getByTestId('supervisor-missing')).toContainText('Taqsimlash rejimlari hali mavjud emas');
  await expect(page.getByTestId('groups-missing')).toContainText('Operator guruhlari hali mavjud emas');
  await expect(page.getByRole('button', { name: 'Guruh yaratish' })).toHaveCount(0);
  await page.getByTestId('queue-sections').getByRole('tab', { name: 'Navbat' }).click();
  await expect(pageTitle(page)).toHaveText('Navbat');
  await expect(page.locator('.ant-notification-notice')).toHaveCount(0);
});

test('rollar: menyuda «Postback va API» dan keyin; boshqa rol sahifasi — 403', async ({ page }) => {
  await loginSeller(page);
  // Faqat menyu bandlari (pastdagi balans kartasining «Balans» havolasi emas).
  await expect(mainNav(page).getByRole('listitem').getByRole('link')).toHaveText([
    'Bosh sahifa', 'Offerlar', 'Mening sahifalarim', 'Statistika', 'Lidlar', 'Balans', 'Postback va API', 'Lid taqsimoti', 'Sifat va choralar', 'Akademiya', 'Profil',
  ]);
  await page.goto('/supervisor/distribution');
  await expect(pageTitle(page)).toHaveText('Ruxsat yo‘q');

  await page.context().clearCookies();
  await page.evaluate(() => sessionStorage.clear());
  await staffLogin(page, '900000004', /\/supervisor$/);
  await expect(mainNav(page).getByRole('link', { name: 'Lid taqsimoti' })).toHaveCount(0);
  await page.goto('/affiliate/distribution');
  await expect(pageTitle(page)).toHaveText('Ruxsat yo‘q');

  await page.context().clearCookies();
  await page.evaluate(() => sessionStorage.clear());
  await staffLogin(page, '900000007', /\/admin/);
  await page.goto('/affiliate/distribution');
  await expect(pageTitle(page)).toHaveText('Ruxsat yo‘q');
  await page.goto('/supervisor/distribution');
  await expect(pageTitle(page)).toHaveText('Ruxsat yo‘q');
});

test.describe('TC3: 360 px', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('sozlama kartasi, «Lid taqsimoti» yorliqlari va nazoratchi «Taqsimot» — gorizontal siljish yo‘q', async ({ page }) => {
    await loginSeller(page);
    await page.goto('/affiliate/pages/332');
    await mode(page, 'Tanlangan operatorlar').check({ force: true });
    await card(page).getByRole('button', { name: 'Operator tanlash' }).click();
    await page.getByTestId('operator-picker').getByRole('checkbox', { name: 'Sardor Aliyev — tanlash' }).check();
    await page.getByTestId('operator-picker').getByRole('button', { name: 'Tanlash', exact: true }).click();
    await expect(card(page).getByTestId('distribution-operator')).toHaveCount(1);
    await expectNoOverflow(page);
    await page.getByRole('button', { name: 'Saqlash' }).last().click();
    await expect(toast(page, 'Lid taqsimoti saqlandi')).toBeVisible();

    // «Mening sahifalarim» kartasida «Lid taqsimoti» qatori; holat yorliqlari va filtrlar ekranga sig'adi.
    await page.goto('/affiliate/pages');
    await expect(page.getByTestId('stream-distribution').filter({ hasText: 'Tanlangan: Sardor A.' })).toBeVisible();
    await expectNoOverflow(page);

    for (const [tab, testId] of [['', 'mode-tile-ALL'], ['?tab=own', 'own-empty'], ['?tab=catalog', 'catalog-operator']] as const) {
      await page.goto(`/affiliate/distribution${tab}`);
      await expect(pageTitle(page)).toHaveText('Lid taqsimoti');
      await expect(page.getByTestId(testId).first()).toBeVisible();
      await expectNoOverflow(page);
    }
    await page.goto('/affiliate/distribution');
    await expect(page.getByTestId('distribution-row').filter({ hasText: 'p3v9tx' })).toContainText('Sardor A.');
    await page.getByRole('tab', { name: 'Operatorlar katalogi' }).click();
    await page.getByLabel('Operator ismi').fill('sardor');
    await expect(page.getByTestId('catalog-operator')).toHaveCount(1);
    await expectNoOverflow(page);

    await page.context().clearCookies();
    await page.evaluate(() => sessionStorage.clear());
    await staffLogin(page, '900000004', /\/supervisor$/);
    await page.goto('/supervisor/distribution');
    // Namunadagi 3 ta + shu testda saqlangan p3v9tx.
    await expect(page.getByTestId('restricted-row')).toHaveCount(4);
    await expectNoOverflow(page);
    await page.getByRole('button', { name: 'Guruh yaratish' }).click();
    await expect(page.getByTestId('group-dialog')).toBeVisible();
    await expectNoOverflow(page);
  });
});
