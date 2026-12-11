import { expect, test, type Page } from '@playwright/test';
import { mockWithdrawalStatus, patchMockWithdrawal, resetMockWithdrawals } from '../../src/mocks/handlers/financeWithdrawals';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-20 «JShShIR tekshiruvi» (admin-jshshir, T01:471): admin — faqat ko'radi; moliya — 4 bandli tekshiruv ro'yxati,
 * to'liq JShShIR, tasdiq (pul yechish ochiladi) va rad (sabab + izoh majburiy). Navbat — eskisi tepada:
 * 41 Farrux N. (muddati o'tgan), 42 Sevara Y. (50 000 so'mlik so'rovi rad etilgan), 43 Anvar J., 44 Shahlo D.
 */
const NOW = Date.parse('2027-01-14T09:37:00Z');

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context, page }) => {
  test.setTimeout(60_000);
  await installMockApi(context);
  resetMockWithdrawals(NOW);
  await page.clock.setFixedTime(NOW);
});

async function signIn(page: Page, phone: string) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

const detail = (page: Page) => page.getByTestId('review-detail');
const toast = (page: Page, title: string) => page.locator('.ant-notification-notice').filter({ hasText: title });

test('admin faqat ko‘radi: tugmalar, to‘liq JShShIR va hujjat yo‘q, tekshiruv ro‘yxati yopiq', async ({ page }) => {
  await signIn(page, '900000007');
  await page.goto('/admin/sellers/self-employed');

  await expect(page.getByRole('heading', { name: 'JShShIR tekshiruvi' }).first()).toBeVisible();
  await expect(page.getByText('JShShIR kiritmagan sotuvchilar: 24 ta.')).toBeVisible();
  const queue = page.getByTestId('review-queue');
  await expect(queue.getByRole('listitem')).toHaveCount(4);
  // Eskisi tepada va birinchi tanlangan; 24 soatdan oshgani — «Muddati o‘tgan».
  await expect(queue.getByRole('listitem').first()).toContainText('Farrux N.');
  await expect(queue.getByRole('listitem').first()).toContainText('Muddati o‘tgan');

  await expect(detail(page).getByTestId('review-readonly')).toHaveText('Qarorni moliya xodimi qabul qiladi — admin faqat ko‘radi. To‘liq JShShIR va hujjat ham faqat moliyaga ochiladi.');
  await expect(detail(page).getByTestId('review-approve')).toHaveCount(0);
  await expect(detail(page).getByTestId('review-reject')).toHaveCount(0);
  await expect(detail(page).getByTestId('review-reveal')).toHaveCount(0);
  await expect(detail(page).getByTestId('review-document')).toHaveCount(0);
  const checks = detail(page).getByTestId('review-checklist').getByRole('checkbox');
  await expect(checks).toHaveCount(4);
  for (const box of await checks.all()) await expect(box).toBeDisabled();
});

test('moliya: 4 band belgilanmaguncha tasdiq yopiq; tasdiqlangach sotuvchi pul yecha oladi', async ({ page }) => {
  // Sevara Y. yangi so'rov yubordi — JShShIR tasdiqlanmaguncha pul yechish tasdiqlanmaydi.
  patchMockWithdrawal('103', { status: 'REQUESTED', rejectReason: null, rejectedAt: null, rejectedBy: null, createdAt: new Date(NOW - 20 * 60_000).toISOString() });
  await signIn(page, '900000006');
  await page.goto('/admin/sellers/self-employed?id=42');

  await expect(detail(page)).toContainText('Sevara Yusupova');
  await expect(detail(page).getByTestId('review-pinfl')).not.toContainText('42904199523365');
  await detail(page).getByTestId('review-reveal').click();
  await expect(detail(page).getByTestId('review-pinfl')).toContainText('42904199523365');

  const approve = detail(page).getByTestId('review-approve');
  await expect(approve).toBeDisabled();
  await expect(detail(page)).toContainText('Tasdiqlash uchun tekshiruv ro‘yxatidagi 4 bandni belgilang.');
  const checks = detail(page).getByTestId('review-checklist').getByRole('checkbox');
  for (const box of (await checks.all()).slice(0, 3)) await box.check();
  await expect(approve).toBeDisabled();
  await checks.nth(3).check();
  await expect(approve).toBeEnabled();

  await approve.click();
  const dialog = page.getByTestId('review-approve-dialog');
  await expect(dialog).toContainText('Maqomni tasdiqlaysizmi?');
  await expect(dialog).toContainText('Har to‘lovdan 1% soliq ushlab qolinadi.');
  await dialog.getByRole('button', { name: 'Tasdiqlash' }).click();

  await expect(toast(page, 'Maqom tasdiqlandi — Sevara Y.')).toBeVisible();
  await expect(page.getByTestId('review-queue').getByRole('listitem')).toHaveCount(3);
  await expect(page.getByTestId('review-queue')).not.toContainText('Sevara Y.');

  // Pul yechish: endi tasdiq ochiq.
  await page.goto('/finance/withdrawals?id=103');
  const panel = page.getByTestId('withdrawal-detail');
  await expect(panel.getByTestId('withdrawal-checks')).toContainText('JShShIR tasdiqlangan — to‘lash mumkin');
  await expect(panel.getByTestId('withdrawal-approve')).toBeEnabled();
  await expect(panel.getByTestId('withdrawal-approve-blocked')).toHaveCount(0);
  expect(mockWithdrawalStatus('103')).toBe('REQUESTED');
});

test('moliya: rad etish — sabab va izoh majburiy, «Rad etildi» jadvalida sabab ko‘rinadi', async ({ page }) => {
  await signIn(page, '900000006');
  await page.goto('/admin/sellers/self-employed?id=43');
  await expect(detail(page)).toContainText('Anvar Jo‘rayev');

  await detail(page).getByTestId('review-reject').click();
  const dialog = page.getByTestId('review-reject-dialog');
  await dialog.getByRole('button', { name: 'Rad etish' }).click();
  await expect(dialog.getByText('Sababni tanlang — bu maydon majburiy')).toBeVisible();
  await expect(dialog.getByText('Izohni yozing — sotuvchi nimani tuzatishini bilsin')).toBeVisible();

  await dialog.getByTestId('review-reject-reason').selectOption({ label: 'Hujjat o‘qilmaydi' });
  await dialog.getByTestId('review-reject-comment').fill('Ma’lumotnoma surati xira — qayta yuklang.');
  await dialog.getByRole('button', { name: 'Rad etish' }).click();

  await expect(toast(page, 'Rad etildi — Anvar J.')).toBeVisible();
  await expect(page.getByTestId('review-queue')).not.toContainText('Anvar J.');

  await page.getByTestId('review-card-REJECTED').click();
  const table = page.getByTestId('review-table-REJECTED');
  const row = table.getByRole('row').filter({ hasText: 'Anvar J.' });
  await expect(row).toContainText('Hujjat o‘qilmaydi');
  await expect(row).toContainText('Ma’lumotnoma surati xira — qayta yuklang.');
});

test.describe('telefon', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('navbatdan ariza alohida sahifada ochiladi', async ({ page }) => {
    await signIn(page, '900000006');
    await page.goto('/admin/sellers/self-employed');
    await page.getByTestId('review-item-44').click();
    await expect(page).toHaveURL(/\/admin\/sellers\/self-employed\/44$/);
    await expect(detail(page)).toContainText('Shahlo Davletova');
    await expect(detail(page).getByTestId('review-approve')).toBeDisabled();
  });
});
