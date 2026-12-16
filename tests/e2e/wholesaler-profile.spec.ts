import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { openStaffLogin } from './support/auth';
import { findClippedBlocks } from './support/layout';
import { installMockApi } from './support/mockApi';

/**
 * FE-23 (optovik-profil; TZ 8, BE-30 + taklif §10): bosh karta, rekvizit va bank o'zgarishi — so'rov (SMS kod bilan),
 * admin rad etsa kabinetda «rad etildi», kirish raqamini almashtirish, shartnoma PDF, hujjatlar, faol sessiyalar.
 * Mock: Namuna Savdo MChJ (optovik 7), kirish +998 99 214 36 58 — SMS kirish 900000002, profil kodi 123456.
 */
test.beforeEach(async ({ context }) => {
  // Kirish (SMS) + bir necha sahifa — umumiy dev server band bo‘lganda 30 s yetmaydi.
  test.setTimeout(60_000);
  await installMockApi(context);
  // Imzolangan havolalar (shartnoma, hujjat) tashqariga chiqmasin.
  await context.route('https://files.elchi.example/**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>fayl</title>' }));
});

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
const toast = (page: Page) => page.locator('.ant-notification-notice').last();
const section = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

async function smsLogin(page: Page, phone = '900000002') {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/wholesaler$/);
}

async function openProfile(page: Page) {
  await smsLogin(page);
  await page.goto('/wholesaler/profile');
  // Birinchi ochilish — lazy sahifa bo'lagi; umumiy dev server band bo'lsa 5 s yetmaydi.
  await expect(page.getByTestId('profile-page')).toBeVisible({ timeout: 15_000 });
}

/**
 * Sahifa ekranga sig'adimi. Ataylab chetga chiqadiganlar hisobga olinmaydi: telefonning pastki amal paneli (sticky) va
 * «chetdan chetga» bloklar (`margin: 0 -16px; padding: 0 16px` — mazmun baribir main ichida).
 */
async function clippedBlocks(page: Page): Promise<string[]> {
  const bars = await page.evaluate(() => [...document.querySelectorAll('[data-app-main] *')]
    .filter((node) => {
      const style = getComputedStyle(node);
      const sticky = style.position === 'sticky' && style.bottom === '0px';
      const bleed = parseFloat(style.marginLeft) < 0 && parseFloat(style.marginLeft) === -parseFloat(style.paddingLeft)
        && parseFloat(style.marginRight) === -parseFloat(style.paddingRight);
      return sticky || bleed;
    })
    .map((node) => `${node.tagName.toLowerCase()}.${String(node.className).split(' ')[0]} `));
  return (await findClippedBlocks(page)).filter((entry) => !bars.some((bar) => entry.startsWith(bar)));
}

/** Admin alohida kontekstda (o'z sessiyasi), lekin o'sha mock bazasi bilan. */
async function adminContext(context: BrowserContext): Promise<Page> {
  const browser = context.browser();
  if (!browser) throw new Error('browser yo‘q');
  const admin = await browser.newContext({ baseURL: test.info().project.use.baseURL, serviceWorkers: 'block' });
  await installMockApi(admin, { reset: false });
  const page = await admin.newPage();
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill('900000007');
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\//);
  return page;
}

test.describe('kompyuter', () => {
  test.use({ viewport: { width: 1440, height: 1000 } });

  test('bosh karta, rekvizitlar, shartnoma PDF va hujjatlar — havola yangi oynada', async ({ page, context }) => {
    await openProfile(page);
    const hero = page.getByTestId('profile-hero');
    await expect(hero.getByRole('heading', { name: 'Namuna Savdo MChJ' })).toBeVisible();
    await expect(hero).toContainText('Faol');
    await expect(hero).toContainText('Shartnoma imzolangan');
    await expect(hero).toContainText('STIR 307418562');

    const requisites = section(page, 'Kompaniya rekvizitlari');
    await expect(requisites).toContainText('Nazarov Botir Akmalovich');
    await expect(requisites).toContainText('Toshkent shahri, Yashnobod tumani');
    await expect(section(page, 'Bank rekvizitlari')).toContainText('2020 8000 4051 2873 9001');

    const contract = section(page, 'Komissiya shartnomasi');
    await expect(contract).toContainText('Imzolangan');
    await expect(contract).toContainText('shartnoma-skan.pdf');
    const contractTab = context.waitForEvent('page');
    const contractLink = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/wholesaler/contract/link'));
    await contract.getByRole('button', { name: 'Shartnoma (PDF)' }).click();
    await contractLink;
    const contractPage = await contractTab;
    await expect(contractPage).toHaveURL(/komissiya-shartnomasi-.*\.pdf$/);
    await contractPage.close();

    const docs = page.getByTestId('profile-doc');
    await expect(docs).toHaveCount(4);
    await expect(docs.first()).toContainText('Sertifikat · Simsiz quloqchinlar');
    const docTab = context.waitForEvent('page');
    const docLink = page.waitForRequest((request) => request.method() === 'POST' && /\/wholesaler\/documents\/[^/]+\/link$/.test(request.url()));
    await docs.first().getByRole('button', { name: 'Ochish' }).click();
    await docLink;
    const docPage = await docTab;
    await expect(docPage).toHaveURL(/signed\/Muvofiqlik%20sertifikati\.pdf$/);
    await docPage.close();
  });

  test('rekvizit o‘zgarishi: tekshiruvlar → so‘rov adminga → bekor qilish', async ({ page }) => {
    await openProfile(page);
    await section(page, 'Kompaniya rekvizitlari').getByRole('button', { name: 'O‘zgartirish' }).click();
    const form = page.getByTestId('profile-requisites-edit');
    await expect(form.getByLabel('STIR')).toHaveAttribute('readonly', '');
    await form.getByRole('button', { name: 'So‘rov yuborish' }).click();
    await expect(form).toContainText('Hech narsa o‘zgarmadi — maydonni tahrirlang yoki bekor qiling.');
    await form.getByLabel(/^Kompaniya nomi/).fill('');
    await form.getByRole('button', { name: 'So‘rov yuborish' }).click();
    await expect(form).toContainText('Kompaniya nomini yozing');
    await form.getByLabel(/^Kompaniya nomi/).fill('Namuna Savdo MChJ');
    await form.getByLabel(/^Rahbar/).fill('Nazarova Dilnoza Botirovna');
    const sent = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/wholesaler/profile/requisites-change'));
    await form.getByRole('button', { name: 'So‘rov yuborish' }).click();
    expect((await sent).postDataJSON()).toMatchObject({ name: 'Namuna Savdo MChJ', directorName: 'Nazarova Dilnoza Botirovna' });
    await expect(toast(page)).toContainText('Rekvizit so‘rovi adminga yuborildi');

    const pending = page.getByTestId('profile-requisites-pending');
    await expect(pending).toContainText('O‘zgarish so‘rovi tekshiruvda');
    await expect(pending).toContainText('Nazarova Dilnoza Botirovna');
    // Tasdiqlanguncha eski rekvizit; ikkinchi so'rov ochilmaydi.
    const requisites = section(page, 'Kompaniya rekvizitlari');
    await expect(requisites).toContainText('Nazarov Botir Akmalovich');
    await expect(requisites.getByRole('button', { name: 'O‘zgartirish' })).toBeDisabled();

    await pending.getByRole('button', { name: 'So‘rovni bekor qilish' }).click();
    await expect(toast(page)).toContainText('Rekvizit so‘rovi bekor qilindi');
    await expect(pending).toBeHidden();
    await expect(requisites.getByRole('button', { name: 'O‘zgartirish' })).toBeEnabled();
  });

  test('bank o‘zgarishi: bank xati + SMS kod → tekshiruvda; admin rad etadi → kabinetda «rad etildi»', async ({ page, context }) => {
    await openProfile(page);
    const bank = section(page, 'Bank rekvizitlari');
    await bank.getByRole('button', { name: 'O‘zgartirish' }).click();
    const dialog = page.getByTestId('profile-bank-dialog');
    await dialog.getByRole('button', { name: 'Davom etish' }).click();
    await expect(dialog).toContainText('Bank xatini yuklang');
    await dialog.locator('#profile-bank-name').fill('Kapitalbank');
    await dialog.locator('#profile-bank-mfo').fill('0044');
    await dialog.locator('#profile-bank-account').fill('20208000405128739001');
    await dialog.getByRole('button', { name: 'Davom etish' }).click();
    await expect(dialog).toContainText('MFO — 5 raqam');
    await expect(dialog).toContainText('Bu hozirgi hisob — yangisini yozing');
    await dialog.locator('#profile-bank-mfo').fill('00440');
    await dialog.locator('#profile-bank-account').fill('20208000900100200304');
    await dialog.locator('input[type="file"]').setInputFiles({ name: 'bank-xati.pdf', mimeType: 'application/pdf', buffer: PDF });
    await expect(dialog).toContainText('bank-xati.pdf');
    const requested = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/wholesaler/profile/bank-change'));
    await dialog.getByRole('button', { name: 'Davom etish' }).click();
    expect((await requested).postDataJSON()).toMatchObject({ bankName: 'Kapitalbank', bankMfo: '00440', bankAccount: '20208000900100200304' });

    const codeStep = page.getByTestId('profile-bank-code');
    await expect(codeStep).toContainText('So‘rovni tasdiqlang');
    await codeStep.getByLabel('SMS kod').fill('111111');
    await codeStep.getByRole('button', { name: 'So‘rov yuborish' }).click();
    await expect(codeStep).toContainText('Kod noto‘g‘ri — SMS dagi 6 raqamni yozing');
    await codeStep.getByLabel('SMS kod').fill('123456');
    await codeStep.getByRole('button', { name: 'So‘rov yuborish' }).click();
    await expect(toast(page)).toContainText('Bank so‘rovi adminga yuborildi');
    const pending = page.getByTestId('profile-bank-pending');
    await expect(pending).toContainText('bank-xati.pdf');
    await expect(bank).toContainText('2020 8000 4051 2873 9001');

    // Admin (alohida sessiya) optovik kartasida so'rovni rad etadi.
    const admin = await adminContext(context);
    await admin.goto('/admin/wholesalers/7');
    await expect(admin.getByText(/Kabinetdan bank rekviziti o‘zgarishi so‘ralgan/)).toBeVisible();
    await admin.getByRole('button', { name: 'Ko‘rib chiqish' }).click();
    const review = admin.getByRole('dialog', { name: 'Bank rekviziti o‘zgarishi' });
    await expect(review).toContainText('bank-xati.pdf');
    await review.getByRole('button', { name: 'Rad etish' }).click();
    await expect(admin.locator('.ant-message, .ant-notification-notice').last()).toContainText('So‘rov rad etildi');
    await expect(admin.getByText(/Kabinetdan bank rekviziti o‘zgarishi so‘ralgan/)).toBeHidden();
    await admin.context().close();

    await page.reload();
    const rejected = page.getByTestId('profile-bank-rejected');
    await expect(rejected).toContainText('So‘rov rad etildi');
    // Admin oynasi izoh so'ramaydi — sabab o'rnida belgi turadi.
    await expect(rejected).toContainText('Sabab: ko‘rsatilmagan');
    await expect(rejected).toContainText('Hisob o‘zgarmadi');
    await expect(pending).toBeHidden();
    await expect(bank).toContainText('2020 8000 4051 2873 9001');
    await expect(bank.getByRole('button', { name: 'O‘zgartirish' })).toBeEnabled();
  });

  test('kirish raqamini almashtirish: SMS kod → hamma sessiya yopiladi, yangi raqam bilan kiriladi', async ({ page }) => {
    await openProfile(page);
    const access = section(page, 'Kabinetga kirish');
    await expect(access).toContainText('+998 99 214 36 58');
    await access.getByRole('button', { name: 'Raqamni almashtirish' }).click();
    const dialog = page.getByTestId('profile-phone-dialog');
    await dialog.getByLabel('Yangi raqam').fill('992143658');
    await dialog.getByRole('button', { name: 'Kod olish' }).click();
    await expect(dialog).toContainText('Bu hozirgi raqam — yangisini yozing');
    await dialog.getByLabel('Yangi raqam').fill('901119988');
    await dialog.getByRole('button', { name: 'Kod olish' }).click();
    const codeStep = page.getByTestId('profile-phone-code');
    await expect(codeStep).toContainText('Yangi raqamni tasdiqlang');
    await codeStep.getByLabel('SMS kod').fill('123456');
    await codeStep.getByRole('button', { name: 'Tasdiqlash' }).click();
    await expect(toast(page)).toContainText('Kirish raqami almashdi');
    await expect(page).toHaveURL(/\/login/);

    await smsLogin(page, '901119988');
    await page.goto('/wholesaler/profile');
    await expect(page.getByTestId('profile-page')).toBeVisible({ timeout: 15_000 });
    await expect(section(page, 'Kabinetga kirish')).toContainText('+998 90 111 99 88');
  });

  test('faol sessiyalar: boshqa qurilma sessiyasini yopish', async ({ page }) => {
    await openProfile(page);
    const sessions = page.getByTestId('profile-session');
    await expect(sessions).toHaveCount(2);
    await expect(sessions.first()).toContainText('Shu qurilma');
    await expect(sessions.nth(1)).toContainText('Safari · iPhone');
    await page.getByRole('button', { name: 'Safari · iPhone sessiyasini yopish' }).click();
    const dialog = page.getByTestId('profile-session-dialog');
    await expect(dialog).toContainText('Sessiyani yopasizmi?');
    const closed = page.waitForRequest((request) => request.method() === 'DELETE' && /\/auth\/sessions\/[0-9a-f-]{36}$/.test(request.url()));
    await dialog.getByRole('button', { name: 'Sessiyani yopish' }).click();
    await closed;
    await expect(toast(page)).toContainText('Sessiya yopildi');
    await expect(sessions).toHaveCount(1);
    await expect(sessions.first()).toContainText('Shu qurilma');
  });

  test('profil yuklanmadi (500) — xato bloki, so‘rov aylanib qolmaydi; «Qayta urinish» ochadi', async ({ page }) => {
    await smsLogin(page);
    let calls = 0;
    await page.route('**/api/v1/wholesaler/profile', (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      calls += 1;
      return route.fulfill({ status: 500, json: { statusCode: 500, message: 'Server javob bermadi' } });
    });
    await page.goto('/wholesaler/profile');
    const error = page.getByTestId('profile-error');
    await expect(error).toBeVisible();
    const settled = calls;
    await page.waitForTimeout(3_000);
    expect(calls).toBe(settled);
    await expect(error).toBeVisible();

    await page.unroute('**/api/v1/wholesaler/profile');
    await error.getByRole('button', { name: /Qayta urinish/ }).click();
    await expect(page.getByTestId('profile-page')).toBeVisible();
  });
});

test.describe('planshet', () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  test('sahifa ekranga sig‘adi', async ({ page }) => {
    await openProfile(page);
    await expect(page.getByTestId('profile-session')).toHaveCount(2);
    expect(await clippedBlocks(page)).toEqual([]);
  });
});

test.describe('telefon', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('sahifa ekranga sig‘adi; bank oynasi telefonda ham ochiladi', async ({ page }) => {
    await openProfile(page);
    await expect(page.getByTestId('profile-session')).toHaveCount(2);
    expect(await clippedBlocks(page)).toEqual([]);
    await section(page, 'Bank rekvizitlari').getByRole('button', { name: 'O‘zgartirish' }).click();
    await expect(page.getByTestId('profile-bank-dialog')).toContainText('1 / 2 — yangi hisob');
  });
});
