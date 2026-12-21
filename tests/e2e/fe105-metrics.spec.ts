import { expect, test, type Page, type Response } from '@playwright/test';
import { openStaffLogin } from './support/auth';
import { fixClock } from './support/clock';
import { installMockApi } from './support/mockApi';

/**
 * FE-105 «Panel faqat backendda bor yo‘llarni chaqiradi» (QA 12-21): operator ko‘rsatkichlari backendda yo‘q
 * `GET /admin/operators/stats` dan emas, bor endpointlardan — nazoratchi `GET /supervisor/metrics?groupBy=OPERATOR`
 * (BE-55, faqat o‘z jamoasi), admin `GET /admin/metrics?groupBy=OPERATOR` (BE-46). Maydonlar: `attempts`,
 * `confirmed`, `worked` (tasdiq foizi maxraji), `firstCallMedianMinutes`, `delivered` / `delivered + refused`
 * (sotilish foizi). Qatori yo‘q operator (davrda ishlamagan) — dizayndagi «bugun kirmagan» kabi «—».
 */
test.use({ viewport: { width: 1440, height: 1000 } });

fixClock();

test.beforeEach(async ({ context }) => {
  test.setTimeout(60_000);
  await installMockApi(context);
});

async function signIn(page: Page, phone: string) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Sahifa yuborgan API so‘rovlari (yo‘l + query) va javob holati. */
function trackApi(page: Page) {
  const calls: Array<{ url: string; status: number }> = [];
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (url.pathname.startsWith('/api/v1/')) calls.push({ url: `${url.pathname}${url.search}`, status: response.status() });
  });
  return calls;
}

const metricsResponse = (page: Page, path: string, period: 'today' | 'week') => page.waitForResponse((response: Response) => {
  const url = new URL(response.url());
  if (url.pathname !== `/api/v1${path}` || url.searchParams.get('groupBy') !== 'OPERATOR') return false;
  const sameDay = url.searchParams.get('from') === url.searchParams.get('to');
  return period === 'today' ? sameDay : !sameDay;
});

interface MetricsRow { key: string; attempts: number; confirmed: number; worked: number; delivered: number; refused: number; firstCallMedianMinutes: number | null; name?: string | null }
const rowsOf = async (response: Response) => ((await response.json()) as { data: { leads: { rows: MetricsRow[] } } }).data.leads.rows;

const opsRow = (page: Page, name: string) => page.getByTestId('ops-row').filter({ hasText: name });

test('QA 12-21: nazoratchi «Hozir» — ko‘rsatkichlar `/supervisor/metrics?groupBy=OPERATOR` dan; `/admin/operators/stats` chaqirilmaydi', async ({ page }) => {
  const calls = trackApi(page);
  await signIn(page, '900000004');
  const today = metricsResponse(page, '/supervisor/metrics', 'today');
  await page.goto('/supervisor/operators');
  const response = await today;
  expect(response.status()).toBe(200);
  const rows = await rowsOf(response);
  const shohruh = rows.find((row) => row.key === 'U-1059');
  expect(shohruh).toMatchObject({ attempts: 41, confirmed: 11, worked: 24, firstCallMedianMinutes: 5, name: 'Shohruh Mirzayev' });
  expect(rows.some((row) => row.key === 'TOTAL')).toBe(false);

  // Bugun: urinishlar — attempts, tasdiq foizi — confirmed / worked, birinchi qo'ng'iroq — median.
  const row = opsRow(page, 'Shohruh M.');
  await expect(row.locator('[data-col="attempts"]')).toHaveText('41');
  await expect(row).toContainText('46%');
  await expect(row).toContainText('11 / 24');
  await expect(row.locator('[data-col="firstCall"]')).toHaveText('5 daq');
  // Marjona I. bugun ishlamagan — backend qator bermaydi; dizayndagi «bugun kirmagan» kabi «—».
  expect(rows.some((item) => item.key === 'U-1055')).toBe(false);
  await expect(opsRow(page, 'Marjona I.').locator('[data-col="attempts"]')).toHaveText('—');

  // «Oxirgi 7 kun»: tasdiqlangan ustuni va sotilish foizi — delivered / (delivered + refused).
  const week = metricsResponse(page, '/supervisor/metrics', 'week');
  await page.getByRole('radio', { name: 'Oxirgi 7 kun' }).click();
  const weekRows = await rowsOf(await week);
  expect(weekRows.find((item) => item.key === 'U-1059')).toMatchObject({ attempts: 412, confirmed: 98, worked: 218, delivered: 20, refused: 7 });
  await expect(row).toContainText('412');
  await expect(row.locator('[data-col="confirmed"]')).toHaveText('98');
  await expect(row).toContainText('45%');
  await expect(row).toContainText('98 / 218');
  await expect(row).toContainText('74%');
  await expect(row).toContainText('20 / 27');

  // Operator kartasi: «Oxirgi 7 kun» — o'sha qatordan.
  await row.getByRole('button', { name: 'Shohruh M.', exact: true }).click();
  const detail = page.getByTestId('operator-detail');
  await expect(detail).toContainText('Sotilish foizi74%20 / 27 yakunlangan');

  const urls = calls.map((call) => call.url);
  expect(urls.filter((url) => url.includes('/admin/operators/stats'))).toEqual([]);
  expect(urls.filter((url) => url.startsWith('/api/v1/admin/metrics'))).toEqual([]);
  // Yuborilgan parametrlar backend qoidasida: hech bir ko'rsatkich so'rovi 400 olmaydi.
  expect(calls.filter((call) => call.url.includes('/metrics') && call.status >= 400)).toEqual([]);
});

test('QA 12-21: admin «Operatorlar jamoasi» — ko‘rsatkichlar `/admin/metrics?groupBy=OPERATOR` dan', async ({ page }) => {
  const calls = trackApi(page);
  await signIn(page, '900000007');
  const today = metricsResponse(page, '/admin/metrics', 'today');
  await page.goto('/admin/users?tab=teams');
  const response = await today;
  expect(response.status()).toBe(200);
  expect((await rowsOf(response)).find((row) => row.key === 'U-1059')).toMatchObject({ attempts: 41, confirmed: 11, worked: 24 });
  await expect(page.getByTestId('operator-row-U-1059')).toContainText('41 · 46%tasdiq 11 / 24 · 5 daq');
  // Bugun ishlamagan (qatori yo'q) — «—» (dizayn: Marjona I. «bugun kirmagan»).
  await expect(page.getByTestId('operator-row-U-1055')).toContainText('Oflayn');
  await expect(page.getByTestId('operator-row-U-1055').locator('td').nth(4)).toHaveText('—');

  const week = metricsResponse(page, '/admin/metrics', 'week');
  await page.getByRole('radio', { name: 'Oxirgi 7 kun' }).click();
  expect((await week).status()).toBe(200);
  await expect(page.getByTestId('operator-row-U-1059')).toContainText('412 · 45%tasdiq 98 / 218 · 5 daq');

  const urls = calls.map((call) => call.url);
  expect(urls.filter((url) => url.includes('/admin/operators/stats'))).toEqual([]);
  expect(urls.filter((url) => url.startsWith('/api/v1/supervisor/metrics'))).toEqual([]);
  expect(calls.filter((call) => call.url.includes('/metrics') && call.status >= 400)).toEqual([]);
});

test('QA 12-21: operator profili — profil taklifi yo‘q (404) bo‘lsa «Bugun» `/supervisor/metrics` operator qatoridan', async ({ page }) => {
  await page.route('**/api/v1/supervisor/operators/*/profile', (route) => route.fulfill({ status: 404, json: { statusCode: 404, errorCode: 'NOT_FOUND', message: 'Cannot GET' } }));
  const calls = trackApi(page);
  await signIn(page, '900000004');
  const today = metricsResponse(page, '/supervisor/metrics', 'today');
  await page.goto('/supervisor/operators/U-1062');
  expect((await rowsOf(await today)).find((row) => row.key === 'U-1062')).toMatchObject({ attempts: 31, confirmed: 8, worked: 17, firstCallMedianMinutes: 4 });
  await expect(page.getByTestId('today-attempts')).toContainText('31');
  await expect(page.getByTestId('today-confirmed')).toContainText('8');
  await expect(page.getByTestId('today-approve')).toContainText('47%');
  await expect(page.getByTestId('today-approve')).toContainText('8 / 17');
  await expect(page.getByTestId('today-first')).toContainText('4');
  expect(calls.map((call) => call.url).filter((url) => url.includes('/admin/operators/stats') || url.startsWith('/api/v1/admin/metrics'))).toEqual([]);
});
