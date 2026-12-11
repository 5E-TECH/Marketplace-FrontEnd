import { expect, test, type Locator } from '@playwright/test';
import {
  ACCESS_TOKEN_KEY,
  TEST_ACCESS_TOKEN,
  authenticatedUser,
  installAuthenticatedSession,
  mockNotifications,
  openStaffLogin,
} from './support/auth';
import { installMockApi } from './support/mockApi';

test('login sahifasi (umumiy-kirish): sukut — sotuvchi SMS kodi, «Platforma xodimi» — parol', async ({ page }) => {
  await page.goto('/login');

  await expect(page.getByRole('heading', { level: 1, name: 'Tizimga kirish' })).toBeVisible();
  const who = page.getByRole('radiogroup', { name: 'Kim sifatida kirasiz' });
  await expect(who.getByRole('radio', { name: 'Sotuvchi, optovik' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByLabel('Telefon raqami')).toBeVisible();
  await expect(page.getByText('+998', { exact: true })).toBeVisible();
  await expect(page.getByText('Shu raqamga 6 xonali SMS kod yuboramiz.')).toBeVisible();
  await expect(page.getByLabel('Parol')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Kod olish' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ro‘yxatdan o‘tish' })).toHaveAttribute('href', '/register');

  const methods = page.getByRole('complementary', { name: 'Kirish usuli rolingizga bog‘liq' });
  await expect(methods.locator('dt')).toHaveText(['Sotuvchi, optovik', 'Operator, nazoratchi, omborchi', 'Admin, superadmin, moliya']);
  // Sotuvchi formasi ochiq — 1-qator faol.
  await expect(methods.locator('[aria-current="true"] dt')).toHaveText(['Sotuvchi, optovik']);

  await openStaffLogin(page);
  await expect(who.getByRole('radio', { name: 'Platforma xodimi' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByLabel('Parol')).toBeVisible();
  await expect(page.getByText('Hisob va parolni admin ochib beradi. Admin, superadmin va moliya keyingi qadamda ilovadagi kodni kiritadi.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Kod olish' })).toHaveCount(0);
  // Xodim formasi ochiq — 2- va 3-qator faol.
  await expect(methods.locator('[aria-current="true"] dt')).toHaveText(['Operator, nazoratchi, omborchi', 'Admin, superadmin, moliya']);
  expect((await page.getByRole('button', { name: 'Kirish', exact: true }).boundingBox())?.height).toBe(52);

  // Strelka bilan qaytadi (radio guruh).
  await who.getByRole('radio', { name: 'Platforma xodimi' }).press('ArrowLeft');
  await expect(who.getByRole('radio', { name: 'Sotuvchi, optovik' })).toBeFocused();
  await expect(page.getByLabel('Parol')).toHaveCount(0);
});

test('login pastida ikki qator: «Ro‘yxatdan o‘tish» va «Optovik arizasi» (/register/wholesaler); izoh → «Kod olish» 20 px', async ({ page, context }) => {
  await installMockApi(context);
  await page.goto('/login');

  // umumiy-kirish: izoh bir qator, tugmagacha forma oralig'i 20 px; sarlavha → yorliq 116, tugma 400 × 52.
  const box = async (locator: Locator) => {
    const rect = await locator.boundingBox();
    if (!rect) throw new Error('element ko‘rinmadi');
    return rect;
  };
  const title = await box(page.getByRole('heading', { level: 1, name: 'Tizimga kirish' }));
  const label = await box(page.getByText('Telefon raqami', { exact: true }));
  const hint = await box(page.getByText('Shu raqamga 6 xonali SMS kod yuboramiz.'));
  const submit = await box(page.getByRole('button', { name: 'Kod olish' }));
  expect(Math.round(label.y - title.y)).toBe(116);
  expect(Math.round(submit.y - (hint.y + hint.height))).toBe(20);
  expect([Math.round(submit.width), Math.round(submit.height)]).toEqual([400, 52]);

  await expect(page.getByText('Hali sotuvchi emasmisiz?')).toBeVisible();
  await expect(page.getByText('Optovik kompaniyasimisiz?')).toBeVisible();
  const apply = page.getByRole('link', { name: 'Optovik arizasi' });
  await expect(apply).toHaveAttribute('href', '/register/wholesaler');

  // Xato holatida ham: xato, izoh, keyin 20 px dan so'ng tugma. antd xatoni animatsiya bilan ochadi — oraliq
  // barqarorlashguncha kutiladi (CI da animatsiya o'rtasida 23 px o'lchangan).
  await page.getByLabel('Telefon raqami').fill('90123');
  await page.getByRole('button', { name: 'Kod olish' }).click();
  const hintText = page.getByText('Shu raqamga 6 xonali SMS kod yuboramiz.');
  await expect.poll(async () => {
    const hintAfter = await box(hintText);
    const submitAfter = await box(page.getByRole('button', { name: 'Kod olish' }));
    return Math.round(submitAfter.y - (hintAfter.y + hintAfter.height));
  }).toBe(20);
  const error = await box(page.getByText('Raqamni to‘liq kiriting: 9 ta raqam, masalan 90 123 45 67'));
  expect((await box(hintText)).y).toBeGreaterThan(error.y + error.height - 1);

  await apply.click();
  await expect(page).toHaveURL(/\/register\/wholesaler$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Optovik sifatida ro‘yxatdan o‘tish' })).toBeVisible();
});

test('xodim: «Parolni unutdingizmi?» parol qatorida — bosilsa parol ostida izoh, qayta bosilsa yopiladi', async ({ page }) => {
  await page.goto('/login');
  await openStaffLogin(page);
  const forgot = page.getByRole('button', { name: 'Parolni unutdingizmi?' });
  const notice = page.getByRole('status').filter({ hasText: 'Xodim parolini admin yoki nazoratchingiz yangilab beradi — ularga murojaat qiling.' });
  await expect(forgot).toHaveAttribute('aria-expanded', 'false');
  await expect(notice).toHaveCount(0);

  // Yorliq qatori: «Parol» chapda, tugma o'ngda — forma o'ng chekkasida.
  const label = await page.getByText('Parol', { exact: true }).boundingBox();
  const button = await forgot.boundingBox();
  const submit = await page.getByRole('button', { name: 'Kirish', exact: true }).boundingBox();
  if (!label || !button || !submit) throw new Error('element ko‘rinmadi');
  expect(Math.abs(button.y - label.y)).toBeLessThanOrEqual(1);
  expect(Math.round(button.x + button.width)).toBe(Math.round(submit.x + submit.width));

  await forgot.click();
  await expect(forgot).toHaveAttribute('aria-expanded', 'true');
  await expect(forgot).toBeFocused();
  await expect(notice).toBeVisible();
  await expect(notice).toContainText('Parolni unutdingizmi?');
  await expect(forgot).toHaveAttribute('aria-controls', (await notice.getAttribute('id')) ?? '');
  // Izoh parol maydoni ostida, «Kirish» dan oldin.
  const password = await page.getByLabel('Parol').boundingBox();
  const noticeBox = await notice.boundingBox();
  if (!password || !noticeBox) throw new Error('element ko‘rinmadi');
  expect(noticeBox.y).toBeGreaterThan(password.y + password.height);
  expect(noticeBox.y + noticeBox.height).toBeLessThan((await page.getByRole('button', { name: 'Kirish', exact: true }).boundingBox())?.y ?? 0);

  await forgot.click();
  await expect(notice).toHaveCount(0);
  await expect(forgot).toHaveAttribute('aria-expanded', 'false');

  // Klaviatura: Enter ham ochadi; maydonlarga yozish izohni yopmaydi.
  await forgot.press('Enter');
  await expect(notice).toBeVisible();
  await page.getByLabel('Parol').fill('Secure123');
  await expect(notice).toBeVisible();
});

test('login telefonda: navy sarlavha, forma, ostida usullar, gorizontal scroll yo‘q', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Til: o‘zbekcha' })).toHaveText('UZ');
  await expect(page.getByRole('complementary', { name: 'Kirish usuli rolingizga bog‘liq' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // Pastki havolalar (umumiy-kirish.mobil): har biri 44 px bosish joyi, qatorlar orasi 0.
  const register = await page.getByRole('link', { name: 'Ro‘yxatdan o‘tish' }).boundingBox();
  const apply = await page.getByRole('link', { name: 'Optovik arizasi' }).boundingBox();
  if (!register || !apply) throw new Error('havola ko‘rinmadi');
  expect([Math.round(register.height), Math.round(apply.height)]).toEqual([44, 44]);
  expect(Math.round(apply.y - register.y)).toBe(44);
});

test('FE-01 TC3: noma’lum rol (eski BUYER) bilan login → menyusiz karkas va sabab, oq ekran emas', async ({ page }) => {
  await mockNotifications(page);
  await page.route('**/api/v1/auth/login', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ accessToken: TEST_ACCESS_TOKEN }),
  }));
  await page.route('**/api/v1/auth/me', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ data: { ...authenticatedUser, role: 'BUYER' } }),
  }));

  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill('901234567');
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();

  await expect(page.getByTestId('unknown-role')).toContainText('Akkauntingizga ish joyi biriktirilmagan');
  await expect(page.getByRole('heading', { level: 1, name: 'Ish joyi topilmadi' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Asosiy menyu' }).getByRole('link')).toHaveCount(0);
  // Parol to'g'ri — sessiya ochiq, admin rolni to'g'rilagach «Qayta tekshirish» yetarli.
  expect(await page.evaluate((key) => sessionStorage.getItem(key), ACCESS_TOKEN_KEY)).toBe(TEST_ACCESS_TOKEN);
});

test('/register — ochiq sahifa (FE-04); kirgan foydalanuvchi o‘z bosh sahifasiga qaytadi', async ({ page }) => {
  await page.goto('/register');
  await expect(page.getByRole('heading', { level: 1, name: 'Ro‘yxatdan o‘tish' })).toBeVisible();
  await expect(page).toHaveTitle(/ro‘yxatdan o‘tish/);

  await installAuthenticatedSession(page);
  await page.goto('/register');
  await expect(page).toHaveURL(/\/affiliate$/);
});

for (const path of ['/register/account', '/forgot-password', '/reset-password', '/verify-phone']) {
  test(`${path} kabinetda mavjud emas: kirmagan login’ga, kirgan 404 ga tushadi`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Tizimga kirish' })).toBeVisible();

    await installAuthenticatedSession(page);
    await page.goto(path);
    await expect(page.getByTestId('not-found-page')).toBeVisible();
  });
}

test('sotuvchi (AFFILIATE) login token oladi, saqlaydi va o‘z bosh sahifasiga yo‘naltiradi', async ({
  page,
}) => {
  await mockNotifications(page);
  await page.route('**/api/v1/auth/login', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ accessToken: TEST_ACCESS_TOKEN }),
    });
  });
  await page.route('**/api/v1/auth/me', async (route) => {
    expect(route.request().headers().authorization).toBe(
      `Bearer ${TEST_ACCESS_TOKEN}`,
    );
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: authenticatedUser }),
    });
  });

  await page.goto('/login');
  await openStaffLogin(page);
  const phoneInput = page.getByLabel('Telefon raqami');
  const passwordInput = page.getByLabel('Parol');
  await phoneInput.fill('901234567');
  await passwordInput.fill('Secure123');
  const phoneHeight = await phoneInput.locator('..').evaluate(
    (element) => element.getBoundingClientRect().height,
  );
  const passwordHeight = await passwordInput.locator('..').evaluate(
    (element) => element.getBoundingClientRect().height,
  );
  expect(passwordHeight).toBe(phoneHeight);
  await page.locator('[title="Parolni ko‘rsatish"]').click();
  await expect(passwordInput).toHaveAttribute('type', 'text');
  await page.locator('[title="Parolni yashirish"]').click();
  await expect(passwordInput).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();

  await expect(page).toHaveURL(/\/affiliate$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Bosh sahifa' }),
  ).toBeVisible();
  expect(
    await page.evaluate((key) => sessionStorage.getItem(key), ACCESS_TOKEN_KEY),
  ).toBe(TEST_ACCESS_TOKEN);
});

test('noto‘g‘ri parol server xatosini ko‘rsatadi va token saqlamaydi', async ({
  page,
}) => {
  await page.route('**/api/v1/auth/login', async (route) => {
    await route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'Invalid credentials' }),
    });
  });

  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill('901234567');
  await page.getByLabel('Parol').fill('Wrong123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();

  await expect(page.getByText('Telefon raqami yoki parol noto‘g‘ri. Tekshirib, qayta kiriting.')).toBeVisible();
  await expect(page.getByLabel('Parol')).toHaveAttribute('aria-invalid', 'true');
  await expect(page).toHaveURL(/\/login$/);
  expect(
    await page.evaluate((key) => sessionStorage.getItem(key), ACCESS_TOKEN_KEY),
  ).toBeNull();
});

test('login formasi bo‘sh va noto‘g‘ri qiymatlarni serverga yubormaydi', async ({ page }) => {
  let loginRequests = 0;
  await page.route('**/api/v1/auth/login', (route) => { loginRequests++; return route.abort(); });
  await page.goto('/login');
  await openStaffLogin(page);
  const phone = page.getByLabel('Telefon raqami');
  const password = page.getByLabel('Parol');
  const submit = page.getByRole('button', { name: 'Kirish', exact: true });

  await submit.click();
  await expect(page.getByText('Telefon raqamini kiriting')).toBeVisible();
  await expect(page.getByText('Parolni kiriting')).toBeVisible();

  // Harf va belgilar tashlanadi, 9 raqamdan ortig'i kesiladi; raqam 2-3-2-2 guruhlanadi (komponentlar-E §19).
  await phone.fill('90-abc 12');
  await expect(phone).toHaveValue('90 12');
  await phone.fill('9012345678901');
  await expect(phone).toHaveValue('90 123 45 67');
  // Joylangan to'liq raqamda 998 prefiksi tashlanadi.
  await phone.fill('+998 90 123 45 67');
  await expect(phone).toHaveValue('90 123 45 67');
  await phone.fill('998931112233');
  await expect(phone).toHaveValue('93 111 22 33');

  await phone.fill('90123456');
  await password.fill('x'.repeat(300));
  await expect(password).toHaveValue('x'.repeat(128));
  await submit.click();
  await expect(page.getByText('9 xonali telefon raqamini kiriting')).toBeVisible();
  expect(loginRequests).toBe(0);
});

for (const [status, title] of [[429, 'Urinishlar juda ko‘p'], [500, 'Tizim javob bermadi']] as const) {
  test(`login ${status} → «${title}» bloki, raqam saqlanadi`, async ({ page }) => {
    await page.route('**/api/v1/auth/login', (route) => route.fulfill({ status, json: { statusCode: status, message: 'x' } }));
    await page.goto('/login');
    await openStaffLogin(page);
    await page.getByLabel('Telefon raqami').fill('901234567');
    await page.getByLabel('Parol').fill('Secure123');
    await page.getByRole('button', { name: 'Kirish', exact: true }).click();

    await expect(page.getByRole('alert')).toContainText(title);
    await expect(page.getByLabel('Telefon raqami')).toHaveValue('90 123 45 67');
    // Maydon o'zgarsa blok yo'qoladi.
    await page.getByLabel('Parol').fill('Secure1234');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
}
