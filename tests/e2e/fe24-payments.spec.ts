import { expect, test, type Page } from '@playwright/test';
import { addMockSettlement, paymentsStore } from '../../src/mocks/fixtures/wholesalerPayments';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { mockPaymentFailures, setMockPaymentsClock } from '../../src/mocks/handlers/wholesalerPayments';
import { findClippedBlocks } from './support/layout';
import { installMockApi } from './support/mockApi';
import { pageTitle } from './support/shell';

/**
 * FE-24 (optovik-tolovlar + .planshet/.mobil/.holatlar): «To'lovlar va aktlar» — pul holati (BE-30 dashboard),
 * «Pul qachon keladi», oxirgi akt-sverka va qabul (BE-46), pul harakatlari (taklif §1): tablar, qidiruv, Davr va
 * Mahsulot, CSV, yozuv va teskari yozuv oynalari; «Akt-sverkalar», «Bank o'tkazmalari» (chizilmagan — analogiya), akt
 * sahifasi holatlari, xato va bo'sh holatlar, planshet va telefon. Vaqt: 14.01.2027 14:37 (Toshkent).
 */
const NOW = Date.parse('2027-01-14T09:37:00Z');

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context, page }) => {
  await installMockApi(context);
  await page.clock.setFixedTime(NOW);
  setMockPaymentsClock(NOW);
});

async function openPayments(page: Page, path = '/wholesaler/payments') {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill('900000002');
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/wholesaler$/);
  await page.goto(path);
}

const movements = (page: Page) => page.getByTestId('money-movements');
const rows = (page: Page) => movements(page).locator('tbody tr');
const toast = (page: Page) => page.locator('.ant-notification-notice').last();

/** Telefonda tablar va ro'yxat ekran chetigacha chiqadi (dizayn, `margin: 0 -16px; padding: 0 16px`) — kesilgan emas. */
async function clippedBlocks(page: Page): Promise<string[]> {
  const bleeds = await page.evaluate(() => [...document.querySelectorAll('[data-app-main] *')]
    .filter((node) => {
      const style = getComputedStyle(node);
      return parseFloat(style.marginLeft) < 0 && parseFloat(style.marginLeft) === -parseFloat(style.paddingLeft)
        && parseFloat(style.marginRight) === -parseFloat(style.paddingRight);
    })
    .map((node) => `${node.tagName.toLowerCase()}.${String(node.className).split(' ')[0]} `));
  return (await findClippedBlocks(page)).filter((entry) => !bleeds.some((bleed) => entry.startsWith(bleed)));
}

test('panel: pul holati, keyingi akt, akt-sverka va pul harakatlari (desktop)', async ({ page }) => {
  await openPayments(page);
  await expect(pageTitle(page)).toHaveText('To‘lovlar va aktlar');
  const sections = page.getByRole('navigation', { name: 'To‘lovlar va aktlar bo‘limlari' });
  await expect(sections.getByRole('link', { name: 'To‘lovlar' })).toHaveAttribute('aria-current', 'page');
  await expect(sections.getByRole('link', { name: /Akt-sverkalar/ })).toContainText('1');
  await expect(sections.getByRole('link', { name: /Bank o‘tkazmalari/ })).toContainText('0');

  const money = page.getByTestId('payments-money');
  await expect(money).toContainText('bazaviy narx × sotilgan dona · 14:37 holatiga');
  await expect(page.getByTestId('payments-payable')).toHaveText('20 080 000so‘m');
  await expect(money).toContainText('168 dona · Elchi pulni o‘tkazgan; qaytarish muddati o‘tgach haftalik o‘tkazmaga kiradi');
  await expect(page.getByTestId('payments-held')).toHaveText('2 420 000 so‘m');
  await expect(money).toContainText('19 dona · Elchi odatda 1–2 kunda o‘tkazadi');
  await expect(page.getByTestId('payments-paid')).toHaveText('0 so‘m');
  await expect(money).toContainText('hali bank o‘tkazmasi bo‘lmagan');
  await expect(page.getByTestId('payments-written')).toHaveText('Jami yozilgan: 22 500 000 so‘m · 187 dona, pilot boshidan');
  await expect(money).toContainText('141 × 140 000 + 46 × 60 000 = 22 500 000');

  const when = page.getByTestId('payments-when');
  await expect(when).toContainText('har dushanba 09:00');
  await expect(when).toContainText('18.01.2027, dushanba');
  await expect(when).toContainText('hisob ···· 9001');

  const act = page.getByTestId('payments-act');
  await expect(act).toContainText('AS-0001');
  await expect(act.getByTestId('act-state')).toHaveText('Tayyor');
  await expect(act).toContainText('04.01–10.01.2027 · tayyorlandi 11.01.2027, 09:00');
  await expect(act.getByTestId('act-counted')).toContainText('0 so‘m');
  await expect(act.getByTestId('act-pending')).toContainText('17 480 000 so‘m');
  await expect(act.getByTestId('act-pending')).toContainText('146 dona, muddati o‘tmagan');
  await expect(act.getByRole('button', { name: 'Aktni qabul qilish' })).toBeVisible();

  await expect(page.getByTestId('money-tab-ALL')).toContainText('189');
  await expect(page.getByTestId('money-tab-HELD')).toContainText('19');
  await expect(page.getByTestId('money-tab-PAYABLE')).toContainText('169');
  await expect(page.getByTestId('money-tab-REVERSED')).toContainText('1');
  await expect(page.getByTestId('money-tab-PAID')).toContainText('0');
  await expect(rows(page)).toHaveCount(10);
  const reversed = rows(page).first();
  await expect(reversed).toContainText('14.01.2027');
  await expect(reversed).toContainText('L-0912 · mijoz qaytardi, 11:42');
  await expect(reversed).toContainText('−140 000 so‘m');
  await expect(reversed).toContainText('Teskari yozildi');
  await expect(rows(page).nth(1)).toContainText('+1 400 000 so‘m');
  await expect(rows(page).nth(1)).toContainText('kutilmoqda');
  await expect(rows(page).nth(5)).toContainText('13.01.2027');
  const card = page.getByTestId('payments-movements');
  await expect(card).toContainText('1–10 / 33 ta qator · 189 yozuv');
  await expect(card).toContainText('L-0912 ning +140 000 yozuvi 10.01 qatorida qoladi, yonida −140 000.');

  await card.getByRole('button', { name: '4-sahifa' }).click();
  await expect(rows(page)).toHaveCount(3);
  await expect(card).toContainText('31–33 / 33 ta qator');
  expect(await findClippedBlocks(page)).toEqual([]);
});

test('pul harakatlari: holat tabi, buyurtma qidiruvi, Davr va Mahsulot filtri, CSV', async ({ page }) => {
  await openPayments(page);
  const card = page.getByTestId('payments-movements');
  await page.getByTestId('money-tab-HELD').click();
  await expect(rows(page)).toHaveCount(4);
  for (const row of await rows(page).all()) await expect(row).toContainText('Ushlab turilgan');
  await page.getByTestId('money-tab-ALL').click();

  await card.getByRole('textbox', { name: 'Buyurtma raqami' }).fill('L-1071');
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('12.01.2027');
  await expect(card).toContainText('filtr: 1 ta');
  await expect(card).toContainText('1 ta qator · 9 yozuv · jami +1 260 000 so‘m');
  await card.getByRole('textbox', { name: 'Buyurtma raqami' }).fill('');
  await expect(rows(page)).toHaveCount(10);

  await card.getByRole('combobox', { name: 'Davr:' }).selectOption({ label: 'Oxirgi 7 kun' });
  await card.getByRole('combobox', { name: 'Mahsulot:' }).selectOption({ label: 'Bolalar termos shishasi' });
  await expect(rows(page)).toHaveCount(7);
  await expect(card).toContainText('filtr: 2 ta');
  await expect(card).toContainText('7 ta qator · 19 yozuv · jami +1 140 000 so‘m');
  await expect(page.getByTestId('money-tab-ALL')).toContainText('19');

  const download = page.waitForEvent('download');
  await card.getByRole('button', { name: 'CSV yuklab olish' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^tolovlar-\d{4}-\d{2}-\d{2}\.csv$/);
  await expect(toast(page)).toContainText('CSV yuklab olindi');
  await expect(toast(page)).toContainText('19 yozuv, har biri buyurtma raqami bilan.');

  await card.getByRole('button', { name: 'Tozalash' }).click();
  await expect(rows(page)).toHaveCount(10);
  await expect(card).toContainText('1–10 / 33 ta qator · 189 yozuv');

  await card.getByRole('textbox', { name: 'Buyurtma raqami' }).fill('L-9999');
  await expect(card).toContainText('Filtr bo‘yicha yozuv yo‘q');
  await card.getByRole('button', { name: 'Tozalash' }).click();
  await expect(rows(page)).toHaveCount(10);
});

test('yozuv oynasi: buyurtmalar va Elchi o‘tkazmasi; teskari yozuv — bosqichlar va summaga ta’siri', async ({ page }) => {
  await openPayments(page);
  await page.getByTestId('money-row-2027-01-12-501-PAYABLE').click();
  const record = page.getByTestId('money-record-dialog');
  await expect(record).toContainText('12.01.2027 · Simsiz quloqchinlar');
  await expect(record).toContainText('To‘lanadigan · 9 dona · har yozuv buyurtma raqamiga bog‘langan');
  await expect(record).toContainText('12.01.2027 · 9 ta posilka');
  await expect(record).toContainText('9 × 140 000 = 1 260 000 so‘m');
  await expect(record).toContainText('13.01.2027, 16:05 · sverka «Mos»');
  await expect(record).toContainText('qaytarish muddati o‘tgach');
  const orders = record.getByTestId('money-record-orders').locator('li');
  await expect(orders).toHaveCount(2);
  await expect(orders.first()).toContainText('L-1071');
  await expect(orders.first()).toContainText('yetkazildi 12.01.2027, 11:30');
  await expect(orders.first()).toContainText('+140 000 so‘m');
  await expect(record).toContainText('yana 7 ta buyurtma');
  await record.getByRole('button', { name: 'Yopish' }).last().click();
  await expect(record).toBeHidden();

  await page.getByTestId('money-row-2027-01-14-501-REVERSED').click();
  const reversal = page.getByTestId('money-reversal-dialog');
  await expect(reversal).toContainText('L-0912 · teskari yozuv');
  await expect(reversal).toContainText('Simsiz quloqchinlar · 1 dona · Teskari yozildi');
  await expect(reversal).toContainText('Yetkazildi — +140 000 so‘m');
  await expect(reversal).toContainText('10.01.2027, 14:30 · Elchi o‘tkazdi 11.01 · «To‘lanadigan»');
  await expect(reversal).toContainText('Mijoz qaytardi — −140 000 so‘m');
  await expect(reversal).toContainText('14.01.2027, 11:42 · yozuv teskari qilindi');
  await expect(reversal).toContainText('Summa hali aktga kirmagan edi — to‘lanadigan 140 000 so‘m ga kamaydi.');
  await reversal.getByRole('button', { name: 'Buyurtmani ochish' }).click();
  await expect(page).toHaveURL(/\/wholesaler\/orders$/);
});

test('akt qabul qilindi: panel kartasi va akt sahifasi', async ({ page }) => {
  await openPayments(page);
  const act = page.getByTestId('payments-act');
  await act.getByRole('button', { name: 'Aktni qabul qilish' }).click();
  const dialog = page.getByTestId('act-accept-dialog');
  await expect(dialog).toContainText('AS-0001 aktini qabul qilasizmi?');
  await expect(dialog).toContainText('04.01–10.01.2027 · o‘tkaziladi 0 so‘m');
  await dialog.getByRole('button', { name: 'Qabul qilish' }).click();
  await expect(toast(page)).toContainText('AS-0001 qabul qilindi');
  await expect(act).toHaveAttribute('data-view', 'ACCEPTED');
  await expect(act.getByTestId('act-state')).toHaveText('Qabul qilindi');
  await expect(act).toContainText('qabul 14.01.2027, 14:37 · siz');
  await expect(act.getByRole('button', { name: 'Qabul qilish' })).toHaveCount(0);

  await act.getByRole('link', { name: 'AS-0001' }).click();
  await expect(page).toHaveURL(/\/wholesaler\/payments\/acts\/1$/);
  await expect(page.getByTestId('act-thread')).toContainText('Qabul qildingiz · 14.01.2027, 14:37 · 0 so‘m');
  await expect(page.getByTestId('act-steps').locator('li').nth(1)).toContainText('Qabul qilindi');
  await expect(page.getByTestId('act-accept')).toHaveCount(0);
  await expect(page.getByTestId('act-pdf')).toBeVisible();
});

test('akt: boshqa oynada e’tiroz yuborilgan — qabul 409, karta haqiqiy holatga qaytadi', async ({ page }) => {
  await openPayments(page);
  const act = page.getByTestId('payments-act');
  await expect(act.getByRole('button', { name: 'Aktni qabul qilish' })).toBeVisible();
  paymentsStore.settlements[0].disputes.push({
    id: '77', settlementId: '1', settlementNumber: 'AS-0001', wholesalerId: '7', comment: 'Boshqa oynadan', createdBy: 'U-0002',
    createdAt: '2027-01-14T09:30:00.000Z', status: 'OPEN', answer: null, answeredBy: null, answeredAt: null,
  });
  await act.getByRole('button', { name: 'Aktni qabul qilish' }).click();
  const dialog = page.getByTestId('act-accept-dialog');
  await dialog.getByRole('button', { name: 'Qabul qilish' }).click();
  await expect(dialog).toContainText('Akt qabul qilinmadi');
  await dialog.getByRole('button', { name: 'Bekor qilish' }).click();
  await expect(act).toHaveAttribute('data-view', 'DISPUTED');
  await expect(act).toContainText('«Boshqa oynadan». Moliya javobigacha qabul yopiq.');
});

test('akt-sverkalar va bank o‘tkazmalari: holat, summalar, javobingiz va jami', async ({ page }) => {
  await page.clock.setFixedTime(Date.parse('2027-02-02T06:00:00Z'));
  setMockPaymentsClock(Date.parse('2027-02-02T06:00:00Z'));
  addMockSettlement({ id: '2', number: 'AS-0002', periodStart: '2027-01-11', periodEnd: '2027-01-17', status: 'PAID', totalAmount: 5_600_000, exportedTotal: 5_460_000, debtDeducted: 140_000, exportedAt: '2027-01-25T04:00:00.000Z', paidAt: '2027-01-27T07:15:00.000Z' });
  addMockSettlement({ id: '3', number: 'AS-0003', periodStart: '2027-01-18', periodEnd: '2027-01-24', status: 'EXPORTED', totalAmount: 3_080_000, exportedTotal: 3_080_000, exportedAt: '2027-02-01T04:00:00.000Z', acceptedAt: '2027-01-26T05:00:00.000Z', acceptedBy: 'U-0002', acceptedTotal: 3_080_000 });
  addMockSettlement({
    id: '4', number: 'AS-0004', periodStart: '2027-01-25', periodEnd: '2027-01-31', totalAmount: 1_260_000,
    disputes: [{ id: '9', settlementId: '4', settlementNumber: 'AS-0004', wholesalerId: '7', comment: 'L-1071 aktda yo‘q', createdBy: 'U-0002', createdAt: '2027-02-01T09:00:00.000Z', status: 'OPEN', answer: null, answeredBy: null, answeredAt: null }],
  });
  await openPayments(page, '/wholesaler/payments/acts');
  const table = page.getByTestId('acts-table');
  await expect(table.locator('tbody tr')).toHaveCount(4);
  const row = (number: string) => table.locator('tbody tr', { hasText: number });
  await expect(row('AS-0004').getByTestId('act-state')).toHaveText('E’tiroz bildirildi');
  await expect(row('AS-0004')).toContainText('e’tiroz 01.02.2027, 14:00');
  await expect(row('AS-0003').getByTestId('act-state')).toHaveText('Bank faylida');
  await expect(row('AS-0003')).toContainText('qabul 26.01.2027, 10:00');
  await expect(row('AS-0002').getByTestId('act-state')).toHaveText('To‘landi');
  await expect(row('AS-0002')).toContainText('5 600 000 so‘m');
  await expect(row('AS-0002')).toContainText('−140 000 so‘m');
  await expect(row('AS-0002')).toContainText('5 460 000 so‘m');
  await expect(row('AS-0001')).toContainText('kutilmoqda');
  await expect(page.getByTestId('payments-acts')).toContainText('4 ta akt');
  await row('AS-0003').click();
  await expect(page).toHaveURL(/\/wholesaler\/payments\/acts\/3$/);
  await expect(page.getByTestId('act-sum')).toContainText('Bank fayliga muzlatilgan');
  await expect(page.getByTestId('act-steps').locator('li').nth(2)).toContainText('01.02.2027, 09:00');

  await page.goto('/wholesaler/payments/transfers');
  const transfers = page.getByTestId('transfers-table');
  await expect(transfers.locator('tbody tr')).toHaveCount(2);
  await expect(transfers.locator('tbody tr', { hasText: 'AS-0002' })).toContainText('O‘tkazildi');
  await expect(transfers.locator('tbody tr', { hasText: 'AS-0002' })).toContainText('27.01.2027, 12:15');
  await expect(transfers.locator('tbody tr', { hasText: 'AS-0003' })).toContainText('Bankda');
  await expect(transfers.locator('tbody tr', { hasText: 'AS-0003' })).toContainText('bank tasdig‘i kutilmoqda');
  await expect(page.getByTestId('transfers-total')).toHaveText('2 ta o‘tkazma · jami 8 540 000 so‘m');
});

test('bo‘sh holatlar: o‘tkazma yo‘q, to‘langan yozuv yo‘q, hali yozuv yo‘q', async ({ page }) => {
  await openPayments(page, '/wholesaler/payments/transfers');
  await expect(page.getByTestId('payments-transfers')).toContainText('Hali o‘tkazma yo‘q');
  await expect(page.getByTestId('payments-transfers')).toContainText('Keyingi akt — 18.01.2027.');
  await page.getByRole('link', { name: 'To‘lovlar', exact: true }).click();
  await page.getByTestId('money-tab-PAID').click();
  await expect(page.getByTestId('payments-movements')).toContainText('Hali to‘lov yo‘q');

  paymentsStore.rows = [];
  await page.reload();
  await expect(page.getByTestId('payments-movements')).toContainText('Hali yozuv yo‘q');
  await expect(page.getByTestId('payments-money')).toContainText('hali sotuv yo‘q');
});

test('xato holatlari: jurnal serverda yo‘q (404), ro‘yxat yuklanmadi (500), akt topilmadi', async ({ page }) => {
  await page.route('**/api/v1/wholesaler/money/movements?**', (route) => route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ statusCode: 404, message: 'Cannot GET', errorCode: 'NOT_FOUND' }) }));
  await openPayments(page);
  await expect(page.getByTestId('money-movements-unsupported')).toContainText('Pul harakatlari jurnali hozircha mavjud emas');
  await expect(page.getByTestId('payments-payable')).toHaveText('20 080 000so‘m');
  await expect(page.getByTestId('payments-act')).toContainText('AS-0001');
  await page.unroute('**/api/v1/wholesaler/money/movements?**');

  mockPaymentFailures.movements = true;
  await page.reload();
  const card = page.getByTestId('payments-movements');
  await expect(card).toContainText('Ma’lumotni yuklab bo‘lmadi');
  mockPaymentFailures.movements = false;
  await card.getByRole('button', { name: /Qayta urinish/ }).click();
  await expect(rows(page)).toHaveCount(10);

  await page.goto('/wholesaler/payments/acts/999');
  await expect(page.getByTestId('settlement-forbidden')).toContainText('Akt topilmadi');
  await page.getByTestId('settlement-forbidden').getByRole('link', { name: 'Akt-sverkalar' }).click();
  await expect(page).toHaveURL(/\/wholesaler\/payments\/acts$/);
});

test('planshet (768): ixcham jadval, sahifa sig‘adi', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await openPayments(page);
  await expect(rows(page)).toHaveCount(10);
  await expect(movements(page).locator('thead th')).toHaveCount(4);
  await expect(rows(page).nth(1)).toContainText('10 dona · Elchi: kutilmoqda');
  expect(await findClippedBlocks(page)).toEqual([]);
  await openActsOnPhoneOrTablet(page);
});

test('telefon (390): kartalar tartibi, ro‘yxat, «Yana 10 ta qator», filtr varag‘i', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPayments(page);
  const list = movements(page).locator('li');
  await expect(list).toHaveCount(10);
  await expect(list.first()).toContainText('L-0912 · mijoz qaytardi, 11:42');
  await expect(page.getByTestId('payments-movements')).toContainText('10 / 33 ta qator · 189 yozuv');
  await page.getByRole('button', { name: 'Yana 10 ta qator' }).click();
  await expect(list).toHaveCount(20);

  await page.getByRole('button', { name: 'Filtrlar' }).click();
  const sheet = page.getByTestId('money-filters');
  await sheet.getByLabel('Mahsulot').selectOption({ label: 'Bolalar termos shishasi' });
  await sheet.getByRole('button', { name: 'Ko‘rsatish' }).click();
  await expect(page.getByRole('button', { name: /Filtrlar/ })).toContainText('1');
  await expect(page.getByTestId('payments-movements')).toContainText('Bolalar termos shishasi');
  await expect(list.first()).toContainText('Bolalar termos shishasi');

  // Kartalar tartibi (optovik-tolovlar.mobil): pul → akt → «qachon» → harakatlar.
  const top = async (testId: string) => (await page.getByTestId(testId).boundingBox())?.y ?? 0;
  expect(await top('payments-money')).toBeLessThan(await top('payments-act'));
  expect(await top('payments-act')).toBeLessThan(await top('payments-when'));
  expect(await top('payments-when')).toBeLessThan(await top('payments-movements'));
  expect(await clippedBlocks(page)).toEqual([]);
  await openActsOnPhoneOrTablet(page);
});

/** Akt sahifasi tor ekranda: amallar va qatorlar sig'adi. */
async function openActsOnPhoneOrTablet(page: Page) {
  await page.goto('/wholesaler/payments/acts/1');
  await expect(page.getByTestId('act-pdf')).toBeVisible();
  await expect(page.getByTestId('act-accept')).toBeVisible();
  expect(await findClippedBlocks(page)).toEqual([]);
}
