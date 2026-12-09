import { expect, test, type Page } from '@playwright/test';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-21 — «Rad etildi» lidni qayta ochish (admin-lid-karta; BE-35 `POST /admin/leads/{id}/reopen`): kartadagi TC4–TC6 va
 * mezon «“Rad etildi” lidni faqat admin va faqat sabab bilan qayta ochadi». Mock: L-1270 — bugun rad etilgan
 * (3 kun ichida), L-1019 — 4 kun oldin. Admin — Nodira K. (900000007), nazoratchi — Rustam Q. (900000004).
 */
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  await installMockApi(context);
});

async function signIn(page: Page, phone: string, home: RegExp) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(home);
}

const card = (page: Page) => page.getByTestId('lead-card');
const now = (page: Page) => page.getByTestId('lead-now');
const toast = (page: Page) => page.locator('.ant-notification-notice').last();
const REASON = 'Mijoz qayta qo‘ng‘iroq qilib, buyurtma bermoqchi';

async function openCard(page: Page, id: string, base: string) {
  await page.goto(`${base}/${id}`);
  await expect(card(page)).toBeVisible();
}

test('TC4: admin «Rad etildi» lidni sabab bilan qayta ochdi → «Rad etildi» dan chiqdi, tarixda kim, qachon va sabab', async ({ page }) => {
  await signIn(page, '900000007', /\/admin\//);
  await openCard(page, 'L-1270', '/admin/leads');
  await expect(now(page)).toContainText('Rad etdi — 3 kun ichida faqat admin qayta ochadi');

  const requests: Array<{ reason?: string }> = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/admin/leads/L-1270/reopen')) requests.push(request.postDataJSON() as { reason?: string });
  });
  await now(page).getByRole('button', { name: 'Qayta ochish' }).click();
  const dialog = page.getByTestId('reopen-dialog');
  await dialog.getByLabel(/Sabab/).fill(REASON);
  await dialog.getByRole('button', { name: 'Qayta ochish' }).click();

  await expect(toast(page)).toContainText('L-1270 qayta ochildi');
  expect(requests).toEqual([{ reason: REASON }]);
  await expect(now(page)).not.toContainText('Rad etdi — 3 kun ichida faqat admin qayta ochadi');
  await expect(now(page)).toContainText(/Qayta ochilgan · \d\d:\d\d/);
  const entry = card(page).locator('li').filter({ hasText: 'Qayta ochildi' });
  await expect(entry).toContainText('Nodira K.');
  await expect(entry).toContainText(REASON);
  await expect(entry).toContainText(/\d\d:\d\d/);
});

test('TC5: sababsiz qayta ochish → tugma yopiq, so‘rov ketmaydi; sabab yozilsa ochiladi', async ({ page }) => {
  await signIn(page, '900000007', /\/admin\//);
  await openCard(page, 'L-1270', '/admin/leads');
  let sent = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/reopen')) sent += 1;
  });

  await now(page).getByRole('button', { name: 'Qayta ochish' }).click();
  const dialog = page.getByTestId('reopen-dialog');
  const submit = dialog.getByRole('button', { name: 'Qayta ochish' });
  await submit.click();
  await expect(dialog.getByText('Sababni yozing — lid tarixiga yoziladi')).toBeVisible();
  await expect(submit).toBeDisabled();
  // Faqat bo'sh joy — sabab hisoblanmaydi.
  await dialog.getByLabel(/Sabab/).fill('   ');
  await expect(submit).toBeDisabled();
  expect(sent).toBe(0);

  await dialog.getByLabel(/Sabab/).fill(REASON);
  await expect(submit).toBeEnabled();

  // 3 kundan o'tgan rad etilgan lid — qayta ochish amali yopiq.
  await page.keyboard.press('Escape');
  await openCard(page, 'L-1019', '/admin/leads');
  await expect(now(page).getByRole('button', { name: 'Qayta ochish' })).toBeDisabled();
  expect(sent).toBe(0);
});

test('TC6: nazoratchining lid kartasida qayta ochish amali yo‘q', async ({ page }) => {
  await signIn(page, '900000004', /\/supervisor/);
  await openCard(page, 'L-1270', '/supervisor/leads');
  await expect(now(page)).toContainText('Rad etildi');
  await expect(page.getByRole('button', { name: 'Qayta ochish' })).toHaveCount(0);
  await expect(page.getByRole('menuitem', { name: 'Qayta ochish' })).toHaveCount(0);
  await expect(now(page)).toContainText('faqat admin');

  // Lidlar ro'yxatida ham (qator menyusi) — yo'q.
  await page.goto('/supervisor/leads?q=L-1270');
  const actions = page.getByRole('button', { name: 'L-1270 amallari' });
  if (await actions.count()) {
    await actions.click();
    await expect(page.getByRole('menuitem', { name: 'Qayta ochish' })).toHaveCount(0);
  }
});
