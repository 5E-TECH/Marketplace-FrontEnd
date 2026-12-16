import { expect, test, type Page, type Response } from '@playwright/test';
import { setMockMetricsToday } from '../../src/mocks/handlers/metrics';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-22 «Boshqaruv paneli» (admin-panel; TZ 6.10 ADM-5, 9-bo'lim): mezon «Raqamlar API bilan mos». Hamma son — BE-46
 * `GET /admin/metrics` jamlanmasidan; brauzer buyurtma yoki lid ro'yxatini sahifalab yig'maydi. Namuna sanasi —
 * 14.01.2027, 14:37 (Toshkent).
 */
const NOW = Date.parse('2027-01-14T09:37:00Z');
const TODAY = '2027-01-14';

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context, page }) => {
  test.setTimeout(60_000);
  await installMockApi(context);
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

const isMetrics = (groupBy: string) => (response: Response) => {
  const url = new URL(response.url());
  return url.pathname.endsWith('/api/v1/admin/metrics') && url.searchParams.get('groupBy') === groupBy;
};

interface Totals {
  leads: number; validLeads: number; noContact: number; confirmed: number; delivered: number; refused: number;
  validLeadRate: number; approveRate: number; saleRate: number; lostLeadRate: number; firstCallMedianMinutes: number;
  averageCheck: number; epc: number; clicks: number; affiliateIncome: number;
}
interface Body { data: { leads: { totals: Totals }; finance: { totals: { reconciliationDiff: number } } } }

const spaced = (value: number) => value.toLocaleString('en-US').replaceAll(',', ' ');

/** Ekrandagi sonlar — API jamidan (brauzer qayta hisoblamaydi). */
async function expectNumbersFromApi(page: Page, totals: Totals, isToday: boolean) {
  const kpi = (id: string) => page.getByTestId(`kpi-${id}`);
  await expect(kpi('approveRate')).toContainText(`${totals.approveRate}%`);
  await expect(kpi('approveRate')).toContainText(`${spaced(totals.confirmed)} tasdiqlangan / ${spaced(totals.validLeads)} yaroqli lid`);
  await expect(kpi('saleRate')).toContainText(`${totals.saleRate}%`);
  await expect(kpi('saleRate')).toContainText(`${spaced(totals.delivered)} mijoz oldi / ${spaced(totals.delivered + totals.refused)} yakunlangan posilka`);
  await expect(kpi('firstCall')).toContainText(`${totals.firstCallMedianMinutes} daq`);
  if (isToday) await expect(kpi('dailySales')).toContainText(`${spaced(totals.delivered)} ta buyurtma`);

  await expect(page.getByTestId('flow-leads')).toContainText(spaced(totals.leads));
  await expect(page.getByTestId('flow-valid')).toContainText(spaced(totals.validLeads));
  await expect(page.getByTestId('flow-confirmed')).toContainText(spaced(totals.confirmed));
  await expect(page.getByTestId('flow-delivered')).toContainText(spaced(totals.delivered));
  await expect(page.getByTestId('flow-refused')).toContainText(spaced(totals.refused));

  await expect(page.getByTestId('ind-validRate')).toContainText(`${totals.validLeadRate}%`);
  await expect(page.getByTestId('ind-lostRate')).toContainText(`${totals.lostLeadRate}%`);
  await expect(page.getByTestId('ind-averageCheck')).toContainText(`${spaced(totals.averageCheck)} so‘m`);
  await expect(page.getByTestId('ind-epc')).toContainText(`${spaced(totals.epc)} so‘m`);
  await expect(page.getByTestId('ind-epc')).toContainText(`${spaced(totals.affiliateIncome)} so‘m / ${spaced(totals.clicks)} klik`);
}

test('TC1: dashboard sonlari statistika API si bilan mos', async ({ page }) => {
  await signIn(page);
  const day = page.waitForResponse(isMetrics('DAY'));
  await page.goto('/admin/dashboard');
  const body = await (await day).json() as Body;
  const { totals } = body.data.leads;
  expect(totals).toMatchObject({ leads: 193, validLeads: 170, confirmed: 72, delivered: 11, approveRate: 42 });

  await expect(page.getByTestId('admin-dashboard')).toBeVisible();
  await expect(page.getByTestId('period-pill')).toHaveText(/Davr:\s*Bugun \(14\.01\.2027\)/);
  await expectNumbersFromApi(page, totals, true);
  await expect(page.getByTestId('flow-block').getByRole('heading')).toHaveText('Bugun 193 lidga natija kiritildi — 72 tasi buyurtma bo‘ldi');
  // Moliya qismi (`finance.totals`) — sverka farqi haqiqiy minus bilan.
  await expect(page.getByTestId('ind-reconciliationDiff')).toContainText('−4 000 so‘m');
  await expect(page.getByTestId('ind-withdrawalTime')).toContainText('5 soat 7 daq');
  await expect(page.getByTestId('ind-upsellRate')).toContainText('2-bosqich');

  // «Hozir» — queue-summary, offerlar — OFFER kesimi, sotuvchilardagi pul — taklif balans.
  await expect(page.getByTestId('now-block')).toContainText('Navbatda');
  // Statistikasi bor offerlar daromad bo'yicha oldinda, katalogdagi qolganlari — «—» bilan oxirida.
  await expect(page.getByTestId('offers-block').getByTestId('offer-row').first()).toContainText('Simsiz quloqchinlar');
  await expect(page.getByTestId('offers-block').getByRole('heading').first()).toHaveText('Offerlar — bugungi 11 sotuvdan 9 tasi Simsiz quloqchinlarda');
  await expect(page.getByTestId('money-block').getByRole('heading')).toHaveText('Sotuvchilarda 10 030 000 so‘m');
});

test('TC2: davr filtri so‘rov parametrini o‘zgartiradi va sonlar yangilanadi', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/dashboard');
  await expect(page.getByTestId('kpi-approveRate')).toContainText('42%');

  const range = page.waitForResponse(isMetrics('DAY'));
  await page.getByTestId('period-pill').click();
  const dialog = page.getByTestId('period-dialog');
  await dialog.getByRole('menuitemradio', { name: 'Oxirgi 7 kun' }).click();
  await expect(dialog).toContainText('08.01 – 14.01.2027 · 7 kun');
  await dialog.getByRole('button', { name: 'Qo‘llash' }).click();
  const response = await range;
  const params = new URL(response.url()).searchParams;
  expect([params.get('from'), params.get('to')]).toEqual(['2027-01-08', TODAY]);
  const { totals } = ((await response.json()) as Body).data.leads;
  expect(totals.leads).toBe(404);

  await expect(page).toHaveURL(/davr=last7/);
  await expect(page.getByTestId('period-pill')).toHaveText(/Oxirgi 7 kun \(08\.01–14\.01\.2027\)/);
  await expectNumbersFromApi(page, totals, false);
  await expect(page.getByTestId('kpi-dailySales')).toContainText('7 kunda — kuniga o‘rtacha 12');
  await expect(page.getByTestId('flow-block').getByRole('heading')).toHaveText('7 kunda 151 ta lid buyurtma bo‘ldi — 322 yaroqli liddan');
  // KPI havolasi hisobotni shu davr bilan ochadi.
  await expect(page.getByTestId('kpi-approveRate').getByRole('link')).toHaveAttribute('href', '/admin/reports/operators?davr=last7');

  // «Boshqa davr»: kalendardan 10.01–12.01.
  const custom = page.waitForResponse(isMetrics('DAY'));
  await page.getByTestId('period-pill').click();
  await dialog.getByRole('button', { name: '10.01.2027' }).click();
  await expect(dialog).toContainText('10.01.2027 — oxirgi kunni tanlang');
  await dialog.getByRole('button', { name: '12.01.2027' }).click();
  await expect(dialog.getByRole('button', { name: '15.01.2027' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Qo‘llash' }).click();
  const customParams = new URL((await custom).url()).searchParams;
  expect([customParams.get('from'), customParams.get('to')]).toEqual(['2027-01-10', '2027-01-12']);
  await expect(page).toHaveURL(/davr=custom&dan=2027-01-10&gacha=2027-01-12/);
  await expect(page.getByTestId('flow-block').getByRole('heading')).toHaveText(/^3 kunda \d+ ta lid buyurtma bo‘ldi/);

  // URL dan ochilgan davr saqlanadi (qayta yuklash).
  await page.reload();
  await expect(page.getByTestId('period-pill')).toHaveText(/Boshqa davr \(10\.01–12\.01\.2027\)/);
});

test('TC3: dashboard ochilganda buyurtma va lid ro‘yxati sahifalanmaydi — faqat jamlanmalar', async ({ page }) => {
  await signIn(page);
  const requests: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/v1/')) requests.push(`${url.pathname}${url.search}`);
  });
  await page.goto('/admin/dashboard');
  await expect(page.getByTestId('kpi-approveRate')).toContainText('42%');
  await expect(page.getByTestId('offers-block')).toBeVisible();
  await expect(page.getByTestId('stock-block')).toBeVisible();
  await expect(page.getByTestId('money-block').getByRole('heading')).toHaveText(/Sotuvchilarda/);

  // Davr almashganda ham — faqat `/admin/metrics`.
  await page.goto('/admin/dashboard?davr=last30');
  await expect(page.getByTestId('kpi-dailySales')).toContainText('30 kunda');

  const lists = requests.filter((path) => /^\/api\/v1\/(admin\/|supervisor\/|operator\/)?(orders|leads)(\/|\?|$)/.test(path));
  expect(lists).toEqual([]);
  expect(requests.filter((path) => /[?&]page=([2-9]|\d{2,})/.test(path))).toEqual([]);
  expect(requests.some((path) => path.startsWith('/api/v1/admin/metrics?') && path.includes('groupBy=DAY'))).toBe(true);
  expect(requests.some((path) => path.startsWith('/api/v1/admin/metrics?') && path.includes('groupBy=OFFER'))).toBe(true);
});

test.describe('holatlar', () => {
  test('yuklanish: KPI skeleti va «Ko‘rsatkichlar hisoblanmoqda…»', async ({ page }) => {
    await signIn(page);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/api/v1/admin/metrics?*', async (route) => {
      await gate;
      await route.fallback();
    });
    await page.goto('/admin/dashboard');
    // Yuklanish qatori bir nechta blokda chiqishi mumkin (ombor va pul bloklari o‘z so‘rovini kutsa) — birinchisi KPI.
    await expect(page.getByText('Ko‘rsatkichlar hisoblanmoqda…').first()).toBeVisible();
    await expect(page.locator('[aria-busy="true"]').getByText('Tasdiq foizi')).toBeVisible();
    release();
    await expect(page.getByTestId('kpi-approveRate')).toContainText('42%');
  });

  test('xato: karta, xato raqami va «Qayta urinish»', async ({ page }) => {
    await signIn(page);
    let fail = true;
    await page.route('**/api/v1/admin/metrics?*', (route) => (fail
      ? route.fulfill({ status: 503, json: { statusCode: 503, errorCode: 'RECONCILIATION_TIMEOUT', message: 'Sverka 8 s da tugamadi', requestId: 'req-7f3a' } })
      : route.fallback()));
    await page.goto('/admin/dashboard');
    const error = page.getByTestId('metrics-error');
    await expect(error).toContainText('Ko‘rsatkichlarni yuklab bo‘lmadi', { timeout: 15_000 });
    // «Hozir» bloki alohida — ishlayveradi.
    await expect(page.getByTestId('now-block')).toContainText('Navbatda');
    fail = false;
    await error.getByRole('button', { name: 'Qayta urinish' }).click();
    await expect(page.getByTestId('kpi-approveRate')).toContainText('42%');
    await expect(error).toHaveCount(0);
  });

  test('aloqa uzildi: oxirgi sonlar qoladi, «… dan beri yangilanmadi»', async ({ page }) => {
    await page.clock.install({ time: NOW });
    await signIn(page);
    await page.goto('/admin/dashboard');
    await expect(page.getByTestId('kpi-approveRate')).toContainText('42%');
    await page.route('**/api/v1/admin/metrics?*', (route) => route.abort('internetdisconnected'));
    await page.clock.fastForward('01:05');
    await expect(page.getByTestId('stale-banner')).toContainText('Ma’lumot 14:37 dan beri yangilanmadi.', { timeout: 15_000 });
    await expect(page.getByTestId('kpi-approveRate')).toContainText('42%');
  });

  test('nol holat: lid yo‘q — «Platforma ishga tayyorlanmoqda»', async ({ page }) => {
    await signIn(page);
    await page.route('**/api/v1/admin/metrics?*', async (route) => {
      const url = new URL(route.request().url());
      const zero = { key: 'TOTAL', clicks: 0, leads: 0, invalid: 0, duplicates: 0, validLeads: 0, noContact: 0, attempts: null, confirmed: 0, delivered: 0, refused: 0, validLeadRate: null, approveRate: null, saleRate: null, lostLeadRate: null, firstCallMedianMinutes: null, averageCheck: null, affiliateIncome: 0, epc: null };
      const finance = { key: 'TOTAL', contributionPerSale: null, platformShare: 0, reconciliationDiff: 0, withdrawalMedianHours: null };
      const groupBy = url.searchParams.get('groupBy');
      await route.fulfill({ json: { statusCode: 200, message: 'OK', data: { from: TODAY, to: TODAY, groupBy, leads: { rows: [], totals: zero }, finance: groupBy === 'DAY' ? { rows: [], totals: finance } : null } } });
    });
    await page.goto('/admin/dashboard');
    await expect(page.getByTestId('zero-block')).toContainText('Hali lid kelmagan');
    await expect(page.getByTestId('kpi-dailySales')).toContainText('hali yetkazilgan buyurtma yo‘q');
    await expect(page.getByTestId('kpi-approveRate')).toContainText('yaroqli lid yo‘q');
    await expect(page.getByTestId('indicators')).toHaveCount(0);
  });

  test('taklif API yo‘q (404): blok joyida qoladi — «Hozircha yo‘q»', async ({ page }) => {
    await signIn(page);
    await page.route('**/api/v1/admin/finance/affiliate-balances', (route) => route.fulfill({ status: 404, json: { statusCode: 404, message: 'Cannot GET', errorCode: 'NOT_FOUND' } }));
    await page.goto('/admin/dashboard');
    await expect(page.getByTestId('money-missing')).toContainText('Sotuvchilar balansi jami hozircha ko‘rsatilmaydi.');
    await expect(page.getByTestId('money-block').getByRole('heading')).toHaveText('Sotuvchilardagi pul');
  });
});

test.describe('kirish va o‘lchamlar', () => {
  test('nazoratchi admin dashboardini ocha olmaydi', async ({ page }) => {
    await signIn(page, '900000004');
    await page.goto('/admin/dashboard');
    await expect(page.getByTestId('forbidden-page')).toBeVisible();
  });

  test('menyu: «Ish» guruhida birinchi — Boshqaruv paneli, Hisobotlar', async ({ page }) => {
    await signIn(page, '900000008');
    const nav = page.getByRole('navigation', { name: 'Asosiy menyu' });
    await nav.getByRole('link', { name: 'Boshqaruv paneli', exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/dashboard$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Boshqaruv paneli');
    await expect(nav.locator('[aria-current="page"]')).toHaveText('Boshqaruv paneli');
  });

  test('planshet va telefon: 12 ko‘rsatkich kartalarda, sonlar o‘sha', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 1100 });
    await signIn(page);
    await page.goto('/admin/dashboard');
    await expect(page.getByTestId('kpi-approveRate')).toContainText('42%');
    await expect(page.getByTestId('ind-validRate')).toContainText('88%');
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId('kpi-approveRate')).toContainText('42%');
    await expect(page.getByTestId('ind-validRate')).toContainText('88%');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
