import { expect, test, type Browser, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { bookMockLead } from '../../src/mocks/handlers/operator';
import { openStaffLogin } from './support/auth';
import { findClippedBlocks } from './support/layout';
import { installMockApi } from './support/mockApi';

/**
 * FE-29, QA 12-16: admin mahsulot kartasi «Offer» → «Upsell juftligi» bloki va «Mahsulot tanlash» oynasi
 * (`PUT /admin/products/{id}/upsell-pair`, BE-45). Juftlik operator ekraniga (`GET /operator/leads/{id}/upsell`) shu
 * mock bazadan o'tadi: Sarvar (L-1275) — elektr choynak 503 (juftliksiz), Aziza (L-1284) — quloqchin 501 (juftligi
 * oshxona tarozisi 502). Xato matnlari real backend (be908a7) javobidan.
 */
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  await installMockApi(context);
});

const CONFLICT = 'Juftlik mahsuloti sotuvchilarga ochiq emas (arxivda, rad etilgan yoki CPA o‘chirilgan)';
/** UI matnida ichki belgilar bo'lmasin (EQ-14 javoblari: vaqt oynasi yo'q, «yana bir dona» yo'q). */
const INTERNAL = /\[taklif\]|EQ-\d|\bTZ\b|BE-\d|FE-\d|API da yo‘q|09:00|18:00|yana bir dona/i;

async function signIn(page: Page, phone: string, home?: RegExp) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  if (home) await expect(page).toHaveURL(home);
  else await expect(page).not.toHaveURL(/\/login/);
}

async function openOffer(page: Page, productId: string) {
  await signIn(page, '900000007', /\/admin\/moderation$/);
  await page.goto(`/admin/products/${productId}?tab=offer`);
  await expect(block(page)).toBeVisible();
}

/** Operator — boshqa kontekstda, o'sha mock baza bilan (admin o'zgartirgani ko'rinadi). */
async function operatorPage(browser: Browser, baseURL: string | undefined) {
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block', viewport: { width: 1440, height: 1000 } });
  await installMockApi(context, { reset: false });
  const page = await context.newPage();
  await signIn(page, '900000003', /\/operator$/);
  const online = page.getByRole('radio', { name: 'Onlayn' });
  await online.click();
  await expect(online).toHaveAttribute('aria-checked', 'true');
  return { page, close: () => context.close() };
}

async function openOrder(page: Page, name: string) {
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).first().click();
  await expect(page.getByTestId('lead-card').getByRole('heading', { level: 2 })).toContainText(name);
  await page.keyboard.press('Alt+1');
  await expect(page.getByTestId('order-form')).toBeVisible();
}

const block = (page: Page) => page.getByTestId('upsell-pair');
const dialog = (page: Page) => page.getByTestId('upsell-pair-dialog');
const removeDialog = (page: Page) => page.getByTestId('upsell-pair-remove-dialog');
const saveError = (page: Page) => page.getByTestId('upsell-pair-save-error');
const operatorBlock = (page: Page) => page.getByTestId('order-form').getByTestId('upsell-block');
const product = (id: string) => {
  const found = db.adminProducts.find((item) => item.id === id);
  if (!found) throw new Error(`Mock mahsulot yo‘q: ${id}`);
  return found;
};

async function pick(page: Page, name: string) {
  await dialog(page).getByRole('combobox', { name: 'Taklif qilinadigan mahsulot' }).click();
  await page.getByRole('searchbox', { name: 'Mahsulot qidirish' }).fill(name);
  await page.getByRole('option', { name: new RegExp(`^${name}`) }).click();
  await expect(dialog(page).getByRole('combobox', { name: 'Taklif qilinadigan mahsulot' })).toHaveText(name);
}

test('QA 12-16: admin juftlik qo‘yadi — saqlanadi, blokda chiqadi, operator lid kartasida taklif', async ({ page, browser, baseURL }) => {
  await openOffer(page, '503');
  // Desktop doskasi: blok yon ustunda — «Narx — sotuvchi ko‘radi» va «Offer natijalari» orasida.
  const sideTitles = await page.locator('section:has(> div > div > h2)').evaluateAll((nodes) => nodes.map((node) => node.querySelector('h2')?.textContent ?? ''));
  const at = sideTitles.indexOf('Upsell juftligi');
  expect(sideTitles.slice(at - 1, at + 2)).toEqual(['Narx — sotuvchi ko‘radi', 'Upsell juftligi', 'Offer natijalari']);
  await expect(page.getByText('FE-29 (M2)')).toHaveCount(0);
  await expect(block(page)).toContainText('Juftlik tanlanmagan');
  await expect(block(page)).toContainText('Operator qo‘ng‘iroqda shu mahsulot bilan boshqa tovar taklif qiladi.');

  await block(page).getByRole('button', { name: 'Juftlik qo‘shish' }).click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page)).toContainText('Elektr choynak bilan taklif qilinadi');
  // Turi — faqat boshqa tovar (EQ-14, 99-javob).
  const kind = dialog(page).getByRole('radiogroup', { name: 'Turi' }).getByRole('radio');
  await expect(kind).toHaveCount(1);
  await expect(kind).toHaveText('Cross-sell — boshqa tovar');
  await expect(kind).toHaveAttribute('aria-checked', 'true');
  await expect(dialog(page).getByTestId('upsell-pair-bonus')).toContainText('10 000 so‘m');
  await expect(dialog(page).getByTestId('upsell-pair-bonus')).toContainText('superadmin sozlamasi');
  await expect(dialog(page)).toContainText('Platformada qoladi');
  await expect(dialog(page).getByRole('button', { name: 'Saqlash' })).toBeDisabled();

  // Ro'yxat: o'zi chiqmaydi; rad etilgan (507) chiqmaydi; narxi tasdiqlanmagani yopiq, sababi bilan.
  await dialog(page).getByRole('combobox', { name: 'Taklif qilinadigan mahsulot' }).click();
  const listbox = page.getByRole('listbox');
  await expect(listbox.getByRole('option', { name: /^Aqlli soat/ })).toBeVisible();
  await expect(listbox.getByRole('option', { name: /^Elektr choynak/ })).toHaveCount(0);
  await expect(listbox.getByRole('option', { name: /^Magniy B6/ })).toHaveCount(0);
  await expect(listbox.getByRole('option', { name: /^Termos krujka/ })).toHaveAttribute('aria-disabled', 'true');
  await expect(listbox.getByRole('option', { name: /^Termos krujka/ })).toContainText('narx tasdiqlanmagan — tanlanmaydi');
  await page.keyboard.press('Escape');

  await pick(page, 'Aqlli soat');
  await expect(dialog(page).getByTestId('upsell-pair-price')).toContainText('251 000 so‘m');
  expect(await dialog(page).innerText()).not.toMatch(INTERNAL);
  const saved = page.waitForRequest((request) => request.method() === 'PUT' && request.url().endsWith('/admin/products/503/upsell-pair'));
  await dialog(page).getByRole('button', { name: 'Saqlash' }).click();
  expect((await saved).postDataJSON()).toEqual({ productId: '505' });
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByText('Upsell juftligi saqlandi')).toBeVisible();

  // Mahsulot so'rovi yangilandi — blokda juftlik (narx — tasdiqlangan narx, sotuvchi haqi platformada).
  await expect(block(page).getByTestId('upsell-pair-product')).toContainText('Aqlli soat');
  await expect(block(page).getByTestId('upsell-pair-product')).toContainText('Cross-sell — boshqa tovar');
  await expect(block(page)).toContainText('251 000 so‘m');
  await expect(block(page)).toContainText('Platformada qoladi');
  await expect(block(page).getByTestId('upsell-pair-blocked')).toHaveCount(0);
  expect(await block(page).innerText()).not.toMatch(INTERNAL);
  expect(product('503').upsellProductId).toBe('505');

  bookMockLead('L-1275');
  const operator = await operatorPage(browser, baseURL);
  await openOrder(operator.page, 'Sarvar');
  await expect(operatorBlock(operator.page)).toContainText('Aqlli soat');
  await expect(operatorBlock(operator.page)).toContainText('251 000 so‘m');
  await expect(operatorBlock(operator.page).getByRole('button', { name: 'Taklif qilish: Aqlli soat' })).toBeVisible();
  await operator.close();
});

test('QA 12-16: admin juftlikni olib tashlaydi (tasdiq bilan) — operatorda «Bu mahsulotga qo‘shimcha taklif yo‘q»', async ({ page, browser, baseURL }) => {
  await openOffer(page, '501');
  await expect(block(page).getByTestId('upsell-pair-product')).toContainText('Oshxona tarozisi');
  await expect(block(page)).toContainText('189 000 so‘m');

  await block(page).getByRole('button', { name: 'Juftlikni olib tashlash' }).click();
  await expect(removeDialog(page)).toBeVisible();
  await expect(removeDialog(page)).toContainText('Juftlikni olib tashlaysizmi?');
  await expect(removeDialog(page)).toContainText('Operator «Simsiz quloqchinlar» lidlarida «Oshxona tarozisi» ni boshqa taklif qilmaydi.');
  // Bekor qilish — hech narsa o'zgarmaydi.
  await removeDialog(page).getByRole('button', { name: 'Bekor qilish' }).click();
  await expect(removeDialog(page)).toBeHidden();
  expect(product('501').upsellProductId).toBe('502');

  await block(page).getByRole('button', { name: 'Juftlikni olib tashlash' }).click();
  const removed = page.waitForRequest((request) => request.method() === 'PUT' && request.url().endsWith('/admin/products/501/upsell-pair'));
  await removeDialog(page).getByRole('button', { name: 'Olib tashlash' }).click();
  expect((await removed).postDataJSON()).toEqual({ productId: null });
  await expect(removeDialog(page)).toBeHidden();
  await expect(page.getByText('Upsell juftligi olib tashlandi')).toBeVisible();
  await expect(block(page)).toContainText('Juftlik tanlanmagan');
  await expect(block(page).getByRole('button', { name: 'Juftlik qo‘shish' })).toBeVisible();
  expect(product('501').upsellProductId).toBeNull();

  const operator = await operatorPage(browser, baseURL);
  await openOrder(operator.page, 'Aziza');
  await expect(operatorBlock(operator.page)).toHaveText('Bu mahsulotga qo‘shimcha taklif yo‘q');
  await operator.close();
});

test('QA 12-16: 409 va 400 — backend xabari oynada, oyna ochiq qoladi, juftlik o‘zgarmaydi', async ({ page }) => {
  await openOffer(page, '503');
  await block(page).getByRole('button', { name: 'Juftlik qo‘shish' }).click();
  await pick(page, 'Aqlli soat');

  // 409: tanlangandan keyin boshqa admin CPA ni o'chirdi — backend rad etadi.
  product('505').cpaEnabled = false;
  await dialog(page).getByRole('button', { name: 'Saqlash' }).click();
  await expect(saveError(page)).toContainText('Juftlik saqlanmadi');
  await expect(saveError(page)).toContainText(CONFLICT);
  await expect(dialog(page)).toBeVisible();
  expect(product('503').upsellProductId).toBeNull();

  // Boshqa mahsulot tanlansa — eski xato yo'qoladi.
  await pick(page, 'Simsiz quloqchinlar');
  await expect(saveError(page)).toHaveCount(0);

  // 400: o'zi ro'yxatda chiqmaydi, lekin backend qaytarsa (masalan, eski oyna) — xabari ko'rinadi.
  await page.route('**/api/v1/admin/products/503/upsell-pair', (route) => route.fulfill({
    status: 400,
    json: { statusCode: 400, message: 'Mahsulotni o‘ziga juftlik qilib bo‘lmaydi', errorCode: 'VALIDATION_ERROR', requestId: 'e2e-400' },
  }));
  await dialog(page).getByRole('button', { name: 'Saqlash' }).click();
  await expect(saveError(page)).toContainText('Mahsulotni o‘ziga juftlik qilib bo‘lmaydi');
  await expect(dialog(page)).toBeVisible();

  // 403: sessiyada rol o'zgargan (yozish faqat ADMIN va SUPERADMIN) — rad javobi oynada.
  await page.unroute('**/api/v1/admin/products/503/upsell-pair');
  await page.route('**/api/v1/admin/products/503/upsell-pair', (route) => route.fulfill({
    status: 403,
    json: { statusCode: 403, message: 'Bu bo‘lim admin uchun', errorCode: 'FORBIDDEN', requestId: 'e2e-403' },
  }));
  await pick(page, 'Oshxona tarozisi');
  await dialog(page).getByRole('button', { name: 'Saqlash' }).click();
  await expect(saveError(page)).toContainText('Bu bo‘lim admin uchun');
  await expect(dialog(page)).toBeVisible();

  await dialog(page).getByRole('button', { name: 'Bekor qilish' }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(block(page)).toContainText('Juftlik tanlanmagan');
  expect(product('503').upsellProductId).toBeNull();
});

test('QA 12-16: yozish huquqi yo‘q rol (nazoratchi) — mahsulot kartasi ham, juftlik tugmalari ham yo‘q', async ({ page }) => {
  await signIn(page, '900000004');
  await page.goto('/admin/products/501?tab=offer');
  await expect(page.getByTestId('forbidden-page')).toBeVisible();
  await expect(block(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Juftlik/ })).toHaveCount(0);
});

test.describe('telefon (390)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('QA 12-16: telefonda blok va oyna sig‘adi — turi radio qatorda, mahsulot varaqda, tugmalar 44 px', async ({ page }) => {
    await openOffer(page, '501');
    await block(page).scrollIntoViewIfNeeded();
    expect(await findClippedBlocks(page)).toEqual([]);
    const blockBox = await block(page).boundingBox();
    expect(blockBox && blockBox.x >= 0 && blockBox.x + blockBox.width <= 390).toBe(true);
    for (const name of ['Juftlikni tahrirlash', 'Juftlikni olib tashlash']) {
      const box = await block(page).getByRole('button', { name }).boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }

    await block(page).getByRole('button', { name: 'Juftlikni tahrirlash' }).click();
    await expect(dialog(page)).toBeVisible();
    const dialogBox = await dialog(page).boundingBox();
    expect(dialogBox && dialogBox.x >= 0 && dialogBox.x + dialogBox.width <= 390).toBe(true);
    await expect(dialog(page).getByRole('radio', { name: 'Cross-sell — boshqa tovar' })).toHaveAttribute('aria-checked', 'true');
    await expect(dialog(page).getByRole('combobox', { name: 'Taklif qilinadigan mahsulot' })).toHaveText('Oshxona tarozisi');

    // Telefonda ro'yxat — pastki varaq (Ph4), ekran kengligida.
    await dialog(page).getByRole('combobox', { name: 'Taklif qilinadigan mahsulot' }).click();
    const sheet = page.locator('[data-sheet]').filter({ has: page.getByRole('searchbox', { name: 'Mahsulot qidirish' }) });
    await expect(sheet).toBeVisible();
    const sheetBox = await sheet.boundingBox();
    expect(sheetBox && sheetBox.x >= 0 && sheetBox.x + sheetBox.width <= 390).toBe(true);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();

    await pick(page, 'Aqlli soat');
    await expect(dialog(page).getByTestId('upsell-pair-price')).toContainText('251 000 so‘m');
    await dialog(page).getByRole('button', { name: 'Saqlash' }).click();
    await expect(dialog(page)).toBeHidden();
    await expect(block(page).getByTestId('upsell-pair-product')).toContainText('Aqlli soat');
    expect(product('501').upsellProductId).toBe('505');
    expect(await findClippedBlocks(page)).toEqual([]);
  });
});
