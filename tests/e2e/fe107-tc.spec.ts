import { expect, test, type Browser, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { findMockUser } from '../../src/mocks/fixtures/users';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';
import { mainNav } from './support/shell';

/**
 * FE-107 «Sotuvchi va optovik hisobini ochish va parol bilan kirish — SMS kod o‘chiq rejim (BE-140)»: kartadagi TC1–4 va
 * mezonlar («Superadmin paneldan sotuvchi va optovik hisobini ochadi», «Sotuvchi va optovik parol bilan kiradi»).
 * Rejim server javobidan (BE-140 `GET /auth/login-methods`) — mock `db.loginMethods.smsLogin`. Tartib backenddagidek:
 * birinchi kirishda avval vaqtinchalik parol almashtiriladi (403 `PASSWORD_CHANGE_REQUIRED`), keyin sotuvchi ofertasi.
 */
test.use({ viewport: { width: 1440, height: 1000 } });

const SUPERADMIN = '900000008';
const ADMIN = '900000007';
const SELLER_PHONE = '977001071';
const WHOLESALER_PHONE = '977001072';
const NEW_PASSWORD = 'YangiParol2026';

test.beforeEach(async ({ context }) => {
  // Ikki brauzer, oferta, yangi parol va qayta kirish — odatdagi 30 s yetmaydi.
  test.setTimeout(90_000);
  await installMockApi(context);
  db.loginMethods.smsLogin = false;
});

async function staffSignIn(page: Page, phone: string) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/admin/);
}

/** Sotuvchi va optovik: «Sotuvchi, optovik» tanlovi (sukut) — SMS o'chiq rejimda telefon va parol. */
async function passwordSignIn(page: Page, phone: string, password: string) {
  await page.goto('/login');
  await expect(page.getByRole('radio', { name: 'Sotuvchi, optovik' })).toHaveAttribute('aria-checked', 'true');
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill(password);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
}

/** Birinchi kirish: vaqtinchalik parol almashtiriladi — sessiya shu qurilmada davom etadi (qayta kirish shart emas). */
async function changeTemporaryPassword(page: Page, temporary: string) {
  const change = page.getByTestId('change-password');
  await expect(change).toBeVisible();
  await expect(change).toContainText('Hisobingiz vaqtinchalik parol bilan ochilgan.');
  await change.getByLabel('Vaqtinchalik parol').fill(temporary);
  await change.getByLabel('Yangi parol', { exact: true }).fill(NEW_PASSWORD);
  await change.getByLabel('Yangi parolni takrorlang').fill(NEW_PASSWORD);
  await change.getByRole('button', { name: 'Parolni saqlash' }).click();
  await expect(change).toBeHidden();
  await expect(page.getByText('Parol saqlandi')).toBeVisible();
}

async function newBrowser(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await installMockApi(context, { reset: false });
  return context.newPage();
}

/** Brauzer xotirasida (localStorage, sessionStorage) parol yo'q. */
async function storageText(page: Page): Promise<string> {
  return page.evaluate(() => JSON.stringify({ ...window.localStorage }) + JSON.stringify({ ...window.sessionStorage }));
}

/** «Yangi hisob» → vaqtinchalik parol oynasi; parol bir marta o'qiladi, oyna yopilgach sahifada qolmaydi. */
async function openAccount(admin: Page, input: { tab: 'Sotuvchilar' | 'Optoviklar'; first: string; last: string; phone: string; wholesaler?: string }) {
  await admin.goto('/admin/users');
  await admin.getByRole('tab', { name: new RegExp(`^${input.tab}`) }).click();
  await admin.getByRole('link', { name: input.tab === 'Sotuvchilar' ? 'Sotuvchi hisobini ochish' : 'Optovik hisobini ochish' }).click();
  const panel = admin.getByTestId('staff-new');
  await expect(panel.getByRole('heading', { name: 'Yangi hisob' })).toBeVisible();
  await expect(panel.getByRole('radio', { name: input.tab === 'Sotuvchilar' ? 'Sotuvchi' : 'Optovik' })).toBeChecked();
  await panel.getByLabel('Ism').fill(input.first);
  await panel.getByLabel('Familiya').fill(input.last);
  await panel.getByLabel('Telefon raqami').fill(input.phone);
  if (input.wholesaler) await panel.getByLabel('Katalogdagi optovik').selectOption({ label: input.wholesaler });
  await panel.getByRole('button', { name: 'Hisobni ochish' }).click();

  const dialog = admin.getByTestId('staff-temp-password');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('SMS yuborilmaydi — parolni o‘zingiz bering.');
  await expect(dialog).toContainText('Parol faqat hozir ko‘rsatiladi — oyna yopilgach uni qayta ko‘rib bo‘lmaydi.');
  await expect(dialog.getByRole('button', { name: 'Parolni nusxalash' })).toBeVisible();
  const password = (await dialog.getByTestId('staff-temp-password-value').textContent()) ?? '';
  expect(password.length).toBeGreaterThanOrEqual(12);
  expect(await storageText(admin)).not.toContain(password);
  await dialog.getByRole('button', { name: 'Tushunarli' }).click();
  await expect(dialog).toBeHidden();
  await expect(admin.getByText(password)).toHaveCount(0);
  return password;
}

test('TC1: superadmin sotuvchi hisobini ochadi → parol bir marta ko‘rinadi', async ({ page }) => {
  await staffSignIn(page, SUPERADMIN);
  const password = await openAccount(page, { tab: 'Sotuvchilar', first: 'Dilshod', last: 'Rahimov', phone: SELLER_PHONE });

  // Hisob ochildi: «Sotuvchilar» ro'yxatida, kirish — parol bilan; mock bazada vaqtinchalik parol bilan.
  await expect(page).toHaveURL(/\/admin\/users\?tab=affiliates$/);
  const account = findMockUser(SELLER_PHONE);
  await page.goto('/admin/users?tab=affiliates&q=Dilshod');
  const row = page.getByTestId(`seller-row-${account?.id ?? ''}`);
  await expect(row).toContainText('Dilshod R.');
  await expect(row).toContainText('Parol');
  expect(account?.role).toBe('AFFILIATE');
  expect(account?.password).toBe(password);
  expect(account?.mustChangePassword).toBe(true);
  expect(db.userAudit[0]).toMatchObject({ action: 'user.account.open', entityId: account?.id, meta: { role: 'AFFILIATE', phoneLast4: '1071' } });

  // Qayta ochib bo'lmaydi: sahifa yangilansa ham parol hech qayerda yo'q.
  await page.reload();
  await expect(page.getByText(password)).toHaveCount(0);
  expect(await storageText(page)).not.toContain(password);
});

test('TC2: sotuvchi telefon va parol bilan kiradi → yangi parol → oferta → kabinet', async ({ page, browser }) => {
  const admin = await newBrowser(browser);
  await staffSignIn(admin, SUPERADMIN);
  const temporary = await openAccount(admin, { tab: 'Sotuvchilar', first: 'Dilshod', last: 'Rahimov', phone: SELLER_PHONE });
  await admin.context().close();

  // Noto'g'ri parol — hisob borligi oshkor qilinmaydi.
  await passwordSignIn(page, SELLER_PHONE, 'xato-parol-1');
  await expect(page.getByText('Telefon raqami yoki parol noto‘g‘ri. Tekshirib, qayta kiriting.')).toBeVisible();

  await passwordSignIn(page, SELLER_PHONE, temporary);
  // Birinchi kirish: avval yangi parol (backend qolgan hamma yo'lni 403 qiladi), oferta oynasi hali yo'q.
  const change = page.getByTestId('change-password');
  await expect(change).toBeVisible();
  await expect(page.getByTestId('reaccept-dialog')).toHaveCount(0);
  await expect(mainNav(page)).toHaveCount(0);
  await change.getByRole('button', { name: 'Parolni saqlash' }).click();
  await expect(change.getByText('Vaqtinchalik parolni kiriting')).toBeVisible();
  await expect(change.getByText('Yangi parolni kiriting')).toHaveCount(2);
  await change.getByLabel('Vaqtinchalik parol').fill(temporary);
  await change.getByLabel('Yangi parol', { exact: true }).fill('qisqa');
  await change.getByLabel('Yangi parolni takrorlang').fill('boshqa-parol');
  await change.getByRole('button', { name: 'Parolni saqlash' }).click();
  await expect(change.getByText('Parol kamida 8 belgi bo‘lsin')).toBeVisible();
  await expect(change.getByText('Parollar bir xil emas')).toBeVisible();
  // Vaqtinchalik parol noto'g'ri — server maydon xatosi (400 `currentPassword`).
  await change.getByLabel('Vaqtinchalik parol').fill('xato-parol-2');
  await change.getByLabel('Yangi parol', { exact: true }).fill(NEW_PASSWORD);
  await change.getByLabel('Yangi parolni takrorlang').fill(NEW_PASSWORD);
  await change.getByRole('button', { name: 'Parolni saqlash' }).click();
  await expect(change.getByText('Vaqtinchalik parol noto‘g‘ri')).toBeVisible();
  await changeTemporaryPassword(page, temporary);
  await expect(page).not.toHaveURL(/\/login/);

  // Keyin oferta va rozilik: birinchi marta — «Keyinroq» yo'q, faqat qabul qilish yoki chiqish.
  for (const check of [/Ofertaning .*-versiyasini o‘qidim va qabul qilaman/, /Rozilikning .*-versiyasini o‘qidim va roziman/]) {
    const offer = page.getByTestId('reaccept-dialog');
    await expect(offer).toBeVisible();
    await expect(offer.getByText(check)).toBeVisible();
    await expect(offer.getByRole('button', { name: 'Keyinroq' })).toHaveCount(0);
    await expect(offer.getByRole('button', { name: 'Chiqish' })).toBeVisible();
    await offer.getByTestId('reaccept-check').check();
    await offer.getByRole('button', { name: 'Qabul qilish' }).click();
  }
  await expect(page.getByTestId('reaccept-dialog')).toHaveCount(0);
  await expect(mainNav(page)).toBeVisible();
  expect(findMockUser(SELLER_PHONE)?.mustChangePassword).toBe(false);
  expect(db.userAudit[0]).toMatchObject({ action: 'user.password.change', entityId: findMockUser(SELLER_PHONE)?.id });

  // Boshqa qurilmada: eski (vaqtinchalik) parol endi ishlamaydi, yangisi bilan to'g'ridan-to'g'ri kabinet.
  const other = await newBrowser(browser);
  await passwordSignIn(other, SELLER_PHONE, temporary);
  await expect(other.getByText('Telefon raqami yoki parol noto‘g‘ri. Tekshirib, qayta kiriting.')).toBeVisible();
  await passwordSignIn(other, SELLER_PHONE, NEW_PASSWORD);
  await expect(other).not.toHaveURL(/\/login/);
  await expect(mainNav(other)).toBeVisible();
  await expect(other.getByTestId('reaccept-dialog')).toHaveCount(0);
  await expect(other.getByTestId('change-password')).toHaveCount(0);
  await other.context().close();
});

test('TC3: optovik hisobi katalogdagi optovikka ochiladi va optovik kabinetiga kiradi', async ({ page, browser }) => {
  const admin = await newBrowser(browser);
  await staffSignIn(admin, SUPERADMIN);
  await admin.goto('/admin/users/new?role=WHOLESALER');
  const picker = admin.getByTestId('staff-new').getByLabel('Katalogdagi optovik');
  // Kabinet egasi bor optovik tanlanmaydi.
  await expect(picker.locator('option', { hasText: 'Namuna Savdo MChJ — kabinet egasi bor' })).toBeDisabled();
  // Optoviksiz yuborilmaydi.
  await admin.getByTestId('staff-new').getByRole('button', { name: 'Hisobni ochish' }).click();
  await expect(admin.getByTestId('staff-new').getByText('Optovikni tanlang').last()).toBeVisible();
  const temporary = await openAccount(admin, { tab: 'Optoviklar', first: 'Gulnora', last: 'Rahimova', phone: WHOLESALER_PHONE, wholesaler: 'Namuna Farm MChJ' });
  await expect(admin).toHaveURL(/\/admin\/users\?tab=wholesalers$/);
  const owner = findMockUser(WHOLESALER_PHONE);
  expect(owner?.role).toBe('WHOLESALER');
  expect(db.inbound.wholesalers.find((item) => item.id === '8')?.ownerUserId).toBe(owner?.id);
  await admin.context().close();

  await passwordSignIn(page, WHOLESALER_PHONE, temporary);
  // Birinchi kirish: avval yangi parol (shartnoma sahifasi ham yopiq), keyin komissiya shartnomasi (mavjud sahifa).
  await expect(page.getByRole('heading', { level: 1, name: 'Shartnoma imzolandi' })).toHaveCount(0);
  await changeTemporaryPassword(page, temporary);
  await expect(page).toHaveURL(/\/wholesaler\/contract$/);
  // Qadamlar: birinchisi «Kirish · parol bilan» (SMS kod emas).
  await expect(page.getByText('parol bilan', { exact: true })).toBeVisible();
  await expect(page.getByText('SMS kod', { exact: true })).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Shartnomani o‘qidim va qabul qilaman' }).check();
  await page.getByRole('checkbox', { name: /Shaxsiy ma’lumotlarim qayta ishlanishiga roziman/ }).check();
  await page.getByRole('button', { name: 'Shartnomani imzolash' }).click();
  await page.getByRole('dialog', { name: 'Shartnomani imzolaysizmi?' }).getByRole('button', { name: 'Imzolayman' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Shartnoma imzolandi' })).toBeVisible();
  await page.getByRole('button', { name: 'Kabinetga o‘tish' }).click();
  await expect(page).toHaveURL(/\/wholesaler$/);
  await expect(page.getByTestId('change-password')).toHaveCount(0);
  expect(owner?.mustChangePassword).toBe(false);
  const other = await newBrowser(browser);
  await passwordSignIn(other, WHOLESALER_PHONE, NEW_PASSWORD);
  await expect(other).toHaveURL(/\/wholesaler$/);
  await expect(mainNav(other).getByRole('link', { name: 'Postavkalar' })).toBeVisible();
  await expect(other.getByTestId('change-password')).toHaveCount(0);
  await other.context().close();
});

test('TC4: SMS o‘chiq rejimda SMS kod shakli va ro‘yxat havolasi ko‘rinmaydi; ro‘yxat sahifalari yopiq', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByLabel('Parol')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Kod olish' })).toHaveCount(0);
  await expect(page.getByLabel('SMS kod', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Ro‘yxatdan o‘tish' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Optovik arizasi' })).toHaveCount(0);
  await expect(page.getByText('Hisob va vaqtinchalik parolni platforma administratori beradi.')).toBeVisible();
  const methods = page.getByRole('complementary', { name: 'Kirish usuli rolingizga bog‘liq' });
  await expect(methods).toContainText('Telefon raqami va parol');
  await expect(methods).not.toContainText('Telefon raqami va SMS kod');
  await page.getByRole('button', { name: 'Parolni unutdingizmi?' }).click();
  await expect(page.getByText('Parolni platforma administratori yangilab beradi — unga murojaat qiling.')).toBeVisible();

  for (const path of ['/register', '/register/wholesaler', '/register/operator']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: 'Ro‘yxatdan o‘tish yopiq' })).toBeVisible();
    await expect(page.getByLabel('SMS kod', { exact: true })).toHaveCount(0);
  }
  await page.getByRole('button', { name: 'Kirish sahifasiga' }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test('SMS yoqiq (sukut) — SMS kod shakli va ro‘yxat havolalari joyida; paneldan sotuvchi ochilmaydi', async ({ page }) => {
  db.loginMethods.smsLogin = true;
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Kod olish' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ro‘yxatdan o‘tish' })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Kirish usuli rolingizga bog‘liq' })).toContainText('Telefon raqami va SMS kod');
  await page.goto('/register');
  await expect(page.getByRole('heading', { level: 1, name: 'Ro‘yxatdan o‘tish yopiq' })).toHaveCount(0);

  await staffSignIn(page, SUPERADMIN);
  await page.goto('/admin/users/new?role=AFFILIATE');
  const panel = page.getByTestId('staff-new');
  await expect(panel.getByRole('heading', { name: 'Yangi xodim' })).toBeVisible();
  await expect(panel.getByRole('radio', { name: 'Operator' })).toBeChecked();
  await expect(panel.getByRole('radio', { name: 'Sotuvchi' })).toHaveCount(0);
  await page.goto('/admin/users?tab=affiliates');
  await expect(page.getByRole('link', { name: 'Sotuvchi hisobini ochish' })).toHaveCount(0);
});

test('SMS shaklida server «SMS o‘chiq» dedi — parol shakliga o‘tadi, raqam saqlanadi', async ({ page }) => {
  db.loginMethods.smsLogin = true;
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Kod olish' })).toBeVisible();
  // Sozlama sahifa ochilgandan keyin o'chdi.
  db.loginMethods.smsLogin = false;
  await page.getByLabel('Telefon raqami').fill('901234567');
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await expect(page.getByText('SMS kod bilan kirish o‘chirilgan')).toBeVisible();
  await expect(page.getByLabel('Parol')).toBeVisible();
  await expect(page.getByLabel('Telefon raqami')).toHaveValue('90 123 45 67');
  await expect(page.getByRole('button', { name: 'Kod olish' })).toHaveCount(0);
});

test('admin sotuvchi va optovik rolini ko‘rmaydi (faqat superadmin)', async ({ page }) => {
  await staffSignIn(page, ADMIN);
  await page.goto('/admin/users/new?role=AFFILIATE');
  const panel = page.getByTestId('staff-new');
  await expect(panel.getByRole('heading', { name: 'Yangi xodim' })).toBeVisible();
  await expect(panel.getByRole('radio', { name: 'Operator' })).toBeChecked();
  await expect(panel.getByRole('radio', { name: 'Sotuvchi' })).toHaveCount(0);
  await page.goto('/admin/users?tab=affiliates');
  await expect(page.getByRole('link', { name: 'Sotuvchi hisobini ochish' })).toHaveCount(0);
});

test('server hisob ochishni bilmasa (BE-140 gacha, `POST /admin/users` 404) — «Hisob ochilmadi», parol yo‘q', async ({ page }) => {
  await staffSignIn(page, SUPERADMIN);
  await page.route('**/api/v1/admin/users', (route) => (route.request().method() === 'POST'
    ? route.fulfill({ status: 404, json: { statusCode: 404, errorCode: 'NOT_FOUND', requestId: 'e2e-0001', message: 'Cannot POST /api/v1/admin/users' } })
    : route.fallback()));
  await page.goto('/admin/users/new?role=AFFILIATE');
  const form = page.getByTestId('staff-new');
  await form.getByLabel('Ism').fill('Dilshod');
  await form.getByLabel('Familiya').fill('Rahimov');
  await form.getByLabel('Telefon raqami').fill(SELLER_PHONE);
  await form.getByRole('button', { name: 'Hisobni ochish' }).click();
  await expect(form.getByTestId('account-unsupported')).toContainText('Server sotuvchi va optovik hisobini paneldan ochishni hali qo‘llamaydi.');
  await expect(page.getByTestId('staff-temp-password')).toHaveCount(0);
  expect(findMockUser(SELLER_PHONE)).toBeNull();
});

test('band raqam (409 PHONE_ALREADY_REGISTERED) — telefon maydonida izoh, parol yo‘q', async ({ page }) => {
  await staffSignIn(page, SUPERADMIN);
  await page.goto('/admin/users/new?role=AFFILIATE');
  const form = page.getByTestId('staff-new');
  await form.getByLabel('Ism').fill('Ali');
  await form.getByLabel('Familiya').fill('Valiyev');
  await form.getByLabel('Telefon raqami').fill('900000001');
  await form.getByRole('button', { name: 'Hisobni ochish' }).click();
  await expect(form.getByText('Bu raqam bilan hisob bor. Parol kerak bo‘lsa — foydalanuvchi kartasida «Parolni tiklash».')).toBeVisible();
  await expect(page.getByTestId('staff-temp-password')).toHaveCount(0);
});
