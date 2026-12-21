import { expect, test, type Browser, type Page, type Response } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { findMockUser } from '../../src/mocks/fixtures/users';
import { translations } from '../../src/shared/i18n/translations';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-65 (OPR-10, BE-90): operator interfeysi rus tilida va admin offerida rus skripti — karta TC1–TC3 va mezonlar
 * («Operator sahifalarida tarjimasiz kalit qolmagan», «Til saqlanadi»). Operator — Dilnoza R. (U-0003, 900000003),
 * admin — 900000007. Til profilga yoziladi (`PATCH /auth/profile {language}`), `/auth/me` dagi `language` ustun.
 */
const OPERATOR = '900000003';
const ADMIN = '900000007';
const ru = translations.ru as Record<string, string>;
const uz = translations.uz as Record<string, string>;

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  test.setTimeout(120_000);
  await installMockApi(context);
});

async function signIn(page: Page, phone: string, home: RegExp) {
  // Ochiq lid bilan sahifadan chiqishda brauzer so'raydi (beforeunload) — testda rozi bo'linadi.
  page.on('dialog', (dialog) => void dialog.accept());
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(home);
}

/** Yangi brauzer konteksti (boshqa qurilma) — o'sha mock baza, localStorage bo'sh. */
async function otherDevice(browser: Browser, baseURL: string | undefined) {
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block', viewport: { width: 1440, height: 1000 } });
  await installMockApi(context, { reset: false });
  return { page: await context.newPage(), close: () => context.close() };
}

const isProfilePatch = (response: Response) => response.request().method() === 'PATCH' && new URL(response.url()).pathname === '/api/v1/auth/profile';
const languageGroup = (page: Page) => page.getByTestId('profile-language').getByRole('radiogroup');
const card = (page: Page) => page.getByTestId('lead-card');

/** Profil → «Til» → tanlash; javob `language` bilan qaytadi. */
async function chooseLanguage(page: Page, label: 'Русский' | 'O‘zbekcha', expected: 'ru' | 'uz') {
  const patch = page.waitForResponse(isProfilePatch);
  await languageGroup(page).getByRole('radio', { name: label }).click();
  const response = await patch;
  expect(response.status()).toBe(200);
  expect(JSON.parse(response.request().postData() ?? '{}')).toEqual({ language: expected });
  expect(((await response.json()) as { data: { language: string } }).data.language).toBe(expected);
  await expect(languageGroup(page).getByRole('radio', { name: label })).toHaveAttribute('aria-checked', 'true');
}

/** Ish joyi: onlayn → «Следующий лид» → Sarvar (L-1275, «Elektr choynak» — 503). */
async function openLeadRu(page: Page) {
  await page.getByRole('radio', { name: ru['operator.online'] }).click();
  await page.getByRole('button', { name: new RegExp(ru['opw.next']) }).click();
  await expect(card(page).getByRole('heading', { level: 2 })).toContainText('Sarvar');
}

/**
 * TC2 (DOM): ekrandagi matnda tarjima kaliti (`opw.next` kabi) va interfeysning o'zbekcha matni yo'q. O'zbekcha
 * matnlar — lug'atdagi ruschasidan farqli, kamida ikki so'zli qiymatlar (mock ma'lumotlari — ism, manzil — emas).
 */
const UZ_TEXTS = Object.entries(uz)
  .filter(([key, value]) => ru[key] !== value && value.length >= 10 && /\s/.test(value) && !/[{}]/.test(value) && /[a-z]/.test(value))
  .map(([, value]) => value);

/** Server matni (o'zbekcha keladi, interfeys tarjimasi emas): buyurtma holati izohi `statusDetail` — taklif fe-65 §1. */
const SERVER_TEXTS = ['yorliq chop etildi'];

async function expectNoUntranslated(page: Page, where: string) {
  await page.waitForLoadState('networkidle');
  const text = SERVER_TEXTS.reduce((all, server) => all.replaceAll(server, ' '), await page.locator('body').innerText());
  const rawKeys = [...text.matchAll(/\b[a-z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9]+)+\b/g)].map(([token]) => token).filter((token) => Object.hasOwn(uz, token));
  const uzbek = UZ_TEXTS.filter((value) => text.includes(value));
  expect({ where, rawKeys, uzbek }).toEqual({ where, rawKeys: [], uzbek: [] });
}

test('TC1 + mezon «Til saqlanadi»: profilda «Русский» → ish joyi, natija, buyurtma formasi, statistika, qo‘ng‘iroqlar ruscha; yangilash va boshqa qurilmada ham', async ({ page, browser, baseURL }) => {
  await signIn(page, OPERATOR, /\/operator$/);
  await expect(page.getByRole('heading', { name: uz['opw.offlineTitle'] })).toBeVisible();

  await page.goto('/profile');
  await expect(page.getByTestId('profile-language').getByRole('heading', { name: 'Til' })).toBeVisible();
  await expect(page.getByTestId('profile-language')).toContainText(uz['prf.lang.operatorHint']);
  await chooseLanguage(page, 'Русский', 'ru');
  // Server — manba: mock hisobda til yozildi; xabar va bo'lim yangi tilda.
  expect(findMockUser(OPERATOR)?.language).toBe('ru');
  await expect(page.getByText(ru['prf.lang.saved'])).toBeVisible();
  await expect(page.getByTestId('profile-language').getByRole('heading', { name: ru['prf.lang.title'] })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expectNoUntranslated(page, 'profile');

  // Ish joyi.
  await page.goto('/operator');
  await expect(page.getByRole('heading', { name: ru['opw.offlineTitle'] })).toBeVisible();
  await expectNoUntranslated(page, 'workspace offline');
  await openLeadRu(page);
  await expect(card(page).getByRole('heading', { name: ru['opw.script'] })).toBeVisible();
  // Operator tili ru, offerda ruscha skript bor (namuna) — kartada ruscha.
  await expect(card(page)).toContainText('Разговор записывается для контроля качества.');
  await expect(card(page).getByTestId('script-fallback')).toHaveCount(0);
  await expect(page.getByRole('radiogroup', { name: ru['opw.result'], exact: true })).toBeVisible();
  await expectNoUntranslated(page, 'lead card');

  // Natija paneli (Alt+6 — «Недействительный») va buyurtma formasi (Alt+1).
  await page.keyboard.press('Alt+6');
  await expect(page.getByRole('dialog').getByRole('button', { name: new RegExp(ru['opw.invalidSave']) })).toBeVisible();
  await expectNoUntranslated(page, 'result dialog');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.keyboard.press('Alt+1');
  await expect(page.getByTestId('order-form')).toBeVisible();
  await expectNoUntranslated(page, 'order form');

  // Statistika, qo'ng'iroqlar, qayta qo'ng'iroqlar, buyurtmalar.
  for (const [path, testId] of [['/operator/stats', 'operator-stats-today'], ['/operator/calls', null], ['/operator/callbacks', null], ['/operator/orders', null]] as const) {
    await page.goto(path);
    if (testId) await expect(page.getByTestId(testId)).toBeVisible();
    await expect(page.getByRole('link', { name: ru['nav.myCalls'] }).first()).toBeVisible();
    await expectNoUntranslated(page, path);
  }

  // Yangilashdan keyin — ruscha.
  await page.reload();
  await expect(page.getByRole('link', { name: ru['nav.myStatistics'] }).first()).toBeVisible();

  // Boshqa qurilma (localStorage bo'sh, kirish sahifasi o'zbekcha) — kirgach profil tili ochiladi.
  const other = await otherDevice(browser, baseURL);
  await signIn(other.page, OPERATOR, /\/operator$/);
  // Operator birinchi oynada onlayn va lid ochiq — holatga bog'liq bo'lmagan belgilar: menyu va `lang`.
  await expect(other.page.getByRole('link', { name: ru['nav.myCalls'] }).first()).toBeVisible();
  await expect(other.page.locator('html')).toHaveAttribute('lang', 'ru');
  expect(await other.page.evaluate(() => window.localStorage.getItem('markethub_language'))).toBe('ru');
  await other.close();

  // O'zbekchaga qaytarish.
  await page.goto('/profile');
  await chooseLanguage(page, 'O‘zbekcha', 'uz');
  expect(findMockUser(OPERATOR)?.language).toBe('uz');
  await expect(page.getByText(uz['prf.lang.saved'])).toBeVisible();
  // Ochiq lid kartasi — o'zbekcha skript bilan.
  await page.goto('/operator');
  await expect(card(page).getByRole('heading', { name: uz['opw.script'] })).toBeVisible();
  await expect(card(page)).toContainText('Suhbat sifat nazorati uchun yozib olinadi.');
});

test('TC1: til saqlanmasa (server xatosi) — oldingi til qaytadi, xabar chiqadi', async ({ page }) => {
  await signIn(page, OPERATOR, /\/operator$/);
  await page.goto('/profile');
  await page.route('**/api/v1/auth/profile', (route) => (route.request().method() === 'PATCH'
    ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ statusCode: 500, message: 'Internal server error', errorCode: 'INTERNAL_ERROR' }) })
    : route.fallback()));
  await languageGroup(page).getByRole('radio', { name: 'Русский' }).click();
  await expect(page.getByText(uz['prf.lang.saveFailed'])).toBeVisible();
  await expect(languageGroup(page).getByRole('radio', { name: 'O‘zbekcha' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('profile-language').getByRole('heading', { name: 'Til' })).toBeVisible();
  expect(findMockUser(OPERATOR)?.language).toBe('uz');
});

test('TC3: admin rus skriptini saqladi → rus tilidagi operator kartasida ruscha, o‘zbek operatorda o‘zbekcha', async ({ page, browser, baseURL }) => {
  await signIn(page, ADMIN, /\/admin\/moderation$/);
  await page.goto('/admin/products/503?tab=script');
  const tabs = page.getByRole('tablist', { name: 'Skript tili' });
  await expect(tabs.getByRole('tab', { name: 'O‘zbekcha' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Namuna bilan boshlash' }).click();
  await page.getByLabel('2-qator matni').fill('Elektr choynak uchun arizangiz keldi. Bugun rasmiylashtiramizmi?');

  await tabs.getByRole('tab', { name: 'Ruscha' }).click();
  await expect(page.getByText(uz['ascript.lang.ruEmpty'])).toBeVisible();
  await page.getByRole('button', { name: 'Namuna bilan boshlash' }).click();
  // Namuna va ogohlantirish — skript tilida (ruscha).
  await expect(page.getByLabel('1-qator matni')).toHaveValue(ru['ascript.sample1']);
  await page.getByLabel('2-qator matni').fill('Вы оставили заявку на электрочайник. Оформляем сегодня?');
  await expect(page.getByTestId('script-preview')).toContainText('Вы оставили заявку на электрочайник.');

  const put = page.waitForResponse((response) => response.request().method() === 'PUT' && new URL(response.url()).pathname === '/api/v1/admin/offer-content/503');
  await page.getByRole('button', { name: 'Saqlash' }).click();
  const body = JSON.parse((await put).request().postData() ?? '{}') as Record<string, unknown>;
  expect(Object.keys(body).sort()).toEqual(['boxContents', 'callScript', 'callScriptRu', 'highlights']);
  await expect(page.getByText('Saqlandi', { exact: true })).toBeVisible();
  expect(db.offerContents['503']?.callScript?.split('\n')).toHaveLength(5);
  expect(db.offerContents['503']?.callScriptRu?.split('\n')).toHaveLength(5);
  expect(db.offerContents['503']?.callScriptRu).toContain('Вы оставили заявку на электрочайник. Оформляем сегодня?');

  // Faqat o'zgargan til yuboriladi: o'zbekchasini o'zgartirsak — `callScriptRu` yo'q (ruschasi o'zgarmaydi).
  await tabs.getByRole('tab', { name: 'O‘zbekcha' }).click();
  await page.getByLabel('5-qator matni').fill('Vaqtingiz uchun rahmat!');
  const putUz = page.waitForResponse((response) => response.request().method() === 'PUT' && new URL(response.url()).pathname === '/api/v1/admin/offer-content/503');
  await page.getByRole('button', { name: 'Saqlash' }).click();
  expect(Object.keys(JSON.parse((await putUz).request().postData() ?? '{}') as object)).not.toContain('callScriptRu');
  expect(db.offerContents['503']?.callScriptRu).toContain('Вы оставили заявку на электрочайник.');

  // Rus tilidagi operator.
  findMockUser(OPERATOR)!.language = 'ru';
  const operator = await otherDevice(browser, baseURL);
  await signIn(operator.page, OPERATOR, /\/operator$/);
  await openLeadRu(operator.page);
  await expect(card(operator.page)).toContainText('Вы оставили заявку на электрочайник. Оформляем сегодня?');
  await expect(card(operator.page)).not.toContainText('Elektr choynak uchun arizangiz keldi.');
  await expect(card(operator.page).getByTestId('script-fallback')).toHaveCount(0);

  // Til o'zbekchaga o'tdi (admin `PATCH /admin/users/{id}/language` bilan bir xil) → yangilangach o'zbekcha skript.
  findMockUser(OPERATOR)!.language = 'uz';
  await operator.page.reload();
  await expect(card(operator.page).getByRole('heading', { name: uz['opw.script'] })).toBeVisible();
  await expect(card(operator.page)).toContainText('Elektr choynak uchun arizangiz keldi. Bugun rasmiylashtiramizmi?');
  await expect(card(operator.page)).not.toContainText('Вы оставили заявку');
  await operator.close();
});

test('TC3: ruscha skript yo‘q — rus tilidagi operator o‘zbekchasini ko‘radi va izoh chiqadi', async ({ browser, baseURL }) => {
  db.offerContents['503'] = {
    productId: '503', callScript: 'Assalomu alaykum! Suhbat sifat nazorati uchun yozib olinadi.\nFaqat o‘zbekcha qadam.', callScriptRu: null,
    bothScriptsRequired: false, highlights: [], boxContents: [], updatedAt: new Date().toISOString(),
  };
  findMockUser(OPERATOR)!.language = 'ru';
  const operator = await otherDevice(browser, baseURL);
  await signIn(operator.page, OPERATOR, /\/operator$/);
  await openLeadRu(operator.page);
  await expect(card(operator.page)).toContainText('Faqat o‘zbekcha qadam.');
  await expect(card(operator.page).getByTestId('script-fallback')).toHaveText(ru['opw.scriptFallback']);
  await operator.close();
});

test('OPR-10: bayroq yoqilganda faol offerda rus skripti bo‘sh — saqlanmaydi, izoh o‘z tilimizda', async ({ page }) => {
  db.offerScriptsRequired = true;
  await signIn(page, ADMIN, /\/admin\/moderation$/);
  await page.goto('/admin/products/503?tab=script');
  await expect(page.getByTestId('script-both-required')).toHaveText(uz['ascript.lang.bothRequired']);
  await page.getByRole('button', { name: 'Namuna bilan boshlash' }).click();
  const put = page.waitForResponse((response) => response.request().method() === 'PUT' && new URL(response.url()).pathname === '/api/v1/admin/offer-content/503');
  await page.getByRole('button', { name: 'Saqlash' }).click();
  const response = await put;
  expect(response.status()).toBe(400);
  const error = (await response.json()) as { errorCode: string; message: string };
  expect(error.errorCode).toBe('VALIDATION_ERROR');
  expect(error.message).toBe('Faol offerda o‘zbek va rus suhbat skripti majburiy (OPR-10): rus skripti kiritilmagan');
  // Xabar — o'zimizniki (backend matnidagi ichki belgi ko'rinmaydi), bo'sh til (ruscha) ochiladi.
  await expect(page.locator('.ant-notification').getByText(uz['ascript.lang.bothRequired'])).toBeVisible();
  await expect(page.getByText(/OPR-10/)).toHaveCount(0);
  await expect(page.getByRole('tablist', { name: 'Skript tili' }).getByRole('tab', { name: 'Ruscha' })).toHaveAttribute('aria-selected', 'true');
  expect(db.offerContents['503']?.callScript ?? null).toBeNull();
});
