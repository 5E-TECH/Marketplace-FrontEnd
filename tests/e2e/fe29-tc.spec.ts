import { expect, test, type Page } from '@playwright/test';
import { bookMockLead, MOCK_SITE_CART_LEAD, seedMockSiteCartLead, setMockStock, setMockUpsellWindow } from '../../src/mocks/handlers/operator';
import { orderStore } from '../../src/mocks/orderStore';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-29: operator — ko'p tovarli buyurtma va qo'shimcha taklif (BE-34, BE-45; EQ-14 «M2»). Mock
 * (src/mocks/handlers/operator.ts): Laylo (L-1292) — saytdagi savatdan quloqchin 262 000 (0.3 kg) va oshxona tarozisi
 * 189 000 (1.2 kg), Toshkent — Olmazor; Aziza (L-1284) — quloqchin, juftligi oshxona tarozisi (qoldiq 45); Sarvar
 * (L-1275) — elektr choynak, juftlik yo'q. 12-qoida sukutda o'chiq (`window: null`); oyna holati testda beriladi —
 * soatga bog'liq emas.
 */
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  await installMockApi(context);
});

async function signInOperator(page: Page) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill('900000003');
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/operator$/);
  if ((page.viewportSize()?.width ?? 1440) < 1280) {
    await page.getByRole('button', { name: 'Holat: Oflayn — o‘zgartirish' }).click();
    await page.getByRole('menuitemradio', { name: 'Onlayn' }).click();
    await expect(page.getByRole('button', { name: 'Holat: Onlayn — o‘zgartirish' })).toBeVisible();
    return;
  }
  const online = page.getByRole('radio', { name: 'Onlayn' });
  await online.click();
  await expect(online).toHaveAttribute('aria-checked', 'true');
}

const card = (page: Page) => page.getByTestId('lead-card');
const form = (page: Page) => page.getByTestId('order-form');
const sum = (page: Page) => page.getByTestId('order-sum');
const confirm = (page: Page) => page.getByTestId('footer-action');
const lines = (page: Page) => form(page).getByTestId('order-line');
const block = (page: Page) => form(page).getByTestId('upsell-block');
const dialog = (page: Page) => page.getByTestId('upsell-dialog');

async function openOrder(page: Page, name: string) {
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).first().click();
  await expect(card(page).getByRole('heading', { level: 2 })).toContainText(name);
  await page.keyboard.press('Alt+1');
  await expect(form(page)).toBeVisible();
}

async function openUpsell(page: Page) {
  await block(page).getByRole('button', { name: 'Taklif qilish: Oshxona tarozisi' }).click();
  await expect(dialog(page)).toBeVisible();
}

/** Server javobidagi summa — ekrandagi jami shu bilan bir xil bo'lishi kerak (ekran hisoblamaydi). */
async function serverTotal(page: Page, path: RegExp, action: () => Promise<void>) {
  const [response] = await Promise.all([page.waitForResponse((res) => path.test(new URL(res.url()).pathname) && res.request().method() !== 'GET'), action()]);
  const body = (await response.json()) as { data: { totalAmount: number; deliveryFee: number } };
  return body.data;
}

const money = (value: number) => `${String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} so‘m`;

test('TC1: saytdagi savatdan 2 ta mahsulot — lid kartasida ikkala tovar va bitta jami', async ({ page }) => {
  seedMockSiteCartLead({ booked: true });
  await signInOperator(page);
  // Bron kartasi (operator-lid-kartasi 12): «Sayt · 2 ta mahsulot».
  await expect(page.getByRole('button', { name: /^Laylo/ })).toContainText('Sayt · 2 ta mahsulot');
  await openOrder(page, 'Laylo');

  await expect(card(page).getByRole('heading', { level: 2 })).toHaveText('Laylo');
  await expect(card(page).getByTestId('site-cart')).toHaveText('Sayt · savat');
  await expect(card(page).getByTestId('site-cart-notice')).toContainText('Saytdagi savatdan — 2 ta mahsulot');
  await expect(card(page).getByTestId('site-cart-notice')).toContainText('Bitta lid — bitta buyurtma va bitta posilka.');
  await expect(card(page).getByTestId('lead-address')).toContainText('Toshkent shahri, Olmazor tumani, Qorasaroy ko‘chasi, 12-uy (saytdan)');
  await expect(card(page).getByTestId('lead-delivery')).toHaveText('Markazgacha (saytdan)');
  await expect(card(page)).toContainText('sayt · savat · so‘rov');
  const items = card(page).getByTestId('lead-items').getByRole('listitem');
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toHaveText('Simsiz quloqchinlar1 × 262 000 so‘m');
  await expect(items.nth(1)).toHaveText('Oshxona tarozisi1 × 189 000 so‘m');
  await expect(card(page)).toContainText('451 000 so‘m + yetkazish 30 000 so‘m (qisman rejim)');

  // Forma: ikki qator, bitta posilka; jami — serverdan (karta `price`).
  await expect(form(page).getByRole('heading', { name: 'Tovarlar' })).toBeVisible();
  await expect(lines(page)).toHaveCount(2);
  await expect(lines(page).nth(1)).toContainText('189 000 so‘m');
  await expect(lines(page).nth(1).getByTestId('order-available-1')).toHaveText('45');
  await expect(form(page).getByTestId('weight-note')).toHaveText('Jami og‘irlik: 0.3 kg + 1.2 kg = 1.5 kg. 3 kg dan oshmasa, yetkazish o‘zgarmaydi — bitta posilka.');
  await expect(sum(page)).toContainText('Tovarlar (2) 451 000 so‘m');
  await expect(sum(page)).toContainText('Yetkazish (markazgacha) 30 000 so‘m');
  await expect(sum(page)).toContainText('Jami 481 000 so‘m');
  // Juftlik (tarozi) savatda bor — qayta taklif qilinmaydi.
  await expect(block(page)).toContainText('Buyurtmada bor — qayta taklif qilinmaydi');
});

test('TC2: birinchi tovar 7 dona — 3.3 kg, yetkazish og‘irlik bo‘yicha qayta hisoblandi; jami — server summasi', async ({ page }) => {
  seedMockSiteCartLead({ booked: true });
  await signInOperator(page);
  await openOrder(page, 'Laylo');
  const quoted = await serverTotal(page, /\/operator\/leads\/L-1292\/quote$/, () => form(page).locator('#order-qty').fill('7'));
  expect(quoted).toMatchObject({ deliveryFee: 34_000, totalAmount: 2_057_000 });
  await expect(form(page).getByTestId('weight-changed')).toHaveText('Og‘irlik oshdi: 2.1 kg + 1.2 kg = 3.3 kg — 3 kg dan oshdi. Yetkazish qayta hisoblandi: 30 000 → 34 000 so‘m. Mijozga yangi jamini ayting.');
  await expect(sum(page)).toContainText('Tovarlar (2) 2 023 000 so‘m');
  await expect(sum(page)).toContainText(`Yetkazish (markazgacha, 3.3 kg) ${money(quoted.deliveryFee)}`);
  await expect(sum(page)).toContainText(`Jami ${money(quoted.totalAmount)}`);

  // Ikkinchi qator soni (taklif §2) — server yangi posilka narxini beradi.
  await form(page).locator('#order-qty').fill('1');
  await expect(sum(page)).toContainText('Jami 481 000 so‘m');
  const [patched] = await Promise.all([
    page.waitForResponse((res) => res.request().method() === 'PATCH' && /\/operator\/leads\/L-1292\/items\/LI-\d+$/.test(res.url())),
    lines(page).nth(1).getByRole('button', { name: 'Ko‘paytirish: Oshxona tarozisi' }).click(),
  ]);
  expect(patched.request().postDataJSON()).toEqual({ quantity: 2 });
  await expect(lines(page).nth(1).locator('input')).toHaveValue('2');
  await expect(form(page).getByTestId('weight-note')).toHaveText('Jami og‘irlik: 0.3 kg + 2.4 kg = 2.7 kg. 3 kg dan oshmasa, yetkazish o‘zgarmaydi — bitta posilka.');
  await expect(sum(page)).toContainText('Tovarlar (2) 640 000 so‘m');
  await expect(sum(page)).toContainText('Jami 670 000 so‘m');
});

test('TC3: manzil «Tasdiqlandi» — bitta buyurtma ikkala tovar bilan, «Buyurtma yaratildi»', async ({ page }) => {
  seedMockSiteCartLead({ booked: true });
  await signInOperator(page);
  await openOrder(page, 'Laylo');
  await expect(form(page).getByLabel('Ko‘cha, uy')).toHaveValue('Qorasaroy ko‘chasi, 12-uy');
  await expect(confirm(page)).toBeEnabled();
  const [address, result] = await Promise.all([
    page.waitForRequest((request) => request.method() === 'PATCH' && request.url().endsWith('/operator/leads/L-1292/address')),
    page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/operator/leads/L-1292/result')),
    confirm(page).click(),
  ]);
  expect(address.postDataJSON()).toMatchObject({ regionSoato: '1726', districtSoato: '1726280', whereDeliver: 'CENTER' });
  expect(result.postDataJSON()).toEqual({ outcome: 'CONFIRMED', quantity: 1 });

  const done = page.getByTestId('order-done');
  await expect(done).toContainText('Buyurtma yaratildi');
  await expect(done.getByTestId('order-done-goods')).toHaveText('Simsiz quloqchinlar × 1Oshxona tarozisi × 1');
  await expect(done).toContainText('451 000 + 30 000 = 481 000 so‘m');
  await expect(done).toContainText('Simsiz quloqchinlar band qilindi: mavjud 119');
  await expect(done).toContainText('Oshxona tarozisi band qilindi');
  await expect(page.getByTestId('order-done-status')).toContainText('Buyurtma L-1292 yaratildi');

  // Bitta buyurtma — ikkala tovar, bitta yetkazish (BUY-5).
  const orders = [...orderStore().orders.values()].filter((order) => order.leadId === MOCK_SITE_CART_LEAD);
  expect(orders).toHaveLength(1);
  expect(orders[0]).toMatchObject({ quantity: 1, unitPrice: 262_000, deliveryFee: 30_000, extraItems: [{ productId: '502', name: 'Oshxona tarozisi', quantity: 1, unitPrice: 189_000 }] });
});

test('TC4: bitta tovarli lid (sotuvchi sahifasi) — avvalgidek bitta qator, ostida qo‘shimcha taklif', async ({ page }) => {
  await signInOperator(page);
  await openOrder(page, 'Aziza');
  await expect(lines(page)).toHaveCount(0);
  await expect(form(page).getByRole('heading', { name: 'Tovar', exact: true })).toBeVisible();
  await expect(sum(page)).toContainText('Tovar 262 000 so‘m');
  await expect(sum(page)).toContainText('Jami 292 000 so‘m');
  await expect(card(page)).toContainText('262 000 so‘m + yetkazish 30 000 so‘m (qisman rejim)');
  await expect(block(page)).toContainText('Oshxona tarozisi');
  await expect(block(page)).toContainText('189 000 so‘m');
  await expect(form(page).getByTestId('weight-note')).toHaveText('Jami og‘irlik 0.3 kg — 3 kg gacha tarif.');
});

test('TC4: juftlik tanlanmagan mahsulot — blokda «Bu mahsulotga qo‘shimcha taklif yo‘q»', async ({ page }) => {
  bookMockLead('L-1275');
  await signInOperator(page);
  await openOrder(page, 'Sarvar');
  await expect(block(page)).toHaveText('Bu mahsulotga qo‘shimcha taklif yo‘q');
  await expect(form(page).getByTestId('upsell-group')).not.toContainText('faqat');
});

test('TC5: qo‘shimcha taklif — oynada posilka summasi, qo‘shildi: yangi qator va jami yangilandi; olib tashlash', async ({ page }) => {
  await signInOperator(page);
  await openOrder(page, 'Aziza');
  await openUpsell(page);
  await expect(dialog(page)).toContainText('Simsiz quloqchinlar bilan birga taklif qilinadi');
  await expect(dialog(page)).toContainText('«Buyurtmangizga qo‘shimcha taklif bor: Oshxona tarozisi, narxi 189 000 so‘m. Qo‘shamizmi? Bitta posilkada keladi.»');
  await expect(dialog(page)).toContainText('Uy-ro‘zg‘or · qo‘shimcha taklif');
  await expect(dialog(page).getByTestId('upsell-stock')).toHaveText('45');
  await expect(dialog(page).getByTestId('upsell-recalc')).toContainText('Simsiz quloqchinlar × 1262 000 so‘m');
  await expect(dialog(page).getByTestId('upsell-recalc')).toContainText('Oshxona tarozisi × 1189 000 so‘m');
  await expect(dialog(page).getByTestId('upsell-delivery')).toHaveText('30 000 so‘m');
  await expect(dialog(page).getByTestId('upsell-total')).toHaveText('481 000 so‘m');
  await expect(dialog(page).getByTestId('upsell-weight')).toContainText('Og‘irlik: 0.3 kg + 1.2 kg = 1.5 kg.');

  // Ctrl+Enter — oynaning o'z tugmasi; sahifa tezkor tugmasi (buyurtmani tasdiqlash) ishlamaydi.
  const added = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/operator/leads/L-1284/items'));
  await dialog(page).locator('#upsell-qty').focus();
  await page.keyboard.press('Control+Enter');
  expect((await added).postDataJSON()).toEqual({ productId: '502', quantity: 1 });
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByTestId('order-done')).toHaveCount(0);

  await expect(lines(page)).toHaveCount(2);
  await expect(lines(page).nth(1)).toContainText('Oshxona tarozisi');
  await expect(lines(page).nth(1)).toContainText('qo‘shimcha taklif · qo‘shildi');
  await expect(form(page).getByTestId('upsell-block')).toHaveCount(0);
  await expect(sum(page)).toContainText('Tovarlar (2) 451 000 so‘m');
  await expect(sum(page)).toContainText('Jami 481 000 so‘m');
  await expect(page.getByTestId('footer-reason')).toHaveText('Asosiy tugma ikkala tovarni bitta buyurtmada saqlaydi.');
  await expect(card(page).getByTestId('lead-items')).toContainText('Oshxona tarozisi1 × 189 000 so‘mqo‘shimcha taklif');

  await lines(page).nth(1).getByRole('button', { name: 'Olib tashlash: Oshxona tarozisi' }).click();
  await expect(lines(page)).toHaveCount(0);
  await expect(sum(page)).toContainText('Jami 292 000 so‘m');
  await expect(block(page)).toContainText('Taklif qilish');
});

test('TC5: qo‘shimcha tovar bilan tasdiq — bitta buyurtma, tovar qo‘shimcha taklif sifatida', async ({ page }) => {
  await signInOperator(page);
  await openOrder(page, 'Aziza');
  await openUpsell(page);
  await dialog(page).getByRole('button', { name: /Buyurtmaga qo‘shish/ }).click();
  await expect(lines(page)).toHaveCount(2);
  await confirm(page).click();
  const done = page.getByTestId('order-done');
  await expect(done.getByTestId('order-done-goods')).toHaveText('Simsiz quloqchinlar × 1Oshxona tarozisi × 1 · qo‘shimcha taklif');
  await expect(done).toContainText('451 000 + 30 000 = 481 000 so‘m');
  const order = [...orderStore().orders.values()].find((item) => item.leadId === 'L-1284');
  expect(order?.extraItems).toEqual([expect.objectContaining({ productId: '502', quantity: 1, upsell: true })]);
});

test('TC5: 12-qoida — oynadan tashqarida blok yopiq, faqat asosiy buyurtma tasdiqlanadi', async ({ page }) => {
  setMockUpsellWindow({ from: '09:00', to: '18:00', open: false });
  await signInOperator(page);
  await openOrder(page, 'Aziza');
  await expect(form(page).getByTestId('upsell-group')).toContainText('faqat 09:00–18:00');
  // Matn soatga qarab: 09:00 gacha — «09:00 dan», 18:00 dan keyin — «18:00 gacha» (test soatga bog'liq emas).
  await expect(block(page)).toHaveText(/^Hozir \d{2}:\d{2} — qo‘shimcha taklif (18:00 gacha|09:00 dan)\. Faqat asosiy buyurtmani tasdiqlang\.$/);
  await expect(block(page).getByRole('button')).toHaveCount(0);
  await expect(confirm(page)).toBeEnabled();
});

test('TC5: 12-qoida — oyna ichida taklif qilinadi; oyna yopilgach qo‘shish server tomonidan rad etiladi', async ({ page }) => {
  setMockUpsellWindow({ from: '09:00', to: '18:00', open: true });
  await signInOperator(page);
  await openOrder(page, 'Aziza');
  await openUpsell(page);
  await expect(dialog(page)).toContainText(/faqat 09:00–18:00, hozir \d{2}:\d{2}/);
  setMockUpsellWindow({ from: '09:00', to: '18:00', open: false });
  await dialog(page).getByRole('button', { name: /Buyurtmaga qo‘shish/ }).click();
  await expect(dialog(page).getByTestId('upsell-error')).toContainText('Tovar qo‘shilmadi');
  await expect(dialog(page).getByTestId('upsell-error')).toContainText('Qo‘shimcha taklif faqat 09:00–18:00 (12-qoida)');
});

test('holatlar: «Mijoz olmadi» — «Qayta taklif»; qoldiq tugagan — taklif qilinmaydi', async ({ page }) => {
  await signInOperator(page);
  await openOrder(page, 'Aziza');
  await openUpsell(page);
  await dialog(page).getByRole('button', { name: 'Mijoz olmadi' }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(block(page)).toContainText('Oshxona tarozisi');
  await expect(block(page)).toContainText('Taklif qilindi · mijoz olmadi');
  await block(page).getByRole('button', { name: 'Qayta taklif' }).click();
  await expect(dialog(page)).toBeVisible();

  // Oyna ochiq paytda qoldiq tugadi (7-kadr): server 400 → juftlik qayta so'raladi → faqat «Yopish».
  setMockStock('502', 0);
  await dialog(page).getByRole('button', { name: /Buyurtmaga qo‘shish/ }).click();
  await expect(dialog(page).getByTestId('upsell-unavailable')).toContainText('Qoldiq tugagan — taklif qilinmaydi');
  await expect(dialog(page).getByTestId('upsell-unavailable')).toContainText('Juftlik mahsuloti omborda yo‘q.');
  await expect(dialog(page).getByTestId('upsell-stock')).toHaveText('0');
  await expect(dialog(page).getByRole('button', { name: /Buyurtmaga qo‘shish/ })).toHaveCount(0);
  await dialog(page).getByRole('button', { name: 'Yopish' }).last().click();
  await expect(block(page)).toContainText('Qoldiq tugagan — taklif qilinmaydi');
  await expect(block(page).getByRole('button')).toHaveCount(0);
});

test('holatlar: oyna summasi — taklif endpointi yo‘q (404) va narx olinmadi (503)', async ({ page }) => {
  let status = 404;
  await page.route('**/api/v1/operator/leads/*/items/quote', (route) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ statusCode: status, message: 'Cannot POST', errorCode: status === 404 ? 'NOT_FOUND' : 'INTERNAL_ERROR' }) }));
  await signInOperator(page);
  await openOrder(page, 'Aziza');
  await openUpsell(page);
  await expect(dialog(page).getByTestId('upsell-preview-missing')).toHaveText('Yangi jami tovar qo‘shilgach pastdagi summada chiqadi — uni server hisoblaydi.');
  await expect(dialog(page).getByTestId('upsell-total')).toHaveText('—');
  await expect(dialog(page).getByRole('button', { name: /Buyurtmaga qo‘shish/ })).toBeEnabled();

  status = 503;
  await dialog(page).getByRole('button', { name: 'Ko‘paytirish: Oshxona tarozisi' }).click();
  await expect(dialog(page).getByTestId('upsell-price-failed')).toContainText('Narx olinmadi');
  await expect(dialog(page).getByTestId('upsell-price-failed')).toContainText('Asosiy buyurtma o‘zgarmadi — qayta urining yoki taklifsiz tasdiqlang.');
  await expect(dialog(page).getByRole('button', { name: 'Qayta urinish' })).toBeVisible();
});

test('holatlar: qator sonini o‘zgartirish endpointi yo‘q (404) — tugmalar yopiladi, sababi bilan', async ({ page }) => {
  await page.route('**/api/v1/operator/leads/*/items/*', (route) => (route.request().method() === 'PATCH'
    ? route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ statusCode: 404, message: 'Cannot PATCH', errorCode: 'NOT_FOUND' }) })
    : route.fallback()));
  seedMockSiteCartLead({ booked: true });
  await signInOperator(page);
  await openOrder(page, 'Laylo');
  await lines(page).nth(1).getByRole('button', { name: 'Ko‘paytirish: Oshxona tarozisi' }).click();
  await expect(lines(page).nth(1)).toContainText('Bu tovar sonini hozircha o‘zgartirib bo‘lmaydi');
  await expect(lines(page).nth(1).getByRole('button', { name: 'Ko‘paytirish: Oshxona tarozisi' })).toBeDisabled();
  await expect(lines(page).nth(0).getByRole('button', { name: 'Ko‘paytirish: Simsiz quloqchinlar' })).toBeEnabled();
  await expect(sum(page)).toContainText('Jami 481 000 so‘m');
});

test('holatlar: tasdiqda qo‘shimcha tovar qoldig‘i yetmaydi — 409, forma sababini ko‘rsatadi', async ({ page }) => {
  await signInOperator(page);
  await openOrder(page, 'Aziza');
  await openUpsell(page);
  await dialog(page).getByRole('button', { name: /Buyurtmaga qo‘shish/ }).click();
  await expect(lines(page)).toHaveCount(2);
  setMockStock('502', 0);
  await confirm(page).click();
  const alert = form(page).getByTestId('order-alert');
  await expect(alert).toContainText('Buyurtma yaratilmadi');
  await expect(alert).toContainText('Qo‘shimcha tovarni buyurtmaga qo‘shib bo‘lmaydi (Oshxona tarozisi: qoldiq tugagan). Uni olib tashlang yoki sonini kamaytiring');
  await expect(page.getByTestId('order-done')).toHaveCount(0);
});

test('planshet 768: qo‘shilgan qator — olib tashlash 44, oyna 560 markazda', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await signInOperator(page);
  await openOrder(page, 'Aziza');
  await openUpsell(page);
  // Ochilish animatsiyasi (zoom) tugashini kutamiz — o‘lcham transform bilan o‘lchanadi.
  const modal = page.locator('.ant-modal-container');
  await expect.poll(async () => Math.round((await modal.boundingBox())?.width ?? 0)).toBe(560);
  const box = await modal.boundingBox();
  expect(Math.abs((box?.x ?? 0) + (box?.width ?? 0) / 2 - 384)).toBeLessThan(2);
  await dialog(page).getByRole('button', { name: /Buyurtmaga qo‘shish/ }).click();
  const remove = await lines(page).nth(1).getByRole('button', { name: 'Olib tashlash: Oshxona tarozisi' }).boundingBox();
  expect(Math.round(remove?.width ?? 0)).toBe(44);
  expect(Math.round(remove?.height ?? 0)).toBe(44);
  const formBox = await form(page).boundingBox();
  const blockBox = await form(page).getByTestId('upsell-group').boundingBox();
  expect(Math.abs((formBox?.width ?? 0) - (blockBox?.width ?? 0))).toBeLessThan(1);
});
