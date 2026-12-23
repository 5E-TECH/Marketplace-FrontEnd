import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { bonusReportRow, bonusTotals, monthBounds } from '../../src/features/financeBonus/lib/bonusRules';
import { db } from '../../src/mocks/db';
import {
  addMockBonusLead,
  deliverMockBonusLead,
  mockBonusEntries,
  mockBonusExports,
  mockBonusReport,
  refuseMockBonusLead,
  resetMockFinanceBonus,
  returnMockBonusLead,
} from '../../src/mocks/handlers/financeBonus';
import { addMockReceiptOrder, mockReceiptDay, mockReceiptOrders, mockReceiptSummary, resetMockReceipts, toReceipt } from '../../src/mocks/handlers/financeReceipts';
import { formatMoneyNbsp } from '../../src/shared/ui/MoneyText/formatMoney';
import { openStaffLogin } from './support/auth';
import { findClippedBlocks } from './support/layout';
import { installMockApi } from './support/mockApi';
import { logoutViaUserMenu, mainNav, pageTitle } from './support/shell';

/**
 * FE-44 «Moliya: operator bonuslari va fiskal cheklar»: kartadagi TC1–TC5 va qabul mezonlari 1–4. Bonus hisoboti va
 * CSV — backend b0e9ab7 (BE-51) shaklida: mock = backend (`OperatorBonusReportDto`, CSV ustunlari, 400/403 matnlari,
 * `forbidNonWhitelisted`); real backendda ham tekshirilgan (real/fe44-check.mjs). Bonuslar ro'yxati, vedomost PDF va
 * cheklar — taklif (backendda yo'q): MSW (operator-bonus.service.ts, parcel.service.ts `fiscalProblem` qoidalari),
 * real backenddagi 404 — «server hali bermaydi» holati (pastdagi testlar). Vaqt — 19.12.2026, 14:14 (Toshkent).
 */
const NOW = Date.parse('2026-12-19T09:14:00Z');
const DAY = 86_400_000;
const MONTH = '2026-12';
const PREV = '2026-11';
const FINANCE = '900000006';
const OPERATOR = '900000003';
const ADMIN = '900000007';
const SUPERADMIN = '900000008';
/** Backend CSV sarlavhasi (operator-bonus.service.ts `operatorBonusCsv`). */
const CSV_HEADER = [
  'Operator ID', 'Operator', 'Sotuvlar', 'Sotuv bonusi (yozilgan), so‘m', 'Upsell tovarlar', 'Upsell bonusi (yozilgan), so‘m', 'Bekor qilingan',
  'Bekor qilingan, so‘m', 'shundan qaytarish, so‘m', 'shundan firibgarlik, so‘m', 'Sotuv bonusi (sof), so‘m', 'Upsell bonusi (sof), so‘m', 'Jami, so‘m',
];

const money = (value: number) => (value < 0 ? `\u2212${formatMoneyNbsp(-value)}` : formatMoneyNbsp(value));
const minus = (value: number) => (value > 0 ? `\u2212${formatMoneyNbsp(value)}` : '0');
const toast = (page: Page, title: string) => page.locator('.ant-notification-notice').filter({ hasText: title });
const unNbsp = (text: string) => Number(text.replace(/[\s\u00a0]|so‘m/g, '').replace('\u2212', '-'));
const reportRow = (month: string, operatorId: string) => mockBonusReport(month).items.find((item) => item.operatorId === operatorId);

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context, page }) => {
  test.setTimeout(60_000);
  await installMockApi(context);
  resetMockFinanceBonus(NOW);
  resetMockReceipts(NOW);
  await page.clock.setFixedTime(NOW);
});

async function signIn(page: Page, phone = FINANCE) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function openBonuses(page: Page, query = '') {
  await page.goto(`/finance/operator-bonuses${query}`);
  await expect(page.getByTestId('obn-table')).toBeVisible();
}

async function openReceipts(page: Page, query = '') {
  await page.goto(`/finance/receipts${query}`);
  await expect(page.getByTestId('fck-list')).toBeVisible();
}

test.describe('Operator bonuslari', () => {
  test('TC1: oy tanlandi → har operator qatori va jami; qabul mezoni 1: summalar BE-51 hisoboti bilan bir xil', async ({ page }) => {
    await signIn(page);
    await expect(mainNav(page).getByRole('link', { name: 'Operator bonuslari' })).toBeVisible();
    const sent = page.waitForRequest((request) => request.url().includes('/api/v1/admin/finance/operator-bonuses?'));
    await page.goto('/finance/operator-bonuses');
    // Backend `forbidNonWhitelisted`: query da faqat `month`.
    expect([...new URL((await sent).url()).searchParams.keys()]).toEqual(['month']);
    await expect(page.getByTestId('obn-table')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Dekabr 2026 — operator bonuslari' })).toBeVisible();
    await expect(page.getByTestId('obn-stage')).toHaveText('Oy davom etmoqda');

    await page.getByRole('combobox', { name: 'Oy:' }).selectOption(PREV);
    await expect(page).toHaveURL(/\?oy=2026-11$/);
    await expect(page.getByRole('heading', { name: 'Noyabr 2026 — operator bonuslari' })).toBeVisible();
    await expect(page.getByTestId('obn-stage')).toHaveText('Oy yopilgan');

    const report = mockBonusReport(PREV);
    expect(report.items.length).toBeGreaterThan(5);
    await expect(page.getByTestId('obn-table').locator('tbody tr')).toHaveCount(report.items.length);
    for (const row of report.items) {
      const line = page.getByTestId(`obn-row-${row.operatorId}`);
      const cells = line.locator('td');
      await expect(line).toContainText(String(row.operatorId));
      await expect(cells.nth(2)).toHaveText(String(row.sales));
      await expect(cells.nth(6)).toContainText(money(row.salesBonusEarned));
      await expect(cells.nth(7)).toContainText(money(row.upsellBonusEarned));
      await expect(cells.nth(8)).toContainText(minus(row.cancelled));
      await expect(cells.last()).toHaveText(money(row.total));
      // Tasdiq va rad sonlari hisobotda yo'q — dizayn ustuni qoladi, «—».
      await expect(cells.nth(1)).toHaveText('—');
    }
    await expect(page.getByTestId('obn-totals')).toContainText(`Jami · ${report.items.length} ta operator`);
    await expect(page.getByTestId('obn-total')).toHaveText(money(report.totals.total));
    await expect(page.getByTestId('obn-totals').locator('td').nth(1)).toHaveText(String(report.totals.sales));
    await expect(page.getByTestId('obn-report')).toContainText('01.11.2026–30.11.2026');
    await expect(page.getByTestId('obn-fact-sales')).toHaveText(`${report.totals.sales} ta buyurtma · ${report.totals.upsells} ta upsell`);
    await expect(page.getByTestId('obn-missing-note')).toContainText('oylik hisobotda hali yo‘q');
    // Jami = sotuv + upsell − qaytarib olingan (har qatorda va jami qatorida).
    for (const row of [...report.items, report.totals]) expect(row.total).toBe(row.salesBonusEarned + row.upsellBonusEarned - row.cancelled);
  });

  test('TC2: server CSV si — «Jami» qatori va ustun yig‘indisi ekrandagi jami bilan bir xil; yuklab olish auditga yoziladi', async ({ page }) => {
    await signIn(page);
    await openBonuses(page);
    const report = mockBonusReport(MONTH);
    const shown = unNbsp(await page.getByTestId('obn-total').innerText());
    expect(shown).toBe(report.totals.total);

    const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('obn-csv').click()]);
    expect(download.suggestedFilename()).toBe('operator-bonus_2026-12.csv');
    const csv = readFileSync(await download.path(), 'utf8');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.slice(1).replace(/\r\n$/, '').split('\r\n');
    expect(lines[0].split(';')).toEqual(CSV_HEADER);
    const rows = lines.slice(1).map((line) => line.split(';'));
    const itemRows = rows.slice(0, -1);
    const totalRow = rows.at(-1) ?? [];
    expect(totalRow.slice(0, 2)).toEqual(['', 'Jami']);
    await expect(page.getByTestId('obn-table').locator('tbody tr')).toHaveCount(itemRows.length);
    const jami = CSV_HEADER.indexOf('Jami, so‘m');
    expect(Number(totalRow[jami])).toBe(shown);
    expect(itemRows.reduce((sum, row) => sum + Number(row[jami]), 0)).toBe(shown);
    for (const row of itemRows) {
      await expect(page.getByTestId(`obn-row-${row[0]}`).locator('td').last()).toHaveText(money(Number(row[jami])));
    }
    await expect(toast(page, 'CSV yuklandi')).toContainText(`jami ${money(shown)} so‘m`);
    const exports = mockBonusExports();
    expect(exports).toHaveLength(1);
    expect(typeof exports[0].actorId).toBe('string');
    expect(exports[0].month).toBe(MONTH);
  });

  test('TC4: yetkazilgan upsell buyurtma → operator bonusida qator; qaytarilsa «bekor», jami kamayadi', async ({ page }) => {
    const before = reportRow(MONTH, '1051');
    const lead = addMockBonusLead('1051', NOW - 3 * DAY, 1);
    // Yetkazildi: sotuv bonusi (tasdiqlagan operatorga) + upsell bonusi (qo'shgan operatorga).
    expect(deliverMockBonusLead(lead.id, NOW - 2 * DAY)).toBe(2);
    // Mijoz olmagan buyurtma — bonus yo'q.
    const refused = addMockBonusLead('1051', NOW - 3 * DAY, 1);
    refuseMockBonusLead(refused.id, NOW - 2 * DAY);

    await signIn(page);
    await openBonuses(page);
    const row = page.getByTestId('obn-row-1051');
    const earned = reportRow(MONTH, '1051');
    expect((earned?.upsellBonusEarned ?? 0) - (before?.upsellBonusEarned ?? 0)).toBe(db.operatorBonus.upsellBonus);
    expect((earned?.salesBonusEarned ?? 0) - (before?.salesBonusEarned ?? 0)).toBe(db.operatorBonus.saleBonus);
    await expect(row.locator('td').nth(7)).toContainText(money(earned?.upsellBonusEarned ?? 0));
    await expect(row.locator('td').last()).toHaveText(money(earned?.total ?? 0));

    await row.getByRole('button', { name: 'Dilnoza Rahimova — bonuslar' }).click();
    const dialog = page.getByTestId('obn-lines');
    const lines = dialog.locator('li').filter({ hasText: lead.orderNumber });
    await expect(lines).toHaveCount(2);
    await expect(lines.filter({ hasText: 'Upsell bonusi' })).toHaveAttribute('data-state', 'earned');
    await expect(lines.filter({ hasText: 'Upsell bonusi' })).toContainText(`+${money(db.operatorBonus.upsellBonus)}`);
    await expect(lines.filter({ hasText: 'Sotuv bonusi' })).toContainText('Yozildi');
    await expect(dialog.locator('li').filter({ hasText: refused.orderNumber })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Yopish' }).last().click();

    returnMockBonusLead(lead.id, NOW - 3_600_000);
    await page.reload();
    const after = reportRow(MONTH, '1051');
    expect((earned?.total ?? 0) - (after?.total ?? 0)).toBe(db.operatorBonus.upsellBonus + db.operatorBonus.saleBonus);
    expect((after?.cancelledReturned ?? 0) - (earned?.cancelledReturned ?? 0)).toBe(db.operatorBonus.upsellBonus + db.operatorBonus.saleBonus);
    await expect(row.locator('td').last()).toHaveText(money(after?.total ?? 0));
    await expect(row.locator('td').nth(8)).toContainText(minus(after?.cancelled ?? 0));
    await expect(row).toHaveAttribute('data-cancelled', 'true');

    await row.getByRole('button', { name: 'Dilnoza Rahimova — bonuslar' }).click();
    const cancelled = page.getByTestId('obn-lines').locator('li').filter({ hasText: lead.orderNumber });
    await expect(cancelled).toHaveCount(2);
    for (const item of await cancelled.all()) {
      await expect(item).toHaveAttribute('data-state', 'cancelled');
      await expect(item).toContainText('Yozildi va bekor qilindi');
      await expect(item).toContainText('Sabab: buyurtma qaytarildi');
    }
    await expect(page.getByTestId('obn-lines-cancelled')).toHaveText(minus(after?.cancelled ?? 0));
    await expect(page.getByTestId('obn-lines-net')).toHaveText(`${money(after?.total ?? 0)} so‘m`);
  });

  test('qaytarish qaytarilgan oyda ayiriladi — o‘tgan oy o‘zgarmaydi, oy jami manfiy bo‘lishi mumkin', async ({ page }) => {
    const nov = reportRow(PREV, '1062');
    const lead = addMockBonusLead('1062', Date.parse('2026-11-20T07:00:00Z'), 2);
    deliverMockBonusLead(lead.id, Date.parse('2026-11-22T07:00:00Z'));
    const novWith = reportRow(PREV, '1062');
    returnMockBonusLead(lead.id, NOW - 2 * DAY);
    expect(reportRow(PREV, '1062')).toEqual(novWith);
    expect((novWith?.upsellBonusEarned ?? 0) - (nov?.upsellBonusEarned ?? 0)).toBe(2 * db.operatorBonus.upsellBonus);

    await signIn(page);
    await openBonuses(page);
    const dec = reportRow(MONTH, '1062');
    expect(dec?.cancelledCount).toBeGreaterThanOrEqual(4);
    await expect(page.getByTestId('obn-row-1062').locator('td').last()).toHaveText(money(dec?.total ?? 0));
    await page.getByTestId('obn-row-1062').getByRole('button', { name: /Zarina Hamidova/ }).click();
    const line = page.getByTestId('obn-lines').locator('li').filter({ hasText: lead.orderNumber });
    await expect(line).toHaveCount(3);
    await expect(line.first()).toHaveAttribute('data-state', 'cancelled');
    await expect(line.first()).toContainText('o‘tgan oyda yozilgan');
    await page.getByTestId('obn-lines').getByRole('button', { name: 'Yopish' }).last().click();

    await page.getByRole('combobox', { name: 'Oy:' }).selectOption(PREV);
    await expect(page.getByTestId('obn-row-1062').locator('td').last()).toHaveText(money(novWith?.total ?? 0));
  });

  test('firibgarlik qarori: bonus shu oyda qaytarib olinadi — «shundan firibgarlik» va sabab', async ({ page }) => {
    const temur = reportRow(MONTH, '1060');
    expect(temur?.cancelledFraud).toBeGreaterThan(0);
    await signIn(page);
    await openBonuses(page);
    const row = page.getByTestId('obn-row-1060');
    await expect(row.locator('td').nth(8)).toContainText(minus(temur?.cancelled ?? 0));
    await expect(row.locator('td').nth(8)).toHaveAttribute('title', `qaytarish ${money(temur?.cancelledReturned ?? 0)} · firibgarlik ${money(temur?.cancelledFraud ?? 0)} so‘m`);
    await row.getByRole('button', { name: /Temur Komilov/ }).click();
    const dialog = page.getByTestId('obn-lines');
    await expect(dialog.locator('li[data-state="cancelled"]').filter({ hasText: 'Sabab: firibgarlik qarori' }).first()).toBeVisible();
    await expect(page.getByTestId('obn-lines-totals')).toContainText(`firibgarlik ${money(temur?.cancelledFraud ?? 0)} so‘m`);
    await expect(page.getByTestId('obn-lines-net')).toHaveText(`${money(temur?.total ?? 0)} so‘m`);
  });

  test('qabul mezoni 3: bonus summasi statistika API si bilan bir xil (salesBonus, upsellBonus — bitta formula)', async ({ page }) => {
    await signIn(page);
    await openBonuses(page);
    const { start, end } = monthBounds(MONTH);
    for (const operatorId of ['1051', '1060', '1062']) {
      // `/operator/stats` va hisobot backendda bitta `bonusTotals` dan o'qiydi (real tekshiruvda ikkalasi solishtirilgan).
      const [stats] = bonusTotals(mockBonusEntries(), start, end, operatorId).map((totals) => bonusReportRow(totals, null));
      const row = reportRow(MONTH, operatorId);
      expect(row && { salesBonus: row.salesBonus, upsellBonus: row.upsellBonus }).toEqual({ salesBonus: stats.salesBonus, upsellBonus: stats.upsellBonus });
      await expect(page.getByTestId(`obn-row-${operatorId}`).locator('td').last()).toHaveText(money(stats.salesBonus + stats.upsellBonus));
    }
  });

  test('mock = backend: ortiqcha parametr va noto‘g‘ri oy — 400 (backend matni), kelajak oy — 200 bo‘sh', async ({ page }) => {
    await signIn(page);
    await openBonuses(page);
    const call = (query: string) => page.evaluate(async (url) => {
      const response = await fetch(url, { credentials: 'include', headers: { 'X-Requested-With': 'XMLHttpRequest' } });
      return { status: response.status, body: await response.json() as { message: unknown; errorCode?: string; details?: unknown; data?: { items: unknown[]; to: string } } };
    }, `/api/v1/admin/finance/operator-bonuses${query}`);
    const extra = await call('?month=2026-12&operatorId=1051');
    expect(extra.status).toBe(400);
    expect(extra.body).toMatchObject({ errorCode: 'VALIDATION_ERROR', message: ['property operatorId should not exist'], details: [{ field: 'operatorId', error: 'property operatorId should not exist' }] });
    const bad = await call('?month=2026-13');
    expect(bad.body).toMatchObject({ errorCode: 'VALIDATION_ERROR', message: ['month: YYYY-MM kerak'], details: [{ field: '', error: 'month: YYYY-MM kerak' }] });
    const future = await call('?month=2027-03');
    expect(future.status).toBe(200);
    expect(future.body.data).toMatchObject({ items: [], to: '2027-03-31' });
  });

  test('vedomost PDF yuklanadi; server bermasa (404) — «hali tayyor emas», soxta fayl yo‘q', async ({ page }) => {
    await signIn(page);
    await openBonuses(page);
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('obn-statement').click()]);
    expect(download.suggestedFilename()).toBe('operator-bonus_2026-12.pdf');
    await expect(toast(page, 'Vedomost yuklandi')).toBeVisible();

    await page.route('**/api/v1/admin/finance/operator-bonuses/statement**', (route) => route.fulfill({ status: 404, json: { message: 'Not Found' } }));
    await page.getByTestId('obn-statement').click();
    await expect(page.getByTestId('obn-statement-missing')).toContainText('Vedomost hali tayyor emas.');
    await expect(page.getByTestId('obn-statement-missing')).toContainText('Hozircha CSV dan foydalaning');
  });

  test('stavka hisobotning o‘zidan (moliya ham ko‘radi); sozlama endpointi chaqirilmaydi; bonuslar ro‘yxati 404 — ochiq izoh', async ({ page }) => {
    const settingCalls: string[] = [];
    page.on('request', (request) => { if (request.url().includes('/api/v1/admin/operator-bonus')) settingCalls.push(request.url()); });
    await signIn(page);
    await openBonuses(page);
    await expect(page.getByTestId('obn-rate')).toHaveText(`sotuv ${money(db.operatorBonus.saleBonus)} · upsell ${money(db.operatorBonus.upsellBonus)} so‘m`);
    expect(settingCalls).toEqual([]);

    await page.route('**/api/v1/admin/finance/operator-bonuses/*/lines**', (route) => route.fulfill({ status: 404, json: { statusCode: 404, message: 'Cannot GET', errorCode: 'NOT_FOUND' } }));
    const row = mockBonusReport(MONTH).items[0];
    await page.getByTestId(`obn-row-${row.operatorId}`).getByRole('button').click();
    await expect(page.getByTestId('obn-lines-unavailable')).toContainText('Server bonuslar ro‘yxatini hali bermaydi');
    await expect(page.getByTestId('obn-lines').locator('li')).toHaveCount(0);
    await expect(page.getByTestId('obn-lines-net')).toHaveText(`${money(row.total)} so‘m`);
  });
});

test.describe('Cheklar', () => {
  test('TC5: chek ma’lumoti yetmagan buyurtma «Chek yo‘q» filtrida (sababi — qaysi tovar va nima yo‘q)', async ({ page }) => {
    const order = addMockReceiptOrder({ mxikCode: null });
    expect(toReceipt(order).status).toBe('NO_RECEIPT');
    await signIn(page);
    await openReceipts(page);

    await expect(page.getByTestId(`fck-alert-${order.orderNumber}`)).toContainText('chekka ma’lumot yetmaydi');
    const tab = page.getByTestId('fck-tab-NO_RECEIPT');
    await expect(tab).toContainText(/Chek yo‘q\s*\d+/);
    const count = Number((await tab.innerText()).match(/\d+/)?.[0]);
    expect(count).toBeGreaterThan(0);
    await tab.click();
    await expect(page).toHaveURL(/holat=NO_RECEIPT/);
    // Yangi buyurtma «Hammasi» ro‘yxatida ham birinchi — shuning uchun tab ro‘yxati kelishini son bo‘yicha kutamiz.
    const table = page.getByTestId('fck-table');
    await expect(table.locator('tbody tr')).toHaveCount(count);
    await expect(table.locator('tbody tr:not([data-status="NO_RECEIPT"])')).toHaveCount(0);
    const row = page.getByTestId(`fck-row-${order.orderNumber}`);
    await expect(row).toContainText('Raqam yo‘q');
    await expect(row).toContainText(`«${order.lines[0].name}» uchun MXIK yoki qadoq kodi kiritilmagan`);

    await row.click();
    const view = page.getByTestId('fck-view');
    await expect(view).toContainText('Chekka ma’lumot yetmaydi — Elchi chek chiqara olmaydi.');
    await expect(view.getByTestId('fck-view-problem')).toContainText('Mahsulot kartasida to‘ldirilgach Elchi chekni chiqaradi.');
    await expect(view.getByRole('button', { name: 'Chop etish' })).toBeDisabled();
  });

  test('qabul mezoni 4: chek holati faqat o‘qish — «Qayta yuborish» yopiq va sababi; moliya hech narsa yubormaydi', async ({ page }) => {
    const writes: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api/v1/') && request.method() !== 'GET' && !request.url().includes('/auth/')) writes.push(`${request.method()} ${request.url()}`);
    });
    const failed = mockReceiptOrders().map(toReceipt).find((item) => item.status === 'ERROR');
    expect(failed).toBeTruthy();
    const day = new Date(Date.parse(failed?.deliveredAt ?? '') + 5 * 3_600_000).toISOString().slice(0, 10);
    await signIn(page);
    await openReceipts(page, `?kun=${day}`);

    const alert = page.getByTestId(`fck-alert-${failed?.orderNumber}`);
    await expect(alert).toContainText('chek chiqmadi');
    await expect(alert).toContainText('Elchi rad etdi: qadoq kodi MXIK ga mos emas (Elchi kassasi)');
    await expect(alert.getByTestId('fck-resend')).toBeDisabled();
    await expect(alert).toContainText('Chekni Elchi kuryeri chiqaradi');

    const row = page.getByTestId(`fck-row-${failed?.orderNumber}`);
    await row.getByRole('button', { name: /amallar$/ }).click();
    await expect(page.getByRole('menuitem', { name: 'Qayta yuborish' })).toHaveAttribute('aria-disabled', 'true');
    await page.getByRole('menuitem', { name: 'Chekni ko‘rish' }).click();
    const view = page.getByTestId('fck-view');
    await expect(view).toContainText('Faqat ko‘rish: chekni Elchi kuryeri chiqaradi');
    await expect(view.getByRole('button', { name: 'Chop etish' })).toBeDisabled();
    await view.getByRole('button', { name: 'Yopish' }).last().click();

    for (const tab of ['ISSUED', 'PENDING', 'ERROR', 'AMOUNT_MISMATCH', 'NO_RECEIPT', 'ALL']) await page.getByTestId(`fck-tab-${tab}`).click();
    await expect(page.getByRole('button', { name: /tasdiqlash|saqlash|o‘chirish/i })).toHaveCount(0);
    expect(writes).toEqual([]);
  });

  test('bugungi xulosa, holat tablari, summa farqi oynasi va «Sverkani ochish»', async ({ page }) => {
    await signIn(page);
    await openReceipts(page);
    const summary = mockReceiptSummary('2026-12-19');
    await expect(page.getByTestId('fck-summary')).toHaveText(summary.problems
      ? `Bugun ${summary.total} ta chek: ${summary.issued} tasi chiqarildi, ${summary.problems} tasida muammo bor`
      : `Bugun ${summary.total} ta chek: ${summary.issued} tasi chiqarildi`);
    await expect(page.getByTestId('fck-tab-ALL')).toContainText(String(summary.total));
    await expect(page.getByTestId('fck-tab-PENDING')).toContainText('Elchi’dan kutilmoqda');
    await expect(page.getByTestId('fck-table').locator('tbody tr')).toHaveCount(summary.total);

    const mismatch = mockReceiptOrders().map(toReceipt).find((item) => item.status === 'AMOUNT_MISMATCH');
    expect(mismatch).toBeTruthy();
    const day = new Date(Date.parse(mismatch?.deliveredAt ?? '') + 5 * 3_600_000).toISOString().slice(0, 10);
    await openReceipts(page, `?kun=${day}`);
    await page.getByTestId(`fck-alert-${mismatch?.orderNumber}`).getByRole('button', { name: 'Ko‘rish' }).click();
    const dialog = page.getByTestId('fck-mismatch');
    await expect(dialog).toContainText('Chek summasi farq qiladi');
    await expect(dialog.getByTestId('fck-mismatch-diff')).toHaveText(`${money((mismatch?.receiptAmount ?? 0) - (mismatch?.orderAmount ?? 0))} so‘m`);
    await dialog.getByRole('button', { name: 'Sverkani ochish' }).click();
    await expect(page).toHaveURL(new RegExp(`/finance\\?kun=${day}$`));
  });

  test('qidiruv, «Hamma kunlar», eksport CSV (filtrdagi cheklar) va PDF (server bermasa — toast)', async ({ page }) => {
    await signIn(page);
    await openReceipts(page);
    const target = mockReceiptOrders().map(toReceipt).find((item) => item.number && item.status === 'ISSUED');
    await page.getByRole('combobox', { name: 'Davr:' }).selectOption('hammasi');
    await expect(page).toHaveURL(/kun=hammasi/);
    await page.getByRole('searchbox', { name: 'Qidiruv' }).fill(target?.number ?? '');
    await expect(page.getByTestId('fck-table').locator('tbody tr')).toHaveCount(1);
    await expect(page.getByTestId(`fck-row-${target?.orderNumber}`)).toBeVisible();

    await page.getByRole('searchbox', { name: 'Qidiruv' }).fill('');
    // Har qadamdan keyin jadval yangi ro'yxat bilan chizilib bo'lishini kutamiz. Sekin CI da jadval qayta chizilayotganda
    // tab yoki ochiq menyu siljiydi va bosish (pointerdown → pointerup) elementga emas, sahifaga tushadi: tab tanlanmay
    // qolardi, «Eksport — CSV» esa eksportni boshlamasdi (yuklab olish kutilib test vaqti tugardi).
    await expect(page).not.toHaveURL(/[?&]q=/);
    await expect(page.getByTestId('fck-table').locator('tbody tr')).toHaveCount(20);
    const errors = mockReceiptOrders().map(toReceipt).filter((item) => item.status === 'ERROR');
    await page.getByTestId('fck-tab-ERROR').click();
    await expect(page.getByTestId('fck-tab-ERROR')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('fck-table').locator('tbody tr')).toHaveCount(errors.length);
    await page.getByTestId('fck-export').click();
    await expect(page.getByRole('menuitem', { name: 'Eksport — CSV' })).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Eksport — CSV' }).click()]);
    expect(download.suggestedFilename()).toBe('cheklar_hamma-kunlar.csv');
    const lines = readFileSync(await download.path(), 'utf8').replace(/^\uFEFF/, '').trim().split('\r\n');
    expect(lines).toHaveLength(errors.length + 1);
    await expect(toast(page, 'Eksport tayyor')).toContainText(`${errors.length} ta chek`);

    await page.route('**/api/v1/admin/finance/receipts/export**', (route) => route.fulfill({ status: 404, json: { message: 'Not Found' } }));
    await page.getByTestId('fck-export').click();
    await page.getByRole('menuitem', { name: 'Eksport — PDF' }).click();
    await expect(toast(page, 'PDF hali tayyor emas')).toContainText('Server PDF eksportni hali bermaydi');
  });

  test('bo‘sh holatlar: tabda chek yo‘q — «Hammasini ko‘rish»; kunda chek yo‘q — «Bugunga qaytish»', async ({ page }) => {
    await signIn(page);
    await openReceipts(page, '?kun=2026-11-01');
    await expect(page.getByTestId('fck-empty')).toContainText('Bu kunda chek yo‘q');
    await page.getByRole('button', { name: 'Bugunga qaytish' }).click();
    await expect(page.getByTestId('fck-table')).toBeVisible();

    // Kecha (namunada xato faqat har 3-kunda) — «Xato» tabi bo'sh.
    const yesterday = mockReceiptDay(1);
    expect(mockReceiptOrders().map(toReceipt).some((item) => item.status === 'ERROR' && new Date(Date.parse(item.deliveredAt) + 5 * 3_600_000).toISOString().startsWith(yesterday))).toBe(false);
    await openReceipts(page, `?kun=${yesterday}`);
    await page.getByTestId('fck-tab-ERROR').click();
    await expect(page.getByTestId('fck-empty')).toContainText('Xato bilan chek yo‘q');
    await page.getByRole('button', { name: 'Hammasini ko‘rish' }).click();
    await expect(page).not.toHaveURL(/holat=/);
  });
});

test.describe('Rollar (qabul mezoni 2) va real backend holati', () => {
  test('TC3: OPERATOR → 403 ikkala sahifada, moliya so‘rovlari yuborilmaydi', async ({ page }) => {
    const financeCalls: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api/v1/admin/finance/')) financeCalls.push(request.url());
    });
    await signIn(page, OPERATOR);
    for (const path of ['/finance/operator-bonuses', '/finance/receipts']) {
      await page.goto(path);
      await expect(page.getByTestId('forbidden-page')).toContainText(path);
      await expect(pageTitle(page)).toHaveText('Ruxsat yo‘q');
    }
    await expect(mainNav(page).getByRole('link', { name: 'Operator bonuslari' })).toHaveCount(0);
    expect(financeCalls).toEqual([]);
  });

  test('qabul mezoni 2: faqat FINANCE va SUPERADMIN — admin 403, superadmin ochadi (menyuda faqat moliya)', async ({ page }) => {
    await signIn(page, ADMIN);
    for (const path of ['/finance/operator-bonuses', '/finance/receipts']) {
      await page.goto(path);
      await expect(page.getByTestId('forbidden-page')).toBeVisible();
    }

    await logoutViaUserMenu(page);
    await expect(page).toHaveURL(/\/login/);
    await signIn(page, SUPERADMIN);
    await openBonuses(page);
    await expect(page.getByTestId('obn-total')).toHaveText(money(mockBonusReport(MONTH).totals.total));
    await openReceipts(page);
    await expect(page.getByTestId('fck-table')).toBeVisible();
    await expect(mainNav(page).getByRole('link', { name: 'Operator bonuslari' })).toHaveCount(0);

    await logoutViaUserMenu(page);
    await expect(page).toHaveURL(/\/login/);
    await signIn(page, FINANCE);
    await expect(mainNav(page).getByRole('link')).toHaveText(['Moliya paneli', 'Elchi sverkasi', 'Hisoblar', 'Pul yechish so‘rovlari', 'Cheklar', 'Soliq hisobotlari', 'Optoviklar hisobi', 'Operator bonuslari']);
  });

  test('endpoint yo‘q (404) — «server hali bermaydi», soxta qator ham, chek ham yo‘q; 403 — ruxsat xatosi, «hali bermaydi» emas', async ({ page }) => {
    await page.route('**/api/v1/admin/finance/operator-bonuses**', (route) => route.fulfill({ status: 404, json: { message: 'Cannot GET' } }));
    await page.route('**/api/v1/admin/finance/receipts**', (route) => route.fulfill({ status: 404, json: { message: 'Cannot GET' } }));
    await signIn(page);
    await page.goto('/finance/operator-bonuses');
    await expect(page.getByTestId('obn-unavailable')).toContainText('Bonus hisobi hali ochilmagan');
    await expect(page.getByTestId('obn-unavailable')).toHaveAttribute('data-status', '404');
    await expect(page.getByTestId('obn-table')).toHaveCount(0);
    await expect(page.getByTestId('obn-csv')).toBeDisabled();

    await page.goto('/finance/receipts');
    await expect(page.getByTestId('fck-unavailable')).toContainText('Cheklar ro‘yxati hali ochilmagan');
    await expect(page.getByTestId('fck-summary')).toHaveText('Fiskal cheklar');
    await expect(page.getByTestId('fck-table')).toHaveCount(0);
    await expect(page.getByRole('tab')).toHaveCount(0);
    await expect(page.getByTestId('fck-rules')).toContainText('Chekni Elchi kuryeri posilkani topshirish paytida');

    await page.route('**/api/v1/admin/finance/operator-bonuses?**', (route) => route.fulfill({ status: 403, json: { statusCode: 403, message: 'Bu amal uchun ruxsat yetarli emas', errorCode: 'FORBIDDEN' } }));
    await page.goto('/finance/operator-bonuses');
    await expect(page.getByTestId('obn-error')).toContainText('Bonus hisobini faqat moliya va superadmin ko‘radi.');
    await expect(page.getByTestId('obn-unavailable')).toHaveCount(0);
  });
});

test.describe('Telefon (390)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('ikkala sahifa telefonda: kartalar, filtrlar varag‘i, gorizontal toshish yo‘q', async ({ page }) => {
    await signIn(page);
    await page.goto('/finance/operator-bonuses');
    await expect(page.getByTestId('obn-cards')).toBeVisible();
    await expect(page.getByTestId('obn-total')).toHaveText(`${money(mockBonusReport(MONTH).totals.total)} so‘m`);
    expect(await findClippedBlocks(page)).toEqual([]);

    await page.goto('/finance/receipts');
    await expect(page.getByTestId('fck-cards')).toBeVisible();
    expect(await findClippedBlocks(page)).toEqual([]);
    await page.getByRole('button', { name: 'Filtrlar' }).click();
    await expect(page.getByTestId('fck-filters')).toContainText('Chiqaruvchi');
    await page.getByTestId('fck-filters').getByRole('combobox', { name: 'Chiqaruvchi:' }).selectOption('ELCHI_COURIER');
    await expect(page).toHaveURL(/chiqaruvchi=ELCHI_COURIER/);
  });
});
