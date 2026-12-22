import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { resetMockNotifications } from '../../src/mocks/handlers/common';
import { resetMockFraud, setMockFraudNow } from '../../src/mocks/handlers/fraud';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-58 «Sifat reytingi» (SOT-8; sotuvchi-reyting №88, admin-sifat-reytingi №188 — taxtalar chizilmagan).
 * Mock = taklif BE-83 (`GET /affiliate/quality/rating`, `GET /admin/seller-ratings`) + mavjud BE-65/BE-66 (ta'sir va
 * jonli qator) — manba FE-21 firibgarlik ombori. Kunlik hisob — Toshkent 01:00 da oldingi kun (01:04 da yoziladi).
 * Namuna vaqti — 14.01.2027, 14:37: oxirgi hisoblangan kun — 13.01.2027.
 * Sotuvchilar: Diyor S. (930000107 — yaroqli lid past, 11.01.2027 da ogohlantirilgan), Ilhom B. (930000106 — tasdiq
 * past, haqi ushlangan), Jasur (900000001 — me'yorda). Xodimlar: admin Nodira K. (900000007), superadmin Akmal S. (900000008).
 */
const NOW = Date.parse('2027-01-14T09:37:00Z');
/** 15.01.2027, 00:30 — 14-yanvar hali hisoblanmagan. */
const BEFORE_CALC = Date.parse('2027-01-14T19:30:00Z');
/** 15.01.2027, 01:10 — 14-yanvar hisoblangan (01:04). */
const AFTER_CALC = Date.parse('2027-01-14T20:10:00Z');

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context, page }) => {
  test.setTimeout(90_000);
  await installMockApi(context);
  resetMockFraud(NOW);
  resetMockNotifications(NOW);
  await page.clock.setFixedTime(NOW);
});

async function loginSeller(page: Page, phone: string) {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/affiliate$/);
}

async function loginStaff(page: Page, phone = '900000007') {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Ikkinchi foydalanuvchi — o'sha mock bazada (reset yo'q), berilgan soat bilan. */
async function secondPage(browser: Browser, at = NOW, viewport = { width: 1440, height: 1000 }) {
  const context = await browser.newContext({ viewport });
  await installMockApi(context, { reset: false });
  const page = await context.newPage();
  await page.clock.setFixedTime(at);
  return page;
}

/** Server javobi (`data`) — sahifa o'zi ishlatadigan sessiya bilan. */
async function api<T>(page: Page, path: string): Promise<{ status: number; body: T; message: unknown }> {
  return page.evaluate(async (url) => {
    const token = sessionStorage.getItem('elchi_access_token');
    const response = await fetch(url, { credentials: 'include', headers: token ? { authorization: `Bearer ${token}` } : {} });
    const json = (await response.json().catch(() => null)) as { data?: unknown; message?: unknown } | null;
    return {
      status: response.status,
      body: (json && typeof json === 'object' && 'data' in json ? json.data : json) as T,
      message: json && typeof json === 'object' ? json.message : null,
    };
  }, `/api/v1${path}`);
}

/** Mock holati: `missing` (404 «Cannot GET») | `slow` | `error` (500) | `empty`. */
async function scenario(context: BrowserContext, value: string) {
  await context.addCookies([{ name: 'mockSellerRating', value, url: test.info().project.use.baseURL }]);
}

async function noHorizontalScroll(page: Page) {
  const size = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(size.scroll).toBeLessThanOrEqual(size.client);
}

interface DayDto {
  date: string; leads: number; validRate: number | null; confirmRate: number | null; saleRate: number | null;
  level: string; lowReasons: string[]; sanction: string | null; rules: { validPercent: number; confirmPercent: number; salePercent: number };
}
interface RatingDto { latest: DayDto | null; days: DayDto[]; nextCalcAt: string; rules: { validPercent: number } }
interface AdminDto { date: string | null; computedAt: string | null; counts: Record<string, number>; items: (DayDto & { affiliateId: string; name: string; lowDays: number })[]; total: number }

const RATING = '/affiliate/quality/rating?days=30';
const pctText = (value: number | null) => (value === null ? '—' : `${String(value)}%`);
const ddmmyyyy = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
const hero = (page: Page) => page.getByTestId('rating-hero');
const effect = (page: Page) => page.getByTestId('rating-effect');

async function openRating(page: Page) {
  await page.goto('/affiliate/quality/rating');
  await expect(page.getByTestId('rating-page')).toBeVisible();
}

async function openAdmin(page: Page, query = '') {
  await page.goto(`/admin/sellers/rating${query}`);
  await expect(page.getByTestId('ratings-page')).toBeVisible();
}

test('TC1 ogohlantirish bor — reyting past, kartada sabab va «… gacha amal qiladi»', async ({ page }) => {
  await loginSeller(page, '930000107');
  // «Sifat va choralar» ichida «Reyting» tabi (karkas-E); h1 — bo'lim nomi.
  await page.goto('/affiliate/quality');
  await page.getByTestId('quality-tab-rating').click();
  await expect(page).toHaveURL(/\/affiliate\/quality\/rating$/);
  await expect(page.getByRole('heading', { name: 'Sifat va choralar', level: 1 })).toBeVisible();
  await expect(page.getByTestId('quality-tab-rating')).toHaveAttribute('aria-selected', 'true');

  const { body } = await api<RatingDto>(page, RATING);
  const latest = body.latest!;
  expect(latest).toMatchObject({ date: '2027-01-13', level: 'LOW', sanction: 'WARNING' });
  expect(latest.lowReasons).toContain('VALID');

  await expect(hero(page)).toHaveAttribute('data-state', 'lowWarning');
  await expect(page.getByTestId('rating-hero-title')).toHaveText('Reyting past — ogohlantirish');
  await expect(page.getByTestId('rating-hero-text')).toContainText(`Yaroqli lid ${pctText(latest.validRate)} (chegara 60%)`);
  await expect(page.getByTestId('rating-hero-text')).toContainText('Ogohlantirish 10.02.2027 gacha amal qiladi.');
  await expect(page.getByTestId('rating-date')).toContainText('Reyting kuni 13.01.2027');
  await expect(page.getByTestId('rating-date')).toContainText('Hisoblandi: 14.01.2027, 01:04');
  // Ko'rsatkichlar = server; chegaradan past — qizil.
  await expect(page.getByTestId('rating-kpi-leads')).toContainText(String(latest.leads));
  await expect(page.getByTestId('rating-kpi-valid')).toContainText(pctText(latest.validRate));
  await expect(page.getByTestId('rating-kpi-valid')).toHaveAttribute('data-low', 'true');
  await expect(page.getByTestId('rating-kpi-confirm')).toContainText(pctText(latest.confirmRate));
  await expect(page.getByTestId('rating-kpi-sale')).toContainText(pctText(latest.saleRate));
  await expect(page.getByTestId('rating-next')).toContainText('15.01.2027, 01:00');
  await expect(page.getByTestId('rating-live')).toContainText('Hozir (oxirgi 7 kun):');

  // Ta'sir kartasi: sabab (FE-21 qarori matni) va muddat — ogohlantirishdan 30 kun.
  const warning = effect(page).getByTestId('rating-effect-warning');
  await expect(warning).toContainText('Ogohlantirish · m5t8kd');
  await expect(warning.getByTestId('rating-effect-reason')).toHaveText('51 lid, yaroqli 55% (28 / 51) — chegara 60%');
  await expect(warning.getByTestId('rating-effect-term')).toHaveText('11.01.2027 dan · 10.02.2027 gacha amal qiladi');
  // «Tafsilot» — «Choralar» tabidagi chora oynasi.
  await warning.getByRole('link', { name: 'Tafsilot' }).click();
  await expect(page).toHaveURL(/\/affiliate\/quality\?measure=4$/);
  await expect(page.getByTestId('sq-measure-dialog')).toBeVisible();
  await expect(page.getByTestId('quality-tab-measures')).toHaveAttribute('aria-selected', 'true');
});

test('Holatlar: haq ushlanadi (Ilhom), me’yorda (Jasur), hali hisoblanmagan', async ({ page, context }) => {
  await loginSeller(page, '930000106');
  await openRating(page);
  const { body } = await api<RatingDto>(page, RATING);
  expect(body.latest).toMatchObject({ level: 'LOW' });
  expect(body.latest!.lowReasons).toContain('CONFIRM');
  await expect(hero(page)).toHaveAttribute('data-state', 'lowHold');
  await expect(page.getByTestId('rating-hero-title')).toHaveText('Reyting past — haq ushlab turiladi');
  await expect(page.getByTestId('rating-kpi-confirm')).toHaveAttribute('data-low', 'true');
  const hold = effect(page).getByTestId('rating-effect-hold');
  await expect(hold).toContainText('Haq ushlab turilmoqda: 1 ta lid');
  await expect(hold.getByTestId('rating-effect-reason')).toHaveText('Mijoz raqami sotuvchi profilidagi raqam bilan bir xil; haq tekshiruvgacha ushlanadi');
  await expect(hold.getByTestId('rating-effect-term')).toHaveText('13.02.2027 gacha ushlab turiladi');

  await page.context().clearCookies();
  await page.evaluate(() => { sessionStorage.clear(); localStorage.clear(); });
  await loginSeller(page, '900000001');
  await openRating(page);
  await expect(hero(page)).toHaveAttribute('data-state', 'ok');
  await expect(page.getByTestId('rating-hero-title')).toHaveText('Reytingingiz me’yorda');
  await expect(effect(page).getByTestId('rating-effect-none')).toContainText('Cheklov yo‘q');

  // Yangi sotuvchi — hali hisoblanmagan: keyingi hisob vaqti, tarix bo'sh.
  await scenario(context, 'empty');
  await page.reload();
  await expect(hero(page)).toHaveAttribute('data-state', 'notComputed');
  await expect(page.getByTestId('rating-hero-text')).toHaveText('Reyting har kuni 01:00 da oldingi kun uchun hisoblanadi. Keyingi hisob: 15.01.2027, 01:00.');
  await expect(page.getByTestId('rating-history')).toContainText('Tarix hali yo‘q');
  await expect(page.getByTestId('rating-kpi-leads')).toHaveCount(0);
});

test('TC2 reyting tarixi grafigi — 14 / 30 kun, jadval server bilan bir xil', async ({ page }) => {
  await loginSeller(page, '930000107');
  await openRating(page);
  const { body } = await api<RatingDto>(page, RATING);
  expect(body.days).toHaveLength(30);
  expect(body.days[0].date).toBe('2027-01-13');

  const history = page.getByTestId('rating-history');
  await expect(history.getByRole('heading', { name: 'Reyting tarixi' })).toBeVisible();
  const chart = page.getByTestId('rating-chart');
  await expect(chart).toHaveAttribute('data-days', '14');
  await expect(page.getByTestId('rating-chart-day')).toHaveCount(14);
  await expect(page.getByTestId('rating-legend')).toContainText('Yaroqli lidchegara 60%');
  await expect(page.getByTestId('rating-legend')).toContainText('Sotilishchegara 50%');
  await expect(chart.getByRole('img')).toHaveAttribute('aria-label', new RegExp(`13\\.01\\.2027: Yaroqli lid ${pctText(body.days[0].validRate)}`));

  // Jadval: yangisi tepada, har kun server qiymati; past ko'rsatkich — qizil.
  const rows = page.getByTestId('rating-table').locator('tbody tr');
  await expect(rows).toHaveCount(14);
  for (const day of body.days.slice(0, 3)) {
    const row = page.getByTestId(`rating-day-${day.date}`);
    await expect(row).toHaveAttribute('data-level', day.level);
    await expect(row).toContainText(ddmmyyyy(day.date));
    await expect(row).toContainText(pctText(day.validRate));
    await expect(row).toContainText(pctText(day.confirmRate));
  }
  const lowDay = body.days.find((day) => day.lowReasons.includes('VALID'))!;
  await expect(page.getByTestId(`rating-day-${lowDay.date}`).locator('[data-low]').first()).toHaveText(pctText(lowDay.validRate));
  // Ogohlantirishdan oldingi kun — ta'sirsiz, keyingisi — «Ogohlantirish».
  await expect(page.getByTestId('rating-day-2027-01-13').getByTestId('rating-sanction')).toHaveText('Ogohlantirish');
  await expect(page.getByTestId('rating-day-2027-01-10').getByTestId('rating-sanction')).toHaveText('Cheklov yo‘q');

  // Tooltip — kun, holat va chegaralar.
  await page.getByTestId('rating-chart-day').last().hover();
  await expect(page.getByRole('tooltip')).toContainText('13.01.2027 · Past');
  await expect(page.getByRole('tooltip')).toContainText(`Yaroqli lid: ${pctText(body.days[0].validRate)} (chegara 60%)`);

  await history.getByRole('radio', { name: '30 kun' }).click();
  await expect(chart).toHaveAttribute('data-days', '30');
  await expect(page.getByTestId('rating-chart-day')).toHaveCount(30);
  await expect(rows).toHaveCount(30);
  await expect(rows.last()).toHaveAttribute('data-testid', `rating-day-${body.days[29].date}`);

  // «Jadval» ko'rinishi — grafiksiz.
  await history.getByRole('radio', { name: 'Jadval' }).click();
  await expect(chart).toHaveCount(0);
  await expect(rows).toHaveCount(30);
});

test('TC3 360 px — sotuvchi va admin sahifalari, oyna sig‘adi', async ({ page, browser }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await loginSeller(page, '930000107');
  await openRating(page);
  await expect(page.getByTestId('rating-page')).toHaveAttribute('data-layout', 'phone');
  await expect(hero(page)).toHaveAttribute('data-state', 'lowWarning');
  await expect(page.getByTestId('rating-table')).toHaveCount(0);
  await expect(page.getByTestId('rating-day-list').locator('> li')).toHaveCount(7);
  await page.getByTestId('rating-day-more').click();
  await expect(page.getByTestId('rating-day-list').locator('> li')).toHaveCount(14);
  // Telefonda grafik — bitta ko'rsatkich (segment).
  await expect(page.getByRole('radiogroup', { name: 'Ko‘rsatkich' })).toBeVisible();
  await expect(effect(page).getByTestId('rating-effect-warning')).toBeVisible();
  await noHorizontalScroll(page);

  const admin = await secondPage(browser, NOW, { width: 360, height: 780 });
  await loginStaff(admin, '900000008');
  await openAdmin(admin);
  await expect(admin.getByTestId('ratings-page')).toHaveAttribute('data-layout', 'phone');
  await expect(admin.getByTestId('ratings-cards')).toBeVisible();
  await expect(admin.getByTestId('ratings-table')).toHaveCount(0);
  await noHorizontalScroll(admin);
  await admin.getByTestId('ratings-more').click();
  await expect(admin.getByTestId('ratings-cards').locator('> li')).toHaveCount(20);
  await noHorizontalScroll(admin);
  await admin.getByTestId('rating-limits-open').click();
  await expect(admin.getByTestId('rating-limits-dialog')).toBeVisible();
  await noHorizontalScroll(admin);
  await admin.context().close();
});

test('TC4 kunlik hisobdan keyin sotuvchi va admin raqami bir xil', async ({ page, browser }) => {
  setMockFraudNow(BEFORE_CALC);
  await page.clock.setFixedTime(BEFORE_CALC);
  await loginSeller(page, '930000107');
  await openRating(page);
  // 00:30 — 14-yanvar hali hisoblanmagan: oxirgi kun 13.01, keyingi hisob bugun 01:00.
  await expect(page.getByTestId('rating-date')).toContainText('Reyting kuni 13.01.2027');
  await expect(page.getByTestId('rating-next')).toContainText('15.01.2027, 01:00');

  const admin = await secondPage(browser, BEFORE_CALC);
  await loginStaff(admin, '900000007');
  await openAdmin(admin, '?kun=2027-01-14');
  await expect(admin.getByTestId('ratings-not-computed')).toContainText('14.01.2027 kuni reytingi hali hisoblanmagan.');

  // 01:10 — hisob tugagan (01:04): ikkala tomon ham 14.01.2027.
  setMockFraudNow(AFTER_CALC);
  await page.clock.setFixedTime(AFTER_CALC);
  await admin.clock.setFixedTime(AFTER_CALC);
  await page.reload();
  await expect(page.getByTestId('rating-date')).toContainText('Reyting kuni 14.01.2027');
  await expect(page.getByTestId('rating-date')).toContainText('Hisoblandi: 15.01.2027, 01:04');
  await openAdmin(admin, '?q=Diyor');
  await expect(admin.getByTestId('ratings-computed')).toContainText('Hisoblandi: 15.01.2027, 01:04');

  const seller = (await api<RatingDto>(page, RATING)).body.latest!;
  const rows = (await api<AdminDto>(admin, '/admin/seller-ratings?search=Diyor&page=1&limit=10')).body;
  expect(rows.date).toBe('2027-01-14');
  const row = rows.items.find((item) => item.affiliateId === 'U-0107')!;
  expect(row).toMatchObject({ date: seller.date, leads: seller.leads, validRate: seller.validRate, confirmRate: seller.confirmRate, saleRate: seller.saleRate, level: seller.level, sanction: seller.sanction });

  // Ekranda ham: sotuvchi ko'rsatkichlari = admin qatori.
  const line = admin.getByTestId('rating-row-U-0107');
  await expect(line).toHaveAttribute('data-level', seller.level);
  await expect(line.getByTestId('rating-cell-valid').locator('span').first()).toHaveText(pctText(seller.validRate));
  await expect(line.getByTestId('rating-cell-confirm').locator('span').first()).toHaveText(pctText(seller.confirmRate));
  await expect(line.getByTestId('rating-cell-sale').locator('span').first()).toHaveText(pctText(seller.saleRate));
  await expect(page.getByTestId('rating-kpi-valid')).toContainText(pctText(seller.validRate));
  await expect(page.getByTestId('rating-kpi-confirm')).toContainText(pctText(seller.confirmRate));
  await expect(page.getByTestId('rating-kpi-sale')).toContainText(pctText(seller.saleRate));
  await expect(page.getByTestId('rating-kpi-leads')).toContainText(String(seller.leads));
  await expect(line).toContainText(String(seller.leads));
  await admin.context().close();
});

test('Admin ro‘yxati: holat kartalari, ta’sir filtri, qidiruv, saralash, kun, sahifalash', async ({ page }) => {
  await loginStaff(page, '900000007');
  await page.goto('/admin/sellers');
  await page.getByTestId('sellers-tab-rating').click();
  await expect(page).toHaveURL(/\/admin\/sellers\/rating$/);
  await expect(page.getByRole('heading', { name: 'Sotuvchi sifat reytingi', level: 1 })).toBeVisible();
  await expect(page.getByTestId('sellers-tab-rating')).toHaveAttribute('aria-selected', 'true');

  const all = (await api<AdminDto>(page, '/admin/seller-ratings?page=1&limit=100')).body;
  expect(all.date).toBe('2027-01-13');
  const counts = page.getByTestId('ratings-counts');
  for (const key of ['ALL', 'OK', 'LOW', 'NOT_RATED']) await expect(counts.getByTestId(`ratings-count-${key}`)).toContainText(String(all.counts[key]));
  expect(all.counts.ALL).toBe(all.counts.OK + all.counts.LOW + all.counts.NOT_RATED);
  // Sukut saralash — avval pastlari.
  await expect(page.getByTestId('ratings-table').locator('tbody tr').first()).toHaveAttribute('data-level', 'LOW');
  await expect(page.getByTestId('ratings-table').locator('tbody tr')).toHaveCount(10);

  await counts.getByTestId('ratings-count-LOW').click();
  await expect(page).toHaveURL(/holat=LOW/);
  await expect(page.locator('#ratings-title')).toHaveText(`Past — ${String(all.counts.LOW)} ta sotuvchi`);
  for (const row of await page.getByTestId('ratings-table').locator('tbody tr').all()) await expect(row).toHaveAttribute('data-level', 'LOW');

  await page.getByLabel('Ta’sir:').selectOption('WARNING');
  await expect(page).toHaveURL(/tasir=WARNING/);
  await expect(page.getByTestId('rating-row-U-0107')).toBeVisible();
  await expect(page.getByTestId('rating-row-U-0107').getByTestId('rating-sanction')).toHaveText('Ogohlantirish');
  await expect(page.getByTestId('rating-row-U-0107')).toContainText('past: yaroqli');

  // Qidiruv va bo'sh natija.
  await page.getByTestId('ratings-search').fill('Mavjud emas');
  await expect(page.getByTestId('sellers-filter-empty')).toBeVisible();
  await page.getByTestId('sellers-filter-empty').getByRole('button', { name: 'Tozalash' }).click();
  await expect(page).not.toHaveURL(/tasir=/);

  // Saralash — sotilish %, pasti tepada (null oxirida).
  await counts.getByTestId('ratings-count-ALL').click();
  await page.getByRole('button', { name: 'Sotilish' }).click();
  await expect(page).toHaveURL(/saralash=saleRate/);
  const sorted = (await api<AdminDto>(page, '/admin/seller-ratings?sort=saleRate&page=1&limit=10')).body.items;
  await expect(page.getByTestId('ratings-table').locator('tbody tr').first()).toHaveAttribute('data-testid', `rating-row-${sorted[0].affiliateId}`);

  // Kun — 10.01.2027: hisoblangan kun, sonlar o'sha kunniki.
  await page.getByLabel('Kun:').selectOption('2027-01-10');
  await expect(page).toHaveURL(/kun=2027-01-10/);
  await expect(page.getByTestId('ratings-computed')).toContainText('Hisoblandi: 11.01.2027, 01:04');
  const day10 = (await api<AdminDto>(page, '/admin/seller-ratings?date=2027-01-10&page=1&limit=1')).body;
  await expect(counts.getByTestId('ratings-count-LOW')).toContainText(String(day10.counts.LOW));

  // Sahifalash — 2-sahifa.
  await page.getByLabel('Kun:').selectOption('');
  await page.getByRole('button', { name: '2-sahifa' }).click();
  await expect(page).toHaveURL(/sahifa=2/);
  await expect(page.getByTestId('ratings-table').locator('tbody tr').first()).toBeVisible();

  // Qator — sotuvchi kartasi.
  await page.getByTestId('ratings-table').locator('tbody tr').first().click();
  await expect(page).toHaveURL(/\/admin\/sellers\/U-\d+$/);
});

test('Chegaralar oynasi: admin ko‘radi; superadmin o‘zgartiradi — keyingi hisobdan, eski kunlar o‘zgarmaydi', async ({ page, browser }) => {
  await loginStaff(page, '900000007');
  await openAdmin(page);
  await page.getByTestId('rating-limits-open').click();
  const dialog = page.getByTestId('rating-limits-dialog');
  await expect(dialog.getByTestId('rating-limit-quality_min_valid_percent')).toContainText('60%');
  await expect(dialog.getByTestId('rating-limit-quality_min_confirm_percent')).toContainText('25%');
  await expect(dialog.getByTestId('rating-limit-quality_min_leads')).toContainText('50 lid');
  await expect(dialog.getByTestId('rating-limit-quality_window_days')).toContainText('7 kun');
  await expect(dialog.getByTestId('rating-limit-quality_min_sale_percent')).toContainText('yangi sozlama — server hali bermaydi');
  await expect(dialog.getByTestId('rating-limit-quality_min_sale_percent')).toContainText('50%');
  await expect(dialog.getByTestId('rating-limits-readonly')).toHaveText('Chegaralarni faqat superadmin o‘zgartiradi.');
  await expect(dialog.getByRole('textbox')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Yopish' }).last().click();

  const superadmin = await secondPage(browser);
  await loginStaff(superadmin, '900000008');
  await openAdmin(superadmin);
  await superadmin.getByTestId('rating-limits-open').click();
  const edit = superadmin.getByTestId('rating-limits-dialog');
  await edit.getByLabel('Yaroqli lid, kamida').fill('101');
  await expect(edit).toContainText('0 dan 100 gacha bo‘lsin');
  await edit.getByLabel('Yaroqli lid, kamida').fill('65');
  // Izoh majburiy (3–500).
  await expect(edit.getByRole('button', { name: 'Saqlash' })).toBeDisabled();
  await edit.getByLabel('Izoh').fill('Sotilish tushdi — chegara oshirildi');
  await edit.getByRole('button', { name: 'Saqlash' }).click();
  await expect(superadmin.getByText('Chegaralar saqlandi — reyting keyingi hisobdan shular bilan hisoblanadi')).toBeVisible();
  await expect(edit).toBeHidden();
  const fraud = (await api<{ key: string; value: number }[]>(superadmin, '/admin/settings/fraud')).body;
  expect(fraud.find((item) => item.key === 'quality_min_valid_percent')?.value).toBe(65);
  await expect(superadmin.getByTestId('ratings-foot')).toContainText('yaroqli 65%');

  // Ertangi hisob — yangi chegara; 13.01 kuni o'sha paytdagi 60% bilan qoladi.
  setMockFraudNow(AFTER_CALC);
  const seller = await secondPage(browser, AFTER_CALC);
  await loginSeller(seller, '930000107');
  const rating = (await api<RatingDto>(seller, RATING)).body;
  expect(rating.days[0]).toMatchObject({ date: '2027-01-14', rules: { validPercent: 65 } });
  expect(rating.days[1]).toMatchObject({ date: '2027-01-13', rules: { validPercent: 60 } });
  await openRating(seller);
  await expect(seller.getByTestId('rating-kpi-valid')).toContainText('chegara 65%');
  await expect(seller.getByTestId('rating-day-2027-01-13')).toContainText('60 / 25 / 50% · 50 lid');
  await superadmin.context().close();
  await seller.context().close();
});

test('Server reytingni bermaydi (404) — ochiq matn; ta’sir va jonli qator ishlaydi', async ({ page, context, browser }) => {
  await scenario(context, 'missing');
  await loginSeller(page, '930000107');
  await openRating(page);
  expect((await api<unknown>(page, RATING)).status).toBe(404);
  await expect(hero(page)).toHaveAttribute('data-state', 'missing');
  await expect(page.getByTestId('rating-hero-title')).toHaveText('Kunlik reytingni server hali bermaydi');
  await expect(page.getByTestId('rating-history-missing')).toHaveText('Reyting tarixini server hali bermaydi.');
  await expect(page.getByTestId('rating-next')).toHaveCount(0);
  await expect(page.getByTestId('rating-live')).toContainText('Hozir (oxirgi 7 kun):');
  await expect(effect(page).getByTestId('rating-effect-warning').getByTestId('rating-effect-term')).toHaveText('11.01.2027 dan · 10.02.2027 gacha amal qiladi');
  await expect(page.getByTestId('rating-rules')).toContainText('sotilish — yetkazilgan va qaytgan buyurtmalardan kamida 50%');
  await expect(page.locator('.ant-notification-notice, .ant-message-notice')).toHaveCount(0);

  const admin = await secondPage(browser);
  await scenario(admin.context(), 'missing');
  await loginStaff(admin, '900000007');
  await openAdmin(admin);
  await expect(admin.getByTestId('ratings-missing')).toContainText('Kunlik sifat reytingini server hali bermaydi.');
  await expect(admin.getByTestId('ratings-counts')).toHaveCount(0);
  await expect(admin.getByTestId('sellers-tab-rating')).toHaveAttribute('aria-selected', 'true');
  // Chegaralar — mavjud sozlama API dan.
  await admin.getByTestId('rating-limits-open').click();
  await expect(admin.getByTestId('rating-limit-quality_min_valid_percent')).toContainText('60%');
  await expect(admin.getByTestId('rating-limit-quality_min_sale_percent')).toContainText('—');
  await admin.context().close();
});

test('Xato (500) va qayta urinish', async ({ page, context }) => {
  await scenario(context, 'error');
  await loginSeller(page, '930000107');
  await page.goto('/affiliate/quality/rating');
  await expect(page.getByTestId('rating-hero-error')).toContainText('Reyting yuklanmadi.', { timeout: 15_000 });
  await context.clearCookies({ name: 'mockSellerRating' });
  await page.getByTestId('rating-hero-error').getByRole('button', { name: 'Qayta urinish' }).click();
  await expect(hero(page)).toHaveAttribute('data-state', 'lowWarning');
});

test('Rollar: boshqa rol — 403 sahifa va server 403; server tekshiruvi — 400', async ({ page, browser }) => {
  await loginSeller(page, '930000107');
  await page.goto('/admin/sellers/rating');
  await expect(page.getByText('Xato 403')).toBeVisible();
  expect((await api<unknown>(page, '/admin/seller-ratings')).status).toBe(403);
  // Sotuvchi so'rovi tekshiruvi.
  const days = await api<unknown>(page, '/affiliate/quality/rating?days=5');
  expect(days.status).toBe(400);
  expect(days.message).toEqual(['days must not be less than 7']);
  expect((await api<unknown>(page, '/affiliate/quality/rating?affiliateId=U-0106')).message).toEqual(['property affiliateId should not exist']);

  const admin = await secondPage(browser);
  await loginStaff(admin, '900000007');
  await admin.goto('/affiliate/quality/rating');
  await expect(admin.getByText('Xato 403')).toBeVisible();
  expect((await api<unknown>(admin, RATING)).status).toBe(403);
  const extra = await api<unknown>(admin, '/admin/seller-ratings?foo=1&limit=101&date=2099-01-01');
  expect(extra.status).toBe(400);
  expect(extra.message).toEqual(['property foo should not exist', 'date kelajakdagi kun bo‘lmasin', 'limit must not be greater than 100']);
  expect((await api<unknown>(admin, '/admin/seller-ratings?sort=name')).status).toBe(400);

  const finance = await secondPage(browser);
  await loginStaff(finance, '900000006');
  await finance.goto('/admin/sellers/rating');
  await expect(finance.getByText('Xato 403')).toBeVisible();
  await admin.context().close();
  await finance.context().close();
});
