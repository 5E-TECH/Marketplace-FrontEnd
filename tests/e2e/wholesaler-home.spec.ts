import { expect, test, type Browser, type Page } from '@playwright/test';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { openStaffLogin } from './support/auth';
import { findClippedBlocks } from './support/layout';
import { installMockApi } from './support/mockApi';
import { pageTitle } from './support/shell';

/**
 * FE-23 (optovik-bosh; OPT-3/OPT-4, BE-30 `GET /wholesaler/dashboard`): bosh sahifa — tovar holati va pul (ombor va
 * moliya raqamlari), akt-sverka va «qoldiq tugadi» bannerlari, mahsulotlar bo'yicha qoldiq, oxirgi postavkalar va akt
 * PDF, yangi kabinetda «Birinchi qadamlar», panel yuklanmasa — xato. Mock: Namuna Savdo MChJ (900000002).
 */
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  await installMockApi(context);
});

async function smsLogin(page: Page, phone: string) {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
}

async function openHome(page: Page) {
  await smsLogin(page, '900000002');
  await expect(page).toHaveURL(/\/wholesaler$/);
  await expect(pageTitle(page)).toHaveText('Bosh sahifa');
}

/** Admin optovik kartasidan «Kabinetga taklif» (BE-30 `POST /admin/wholesalers/{id}/owner`). */
async function inviteToCabinet(browser: Browser, id: string) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await installMockApi(context, { reset: false });
  const admin = await context.newPage();
  await admin.goto('/login');
  await openStaffLogin(admin);
  await admin.getByLabel('Telefon raqami').fill('900000007');
  await admin.getByLabel('Parol').fill('Secure123');
  await admin.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(admin).toHaveURL(/\/admin\//);
  await admin.goto(`/admin/wholesalers/${id}`);
  await admin.getByRole('region', { name: 'Kabinet' }).getByRole('button', { name: 'Kabinetga taklif' }).click();
  await admin.getByTestId('invite-dialog').getByRole('button', { name: 'Taklif yuborish' }).click();
  await expect(admin.getByRole('region', { name: 'Kabinet' })).toContainText('Taklif yuborildi');
  await context.close();
}

const stock = (page: Page) => page.getByRole('region', { name: 'Tovar holati' });
const money = (page: Page) => page.getByRole('region', { name: 'Pul' });
const products = (page: Page) => page.getByRole('region', { name: 'Mahsulotlar bo‘yicha' });
const recent = (page: Page) => page.getByRole('region', { name: 'Oxirgi postavkalar' });

test('tovar holati va pul: ombor va moliya raqamlari', async ({ page }) => {
  await openHome(page);
  await expect(stock(page)).toContainText(/Omborda\s*206\s*dona/);
  await expect(stock(page)).toContainText('191 sotuvga tayyor · 15 bandda');
  await expect(stock(page)).toContainText(/Mijozga yo‘lda\s*27/);
  await expect(stock(page)).toContainText(/Sotilgan\s*187/);
  await expect(stock(page)).toContainText('22 408 000 so‘m');
  await expect(stock(page)).toContainText(/Omborga kelmoqda\s*210/);
  await expect(stock(page)).toContainText('3 postavka: P-0111, P-0112, P-0113');
  await expect(stock(page)).toContainText(/Qaytgan\s*5/);
  await expect(stock(page)).toContainText(/Brak\s*4/);
  await expect(stock(page)).toContainText('Mijoz olmagan posilka uchun sizga hech narsa yozilmaydi');

  await expect(money(page)).toContainText(/To‘lanadigan\s*20 080 000/);
  await expect(money(page)).toContainText('Ushlab turilgan 2 420 000 so‘m');
  await expect(money(page)).toContainText('0 so‘m · hali o‘tkazma bo‘lmagan');
  await expect(money(page)).toContainText('hisob ···· 9001');
  await expect(money(page).getByRole('link', { name: 'To‘lovlar va aktlar' })).toHaveAttribute('href', '/wholesaler/payments');
});

test('mahsulotlar bo‘yicha qoldiq (jami panel bilan bir xil) va oxirgi postavkalar', async ({ page }) => {
  await openHome(page);
  const table = products(page).getByRole('table');
  await expect(table.locator('tbody tr').first()).toHaveText(/Simsiz quloqchinlar.*Elektronika · mijozga 262 000 so‘m.*140 000 so‘m.*128.*8.*120.*100.*141.*2.*0/);
  await expect(table.locator('tbody tr').filter({ hasText: 'Bolalar termos shishasi' })).toContainText('Qoldiq tugagan');
  await expect(table.locator('tfoot tr')).toHaveText(/Jami\s*206\s*15\s*191\s*210\s*187\s*5\s*4/);
  await expect(products(page)).toContainText('Yana 4 ta mahsulot sotuvda emas: Soch quritgich — ko‘rib chiqilmoqda, Bug‘li dazmol — ko‘rib chiqilmoqda, Changyutgich — qoralama, Magniy B6 kapsulalari — rad etildi.');
  await expect(products(page).getByRole('link', { name: 'Mahsulot taklif qilish' })).toHaveAttribute('href', '/wholesaler/products/new');
  await expect(products(page).getByRole('link', { name: 'Postavka arizasi' })).toHaveAttribute('href', '/wholesaler/shipments/new');

  const shipments = recent(page).getByRole('table');
  await expect(shipments.locator('tbody tr')).toHaveCount(5);
  await expect(shipments.locator('tbody tr').filter({ hasText: 'P-0113' })).toContainText('Yo‘lda');
  await expect(shipments.locator('tbody tr').filter({ hasText: 'P-0112' })).toContainText('E’lon qilindi');
  await expect(shipments.locator('tbody tr').filter({ hasText: 'P-0110' })).toContainText(/Qabul qilindi\s*Akt \(PDF\)/);
  await shipments.getByRole('link', { name: 'P-0112' }).click();
  await expect(page).toHaveURL(/\/wholesaler\/shipments\/112$/);
});

test('bannerlar: akt-sverka tayyor va «qoldiq tugadi» — kelayotgan postavka havolasi', async ({ page }) => {
  await openHome(page);
  const act = page.getByRole('status').filter({ hasText: 'Akt-sverka AS-0001 tayyor' });
  await expect(act).toContainText('04.01–10.01.2027');
  await expect(act.getByRole('link', { name: 'Aktni ochish' })).toHaveAttribute('href', '/wholesaler/payments/acts/1');
  const soldOut = page.getByRole('status').filter({ hasText: 'Bolalar termos shishasi sotuvga qolmadi' });
  await expect(soldOut).toContainText('Omborda 1 dona, u ham bandda');
  await expect(soldOut).toContainText('P-0113 bilan 60 dona kelmoqda');
  await soldOut.getByRole('link', { name: 'P-0113 ni ko‘rish' }).click();
  await expect(page).toHaveURL(/\/wholesaler\/shipments\/113$/);
});

test('qabul akti (PDF) oxirgi postavkalardan yuklab olinadi', async ({ page }) => {
  await openHome(page);
  const download = page.waitForEvent('download');
  await recent(page).locator('tbody tr').filter({ hasText: 'P-0110' }).getByRole('button', { name: 'Akt (PDF)' }).click();
  expect((await download).suggestedFilename()).toBe('qabul-akti-P-0110.pdf');
});

test('yangi kabinet: «Birinchi qadamlar» 1 / 5, panel nolda', async ({ page, browser }) => {
  await inviteToCabinet(browser, '8');
  await smsLogin(page, '901112233');
  await expect(page).toHaveURL(/\/wholesaler\/contract$/);
  await page.getByRole('checkbox', { name: 'Shartnomani o‘qidim va qabul qilaman' }).check();
  await page.getByRole('checkbox', { name: /Shaxsiy ma’lumotlarim qayta ishlanishiga roziman/ }).check();
  await page.getByRole('button', { name: 'Shartnomani imzolash' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Imzolayman' }).click();
  await page.getByRole('button', { name: 'Kabinetga o‘tish' }).click();
  await expect(page).toHaveURL(/\/wholesaler$/);

  const steps = page.getByRole('region', { name: 'Birinchi qadamlar' });
  await expect(steps).toContainText(/1 \/ 5\s*bajarildi/);
  await expect(steps).toContainText('Shartnoma imzolandi');
  await expect(steps).toContainText('versiya 1.0');
  await expect(steps.getByRole('link', { name: 'Mahsulot taklif qilish' })).toHaveAttribute('href', '/wholesaler/products/new');
  await expect(stock(page)).toContainText(/Omborda\s*0/);
  // Boshqa optovikning (Namuna Savdo) mahsuloti panelda yo'q.
  await expect(page.getByText('Simsiz quloqchinlar')).toHaveCount(0);
});

test('panel yuklanmasa — xato va «Qayta urinish», postavkalar baribir ko‘rinadi', async ({ page }) => {
  let broken = true;
  await page.route('**/api/v1/wholesaler/dashboard', (route) => (broken ? route.fulfill({ status: 500, json: { statusCode: 500, message: 'Server javob bermadi', errorCode: 'INTERNAL_ERROR' } }) : route.fallback()));
  await openHome(page);
  const error = page.getByRole('region', { name: 'Tovar holati va pul' });
  await expect(error).toContainText('Panelni yuklab bo‘lmadi');
  await expect(error).toContainText('Ombor va pul ma’lumoti kelmadi. 60 soniyadan keyin o‘zi qayta urinadi.');
  await expect(recent(page).getByRole('link', { name: 'P-0112' })).toBeVisible();
  broken = false;
  await error.getByRole('button', { name: 'Qayta urinish' }).click();
  await expect(stock(page)).toContainText(/Omborda\s*206/);
});

for (const { name, width, height } of [{ name: 'planshet', width: 768, height: 1024 }, { name: 'telefon', width: 390, height: 844 }]) {
  test(`${name} (${width}): bloklar ekrandan chiqmaydi, raqamlar o‘sha`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openHome(page);
    await expect(stock(page)).toContainText(/Omborda\s*206/);
    await expect(money(page)).toContainText('20 080 000');
    await expect(recent(page)).toContainText('P-0113');
    // Telefonda pastki «Postavka arizasi» paneli (PageActionBar) ataylab chetdan chetga — hisobga olinmaydi.
    expect((await findClippedBlocks(page)).filter((block) => !/^div\._bar_/.test(block))).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}
