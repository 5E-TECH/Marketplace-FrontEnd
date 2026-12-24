import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { findMockUser } from '../../src/mocks/fixtures/users';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { reserveMockPasswordAttempt } from '../../src/mocks/passwordLogin';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-107 davomi (backend #238, d5366df): parol faqat hozirgi parol bilan almashadi. «Mening profilim» parolni endi
 * `PATCH /auth/profile` bilan yubormaydi (hamma rolga 400) — «Kirish va xavfsizlik» → «Parolni almashtirish» oynasi,
 * `POST /auth/password/change {currentPassword, newPassword}`: boshqa qurilmalar chiqadi, shu qurilma ishlayveradi. Xodim —
 * ikkala rejimda; sotuvchi, optovik va YaTT operator — faqat SMS kod o'chiq rejimda (mock `db.loginMethods.smsLogin`).
 * Kirish raqamini sotuvchi va YaTT operator profilda almashtira olmaydi (backend #237 — 409/403).
 */
test.use({ viewport: { width: 1440, height: 1000 } });

const ADMIN = '900000007';
const STAFF_OPERATOR = '900000003';
const SELLER = '900000001';
const WHOLESALER = '900000002';
const YATT = '900005701';
const NEW_PASSWORD = 'YangiParol2026';
const CHANGED = 'Parol almashtirildi. Boshqa qurilmalardagi sessiyalar yopildi.';
const PHONE_LOCKED = 'Kirish raqamini hozircha bu yerda almashtirib bo‘lmaydi — administratorga murojaat qiling.';

test.beforeEach(async ({ context }) => {
  // Kirish, profil, oyna va ikkinchi brauzer — odatdagi 30 s yetmaydi.
  test.setTimeout(90_000);
  await installMockApi(context);
  db.loginMethods.smsLogin = true;
});

/** Xodim: «Platforma xodimi» — telefon va parol (mock: istalgan parol, `xato` — noto'g'ri). */
async function staffSignIn(page: Page, phone: string, password = 'Secure123') {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill(password);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
}

/** Sotuvchi va optovik, SMS o'chiq rejim: «Sotuvchi, optovik» (sukut) — telefon va parol. */
async function passwordSignIn(page: Page, phone: string, password = 'Secure123') {
  await page.goto('/login');
  await expect(page.getByRole('radio', { name: 'Sotuvchi, optovik' })).toHaveAttribute('aria-checked', 'true');
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill(password);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
}

/** Sotuvchi, SMS yoqiq rejim: telefon va SMS kod. */
async function smsSignIn(page: Page, phone: string) {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
}

async function openDialog(page: Page, scope: Locator): Promise<Locator> {
  await scope.getByRole('button', { name: 'Parolni almashtirish' }).click();
  const dialog = page.getByTestId('profile-change-password');
  await expect(dialog.getByRole('heading', { name: 'Parolni almashtirish' })).toBeVisible();
  return dialog;
}

async function fillDialog(dialog: Locator, current: string, next: string, confirm = next) {
  await dialog.getByLabel('Hozirgi parol').fill(current);
  await dialog.getByLabel('Yangi parol', { exact: true }).fill(next);
  await dialog.getByLabel('Yangi parolni tasdiqlang').fill(confirm);
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
}

async function newBrowser(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await installMockApi(context, { reset: false });
  return context.newPage();
}

const sellerSecurity = (page: Page) => page.getByRole('region', { name: 'Kirish va xavfsizlik' });

test('xodim (admin) parolni oynada almashtiradi — shu qurilmada qoladi, boshqa qurilma chiqadi, yangi parol bilan kiradi', async ({ page, browser }) => {
  // Ikkinchi qurilma — almashtirishdan oldin kirgan.
  const other = await newBrowser(browser);
  await staffSignIn(other, ADMIN);
  await expect(other).toHaveURL(/\/admin/);

  await staffSignIn(page, ADMIN);
  await expect(page).toHaveURL(/\/admin/);
  await page.goto('/admin/profile');
  await expect(page.getByRole('heading', { name: 'Mening profilim' })).toBeVisible();

  // Tahrir oynasida parol maydonlari yo'q, telefon — xodimda avvalgidek tahrirlanadi.
  await page.getByRole('button', { name: 'Tahrirlash' }).click();
  const edit = page.getByRole('dialog', { name: 'Profilni tahrirlash' });
  await expect(edit.getByLabel(/parol/i)).toHaveCount(0);
  await expect(edit.getByLabel('Telefon')).toBeEditable();
  await edit.getByRole('button', { name: 'Bekor' }).click();

  const dialog = await openDialog(page, page.getByTestId('profile-security'));
  await expect(dialog).toContainText('Parol saqlangach boshqa qurilmalardagi sessiyalar yopiladi, shu qurilmada ishlashda davom etasiz.');
  const change = page.waitForRequest((request) => request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/auth/password/change');
  await fillDialog(dialog, 'Secure123', NEW_PASSWORD);
  expect((await change).postDataJSON()).toEqual({ currentPassword: 'Secure123', newPassword: NEW_PASSWORD });
  await expect(page.getByText(CHANGED)).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/admin\/profile$/);
  expect(findMockUser(ADMIN)?.password).toBe(NEW_PASSWORD);
  expect(db.userAudit[0]).toMatchObject({ action: 'user.password.change', entityId: 'U-0007' });

  // Shu qurilma: sahifa yangilansa ham sessiya davom etadi (yangi token va cookie).
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Mening profilim' })).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/profile$/);

  // Boshqa qurilma: sessiya yopildi («Sessiya tugadi» yoki kirish sahifasi).
  await other.reload();
  await expect(other.getByTestId('session-expired').or(other.locator('#login-title'))).toBeVisible({ timeout: 20_000 });
  await other.context().close();

  // Yangi qurilma: eski parol endi ishlamaydi, yangisi bilan kiradi.
  const fresh = await newBrowser(browser);
  await staffSignIn(fresh, ADMIN);
  await expect(fresh.getByText('Telefon raqami yoki parol noto‘g‘ri. Tekshirib, qayta kiriting.')).toBeVisible();
  await staffSignIn(fresh, ADMIN, NEW_PASSWORD);
  await expect(fresh).toHaveURL(/\/admin/);
  await fresh.context().close();
});

test('hozirgi parol noto‘g‘ri — maydon xatosi; yangi parol qisqa yoki hozirgisi bilan bir xil — oynada xato, so‘rov yo‘q', async ({ page }) => {
  await staffSignIn(page, STAFF_OPERATOR);
  await expect(page).toHaveURL(/\/operator/);
  await page.goto('/profile');
  const dialog = await openDialog(page, page.getByTestId('profile-security'));

  // Bo'sh — hamma maydon so'raladi.
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(dialog.getByText('Hozirgi parolni kiriting')).toBeVisible();
  await expect(dialog.getByText('Yangi parolni kiriting')).toHaveCount(2);

  let requests = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/v1/auth/password/change') requests += 1;
  });
  await fillDialog(dialog, 'Secure123', 'qisqa');
  await expect(dialog.getByText('Parol kamida 8 belgi bo‘lsin')).toBeVisible();
  await fillDialog(dialog, NEW_PASSWORD, NEW_PASSWORD);
  await expect(dialog.getByText('Yangi parol hozirgisidan boshqa bo‘lsin')).toBeVisible();
  await fillDialog(dialog, 'Secure123', NEW_PASSWORD, 'BoshqaParol2026');
  await expect(dialog.getByText('Parollar bir xil emas')).toBeVisible();
  expect(requests).toBe(0);

  // Server: hozirgi parol noto'g'ri (400 `details[currentPassword]`) — maydonda, oyna ochiq.
  await fillDialog(dialog, 'xato', NEW_PASSWORD);
  await expect(dialog.getByText('Hozirgi parol noto‘g‘ri')).toBeVisible();
  await expect(dialog).toBeVisible();
  expect(findMockUser(STAFF_OPERATOR)?.password).toBeUndefined();

  // «Bekor qilish» — oyna yopiladi, parol o'zgarmaydi.
  await dialog.getByRole('button', { name: 'Bekor qilish' }).click();
  await expect(dialog).toBeHidden();
});

test('10 marta xato → 429: oynada kutish vaqti (SMS o‘chiq rejimda ham xodimga ochiq)', async ({ page }) => {
  db.loginMethods.smsLogin = false;
  await staffSignIn(page, ADMIN);
  await expect(page).toHaveURL(/\/admin/);
  // Foydalanuvchi bo'yicha 10 xato urinish (backend: `otp_state` da ID bo'yicha).
  for (let index = 0; index < 10; index += 1) reserveMockPasswordAttempt('U-0007', 'CHANGE');
  await page.goto('/admin/profile');
  const dialog = await openDialog(page, page.getByTestId('profile-security'));
  await fillDialog(dialog, 'Secure123', NEW_PASSWORD);
  await expect(dialog.getByText('Ko‘p marta noto‘g‘ri parol kiritildi. 15 daqiqadan keyin qayta urinib ko‘ring.')).toBeVisible();
  await expect(dialog).toBeVisible();
  expect(findMockUser(ADMIN)?.password).toBeUndefined();
});

test('sotuvchi, SMS yoqiq: «Parolni almashtirish» yo‘q, kirish — SMS kod; raqam faqat ko‘rsatiladi', async ({ page }) => {
  await smsSignIn(page, SELLER);
  await expect(page).toHaveURL(/\/affiliate/);
  await page.goto('/profile');
  const security = sellerSecurity(page);
  await expect(security).toContainText('Telefon raqami va SMS kod');
  await expect(security.getByRole('button', { name: 'Parolni almashtirish' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Parolni almashtirish' })).toHaveCount(0);
  // Raqam tahrirlanmaydi: «Tahrirlash» oynasida faqat ism va familiya, qatorda — izoh.
  const personal = page.getByRole('region', { name: 'Shaxsiy ma’lumot' });
  await expect(personal).toContainText(PHONE_LOCKED);
  await personal.getByRole('button', { name: 'Tahrirlash' }).click();
  const edit = page.getByRole('dialog');
  await expect(edit.getByLabel('Ism')).toBeVisible();
  await expect(edit.getByLabel(/Telefon/)).toHaveCount(0);
});

test('sotuvchi, SMS o‘chiq: «Parolni almashtirish» bor va ishlaydi — sessiya davom etadi, yangi parol bilan kiradi', async ({ page, browser }) => {
  db.loginMethods.smsLogin = false;
  await passwordSignIn(page, SELLER);
  await expect(page).toHaveURL(/\/affiliate/);
  await page.goto('/profile');
  const security = sellerSecurity(page);
  await expect(security).toContainText('Telefon raqami va parol');
  await expect(security).toContainText('Tizimga +998 90 000 00 01 raqami va parol bilan kirasiz.');
  await expect(page.getByRole('region', { name: 'Shaxsiy ma’lumot' })).toContainText(`Shu raqam va parol bilan kirasiz. ${PHONE_LOCKED}`);

  const dialog = await openDialog(page, security);
  await fillDialog(dialog, 'Secure123', NEW_PASSWORD);
  await expect(page.getByText(CHANGED)).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/profile$/);
  expect(findMockUser(SELLER)?.password).toBe(NEW_PASSWORD);
  await page.reload();
  await expect(sellerSecurity(page)).toBeVisible();

  const other = await newBrowser(browser);
  await passwordSignIn(other, SELLER, 'Secure123');
  await expect(other.getByText('Telefon raqami yoki parol noto‘g‘ri. Tekshirib, qayta kiriting.')).toBeVisible();
  await passwordSignIn(other, SELLER, NEW_PASSWORD);
  await expect(other).toHaveURL(/\/affiliate/);
  await other.context().close();
});

test('optovik, SMS o‘chiq: «Kabinetga kirish» da parol qatori va almashtirish; SMS yoqiq — qator yo‘q', async ({ page }) => {
  db.loginMethods.smsLogin = false;
  await passwordSignIn(page, WHOLESALER);
  await expect(page).toHaveURL(/\/wholesaler/);
  await page.goto('/wholesaler/profile');
  const access = page.getByTestId('profile-access');
  await expect(access).toContainText('Telefon raqami va parol bilan');
  const dialog = await openDialog(page, access);
  await fillDialog(dialog, 'Secure123', NEW_PASSWORD);
  await expect(page.getByText(CHANGED)).toBeVisible();
  await expect(dialog).toBeHidden();
  expect(findMockUser(WHOLESALER)?.password).toBe(NEW_PASSWORD);

  // Rejim yoqildi: parol ishlatilmaydi — qator yo'q, kirish SMS kod bilan.
  db.loginMethods.smsLogin = true;
  await page.reload();
  await expect(page.getByTestId('profile-access')).toContainText('SMS kod bilan, parolsiz');
  await expect(page.getByTestId('profile-access').getByRole('button', { name: 'Parolni almashtirish' })).toHaveCount(0);
});

test('YaTT operator: raqam faqat ko‘rsatiladi; parol — SMS o‘chiq rejimda bor, yoqiqda yo‘q', async ({ page }) => {
  db.loginMethods.smsLogin = false;
  await staffSignIn(page, YATT);
  await expect(page).toHaveURL(/\/operator/);
  await page.goto('/profile');
  await expect(page.getByTestId('profile-security').getByRole('button', { name: 'Parolni almashtirish' })).toBeVisible();
  await page.getByRole('button', { name: 'Tahrirlash' }).click();
  const edit = page.getByRole('dialog', { name: 'Profilni tahrirlash' });
  await expect(edit.getByLabel('Telefon')).not.toBeEditable();
  await expect(edit).toContainText(PHONE_LOCKED);
  await edit.getByRole('button', { name: 'Bekor' }).click();

  db.loginMethods.smsLogin = true;
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Mening profilim' })).toBeVisible();
  await expect(page.getByTestId('profile-security')).toHaveCount(0);
});

test('server raqamni almashtirmasa (409 SMS_LOGIN_DISABLED) — telefon maydonida tushunarli matn', async ({ page }) => {
  // Haqiqiy backend YaTT operatorni `/auth/me` da boshqacha belgilaydi (BE-80 `employment`) — frontend uni xodim deb ko'rsa ham.
  await staffSignIn(page, STAFF_OPERATOR);
  await expect(page).toHaveURL(/\/operator/);
  await page.goto('/profile');
  await page.route('**/api/v1/auth/profile', (route) => (route.request().method() === 'PATCH'
    ? route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ statusCode: 409, errorCode: 'SMS_LOGIN_DISABLED', message: 'SMS kod vaqtincha o‘chiq — kirish raqami hozircha almashtirilmaydi, administratorga murojaat qiling' }) })
    : route.fallback()));
  await page.getByRole('button', { name: 'Tahrirlash' }).click();
  const edit = page.getByRole('dialog', { name: 'Profilni tahrirlash' });
  await edit.getByLabel('Telefon').fill('+998977001099');
  await edit.getByRole('button', { name: 'Saqlash' }).click();
  await expect(edit.getByText(PHONE_LOCKED)).toBeVisible();
  await expect(edit).toBeVisible();
});
