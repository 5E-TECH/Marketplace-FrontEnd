import { expect, test, type Browser, type Page } from '@playwright/test';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { paymentsStore } from '../../src/mocks/fixtures/wholesalerPayments';
import { mockPaymentFailures, setMockPaymentsClock } from '../../src/mocks/handlers/wholesalerPayments';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';
import { pageTitle } from './support/shell';

/**
 * FE-24 kartasi TC (TZ 6.8 MOL-7, 6.9 OPT-3, DZ-08): TC1 — akt PDF ochildi; TC2 — e'tiroz yuborildi va moliyaga
 * ko'rindi (BE-46 `GET /admin/finance/act-responses/disputes`, admin kartasi); TC3 — panelda ushlab turilgan, to'lanadigan
 * va to'langan summalar moliya hisobi bilan mos; mezon — akt summasi moliya bilan mos. Vaqt: 14.01.2027 14:37 (Toshkent).
 */
const NOW = Date.parse('2027-01-14T09:37:00Z');
const VIEWPORT = { width: 1440, height: 1000 };

test.use({ viewport: VIEWPORT });

test.beforeEach(async ({ context, page }) => {
  await installMockApi(context);
  await page.clock.setFixedTime(NOW);
  setMockPaymentsClock(NOW);
});

/** «20 080 000» — panel va admin kartasi formati (bo'shliq bilan). */
const money = (value: number) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

async function openPayments(page: Page, path = '/wholesaler/payments') {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill('900000002');
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/wholesaler$/);
  await page.goto(path);
}

/** Ikkinchi rol (moliya, admin) — o'sha mock bazasi bilan alohida kontekstda. */
async function staffPage(browser: Browser, phone: string) {
  const context = await browser.newContext({ viewport: VIEWPORT });
  await installMockApi(context, { reset: false });
  const page = await context.newPage();
  await page.clock.setFixedTime(NOW);
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
  return { context, page };
}

/** Sessiya cookie'si bilan API (brauzer orqali — mock ushlaydi). */
async function api<T>(page: Page, path: string, init?: { method: string; body: string }): Promise<{ status: number; data: T }> {
  return page.evaluate(async ([url, options]) => {
    const response = await fetch(url, options ? { method: options.method, body: options.body, headers: { 'Content-Type': 'application/json' } } : undefined);
    const json = (await response.json()) as { data: T };
    return { status: response.status, data: json.data };
  }, [path, init ?? null] as const);
}

interface SettlementRow { id: string; number: string; totalAmount: number; debtDeducted: number; exportedTotal: number | null; wholesalerId: string }
interface DisputeRow { id: string; settlementNumber: string; wholesalerId: string; comment: string; status: string; answer: string | null }

/** AS-0001 qatorlari bilan: 3 buyurtma 400 000, oldingi qaytarish qarzi 140 000 — o'tkaziladi 260 000. */
function actWithItems() {
  Object.assign(paymentsStore.settlements[0], {
    totalAmount: 400_000,
    debtDeducted: 140_000,
    items: [
      { orderId: '1188', productId: '501', quantity: 1, amount: 140_000, deliveredAt: '2026-12-30T06:20:00.000Z' },
      { orderId: '1187', productId: '504', quantity: 2, amount: 120_000, deliveredAt: '2026-12-30T08:05:00.000Z' },
      { orderId: '1179', productId: '501', quantity: 1, amount: 140_000, deliveredAt: '2026-12-31T10:40:00.000Z' },
    ],
  });
}

test('TC1 Akt PDF ochildi: akt sahifasida backend PDF ko‘rinishi, summalar va fayl nomi', async ({ page }) => {
  actWithItems();
  await openPayments(page);
  const card = page.getByTestId('payments-act');
  await expect(card).toHaveAttribute('data-view', 'READY');
  await card.getByRole('link', { name: 'Aktni ochish' }).click();
  await expect(page).toHaveURL(/\/wholesaler\/payments\/acts\/1$/);
  await expect(pageTitle(page)).toHaveText('Akt-sverka AS-0001');

  const pdf = page.waitForResponse((response) => response.url().endsWith('/wholesaler/settlements/1/act.pdf'));
  await page.getByTestId('act-pdf').click();
  const response = await pdf;
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('application/pdf');
  expect(response.headers()['content-disposition']).toContain('akt-sverka_AS-0001_2027-01-10.pdf');
  const body = (await response.body()).toString('latin1');
  expect(body.startsWith('%PDF-')).toBe(true);
  expect(body).toContain('AKT-SVERKA AS-0001');
  expect(body).toContain('Otkaziladi: 260 000 som');

  const dialog = page.getByTestId('act-pdf-dialog');
  await expect(dialog).toContainText('Akt-sverka AS-0001');
  await expect(dialog.getByTestId('print-preview')).toBeVisible();
  await expect(dialog.getByTestId('print-preview')).toHaveAttribute('src', /^blob:/);
  await expect(dialog).toContainText('04.01–10.01.2027');
  await expect(dialog).toContainText('260 000 so‘m');
  await expect(dialog).toContainText('A4 · ikki tomon imzosi uchun');
});

test('TC1: PDF tayyorlanmasa — oynada xato, sahifa ishlaydi', async ({ page }) => {
  mockPaymentFailures.pdf = true;
  await openPayments(page, '/wholesaler/payments/acts/1');
  await page.getByTestId('act-pdf').click();
  const dialog = page.getByTestId('act-pdf-dialog');
  await expect(dialog.getByTestId('print-preview')).toHaveCount(0);
  await expect(dialog.getByRole('alert')).toContainText('PDF tayyorlanmadi');
  await expect(page.getByTestId('act-sum')).toBeVisible();
});

test('mezon: akt summasi moliya bilan mos — akt sahifasi, moliya API va admin kartasi bir xil', async ({ page, browser }) => {
  actWithItems();
  await openPayments(page, '/wholesaler/payments/acts/1');
  await expect(page.getByTestId('act-sum-items')).toHaveText('400 000 so‘m');
  await expect(page.getByTestId('act-sum-payout')).toHaveText('260 000 so‘m');
  await expect(page.getByTestId('act-sum')).toContainText('−140 000 so‘m');
  await expect(page.getByTestId('act-items-total')).toHaveText('400 000 so‘m');
  const rows = page.getByTestId('act-items').locator('tbody tr');
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText('1188');
  await expect(rows.first()).toContainText('Simsiz quloqchinlar');
  await expect(rows.nth(1)).toContainText('Bolalar termos shishasi');

  const finance = await staffPage(browser, '900000006');
  const list = await api<{ items: SettlementRow[] }>(finance.page, '/api/v1/admin/finance/settlements?wholesalerId=7&page=1&limit=100');
  expect(list.status).toBe(200);
  const act = list.data.items.find((item) => item.number === 'AS-0001');
  expect(act).toBeDefined();
  const payout = act!.exportedTotal ?? Math.max(0, act!.totalAmount - act!.debtDeducted);
  await expect(page.getByTestId('act-sum-items')).toHaveText(`${money(act!.totalAmount)} so‘m`);
  await expect(page.getByTestId('act-sum-payout')).toHaveText(`${money(payout)} so‘m`);
  await finance.context.close();

  const admin = await staffPage(browser, '900000007');
  await admin.page.goto('/admin/wholesalers/7');
  await admin.page.getByRole('tab', { name: 'Pul va aktlar' }).click();
  const row = admin.page.getByTestId('wholesaler-settlements').locator('tbody tr', { hasText: 'AS-0001' });
  await expect(row).toContainText('400 000');
  await expect(row).toContainText('140 000');
  await admin.context.close();
});

test('TC2 E’tiroz yuborildi → moliyaga ko‘rindi: moliya API, admin kartasi, moliya javobi optovikda', async ({ page, browser }) => {
  // Uch kontekst (optovik, moliya, admin): CI da ~30 s — chegaraga tegib turadi.
  test.setTimeout(60_000);
  const comment = '10.01 gacha yetkazilgan 146 dona aktga kirmagan — sababi?';
  await openPayments(page, '/wholesaler/payments/acts/1');
  await expect(page.getByTestId('act-thread')).toContainText('Hali javob yo‘q');
  await page.getByTestId('act-dispute').click();
  const dialog = page.getByTestId('act-dispute-dialog');
  await expect(dialog).toContainText('AS-0001 aktiga e’tiroz');
  await dialog.getByLabel('Nima noto‘g‘ri?').fill('ab');
  await dialog.getByRole('button', { name: 'Yuborish' }).click();
  await expect(dialog).toContainText('Kamida 3 ta belgi yozing');
  await dialog.getByLabel('Nima noto‘g‘ri?').fill(comment);
  await dialog.getByRole('button', { name: 'Yuborish' }).click();
  await expect(page.locator('.ant-notification-notice').last()).toContainText('E’tiroz yuborildi');
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('settlement-page')).toHaveAttribute('data-view', 'DISPUTED');
  await expect(page.getByTestId('act-state')).toHaveText('E’tiroz bildirildi');
  await expect(page.getByTestId('act-thread')).toContainText(comment);
  await expect(page.getByTestId('act-thread')).toContainText('Moliya javobi kutilmoqda.');
  // Javobgacha qabul va yana e'tiroz yopiq (BE-46 409).
  await expect(page.getByTestId('act-accept')).toHaveCount(0);
  await expect(page.getByTestId('act-dispute')).toHaveCount(0);

  // Moliya (FINANCE): e'tiroz BE-46 ro'yxatida — ochiq, optovik va akt bilan.
  const finance = await staffPage(browser, '900000006');
  const disputes = await api<{ items: DisputeRow[] }>(finance.page, '/api/v1/admin/finance/act-responses/disputes?page=1&limit=100');
  expect(disputes.status).toBe(200);
  const stored = disputes.data.items.find((item) => item.comment === comment);
  expect(stored).toMatchObject({ settlementNumber: 'AS-0001', wholesalerId: '7', status: 'OPEN', answer: null });

  // Admin kartasi: «Optovik javobi» — E'tiroz va matn.
  const admin = await staffPage(browser, '900000007');
  await admin.page.goto('/admin/wholesalers/7');
  await admin.page.getByRole('tab', { name: 'Pul va aktlar' }).click();
  const row = admin.page.getByTestId('wholesaler-settlements').locator('tbody tr', { hasText: 'AS-0001' });
  await expect(row.getByTestId('settlement-response')).toContainText('E’tiroz');
  await expect(row.getByTestId('settlement-response')).toContainText(comment);
  await admin.context.close();

  // Moliya javob beradi — optovik aktida ko'rinadi, qabul yana ochiladi.
  const answer = 'Bu tovarlarning qaytarish muddati 20.01 da tugaydi — 25.01 aktiga kiradi.';
  const answered = await api<DisputeRow>(finance.page, `/api/v1/admin/finance/act-responses/disputes/${stored!.id}/answer`, { method: 'POST', body: JSON.stringify({ comment: answer }) });
  expect(answered.status).toBe(200);
  await finance.context.close();

  await page.reload();
  await expect(page.getByTestId('act-state')).toHaveText('Javob keldi');
  await expect(page.getByTestId('act-thread')).toContainText(answer);
  await expect(page.getByTestId('act-accept')).toBeVisible();
  await page.goto('/wholesaler/payments');
  await expect(page.getByTestId('payments-act')).toHaveAttribute('data-view', 'ANSWERED');
  await expect(page.getByTestId('payments-act')).toContainText(`«${answer}»`);
  await expect(page.getByTestId('payments-act').getByRole('button', { name: 'Yana e’tiroz' })).toBeVisible();
});

test('TC3 Panelda ushlab turilgan, to‘lanadigan va to‘langan summalar moliya hisobi bilan mos (OPT-3)', async ({ page, browser }) => {
  // To'langan ham bo'lsin: 30–31.12 sotuvlari bank o'tkazmasi bilan to'langan.
  paymentsStore.rows.filter((row) => row.day < '2027-01-01' && row.state === 'PAYABLE').forEach((row) => {
    row.state = 'PAID';
    row.settlementNumber = 'AS-0000';
  });
  await openPayments(page);
  const finance = await api<{ money: { held: number; payable: number; paid: number } }>(page, '/api/v1/wholesaler/dashboard');
  expect(finance.status).toBe(200);
  const { held, payable, paid } = finance.data.money;
  expect({ held, payable, paid }).toEqual({ held: 2_420_000, payable: 17_260_000, paid: 2_820_000 });

  await expect(page.getByTestId('payments-payable')).toHaveText(`${money(payable)}so‘m`);
  await expect(page.getByTestId('payments-held')).toHaveText(`${money(held)} so‘m`);
  await expect(page.getByTestId('payments-paid')).toHaveText(`${money(paid)} so‘m`);
  await expect(page.getByTestId('payments-written')).toContainText(`${money(held + payable + paid)} so‘m`);
  await expect(page.getByTestId('payments-money')).toContainText('oxirgi o‘tkazma — «Bank o‘tkazmalari»da');

  // Pul harakatlari tablari ham shu jurnaldan: «To'langan» — 23 yozuv.
  await expect(page.getByTestId('money-tab-PAID')).toContainText('23');

  // Admin kartasi (moliya hisobi): o'sha summalar.
  const admin = await staffPage(browser, '900000007');
  await admin.page.goto('/admin/wholesalers/7');
  const card = admin.page.getByRole('region', { name: 'Pul va aktlar' });
  await expect(card).toContainText(money(payable));
  await expect(card).toContainText(money(held));
  await expect(card).toContainText(money(paid));
  await admin.context.close();
});
