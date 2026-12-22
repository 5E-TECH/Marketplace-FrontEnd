import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { mockActiveStreamIds } from '../../src/mocks/handlers/adminSellers';
import { DELIVERY_TEST_NOTE_MOCK } from '../../src/mocks/handlers/deliveryTests';
import { computeMockForecast } from '../../src/mocks/handlers/elchiForecast';
import { addDays, tashkentDate } from '../../src/shared/lib/tashkentTime';
import { openStaffLogin } from './support/auth';
import { fixClock } from './support/clock';
import { findClippedBlocks } from './support/layout';
import { installMockApi } from './support/mockApi';

/**
 * FE-79: «Yetkazish rejimi A/B testi» (NRX-11, №191 admin-ab-test — «Yetkazish ko‘rinishi» ichida) va «Elchi quvvat
 * prognozi» (ELC-7, №192 admin-elchi-prognoz — Integratsiyalar → «Elchi prognozi»). Taxtalar chizilmagan (DZ-17).
 * A/B — backend BE-102 (dev 5d1d54a) mocki; prognoz — backend BE-101 (dev 1c296dd) mocki (qo'lda qayta yuborish — taklif).
 * Kartadagi TC: 1 — natija API bilan bir xil; 2 — to'xtatish tasdiq bilan; 3 — xato holati; 4 — test yoqildi →
 * oqimlar teng bo'lindi; 5 — prognoz kunlik yuborish jurnalida. Soat: 16.12.2026 12:00 (Toshkent).
 * Admin — Nodira K. (900000007), superadmin — Akmal S. (900000008).
 */
test.use({ viewport: { width: 1440, height: 1000 } });
fixClock();

test.beforeEach(async ({ context }) => {
  test.setTimeout(120_000);
  await installMockApi(context);
});

async function signIn(page: Page, phone = '900000007') {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function scenario(context: BrowserContext, name: 'mockDeliveryTests' | 'mockElchiForecast', value: string) {
  await context.addCookies([{ name, value, url: test.info().project.use.baseURL }]);
}

const card = (page: Page) => page.getByTestId('ab-card');
const report = (page: Page) => page.getByTestId('ab-report');
/** Guruhlar orasidagi bo'shliq — bo'linmas (formatMoney). */
const num = (value: string) => new RegExp(`^${value.replace(/\s/g, '\\s')}$`);

async function openDelivery(page: Page) {
  await page.goto('/admin/settings/delivery');
  await expect(page.getByRole('heading', { name: 'Yetkazish ko‘rinishi', level: 1 })).toBeVisible();
  await expect(card(page)).toBeVisible();
}

/** Ichki belgilar ekranga chiqmasin (QOIDALAR): «[taklif]», karta raqamlari, «TZ», «API da yo‘q». */
async function expectNoInternalMarkers(page: Page) {
  const text = await page.locator('main, [data-app-main]').first().innerText();
  expect(text).not.toMatch(/\[taklif\]|\b(BE|FE|EQ|DZ|NRX|ELC)-\d+|\bTZ\b|API da yo‘q/);
}

/** Mahsulot tanlash: 7 tagacha — oddiy select, ko'pi — qidiruvli ro'yxat. */
async function pickProduct(page: Page, dialog: Locator, name: string) {
  const field = dialog.locator('#ab-start-product');
  if ((await field.evaluate((node) => node.tagName)) === 'SELECT') await field.selectOption({ label: name });
  else {
    await field.click();
    await page.getByRole('option', { name: new RegExp(name) }).click();
  }
}

/** Kartadagi element sahifa kontentidan chiqib ketmasin (o'z ichida suriladigan jadval qutisi bundan mustasno). */
async function overflowing(page: Page, selector: string): Promise<string[]> {
  return page.evaluate((target) => {
    const main = document.querySelector('[data-app-main]');
    const root = document.querySelector(target);
    if (!main || !root) return [`${target} topilmadi`];
    const limit = main.getBoundingClientRect().right + 1;
    const scrolls = (node: Element | null): boolean => {
      for (let item = node?.parentElement; item && item !== root; item = item.parentElement) {
        if (['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(item).overflowX)) return true;
      }
      return false;
    };
    return [root, ...root.querySelectorAll('*')]
      .filter((node) => node.getBoundingClientRect().right > limit && node.getBoundingClientRect().width > 0 && !scrolls(node))
      .map((node) => `${node.tagName.toLowerCase()}.${String(node.className).split(' ')[0]} ${Math.round(node.getBoundingClientRect().right)} > ${Math.round(limit)}`);
  }, selector);
}

/** Jadval o'z qutisida ham surilmasin — ustunlar (masalan «Ishonchlilik») yashirinmaydi. */
async function expectTablesFit(page: Page, testIds: string[]) {
  for (const id of testIds) {
    const hidden = await page.getByTestId(id).evaluate((node) => (node.parentElement?.scrollWidth ?? 0) - (node.parentElement?.clientWidth ?? 0));
    expect(hidden, `${id} qutisida yashiringan kenglik`).toBeLessThanOrEqual(0);
  }
}

async function expectNoHorizontalOverflow(page: Page, selectors: string[]) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  expect(await findClippedBlocks(page)).toEqual([]);
  for (const selector of selectors) expect(await overflowing(page, selector)).toEqual([]);
}

test.describe('A/B sinovi', () => {
  test('TC1 + NRX-11: hisobot API bilan bir xil — tasdiq %, sotilish %, platforma natijasi va ishonchlilik', async ({ page }) => {
    await signIn(page);
    const response = page.waitForResponse((item) => item.url().includes('/admin/delivery-tests/3/report'));
    await openDelivery(page);
    const api = ((await (await response).json()) as { data: { arms: Array<Record<string, number | string | null>>; comparison: Record<string, { pValue: number; verdict: string }> } }).data;

    await expect(card(page).getByTestId('ab-rows').locator('tbody tr')).toHaveCount(3);
    await expect(card(page).getByTestId('ab-row-3')).toContainText('Sinov #3 · Simsiz quloqchinlar');
    await expect(card(page).getByTestId('ab-row-3').getByTestId('ab-state')).toHaveText('Ishlayapti');
    // Sukut: ishlayotgan sinov hisoboti.
    await expect(report(page)).toHaveAttribute('data-outcome', 'significant');
    await expect(report(page).getByRole('heading', { name: 'Sinov #3 — farq ishonchli' })).toBeVisible();
    await expect(page.getByTestId('ab-report-sub')).toContainText('Simsiz quloqchinlar · A: Qisman · B: Bepul');

    const [a, b] = api.arms;
    expect([a.leads, a.confirmed, a.confirmRate, a.saleRate, b.leads, b.confirmRate]).toEqual([500, 250, 50, 81.8, 500, 40]);
    await expect(page.getByTestId('ab-arm-A-leads')).toHaveText(String(a.leads));
    await expect(page.getByTestId('ab-arm-A-confirmed')).toHaveText('250 · 50%');
    await expect(page.getByTestId('ab-arm-B-confirmed')).toHaveText('200 · 40%');
    await expect(page.getByTestId('ab-arm-A-delivered')).toHaveText('180 · 40');
    await expect(page.getByTestId('ab-arm-A-sale')).toHaveText('81,8%');
    await expect(page.getByTestId('ab-arm-B-sale')).toHaveText(`${String(b.saleRate).replace('.', ',')}%`);
    await expect(page.getByTestId('ab-arm-A-result')).toHaveText(num('3 600 000 so‘m'));
    expect(a.platformResultPerLead).toBe(7200);
    await expect(page.getByTestId('ab-arm-A-perlead')).toHaveText(num('7 200 so‘m'));

    // Ishonchlilik: tasdiq % farqi +10 f.p., p = 0,0015 — ishonchli; qolganlari «yetarli emas».
    const compare = page.getByTestId('ab-compare');
    await expect(compare.getByTestId('ab-diff-confirmRate')).toHaveText('+10 f.p.');
    await expect(compare.locator('[data-metric="confirmRate"]')).toContainText('95% oraliq: +3,9');
    await expect(compare.getByTestId('ab-p-confirmRate')).toHaveText(api.comparison.confirmRate.pValue.toFixed(4).replace('.', ','));
    await expect(compare.locator('[data-metric="confirmRate"]').getByTestId('ab-verdict-badge')).toHaveText('Ishonchli');
    await expect(compare.locator('[data-metric="saleRate"]').getByTestId('ab-verdict-badge')).toHaveText('Yetarli emas');
    await expect(compare.locator('[data-metric="platformResultPerLead"]').getByTestId('ab-verdict-badge')).toHaveText('Yetarli emas');
    expect(api.comparison.saleRate.verdict).toBe('INSUFFICIENT');
    await expect(page.getByTestId('ab-verdict')).toContainText('Farq ishonchli. Tasdiq %: A (Qisman) yaxshiroq.');
    await expect(report(page).getByTestId('ab-balanced')).toContainText('Sahifalar teng bo‘lingan');
    await expectTablesFit(page, ['ab-rows', 'ab-compare']);
    // Xizmat izohi (`note`) ekranda yo'q.
    await expect(page.getByText(DELIVERY_TEST_NOTE_MOCK.slice(0, 40))).toHaveCount(0);
    await expectNoInternalMarkers(page);
  });

  test('«yetarli emas» va lidsiz holat; tanlov manzilda (?sinov=)', async ({ page }) => {
    await signIn(page);
    await openDelivery(page);
    await card(page).getByTestId('ab-open-2').click();
    await expect(page).toHaveURL(/sinov=2/);
    await expect(report(page)).toHaveAttribute('data-outcome', 'insufficient');
    await expect(report(page).getByRole('heading', { name: 'Sinov #2 — yetarli emas' })).toBeVisible();
    await expect(page.getByTestId('ab-verdict')).toContainText('Yetarli emas. Farq ishonchli emas (p ≥ 0,05)');
    await expect(page.getByTestId('ab-stop')).toHaveCount(0);
    await expect(page.getByTestId('ab-apply')).toBeVisible();

    await page.reload();
    await expect(report(page)).toHaveAttribute('data-outcome', 'insufficient');
    await card(page).getByTestId('ab-open-1').click();
    await expect(report(page)).toHaveAttribute('data-outcome', 'noLeads');
    await expect(page.getByTestId('ab-verdict')).toContainText('Lidlar hali yo‘q.');
    await expect(page.getByTestId('ab-arm-A-sale')).toHaveText('—');
    await expect(report(page).getByTestId('ab-state')).toHaveText('To‘xtatilgan');
  });

  test('TC4: sinov yoqildi → oqimlar teng bo‘lindi (oldindan ko‘rish = server)', async ({ page }) => {
    const candidate = db.adminProducts.find((item) => item.status === 'ACTIVE' && item.id !== '501' && item.id !== '503' && mockActiveStreamIds(item.id).length >= 2);
    if (!candidate) throw new Error('Mockda ikki faol sahifali faol mahsulot yo‘q');
    const pages = mockActiveStreamIds(candidate.id).length;
    const expected = { a: Math.ceil(pages / 2), b: Math.floor(pages / 2) };
    await signIn(page);
    await openDelivery(page);
    await card(page).getByTestId('ab-start').click();
    const dialog = page.getByTestId('ab-start-dialog');
    await expect(dialog).toBeVisible();
    // Bir xil rejim — darhol xato.
    await dialog.getByTestId('ab-start-mode-B').getByRole('radio', { name: 'Qisman' }).click();
    await expect(dialog.getByTestId('ab-start-same')).toHaveText('Ikki guruh rejimi har xil bo‘lishi kerak');
    await dialog.getByTestId('ab-start-mode-B').getByRole('radio', { name: 'Bepul' }).click();
    await expect(dialog.getByTestId('ab-start-same')).toHaveCount(0);
    await pickProduct(page, dialog, candidate.name);
    await expect(dialog.getByTestId('ab-start-split')).toContainText(`Faol sahifalar: ${String(pages)}`);
    await expect(dialog.getByTestId('ab-start-split')).toContainText(`A — ${String(expected.a)} (Qisman)`);
    await expect(dialog.getByTestId('ab-start-split')).toContainText(`B — ${String(expected.b)} (Bepul)`);
    await expect(dialog.getByTestId('ab-start-days')).toContainText('Davomiyligi: 14 kun');

    const request = page.waitForRequest((item) => item.url().endsWith('/admin/delivery-tests') && item.method() === 'POST');
    const response = page.waitForResponse((item) => item.url().endsWith('/admin/delivery-tests') && item.request().method() === 'POST');
    await dialog.getByRole('button', { name: 'Sinovni boshlash' }).click();
    const body = (await request).postDataJSON() as Record<string, string>;
    // Backend kabi — 201 (NestJS `@Post()` sukuti).
    expect((await response).status()).toBe(201);
    expect(Object.keys(body).sort()).toEqual(['endsAt', 'modeA', 'modeB', 'productId', 'startsAt']);
    expect(body).toMatchObject({ productId: candidate.id, modeA: 'PARTIAL', modeB: 'FREE', endsAt: `${addDays(tashkentDate(), 14)}T00:00:00+05:00` });
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Sinov #4 boshlandi')).toBeVisible();
    await expect(page).toHaveURL(/sinov=4/);
    const row = card(page).getByTestId('ab-row-4');
    await expect(row).toContainText(`${String(expected.a)} / ${String(expected.b)}`);
    await expect(row.getByTestId('ab-state')).toHaveText('Ishlayapti');
    await expect(report(page).getByTestId('ab-balanced')).toHaveText(`Sahifalar teng bo‘lingan: ${String(expected.a)} / ${String(expected.b)}`);
    await expect(report(page)).toHaveAttribute('data-outcome', 'noLeads');
    await expect(page.getByTestId('ab-arm-A-pages')).toHaveText(String(expected.a));
    await expect(page.getByTestId('ab-arm-B-pages')).toHaveText(String(expected.b));
  });

  test('TC2: to‘xtatish faqat tasdiq bilan; to‘xtatib, g‘olib rejimni qo‘llash', async ({ page }) => {
    const stops: string[] = [];
    page.on('request', (item) => { if (item.url().includes('/stop')) stops.push(item.url()); });
    await signIn(page);
    await openDelivery(page);
    await report(page).getByTestId('ab-stop').click();
    const dialog = page.getByTestId('ab-stop-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Sinovni to‘xtatish' })).toBeVisible();
    await expect(dialog.getByTestId('ab-stop-warning')).toContainText('sahifalar darhol sukut rejimiga qaytadi');
    await expect(dialog.getByTestId('ab-stop-summary')).toContainText('500 / 500');
    // Bekor qilish — so'rov yuborilmaydi, sinov ishlayveradi.
    await dialog.getByRole('button', { name: 'Bekor qilish' }).click();
    await expect(dialog).toBeHidden();
    expect(stops).toEqual([]);
    await expect(report(page).getByTestId('ab-state')).toHaveText('Ishlayapti');

    await report(page).getByTestId('ab-stop').click();
    await dialog.getByTestId('ab-apply-A').check();
    await expect(dialog.getByRole('button', { name: 'To‘xtatish va qo‘llash' })).toBeVisible();
    const apply = page.waitForRequest((item) => item.url().endsWith('/admin/products/501/price-policy') && item.method() === 'PUT');
    await dialog.getByRole('button', { name: 'To‘xtatish va qo‘llash' }).click();
    const body = (await apply).postDataJSON() as { deliveryMode: string; comment: string };
    expect(body.deliveryMode).toBe('PARTIAL');
    expect(body.comment).toContain('#3');
    expect(stops).toHaveLength(1);
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Sinov #3 to‘xtatildi')).toBeVisible();
    await expect(report(page).getByTestId('ab-state')).toHaveText('To‘xtatilgan');
    await expect(report(page).getByTestId('ab-stop')).toHaveCount(0);
    await expect(report(page).getByTestId('ab-apply')).toBeVisible();
    await expect(card(page).getByTestId('ab-row-3').getByTestId('ab-state')).toHaveText('To‘xtatilgan');
  });

  test('TC3: xato holatlari — ro‘yxat 500, hisobot 500, 403 va kesishgan sinov (409)', async ({ page, context }) => {
    await signIn(page);
    await scenario(context, 'mockDeliveryTests', 'error');
    await openDelivery(page);
    await expect(card(page).getByTestId('settings-load-error')).toContainText('Sinovlar yuklanmadi');
    await expect(card(page).getByTestId('ab-start')).toBeDisabled();
    await expect(page.getByTestId('delivery-global')).toBeVisible();

    await scenario(context, 'mockDeliveryTests', 'forbidden');
    await page.reload();
    await expect(card(page).getByTestId('settings-load-error')).toContainText('Ruxsat yo‘q');

    await scenario(context, 'mockDeliveryTests', 'reportError');
    await page.reload();
    await expect(page.getByTestId('ab-report-error')).toContainText('Hisobot yuklanmadi');
    await expect(report(page).getByTestId('ab-stop')).toBeVisible();

    await scenario(context, 'mockDeliveryTests', '');
    await page.reload();
    await card(page).getByTestId('ab-start').click();
    const dialog = page.getByTestId('ab-start-dialog');
    await pickProduct(page, dialog, 'Simsiz quloqchinlar');
    await dialog.getByRole('button', { name: 'Sinovni boshlash' }).click();
    await expect(dialog.getByRole('alert')).toContainText('Bu mahsulotda davri kesishadigan sinov bor (#3)');
    await expect(dialog).toBeVisible();
  });

  test('superadmin ham ko‘radi; bo‘sh holat', async ({ page }) => {
    await signIn(page, '900000008');
    await openDelivery(page);
    await expect(card(page).getByTestId('ab-rows')).toBeVisible();
    await page.route('**/api/v1/admin/delivery-tests', (route) => route.fulfill({ json: { statusCode: 200, message: 'OK', data: { items: [] } } }));
    await page.reload();
    await expect(card(page).getByTestId('ab-empty')).toContainText('Hali sinov o‘tkazilmagan');
    await expect(report(page)).toHaveCount(0);
  });
});

test.describe('Elchi prognozi', () => {
  type ApiRegion = { regionSoato: string; regionName: string | null; pending: number; average: number; forecast: number };
  type ApiForecast = { asOfDate: string; weeks: number; days: Array<{ date: string; total: number; regions: ApiRegion[] }> };
  type ApiDispatch = { date: string; status: string; channel: string; attempts: number; nextDayTotal: number; forecast: ApiForecast };
  const ddmm = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;
  const full = (day: string) => `${ddmm(day)}.${day.slice(0, 4)}`;
  const isForecast = (url: string) => /\/api\/v1\/admin\/elchi-forecast(\?|$)/.test(url);
  const isDispatches = (url: string) => url.includes('/api/v1/admin/elchi-forecast/dispatches');

  async function openForecast(page: Page) {
    await page.goto('/admin/integrations/forecast');
    await expect(page.getByRole('link', { name: 'Elchi prognozi' })).toHaveAttribute('aria-current', 'page');
  }

  test('ELC-7: viloyatlar bo‘yicha posilkalar = API (ertadan 3 kun, ertaga — tasdiqlanganlar bilan); holat va kanal o‘chiq izohi', async ({ page }) => {
    await signIn(page);
    const response = page.waitForResponse((item) => isForecast(item.url()));
    await openForecast(page);
    const api = ((await (await response).json()) as { data: ApiForecast }).data;
    await expect(forecast(page)).toBeVisible();
    expect(api.days.map((day) => day.date)).toEqual([1, 2, 3].map((n) => addDays(tashkentDate(), n)));
    const table = page.getByTestId('forecast-table');
    await expect(table.locator('thead th')).toHaveText(['Viloyat', `Pa${ddmm(api.days[0].date)}`, `Ju${ddmm(api.days[1].date)}`, `Sh${ddmm(api.days[2].date)}`, 'Jami']);
    await expect(table.locator('tbody tr')).toHaveCount(api.days[0].regions.length);
    // Har viloyat: kunlar bo'yicha server `forecast` qiymatlari va jami; eng ko'p jami — birinchi qatorda.
    const sums = api.days[0].regions.map((region) => ({ ...region, cells: api.days.map((day) => day.regions.find((item) => item.regionSoato === region.regionSoato)?.forecast ?? 0) }))
      .map((region) => ({ ...region, total: region.cells.reduce((sum, value) => sum + value, 0) }))
      .sort((a, b) => b.total - a.total || a.regionSoato.localeCompare(b.regionSoato));
    for (const region of sums.slice(0, 4)) {
      await expect(page.getByTestId(`forecast-row-${region.regionSoato}`).locator('th, td')).toHaveText([region.regionName ?? '', ...region.cells.map(String), String(region.total)]);
    }
    await expect(table.locator('tbody tr').first()).toHaveAttribute('data-testid', `forecast-row-${sums[0].regionSoato}`);
    const grand = api.days.reduce((sum, day) => sum + day.total, 0);
    await expect(page.getByTestId('forecast-totals').locator('td')).toHaveText(['Jami', ...api.days.map((day) => String(day.total)), String(grand)]);
    const pending = api.days[0].regions.reduce((sum, region) => sum + region.pending, 0);
    expect(pending).toBeGreaterThan(0);
    await expect(page.getByTestId('forecast-kpi-tomorrow')).toContainText(String(api.days[0].total));
    await expect(page.getByTestId('forecast-kpi-tomorrow')).toContainText(`Pa ${ddmm(api.days[0].date)} · tasdiqlangan ${String(pending)} ta`);
    await expect(page.getByTestId('forecast-kpi-week')).toContainText('3 kun jami');
    await expect(page.getByTestId('forecast-kpi-week')).toContainText(String(grand));
    await expect(page.getByTestId('forecast-kpi-region')).toContainText(sums[0].regionName ?? '');
    // 12:00 — bugungi qator hali yo'q (server 18:00 dan keyin yaratadi); oxirgisi — kecha, kanal o'chiq.
    await expect(page.getByTestId('forecast-kpi-send')).toHaveAttribute('data-state', 'waiting');
    await expect(page.getByTestId('forecast-kpi-send')).toContainText(`Kutilmoqda`);
    await expect(page.getByTestId('forecast-kpi-send')).toContainText(`Bugungisi hali yo‘q · oxirgisi ${ddmm(addDays(tashkentDate(), -1))}`);
    await expect(page.getByTestId('forecast-method')).toContainText('oxirgi 4 hafta shu hafta kunidagi yangi buyurtmalar o‘rtachasi');
    await expect(page.getByTestId('forecast-channel-off')).toContainText('Elchi’ga yuborish kanali hali ulanmagan');
    await expect(page.getByTestId('forecast-banner')).toHaveCount(0);
    // Server bermaydigan amal yo'q: «Hozir yuborish» tugmasi olib tashlangan.
    await expect(page.getByRole('button', { name: 'Hozir yuborish' })).toHaveCount(0);
    await expectNoInternalMarkers(page);
  });

  test('TC5: prognoz kunlik yuborish tarixida (kunga bitta, yangisi tepada) — tarix = API', async ({ page, context }) => {
    await signIn(page);
    // 1-sahifa sahifa ochilganda yuklanadi (holat KPI si uchun) — oyna shu javobni ko'rsatadi.
    const response = page.waitForResponse((item) => isDispatches(item.url()) && item.url().includes('page=1'));
    await openForecast(page);
    await page.getByTestId('forecast-history-open').click();
    const history = page.getByTestId('forecast-history');
    await expect(history).toBeVisible();
    const api = ((await (await response).json()) as { data: { items: ApiDispatch[]; total: number } }).data;
    const rows = history.getByTestId('forecast-history-rows').locator('tbody tr');
    await expect(rows).toHaveCount(api.items.length);
    expect(api.total).toBe(14);
    const yesterday = addDays(tashkentDate(), -1);
    const [latest] = api.items;
    expect(latest.date).toBe(yesterday);
    const copy = latest.forecast.days;
    await expect(rows.first().locator('td')).toHaveText([
      `${full(yesterday)}Se`,
      `ertaga ${String(latest.nextDayTotal)} ta${ddmm(copy[0].date)} – ${ddmm(copy[2].date)}: ${copy.map((day) => day.total).join(' · ')}`,
      'Kanal o‘chiq',
      'O‘chiqurinish: 0',
      `${full(yesterday)}, 18:00`,
    ]);
    await expect(rows.nth(1)).toContainText(full(addDays(yesterday, -1)));
    await expectNoInternalMarkers(page);

    // Kanal yoqilgan (sinov kanali) — har kun «Yuborildi», urinish 1.
    await scenario(context, 'mockElchiForecast', 'sent');
    await page.reload();
    await page.getByTestId('forecast-history-open').click();
    await expect(rows.first()).toContainText('Yuborildi');
    await expect(rows.first()).toContainText('Sinovurinish: 1');
    await expect(page.getByTestId('forecast-channel-off')).toHaveCount(0);
  });

  test('TC3 (prognoz): yuborilmadi — qizil banner, adminlarga xabar; qayta yuborish tasdiq bilan → «Yuborildi»', async ({ page, context }) => {
    await scenario(context, 'mockElchiForecast', 'failed');
    await signIn(page);
    await openForecast(page);
    const yesterday = addDays(tashkentDate(), -1);
    await expect(page.getByTestId('forecast-kpi-send')).toHaveAttribute('data-state', 'failed');
    await expect(page.getByTestId('forecast-kpi-send')).toContainText(`Yuborilmadi${ddmm(yesterday)} · 4 urinish xato`);
    const banner = page.getByTestId('forecast-banner');
    await expect(banner).toContainText(`${full(yesterday)} dagi prognoz Elchi’ga yuborilmadi`);
    await expect(page.getByTestId('forecast-banner-error')).toHaveText('Oxirgi xato: Elchi javob bermadi (504 Gateway Timeout) · 4 urinish');
    await expect(banner).toContainText(`Administratorlarga xabar yuborildi: ${full(yesterday)}, 18:45`);
    await banner.getByTestId('forecast-resend').click();
    const dialog = page.getByTestId('forecast-retry-dialog');
    await expect(dialog).toContainText(`${full(yesterday)} dagi prognoz Elchi’ga yana bir marta yuboriladi`);
    await expect(dialog).toContainText('Sinov · urinish: 4');
    const request = page.waitForRequest((item) => item.url().endsWith(`/admin/elchi-forecast/dispatches/${yesterday}/retry`) && item.method() === 'POST');
    await dialog.getByRole('button', { name: 'Yuborish' }).click();
    expect((await request).postData()).toBeNull();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Prognoz yuborildi')).toBeVisible();
    await expect(page.getByTestId('forecast-banner')).toHaveCount(0);
    await expect(page.getByTestId('forecast-kpi-send')).toHaveAttribute('data-state', 'waiting');
    await page.getByTestId('forecast-history-open').click();
    const rows = page.getByTestId('forecast-history').getByTestId('forecast-history-rows').locator('tbody tr');
    await expect(rows.first()).toContainText('Yuborildi');
    await expect(rows.first()).toContainText('urinish: 5');
  });

  test('qayta yuborish: server bermasa (404 «Cannot POST») — oynada halol izoh, tugma yopiladi, xato oqimi yo‘q', async ({ page, context }) => {
    await scenario(context, 'mockElchiForecast', 'failed');
    await page.route('**/api/v1/admin/elchi-forecast/dispatches/*/retry', (route) => route.fulfill({
      status: 404, contentType: 'application/json',
      body: JSON.stringify({ statusCode: 404, message: `Cannot POST ${new URL(route.request().url()).pathname}`, errorCode: 'NOT_FOUND', requestId: 'e2e' }),
    }));
    await signIn(page);
    await openForecast(page);
    await page.getByTestId('forecast-resend').click();
    const dialog = page.getByTestId('forecast-retry-dialog');
    await dialog.getByRole('button', { name: 'Yuborish' }).click();
    await expect(dialog.getByTestId('forecast-retry-error')).toContainText('Server qo‘lda qayta yuborishni hali bermaydi');
    await expect(dialog.getByTestId('forecast-retry-error')).toHaveAttribute('data-missing', 'true');
    await expect(dialog.getByRole('button', { name: 'Yuborish' })).toBeDisabled();
    await expect(page.locator('.ant-notification-notice')).toHaveCount(0);
    await expect(page.getByTestId('forecast-banner')).toBeVisible();
  });

  test('qayta urinish kutilmoqda — sariq banner (server o‘zi urinadi), qo‘lda yuborish tugmasi yo‘q', async ({ page, context }) => {
    await scenario(context, 'mockElchiForecast', 'retry');
    await signIn(page);
    await openForecast(page);
    await expect(page.getByTestId('forecast-kpi-send')).toHaveAttribute('data-state', 'pending');
    await expect(page.getByTestId('forecast-kpi-send')).toContainText('2 urinish xato · keyingisi 18:30 da');
    const banner = page.getByTestId('forecast-banner');
    await expect(banner).toHaveAttribute('data-state', 'pending');
    await expect(banner).toContainText('Prognoz Elchi’ga hali yetmadi — keyingi urinish 18:30 da');
    await expect(banner).toContainText('Server o‘zi qayta urinadi');
    await expect(banner.getByTestId('forecast-resend')).toHaveCount(0);
  });

  test('bo‘sh tarix, viloyat nomi kelmasa, server hali bermaydi (404) va xato (500)', async ({ page, context }) => {
    await scenario(context, 'mockElchiForecast', 'empty');
    await signIn(page);
    await openForecast(page);
    await expect(page.getByTestId('forecast-kpi-send')).toHaveAttribute('data-state', 'none');
    await expect(page.getByTestId('forecast-kpi-send')).toContainText('Hali yo‘q');
    await page.getByTestId('forecast-history-open').click();
    await expect(page.getByTestId('forecast-history-empty')).toContainText('Hali yuborilmagan');
    await page.keyboard.press('Escape');

    // Elchi geo keshi javob bermadi — nom o'rniga SOATO kodi, prognoz baribir.
    await scenario(context, 'mockElchiForecast', 'noNames');
    await page.reload();
    await expect(page.getByTestId('forecast-row-1726').locator('th')).toHaveText('Viloyat 1726');

    await scenario(context, 'mockElchiForecast', 'missing');
    await page.reload();
    await expect(page.getByTestId('forecast-missing')).toContainText('Prognoz hali mavjud emas');
    await expect(page.getByTestId('forecast-missing')).toContainText('Server Elchi prognozini hali bermaydi');
    await scenario(context, 'mockElchiForecast', 'error');
    await page.reload();
    await expect(page.getByTestId('forecast-error')).toContainText('Prognoz yuklanmadi');
  });
});

for (const viewport of [{ name: 'planshet 900', width: 900, height: 1100 }, { name: 'telefon 390', width: 390, height: 844 }]) {
  test.describe(viewport.name, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('A/B karta va hisobot sig‘adi; prognoz sig‘adi', async ({ page }) => {
      const phone = viewport.width < 768;
      await signIn(page);
      await openDelivery(page);
      await expect(report(page)).toHaveAttribute('data-outcome', 'significant');
      if (phone) {
        await expect(card(page).getByTestId('ab-rows').getByRole('listitem')).toHaveCount(3);
        await expect(page.getByTestId('ab-compare').getByRole('listitem')).toHaveCount(3);
      }
      await expectNoHorizontalOverflow(page, ['[data-testid="ab-card"]', '[data-testid="ab-report"]', '[data-testid="delivery-settings"]']);
      if (!phone) await expectTablesFit(page, ['ab-rows', 'ab-compare']);
      await card(page).getByTestId('ab-start').click();
      await expect(page.getByTestId('ab-start-dialog')).toBeVisible();
      const box = await page.getByTestId('ab-start-dialog').boundingBox();
      expect((box?.x ?? -1) >= 0 && (box?.x ?? 0) + (box?.width ?? 0) <= viewport.width + 1).toBe(true);
      await page.keyboard.press('Escape');

      await page.goto('/admin/integrations/forecast');
      await expect(forecast(page)).toBeVisible();
      if (phone) await expect(page.getByTestId('forecast-table').getByRole('listitem')).toHaveCount(computeMockForecast(Date.now()).days[0].regions.length);
      await expectNoHorizontalOverflow(page, ['[data-testid="forecast-card"]']);
      await page.getByTestId('forecast-history-open').click();
      await expect(page.getByTestId('forecast-history-rows')).toBeVisible();
      await expectNoHorizontalOverflow(page, ['[data-testid="forecast-history"]']);
    });
  });
}

function forecast(page: Page) {
  return page.getByTestId('forecast-card');
}
