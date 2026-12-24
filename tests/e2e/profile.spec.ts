import { expect, test, type Page } from '@playwright/test';
import { authenticatedUser, installAuthenticatedSession, roleUsers, TEST_ACCESS_TOKEN } from './support/auth';
import { collectUnconnectedFormWarnings } from './support/console';

/** Umumiy profil (telefon; parol — alohida oyna, backend #238) — xodimlar uchun; sotuvchida `/profile` — sotuvchi-profil (FE-04). */
const staffUser = roleUsers.OPERATOR_LEAD;

async function mockProfileUpdate(page: Page) {
  let requestBody: Record<string, unknown> | undefined;
  let authorization = '';
  await page.route('**/api/v1/auth/profile', async (route) => {
    requestBody = route.request().postDataJSON() as Record<string, unknown>;
    authorization = route.request().headers().authorization ?? '';
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: { ...staffUser, ...requestBody, isBlocked: false } }),
    });
  });
  return { body: () => requestBody, authorization: () => authorization };
}

test.beforeEach(async ({ page }) => {
  await installAuthenticatedSession(page, staffUser);
});

// Rol nomi tarjimada ko'rinadi — xom kod («OPERATOR_LEAD») ekranga chiqmaydi (audit N6).
const ROLE_LABELS = {
  WHOLESALER: 'Optovik', OPERATOR_LEAD: 'Operator', SUPERVISOR: 'Nazoratchi', WAREHOUSE: 'Omborchi',
  FINANCE: 'Moliya', ADMIN: 'Admin', SUPERADMIN: 'Superadmin',
} as const;

for (const role of Object.keys(ROLE_LABELS) as (keyof typeof ROLE_LABELS)[]) {
  test(`${role} roli profil sahifasiga kira oladi`, async ({ page }) => {
    await page.route('**/api/v1/auth/me', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: { ...authenticatedUser, role } }),
    }));
    await page.goto('/profile');
    await expect(page.getByRole('heading', { name: 'Mening profilim' })).toBeVisible();
    await expect(page.locator('main header').getByText(ROLE_LABELS[role], { exact: true })).toBeVisible();
    await expect(page.locator('main')).not.toContainText(role);
  });
}

test('profil ma’lumotlarini PATCH /auth/profile orqali yangilaydi', async ({ page }) => {
  const formWarnings = collectUnconnectedFormWarnings(page);
  const api = await mockProfileUpdate(page);
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Tahrirlash' }).click();
  const dialog = page.getByRole('dialog', { name: 'Profilni tahrirlash' });
  await expect(dialog.getByLabel('Ism')).toHaveValue(staffUser.name);
  // `UpdateProfileDto` da email yo'q — backend qo'shmaguncha tahrirlanmaydi, faqat ko'rsatiladi.
  await expect(dialog.getByLabel('Email')).toHaveCount(0);
  await dialog.getByLabel('Ism').fill('Ali Valiyev');
  await dialog.getByRole('button', { name: 'Saqlash' }).click();

  await expect(page.getByText('Profil muvaffaqiyatli yangilandi')).toBeVisible();
  expect(api.body()).toEqual({ name: 'Ali Valiyev' });
  expect(api.authorization()).toBe(`Bearer ${TEST_ACCESS_TOKEN}`);
  await expect(page.getByRole('heading', { name: 'Ali Valiyev' })).toBeVisible();
  expect(formWarnings).toEqual([]);
});

test('bekor qilingan tahrir qayta ochilganda asl qiymatlar ko‘rinadi', async ({ page }) => {
  const formWarnings = collectUnconnectedFormWarnings(page);
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Tahrirlash' }).click();
  const dialog = page.getByRole('dialog', { name: 'Profilni tahrirlash' });
  await dialog.getByLabel('Ism').fill('Saqlanmagan ism');
  await dialog.getByRole('button', { name: 'Bekor' }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: 'Tahrirlash' }).click();
  await expect(page.getByRole('dialog', { name: 'Profilni tahrirlash' }).getByLabel('Ism')).toHaveValue(staffUser.name);
  expect(formWarnings).toEqual([]);
});

test('parolsiz update requestida password yuborilmaydi', async ({ page }) => {
  const api = await mockProfileUpdate(page);
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Tahrirlash' }).click();
  const dialog = page.getByRole('dialog', { name: 'Profilni tahrirlash' });
  await dialog.getByLabel('Telefon').fill('+998991234567');
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(page.getByText('Profil muvaffaqiyatli yangilandi')).toBeVisible();
  expect(api.body()).toEqual({ phone: '+998991234567' });
  expect(api.body()).not.toHaveProperty('password');
});

test('tahrir oynasida parol yo‘q — parol «Kirish va xavfsizlik» → «Parolni almashtirish» oynasida (backend #238)', async ({ page }) => {
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Tahrirlash' }).click();
  const dialog = page.getByRole('dialog', { name: 'Profilni tahrirlash' });
  await expect(dialog.getByLabel('Ism')).toBeVisible();
  await expect(dialog.getByLabel(/parol/i)).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Bekor' }).click();
  await expect(page.getByTestId('profile-security').getByRole('button', { name: 'Parolni almashtirish' })).toBeVisible();
});

test('parol oynasi: takror mos kelmasa — xato, so‘rov yuborilmaydi', async ({ page }) => {
  let requests = 0;
  await page.route('**/api/v1/auth/password/change', async (route) => {
    requests += 1;
    await route.fallback();
  });
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Parolni almashtirish' }).click();
  const dialog = page.getByTestId('profile-change-password');
  await dialog.getByLabel('Hozirgi parol').fill('Secure123');
  await dialog.getByLabel('Yangi parol', { exact: true }).fill('YangiParol2026');
  await dialog.getByLabel('Yangi parolni tasdiqlang').fill('BoshqaParol2026');
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(dialog.getByText('Parollar bir xil emas')).toBeVisible();
  expect(requests).toBe(0);
});

test('parol POST /auth/password/change bilan almashadi — PATCH yo‘q, yangi token, sessiya davom etadi', async ({ page }) => {
  let body: unknown;
  let patches = 0;
  await page.route('**/api/v1/auth/password/change', async (route) => {
    body = route.request().postDataJSON();
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accessToken: 'e2e.access.token.changed' }) });
  });
  await page.route('**/api/v1/auth/profile', async (route) => {
    patches += 1;
    await route.fallback();
  });
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Parolni almashtirish' }).click();
  const dialog = page.getByTestId('profile-change-password');
  await dialog.getByLabel('Hozirgi parol').fill('Secure123');
  await dialog.getByLabel('Yangi parol', { exact: true }).fill('YangiParol2026');
  await dialog.getByLabel('Yangi parolni tasdiqlang').fill('YangiParol2026');
  await dialog.getByRole('button', { name: 'Saqlash' }).click();

  await expect(page.getByText('Parol almashtirildi. Boshqa qurilmalardagi sessiyalar yopildi.')).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/profile$/);
  expect(body).toEqual({ currentPassword: 'Secure123', newPassword: 'YangiParol2026' });
  expect(patches).toBe(0);
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('elchi_access_token'))).toBe('e2e.access.token.changed');
});

test('backend field xatosini mos formada ko‘rsatadi', async ({ page }) => {
  await page.route('**/api/v1/auth/profile', (route) => route.fulfill({
    status: 400,
    contentType: 'application/json',
    body: JSON.stringify({
      message: ['phone already exists'],
      errorCode: 'VALIDATION_ERROR',
      details: [{ field: 'phone', error: 'Bu telefon raqami allaqachon ishlatilgan' }],
    }),
  }));
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Tahrirlash' }).click();
  const dialog = page.getByRole('dialog', { name: 'Profilni tahrirlash' });
  await dialog.getByLabel('Telefon').fill('+998991234567');
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(dialog.getByText('Bu telefon raqami allaqachon ishlatilgan')).toBeVisible();
});

test('sotuvchi (AFFILIATE) /profile da sotuvchi profilini ko‘radi: ism, JShShIR holati, oferta', async ({ page }) => {
  await page.route('**/api/v1/auth/me', (route) => route.fulfill({ json: { data: authenticatedUser } }));
  await page.route('**/api/v1/auth/sessions', (route) => route.fulfill({ json: { data: [] } }));
  await page.route('**/api/v1/affiliate/profile', (route) => route.fulfill({
    json: {
      data: {
        id: 'seller-e2e', firstName: '', lastName: '', phone: '+998901234567', registeredAt: '2026-11-18T04:12:00.000Z', lastLoginAt: null,
        agreements: [
          { type: 'affiliate-offer', version: '1.0', acceptedAt: '2026-11-18T04:12:00.000Z', current: true },
          { type: 'personal-data-consent', version: '1.0', acceptedAt: '2026-11-18T04:12:00.000Z', current: true },
        ],
        selfEmployed: { status: 'NOT_SUBMITTED', pinflLast4: null, activity: null, submittedAt: null, checkedAt: null, reason: null, comment: null, documentName: null },
        card: null,
      },
    },
  }));
  await page.goto('/profile');

  await expect(page.getByRole('heading', { level: 1, name: 'Profil' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Pul yechishga tayyorlik' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Pul yechishga tayyorlik' }).getByRole('listitem')).toHaveCount(4);
  await expect(page.getByText('Oferta — bajarildi')).toBeVisible();
  await expect(page.getByText('JShShIR — qilinmagan')).toBeVisible();
  await expect(page.getByText('1.0-versiya · qabul qilingan 18.11.2026, 09:12')).toBeVisible();
  // Ism hali kiritilmagan — sarlavhada telefon raqami.
  await expect(page.getByText('+998 90 123 45 67').first()).toBeVisible();
});
