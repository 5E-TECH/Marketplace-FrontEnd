import { expect, test, type Page } from '@playwright/test';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-18: «Qaytarish so'rovini qayd etish» (admin-buyurtma-karta, BE-44) va «Rad va qaytarishlar» (admin-qaytarishlar).
 * Mock: O-1183 — 55 daqiqa oldin yetkazilgan; O-1017 — 12 kun oldin yetkazilgan (muddat 10 kun o'tgan); O-1190 — «Yo'lda».
 */
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  await installMockApi(context);
});

const toast = (page: Page) => page.locator('.ant-notification-notice').last();

async function login(page: Page) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill('900000007');
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\//);
}

async function openCard(page: Page, id: string, query = '') {
  await login(page);
  await page.goto(`/admin/orders/${id}${query}`);
  await expect(page.getByTestId('order-now')).toBeVisible();
}

test('TC4: «Yetkazildi» buyurtmada sabab bilan qayd etish → «Qaytarish so‘raldi»; tarixda kim, qachon, sabab', async ({ page }) => {
  await openCard(page, 'O-1183');
  await page.getByTestId('order-now').getByRole('button', { name: 'Qaytarish so‘rovini qayd etish' }).click();
  const dialog = page.getByTestId('order-return-dialog');
  await dialog.getByLabel(/Sabab/).fill('Mijoz rangini yoqtirmadi, tovar ochilmagan');
  const saved = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/admin/orders/O-1183/returns'));
  await dialog.getByRole('button', { name: 'So‘rovni qayd etish' }).click();
  expect((await saved).postDataJSON()).toMatchObject({ reason: 'OTHER', comment: 'Mijoz rangini yoqtirmadi, tovar ochilmagan' });
  await expect(toast(page)).toContainText('Qaytarish so‘rovi qayd etildi');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Buyurtma L-1183');
  const entry = page.getByRole('region', { name: 'Holat tarixi' }).getByRole('listitem').filter({ hasText: 'Yetkazildi → Qaytarish so‘raldi' });
  await expect(entry).toContainText('Nodira K. · «Mijoz rangini yoqtirmadi, tovar ochilmagan» · Qaytarish so‘rovi #1183');
  await expect(entry).toContainText(/\d\d:\d\d/);
});

test('TC5: sababsiz — «So‘rovni qayd etish» yopiq; muddat o‘tgan buyurtmada backend rad etsa — sababi oynada', async ({ page }) => {
  await openCard(page, 'O-1017', '?return=1');
  const dialog = page.getByTestId('order-return-dialog');
  const submit = dialog.getByRole('button', { name: 'So‘rovni qayd etish' });
  await expect(submit).toBeDisabled();
  await dialog.getByLabel(/Sabab/).fill('   ');
  await expect(submit).toBeDisabled();
  await dialog.getByLabel(/Sabab/).fill('Tovar ishlamaydi');
  await expect(submit).toBeEnabled();
  await submit.click();
  const rejected = dialog.getByTestId('order-return-rejected');
  await expect(rejected).toContainText('So‘rov qayd etilmadi');
  await expect(rejected).toContainText('Qaytarish muddati (10 kun) o‘tgan');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('order-now')).not.toContainText('Qaytarish so‘rovi ko‘rib chiqilmoqda');
});

test('TC6: «Yo‘lda» buyurtmada «Qaytarish so‘rovini qayd etish» yo‘q (`?return=1` ham ochmaydi)', async ({ page }) => {
  await openCard(page, 'O-1190', '?return=1');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Buyurtma L-1190');
  await expect(page.getByTestId('order-now')).toContainText('Yo‘lda');
  await expect(page.getByRole('button', { name: 'Qaytarish so‘rovini qayd etish' })).toHaveCount(0);
  await expect(page.getByTestId('order-return-dialog')).toHaveCount(0);
});

test('«Rad va qaytarishlar»: tablar va sonlar, saralanmagan posilka, «So‘rovni qayd etish» faqat «Yetkazildi» buyurtmadan', async ({ page }) => {
  await login(page);
  await page.goto('/admin/orders/returns');
  await expect(page.getByTestId('returns-tab-RETURNING')).toContainText('5');
  await expect(page.getByTestId('returns-tab-RETURNED_GRADED')).toContainText('5');
  await expect(page.getByTestId('returns-tab-RETURN_REQUESTED')).toContainText('2');
  await expect(page.getByTestId('returns-tile-unsorted')).toContainText('3posilka');
  const unsorted = page.getByTestId('returns-admin-row').filter({ hasText: 'L-1044' });
  await expect(unsorted).toContainText('Mijoz olmadi');
  await expect(unsorted).toContainText('Saralanmagan');
  await expect(unsorted).toContainText('QQ-0019');
  await expect(page.getByTestId('returns-admin-row').filter({ hasText: 'L-1081' })).toContainText('Elchi’da');

  await page.getByTestId('returns-tab-RETURN_REQUESTED').click();
  await expect(page.getByTestId('returns-admin-row')).toHaveCount(2);
  await page.getByTestId('returns-record').click();
  const picker = page.getByTestId('returns-record-dialog');
  await expect(picker).toContainText('Faqat «Yetkazildi» holatidagi buyurtma uchun');
  await expect(picker.getByTestId('returns-record-pick').filter({ hasText: 'L-1190' })).toHaveCount(0);
  await picker.getByTestId('returns-record-pick').filter({ hasText: 'L-1157' }).click();
  await expect(page).toHaveURL(/\/admin\/orders\/O-1157/);
  await expect(page.getByTestId('order-return-dialog')).toContainText('L-1157 bo‘yicha qaytarish so‘rovi');
});
