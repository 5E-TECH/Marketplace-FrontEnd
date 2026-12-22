import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { addMockReceivedLot } from '../../src/mocks/fixtures/wholesalerAnalytics';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { setMockNow } from '../../src/mocks/mockClock';
import { installMockApi } from './support/mockApi';
import { pageTitle } from './support/shell';

/**
 * FE-76 kartasi: optovik «Sotuv tahlili» (optovik-sotuv-tahlili №252, OPT-5) — «Buyurtmalar» ichida «Tahlil» tabi, va
 * «Sekin sotilayotgan tovar» (optovik-sekin №253, OMB-8) — «Qoldiq» ichida tab, «Qaytarib olish» so'rovi bilan.
 * Taxtalar chizilmagan — UI «Sotuv hisoboti» va «Qoldiq» partiyalar bloki uslubida. Backend: BE-99
 * `GET /wholesaler/analytics`, BE-98 `GET /wholesaler/stock/stale-lots`, `POST /wholesaler/stock/lots/{id}/return-request`,
 * admin `POST /admin/inventory/stale-lots/notify` (haftalik xabar).
 * TC1 — sonlar API bilan bir xil; TC2 — «Ma’lumot kam» holati; TC3 — 360 px; TC4 — «Qaytarib olish» → so'rov yaratildi;
 * TC5 — 90 kun sotilmagan partiya ro'yxatda, optovikka xabar. Vaqt: 14.01.2027 14:37 (Toshkent).
 */
const NOW = Date.parse('2027-01-14T09:37:00Z');
const DAY = 86_400_000;
/** 12 hafta (standart): joriy hafta dushanbasidan 11 hafta oldin — bugungacha. */
const RANGE = { from: '2026-10-26', to: '2027-01-14' };

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context, page }) => {
  await installMockApi(context);
  setMockNow(NOW);
  await page.clock.setFixedTime(NOW);
});

const money = (value: number) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

async function smsLogin(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill('900000002');
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/wholesaler(\/contract)?$/);
}

/** Sessiya cookie'si bilan API (brauzer orqali — mock ushlaydi); `token` — boshqa foydalanuvchi (admin) nomidan. */
async function api<T>(page: Page, path: string, init: { method?: string; token?: string } = {}): Promise<{ status: number; data: T; message?: unknown; details?: unknown }> {
  return page.evaluate(async ({ url, method, token }) => {
    const response = await fetch(url, { method, headers: token ? { Authorization: `Bearer ${token}` } : {} });
    const json = (await response.json()) as { data: T; message?: unknown; details?: unknown };
    return { status: response.status, data: json.data, message: json.message, details: json.details };
  }, { url: `/api/v1${path}`, method: init.method ?? 'GET', token: init.token });
}

interface Total { orders: number; delivered: number; refused: number; saleRate: number | null; inProgress: { warehouse: number; transit: number }; cancelled: number }
interface Analytics {
  total: Total;
  regions: { regionSoato: string | null; regionName: string | null; orders: number; delivered: number; refused: number; saleRate: number | null }[];
  rejectReasons: { total: number; operator: number; elchi: number; items: { reason: string; count: number; share: number | null }[] };
  weeks: { week: string; orders: number }[];
}
interface StaleLot { id: string; number: string; daysWithoutSale: number; onHand: number; notifiedAt: string | null; returnRequest: { quantity: number; status: string } | null }

const rate = (value: number | null) => (value === null ? '—' : `${value}%`);
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

/** Sotilmagan «Aqlli soat» partiyalari: 90 kun (ro'yxatga kiradi) va 89 kun (kirmaydi) oldin qabul qilingan. */
function seedStaleLots() {
  addMockReceivedLot(db.inbound, { shipmentId: '120', receivedAt: new Date(NOW - 90 * DAY).toISOString(), quantity: 12 });
  addMockReceivedLot(db.inbound, { shipmentId: '121', receivedAt: new Date(NOW - 89 * DAY).toISOString(), quantity: 3 });
}

async function expectKpis(page: Page, total: Total) {
  await expect(page.getByTestId('analytics-kpi-orders')).toContainText(money(total.orders));
  await expect(page.getByTestId('analytics-kpi-delivered')).toContainText(money(total.delivered));
  await expect(page.getByTestId('analytics-kpi-refused')).toContainText(money(total.refused));
  await expect(page.getByTestId('analytics-kpi-rate')).toContainText(rate(total.saleRate));
}

test('TC1: «Tahlil» — KPI, viloyatlar, rad sabablari va haftalar API javobi bilan bir xil; mahsulot filtri = mahsulot kartasi «Sotuv»; CSV', async ({ page }) => {
  await smsLogin(page);
  await page.goto('/wholesaler/orders');
  await page.getByRole('link', { name: 'Tahlil' }).click();
  await expect(page).toHaveURL(/\/wholesaler\/orders\/analytics$/);
  await expect(pageTitle(page)).toHaveText('Buyurtmalar');
  await expect(page.getByTestId('analytics-period')).toContainText('26.10.2026–14.01.2027');

  const all = await api<Analytics>(page, `/wholesaler/analytics?from=${RANGE.from}&to=${RANGE.to}`);
  expect(all.status).toBe(200);
  await expectKpis(page, all.data.total);
  await expect(page.getByTestId('analytics-sparse')).toHaveCount(0);

  // Viloyatlar: qator soni, tartibi va sonlari — javobdagidek; «Jami» — `total`.
  const regionRows = page.getByTestId('analytics-regions-table').locator('tbody tr');
  await expect(regionRows).toHaveCount(all.data.regions.length);
  for (const [index, region] of all.data.regions.entries()) {
    const cells = regionRows.nth(index).locator('td');
    await expect(cells.nth(0)).toHaveText(region.regionName ?? '');
    await expect(cells.nth(1)).toHaveText(money(region.orders));
    await expect(cells.nth(2)).toHaveText(money(region.delivered));
    await expect(cells.nth(3)).toHaveText(money(region.refused));
    await expect(cells.nth(4)).toHaveText(rate(region.saleRate));
  }
  await expect(page.getByTestId('analytics-region-TOTAL')).toContainText(money(all.data.total.orders));

  // Rad sabablari: 5 qator, son va ulush (jami 100%).
  for (const reason of all.data.rejectReasons.items) {
    const row = page.getByTestId(`analytics-reason-${reason.reason}`);
    await expect(row).toContainText(money(reason.count));
    await expect(row).toContainText(reason.share === null ? '—' : `${reason.share}%`);
  }
  expect(all.data.rejectReasons.items.reduce((sum, item) => sum + (item.share ?? 0), 0)).toBe(100);
  // Haftalik grafik — har hafta bitta ustun (bo'sh hafta ham).
  await expect(page.getByTestId('analytics-weeks').locator('[data-testid^="analytics-week"]')).toHaveCount(all.data.weeks.length);

  // Mahsulot filtri → `productId`; jami mahsulot kartasidagi «Sotuv» (`/products/501/sales`) bilan bir xil.
  const requested = page.waitForRequest((request) => request.url().includes('/wholesaler/analytics') && request.url().includes('productId=501'));
  await page.getByLabel('Mahsulot:').selectOption({ label: 'Simsiz quloqchinlar' });
  await requested;
  await expect(page).toHaveURL(/product=501/);
  const sales = await api<Total>(page, `/wholesaler/products/501/sales?from=${RANGE.from}&to=${RANGE.to}`);
  const one = await api<Analytics>(page, `/wholesaler/analytics?from=${RANGE.from}&to=${RANGE.to}&productId=501`);
  for (const key of ['orders', 'delivered', 'refused', 'saleRate', 'inProgress', 'cancelled'] as const) expect(one.data.total[key]).toEqual(sales.data[key]);
  await expectKpis(page, sales.data);

  // Davr: 4 hafta — so'rov davri o'zgaradi.
  await page.getByLabel('Davr:').selectOption({ label: 'Oxirgi 4 hafta' });
  await expect(page.getByTestId('analytics-period')).toContainText('21.12.2026–14.01.2027');
  const month = await api<Analytics>(page, '/wholesaler/analytics?from=2026-12-21&to=2027-01-14&productId=501');
  await expectKpis(page, month.data.total);

  // CSV (FE-02: BOM, «;», CRLF): jami qatori — javobdagi sonlar.
  const download = page.waitForEvent('download');
  await page.getByTestId('analytics-csv').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('sotuv-tahlili_21.12.2026-14.01.2027.csv');
  const text = await readFile(await file.path(), 'utf8');
  expect(text.startsWith('\uFEFF')).toBe(true);
  const lines = text.slice(1).split('\r\n');
  expect(lines[0]).toBe('Bo‘lim;Nomi;Buyurtmalar;Yetkazildi;Mijoz olmadi;Sotilish, %;Rad soni;Ulush, %');
  const { total } = month.data;
  expect(lines[1]).toBe(`Jami;Jami;${total.orders};${total.delivered};${total.refused};${total.saleRate ?? ''};;`);
});

test('TC2: «Ma’lumot kam» — 10 tadan kam yakunlangan buyurtma: ogohlantirish, sonlar baribir; buyurtma yo‘q — bo‘sh holat', async ({ page }) => {
  await smsLogin(page);
  // Elektr choynak: 12 haftada yakunlangani 10 dan kam.
  await page.goto('/wholesaler/orders/analytics?product=503');
  const kettle = await api<Analytics>(page, `/wholesaler/analytics?from=${RANGE.from}&to=${RANGE.to}&productId=503`);
  const closed = kettle.data.total.delivered + kettle.data.total.refused;
  expect(kettle.data.total.orders).toBeGreaterThan(0);
  expect(closed).toBeLessThan(10);
  await expect(page.getByTestId('analytics-sparse')).toContainText('Ma’lumot kam');
  await expect(page.getByTestId('analytics-sparse')).toContainText(`Davrda ${closed} ta buyurtma yakunlangan`);
  await expectKpis(page, kettle.data.total);
  await expect(page.getByTestId('analytics-regions')).toBeVisible();

  // Aqlli soat: davrda buyurtma yo'q — grafik va jadval o'rniga bo'sh holat.
  await page.getByLabel('Mahsulot:').selectOption({ label: 'Aqlli soat' });
  await expect(page.getByTestId('analytics-empty')).toBeVisible();
  await expect(page.getByTestId('analytics-sparse')).toHaveCount(0);
  await expect(page.getByTestId('analytics-regions')).toHaveCount(0);
  await expect(page.getByTestId('analytics-kpi-rate')).toContainText('—');

  // Hamma mahsulot, 12 hafta — yetarli: ogohlantirish yo'q.
  await page.getByRole('button', { name: 'Mahsulot filtrini tozalash' }).click();
  await expect(page.getByTestId('analytics-kpis')).toBeVisible();
  await expect(page.getByTestId('analytics-sparse')).toHaveCount(0);
});

test('TC3: 360 px — «Tahlil» va «Sekin sotilayotgan» gorizontal siljimaydi, jadval o‘rnida kartochkalar', async ({ page }) => {
  seedStaleLots();
  await page.setViewportSize({ width: 360, height: 780 });
  await smsLogin(page);
  await page.goto('/wholesaler/orders/analytics');
  await expect(page.getByTestId('analytics-kpis')).toBeVisible();
  await expect(page.getByTestId('analytics-regions-table')).toHaveCount(0);
  await expect(page.getByTestId('analytics-region-TOTAL')).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);
  // Haftalik grafik: yozuvlar bir-biriga tegmaydi, grafik o'z ichida suriladi va eng yangi hafta ko'rinib ochiladi.
  const weeks = page.getByTestId('analytics-weeks');
  await expect(weeks).toContainText('Jami, 12 hafta');
  const labels = await weeks.locator('[class*="xAxis"] strong').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect()).map(({ left, right }) => ({ left, right })));
  expect(labels).toHaveLength(12);
  for (let i = 1; i < labels.length; i += 1) expect(labels[i].left).toBeGreaterThanOrEqual(labels[i - 1].right);
  const lastWeek = await page.getByTestId('analytics-week').last().boundingBox();
  expect((lastWeek?.x ?? 999) + (lastWeek?.width ?? 0)).toBeLessThanOrEqual(360);

  await page.goto('/wholesaler/stock/stale-lots');
  await expect(page.getByTestId('slow-row-120-505')).toBeVisible();
  await expect(page.getByTestId('slow-request')).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);
  const button = await page.getByTestId('slow-request').boundingBox();
  expect(button?.height ?? 0).toBeGreaterThanOrEqual(44);
});

test('TC4: «Qaytarib olish» → oyna → so‘rov yaratildi (201), qatorda «So‘rov yuborilgan», tugma yo‘q', async ({ page }) => {
  seedStaleLots();
  await smsLogin(page);
  await page.goto('/wholesaler/stock');
  await expect(page.getByTestId('stock-slow-count')).toHaveText('1');
  await page.getByTestId('stock-section-slow').click();
  await expect(page).toHaveURL(/\/wholesaler\/stock\/stale-lots$/);
  await expect(pageTitle(page)).toHaveText('Qoldiq');

  const row = page.getByTestId('slow-row-120-505');
  await expect(row).toContainText('Aqlli soat');
  await expect(row).toContainText('90 kun');
  await row.getByRole('button', { name: 'P-0120 partiyasini qaytarib olish' }).click();
  const dialog = page.getByTestId('lot-return-dialog');
  await expect(dialog).toContainText('Aqlli soat');
  await expect(page.getByTestId('lot-return-days')).toHaveText('90 kun · hali sotilmagan');
  await expect(dialog.getByLabel(/Miqdor/)).toHaveValue('12');

  const posted = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/wholesaler/stock/lots/120-505/return-request'));
  const answered = page.waitForResponse((response) => response.url().endsWith('/wholesaler/stock/lots/120-505/return-request'));
  await dialog.getByRole('button', { name: 'So‘rov yuborish' }).click();
  expect((await posted).postDataJSON()).toEqual({ quantity: 12 });
  expect((await answered).status()).toBe(201);
  await expect(dialog).toBeHidden();

  await expect(row.getByTestId('slow-request-status')).toContainText('So‘rov yuborilgan');
  await expect(row.getByTestId('slow-request')).toHaveCount(0);
  await expect(page.getByTestId('slow-summary')).toContainText('1 tasida so‘rov yuborilgan');
  const list = await api<{ items: StaleLot[] }>(page, '/wholesaler/stock/stale-lots');
  expect(list.data.items[0].returnRequest).toMatchObject({ quantity: 12, status: 'REQUESTED' });
});

test('TC5: 90 kun sotilmagan partiya ro‘yxatda (89 — yo‘q), haftalik xabar optovikka keladi va ro‘yxatni ochadi', async ({ page }) => {
  seedStaleLots();
  await smsLogin(page);
  const list = await api<{ staleDays: number; items: StaleLot[] }>(page, '/wholesaler/stock/stale-lots');
  expect(list.data.staleDays).toBe(90);
  expect(list.data.items.map((item) => [item.id, item.daysWithoutSale, item.onHand])).toEqual([['120-505', 90, 12]]);

  // Haftalik ish (dushanba 09:00 cron bilan bir xil) — admin «hozir yuborish».
  const run = await api<{ ran: boolean; weekStart: string; wholesalers: number; lots: number }>(page, '/admin/inventory/stale-lots/notify', { method: 'POST', token: 'mock.900000007' });
  expect(run.data).toEqual({ ran: true, weekStart: '2027-01-11', wholesalers: 1, lots: 1 });

  await page.goto('/wholesaler');
  await page.getByTestId('notification-bell').click();
  const item = page.getByTestId('notification-panel').getByTestId('notification-item').filter({ hasText: 'Sotilmayotgan tovar: 1 ta partiya' });
  await expect(item).toContainText('«Aqlli soat» (P-0120, 12 dona, 90 kun)');
  await item.getByRole('link').click();
  await expect(page).toHaveURL(/\/wholesaler\/stock\/stale-lots$/);

  await expect(page.getByTestId('slow-row-120-505')).toContainText('xabar 14.01.2027');
  await expect(page.getByTestId('slow-row-121-505')).toHaveCount(0);
  await expect(page.getByTestId('slow-summary')).toContainText('1 ta partiya · 12 dona');
  // Takroriy ishga tushirish shu haftada ikkinchi xabar bermaydi.
  const again = await api<{ wholesalers: number }>(page, '/admin/inventory/stale-lots/notify', { method: 'POST', token: 'mock.900000007' });
  expect(again.data.wholesalers).toBe(0);
});

test('Mezon: haftalik ro‘yxat (OMB-8) — bo‘sh holat, server bermasa «Qoldiq» ishlaydi', async ({ page, context }) => {
  await smsLogin(page);
  await page.goto('/wholesaler/stock/stale-lots');
  await expect(page.getByTestId('slow-empty')).toContainText('90 kundan beri sotilmagan tovar yo‘q');
  await expect(page.getByTestId('stock-slow-count')).toHaveText('0');

  // Eski server (404): tab soni «—», ro'yxat o'rnida izoh; «Qoldiq» va «Tahlil» sahifasi yiqilmaydi.
  await context.route('**/api/v1/wholesaler/stock/stale-lots*', (route) => route.fulfill({ status: 404, json: { statusCode: 404, message: 'Cannot GET /api/v1/wholesaler/stock/stale-lots', error: 'Not Found' } }));
  await context.route('**/api/v1/wholesaler/analytics*', (route) => route.fulfill({ status: 404, json: { statusCode: 404, message: 'Cannot GET /api/v1/wholesaler/analytics', error: 'Not Found' } }));
  await page.goto('/wholesaler/stock/stale-lots');
  await expect(page.getByTestId('slow-missing')).toBeVisible();
  await expect(page.getByTestId('stock-slow-count')).toHaveText('—');
  await page.getByTestId('stock-section-stock').click();
  await expect(page.getByTestId('stock-page')).toBeVisible();
  await page.goto('/wholesaler/orders/analytics');
  await expect(page.getByTestId('analytics-missing')).toBeVisible();
});
