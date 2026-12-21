import { expect, test, type Page } from '@playwright/test';
import { setMockMetricsToday } from '../../src/mocks/handlers/metrics';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-22 nazoratchi paneli (nazoratchi-panel) va «Operatorlar → Hisobot» (ega qarori: admin-hisobot-operatorlar
 * ko'rinishi [taklif]). Ko'rsatkichlar — taklif `GET /supervisor/metrics`; kelmasa (404) «Hozir» ishlaydi, qolgani —
 * «ochilmagan» kartasi. Namuna — 14.01.2027, 14:37.
 */
const NOW = Date.parse('2027-01-14T09:37:00Z');
const TODAY = '2027-01-14';
const notFound = { status: 404, json: { statusCode: 404, message: 'Cannot GET', errorCode: 'NOT_FOUND' } };

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context, page }) => {
  test.setTimeout(60_000);
  await installMockApi(context);
  setMockMetricsToday(TODAY);
  await page.clock.setFixedTime(NOW);
});

async function signIn(page: Page, phone = '900000004') {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

test('TC1: nazoratchi paneli — KPI va operatorlar /supervisor/metrics bilan mos, /admin/metrics so‘ralmaydi', async ({ page }) => {
  await signIn(page);
  const requests: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/v1/')) requests.push(`${url.pathname}${url.search}`);
  });
  const day = page.waitForResponse((response) => response.url().includes('/api/v1/supervisor/metrics?') && response.url().includes('groupBy=DAY'));
  await page.getByRole('navigation', { name: 'Asosiy menyu' }).getByRole('link', { name: 'Boshqaruv paneli', exact: true }).click();
  await expect(page).toHaveURL(/\/supervisor\/dashboard$/);
  const totals = ((await (await day).json()) as { data: { leads: { totals: { validLeadRate: number; approveRate: number; saleRate: number; confirmed: number; validLeads: number } } } }).data.leads.totals;

  await expect(page.getByTestId('supervisor-dashboard')).toBeVisible();
  await expect(page.getByTestId('kpi-validRate')).toContainText(`${totals.validLeadRate}%`);
  await expect(page.getByTestId('kpi-approveRate')).toContainText(`${totals.approveRate}%`);
  await expect(page.getByTestId('kpi-approveRate')).toContainText(`${totals.confirmed} tasdiqlangan / ${totals.validLeads} yaroqli`);
  await expect(page.getByTestId('kpi-approveRate')).toContainText('≥ 45%');
  await expect(page.getByTestId('kpi-saleRate')).toContainText(`${totals.saleRate}%`);
  await expect(page.getByTestId('spn-operator-row')).toHaveCount(10);
  await expect(page.getByTestId('spn-operators').getByRole('link', { name: 'Hammasi' })).toHaveAttribute('href', '/supervisor/operators?tab=report&davr=today');

  expect(requests.filter((path) => path.startsWith('/api/v1/admin/'))).toEqual([]);
  expect(requests.filter((path) => /^\/api\/v1\/(supervisor\/)?(orders|leads)(\/|\?|$)/.test(path))).toEqual([]);
});

test('TC2: davr filtri /supervisor/metrics parametrlarini o‘zgartiradi', async ({ page }) => {
  await signIn(page);
  await page.goto('/supervisor/dashboard');
  await expect(page.getByTestId('spn-operator-row')).toHaveCount(10);
  const range = page.waitForResponse((response) => response.url().includes('/api/v1/supervisor/metrics?') && response.url().includes('groupBy=OPERATOR') && response.url().includes('from=2027-01-08'));
  await page.getByTestId('period-pill').click();
  await page.getByTestId('period-dialog').getByRole('menuitemradio', { name: 'Oxirgi 7 kun' }).click();
  await page.getByTestId('period-dialog').getByRole('button', { name: 'Qo‘llash' }).click();
  await range;
  await expect(page.getByTestId('spn-operator-row')).toHaveCount(12);
  await expect(page.getByTestId('spn-operators').getByRole('heading')).toHaveText('Operatorlar — 08.01–14.01.2027');
});

test('ko‘rsatkichlar API si nazoratchiga yopiq (404): «Hozir» ishlaydi, qolgani — karta', async ({ page }) => {
  await signIn(page);
  await page.route('**/api/v1/supervisor/metrics?*', (route) => route.fulfill(notFound));
  await page.goto('/supervisor/dashboard');
  await expect(page.getByTestId('supervisor-metrics-missing')).toContainText('nazoratchi uchun hozircha ochilmagan');
  await expect(page.getByTestId('spn-closed')).toBeVisible();
  await expect(page.getByTestId('supervisor-dashboard')).not.toContainText('taklif');
  await expect(page.getByTestId('supervisor-dashboard')).toContainText('Qizil ro‘yxat');

  await page.goto('/supervisor/operators?tab=report');
  await expect(page.getByTestId('operators-closed')).toBeVisible();
});

test('«Operatorlar → Hisobot»: admin ko‘rinishi, hodisa belgisisiz, KPI fayli (FE-54), ism — operator profili', async ({ page }) => {
  await signIn(page);
  await page.goto('/supervisor/operators?tab=report');
  const report = page.getByTestId('supervisor-report');
  await expect(report.getByTestId('operators-total')).toContainText('10 operator ishladi');
  // FE-54: «Eksport» tablar qatorining o'ng tomonida (admin hisobotidek) — operatorlar KPI fayli.
  await expect(page.getByTestId('report-actions').getByTestId('report-export')).toHaveCount(1);
  await expect(report.getByTestId('incident-open')).toHaveCount(0);
  await expect(report.getByTestId('operator-row').filter({ hasText: 'Temur K.' }).getByRole('link', { name: 'Temur K.' })).toHaveAttribute('href', '/supervisor/operators/U-1062');
});

test('telefon: panel bir ustunda, gorizontal toshish yo‘q', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto('/supervisor/dashboard');
  await expect(page.getByTestId('kpi-approveRate')).toContainText('42%');
  // Operatorlar ro'yxati: avval 5 ta, «Yana 5 ta operator» qolganini ochadi.
  const ops = page.getByTestId('spn-operators');
  await expect(ops.getByTestId('spn-operator-row')).toHaveCount(5);
  await expect(ops.getByTestId('spn-operator-row').first()).toContainText('27 urinish');
  await ops.getByRole('button', { name: 'Yana 5 ta operator' }).click();
  await expect(ops.getByTestId('spn-operator-row')).toHaveCount(10);
  await expect(ops).toContainText('jamoa 42% (72 / 170)');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
