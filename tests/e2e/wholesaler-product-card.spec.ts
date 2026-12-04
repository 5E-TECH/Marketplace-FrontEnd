import { expect, test, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { addDays, tashkentDate } from '../../src/shared/lib/tashkentTime';
import { findClippedBlocks } from './support/layout';
import { installMockApi } from './support/mockApi';

/**
 * FE-23 (optovik-mahsulot-karta; BE-30, taklif §7–§9): holat kartasi va bosqichlar, «Narx va taqsimot» (NRX-2 — admin
 * kalkulyatori qatorlari, tahrirsiz), sotuv davri, qaytganlar, qoldiq (panel bilan bir xil), hujjatlar, postavka
 * arizasi; tekshiruvdagi, rad etilgan, admin qoralamasi, topilmagan va begona mahsulot; muddat < 60 kun banneri →
 * «Qaytarib olish so‘rovi». Mock: Namuna Savdo MChJ (900000002).
 */
test.beforeEach(async ({ context }) => {
  await installMockApi(context);
});

const toast = (page: Page) => page.locator('.ant-notification-notice').last();
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const statusCard = (page: Page) => page.getByTestId('product-status-card');

async function openCard(page: Page, id: string) {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill('900000002');
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/wholesaler$/);
  await page.goto(`/wholesaler/products/${id}`);
}

test.describe('kompyuter', () => {
  test.use({ viewport: { width: 1440, height: 1000 } });

  test('faol (501): bosqichlar, narx va taqsimot, sotuv davri, qaytganlar, qoldiq, hujjatlar', async ({ page }) => {
    await openCard(page, '501');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Simsiz quloqchinlar');
    await expect(statusCard(page)).toContainText('Elektronika · 0.3 kg · shtrix-kod 4780012345677');
    await expect(statusCard(page).getByRole('listitem')).toHaveText([
      /Moderatsiya.*bajarildi.*tasdiqlandi · pilotda admin kiritgan/,
      /Narx.*bajarildi.*262 000 so‘m/,
      /Ombor.*bajarildi.*birinchi postavka P-0088/,
      /Sotuv.*hozirgi bosqich/,
    ]);
    await expect(statusCard(page).getByRole('button', { name: 'Narx o‘zgartirish' })).toBeDisabled();

    // Narx va taqsimot — admin kalkulyatori (FE-13) qatorlari, so'mda, tahrirsiz; ustama chegarasi (maxSalePrice).
    const price = region(page, 'Narx va taqsimot');
    await expect(price).toContainText('Narx: Yashil');
    const breakdown = page.getByTestId('pricing-breakdown');
    await expect(breakdown).toContainText('Tasdiqlangan narx262 000 so‘m + 30 000 so‘m');
    await expect(breakdown).toContainText('Tavsiya narx251 000 so‘m');
    await expect(breakdown).toContainText('Zararsizlik narxi240 561 so‘m');
    await expect(breakdown).toContainText('Qat’iy pastki chegara225 206 so‘m');
    await expect(breakdown).toContainText('Platforma natijasi10 185 so‘m');
    await expect(price).toContainText('Siz — optovik');
    await expect(price).toContainText('Taqsimot — mijoz narxi 262 000 so‘m');
    await expect(price).toContainText('Sotuvchi sahifada narxni 287 000 so‘mgacha oshirishi mumkin');
    await expect(price.locator('input, textarea, select')).toHaveCount(0);

    // Sotuv (taklif §7): davr o'zgarsa — yangi so'rov, «to» bugun.
    const sales = region(page, 'Sotuv');
    await expect(sales).toContainText('Buyurtmalar102');
    await expect(sales).toContainText('Yetkazilgan63');
    await expect(sales).toContainText('Sotilish70%');
    await expect(sales).toContainText('8 680 000 so‘m');
    await expect(sales).toContainText('L-0912');
    const period = sales.getByRole('combobox', { name: 'Davr:' });
    const firstRange = await period.inputValue();
    const request = page.waitForRequest((item) => item.url().includes('/wholesaler/products/501/sales'));
    const options = await period.locator('option').allTextContents();
    await period.selectOption({ label: options[1] });
    const url = new URL((await request).url());
    expect(url.searchParams.get('to')).toBe(tashkentDate());
    expect(url.searchParams.get('from')).not.toBe(null);
    expect(await period.inputValue()).not.toBe(firstRange);

    // Qaytganlar (taklif §7) — hozirgi holat.
    const returns = region(page, 'Qaytganlar');
    await expect(returns).toContainText('L-1029');
    await expect(returns).toContainText('L-1044, L-1056');
    await expect(returns).toContainText('mijoz qaytardi, −140 000 so‘m teskari yozildi');

    // Qoldiq — panel (`/wholesaler/dashboard`) bilan bir xil: ro'yxatdagi «omborda 128 · band 8», mavjud 120.
    const stock = region(page, 'Qoldiq');
    await expect(stock).toContainText('120dona sotuvda bor');
    await expect(stock).toContainText('Omborda128');
    await expect(stock).toContainText('Bandda — buyurtmalarda8');
    await expect(stock).toContainText('Omborga kelmoqda100');
    await expect(stock).toContainText('P-0112 · bugun keladi');
    await expect(stock).toContainText('P-0097');

    // Hujjatlar — yopiq, «Ochish» 10 daqiqalik havola bilan.
    const docs = region(page, 'Hujjatlar');
    await expect(docs).toContainText('Muvofiqlik sertifikati.pdf');
    await expect(docs).toContainText('Admin ko‘rgan');
    const link = page.waitForResponse((response) => /\/wholesaler\/documents\/[^/]+\/link$/.test(new URL(response.url()).pathname));
    const popup = page.context().waitForEvent('page');
    await docs.getByRole('button', { name: 'Ochish' }).click();
    expect((await link).status()).toBe(200);
    await (await popup).close();

    await page.goto('/wholesaler/products');
    await expect(page.getByRole('table', { name: 'Mahsulotlar va holati' }).locator('tbody tr').filter({ hasText: 'Simsiz quloqchinlar' })).toContainText('omborda 128 · band 8');
  });

  test('faol (501): «Postavka arizasi» oynasi — xatolar, yuborish, xabar', async ({ page }) => {
    await openCard(page, '501');
    await statusCard(page).getByRole('button', { name: 'Postavka arizasi' }).click();
    const dialog = page.getByRole('dialog', { name: 'Postavka arizasi' });
    await expect(dialog).toContainText('Simsiz quloqchinlar');
    await expect(dialog).toContainText('Yaroqlilik muddati: kuzatilmaydi (Elektronika).');
    await expect(dialog.getByRole('link', { name: 'Bir nechta mahsulot — to‘liq forma' })).toHaveAttribute('href', '/wholesaler/shipments/new?product=501');
    await dialog.getByRole('button', { name: /Yuborish|Arizani yuborish/ }).click();
    await expect(dialog).toContainText('Miqdorni yozing — butun son, kamida 1');
    await expect(dialog).toContainText('Kelish sanasini tanlang — bugun yoki keyin');
    await dialog.getByLabel('Miqdor').fill('60');
    await dialog.getByLabel('Kelish sanasi').fill(addDays(tashkentDate(), 2));
    const sent = page.waitForRequest((item) => item.method() === 'POST' && item.url().endsWith('/api/v1/wholesaler/shipments'));
    await dialog.getByRole('button', { name: /Yuborish|Arizani yuborish/ }).click();
    expect((await sent).postDataJSON()).toEqual({ expectedAt: addDays(tashkentDate(), 2), items: [{ productId: '501', quantity: 60 }] });
    await expect(toast(page)).toContainText('arizasi yuborildi');
    await expect(dialog).toHaveCount(0);
  });

  test('tekshiruvdagi (506): bosqich — moderatsiya, tizim hisobi «Tasdiqlanmagan», sotuv va postavka yo‘q', async ({ page }) => {
    await openCard(page, '506');
    await expect(statusCard(page)).toContainText('Ko‘rib chiqilmoqda');
    await expect(statusCard(page)).toContainText('Uy-ro‘zg‘or · 1.6 kg · 32 × 14 × 17 sm');
    await expect(statusCard(page).getByRole('listitem').first()).toContainText('hozirgi bosqich');
    await expect(statusCard(page).getByRole('listitem').nth(1)).toContainText('tavsiya 221 000 — admin tasdiqlaydi');
    await expect(statusCard(page).getByRole('button', { name: 'Postavka arizasi' })).toHaveCount(0);
    await expect(region(page, 'Narx va taqsimot')).toContainText('tizim hisobi · admin hali tasdiqlamagan');
    await expect(region(page, 'Narx va taqsimot')).toContainText('Tasdiqlanmagan');
    await expect(page.getByTestId('pricing-breakdown')).toContainText('Mijoz ko‘radi221 000 so‘m + 30 000 so‘m');
    // Kutilayotgan kartada sotuv — o'ng ustunda bo'sh holat; qaytganlar yo'q; qoldiq — tushuntirish.
    await expect(region(page, 'Sotuv')).toContainText('Statistika yo‘q — birinchi buyurtma kelgach shu yerda chiqadi');
    await expect(region(page, 'Qaytganlar')).toHaveCount(0);
    await expect(region(page, 'Qoldiq')).toContainText('Omborda tovar yo‘q. Postavka faqat admin tasdiqlagan mahsulotga yuboriladi');
    await expect(region(page, 'Hujjatlar')).toContainText('Muvofiqlik sertifikati.pdf');
  });

  test('rad etilgan (507): sabab banneri va oynasi → «Yangi taklif sifatida tuzatish» (?from=507)', async ({ page }) => {
    await openCard(page, '507');
    await expect(statusCard(page)).toContainText('Rad etildi');
    await expect(statusCard(page)).toContainText('Biologik faol qo‘shimchalar · BAD');
    const banner = page.getByTestId('rejected-banner');
    await expect(banner).toContainText('Tavsifda «uyquni davolaydi» deyilgan');
    await expect(region(page, 'Narx va taqsimot')).toHaveCount(0);
    await banner.getByRole('button', { name: 'Rad sababini ochish' }).click();
    const dialog = page.getByRole('dialog', { name: 'Magniy B6 kapsulalari rad etildi' });
    await expect(dialog).toContainText('admin ·');
    await dialog.getByRole('button', { name: 'Yangi taklif sifatida tuzatish' }).click();
    await expect(page).toHaveURL(/\/wholesaler\/products\/new\?from=507$/);
    await expect(page.getByRole('textbox', { name: 'Nomi' })).toHaveValue('Magniy B6 kapsulalari');
  });

  test('admin qoralamasi (508), topilmagan va boshqa optovikning mahsuloti', async ({ page }) => {
    const other = { ...db.adminProducts.find((item) => item.id === '501')!, id: '777', shopId: '8', name: 'Boshqa optovik tovari' };
    db.adminProducts.push(other);
    await openCard(page, '508');
    await expect(statusCard(page)).toContainText('Qoralama');
    await expect(statusCard(page)).toContainText('admin to‘ldirayotgan qoralama · bazaviy narx 300 000 so‘m');
    await expect(page.getByTestId('pricing-breakdown')).toContainText('Mijoz ko‘radi414 000 so‘m + 52 000 so‘m');
    await expect(page.getByTestId('pricing-breakdown')).toContainText('alohida rejim');

    for (const id of ['99999', '777']) {
      await page.goto(`/wholesaler/products/${id}`);
      const missing = page.getByTestId('product-not-found');
      await expect(missing).toContainText('Mahsulot topilmadi');
      await expect(missing).toContainText('U o‘chirilgan yoki boshqa optovikka tegishli.');
      await expect(page.getByText('Boshqa optovik tovari')).toHaveCount(0);
    }
    await page.getByRole('link', { name: 'Mahsulotlarga qaytish' }).click();
    await expect(page).toHaveURL(/\/wholesaler\/products$/);
  });

  test('muddat < 60 kun (511): banner → «Qaytarib olish so‘rovi» — miqdor tekshiruvi, yuborish, takror so‘rov rad', async ({ page, context }) => {
    await context.addCookies([{ name: 'mockStockScenario', value: 'stock-expiry', url: 'http://127.0.0.1:5273' }]);
    await openCard(page, '511');
    const banner = page.getByTestId('expiry-banner');
    await expect(banner).toContainText('P-0120-2 sotuvga chiqmadi — muddatiga 50 kun qoldi');
    await expect(banner).toContainText('60 dona: hisobdan chiqarish yoki qaytarib olish — admin bilan.');
    await banner.getByRole('button', { name: 'Qaytarib olish so‘rovi' }).click();

    const dialog = page.getByTestId('lot-return-dialog');
    await expect(dialog).toContainText('Partiya P-0120-2 · admin ko‘rib chiqadi');
    await expect(dialog).toContainText('P-0120-2 · omborda 60 dona');
    const quantity = dialog.getByRole('textbox', { name: /Miqdor/ });
    await expect(quantity).toHaveValue('60');
    for (const value of ['0', '61']) {
      await quantity.fill(value);
      await dialog.getByRole('button', { name: 'So‘rov yuborish' }).click();
      await expect(dialog).toContainText('Miqdorni yozing — 1 dan 60 gacha butun son');
      await expect(quantity).toHaveAttribute('aria-invalid', 'true');
    }
    await quantity.fill('60');
    await dialog.getByRole('textbox', { name: /Izoh/ }).fill('Vakilimiz olib ketadi');
    const sent = page.waitForRequest((item) => item.method() === 'POST' && item.url().includes('/wholesaler/stock/lots/120-2/return-request'));
    await dialog.getByRole('button', { name: 'So‘rov yuborish' }).click();
    expect((await sent).postDataJSON()).toEqual({ quantity: 60, comment: 'Vakilimiz olib ketadi' });
    await expect(toast(page)).toContainText('So‘rov yuborildi');
    await expect(toast(page)).toContainText('P-0120-2 · 60 dona');
    await expect(dialog).toHaveCount(0);

    // Bitta partiyaga bitta ochiq so'rov — takrori 409, sabab oynada; izohsiz — `comment` yuborilmaydi.
    await banner.getByRole('button', { name: 'Qaytarib olish so‘rovi' }).click();
    const again = page.waitForRequest((item) => item.method() === 'POST' && item.url().includes('/return-request'));
    await dialog.getByRole('button', { name: 'So‘rov yuborish' }).click();
    expect((await again).postDataJSON()).toEqual({ quantity: 60 });
    await expect(dialog.getByRole('alert')).toContainText('So‘rov yuborilmadi');
    await expect(dialog.getByRole('alert')).toContainText('Bu partiya bo‘yicha so‘rov allaqachon yuborilgan');
    await dialog.getByRole('button', { name: 'Bekor qilish' }).click();
    await expect(dialog).toHaveCount(0);
  });
});

test.describe('telefon', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('karta (501) va muddat banneri (511) telefonda — ekrandan chiqmaydi, havola 44 px', async ({ page, context }) => {
    await openCard(page, '501');
    await expect(page.getByTestId('pricing-breakdown')).toBeVisible();
    await expect(region(page, 'Qoldiq')).toContainText('Omborda128');
    expect((await findClippedBlocks(page)).filter((block) => !/^div\._bar_/.test(block))).toEqual([]);

    await context.addCookies([{ name: 'mockStockScenario', value: 'stock-expiry', url: 'http://127.0.0.1:5273' }]);
    await page.goto('/wholesaler/products/511');
    const link = page.getByTestId('expiry-banner').getByRole('button', { name: 'Qaytarib olish so‘rovi' });
    await expect(link).toBeVisible();
    expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    expect((await findClippedBlocks(page)).filter((block) => !/^div\._bar_/.test(block))).toEqual([]);
    await link.click();
    await expect(page.getByTestId('lot-return-dialog')).toBeVisible();
  });
});
