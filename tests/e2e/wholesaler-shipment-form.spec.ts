import { expect, test, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { addDays, tashkentDate } from '../../src/shared/lib/tashkentTime';
import { findClippedBlocks } from './support/layout';
import { installMockApi } from './support/mockApi';

/**
 * FE-23 (optovik-postavka-yangi; BE-30 `POST /wholesaler/shipments`): bir arizada bir nechta tasdiqlangan mahsulot,
 * forma xatolari, takror va tasdiqlanmagan mahsulot, muddatli kategoriyada partiya va yaroqlilik muddati (taklif §6),
 * tasdiq oynasi, ro'yxatda yangi ariza va aloqa uzilganda «Qayta yuborish». Mock: Namuna Savdo MChJ (900000002).
 */
test.beforeEach(async ({ context }) => {
  await installMockApi(context);
});

const rows = (page: Page) => page.getByTestId('ship-new-row');
const alert = (page: Page) => page.getByTestId('ship-new-alert');
const submit = (page: Page) => page.getByTestId('ship-new-submit');
const toast = (page: Page) => page.locator('.ant-notification-notice').last();
const dots = (iso: string) => iso.split('-').reverse().join('.');

async function openForm(page: Page, query = '') {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill('900000002');
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/wholesaler$/);
  await page.goto(`/wholesaler/shipments/new${query}`);
  await expect(page.getByTestId('ship-new-form')).toBeVisible();
}

/** Variantni tanlaydi va ro'yxat yopilishini kutadi — yopilayotgan ro'yxat keyingi qatorning variantlari bilan to'qnashmasin. */
async function choose(page: Page, name: string) {
  const option = page.getByRole('option', { name: new RegExp(`^${name}`) });
  await option.click();
  await expect(option).toBeHidden();
}

async function pick(page: Page, index: number, name: string) {
  await rows(page).nth(index).getByRole('combobox').click();
  await choose(page, name);
}

const quantity = (page: Page, index: number) => rows(page).nth(index).getByRole('textbox', { name: /Miqdor/ });
const arrival = (page: Page) => page.getByRole('textbox', { name: 'Kelish sanasi' });

test.describe('kompyuter', () => {
  test.use({ viewport: { width: 1440, height: 1000 } });

  test('xatolar: bo‘sh forma, o‘tgan sana, takror va tasdiqlanmagan mahsulot', async ({ page }) => {
    await openForm(page);
    await submit(page).click();
    await expect(alert(page)).toContainText('Ariza yuborilmadi');
    await expect(alert(page)).toContainText('3 ta maydonni to‘ldiring');
    await expect(rows(page).first()).toContainText('Mahsulotni tanlang.');
    await expect(rows(page).first()).toContainText('Miqdorni kiriting: 1 dan 1 000 000 gacha.');

    await arrival(page).fill(dots(addDays(tashkentDate(), -1)));
    await arrival(page).press('Tab');
    await expect(page.getByText(`Kelish sanasi bugundan (${dots(tashkentDate())}) oldin bo‘lmaydi.`)).toBeVisible();

    // Tasdiqlanmagan mahsulot tanlovda — o'chirilgan, sababi bilan.
    await rows(page).first().getByRole('combobox').click();
    const review = page.getByRole('option', { name: /^Bug‘li dazmol/ });
    await expect(review).toHaveAttribute('aria-disabled', 'true');
    await expect(review).toContainText('Tasdiqlanmaguncha postavka qilib bo‘lmaydi');
    await choose(page, 'Simsiz quloqchinlar');
    await quantity(page, 0).fill('100');

    // Ikkinchi qatorda o'sha mahsulot — «· 1-qatorda», tanlansa xato.
    await page.getByRole('button', { name: 'Yana mahsulot qo‘shish' }).click();
    await expect(rows(page)).toHaveCount(2);
    await expect(rows(page).nth(1).getByRole('combobox')).toBeFocused();
    await rows(page).nth(1).getByRole('combobox').click();
    await expect(page.getByRole('option', { name: /^Simsiz quloqchinlar/ })).toContainText('· 1-qatorda');
    await choose(page, 'Simsiz quloqchinlar');
    await quantity(page, 1).fill('20');
    await submit(page).click();
    await expect(rows(page).nth(1)).toContainText('Bu mahsulot 1-qatorda bor — miqdorni o‘sha qatorga yozing.');

    await rows(page).nth(1).getByRole('button', { name: '2-qatorni olib tashlash' }).click();
    await expect(rows(page)).toHaveCount(1);
  });

  test('yuborish: tasdiq oynasi → «E’lon qilindi», ro‘yxatda belgilangan, xabardan kartaga', async ({ page }) => {
    await openForm(page);
    await pick(page, 0, 'Simsiz quloqchinlar');
    await quantity(page, 0).fill('100');
    await page.getByRole('button', { name: 'Yana mahsulot qo‘shish' }).click();
    await pick(page, 1, 'Oshxona tarozisi');
    await quantity(page, 1).fill('50');
    const tomorrow = addDays(tashkentDate(), 1);
    await arrival(page).fill(dots(tomorrow));
    await page.getByRole('textbox', { name: 'Izoh' }).fill('Haydovchi Akmal olib keladi');
    await expect(page.getByTestId('ship-new-form')).toContainText('2 mahsulot · 150 dona');

    await submit(page).click();
    const dialog = page.getByRole('dialog', { name: 'Arizani yuborasizmi?' });
    await expect(dialog).toContainText('2 mahsulot · 150 dona');
    await expect(dialog).toContainText(dots(tomorrow));
    const sent = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/api/v1/wholesaler/shipments'));
    await dialog.getByRole('button', { name: 'Yuborish' }).click();
    const body = (await sent).postDataJSON() as Record<string, unknown>;
    // Muddatsiz kategoriya — partiya va muddat yuborilmaydi (backend ortiqcha maydonni rad etadi).
    expect(body).toEqual({
      expectedAt: tomorrow,
      note: 'Haydovchi Akmal olib keladi',
      items: [{ productId: '501', quantity: 100 }, { productId: '502', quantity: 50 }],
    });

    await expect(page).toHaveURL(/\/wholesaler\/shipments$/);
    await expect(toast(page)).toContainText('yuborildi');
    await expect(page.locator('tr[data-selected]')).toContainText('Simsiz quloqchinlar va yana 1 ta');
    await expect(page.locator('tr[data-selected]')).toContainText('hozir');
    await toast(page).getByRole('button', { name: 'Postavkani ochish' }).click();
    await expect(page).toHaveURL(/\/wholesaler\/shipments\/\d+$/);
    await expect(page.getByTestId('shipment-status-card')).toContainText('E’lon qilindi');
  });

  test('muddatli kategoriya (taklif §6): partiya va muddat — majburiy muddat, 60 kundan kam ogohlantirish, so‘rovda', async ({ page }) => {
    const scale = db.adminProducts.find((item) => item.id === '502');
    const category = db.categories.find((item) => item.id === scale?.categoryId);
    if (category) category.expiryTracked = true;
    await openForm(page);
    await pick(page, 0, 'Oshxona tarozisi');
    await quantity(page, 0).fill('40');
    const tomorrow = addDays(tashkentDate(), 1);
    await arrival(page).fill(dots(tomorrow));
    await expect(rows(page).first()).toContainText('yaroqlilik muddati kuzatiladi');
    // Partiya va muddat — mahsulot qatori ostidagi blok.
    const form = page.getByTestId('ship-new-form');
    const expiry = form.getByRole('textbox', { name: /Yaroqlilik muddati/ });
    await expect(expiry).toBeVisible();

    await submit(page).click();
    await expect(form).toContainText('Yaroqlilik muddatini kiriting');
    await expect(alert(page)).toContainText('1 ta maydonni to‘ldiring');

    const short = addDays(tomorrow, 30);
    await expiry.fill(dots(short));
    await form.getByRole('textbox', { name: /Partiya/ }).fill('B-77');
    await expect(form).toContainText('Kelish kunida muddatga 30 kun qoladi — 60 kundan kam');
    await expect(form).toContainText(`Sotuvga chiqishi uchun muddat kamida ${dots(addDays(tomorrow, 60))} bo‘lsin.`);

    await submit(page).click();
    const sent = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/api/v1/wholesaler/shipments'));
    await page.getByRole('dialog').getByRole('button', { name: 'Yuborish' }).click();
    expect(((await sent).postDataJSON() as { items: unknown[] }).items).toEqual([{ productId: '502', quantity: 40, batch: 'B-77', expiryDate: short }]);
    await expect(page).toHaveURL(/\/wholesaler\/shipments$/);
  });

  test('aloqa uzildi: kiritilganlar saqlanadi, «Qayta yuborish» bilan yuboriladi', async ({ page }) => {
    await openForm(page, '?product=503');
    await expect(rows(page).first().getByRole('combobox')).toContainText('Elektr choynak');
    await quantity(page, 0).fill('12');
    await arrival(page).fill(dots(addDays(tashkentDate(), 2)));

    await page.route('**/api/v1/wholesaler/shipments', (route) => (route.request().method() === 'POST' ? route.abort('internetdisconnected') : route.fallback()));
    await submit(page).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Yuborish' }).click();
    await expect(alert(page)).toContainText('Aloqa uzildi — ariza yuborilmadi');
    await expect(submit(page)).toHaveText(/Qayta yuborish/);
    await expect(quantity(page, 0)).toHaveValue('12');

    await page.unroute('**/api/v1/wholesaler/shipments');
    await submit(page).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Yuborish' }).click();
    await expect(page).toHaveURL(/\/wholesaler\/shipments$/);
  });

  test('tasdiqlangan mahsulot yo‘q — ariza yopiq, mahsulot taklif qilishga yo‘l', async ({ page }) => {
    db.adminProducts.filter((item) => item.shopId === '7' && item.status === 'ACTIVE').forEach((item) => { item.status = 'PENDING_REVIEW'; });
    await page.goto('/login');
    await page.getByLabel('Telefon raqami').fill('900000002');
    await page.getByRole('button', { name: 'Kod olish' }).click();
    await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
    await page.getByRole('button', { name: 'Kirish', exact: true }).click();
    await page.goto('/wholesaler/shipments/new');
    await expect(page.getByTestId('ship-new-blocked')).toBeVisible();
    await expect(page.getByTestId('ship-new-form')).toHaveCount(0);
  });
});

test.describe('telefon', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('qator ustma-ust, ekrandan chiqmaydi; tasdiq oynasi va yuborish', async ({ page }) => {
    await openForm(page);
    await pick(page, 0, 'Simsiz quloqchinlar');
    await quantity(page, 0).fill('30');
    // Telefonda — tizimning sana tanlovi (`type=date`).
    await page.getByLabel('Kelish sanasi').fill(addDays(tashkentDate(), 1));
    expect(await findClippedBlocks(page)).toEqual([]);
    const row = await rows(page).first().boundingBox();
    expect(row && row.width).toBeLessThanOrEqual(390);
    await submit(page).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Yuborish' }).click();
    await expect(page).toHaveURL(/\/wholesaler\/shipments$/);
  });
});
