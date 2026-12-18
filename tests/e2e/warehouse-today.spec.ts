import { expect, test, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { seedLot } from '../../src/mocks/handlers/warehouse';
import { orderStore } from '../../src/mocks/orderStore';
import { addDays, tashkentDate } from '../../src/shared/lib/tashkentTime';
import { openStaffLogin } from './support/auth';
import { fixClock } from './support/clock';
import { installMockApi } from './support/mockApi';

/**
 * FE-16 (ombor-bugun): omborchining «Bugun» sahifasi — umumiy skan, bugungi to'lqin (`pick-list`), kutilayotgan
 * postavkalar, saralanmagan qaytganlar (`/warehouse/returns`), optovikka qaytariladigan brak, yaroqlilik muddati va
 * qoldiq. Menyuda birinchi band; uy sahifa — «Postavka qabuli» (`/warehouse`).
 */

// Mock vaqtlari «hozirdan N soat oldin»: brauzer va mock soati Toshkent 12:00 da — tunda ham «bugun» (support/clock.ts).
fixClock();

test.beforeEach(async ({ context }) => {
  await installMockApi(context);
});

async function openToday(page: Page, onHand = '206') {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill('900000005');
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/warehouse$/);
  await page.getByRole('link', { name: 'Bugun', exact: true }).click();
  await expect(page).toHaveURL(/\/warehouse\/today$/);
  await expect(page.getByTestId('today-stock')).toContainText(`Omborda${onHand} dona`);
}

async function scan(page: Page, code: string) {
  const field = page.getByTestId('today-scan');
  await field.fill(code);
  await field.press('Enter');
}

test('to‘lqin, postavkalar, qaytganlar, optovikka brak, muddat va qoldiq — real ro‘yxatlardan', async ({ page }) => {
  await openToday(page);
  await expect(page.getByRole('heading', { name: 'Bugun', level: 1 })).toBeVisible();

  const wave = page.getByTestId('today-wave');
  await expect(wave.getByTestId('wave-packed')).toHaveText(/7\s\/\s12\sposilka/);
  await expect(wave).toContainText('Yig‘ilmoqda');
  await expect(wave).toContainText('Navbatda 5');
  await expect(wave).toContainText('[vaqt — EQ-06]');
  await expect(wave).toContainText(`3 posilka · ${addDays(tashkentDate(), 1).split('-').reverse().join('.')}`);
  await expect(wave.getByRole('link', { name: 'Yig‘ishni davom ettirish' })).toHaveAttribute('href', '/warehouse/picking');
  await expect(wave.getByRole('link', { name: 'Elchi’ga topshirish' })).toHaveAttribute('href', '/warehouse/handover');

  const inbound = page.getByTestId('today-inbound');
  await expect(inbound).toContainText('3· 210 dona');
  await expect(inbound).toContainText('P-0112 · Simsiz quloqchinlar');
  await expect(inbound).toContainText('100 dona · bugun keladi');
  await expect(inbound).toContainText('P-0113 · Bolalar termos shishasi');
  await expect(inbound).toContainText('Yo‘lda');
  await expect(inbound).toContainText('50 dona · ertaga');
  await expect(inbound).toContainText('Bugun qabul qilindi: P-0110 · Elektr choynak · 20 / 20 dona');
  await expect(inbound).toContainText('farqsiz');

  const returns = page.getByTestId('today-returns');
  await expect(returns).toContainText('L-1120 · Simsiz quloqchinlar');
  await expect(returns).toContainText('Saralanmagan');
  await expect(returns).toContainText('Kun oxiri: [soat — TZ’da yo‘q]');

  const wholesaler = page.getByTestId('today-wholesaler');
  await expect(wholesaler).toContainText('4dona');
  await expect(wholesaler.locator('dl > div').first()).toContainText('Bolalar termos shishasi');
  await expect(wholesaler.locator('dl > div').first()).toContainText('2 dona');

  const expiry = page.getByTestId('today-expiry');
  await expect(expiry).toContainText('0partiya');
  await expect(expiry).toContainText('Muddati yaqin partiya yo‘q');
  await expect(expiry).toContainText(`muddati ${addDays(tashkentDate(), 60).split('-').reverse().join('.')} dan oldin`);

  const stock = page.getByTestId('today-stock');
  await expect(stock).toContainText('206 dona');
  await expect(stock).toContainText('4 SKU · 4 yacheykada');
  await expect(stock).toContainText('15 dona');
  await expect(stock).toContainText('buyurtmalarda: bugun 12, ertaga 3');
  await expect(stock).toContainText('191 dona');
  await expect(stock).toContainText('4 dona');
});

test('kechikkan to‘lqin, kelmagan postavka va muddati o‘tgan partiya — qizil ogohlantirish', async ({ page }) => {
  const today = tashkentDate();
  const queued = db.fulfillment.tasks.find((task) => task.status === 'TO_PICK' && task.pickDate === today);
  if (queued) queued.pickDate = addDays(today, -1);
  const late = db.inbound.shipments.find((item) => item.number === 'P-0111');
  if (late) late.expectedAt = addDays(today, -2);
  seedLot('511', 6, addDays(today, -3), 'P-0120-0');
  // Muddati o'tgan 6 dona omborda turadi, lekin «mavjud»ga kirmaydi.
  await openToday(page, '212');
  await expect(page.getByTestId('today-stock')).toContainText('Mavjud191 dona');

  const wave = page.getByTestId('today-wave');
  await expect(wave).toContainText('Kechikmoqda');
  await expect(wave.getByRole('note')).toContainText('Oldingi kundan 1 posilka qolgan. Elchi olib ketish vaqti — [vaqt — EQ-06]. 5 posilka hali qadoqlanmagan: 0 tasi yig‘ilmoqda, 5 tasi navbatda.');

  const inbound = page.getByTestId('today-inbound');
  await expect(inbound.getByRole('note')).toContainText('P-0111 kelmadi');
  await expect(inbound).toContainText('2 kun kechikdi');

  const expiry = page.getByTestId('today-expiry');
  await expect(expiry).toContainText('1partiya');
  await expect(expiry).toContainText('P-0120-0 · Vitamin kompleksi');
  await expect(expiry).toContainText('o‘tgan · 6 dona');
  await expect(expiry).toContainText('Muddati o‘tgan');
});

test('bo‘sh kun: to‘lqin, postavka, qaytgan va brak yo‘q — bo‘sh holat matnlari', async ({ page }) => {
  db.fulfillment.tasks = [];
  db.inbound.shipments = db.inbound.shipments.filter((item) => item.status === 'RECEIVED' && item.expectedAt < tashkentDate());
  for (const order of orderStore().orders.values()) if (order.status === 'RETURNING') order.status = 'RETURNED_GRADED';
  for (const item of db.inbound.skus) item.defect = 0;
  await openToday(page);

  await expect(page.getByTestId('today-wave')).toContainText('Bugungi to‘lqinda posilka yo‘q');
  await expect(page.getByTestId('today-wave').getByRole('link', { name: 'Yig‘ishni davom ettirish' })).toHaveCount(0);
  await expect(page.getByTestId('today-inbound')).toContainText('Kutilayotgan postavka yo‘q');
  await expect(page.getByTestId('today-returns')).toContainText('Bugun qaytgan posilka yo‘q');
  await expect(page.getByTestId('today-wholesaler')).toContainText('Optovikka qaytariladigan tovar yo‘q');
  await expect(page.getByTestId('today-stock')).toContainText('0 dona');
});

test('bugun postavka yo‘q, ertaga bor: «0 bugun» va ertangi postavkalar ro‘yxati', async ({ page }) => {
  const today = tashkentDate();
  db.inbound.shipments = db.inbound.shipments.filter((item) => !(['DECLARED', 'IN_TRANSIT'].includes(item.status) && item.expectedAt <= today));
  await openToday(page);
  const inbound = page.getByTestId('today-inbound');
  await expect(inbound).toContainText('0bugun');
  await expect(inbound).toContainText('Bugun kutilayotgan postavka yo‘q');
  await expect(inbound).toContainText(`Ertaga, ${addDays(today, 1).split('-').reverse().join('.')}: 1 postavka · 50 dona`);
  await expect(inbound.getByRole('listitem')).toHaveCount(1);
  await expect(inbound.getByRole('listitem')).toContainText('P-0111 · Oshxona tarozisi50 dona');
});

test('umumiy skan: kod turiga qarab sahifa — postavka, qoldiq, topshirish, qaytganlar; noma’lum kod — xato', async ({ page }) => {
  await openToday(page);

  await scan(page, 'XYZ-000');
  await expect(page.getByRole('alert')).toContainText('XYZ-000 — bu kod kutilayotgan postavka');
  await expect(page).toHaveURL(/\/warehouse\/today$/);

  await scan(page, '4780012345707');
  await expect(page).toHaveURL(/\/warehouse\?shipment=113$/);
  await expect(page.getByTestId('receiving-card')).toContainText('P-0113');

  await page.goBack();
  await scan(page, 'c-03-1');
  await expect(page).toHaveURL(/\/warehouse\/stock\?q=c-03-1$/);
  await expect(page.getByRole('searchbox', { name: 'Nom, yacheyka yoki shtrix-kod' })).toHaveValue('c-03-1');
  await expect(page.getByTestId('stock-table').locator('tbody tr')).toHaveCount(1);
  await expect(page.getByTestId('stock-table')).toContainText('Bolalar termos shishasi');

  await page.goBack();
  await scan(page, 'QR-1188');
  await expect(page).toHaveURL(/\/warehouse\/handover$/);

  await page.goBack();
  await scan(page, 'L-1120');
  await expect(page).toHaveURL(/\/warehouse\/returns$/);
});

test('telefon: kartalar bir ustunda, «Yig‘ishni davom ettirish» pastki panelda', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill('900000005');
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/warehouse$/);
  await page.goto('/warehouse/today');
  await expect(page.getByTestId('today-stock')).toContainText('206');

  await expect(page.getByTestId('today-wave').getByRole('link', { name: 'Yig‘ishni davom ettirish' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Yig‘ishni davom ettirish' })).toBeVisible();
  const inbound = await page.getByTestId('today-inbound').boundingBox();
  const returns = await page.getByTestId('today-returns').boundingBox();
  expect(inbound && returns && returns.y > inbound.y + inbound.height - 1).toBe(true);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
