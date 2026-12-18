import { expect, test, type Page, type Response } from '@playwright/test';
import { resetMockFraud } from '../../src/mocks/handlers/fraud';
import { setMockMetricsToday } from '../../src/mocks/handlers/metrics';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-22 hisobotlar (admin-hisobot-sotuvchi, -operatorlar, -offerlar, -ombor; «Yetkazish» — joy): sonlar BE-46
 * kesimlaridan, taklif bloklari 404 da joyida qoladi, eksport — joriy jadval CSV. Namuna — 14.01.2027, 14:37.
 */
const NOW = Date.parse('2027-01-14T09:37:00Z');
const TODAY = '2027-01-14';
const notFound = { status: 404, json: { statusCode: 404, message: 'Cannot GET', errorCode: 'NOT_FOUND' } };

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context, page }) => {
  test.setTimeout(60_000);
  await installMockApi(context);
  resetMockFraud(NOW);
  setMockMetricsToday(TODAY);
  await page.clock.setFixedTime(NOW);
});

async function signIn(page: Page, phone = '900000007') {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

const metricsBy = (groupBy: string) => (response: Response) => {
  const url = new URL(response.url());
  return url.pathname.endsWith('/api/v1/admin/metrics') && url.searchParams.get('groupBy') === groupBy;
};

test.describe('Sotuvchilar', () => {
  test('TC1: jadval va KPI — AFFILIATE kesimi bilan mos; qidiruv, filtr, sahifalar', async ({ page }) => {
    await signIn(page);
    const affiliates = page.waitForResponse(metricsBy('AFFILIATE'));
    await page.goto('/admin/reports');
    const response = await affiliates;
    const params = new URL(response.url()).searchParams;
    expect([params.get('from'), params.get('to')]).toEqual(['2027-01-08', TODAY]);

    const report = page.getByTestId('admin-reports');
    await expect(report).toHaveAttribute('data-tab', 'sellers');
    await expect(page.getByTestId('kpi-clicks')).toContainText('4 250');
    await expect(page.getByTestId('kpi-leads')).toContainText('404');
    await expect(page.getByTestId('kpi-income')).toContainText('5 545 000');
    await expect(page.getByTestId('sellers-total')).toContainText('Jami · 11 sotuvchi');
    await expect(page.getByTestId('sellers-report').getByRole('heading').first()).toHaveText(/^Sotuvchilar — 11 tasida lid bor/);
    const rows = page.getByTestId('seller-row');
    await expect(rows).toHaveCount(12);
    await expect(rows.first()).toContainText('Kamola N.');
    await expect(rows.first()).toContainText('Simsiz quloqchinlar · 1 sahifa');
    const diyor = rows.filter({ hasText: 'Diyor S.' });
    await expect(diyor).toContainText('Ogohlantirilgan');
    await expect(diyor).toContainText('53%');
    await expect(rows.filter({ hasText: 'Ilhom B.' })).toContainText('Haqi ushlangan');
    await expect(rows.filter({ hasText: 'Firdavs O.' })).toContainText('7 ariza tekshiruvda');

    // Sotuvchi sahifalari (taklif §4).
    await page.getByRole('button', { name: 'Jasur T.: sahifalarni ko‘rsatish' }).click();
    await expect(page.getByTestId('stream-row')).toHaveCount(3);
    await expect(page.getByTestId('stream-row').first()).toContainText('k7m2qa');
    await page.getByRole('button', { name: 'Jasur T.: sahifalarni yashirish' }).click();
    await expect(page.getByTestId('stream-row')).toHaveCount(0);

    await page.getByTestId('sellers-search').fill('Diyor');
    await expect(rows).toHaveCount(1);
    await page.getByTestId('sellers-search').fill('');

    // Mahsulot filtri — server parametri (taklif).
    const filtered = page.waitForResponse((item) => metricsBy('AFFILIATE')(item) && new URL(item.url()).searchParams.get('productId') === '504');
    await page.getByLabel('Mahsulot:').selectOption({ label: 'Bolalar termos shishasi' });
    await filtered;
    await expect(rows).toHaveCount(4);
    await expect(page.getByTestId('kpi-leads')).toContainText('100');
  });

  test('backend filtrni rad etsa — hamma sotuvchi va ogohlantirish', async ({ page }) => {
    await signIn(page);
    await page.route('**/api/v1/admin/metrics?*', (route) => (new URL(route.request().url()).searchParams.has('affiliateStatus')
      ? route.fulfill({ status: 400, json: { statusCode: 400, errorCode: 'VALIDATION_ERROR', message: 'Validation failed', details: [{ field: 'affiliateStatus', error: 'property affiliateStatus should not exist' }] } })
      : route.fallback()));
    await page.goto('/admin/reports/sellers');
    await expect(page.getByTestId('seller-row')).toHaveCount(12);
    await page.getByLabel('Holat:').selectOption({ label: 'Haqi ushlangan' });
    await expect(page.getByTestId('filter-dropped')).toContainText('Bu filtr hozircha ishlamaydi — hamma sotuvchi ko‘rsatildi');
    await expect(page.getByTestId('seller-row')).toHaveCount(12);
  });

  test('sahifa kesimi API si yo‘q (404) — qator ostida izoh', async ({ page }) => {
    await signIn(page);
    await page.route('**/api/v1/admin/metrics/streams?*', (route) => route.fulfill(notFound));
    await page.goto('/admin/reports/sellers');
    await page.getByRole('button', { name: 'Jasur T.: sahifalarni ko‘rsatish' }).click();
    await expect(page.getByTestId('streams-missing')).toContainText('Sahifa kesimi hozircha mavjud emas.');
  });

  test('eksport: oyna, davr va CSV fayl', async ({ page }) => {
    await signIn(page);
    await page.goto('/admin/reports/sellers');
    await expect(page.getByTestId('seller-row')).toHaveCount(12);
    await page.getByTestId('report-export').click();
    const dialog = page.getByTestId('report-export-dialog');
    await expect(dialog).toContainText('Eksport — sotuvchilar hisoboti');
    await expect(dialog).toContainText('Oxirgi 7 kun (08.01–14.01.2027)');
    await expect(dialog).toContainText('Faylda faqat jamlangan sonlar');
    const download = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Yuklab olish' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^sotuvchilar.*\.csv$/);
  });

  test('bo‘sh davr va xato', async ({ page }) => {
    await signIn(page);
    let mode: 'empty' | 'error' = 'empty';
    await page.route('**/api/v1/admin/metrics?*', (route) => {
      if (mode === 'error') return route.fulfill({ status: 500, json: { statusCode: 500, errorCode: 'INTERNAL_ERROR', message: 'Ichki xato' } });
      const totals = { key: 'TOTAL', clicks: 0, leads: 0, invalid: 0, duplicates: 0, validLeads: 0, noContact: 0, attempts: null, confirmed: 0, delivered: 0, refused: 0, validLeadRate: null, approveRate: null, saleRate: null, lostLeadRate: null, firstCallMedianMinutes: null, averageCheck: null, affiliateIncome: 0, epc: null };
      return route.fulfill({ json: { statusCode: 200, message: 'OK', data: { from: TODAY, to: TODAY, groupBy: 'AFFILIATE', leads: { rows: [], totals }, finance: null } } });
    });
    await page.goto('/admin/reports/sellers');
    await expect(page.getByTestId('report-empty')).toContainText('Bu davrda ma’lumot yo‘q');
    mode = 'error';
    await page.goto('/admin/reports/sellers?davr=last30');
    await expect(page.getByTestId('metrics-error')).toBeVisible({ timeout: 15_000 });
  });
});

test.describe('Operatorlar', () => {
  test('admin: OPERATOR kesimi, hodisa belgisi, bugungi kirmaganlar', async ({ page }) => {
    await signIn(page);
    await page.goto('/admin/reports/operators');
    await expect(page.getByTestId('operators-total')).toContainText('Jamoa · 12 operator');
    await expect(page.getByTestId('kpi-attempts')).toContainText('4 153');
    const temur = page.getByTestId('operator-row').filter({ hasText: 'Temur K.' });
    await expect(temur).toHaveAttribute('data-selected', 'true');
    await expect(temur.getByTestId('incident-open')).toHaveAttribute('href', '/admin/fraud/incidents/9');
    await expect(temur.getByRole('link', { name: 'Temur K.' })).toHaveAttribute('href', '/admin/users/U-1062');

    await page.goto('/admin/reports/operators?davr=today');
    await expect(page.getByTestId('operators-report').getByRole('heading').first()).toHaveText('Operatorlar — bugun 312 urinish, tasdiq 42%');
    await expect(page.getByTestId('operators-total')).toContainText('10 operator ishladi');
  });
});

test.describe('Offerlar', () => {
  test('OFFER kesimi, rad sabablari, viloyatlar, S1/S3', async ({ page }) => {
    await signIn(page);
    await page.goto('/admin/reports/offers');
    // Statistikasi bor offerlar, keyin katalogdagi qolganlari («statistika hali yo‘q»).
    const offers = page.getByTestId('offer-report-row');
    await expect(offers.nth(0)).toContainText('Simsiz quloqchinlar');
    await expect(offers.filter({ hasText: 'Oshxona tarozisi' })).toHaveCount(1);
    await expect(page.getByTestId('offers-report').getByRole('heading').first()).toHaveText('Offerlar — bir klik eng ko‘p Simsiz quloqchinlarda daromad beradi');
    await expect(page.getByTestId('offer-report-row').filter({ hasText: 'Simsiz quloqchinlar' })).toHaveAttribute('data-selected', 'true');
    await expect(page.getByTestId('offer-refusals')).toContainText('Rad sabablari — Simsiz quloqchinlar');
    await expect(page.getByTestId('offer-regions').getByRole('row')).not.toHaveCount(0);
    await expect(page.getByTestId('variant-s1')).toBeVisible();
    await expect(page.getByTestId('variant-s3')).toBeVisible();
  });

  test('taklif API lar yo‘q (404) — kartalar joyida, izoh bilan', async ({ page }) => {
    await signIn(page);
    await page.route('**/api/v1/admin/reports/offers/*/refusals?*', (route) => route.fulfill(notFound));
    await page.route('**/api/v1/admin/reports/offers/*/regions?*', (route) => route.fulfill(notFound));
    await page.goto('/admin/reports/offers');
    await expect(page.getByTestId('refusals-missing')).toContainText('Offer bo‘yicha rad sabablari hozircha mavjud emas.');
    await expect(page.getByTestId('regions-missing')).toContainText('Viloyat kesimi hozircha mavjud emas.');
    await expect(page.getByTestId('offer-s1s3')).toBeVisible();
  });
});

test.describe('Ombor va Yetkazish', () => {
  test('ombor: bugun, qoldiq jadvali, harakatlar; Yetkazish — joy', async ({ page }) => {
    await signIn(page);
    await page.goto('/admin/reports');
    // Tab almashganda davr saqlanadi; ombor o'zi ochilsa — «Bugun».
    await page.getByTestId('report-tab-warehouse').click();
    await expect(page).toHaveURL(/\/admin\/reports\/warehouse\?davr=last7$/);
    await expect(page.getByTestId('admin-reports')).toHaveAttribute('data-tab', 'warehouse');
    await expect(page.getByTestId('period-pill')).toContainText('Oxirgi 7 kun');
    await page.goto('/admin/reports/warehouse');
    await expect(page.getByTestId('period-pill')).toContainText('Bugun (14.01.2027)');
    await expect(page.getByTestId('warehouse-stock-row').first()).toBeVisible();
    await expect(page.getByTestId('warehouse-ship')).toBeVisible();
    await expect(page.getByTestId('warehouse-moves')).toBeVisible();

    await page.getByTestId('report-tab-delivery').click();
    await expect(page.getByTestId('report-delivery')).toBeVisible();
  });
});

test.describe('o‘lchamlar va kirish', () => {
  test('planshet va telefon: tablar, kartalar, gorizontal toshish yo‘q', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 1100 });
    await signIn(page);
    await page.goto('/admin/reports/sellers');
    await expect(page.getByTestId('seller-row')).toHaveCount(12);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId('sellers-cards')).toBeVisible();
    await expect(page.getByTestId('report-tab-offers')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    // Telefonda offerlar, viloyatlar va qoldiq — kartalar (jadval emas).
    await page.goto('/admin/reports/offers?davr=last7');
    await expect(page.getByTestId('offers-cards').locator('li').first()).toContainText('1 393 so‘m');
    await expect(page.getByTestId('regions-cards').locator('li').first()).toContainText('Toshkent shahri');
    await page.goto('/admin/reports/warehouse');
    await expect(page.getByTestId('warehouse-stock-cards').getByTestId('warehouse-stock-row')).toHaveCount(4);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });

  test('nazoratchi admin hisobotlarini ocha olmaydi', async ({ page }) => {
    await signIn(page, '900000004');
    await page.goto('/admin/reports/operators');
    await expect(page.getByTestId('forbidden-page')).toBeVisible();
  });
});
