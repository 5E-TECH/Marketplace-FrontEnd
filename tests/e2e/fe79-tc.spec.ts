import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { REGION_TREE } from '../../src/mocks/fixtures/regions';
import { mockActiveStreamIds } from '../../src/mocks/handlers/adminSellers';
import { DELIVERY_TEST_NOTE_MOCK } from '../../src/mocks/handlers/deliveryTests';
import { addDays, tashkentDate } from '../../src/shared/lib/tashkentTime';
import { openStaffLogin } from './support/auth';
import { fixClock } from './support/clock';
import { findClippedBlocks } from './support/layout';
import { installMockApi } from './support/mockApi';

/**
 * FE-79: «Yetkazish rejimi A/B testi» (NRX-11, №191 admin-ab-test — «Yetkazish ko‘rinishi» ichida) va «Elchi quvvat
 * prognozi» (ELC-7, №192 admin-elchi-prognoz — Integratsiyalar → «Elchi prognozi»). Taxtalar chizilmagan (DZ-17).
 * A/B — backend BE-102 (dev 5d1d54a) mocki; prognoz — taklif API (BE-101) mocki.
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
  async function openForecast(page: Page) {
    await page.goto('/admin/integrations/forecast');
    await expect(page.getByRole('link', { name: 'Elchi prognozi' })).toHaveAttribute('aria-current', 'page');
  }

  test('ELC-7: viloyatlar bo‘yicha kunlik posilkalar = API; yuborish holati va jadval', async ({ page }) => {
    await signIn(page);
    const response = page.waitForResponse((item) => item.url().includes('/admin/integration/elchi-forecast?'));
    await openForecast(page);
    const api = ((await (await response).json()) as { data: { dates: string[]; totals: number[]; total: number; regions: Array<{ regionCode: string; parcels: number[]; total: number }> } }).data;
    await expect(forecast(page)).toBeVisible();
    await expect(page.getByTestId('forecast-table').locator('tbody tr')).toHaveCount(REGION_TREE.length);
    const first = api.regions[0];
    await expect(page.getByTestId(`forecast-row-${first.regionCode}`).locator('td').last()).toHaveText(String(first.total));
    await expect(page.getByTestId('forecast-totals').locator('td').last()).toHaveText(String(api.total));
    await expect(page.getByTestId('forecast-totals').locator('td').nth(1)).toHaveText(String(api.totals[0]));
    expect(api.dates[0]).toBe(addDays(tashkentDate(), 1));
    await expect(page.getByTestId('forecast-kpi-tomorrow')).toContainText(String(api.totals[0]));
    await expect(page.getByTestId('forecast-kpi-week')).toContainText(String(api.total));
    // 12:00 — bugungi yuborish vaqti (18:00) hali kelmagan.
    await expect(page.getByTestId('forecast-kpi-send')).toHaveAttribute('data-state', 'waiting');
    await expect(page.getByTestId('forecast-kpi-send')).toContainText('Bugun 18:00 da yuboriladi');
    await expect(forecast(page)).toContainText('Prognoz har kuni 18:00 da Elchi jamoasiga avtomatik yuboriladi');
    await expect(page.getByTestId('forecast-banner')).toHaveCount(0);
    await expectNoInternalMarkers(page);
  });

  test('TC5: prognoz kunlik yuborish jurnalida (har kun bitta, yangisi oldin)', async ({ page }) => {
    await signIn(page);
    await openForecast(page);
    await page.getByTestId('forecast-history-open').click();
    const history = page.getByTestId('forecast-history');
    await expect(history).toBeVisible();
    const rows = history.getByTestId('forecast-history-rows').locator('tbody tr');
    await expect(rows).toHaveCount(14);
    const yesterday = addDays(tashkentDate(), -1);
    const ddmm = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;
    await expect(rows.first()).toContainText(`${ddmm(yesterday)}.${yesterday.slice(0, 4)}`);
    await expect(rows.first()).toContainText('Yuborildi');
    await expect(rows.first()).toContainText('Jadval bo‘yicha');
    await expect(rows.nth(1)).toContainText(ddmm(addDays(yesterday, -1)));
  });

  test('TC3 (prognoz): yuborish xato — banner, qayta yuborish tasdiq bilan → jurnalda «Qo‘lda»', async ({ page, context }) => {
    await scenario(context, 'mockElchiForecast', 'failed');
    await signIn(page);
    await openForecast(page);
    await expect(page.getByTestId('forecast-kpi-send')).toHaveAttribute('data-state', 'failed');
    // Xato kechagi yuborishda — KPI da kun ham bor.
    const yesterday = addDays(tashkentDate(), -1);
    await expect(page.getByTestId('forecast-kpi-send')).toContainText(`${yesterday.slice(8, 10)}.${yesterday.slice(5, 7)}, 18:00 dan beri`);
    const banner = page.getByTestId('forecast-banner');
    await expect(banner).toContainText('prognoz Elchi jamoasiga yuborilmadi');
    await expect(page.getByTestId('forecast-banner-error')).toContainText('504 Gateway Timeout');
    await banner.getByTestId('forecast-resend').click();
    const dialog = page.getByTestId('forecast-send-dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Yuborish' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Prognoz yuborildi')).toBeVisible();
    await expect(page.getByTestId('forecast-kpi-send')).toHaveAttribute('data-state', 'sent');
    await expect(page.getByTestId('forecast-banner')).toHaveCount(0);
    await page.getByTestId('forecast-history-open').click();
    const rows = page.getByTestId('forecast-history').getByTestId('forecast-history-rows').locator('tbody tr');
    await expect(rows.first()).toContainText('Qo‘lda · Nodira K.');
    await expect(rows.nth(1)).toContainText('Xato');
  });

  test('server hali bermaydi (404) va xato (500)', async ({ page, context }) => {
    await scenario(context, 'mockElchiForecast', 'missing');
    await signIn(page);
    await openForecast(page);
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
      if (phone) await expect(page.getByTestId('forecast-table').getByRole('listitem')).toHaveCount(REGION_TREE.length);
      await expectNoHorizontalOverflow(page, ['[data-testid="forecast-card"]']);
    });
  });
}

function forecast(page: Page) {
  return page.getByTestId('forecast-card');
}
