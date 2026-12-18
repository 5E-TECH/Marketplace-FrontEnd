import { expect, test, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { mockReconciliation } from '../../src/mocks/fixtures/financeReconciliation';
import {
  addMockApproval,
  mockSellerAvailable,
  mockWithdrawalStatus,
  patchMockWithdrawal,
  resetMockWithdrawals,
} from '../../src/mocks/handlers/financeWithdrawals';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-20 «Moliya: pul yechish so‘rovlari va «To‘landi» belgisi» (moliya-yechish): kartadagi TC1–3, qabul mezonlari
 * (ikki tasdiq ko'rinadi; belgisiz sotuvchiga «To‘landi» yopiq), 409 «siz tasdiqlagansiz», rad sababi majburiy,
 * ommaviy tasdiq, «To‘lov o‘tmadi», kartaga yuborilgan so'rov natijasi, muddati o'tgan, telefon.
 * Namuna — 14.01.2027, 14:37 (Toshkent): 105 — Kamola N., 6 000 000 (2 tasdiq), 106 — Sherzod A., tasdiqlangan.
 */
const NOW = Date.parse('2027-01-14T09:37:00Z');
const FINANCE = '900000006';
const SUPERADMIN = '900000008';

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context, page }) => {
  test.setTimeout(60_000);
  await installMockApi(context);
  resetMockWithdrawals(NOW);
  db.reconciliation = mockReconciliation(null, null, NOW);
  await page.clock.setFixedTime(NOW);
});

async function signIn(page: Page, phone = FINANCE) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function open(page: Page, query = '') {
  await page.goto(`/finance/withdrawals${query}`);
  await expect(page.getByTestId('withdrawal-table')).toBeVisible();
}

const detail = (page: Page) => page.getByTestId('withdrawal-detail');
const toast = (page: Page, title: string) => page.locator('.ant-notification-notice').filter({ hasText: title });

test.describe('Pul yechish — ikki tasdiq', () => {
  test('TC1: 6 mln so‘rov — birinchi tasdiqdan keyin «Ikkinchi tasdiq kutilmoqda», o‘zi ikkinchisini bera olmaydi', async ({ page }) => {
    patchMockWithdrawal('105', { approvals: [] });
    await signIn(page);
    await open(page, '?id=105');

    await expect(page.getByTestId('withdrawal-sverka')).toContainText('Sverkada 1 ta farq ochiq:');
    await expect(page.getByTestId('withdrawal-sverka').getByRole('link', { name: 'Sverkani ochish' })).toHaveAttribute('href', '/finance?kun=2027-01-13');
    const row = page.getByTestId('withdrawal-row-105');
    await expect(row).toContainText('2 tasdiq');
    await expect(row).toContainText('6 000 000');
    await expect(detail(page)).toContainText('5 mln so‘mdan katta — ikki kishi tasdiqlaydi');
    // 2 tasdiqli so'rov ommaviy tasdiqqa kirmaydi.
    await expect(row.getByRole('checkbox')).toBeDisabled();

    await detail(page).getByTestId('withdrawal-approve').click();
    const dialog = page.getByTestId('withdrawal-approve-dialog');
    await expect(dialog).toContainText('Siz birinchi tasdiqni berasiz.');
    await expect(dialog).toContainText('So‘rov «Ikkinchi tasdiq kutilmoqda» bo‘ladi');
    await dialog.getByRole('button', { name: 'Tasdiqlash' }).click();

    await expect(toast(page, 'Birinchi tasdiq berildi — Kamola N.')).toBeVisible();
    await expect(dialog).toBeHidden();
    await expect(row).toContainText('Ikkinchi tasdiq kutilmoqda');
    await expect(row).toContainText('1/2 · Gulnora S., 14:37');
    await expect(detail(page).getByTestId('withdrawal-approve')).toBeDisabled();
    await expect(detail(page).getByTestId('withdrawal-approve-blocked')).toHaveText('Birinchi tasdiqni siz bergansiz — ikkinchisini boshqa xodim beradi');
    expect(mockWithdrawalStatus('105')).toBe('REQUESTED');
  });

  test('o‘sha xodim boshqa oynada tasdiqlagan — server 409 xabari toastda, panel yangilanadi', async ({ page }) => {
    patchMockWithdrawal('105', { approvals: [] });
    await signIn(page);
    await open(page, '?id=105');
    await detail(page).getByTestId('withdrawal-approve').click();
    // Eskirgan ekran: tasdiq boshqa oynada berildi.
    addMockApproval('105', 'U-0006');
    await page.getByTestId('withdrawal-approve-dialog').getByRole('button', { name: 'Tasdiqlash' }).click();

    const error = toast(page, 'Tasdiqlab bo‘lmadi');
    await expect(error).toBeVisible();
    await expect(error).toContainText('Bu so‘rovni siz tasdiqlagansiz — ikkinchi tasdiqni boshqa xodim beradi');
    await expect(detail(page).getByTestId('withdrawal-approve-blocked')).toHaveText('Birinchi tasdiqni siz bergansiz — ikkinchisini boshqa xodim beradi');
  });

  test('ikkinchi tasdiqni boshqa xodim (superadmin) beradi — «Tasdiqlandi», reestrga tushadi', async ({ page }) => {
    patchMockWithdrawal('105', { approvals: [{ approvedBy: 'U-0006', approvedAt: new Date(NOW - 60 * 60_000).toISOString() }] });
    await signIn(page, SUPERADMIN);
    await open(page, '?id=105');
    await expect(detail(page)).toContainText('1-tasdiq · Gulnora S.');
    await detail(page).getByTestId('withdrawal-approve').click();
    const dialog = page.getByTestId('withdrawal-approve-dialog');
    await expect(dialog).toContainText('Ikkinchi tasdiqni berish');
    await dialog.getByRole('button', { name: 'Tasdiqlash' }).click();

    await expect(toast(page, 'Ikkinchi tasdiq berildi — Kamola N.')).toBeVisible();
    await expect(page.getByTestId('withdrawal-row-105')).toContainText('Tasdiqlandi');
    await expect(page.getByTestId('ready-row-105')).toBeVisible();
    expect(mockWithdrawalStatus('105')).toBe('APPROVED');
  });
});

test('superadmin: sverka bannerida «Sverkani ochish» — Elchi sverkasi o‘sha kunda ochiladi (403 emas)', async ({ page }) => {
  await signIn(page, SUPERADMIN);
  await open(page);
  const banner = page.getByTestId('withdrawal-sverka');
  await expect(banner).toContainText('Sverkada 1 ta farq ochiq:');
  await banner.getByRole('link', { name: 'Sverkani ochish' }).click();
  await expect(page).toHaveURL(/\/finance\?kun=2027-01-13$/);
  await expect(page.getByTestId('forbidden-page')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /^13\.01 o‘tkazmasida 1 ta farq ochiq/ })).toBeVisible();
});

test.describe('Pul yechish — «To‘landi»', () => {
  test('TC2: «To‘landi» — so‘rov PAID, sotuvchi balansi va «To‘lovga tayyor» ro‘yxati yangilanadi', async ({ page }) => {
    await signIn(page);
    await open(page);
    const ready = page.getByTestId('withdrawal-ready');
    await expect(ready).toContainText('To‘lovga tayyor: 1 so‘rov, kartalarga 990 000 so‘m');
    expect(mockSellerAvailable('U-0101')).toBe(1_240_000);

    await page.getByTestId('ready-paid-106').click();
    const dialog = page.getByTestId('withdrawal-paid-dialog');
    await expect(dialog).toContainText('Pul kartaga o‘tganini bank ko‘chirmasida tekshirib, keyin belgilang.');
    await dialog.getByRole('button', { name: 'To‘landi' }).click();

    await expect(toast(page, 'To‘landi — Sherzod A.')).toBeVisible();
    await expect(toast(page, 'To‘landi — Sherzod A.')).toContainText('Kartaga 990 000 so‘m. Sotuvchi balansi yangilandi.');
    await expect(ready).toContainText('To‘lovga tayyor so‘rov yo‘q');
    await expect(page.getByTestId('ready-row-106')).toHaveCount(0);
    await expect(page.getByTestId('withdrawal-row-106')).toContainText('To‘landi');
    expect(mockWithdrawalStatus('106')).toBe('PAID');
    expect(mockSellerAvailable('U-0101')).toBe(240_000);

    // «So‘nggi amallar» da yangi yozuv birinchi.
    await expect(page.getByTestId('withdrawal-recent').getByRole('listitem').first()).toContainText('«To‘landi» deb belgiladi');
  });

  test('qabul mezoni: belgisiz sotuvchiga «To‘landi» qo‘yib bo‘lmaydi', async ({ page }) => {
    // 103 — Sevara Y., JShShIR arizasi hali tekshiruvda.
    patchMockWithdrawal('103', { status: 'APPROVED', rejectReason: null, rejectedAt: null, rejectedBy: null, approvals: [{ approvedBy: 'U-0008', approvedAt: new Date(NOW - 30 * 60_000).toISOString() }] });
    await signIn(page);
    await open(page, '?id=103');

    await expect(detail(page).getByTestId('withdrawal-paid')).toBeDisabled();
    await expect(detail(page).getByTestId('withdrawal-paid-blocked')).toHaveText('Belgisiz sotuvchiga «To‘landi» qo‘yib bo‘lmaydi — JShShIR tasdiqlanmagan');
    await expect(detail(page).getByTestId('withdrawal-checks')).toContainText('JShShIR tasdiqlanmagan — maqomi yo‘q sotuvchiga to‘lov qilinmaydi');
    await expect(page.getByTestId('ready-paid-103')).toBeDisabled();
    await expect(page.getByTestId('ready-paid-106')).toBeEnabled();
  });

  test('«To‘lov o‘tmadi»: bank javobi majburiy, summa balansga qaytadi, «To‘lov o‘tmadi» tabida', async ({ page }) => {
    await signIn(page);
    await open(page, '?id=106');
    await detail(page).getByTestId('withdrawal-failed').click();
    const dialog = page.getByTestId('withdrawal-failed-dialog');
    await dialog.getByRole('button', { name: 'Belgilash' }).click();
    await expect(dialog.getByRole('alert')).toHaveText('Bank javobini yozing — sotuvchi uni kabinetida ko‘radi.');
    await dialog.getByTestId('withdrawal-failed-reason').fill('Karta yopilgan — bank pulni qaytardi');
    await dialog.getByRole('button', { name: 'Belgilash' }).click();

    await expect(toast(page, 'To‘lov o‘tmadi — Sherzod A.')).toBeVisible();
    expect(mockWithdrawalStatus('106')).toBe('FAILED');
    await page.getByTestId('withdrawal-tab-FAILED').click();
    await expect(page.getByTestId('withdrawal-row-106')).toContainText('To‘lov o‘tmadi');
    await expect(detail(page).getByTestId('withdrawal-reason')).toContainText('Karta yopilgan — bank pulni qaytardi');
  });

  test('kartaga yuborilgan so‘rov: «Natijani kiritish» — izoh majburiy, «To‘landi»', async ({ page }) => {
    patchMockWithdrawal('106', { status: 'PAYING', payoutMode: 'CARD', payoutSentAt: new Date(NOW - 2 * 3_600_000).toISOString() });
    await signIn(page);
    await open(page, '?id=106');
    await expect(page.getByTestId('withdrawal-tab-PAYING')).toBeVisible();
    await expect(detail(page).getByTestId('withdrawal-paid')).toHaveCount(0);
    await detail(page).getByTestId('withdrawal-result').click();

    const dialog = page.getByTestId('withdrawal-result-dialog');
    await dialog.getByText('Pul kartaga tushdi — «To‘landi»').click();
    await dialog.getByRole('button', { name: 'Natijani saqlash' }).click();
    await expect(dialog.getByRole('alert')).toHaveText('Izohni yozing — u audit jurnaliga yoziladi.');
    await dialog.getByRole('textbox').fill('Provayder kabinetida to‘lov o‘tgan, 14.01 14:30');
    await dialog.getByRole('button', { name: 'Natijani saqlash' }).click();

    await expect(toast(page, 'To‘landi — Sherzod A.')).toBeVisible();
    expect(mockWithdrawalStatus('106')).toBe('PAID');
  });
});

test.describe('Pul yechish — rad etish va ommaviy tasdiq', () => {
  test('TC3: belgisiz sotuvchi — tasdiq yopiq, rad etildi, sabab ko‘rinadi', async ({ page }) => {
    patchMockWithdrawal('103', { status: 'REQUESTED', rejectReason: null, rejectedAt: null, rejectedBy: null, createdAt: new Date(NOW - 20 * 60_000).toISOString() });
    await signIn(page);
    await open(page, '?id=103');

    const row = page.getByTestId('withdrawal-row-103');
    await expect(row).toContainText('JShShIR tasdiqlanmagan');
    await expect(row.getByRole('checkbox')).toBeDisabled();
    await expect(detail(page).getByTestId('withdrawal-approve')).toBeDisabled();
    await expect(detail(page).getByTestId('withdrawal-approve-blocked')).toHaveText('Tasdiqlab bo‘lmaydi: JShShIR tasdiqlanmagan');

    await detail(page).getByTestId('withdrawal-reject').click();
    const dialog = page.getByTestId('withdrawal-reject-dialog');
    // Rad sababi majburiy.
    await dialog.getByRole('button', { name: 'Rad etish' }).click();
    await expect(dialog.getByRole('alert')).toHaveText('Sababni yozing — sotuvchi uni kabinetida ko‘radi.');
    await expect(dialog.getByTestId('withdrawal-reject-reason')).toHaveAttribute('aria-invalid', 'true');

    await dialog.getByRole('button', { name: 'JShShIR tasdiqlanmagan' }).click();
    await expect(dialog.getByTestId('withdrawal-reject-reason')).toHaveValue(/^JShShIR tasdiqlanmagan\. Maqomi yo‘q sotuvchiga to‘lov qilinmaydi/);
    await dialog.getByRole('button', { name: 'Rad etish' }).click();

    await expect(toast(page, 'Rad etildi — Sevara Y.')).toBeVisible();
    await expect(toast(page, 'Rad etildi — Sevara Y.')).toContainText('50 000 so‘m balansida qoldi.');
    await expect(row).toContainText('Rad etildi');
    await expect(detail(page).getByTestId('withdrawal-reason')).toContainText('Sabab — sotuvchiga ko‘rinadi');
    await expect(detail(page).getByTestId('withdrawal-reason')).toContainText('JShShIR tasdiqlanmagan. Maqomi yo‘q sotuvchiga to‘lov qilinmaydi');
    expect(mockWithdrawalStatus('103')).toBe('REJECTED');
  });

  test('ommaviy tasdiq: faqat bitta tasdiqli so‘rovlar tanlanadi, har biri tasdiqlanadi', async ({ page }) => {
    await signIn(page);
    await open(page, '?tab=REQUESTED');
    await page.getByRole('checkbox', { name: 'Hamma tasdiq kutayotgan so‘rovlarni tanlash' }).check();

    const bar = page.getByTestId('withdrawal-bulk');
    await expect(bar).toContainText('2 ta so‘rov tanlandi · 520 000 so‘m');
    await bar.getByRole('button', { name: 'Tasdiqlash' }).click();
    const dialog = page.getByTestId('withdrawal-bulk-dialog');
    await expect(dialog).toContainText('Bekzod M.');
    await expect(dialog).toContainText('Nigora T.');
    await expect(dialog).not.toContainText('Kamola N.');
    await dialog.getByRole('button', { name: 'Tasdiqlash · 2' }).click();

    await expect(toast(page, '2 ta so‘rov tasdiqlandi')).toBeVisible();
    await expect(bar).toBeHidden();
    expect(mockWithdrawalStatus('108')).toBe('APPROVED');
    expect(mockWithdrawalStatus('107')).toBe('APPROVED');
    expect(mockWithdrawalStatus('105')).toBe('REQUESTED');
    await expect(page.getByTestId('withdrawal-ready')).toContainText('To‘lovga tayyor: 3 so‘rov');
  });

  test('24 soatdan oshgan so‘rov — tepada ogohlantirish va qizil qator', async ({ page }) => {
    patchMockWithdrawal('107', { createdAt: new Date(NOW - 25 * 3_600_000).toISOString() });
    await signIn(page);
    await open(page);
    const alert = page.getByTestId('withdrawal-overdue');
    await expect(alert).toContainText('1 ta so‘rov 24 soatdan oshdi');
    await expect(alert).toContainText('Nigora T. · 130 000 so‘m');
    await expect(page.getByTestId('withdrawal-table').getByRole('row').nth(1)).toHaveAttribute('data-testid', 'withdrawal-row-107');
    await expect(page.getByTestId('withdrawal-row-107')).toContainText('24 soatdan oshdi · 1 soat');
    await alert.getByRole('button', { name: 'So‘rovni ochish' }).click();
    await expect(page).toHaveURL(/id=107/);
  });
});

test.describe('Pul yechish — telefon', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('ro‘yxat kartalari, tafsilot alohida sahifada, asosiy amal pastda', async ({ page }) => {
    await signIn(page);
    await page.goto('/finance/withdrawals');
    const card = page.getByTestId('withdrawal-card-108');
    await expect(card).toBeVisible();
    await card.getByRole('link').click();

    await expect(page).toHaveURL(/\/finance\/withdrawals\/108$/);
    await expect(detail(page)).toContainText('Bekzod M.');
    await page.getByTestId('withdrawal-approve').click();
    await page.getByTestId('withdrawal-approve-dialog').getByRole('button', { name: 'Tasdiqlash' }).click();
    await expect(toast(page, 'Tasdiqlandi — Bekzod M.')).toBeVisible();
    await expect(page.getByTestId('withdrawal-paid')).toBeVisible();
    expect(mockWithdrawalStatus('108')).toBe('APPROVED');
  });
});
