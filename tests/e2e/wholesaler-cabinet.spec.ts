import { expect, test, type Browser, type Page } from '@playwright/test';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';
import { mainNav, pageTitle } from './support/shell';

/**
 * FE-23 (optovik kabineti; BE-30): kartaning TC1–TC5 va mezonlari. Mock: Namuna Savdo MChJ (7, 900000002) — admin
 * kiritgan, shartnomali, kabinet faol; Namuna Farm MChJ (8) — admin kiritgan, kabinetsiz; Barakat Uy Jihozlari MChJ
 * (9) — shartnomasiz. Admin «Kabinetga taklif» yuborgach optovik shu raqam bilan SMS kod orqali kiradi.
 */
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  await installMockApi(context);
});

const CABINET_MENU = ['Bosh sahifa', 'Mahsulotlar', 'Postavkalar', 'Qoldiq', 'Buyurtmalar', 'Qaytganlar va brak', 'To‘lovlar va aktlar', 'Profil'];

async function smsLogin(page: Page, phone: string) {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/wholesaler(\/contract)?$/);
}

async function adminLogin(page: Page) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill('900000007');
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\//);
}

/** Admin optovik kartasidan «Kabinetga taklif» (BE-30 `POST /admin/wholesalers/{id}/owner`). */
async function inviteToCabinet(browser: Browser, id: string) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await installMockApi(context, { reset: false });
  const admin = await context.newPage();
  await adminLogin(admin);
  await admin.goto(`/admin/wholesalers/${id}`);
  await admin.getByRole('region', { name: 'Kabinet' }).getByRole('button', { name: 'Kabinetga taklif' }).click();
  await admin.getByTestId('invite-dialog').getByRole('button', { name: 'Taklif yuborish' }).click();
  await expect(admin.getByRole('region', { name: 'Kabinet' })).toContainText('Taklif yuborildi');
  return { context, admin };
}

/** Imzo sahifasi: ikkala belgi, «Shartnomani imzolash» → tasdiq → «Kabinetga o‘tish». */
async function signContract(page: Page) {
  await expect(page.getByRole('heading', { level: 1, name: 'Komissiya shartnomasini imzolang' })).toBeVisible();
  for (const box of await page.getByRole('checkbox').all()) await box.check();
  await page.getByRole('button', { name: 'Shartnomani imzolash' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Imzolayman' }).click();
  await expect(page.getByText('Shartnoma imzolandi')).toBeVisible();
  await page.getByRole('link', { name: 'Kabinetga o‘tish' }).or(page.getByRole('button', { name: 'Kabinetga o‘tish' })).click();
  await expect(page).toHaveURL(/\/wholesaler$/);
}

test('TC1 + mezon: shartnoma imzolanmaguncha mahsulot qo‘shish yopiq, imzolangach ochiladi', async ({ page, browser }) => {
  const { context } = await inviteToCabinet(browser, '9');
  await smsLogin(page, '934182705');

  // Shartnomasiz — kabinet yopiq: mahsulot formasi ham imzo sahifasiga qaytaradi.
  await expect(page).toHaveURL(/\/wholesaler\/contract$/);
  await page.goto('/wholesaler/products/new');
  await expect(page).toHaveURL(/\/wholesaler\/contract$/);
  await expect(page.getByRole('button', { name: 'Shartnomani imzolash' })).toBeDisabled();

  await signContract(page);
  await expect(mainNav(page).getByRole('link')).toHaveText(CABINET_MENU);
  await page.goto('/wholesaler/products/new');
  await expect(pageTitle(page)).toHaveText('Mahsulot taklifi');
  await expect(page.getByText('Komissiya shartnomasi imzolanmagan')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Moderatsiyaga yuborish' })).toBeEnabled();
  await context.close();
});

test('TC3 + mezon: admin kiritgan optovik SMS bilan kiradi — o‘z rekvizitlari, faqat o‘z mahsulot va postavkalari', async ({ page, browser }) => {
  const { context } = await inviteToCabinet(browser, '8');
  await smsLogin(page, '901112233');
  await expect(page).toHaveURL(/\/wholesaler\/contract$/);
  // Admin kiritgan ma'lumot imzo sahifasida: nom, STIR, bank.
  await expect(page.getByText('Namuna Farm MChJ · STIR 307418570')).toBeVisible();
  await expect(page.getByText(/Namuna Bank ATB · hisob ···· 9002/)).toBeVisible();
  await signContract(page);

  await page.goto('/wholesaler/profile');
  const hero = page.getByTestId('profile-hero');
  await expect(hero).toContainText('Namuna Farm MChJ');
  await expect(page.getByTestId('profile-page')).toContainText('307418570');
  await expect(page.getByTestId('profile-page')).toContainText('Rahimova Gulnora Sobirovna');
  await expect(page.getByTestId('profile-page')).toContainText('K-2027/021');

  // Boshqa optovikning (Namuna Savdo) mahsuloti va postavkasi ko'rinmaydi.
  await page.goto('/wholesaler/products');
  await expect(page.getByText('Simsiz quloqchinlar')).toHaveCount(0);
  await page.goto('/wholesaler/shipments');
  await expect(page.getByText('P-0112')).toHaveCount(0);
  await page.goto('/wholesaler/products/501');
  await expect(page.getByTestId('product-not-found')).toBeVisible();
  await context.close();
});

test('TC3: Namuna Savdo (admin kiritgan, kabinet faol) — o‘z mahsulotlari va postavkalari, admin bilan bir xil', async ({ page }) => {
  await smsLogin(page, '900000002');
  await expect(page).toHaveURL(/\/wholesaler$/);
  await expect(pageTitle(page)).toHaveText('Bosh sahifa');
  await expect(mainNav(page).getByRole('link')).toHaveText(CABINET_MENU);

  await page.goto('/wholesaler/products');
  await expect(page.getByRole('tab', { name: 'Hammasi 13' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('link', { name: 'Simsiz quloqchinlar' }).first().click();
  await expect(page).toHaveURL(/\/wholesaler\/products\/501$/);
  // Admin kiritgan mahsulot (pilot): moderatsiya bosqichida «pilotda admin kiritgan».
  await expect(page.getByTestId('product-status-card')).toContainText('pilotda admin kiritgan');
  await page.goto('/wholesaler/shipments');
  await expect(page.getByText('P-0112').first()).toBeVisible();
});

test('TC2: panel ombor bilan mos — «Omborda», «sotuvga tayyor», «bandda» ombor qoldig‘i bilan bir xil', async ({ page, browser }) => {
  await smsLogin(page, '900000002');
  const stock = page.getByRole('region', { name: 'Tovar holati' });
  await expect(stock).toContainText('Omborda206dona');
  await expect(stock).toContainText('191 sotuvga tayyor · 15 bandda');

  // Ombor (FE-16) — o'sha 4 SKU: omborda 206, band 15, mavjud 191.
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await installMockApi(context, { reset: false });
  const warehouse = await context.newPage();
  await warehouse.goto('/login');
  await openStaffLogin(warehouse);
  await warehouse.getByLabel('Telefon raqami').fill('900000005');
  await warehouse.getByLabel('Parol').fill('Secure123');
  await warehouse.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(warehouse).toHaveURL(/\/warehouse$/);
  await warehouse.goto('/warehouse/stock');
  const kpis = warehouse.locator('[class*="kpi_"]');
  await expect(kpis.nth(0)).toContainText('206');
  await expect(kpis.nth(1)).toContainText('15');
  await expect(kpis.nth(2)).toContainText('191');
  await context.close();

  // Qoldiq sahifasi — SKU qatori ombordagi bilan bir xil (Simsiz quloqchinlar: 128 omborda, 8 band, 120 mavjud).
  await page.goto('/wholesaler/stock');
  const row = page.getByTestId('stock-sku-row').filter({ hasText: 'Simsiz quloqchinlar' });
  await expect(row).toContainText('128');
  await expect(row).toContainText('120');
});

test('TC4: mahsulot kartasidagi «Narx hisobi» — admin kalkulyatori (FE-13) qatorlari, so‘mda, tahrirsiz', async ({ page }) => {
  await smsLogin(page, '900000002');
  await page.goto('/wholesaler/products/511');
  const breakdown = page.getByTestId('pricing-breakdown');
  // admin-price.spec: tavsiya 251 000, zararsizlik 240 561, qat'iy pastki chegara 225 206.
  await expect(breakdown).toContainText('Tavsiya narx251 000 so‘m');
  await expect(breakdown).toContainText('Zararsizlik narxi240 561 so‘m');
  await expect(breakdown).toContainText('Qat’iy pastki chegara225 206 so‘m');
  await expect(breakdown.locator('input, textarea, select, [contenteditable="true"]')).toHaveCount(0);
});

/** TZ 2.3 nazorat jadvali (NRX-1/NRX-2): markazgacha, 3 kg gacha, sotuvchi haqi 65 000. */
const CONTROL_TABLE = [
  { base: '60000', floor: '143 634', breakeven: '158 989', recommended: '169 000', share: '26.0%' },
  { base: '100000', floor: '184 420', breakeven: '199 775', recommended: '210 000', share: '21.4%' },
  { base: '140000', floor: '225 206', breakeven: '240 561', recommended: '251 000', share: '18.3%' },
  { base: '200000', floor: '286 385', breakeven: '301 740', recommended: '312 000', share: '15.1%' },
  { base: '300000', floor: '388 350', breakeven: '403 705', recommended: '414 000', share: '11.8%' },
];

test('TC5: taklif formasida TZ 2.2 narxi (140 000) va 2.3 jadvalining 5 qatori → «Tizim hisobi» aynan shu qiymatlar', async ({ page }) => {
  await smsLogin(page, '900000002');
  await page.goto('/wholesaler/products/new');
  await expect(page.getByText('Bazaviy narxni yozing — tavsiya narx, mijoz narxi va taqsimot shu yerda chiqadi.')).toBeVisible();
  await page.getByRole('textbox', { name: 'Og‘irlik' }).fill('0.3');
  const breakdown = page.getByTestId('pricing-breakdown');
  for (const row of CONTROL_TABLE) {
    await page.getByRole('textbox', { name: 'Bazaviy narx' }).fill(row.base);
    await expect(breakdown).toContainText(`Tavsiya narx${row.recommended} so‘m`);
    await expect(breakdown).toContainText(`Zararsizlik narxi${row.breakeven} so‘m`);
    await expect(breakdown).toContainText(`Qat’iy pastki chegara${row.floor} so‘m`);
    await expect(breakdown).toContainText(`ulushi ${row.share}`);
  }
  // 2.2 taqsimoti (140 000): optovik 140 000, sotuvchi 65 000, qo'ng'iroq markazi 12 000, platforma xizmati 34 000.
  await page.getByRole('textbox', { name: 'Bazaviy narx' }).fill('140000');
  await expect(breakdown).toContainText('Tavsiya narx251 000 so‘m');
  await expect(page.getByText('140 000 so‘m').first()).toBeVisible();
  await expect(breakdown.locator('input, textarea, select')).toHaveCount(0);
});
