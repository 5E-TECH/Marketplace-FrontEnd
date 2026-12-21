import { readFileSync } from 'node:fs';
import { expect, test, type BrowserContext, type Download, type Page } from '@playwright/test';
import { tk } from '../../src/mocks/fixtures/sellerFinance';
import { addMockApplication, addMockPaidWithdrawal, mockRevealAudit, mockTaxSources, resetMockWithdrawals } from '../../src/mocks/handlers/financeWithdrawals';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { setMockSellerFinanceNow } from '../../src/mocks/handlers/sellerFinance';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-43 «Soliq hisobotlari» (MOL-8): moliya oy tanlaydi — 1% reestri va jami, CSV/XLSX; JShShIR niqoblangan,
 * «Ko‘rsatish» — audit; sotuvchi daromad va soliq ma'lumotnomasini oladi. Namuna lahzasi 14.01.2027, 14:37 (Toshkent).
 * Yanvar (namuna): Akmal Rasulov 650 000, Zafar Qodirov 1 300 000, Davron Ergashev 260 000 — soliq 22 100.
 * Dekabr (shu yerda qo'shiladi): Firdavs Olimov 300 000; Jasur Toshmatov 650 000 + 692 500 (ariza to'lovdan keyin);
 * Nargiza Olimova 75 000 (ariza rad etilgan); arizasiz U-0142 125 050 — soliq 3 000 + 13 425 + 750 + 1 251 = 18 426.
 * 30.11, 23:30 dagi 50 000 — noyabrga tushadi (Toshkent kuni).
 */
const NOW = Date.parse('2027-01-14T09:37:00Z');
const DEC = { sellers: 4, payouts: 5, gross: '1 842 550', tax: '18 426', net: '1 824 124' };

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context, page }) => {
  test.setTimeout(60_000);
  await installMockApi(context);
  resetMockWithdrawals(NOW);
  addMockPaidWithdrawal('U-0001', 692_500, tk('2026-12-19', '12:50'));
  addMockPaidWithdrawal('U-0001', 650_000, tk('2026-12-05', '11:30'));
  addMockPaidWithdrawal('U-0104', 300_000, tk('2026-12-26', '15:00'));
  addMockPaidWithdrawal('U-0138', 75_000, tk('2026-12-10', '10:00'));
  addMockPaidWithdrawal('U-0142', 125_050, tk('2026-12-03', '09:00'));
  addMockPaidWithdrawal('U-0104', 50_000, '2026-11-30T18:30:00Z');
  setMockSellerFinanceNow(NOW);
  await page.clock.setFixedTime(NOW);
});

async function signIn(page: Page, phone: string) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function loginSeller(page: Page, context: BrowserContext) {
  await context.addCookies([{ name: 'mockSellerFinance', value: 'taxes', url: test.info().project.use.baseURL }]);
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill('900000001');
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/affiliate$/);
}

/** Reestr so'rovlari: qaysi parametrlar ketdi (backend `forbidNonWhitelisted` — ortiqchasi 400). */
function watchQueries(page: Page) {
  const seen: { path: string; params: Record<string, string> }[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (/\/api\/v1\/admin\/finance\/(withdrawals|self-employed)$/.test(url.pathname) && request.method() === 'GET') {
      seen.push({ path: url.pathname.replace(/^.*\/admin\/finance\//, ''), params: Object.fromEntries(url.searchParams) });
    }
  });
  return seen;
}

const registry = (page: Page) => page.getByTestId('tax-registry');
const row = (page: Page, id: string) => page.getByTestId(`tax-row-${id}`);
const toast = (page: Page, title: string) => page.locator('.ant-notification-notice').filter({ hasText: title });
const pickMonth = (page: Page, month: string) => page.getByRole('combobox', { name: 'Oy:' }).selectOption(month);

async function openTax(page: Page) {
  await page.getByRole('navigation').getByRole('link', { name: 'Soliq hisobotlari' }).click();
  await expect(page).toHaveURL(/\/finance\/tax$/);
  await expect(registry(page).getByTestId('tax-table')).toBeVisible();
}

const fileText = async (download: Download) => readFileSync(await download.path());

/** Serverdagi (mock backend) to'langan so'rovlarning shu oydagi `taxAmount` yig'indisi — reestr jami tekshiruvi. */
function serverTax(month: string) {
  const shift = (iso: string) => new Date(Date.parse(iso) + 5 * 3_600_000).toISOString().slice(0, 7);
  return mockTaxSources().paid.filter((item) => item.paidAt && shift(item.paidAt) === month).reduce((total, item) => total + item.taxAmount, 0);
}

test.describe('FE-43 test holatlari', () => {
  test('TC1: oy tanlandi → reestr va jami; jami server bilan bir xil (mezon 1)', async ({ page }) => {
    const queries = watchQueries(page);
    await signIn(page, '900000006');
    await openTax(page);

    // Joriy oy — yanvar 2027.
    await expect(page.getByTestId('tax-head')).toHaveText('Yanvar 2027: 3 ta sotuvchidan 22 100 so‘m soliq ushlandi');
    await expect(page.getByRole('tab', { name: /1% — JShShIR bo‘yicha/ })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab', { name: /QQS/ })).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByRole('tab', { name: /Aylanma solig‘i/ })).toHaveAttribute('aria-disabled', 'true');
    await expect(registry(page).getByTestId('tax-total-tax')).toHaveText('22 100');
    expect(serverTax('2027-01')).toBe(22_100);

    await pickMonth(page, '2026-12');
    await expect(page).toHaveURL(/\/finance\/tax\?oy=2026-12$/);
    await expect(page.getByTestId('tax-head')).toHaveText(`Dekabr 2026: ${DEC.sellers} ta sotuvchidan ${DEC.tax} so‘m soliq ushlandi`);
    await expect(page.getByTestId('tax-summary')).toHaveText(`${DEC.payouts} ta to‘lov · to‘langan ${DEC.gross} so‘m · kartaga ${DEC.net} so‘m`);
    await expect(page.getByTestId('tax-fact-period')).toHaveText('01.12.2026–31.12.2026');
    // F.I.Sh. bo'yicha, arizasiz sotuvchi oxirida.
    const rows = registry(page).locator('tbody tr');
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(0)).toContainText('Firdavs Olimov');
    await expect(rows.nth(1)).toContainText('Jasur Toshmatov');
    await expect(rows.nth(2)).toContainText('Nargiza Olimova');
    await expect(rows.nth(3)).toContainText('Sotuvchi #U-0142');
    await expect(page.getByTestId('tax-payouts-U-0001')).toHaveText('2 ta');
    await expect(page.getByTestId('tax-gross-U-0001')).toHaveText('1 342 500');
    await expect(page.getByTestId('tax-tax-U-0001')).toHaveText('13 425');
    await expect(page.getByTestId('tax-net-U-0001')).toHaveText('1 329 075');
    await expect(row(page, 'U-0001')).toContainText('05.12 – 19.12');
    await expect(page.getByTestId('tax-total-payouts')).toHaveText(String(DEC.payouts));
    await expect(page.getByTestId('tax-total-gross')).toHaveText(DEC.gross);
    await expect(page.getByTestId('tax-total-tax')).toHaveText(DEC.tax);
    await expect(page.getByTestId('tax-total-net')).toHaveText(DEC.net);
    await expect(page.getByTestId('tax-totals')).toContainText('Jami: 4 ta sotuvchi');
    // «Jami server bilan bir xil»: mock backenddagi dekabr to'lovlari taxAmount yig'indisi.
    expect(serverTax('2026-12')).toBe(18_426);

    // Oy chegarasi — Toshkent kuni: 30.11, 23:30 dagi to'lov noyabrda.
    await pickMonth(page, '2026-11');
    await expect(page.getByTestId('tax-head')).toHaveText('Noyabr 2026: 1 ta sotuvchidan 500 so‘m soliq ushlandi');
    await expect(page.getByTestId('tax-tax-U-0104')).toHaveText('500');

    await pickMonth(page, '2026-10');
    await expect(page.getByTestId('tax-empty')).toContainText('Bu oyda to‘lov yo‘q');
    await expect(page.getByTestId('tax-head')).toHaveText('Oktabr 2026: to‘langan so‘rov yo‘q');
    await expect(page.getByTestId('tax-fact-tax')).toHaveText('0 so‘m');

    // Kelajak oy URL da — joriy oy.
    await page.goto('/finance/tax?oy=2027-05');
    await expect(page.getByTestId('tax-head')).toContainText('Yanvar 2027');

    // Faqat backend qabul qiladigan parametrlar; oy almashganda qayta so'ralmaydi.
    expect(queries.length).toBeGreaterThan(0);
    for (const query of queries) {
      const allowed = query.path === 'withdrawals' ? ['page', 'limit', 'status'] : ['page', 'limit'];
      expect(Object.keys(query.params).every((key) => allowed.includes(key)), JSON.stringify(query)).toBe(true);
      expect(query.params.limit).toBe('100');
      if (query.path === 'withdrawals') expect(query.params.status).toBe('PAID');
    }
  });

  test('TC2: eksport fayli nomi va kodirovkasi to‘g‘ri (FE-02 yuklash yordamchisi); XLSX nomi serverdan', async ({ page }) => {
    await signIn(page, '900000006');
    await openTax(page);
    await pickMonth(page, '2026-12');
    await expect(page.getByTestId('tax-total-tax')).toHaveText(DEC.tax);

    const [csv] = await Promise.all([page.waitForEvent('download'), page.getByTestId('tax-csv').click()]);
    expect(csv.suggestedFilename()).toBe('soliq-reestri_01.12-31.12.2026.csv');
    const bytes = await fileText(csv);
    // UTF-8 BOM (EF BB BF) — Excel o'zbekcha harflarni to'g'ri ochadi.
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = bytes.toString('utf8').slice(1);
    expect(text.endsWith('\r\n')).toBe(true);
    expect(text.replaceAll('\r\n', '')).not.toContain('\n');
    const lines = text.split('\r\n');
    expect(lines[0]).toBe('№;Sotuvchi;Sotuvchi ID;JShShIR;To‘lovlar soni;To‘langan, so‘m;Soliq 1%, so‘m;Kartaga, so‘m;Birinchi to‘lov;Oxirgi to‘lov');
    expect(lines[2]).toBe('2;Jasur Toshmatov;U-0001;****7731;2;1342500;13425;1329075;05.12.2026;19.12.2026');
    expect(lines[4]).toBe('4;Sotuvchi #U-0142;U-0142;;1;125050;1251;123799;03.12.2026;03.12.2026');
    // To'liq JShShIR faylga tushmaydi.
    expect(text).not.toMatch(/\d{14}/);
    await expect(toast(page, 'CSV yuklab olindi')).toContainText('soliq-reestri_01.12-31.12.2026.csv · 4 ta sotuvchi · soliq 18 426 so‘m');

    // XLSX — server fayli (taklif shakli): nom `Content-Disposition` dan, ZIP (PK) imzosi.
    const [xlsx] = await Promise.all([page.waitForEvent('download'), page.getByTestId('tax-xlsx').click()]);
    expect(xlsx.suggestedFilename()).toBe('soliq-reestri_01.12-31.12.2026.xlsx');
    expect((await fileText(xlsx)).subarray(0, 2).toString('latin1')).toBe('PK');
    await expect(toast(page, 'XLSX yuklab olindi')).toBeVisible();

    // Server faylni hali bermasa (404) — ochiq xabar, soxta fayl yo'q.
    await page.route('**/api/v1/admin/finance/tax/registry/export**', (route) => route.fulfill({ status: 404, json: { success: false, error: { code: 'NOT_FOUND', message: 'Cannot GET' } } }));
    await page.getByTestId('tax-xlsx').click();
    await expect(page.getByTestId('tax-xlsx-missing')).toContainText('XLSX fayli serverda hali tayyorlanmaydi.');
    await pickMonth(page, '2026-11');
    await expect(page.getByTestId('tax-xlsx-missing')).toHaveCount(0);
  });

  test('TC3: JShShIR ochildi → audit yozuvi; arizasiz va eskirgan ariza holatlari', async ({ page }) => {
    const reveals: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().includes('/reveal')) reveals.push(new URL(request.url()).pathname);
    });
    await signIn(page, '900000006');
    await openTax(page);
    await pickMonth(page, '2026-12');
    const before = mockRevealAudit().length;

    const pinfl = page.getByTestId('tax-pinfl-U-0001');
    await expect(pinfl).toHaveText('···· 7731');
    await page.getByTestId('tax-reveal-U-0001').click();
    await expect(pinfl).toHaveText('30203199417731');
    expect(reveals).toEqual(['/api/v1/admin/finance/self-employed/31/reveal']);
    const audit = mockRevealAudit();
    expect(audit).toHaveLength(before + 1);
    expect(audit[0]).toMatchObject({ action: 'self-employed.reveal', entityType: 'SelfEmployed', entityId: '31', actorId: 'U-0006', meta: { affiliateId: 'U-0001', role: 'FINANCE' } });
    // Yashirish — so'rovsiz.
    await page.getByTestId('tax-reveal-U-0001').click();
    await expect(pinfl).toHaveText('···· 7731');
    expect(reveals).toHaveLength(1);

    // Ariza to'lovdan keyin topshirilgan; maqom rad etilgan; arizasiz — «JShShIR yo'q», ochish tugmasi yo'q.
    await expect(page.getByTestId('tax-after-U-0001')).toHaveText('ariza to‘lovdan keyin yangilangan');
    await expect(page.getByTestId('tax-status-U-0138')).toHaveText('Maqom: Rad etildi');
    await expect(page.getByTestId('tax-pinfl-U-0142')).toHaveText('JShShIR yo‘q');
    await expect(page.getByTestId('tax-reveal-U-0142')).toHaveCount(0);
    await expect(page.getByTestId('tax-after-U-0104')).toHaveCount(0);

    // Sahifa ochiq turganda sotuvchi yangi ariza yubordi: eskisini ochish — 409, audit baribir yoziladi (backend kabi).
    addMockApplication('U-0104', 'PENDING', '30625199900000', tk('2027-01-14', '14:30'));
    await page.getByTestId('tax-reveal-U-0104').click();
    await expect(toast(page, 'JShShIR ochilmadi')).toContainText('Ariza eskirgan — sotuvchining yangi arizasini oching');
    await expect(page.getByTestId('tax-pinfl-U-0104')).toHaveText('···· 2290');
    expect(mockRevealAudit()).toHaveLength(before + 2);
    expect(mockRevealAudit()[0]).toMatchObject({ entityId: '23', meta: { affiliateId: 'U-0104' } });
  });

  test('TC4: oy eksporti jami = ushlangan 1% lar yig‘indisi (mezon 2: oylik eksport)', async ({ page }) => {
    await signIn(page, '900000006');
    await page.goto('/finance/tax?oy=2026-12');
    await expect(page.getByTestId('tax-total-tax')).toHaveText(DEC.tax);

    const [csv] = await Promise.all([page.waitForEvent('download'), page.getByTestId('tax-csv').click()]);
    const lines = (await fileText(csv)).toString('utf8').slice(1).split('\r\n').filter(Boolean);
    const data = lines.slice(1, -1).map((line) => line.split(';'));
    const total = lines.at(-1)?.split(';') ?? [];
    expect(total[0]).toBe('Jami');
    const TAX = 6;
    const sum = (column: number) => data.reduce((value, cells) => value + Number(cells[column]), 0);
    expect(data).toHaveLength(4);
    expect(Number(total[TAX])).toBe(sum(TAX));
    expect(Number(total[TAX])).toBe(18_426);
    expect(Number(total[TAX])).toBe(serverTax('2026-12'));
    expect(Number(total[5])).toBe(sum(5));
    expect(Number(total[7])).toBe(sum(7));
    expect(Number(total[4])).toBe(DEC.payouts);
    // Har qator: soliq = to'langan − kartaga.
    for (const cells of data) expect(Number(cells[5]) - Number(cells[7])).toBe(Number(cells[TAX]));
    // Faqat tanlangan oy: noyabrdagi 50 000 va yanvar to'lovlari yo'q.
    expect(lines.join('\n')).not.toContain('Akmal Rasulov');
    expect(lines.find((line) => line.includes('U-0104'))).toContain(';300000;3000;297000;');
  });
});

test.describe('FE-43 rollar va qurilmalar', () => {
  test('admin — 403 sahifa, menyuda yo‘q; to‘langan so‘rovlar o‘qilmaydi', async ({ page }) => {
    const queries = watchQueries(page);
    await signIn(page, '900000007');
    await expect(page.getByRole('navigation').getByRole('link', { name: 'Soliq hisobotlari' })).toHaveCount(0);
    await page.goto('/finance/tax');
    await expect(page.getByTestId('forbidden-page')).toBeVisible();
    await expect(page.getByTestId('tax-registry')).toHaveCount(0);
    expect(queries.filter((query) => query.params.status === 'PAID')).toHaveLength(0);
  });

  test('telefon (390): kartalar, jami va JShShIR ochish', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, '900000006');
    await page.goto('/finance/tax?oy=2026-12');
    await expect(page.getByTestId('tax-cards').getByRole('listitem')).toHaveCount(4);
    await expect(page.getByTestId('tax-total-tax')).toHaveText(`${DEC.tax} so‘m`);
    await page.getByTestId('tax-reveal-U-0001').click();
    await expect(page.getByTestId('tax-pinfl-U-0001')).toHaveText('30203199417731');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test.describe('FE-43 sotuvchi: daromad va soliq ma’lumotnomasi', () => {
  test('ushlangan soliq jami; oy va yil bo‘yicha summalar; PDF yuklab olish va fayl yo‘q holati', async ({ context, page }) => {
    await loginSeller(page, context);
    await page.goto('/profile/self-employed');

    // Hamma to'langan so'rovlar: 1 000 000 + 650 000 + 692 500 + 390 000; rad etilgani hisoblanmaydi.
    await expect(page.getByTestId('withheld-tax')).toHaveText('27 325 so‘m');
    await expect(page.getByTestId('withheld-tax-sub')).toHaveText('4 ta to‘lovdan · jami yechilgan 2 732 500 so‘m');

    const card = page.getByTestId('income-statement');
    await expect(card.getByTestId('stmt-payouts')).toHaveText('1 ta');
    await expect(card.getByTestId('stmt-tax')).toHaveText('3 900 so‘m');
    await card.getByRole('combobox', { name: 'Davr:' }).selectOption('2026-12');
    await expect(card.getByTestId('stmt-payouts')).toHaveText('2 ta');
    await expect(card.getByTestId('stmt-gross')).toHaveText('1 342 500 so‘m');
    await expect(card.getByTestId('stmt-tax')).toHaveText('13 425 so‘m');
    await expect(card.getByTestId('stmt-net')).toHaveText('1 329 075 so‘m');
    await card.getByRole('combobox', { name: 'Davr:' }).selectOption('2026');
    await expect(card.getByTestId('stmt-payouts')).toHaveText('3 ta');
    await expect(card.getByTestId('stmt-gross')).toHaveText('2 342 500 so‘m');
    await expect(card.getByTestId('stmt-tax')).toHaveText('23 425 so‘m');
    await expect(card.getByTestId('stmt-net')).toHaveText('2 319 075 so‘m');

    const [pdf] = await Promise.all([page.waitForEvent('download'), card.getByTestId('income-statement-pdf').click()]);
    expect(pdf.suggestedFilename()).toBe('daromad-malumotnomasi_2026.pdf');
    expect((await fileText(pdf)).subarray(0, 5).toString('latin1')).toBe('%PDF-');

    await card.getByRole('combobox', { name: 'Davr:' }).selectOption('2026-10');
    await expect(card.getByTestId('stmt-empty')).toHaveText('Bu davrda to‘lov yo‘q — summalar 0.');
    await page.route('**/api/v1/affiliate/tax/income-statement**', (route) => route.fulfill({ status: 404, json: { success: false, error: { code: 'NOT_FOUND', message: 'Cannot GET' } } }));
    await card.getByTestId('income-statement-pdf').click();
    await expect(card.getByTestId('income-statement-missing')).toContainText('Ma’lumotnoma fayli hali tayyorlanmaydi.');
  });
});
