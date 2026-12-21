import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { findClippedBlocks } from './support/layout';
import { installMockApi } from './support/mockApi';

/**
 * FE-23 (optovik-qoldiq; BE-30 panel + taklif §8–§9): raqamlar panel bilan bir xil, SKU jadvali va chiplar, partiyalar,
 * brak va OT-000001 akti, harakatlar jurnali filtrlari, CSV, sanalayotgan postavka, «Qaytarib olish so‘rovi» va dizayn
 * holatlari (`mockStockScenario` cookie). Taklif endpointi yo'q (404) — blok yashiriladi. Mock: Namuna Savdo MChJ.
 */
test.beforeEach(async ({ context }) => {
  // Kirish (SMS) + bir necha sahifa — umumiy dev server band bo‘lganda 30 s yetmaydi.
  test.setTimeout(60_000);
  await installMockApi(context);
});

const toast = (page: Page) => page.locator('.ant-notification-notice').last();
const moves = (page: Page) => page.getByTestId('stock-moves');

async function smsLogin(page: Page, phone = '900000002') {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/wholesaler$/);
}

async function openStock(page: Page) {
  await smsLogin(page);
  await page.goto('/wholesaler/stock');
  await expect(page.getByTestId('stock-page')).toBeVisible();
}

/**
 * Sahifa ekranga sig'adimi (`findClippedBlocks`). Telefonning pastki amal paneli (`PageActionBar`, sticky) main
 * paddingidan ataylab chiqadi (to'liq kenglik, karkas-E 4.4) — u hisobga olinmaydi.
 */
async function clippedBlocks(page: Page): Promise<string[]> {
  const bars = await page.evaluate(() => [...document.querySelectorAll('[data-app-main] > *, [data-app-main] > * > *')]
    .filter((node) => getComputedStyle(node).position === 'sticky' && getComputedStyle(node).bottom === '0px')
    .map((node) => `${node.tagName.toLowerCase()}.${String(node.className).split(' ')[0]} `));
  return (await findClippedBlocks(page)).filter((entry) => !bars.some((bar) => entry.startsWith(bar)));
}

const scenario = (context: BrowserContext, value: string) =>
  context.addCookies([{ name: 'mockStockScenario', value, url: test.info().project.use.baseURL }]);

test.describe('kompyuter', () => {
  test.use({ viewport: { width: 1440, height: 1000 } });

  test('raqamlar panel bilan bir xil; SKU jadvali, chiplar va jami', async ({ page }) => {
    await smsLogin(page);
    const panel = page.getByRole('region', { name: 'Tovar holati' });
    await expect(panel).toContainText('Omborda206dona');
    await expect(panel).toContainText('191 sotuvga tayyor · 15 bandda');

    await page.goto('/wholesaler/stock');
    const kpis = page.getByTestId('stock-kpis');
    await expect(kpis).toContainText(/Omborda\s*206\s*dona/);
    await expect(kpis).toContainText('191 sotuvda bor · 15 bandda');
    await expect(kpis).toContainText(/Omborga kelmoqda\s*210\s*dona/);
    await expect(kpis).toContainText('3 postavka: P-0111, P-0112, P-0113');
    await expect(kpis).toContainText(/Brak\s*4\s*dona/);

    const rows = page.getByTestId('stock-sku-row');
    await expect(rows).toHaveCount(4);
    await expect(rows.filter({ hasText: 'Simsiz quloqchinlar' })).toContainText('128');
    await expect(rows.filter({ hasText: 'Simsiz quloqchinlar' })).toContainText(/100\s*P-0112/);
    const sku = page.getByTestId('stock-sku');
    await expect(sku.getByRole('row', { name: /^Jami · 4 SKU/ })).toContainText(/206\s*15\s*191/);

    await sku.getByRole('button', { name: /Sotuvda 0/ }).click();
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Bolalar termos shishasi');
    await expect(rows.first()).toContainText('tugagan');
    await sku.getByRole('button', { name: /Sotuvda 0/ }).click();
    await sku.getByRole('button', { name: /Brak bor/ }).click();
    await expect(rows).toHaveCount(3);
    await sku.getByRole('button', { name: /Brak bor/ }).click();
    await sku.getByRole('combobox', { name: 'Mahsulot:' }).selectOption({ label: 'Elektr choynak' });
    await expect(rows).toHaveCount(1);
    await rows.first().getByRole('link', { name: /Elektr choynak/ }).click();
    await expect(page).toHaveURL(/\/wholesaler\/products\/503$/);
  });

  test('bannerlar: tugagan SKU va sanalayotgan P-0112; partiyalar, brak va OT-000001 akti', async ({ page }) => {
    await openStock(page);
    await expect(page.getByTestId('stock-soldout-banner')).toContainText('Bolalar termos shishasi — sotuvda bor 0');
    await expect(page.getByTestId('stock-soldout-banner')).toContainText('P-0113 bilan 60 dona kelmoqda');
    const counting = page.getByTestId('stock-counting-banner');
    await expect(counting).toContainText('P-0112 sanalmoqda — Simsiz quloqchinlar');
    await expect(counting).toContainText('100 e’lon, 98 sanaldi, 2 brak. Qabul yakunlangach 98 dona sotuvga qo‘shiladi: 120 → 218.');

    const lots = page.getByTestId('stock-lot-row');
    await expect(lots).toHaveCount(7);
    await expect(lots.first()).toContainText(/sanalmoqda\s*98 \/ 100 · 2 brak/);
    await expect(lots.filter({ hasText: 'P-0098' })).toContainText('61 / 63');
    await expect(lots.filter({ hasText: 'P-0088' })).toContainText('tugagan');
    await lots.filter({ hasText: 'P-0110' }).getByRole('button', { name: 'P-0110' }).click();
    const lotDialog = page.getByTestId('stock-lot-dialog');
    await expect(lotDialog).toContainText('Partiya P-0110');
    await expect(lotDialog).toContainText('Elektr choynak');
    await lotDialog.getByRole('button', { name: 'Yopish' }).last().click();
    await expect(lotDialog).toBeHidden();

    const defects = page.getByTestId('stock-defects');
    await expect(defects).toContainText('4 dona · hali qaytarilmagan');
    await expect(defects.getByRole('listitem')).toHaveCount(3);
    await expect(defects).toContainText('«2 ta shishaning qopqog‘i singan»');
    await expect(defects).toContainText('OT-000001 topshirish akti tayyor');
    const act = page.waitForEvent('download');
    await defects.getByRole('button', { name: 'Aktni ochish (PDF)' }).click();
    expect((await act).suggestedFilename()).toBe('optovikka-topshirish-akti_OT-000001.pdf');

    await counting.getByRole('link', { name: 'Postavkani ochish' }).click();
    await expect(page).toHaveURL(/\/wholesaler\/shipments\/112$/);
  });

  test('harakatlar jurnali: tur, mahsulot va davr filtrlari; qator — manba oynasi', async ({ page }) => {
    await openStock(page);
    const rows = page.getByTestId('stock-move-row');
    await expect(rows).toHaveCount(9);
    await expect(moves(page)).toContainText('9 ta harakat · yangisi tepada');
    await moves(page).getByRole('combobox', { name: 'Harakat turi:' }).selectOption({ label: 'Kirim' });
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('P-0110 · qabul qilindi');
    await moves(page).getByRole('combobox', { name: 'Harakat turi:' }).selectOption({ label: 'Barchasi' });
    await moves(page).getByRole('combobox', { name: 'Mahsulot:' }).selectOption({ label: 'Bolalar termos shishasi' });
    await expect(rows).toHaveCount(2);
    await moves(page).getByRole('combobox', { name: 'Mahsulot:' }).selectOption({ label: 'Barchasi' });
    await moves(page).getByRole('combobox', { name: 'Davr:' }).selectOption({ label: 'Oxirgi 7 kun' });
    await expect.poll(async () => rows.count()).toBeGreaterThan(9);

    await moves(page).getByRole('combobox', { name: 'Davr:' }).selectOption({ index: 0 });
    await expect(rows).toHaveCount(9);
    await rows.filter({ hasText: 'P-0110' }).getByRole('button', { name: 'P-0110' }).click();
    const source = page.getByTestId('stock-source-dialog');
    await expect(source).toContainText('Elektr choynak');
    await expect(source).toContainText('P-0110');
    await page.keyboard.press('Escape');
    await expect(source).toBeHidden();
  });

  test('CSV eksport: SKU qoldig‘i yoki harakatlar — UTF-8 fayl', async ({ page }) => {
    await openStock(page);
    await page.getByTestId('stock-csv').click();
    const dialog = page.getByTestId('stock-csv-dialog');
    await expect(dialog).toBeVisible();
    const sku = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Yuklab olish' }).click();
    const file = await sku;
    expect(file.suggestedFilename()).toMatch(/\.csv$/);
    expect(await file.path()).toBeTruthy();
    await expect(toast(page)).toContainText('saqlandi');

    await page.getByTestId('stock-csv').click();
    await dialog.getByRole('radio', { name: /Harakatlar/ }).check();
    const movesFile = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Yuklab olish' }).click();
    expect((await movesFile).suggestedFilename()).toMatch(/\.csv$/);
  });

  test('taklif endpointi yo‘q (404) — jurnal bloki yashiriladi, qolgani ishlaydi; CSV da harakatlar yopiq', async ({ page }) => {
    await page.route('**/api/v1/wholesaler/stock/movements**', (route) => route.fulfill({ status: 404, json: { statusCode: 404, message: 'Cannot GET', error: 'Not Found' } }));
    await openStock(page);
    await expect(page.getByTestId('stock-sku-row')).toHaveCount(4);
    await expect(page.getByTestId('stock-lots')).toBeVisible();
    await expect(moves(page)).toHaveCount(0);
    await page.getByTestId('stock-csv').click();
    await expect(page.getByTestId('stock-csv-dialog').getByRole('radio', { name: /Harakatlar/ })).toBeDisabled();
  });

  test('muddat < 60 kun (holatlar 1.3): sotuvdan chiqarilgan partiya — qaytarib olish so‘rovi, ikkinchisi rad', async ({ page, context }) => {
    await scenario(context, 'stock-expiry');
    await openStock(page);
    const banner = page.getByTestId('stock-withdrawn-banner');
    await expect(banner).toContainText('P-0120-2 sotuvdan chiqarildi — muddatiga 50 kun qoldi');
    await expect(banner).toContainText('60 dona sotuvga chiqmaydi');
    // «Muddat < 60 kun» chipi — partiyalar muddat jadvali.
    await page.getByTestId('stock-sku').getByRole('button', { name: /Muddat < 60 kun/ }).click();
    await expect(page.getByTestId('stock-expiry-table')).toContainText('P-0120-2');

    await banner.getByRole('button', { name: 'Qaytarib olish so‘rovi' }).click();
    const dialog = page.getByRole('dialog', { name: 'Qaytarib olish so‘rovi' });
    await expect(dialog).toContainText('P-0120-2');
    const quantity = dialog.getByRole('textbox', { name: /Miqdor/ });
    await expect(quantity).toHaveValue('60');
    await quantity.fill('61');
    await dialog.getByRole('button', { name: 'So‘rov yuborish' }).click();
    await expect(dialog).toContainText('Miqdorni yozing — 1 dan 60 gacha butun son');
    await quantity.fill('40');
    await dialog.getByRole('textbox', { name: /Izoh/ }).fill('Vakilimiz juma kuni olib ketadi');
    const sent = page.waitForRequest((request) => request.method() === 'POST' && request.url().includes('/stock/lots/120-2/return-request'));
    await dialog.getByRole('button', { name: 'So‘rov yuborish' }).click();
    expect((await sent).postDataJSON()).toEqual({ quantity: 40, comment: 'Vakilimiz juma kuni olib ketadi' });
    await expect(toast(page)).toContainText('So‘rov yuborildi');
    await expect(dialog).toBeHidden();

    await banner.getByRole('button', { name: 'Qaytarib olish so‘rovi' }).click();
    await dialog.getByRole('button', { name: 'So‘rov yuborish' }).click();
    await expect(dialog).toContainText('Bu partiya bo‘yicha so‘rov allaqachon yuborilgan');
  });

  test('holatlar: muddat yaqin (1.4), bo‘sh (1.1) va yuklanmadi (1.7)', async ({ page, context }) => {
    await scenario(context, 'stock-warning');
    await openStock(page);
    await expect(page.getByTestId('stock-warning-banner')).toContainText('P-0120-1 muddati yaqinlashmoqda');
    await expect(page.getByTestId('stock-warning-banner').getByRole('button', { name: 'Qaytarib olish so‘rovi' })).toBeVisible();

    await scenario(context, 'stock-empty');
    await page.reload();
    await expect(page.getByTestId('stock-empty')).toBeVisible();
    await expect(page.getByTestId('stock-sku-row')).toHaveCount(0);

    await scenario(context, 'stock-error');
    await page.reload();
    await expect(page.getByTestId('stock-error')).toBeVisible();
    await expect(page.getByTestId('stock-error').getByRole('button', { name: /Qayta urinish/ })).toBeVisible();
  });
});

test.describe('planshet', () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  test('sahifa ekranga sig‘adi', async ({ page }) => {
    await openStock(page);
    await expect(page.getByTestId('stock-sku-row')).toHaveCount(4);
    await expect(page.getByTestId('stock-move-row').first()).toBeVisible();
    expect(await clippedBlocks(page)).toEqual([]);
  });
});

test.describe('telefon', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('ro‘yxatlar va jurnal filtrlari varaqda', async ({ page }) => {
    await openStock(page);
    await expect(page.getByTestId('stock-move-item')).toHaveCount(9);
    expect(await clippedBlocks(page)).toEqual([]);
    await moves(page).getByRole('button', { name: /Filtrlar/ }).click();
    const sheet = page.getByTestId('stock-filter-sheet');
    await sheet.getByLabel('Harakat turi').selectOption({ label: 'Kirim' });
    await sheet.getByRole('button', { name: /harakatni ko‘rsatish/ }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByTestId('stock-move-item')).toHaveCount(1);
    await expect(page.getByTestId('stock-move-item')).toContainText('Elektr choynak');
  });
});
