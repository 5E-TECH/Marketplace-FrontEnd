import { expect, test, type Page } from '@playwright/test';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { leaveMockMarket, mockDistribution, mockMayTakeLead, mockRowByCode } from '../../src/mocks/leadDistributionStore';
import { setMockNow } from '../../src/mocks/mockClock';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';
import { mainNav, pageTitle } from './support/shell';

/**
 * FE-56 «Sotuvchi «Lid taqsimoti» (kim qo‘ng‘iroq qiladi, operatorlar katalogi) va nazoratchi taqsimot rejimlari» —
 * TC1–TC4 va qabul mezonlari 1–3. Backendda hali yo'q (BE-82, BE-80) — mock taklif bo'yicha
 * (docs/api-taklif/fe-56-lid-taqsimoti.md). Sotuvchi Jasur T. (900000001): sahifalar 331 `k7m2qa`, 332 `p3v9tx` —
 * umumiy navbatda; o'z operatori — Aziz Rahmonov. Katalog: Sardor Aliyev, Ulug‘bek Nazarov, Dildora Yusupova,
 * Nigora Rasulova, Mohira Saidova. Nazoratchi — Rustam Qodirov (900000004). Soat — 14.01.2027, 14:37 (Toshkent).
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

test('TC1 + mezon 1, 3: SELECTED, 2 operator → saqlandi va sahifalar ro‘yxatida ko‘rinadi; rejimsiz sahifa — umumiy navbat', async ({ page }) => {
  await loginSeller(page);
  await mainNav(page).getByRole('link', { name: 'Mening sahifalarim' }).click();
  // Mezon 3: rejim tanlanmagan — «Umumiy navbat» (sukut), lidni har qanday operator oladi.
  await expect(streamRow(page, 'p3v9tx').getByTestId('stream-distribution')).toHaveText('Umumiy navbat');
  await expect(streamRow(page, 'k7m2qa').getByTestId('stream-distribution')).toHaveText('Umumiy navbat');
  expect(mockMayTakeLead('p3v9tx', new Date(NOW).toISOString(), 'U-0003')).toBe(true);

  await page.goto('/affiliate/pages/332');
  await expect(pageTitle(page)).toHaveText('Sahifani sozlash');
  await expect(mode(page, 'Umumiy navbat')).toBeChecked();
  await mode(page, 'Tanlangan operatorlar').check({ force: true });
  // Operatorsiz saqlab bo'lmaydi.
  await expect(card(page).getByRole('alert')).toHaveText('Kamida bitta operator tanlang');
  await expect(saveButton(page)).toBeDisabled();

  await card(page).getByRole('button', { name: 'Operator tanlash' }).click();
  const picker = page.getByTestId('operator-picker');
  await expect(picker.getByRole('listitem')).toHaveCount(5);
  // Katalog: reyting bo'yicha, o'z operatorlari (Aziz, Farrux) va tasdiqlanmaganlar yo'q.
  await expect(picker.getByRole('listitem').first()).toContainText('Sardor Aliyev');
  await expect(picker).not.toContainText('Aziz Rahmonov');
  await picker.getByRole('checkbox', { name: 'Sardor Aliyev — tanlash' }).check();
  await picker.getByRole('checkbox', { name: 'Dildora Yusupova — tanlash' }).check();
  await expect(picker).toContainText('Tanlandi: 2 / 10');
  await expectNoCustomerData(page);
  await picker.getByRole('button', { name: 'Tanlash', exact: true }).click();

  await expect(card(page).getByTestId('distribution-operator')).toHaveCount(2);
  await expect(card(page)).toContainText('15 daqiqada olmasa — lid umumiy navbatga o‘tadi');
  await saveButton(page).click();
  await expect(toast(page, 'Lid taqsimoti saqlandi')).toContainText('p3v9tx: Tanlangan operatorlar');

  await page.reload();
  await expect(mode(page, 'Tanlangan operatorlar')).toBeChecked();
  await expect(card(page).getByTestId('distribution-operator')).toHaveText([/Sardor Aliyev/, /Dildora Yusupova/]);
  await expectNoCustomerData(page);

  // Mezon 1: sahifalar ro'yxatida va «Lid taqsimoti» sahifasida.
  await page.goto('/affiliate/pages');
  await expect(streamRow(page, 'p3v9tx').getByTestId('stream-distribution')).toHaveText('Tanlangan: Sardor A., Dildora Y.');
  await expect(streamRow(page, 'k7m2qa').getByTestId('stream-distribution')).toHaveText('Umumiy navbat');
  await mainNav(page).getByRole('link', { name: 'Lid taqsimoti' }).click();
  await expect(pageTitle(page)).toHaveText('Lid taqsimoti');
  await expect(page.getByTestId('mode-tile-SELECTED')).toContainText('1sahifa');
  await expect(page.getByTestId('mode-tile-ALL')).toContainText('1sahifa');
  await expect(page.getByTestId('distribution-row').filter({ hasText: 'p3v9tx' })).toContainText('Sardor A., Dildora Y.');
  await expect(page.getByText('Rejim tanlanmagan sahifa lidlari umumiy navbatga tushadi.', { exact: false })).toBeVisible();
  await expectNoCustomerData(page);

  // Navbat qoidasi: tanlanmagan operator lidni faqat kutish muddatidan keyin oladi (saqlangan vaqtdan 15 daqiqa).
  const since = new Date(NOW).toISOString();
  const savedAt = Date.parse(mockRowByCode('p3v9tx')?.updatedAt ?? '');
  expect(mockMayTakeLead('p3v9tx', since, 'U-5701', savedAt)).toBe(true);
  expect(mockMayTakeLead('p3v9tx', since, 'U-0003', savedAt + MINUTE)).toBe(false);
  expect(mockMayTakeLead('p3v9tx', since, 'U-0003', savedAt + 14 * MINUTE)).toBe(false);
  expect(mockMayTakeLead('p3v9tx', since, 'U-0003', savedAt + 15 * MINUTE)).toBe(true);
});

test('TC2: operator bozordan chiqdi → sozlamada ogohlantirish, olib tashlab saqlanadi', async ({ page }) => {
  const rows = mockDistribution().rows;
  rows.set('332', { streamId: '332', code: 'p3v9tx', mode: 'SELECTED', operatorIds: ['U-5701', 'U-5707'], updatedAt: new Date(NOW - 86_400_000).toISOString(), extra: null });
  leaveMockMarket('U-5707');
  await loginSeller(page);

  await page.goto('/affiliate/pages');
  await expect(streamRow(page, 'p3v9tx').getByTestId('stream-distribution')).toContainText('Tanlangan: Sardor A., Dildora Y.');
  await expect(streamRow(page, 'p3v9tx').getByTestId('stream-distribution')).toContainText('lid ololmaydi: 1');

  await page.goto('/affiliate/pages/332');
  const warning = card(page).getByTestId('distribution-warning');
  await expect(warning).toContainText('Tanlangan operator lid ololmaydi');
  await expect(warning).toContainText('Dildora Y. — bozordan chiqdi');
  await expect(card(page).getByTestId('distribution-operator').filter({ hasText: 'Dildora Yusupova' })).toContainText('Bozordan chiqdi');
  await expect(mode(page, 'Tanlangan operatorlar')).toBeChecked();

  await warning.getByRole('button', { name: 'Lid ololmaydiganlarni olib tashlash' }).click();
  await expect(card(page).getByTestId('distribution-warning')).toHaveCount(0);
  await expect(card(page).getByTestId('distribution-operator')).toHaveText([/Sardor Aliyev/]);
  await saveButton(page).click();
  await expect(toast(page, 'Lid taqsimoti saqlandi')).toBeVisible();
  expect(rows.get('332')?.operatorIds).toEqual(['U-5701']);

  // Hamma tanlangan chiqsa — lidlar umumiy navbatga (lid yo'qolmaydi).
  leaveMockMarket('U-5701');
  await page.reload();
  await expect(card(page).getByTestId('distribution-warning')).toContainText('Hozir bu sahifa lidlari umumiy navbatga tushmoqda');
  expect(mockMayTakeLead('p3v9tx', new Date(NOW).toISOString(), 'U-0003', NOW)).toBe(true);
  await expectNoCustomerData(page);
});

test('TC4: sotuvchi o‘z operatorini qo‘shdi va tanladi → lid faqat shu operatorga; nazoratchi ko‘radi', async ({ page, browser }) => {
  await loginSeller(page);
  await page.goto('/affiliate/distribution?tab=own');
  await expect(page.getByRole('tab', { name: 'O‘z operatorlarim' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('own-operator')).toHaveText([/Aziz Rahmonov/]);
  await expect(page.getByTestId('own-operator')).toContainText('Tel: •• 5710');

  await page.getByRole('button', { name: 'Operator qo‘shish' }).click();
  const dialog = page.getByTestId('add-own-operator');
  // Boshqa sotuvchining o'z operatori — server rad etadi, matn oyna ichida.
  await dialog.getByLabel('Operator telefon raqami').fill('900005708');
  await dialog.getByRole('button', { name: 'Qo‘shish' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Bu operator boshqa sotuvchiga biriktirilgan');
  await dialog.getByLabel('Operator telefon raqami').fill('900005711');
  await dialog.getByRole('button', { name: 'Qo‘shish' }).click();
  await expect(toast(page, 'Mohira Saidova qo‘shildi')).toBeVisible();
  await expect(page.getByTestId('own-operator')).toHaveCount(2);
  await expectNoCustomerData(page);

  // Katalogda Mohira endi yo'q (o'z operatori faqat bir sotuvchiniki).
  await page.getByRole('tab', { name: 'Operatorlar katalogi' }).click();
  await expect(page.getByTestId('catalog-operator')).toHaveCount(4);
  await expect(page.getByTestId('catalog-operator').first()).toContainText('Sardor Aliyev');
  await expect(page.getByTestId('catalog-operator').first()).toContainText('92');
  await expect(page.getByTestId('catalog-operator').first()).toContainText('48%');
  await expectNoCustomerData(page);

  await page.goto('/affiliate/pages/331');
  await mode(page, 'O‘z operatorim').check({ force: true });
  await expect(card(page).getByTestId('distribution-operator')).toHaveText([/Aziz Rahmonov/, /Mohira Saidova/]);
  await card(page).getByRole('checkbox', { name: 'Mohira Saidova' }).check();
  await saveButton(page).click();
  await expect(toast(page, 'Lid taqsimoti saqlandi')).toContainText('k7m2qa: O‘z operatorim');

  // Navbat qoidasi (BE-82): k7m2qa lidini faqat Mohira oladi; boshqa operator — kutish muddatidan keyin ham yo'q.
  const since = new Date(NOW).toISOString();
  expect(mockMayTakeLead('k7m2qa', since, 'U-5711', NOW)).toBe(true);
  expect(mockMayTakeLead('k7m2qa', since, 'U-5701', NOW + 60 * MINUTE)).toBe(false);
  expect(mockMayTakeLead('k7m2qa', since, 'U-0003', NOW + 60 * MINUTE)).toBe(false);

  await page.goto('/affiliate/pages');
  await expect(streamRow(page, 'k7m2qa').getByTestId('stream-distribution')).toHaveText('O‘z operatori: Mohira S.');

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
  await expect(row).toContainText('Mohira S.');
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
  const missing = /\/api\/v1\/(affiliate\/(operators|own-operators|streams\/[^/]+\/distribution)|supervisor\/(distribution|operator-groups))/;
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
    'Bosh sahifa', 'Offerlar', 'Mening sahifalarim', 'Statistika', 'Lidlar', 'Balans', 'Postback va API', 'Lid taqsimoti', 'Sifat va choralar', 'Profil',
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

    for (const [tab, testId] of [['', 'mode-tile-ALL'], ['?tab=own', 'own-operator'], ['?tab=catalog', 'catalog-operator']] as const) {
      await page.goto(`/affiliate/distribution${tab}`);
      await expect(pageTitle(page)).toHaveText('Lid taqsimoti');
      await expect(page.getByTestId(testId).first()).toBeVisible();
      await expectNoOverflow(page);
    }
    await page.goto('/affiliate/distribution');
    await expect(page.getByTestId('distribution-row').filter({ hasText: 'p3v9tx' })).toContainText('Sardor A.');
    await page.getByRole('tab', { name: 'O‘z operatorlarim' }).click();
    await page.getByRole('button', { name: 'Operator qo‘shish' }).click();
    await expect(page.getByTestId('add-own-operator')).toBeVisible();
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
