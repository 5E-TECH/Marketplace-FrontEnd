import { expect, test, type Page } from '@playwright/test';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-18: «Optovikka topshirish» (ombor-optovikka). Mock (FE-38 dan BE-57 kabi): OT-000001 · Namuna Savdo MChJ — imzo
 * kutilmoqda: termos 2 dona (RCV-98, P-0098, 4780012345707), tarozi 1 (RET-1012, BA-0041, 4780012345684), choynak 1
 * (RET-1031, BA-0042, 4780012345691); tayyor ro'yxatda — optovik so'ragan partiya RR-000003 (quloqchin 5 dona).
 */
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  await installMockApi(context);
});

const toast = (page: Page) => page.locator('.ant-notification-notice').last();
const scan = async (page: Page, code: string) => {
  const field = page.getByTestId('wholesaler-scan');
  await field.fill(code);
  await field.press('Enter');
};

async function login(page: Page) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill('900000005');
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/warehouse/);
}

test('imzo kutilayotgan akt: 4 dona, vakil skan — aktda yo‘q tovar bloklanadi, ortig‘i yozilmaydi, 4 / 4 da topshirildi', async ({ page }) => {
  await login(page);
  await page.goto('/warehouse/wholesaler-handover');
  await expect(page.getByTestId('wholesaler-tile-ready')).toContainText('9dona');
  await expect(page.getByTestId('wholesaler-tile-ready')).toContainText('1 akt · 4 mahsulot · 1 optovik');
  // Backend «keyingi aktga» ro'yxatini bermaydi (`upcoming: []`) — plitka bo'sh.
  await expect(page.getByTestId('wholesaler-tile-next')).toContainText('0dona');
  const act = page.getByTestId('wholesaler-act');
  await expect(act).toContainText('OT-000001 · Namuna Savdo MChJ');
  await expect(act).toContainText('Imzo kutilmoqda');
  await expect(act).toContainText('Brak akti BA-0042');
  await expect(act).toContainText('«Korpusda yoriq, qopqoq yopilmaydi»');
  await expect(act).toContainText('Jami: 4 dona · 3 mahsulot');
  await page.getByTestId('wholesaler-start').click();
  await expect(act).toHaveAttribute('data-mode', 'scanning');
  await expect(page.getByTestId('wholesaler-finish')).toBeDisabled();

  await scan(page, '4780012345677');
  await expect(page.getByTestId('wholesaler-notice')).toContainText('Bu tovar OT-000001 da yo‘q — vakilga bermang');
  // To'xtatuvchi: «Joyiga qaytardim» bosilmaguncha keyingi skan qabul qilinmaydi.
  await scan(page, '4780012345707');
  await expect(page.getByTestId('wholesaler-journal')).toHaveCount(0);
  await page.getByTestId('wholesaler-returned').click();

  await scan(page, '4780012345707');
  await scan(page, '4780012345707');
  await scan(page, '4780012345707');
  await expect(page.getByTestId('wholesaler-notice')).toContainText('Ortiqcha: Bolalar termos shishasi 3 / 2');
  await expect(page.getByTestId('wholesaler-journal')).toContainText('OT-000001 · 2 ta skan');
  await scan(page, '4780012345684');
  await scan(page, '4780012345691');
  await expect(page.getByTestId('wholesaler-finish')).toBeEnabled();
  await expect(page.getByTestId('wholesaler-finish')).toContainText('4 / 4');

  // Vakil ismi majburiy.
  await page.getByTestId('wholesaler-finish').click();
  await expect(act).toContainText('Vakilning F.I.Sh. ni yozing — u aktga tushadi');
  await page.getByTestId('wholesaler-rep').fill('Anvar Qodirov');
  await page.getByTestId('wholesaler-proxy').fill('№ 14 · 10.12.2026');
  await page.getByTestId('wholesaler-finish').click();
  const dialog = page.getByTestId('wholesaler-finish-dialog');
  await expect(dialog).toContainText('OT-000001 · Namuna Savdo MChJ · 4 / 4 skanerlandi');
  await expect(dialog).toContainText('Anvar Qodirov');
  await expect(dialog.getByRole('button', { name: 'Topshirildi' })).toBeDisabled();
  await dialog.getByText('Ikki nusxa imzolandi').click();
  const handover = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/warehouse/wholesaler-returns/acts/OT-000001/handover'));
  await dialog.getByRole('button', { name: 'Topshirildi' }).click();
  const body = (await handover).postDataJSON() as { representative: string; scans: Array<{ barcode: string; quantity: number }> };
  expect(body.representative).toBe('Anvar Qodirov');
  expect(body.scans).toEqual(expect.arrayContaining([{ barcode: '4780012345707', quantity: 2 }, { barcode: '4780012345684', quantity: 1 }, { barcode: '4780012345691', quantity: 1 }]));
  await expect(toast(page)).toContainText('OT-000001 topshirildi');
  await expect(page.getByTestId('wholesaler-act')).toHaveAttribute('data-mode', 'handed');
  await expect(page.getByTestId('wholesaler-act')).toContainText('Ikki nusxa imzolandi. Brak qoldiqdan chiqdi: 4 → 0 dona.');
  await expect(page.getByTestId('wholesaler-tile-handed')).toContainText('4dona');
  await expect(page.getByTestId('wholesaler-handed')).toContainText('OT-000001');
});

test('saralashdagi brak keyingi aktga tushadi: «Akt tayyorlash» → OT-000002 chop etish oynasi', async ({ page }) => {
  await login(page);
  await page.goto('/warehouse/returns');
  const field = page.getByTestId('returns-scan');
  await field.fill('QR1044');
  await field.press('Enter');
  await page.getByTestId('returns-sort-card').getByText('Brak', { exact: true }).click();
  await page.getByTestId('returns-save').click();
  await page.getByTestId('defect-confirm-dialog').getByRole('button', { name: 'Brak deb saqlash' }).click();
  await page.getByTestId('defect-created-dialog').getByRole('button', { name: 'Keyinroq' }).click();
  await page.goto('/warehouse/wholesaler-handover');
  const ready = page.getByTestId('wholesaler-ready');
  await expect(ready).toContainText('Topshirishga tayyor · Namuna Savdo MChJ');
  await expect(ready).toContainText('Simsiz quloqchinlar');
  await page.getByTestId('wholesaler-create').click();
  const dialog = page.getByTestId('wholesaler-create-dialog');
  // Yangi brak (RET-1044, 1 dona) va optovik so'ragan partiya (RR-000003, 5 dona).
  await expect(dialog).toContainText('Aktga kiradi · 6 dona');
  await dialog.getByRole('button', { name: 'Akt yaratish va chop etish' }).click();
  await expect(page.getByTestId('wholesaler-act-print')).toContainText('Topshirish akti OT-000002');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('wholesaler-act')).toHaveCount(2);
});

test('taklif endpointi yo‘q (404) — «hali ulanmagan», qaytganlarga havola', async ({ page }) => {
  await page.route('**/api/v1/warehouse/wholesaler-returns', (route) => route.fulfill({ status: 404, json: { message: 'Not Found' } }));
  await login(page);
  await page.goto('/warehouse/wholesaler-handover');
  await expect(page.getByTestId('wholesaler-missing')).toContainText('Optovikka topshirish hali ulanmagan');
  await expect(page.getByRole('link', { name: 'Qaytganlarni ochish' })).toHaveAttribute('href', '/warehouse/returns');
});
