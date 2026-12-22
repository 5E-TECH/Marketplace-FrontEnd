import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { resetMockNotifications } from '../../src/mocks/handlers/common';
import { decideMockFraud, resetMockFraud, setMockFraudNow } from '../../src/mocks/handlers/fraud';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-58 «Sifat reytingi» (SOT-8; sotuvchi-reyting №88, admin-sifat-reytingi №188 — taxtalar chizilmagan).
 * Mock = real BE-83: sotuvchi reytingi `GET /affiliate/quality` dagi `rating` / `ratingHistory` / `rules.salePercent`;
 * kunlik hisob Toshkent 00:40 da kechagi kun uchun (00:42 da yoziladi); past reyting — firibgarlik markazida QUALITY
 * hodisasi (`GET /admin/fraud/incidents?rule=QUALITY`). Barcha sotuvchilar ro'yxati — taklif `GET /admin/seller-ratings`
 * (real backendda 404 — `missing` holati). Ta'sir va jonli qator — BE-65/BE-66, manba FE-21 firibgarlik ombori.
 * Namuna vaqti — 14.01.2027, 14:37: oxirgi hisoblangan kun — 13.01.2027.
 * Sotuvchilar: Diyor S. (930000107 — yaroqli lid past, 11.01.2027 da ogohlantirilgan), Ilhom B. (930000106 — tasdiq
 * past, haqi ushlangan), Bekzod M. (930000105 — sotilish past, chegara yo'q), Jasur (900000001 — me'yorda), Kamola
 * (900102000 — lid kam), Firdavs (900104000 — 31.12–05.01 lid yo'q, tarixda bo'sh kunlar). Xodimlar: admin Nodira K.
 * (900000007), superadmin Akmal S. (900000008), moliya (900000006).
 */
const NOW = Date.parse('2027-01-14T09:37:00Z');
/** 15.01.2027, 00:30 — 14-yanvar hali hisoblanmagan. */
const BEFORE_CALC = Date.parse('2027-01-14T19:30:00Z');
/** 15.01.2027, 00:50 — 14-yanvar hisoblangan (00:40 da boshlanib, 00:42 da yozilgan). */
const AFTER_CALC = Date.parse('2027-01-14T19:50:00Z');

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

/** Mock holati: `missing` (admin ro'yxati 404) | `legacy` (eski backend) | `slow` | `error` (500) | `empty`. */
async function scenario(context: BrowserContext, value: string) {
  await context.addCookies([{ name: 'mockSellerRating', value, url: test.info().project.use.baseURL }]);
}

async function noHorizontalScroll(page: Page) {
  const size = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(size.scroll).toBeLessThanOrEqual(size.client);
}

interface RulesDto { windowDays: number; minLeads: number; validPercent: number; confirmPercent: number; salePercent: number | null }
interface DayDto {
  day: string; from: string; to: string; leads: number; validLeads: number; confirmed: number; delivered: number; refused: number;
  validRate: number | null; confirmRate: number | null; saleRate: number | null; quality: string; lowReasons: string[]; rules: RulesDto; computedAt: string;
}
interface QualityDto { rules: RulesDto; leads: number; rating: DayDto | null; ratingHistory: DayDto[] }
interface AdminDto { day: string | null; computedAt: string | null; counts: Record<string, number>; items: (DayDto & { affiliateId: string; name: string; lowDays: number; sanction: string | null; incidentId: string | null })[]; total: number }
interface IncidentDto { id: string; status: string; affiliateId: string | null; proposedAction: string | null; evidence: Record<string, unknown> | null }

const QUALITY = '/affiliate/quality';
const INCIDENTS = '/admin/fraud/incidents?page=1&limit=100&rule=QUALITY';
const pctText = (value: number | null) => (value === null ? '—' : `${String(value)}%`);
const ddmmyyyy = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
const hero = (page: Page) => page.getByTestId('rating-hero');
const effect = (page: Page) => page.getByTestId('rating-effect');
const ratingIncidents = (items: IncidentDto[]) => items.filter((item) => item.evidence?.source === 'AFFILIATE_DAILY_RATING');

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

  const { body } = await api<QualityDto>(page, QUALITY);
  const latest = body.rating!;
  expect(latest).toMatchObject({ day: '2027-01-13', quality: 'LOW', computedAt: '2027-01-13T19:42:00.000Z' });
  expect(latest.lowReasons).toEqual(['VALID']);
  // Sotilish chegarasi sozlanmagan (0) — `null`.
  expect(body.rules.salePercent).toBeNull();

  await expect(hero(page)).toHaveAttribute('data-state', 'lowWarning');
  await expect(page.getByTestId('rating-hero-title')).toHaveText('Reyting past — ogohlantirish');
  await expect(page.getByTestId('rating-hero-text')).toHaveText(
    `Yaroqli lid ${pctText(latest.validRate)} (chegara 60%) — chegaradan past. Ogohlantirish 10.02.2027 gacha amal qiladi. Sifat tiklanmasa, keyingi qadam — bloklash.`,
  );
  await expect(page.getByTestId('rating-date')).toContainText('Reyting kuni 13.01.2027');
  await expect(page.getByTestId('rating-date')).toContainText('Davr: 07.01.2027 – 13.01.2027');
  await expect(page.getByTestId('rating-date')).toContainText('Hisoblandi: 14.01.2027, 00:42');
  // Ko'rsatkichlar = server; chegaradan past — qizil; sotilish chegarasi yo'q.
  await expect(page.getByTestId('rating-kpi-leads')).toContainText(String(latest.leads));
  await expect(page.getByTestId('rating-kpi-valid')).toContainText(pctText(latest.validRate));
  await expect(page.getByTestId('rating-kpi-valid')).toHaveAttribute('data-low', 'true');
  await expect(page.getByTestId('rating-kpi-confirm')).toContainText(pctText(latest.confirmRate));
  await expect(page.getByTestId('rating-kpi-confirm')).not.toHaveAttribute('data-low', 'true');
  await expect(page.getByTestId('rating-kpi-sale')).toContainText(`${pctText(latest.saleRate)}chegara yo‘q`);
  await expect(page.getByTestId('rating-next')).toContainText('15.01.2027, 00:40');
  await expect(page.getByTestId('rating-live')).toContainText('Hozir (oxirgi 7 kun):');

  // Ta'sir kartasi: sabab (FE-21 qarori matni) va muddat — ogohlantirishdan 30 kun.
  const warning = effect(page).getByTestId('rating-effect-warning');
  await expect(warning).toContainText('Ogohlantirish · m5t8kd');
  await expect(warning.getByTestId('rating-effect-reason')).toHaveText('51 lid, yaroqli 55% (28 / 51) — chegara 60%');
  await expect(warning.getByTestId('rating-effect-term')).toHaveText('11.01.2027 dan · 10.02.2027 gacha amal qiladi');
  await expect(page.getByTestId('rating-rules')).toContainText('Har kuni 00:40 da (Toshkent vaqti) oldingi kun uchun: oxirgi 7 kun');
  await expect(page.getByTestId('rating-rules')).toContainText('sotilish foizi ko‘rsatiladi, chegarasi yo‘q');
  // «Tafsilot» — «Choralar» tabidagi chora oynasi.
  await warning.getByRole('link', { name: 'Tafsilot' }).click();
  await expect(page).toHaveURL(/\/affiliate\/quality\?measure=4$/);
  await expect(page.getByTestId('sq-measure-dialog')).toBeVisible();
  await expect(page.getByTestId('quality-tab-measures')).toHaveAttribute('aria-selected', 'true');
});

test('Holatlar: haq ushlanadi (Ilhom), me’yorda (Jasur), lid kam (Kamola), hali hisoblanmagan', async ({ page, context }) => {
  await loginSeller(page, '930000106');
  await openRating(page);
  const { body } = await api<QualityDto>(page, QUALITY);
  expect(body.rating).toMatchObject({ quality: 'LOW', lowReasons: ['CONFIRM'] });
  await expect(hero(page)).toHaveAttribute('data-state', 'lowHold');
  await expect(page.getByTestId('rating-hero-title')).toHaveText('Reyting past — haq ushlab turiladi');
  await expect(page.getByTestId('rating-kpi-confirm')).toHaveAttribute('data-low', 'true');
  const hold = effect(page).getByTestId('rating-effect-hold');
  await expect(hold).toContainText('Haq ushlab turilmoqda: 1 ta lid');
  await expect(hold.getByTestId('rating-effect-reason')).toHaveText('Mijoz raqami sotuvchi profilidagi raqam bilan bir xil; haq tekshiruvgacha ushlanadi');
  await expect(hold.getByTestId('rating-effect-term')).toHaveText('13.02.2027 gacha ushlab turiladi');

  const relogin = async (phone: string) => {
    await page.context().clearCookies();
    await page.evaluate(() => { sessionStorage.clear(); localStorage.clear(); });
    await loginSeller(page, phone);
    await openRating(page);
  };

  await relogin('900000001');
  await expect(hero(page)).toHaveAttribute('data-state', 'ok');
  await expect(page.getByTestId('rating-hero-title')).toHaveText('Reytingingiz me’yorda');
  await expect(effect(page).getByTestId('rating-effect-none')).toContainText('Cheklov yo‘q');

  // Lid kam — NOT_RATED: sababsiz, «kamida 50 ta lid».
  await relogin('900102000');
  const few = (await api<QualityDto>(page, QUALITY)).body.rating!;
  expect(few).toMatchObject({ quality: 'NOT_RATED', lowReasons: [] });
  expect(few.leads).toBeLessThan(50);
  await expect(hero(page)).toHaveAttribute('data-state', 'notRated');
  await expect(page.getByTestId('rating-hero-title')).toHaveText('Reyting hisoblanmadi — lid yetarli emas');
  await expect(page.getByTestId('rating-hero-text')).toHaveText(`Oxirgi 7 kunda ${String(few.leads)} ta lid. Reyting kamida 50 ta liddan boshlab hisoblanadi.`);

  // Yangi sotuvchi — hali hisoblanmagan: keyingi hisob vaqti, tarix bo'sh.
  await scenario(context, 'empty');
  await page.reload();
  expect((await api<QualityDto>(page, QUALITY)).body).toMatchObject({ rating: null, ratingHistory: [] });
  await expect(hero(page)).toHaveAttribute('data-state', 'notComputed');
  await expect(page.getByTestId('rating-hero-text')).toHaveText('Reyting har kuni 00:40 da oldingi kun uchun hisoblanadi — oxirgi 7 kunda lid yoki yakunlangan buyurtma bo‘lsa. Keyingi hisob: 15.01.2027, 00:40.');
  await expect(page.getByTestId('rating-history')).toContainText('Tarix hali yo‘q');
  await expect(page.getByTestId('rating-kpi-leads')).toHaveCount(0);
});

test('TC2 reyting tarixi grafigi — 14 / 30 kun, jadval server bilan bir xil; yozuvsiz kun — bo‘sh katak', async ({ page, browser }) => {
  await loginSeller(page, '930000107');
  await openRating(page);
  const { body } = await api<QualityDto>(page, QUALITY);
  expect(body.ratingHistory).toHaveLength(30);
  expect(body.ratingHistory[0].day).toBe('2027-01-13');

  const history = page.getByTestId('rating-history');
  await expect(history.getByRole('heading', { name: 'Reyting tarixi' })).toBeVisible();
  await expect(history).toContainText('har kuni 00:40 da hisoblanadi');
  const chart = page.getByTestId('rating-chart');
  await expect(chart).toHaveAttribute('data-days', '14');
  await expect(page.getByTestId('rating-chart-day')).toHaveCount(14);
  await expect(page.getByTestId('rating-legend')).toContainText('Yaroqli lidchegara 60%');
  await expect(page.getByTestId('rating-legend')).toContainText('Sotilishchegara yo‘q');
  await expect(chart.getByRole('img')).toHaveAttribute('aria-label', new RegExp(`13\\.01\\.2027: Yaroqli lid ${pctText(body.ratingHistory[0].validRate)}`));

  // Jadval: yangisi tepada, har kun server qiymati; past ko'rsatkich — qizil; kun yozuvida jazo yo'q — «Ta’sir» ustuni yo'q.
  const table = page.getByTestId('rating-table');
  const rows = table.locator('tbody tr');
  await expect(rows).toHaveCount(14);
  await expect(table.locator('thead')).not.toContainText('Ta’sir');
  for (const day of body.ratingHistory.slice(0, 3)) {
    const row = page.getByTestId(`rating-day-${day.day}`);
    await expect(row).toHaveAttribute('data-level', day.quality);
    await expect(row).toContainText(ddmmyyyy(day.day));
    await expect(row).toContainText(pctText(day.validRate));
    await expect(row).toContainText(pctText(day.confirmRate));
    await expect(row).toContainText('60% / 25% / — · 50 lid');
  }
  const lowDay = body.ratingHistory.find((day) => day.lowReasons.includes('VALID'))!;
  await expect(page.getByTestId(`rating-day-${lowDay.day}`).locator('[data-low]').first()).toHaveText(pctText(lowDay.validRate));

  // Tooltip — kun, holat va chegaralar.
  await page.getByTestId('rating-chart-day').last().hover();
  await expect(page.getByRole('tooltip')).toContainText('13.01.2027 · Past');
  await expect(page.getByRole('tooltip')).toContainText(`Yaroqli lid: ${pctText(body.ratingHistory[0].validRate)} (chegara 60%)`);

  await history.getByRole('radio', { name: '30 kun' }).click();
  await expect(chart).toHaveAttribute('data-days', '30');
  await expect(page.getByTestId('rating-chart-day')).toHaveCount(30);
  await expect(rows).toHaveCount(30);
  await expect(rows.last()).toHaveAttribute('data-testid', `rating-day-${body.ratingHistory[29].day}`);

  // «Jadval» ko'rinishi — grafiksiz.
  await history.getByRole('radio', { name: 'Jadval' }).click();
  await expect(chart).toHaveCount(0);
  await expect(rows).toHaveCount(30);

  // Firdavs: 31.12–05.01 davrida lid ham, natija ham yo'q — server yozuv bermaydi; grafikda bo'sh katak, jadvalda qator yo'q.
  const other = await secondPage(browser);
  await loginSeller(other, '900104000');
  await openRating(other);
  const gaps = (await api<QualityDto>(other, QUALITY)).body.ratingHistory.map((day) => day.day);
  expect(gaps).not.toContain('2027-01-03');
  expect(gaps).toContain('2027-01-06');
  expect(gaps).toContain('2026-12-30');
  await expect(other.getByTestId('rating-chart-day')).toHaveCount(14);
  const shown = gaps.filter((day) => day >= '2026-12-31');
  await expect(other.getByTestId('rating-table').locator('tbody tr')).toHaveCount(shown.length);
  await expect(other.getByTestId('rating-day-2027-01-03')).toHaveCount(0);
  await expect(other.getByTestId('rating-chart').getByRole('img')).toHaveAttribute('aria-label', /03\.01\.2027: yozuv yo‘q/);
  await other.getByTestId('rating-chart-day').nth(3).hover();
  await expect(other.getByRole('tooltip')).toContainText('03.01.2027yozuv yo‘q — lid ham, yakunlangan buyurtma ham bo‘lmagan');
  await other.context().close();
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
  await expect(admin.getByTestId('rating-incidents-cards')).toBeVisible();
  await noHorizontalScroll(admin);
  await admin.getByTestId('ratings-more').click();
  await expect(admin.getByTestId('ratings-cards').locator('> li')).toHaveCount(20);
  await noHorizontalScroll(admin);
  await admin.getByTestId('rating-limits-open').click();
  await expect(admin.getByTestId('rating-limits-dialog')).toBeVisible();
  await noHorizontalScroll(admin);
  await admin.context().close();

  // Real backend holati (ro'yxat 404): faqat hodisalar bo'limi — 360 px da ham sig'adi.
  const real = await secondPage(browser, NOW, { width: 360, height: 780 });
  await scenario(real.context(), 'missing');
  await loginStaff(real, '900000007');
  await openAdmin(real);
  await expect(real.getByTestId('ratings-missing')).toBeVisible();
  await expect(real.getByTestId('rating-incidents-cards').locator('> li').first()).toBeVisible();
  await noHorizontalScroll(real);
  await real.context().close();
});

test('TC4 kunlik hisobdan keyin sotuvchi va admin raqami bir xil', async ({ page, browser }) => {
  setMockFraudNow(BEFORE_CALC);
  await page.clock.setFixedTime(BEFORE_CALC);
  await loginSeller(page, '930000107');
  await openRating(page);
  // 00:30 — 14-yanvar hali hisoblanmagan: oxirgi kun 13.01, keyingi hisob bugun 00:40.
  await expect(page.getByTestId('rating-date')).toContainText('Reyting kuni 13.01.2027');
  await expect(page.getByTestId('rating-next')).toContainText('15.01.2027, 00:40');

  const admin = await secondPage(browser, BEFORE_CALC);
  await loginStaff(admin, '900000007');
  await openAdmin(admin, '?kun=2027-01-14');
  await expect(admin.getByTestId('ratings-not-computed')).toContainText('14.01.2027 kuni reytingi hali hisoblanmagan.');
  await expect(admin.getByTestId('ratings-not-computed')).toContainText('Keyingi hisob: 15.01.2027, 00:40.');

  // 00:50 — hisob tugagan (00:42): ikkala tomon ham 14.01.2027.
  setMockFraudNow(AFTER_CALC);
  await page.clock.setFixedTime(AFTER_CALC);
  await admin.clock.setFixedTime(AFTER_CALC);
  await page.reload();
  await expect(page.getByTestId('rating-date')).toContainText('Reyting kuni 14.01.2027');
  await expect(page.getByTestId('rating-date')).toContainText('Hisoblandi: 15.01.2027, 00:42');
  await expect(page.getByTestId('rating-next')).toContainText('16.01.2027, 00:40');
  await openAdmin(admin, '?q=Diyor');
  await expect(admin.getByTestId('ratings-computed')).toContainText('Hisoblandi: 15.01.2027, 00:42');

  const seller = (await api<QualityDto>(page, QUALITY)).body.rating!;
  expect(seller).toMatchObject({ day: '2027-01-14', quality: 'LOW' });
  // Taklif ro'yxati qatori — o'sha yozuv.
  const rows = (await api<AdminDto>(admin, '/admin/seller-ratings?search=Diyor&page=1&limit=10')).body;
  expect(rows.day).toBe('2027-01-14');
  const row = rows.items.find((item) => item.affiliateId === 'U-0107')!;
  expect(row).toMatchObject({ day: seller.day, leads: seller.leads, validRate: seller.validRate, confirmRate: seller.confirmRate, saleRate: seller.saleRate, quality: seller.quality, lowReasons: seller.lowReasons });
  // Real yo'l: hodisa dalili — o'sha kun yozuvi (ochiq hodisa oxirgi past kun bilan yangilanadi).
  const incident = ratingIncidents((await api<{ items: IncidentDto[] }>(admin, INCIDENTS)).body.items).find((item) => item.affiliateId === 'U-0107')!;
  expect(incident.evidence).toMatchObject({ day: seller.day, leads: seller.leads, validRate: seller.validRate, confirmRate: seller.confirmRate, saleRate: seller.saleRate, lowReasons: seller.lowReasons });
  expect(row.incidentId).toBe(incident.id);

  // Ekranda ham: sotuvchi ko'rsatkichlari = admin qatori = hodisa qatori.
  const line = admin.getByTestId('rating-row-U-0107');
  await expect(line).toHaveAttribute('data-level', seller.quality);
  await expect(line.getByTestId('rating-cell-valid').locator('span').first()).toHaveText(pctText(seller.validRate));
  await expect(line.getByTestId('rating-cell-confirm').locator('span').first()).toHaveText(pctText(seller.confirmRate));
  await expect(line.getByTestId('rating-cell-sale').locator('span').first()).toHaveText(pctText(seller.saleRate));
  await expect(line).toContainText(String(seller.leads));
  const inc = admin.getByTestId(`rating-incident-${incident.id}`);
  await expect(inc.getByTestId('rating-incident-day')).toHaveText('14.01.2027');
  await expect(inc.getByTestId('rating-incident-leads')).toHaveText(String(seller.leads));
  await expect(inc.getByTestId('rating-incident-valid')).toHaveText(pctText(seller.validRate));
  await expect(inc.getByTestId('rating-incident-confirm')).toHaveText(pctText(seller.confirmRate));
  await expect(page.getByTestId('rating-kpi-valid')).toContainText(pctText(seller.validRate));
  await expect(page.getByTestId('rating-kpi-confirm')).toContainText(pctText(seller.confirmRate));
  await expect(page.getByTestId('rating-kpi-sale')).toContainText(pctText(seller.saleRate));
  await expect(page.getByTestId('rating-kpi-leads')).toContainText(String(seller.leads));
  await admin.context().close();
});

test('Past reyting hodisalari (real yo‘l): ro‘yxat, «Ochish», admin qarori — davr ichida qayta ochilmaydi, keyin taklif — bloklash', async ({ page }) => {
  await loginStaff(page, '900000007');
  await openAdmin(page);
  const all = ratingIncidents((await api<{ items: IncidentDto[] }>(page, INCIDENTS)).body.items);
  const diyor = all.find((item) => item.affiliateId === 'U-0107')!;
  expect(diyor).toMatchObject({ status: 'OPEN', proposedAction: 'WARN' });
  expect(diyor.evidence).toMatchObject({ source: 'AFFILIATE_DAILY_RATING', day: '2027-01-13', lowReasons: ['VALID'] });

  const section = page.getByTestId('rating-incidents');
  await expect(section.getByRole('heading', { name: 'Past reyting — firibgarlik hodisalari' })).toBeVisible();
  await expect(section).toContainText(`Ochiq: ${String(all.filter((item) => item.status === 'OPEN').length)} · jami: ${String(all.length)}`);
  await expect(page.getByTestId('rating-incidents-table').locator('tbody tr')).toHaveCount(all.length);
  const row = page.getByTestId(`rating-incident-${diyor.id}`);
  await expect(row).toHaveAttribute('data-status', 'OPEN');
  await expect(row).toContainText('Diyor');
  await expect(row.getByTestId('rating-incident-status')).toHaveText('Ochiq');
  await expect(row).toContainText('taklif: ogohlantirish');
  await expect(row.getByTestId('rating-incident-valid').locator('[data-low]')).toHaveCount(1);
  await row.getByRole('link', { name: 'Ochish' }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/fraud/incidents/${diyor.id}$`));

  // Admin ogohlantirdi (FE-21 qarori): hodisa yopiladi; keyingi kunlik hisob shu davrda yangi hodisa ochmaydi.
  expect(decideMockFraud(diyor.id, 'WARN', 'Kunlik reyting past — ogohlantirildi')).toBe(201);
  setMockFraudNow(AFTER_CALC);
  await page.clock.setFixedTime(AFTER_CALC);
  await openAdmin(page);
  await expect(page.getByTestId(`rating-incident-${diyor.id}`)).toHaveAttribute('data-status', 'RESOLVED');
  await expect(page.getByTestId(`rating-incident-${diyor.id}`).getByTestId('rating-incident-status')).toHaveText('Hal qilingan');
  expect(ratingIncidents((await api<{ items: IncidentDto[] }>(page, INCIDENTS)).body.items).filter((item) => item.affiliateId === 'U-0107' && item.status === 'OPEN')).toHaveLength(0);

  // Davr qarordan keyin boshlangach (8 kun o'tib) hamon past — yangi hodisa, taklif — bloklash (avval ogohlantirilgan).
  const later = Date.parse('2027-01-23T09:37:00Z');
  setMockFraudNow(later);
  await page.clock.setFixedTime(later);
  await openAdmin(page);
  const reopened = ratingIncidents((await api<{ items: IncidentDto[] }>(page, INCIDENTS)).body.items).find((item) => item.affiliateId === 'U-0107' && item.status === 'OPEN')!;
  expect(reopened.proposedAction).toBe('BLOCK_AFFILIATE');
  await expect(page.getByTestId(`rating-incident-${reopened.id}`)).toContainText('taklif: bloklash');
});

test('Admin ro‘yxati (taklif): holat kartalari, ta’sir filtri, qidiruv, saralash, kun, sahifalash', async ({ page }) => {
  await loginStaff(page, '900000007');
  await page.goto('/admin/sellers');
  await page.getByTestId('sellers-tab-rating').click();
  await expect(page).toHaveURL(/\/admin\/sellers\/rating$/);
  await expect(page.getByRole('heading', { name: 'Sotuvchi sifat reytingi', level: 1 })).toBeVisible();
  await expect(page.getByTestId('sellers-tab-rating')).toHaveAttribute('aria-selected', 'true');

  const all = (await api<AdminDto>(page, '/admin/seller-ratings?page=1&limit=100')).body;
  expect(all.day).toBe('2027-01-13');
  const counts = page.getByTestId('ratings-counts');
  for (const key of ['ALL', 'OK', 'LOW', 'NOT_RATED']) await expect(counts.getByTestId(`ratings-count-${key}`)).toContainText(String(all.counts[key]));
  expect(all.counts.ALL).toBe(all.counts.OK + all.counts.LOW + all.counts.NOT_RATED);
  // Sukut saralash — avval pastlari.
  await expect(page.getByTestId('ratings-table').locator('tbody tr').first()).toHaveAttribute('data-level', 'LOW');
  await expect(page.getByTestId('ratings-table').locator('tbody tr')).toHaveCount(10);
  await expect(page.getByTestId('ratings-foot')).toContainText('Reyting har kuni 00:40 da oldingi kun uchun hisoblanadi');
  await expect(page.getByTestId('ratings-foot')).toContainText('sotilish chegarasiz');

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
  await expect(page.getByTestId('ratings-computed')).toContainText('Hisoblandi: 11.01.2027, 00:42');
  const day10 = (await api<AdminDto>(page, '/admin/seller-ratings?day=2027-01-10&page=1&limit=1')).body;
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

test('Chegaralar oynasi: admin ko‘radi; superadmin sotilish chegarasini qo‘yadi — keyingi hisobdan, eski kunlar o‘zgarmaydi', async ({ page, browser }) => {
  await loginStaff(page, '900000007');
  await openAdmin(page);
  await page.getByTestId('rating-limits-open').click();
  const dialog = page.getByTestId('rating-limits-dialog');
  await expect(dialog.getByTestId('rating-limit-quality_min_valid_percent')).toContainText('60%');
  await expect(dialog.getByTestId('rating-limit-quality_min_confirm_percent')).toContainText('25%');
  await expect(dialog.getByTestId('rating-limit-quality_min_sale_percent')).toContainText('Chegara yo‘q');
  await expect(dialog.getByTestId('rating-limit-quality_min_leads')).toContainText('50 lid');
  await expect(dialog.getByTestId('rating-limit-quality_window_days')).toContainText('7 kun');
  await expect(dialog.getByTestId('rating-limits-readonly')).toHaveText('Chegaralarni faqat superadmin o‘zgartiradi.');
  await expect(dialog.getByRole('textbox')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Yopish' }).last().click();

  const superadmin = await secondPage(browser);
  await loginStaff(superadmin, '900000008');
  await openAdmin(superadmin);
  await superadmin.getByTestId('rating-limits-open').click();
  const edit = superadmin.getByTestId('rating-limits-dialog');
  await edit.getByLabel('Sotilish, kamida').fill('101');
  await expect(edit).toContainText('0 dan 100 gacha bo‘lsin');
  await edit.getByLabel('Sotilish, kamida').fill('50');
  // Izoh majburiy (3–500).
  await expect(edit.getByRole('button', { name: 'Saqlash' })).toBeDisabled();
  await edit.getByLabel('Izoh').fill('Mijozlar olmayapti — sotilish chegarasi qo‘yildi');
  await edit.getByRole('button', { name: 'Saqlash' }).click();
  await expect(superadmin.getByText('Chegaralar saqlandi — reyting keyingi hisobdan shular bilan hisoblanadi')).toBeVisible();
  await expect(edit).toBeHidden();
  const fraud = (await api<{ key: string; value: number }[]>(superadmin, '/admin/settings/fraud')).body;
  expect(fraud.find((item) => item.key === 'quality_min_sale_percent')?.value).toBe(50);
  await expect(superadmin.getByTestId('ratings-foot')).toContainText('sotilish 50%');

  // Ertangi hisob — yangi chegara: Bekzodning sotilishi past (SALE); 13.01 kuni o'sha paytdagi «chegara yo‘q» bilan qoladi.
  setMockFraudNow(AFTER_CALC);
  const seller = await secondPage(browser, AFTER_CALC);
  await loginSeller(seller, '930000105');
  const rating = (await api<QualityDto>(seller, QUALITY)).body;
  expect(rating.rules.salePercent).toBe(50);
  expect(rating.ratingHistory[0]).toMatchObject({ day: '2027-01-14', quality: 'LOW', lowReasons: ['SALE'], rules: { salePercent: 50 } });
  expect(rating.ratingHistory[1]).toMatchObject({ day: '2027-01-13', quality: 'OK', lowReasons: [], rules: { salePercent: null } });
  await openRating(seller);
  await expect(hero(seller)).toHaveAttribute('data-state', 'low');
  await expect(seller.getByTestId('rating-hero-text')).toContainText(`Sotilish ${pctText(rating.ratingHistory[0].saleRate)} (chegara 50%) — chegaradan past.`);
  await expect(seller.getByTestId('rating-kpi-sale')).toContainText('chegara 50%');
  await expect(seller.getByTestId('rating-kpi-sale')).toHaveAttribute('data-low', 'true');
  await expect(seller.getByTestId('rating-day-2027-01-14')).toContainText('60% / 25% / 50% · 50 lid');
  await expect(seller.getByTestId('rating-day-2027-01-13')).toContainText('60% / 25% / — · 50 lid');
  await expect(seller.getByTestId('rating-rules')).toContainText('sotilish — yetkazilgan va rad etilgan buyurtmalardan kamida 50%');

  // Admin: Bekzod uchun yangi past reyting hodisasi (taklif — ogohlantirish).
  await superadmin.clock.setFixedTime(AFTER_CALC);
  await openAdmin(superadmin);
  const bekzod = ratingIncidents((await api<{ items: IncidentDto[] }>(superadmin, INCIDENTS)).body.items).find((item) => item.affiliateId === 'U-0105')!;
  expect(bekzod).toMatchObject({ status: 'OPEN', proposedAction: 'WARN' });
  expect(bekzod.evidence).toMatchObject({ day: '2027-01-14', lowReasons: ['SALE'], thresholds: { salePercent: 50 } });
  await expect(superadmin.getByTestId(`rating-incident-${bekzod.id}`).getByTestId('rating-incident-sale').locator('[data-low]')).toHaveCount(1);
  await superadmin.context().close();
  await seller.context().close();
});

test('Real backend holati: admin ro‘yxati 404 — ochiq matn, hodisalar ishlaydi; eski backend — reyting «server hali bermaydi»', async ({ page, context, browser }) => {
  await scenario(context, 'missing');
  await loginStaff(page, '900000007');
  await openAdmin(page);
  expect((await api<unknown>(page, '/admin/seller-ratings?page=1&limit=10')).status).toBe(404);
  await expect(page.getByTestId('ratings-missing')).toContainText('Barcha sotuvchilarning kunlik reytingi ro‘yxatini server hali bermaydi.');
  await expect(page.getByTestId('ratings-missing')).toContainText('Past reyting bo‘yicha hodisalar — quyida.');
  await expect(page.locator('#ratings-title')).toHaveText('Barcha sotuvchilar reytingi');
  await expect(page.getByTestId('ratings-counts')).toHaveCount(0);
  await expect(page.getByTestId('ratings-computed')).toHaveCount(0);
  await expect(page.getByTestId('sellers-tab-rating')).toHaveAttribute('aria-selected', 'true');
  // Hodisalar — real yo'l, ishlaydi.
  await expect(page.getByTestId('rating-incidents-table').locator('tbody tr').first()).toBeVisible();
  // Chegaralar — mavjud sozlama API dan.
  await page.getByTestId('rating-limits-open').click();
  await expect(page.getByTestId('rating-limit-quality_min_valid_percent')).toContainText('60%');
  await expect(page.getByTestId('rating-limit-quality_min_sale_percent')).toContainText('Chegara yo‘q');
  await expect(page.locator('.ant-notification-notice, .ant-message-notice')).toHaveCount(0);

  // Eski backend (BE-83 dan oldin): `GET /affiliate/quality` da reyting maydonlari yo'q.
  const seller = await secondPage(browser);
  await scenario(seller.context(), 'legacy');
  await loginSeller(seller, '930000107');
  await openRating(seller);
  const legacy = (await api<Record<string, unknown>>(seller, QUALITY)).body;
  expect('rating' in legacy).toBe(false);
  await expect(hero(seller)).toHaveAttribute('data-state', 'missing');
  await expect(seller.getByTestId('rating-hero-title')).toHaveText('Kunlik reytingni server hali bermaydi');
  await expect(seller.getByTestId('rating-history-missing')).toHaveText('Reyting tarixini server hali bermaydi.');
  await expect(seller.getByTestId('rating-next')).toHaveCount(0);
  await expect(seller.getByTestId('rating-live')).toContainText('Hozir (oxirgi 7 kun):');
  await expect(effect(seller).getByTestId('rating-effect-warning').getByTestId('rating-effect-term')).toHaveText('11.01.2027 dan · 10.02.2027 gacha amal qiladi');
  await expect(seller.locator('.ant-notification-notice, .ant-message-notice')).toHaveCount(0);
  await seller.context().close();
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

test('Rollar: boshqa rol — 403 sahifa va server 403; sotuvchi ID si tokendan; taklif so‘rovi tekshiruvi — 400', async ({ page, browser }) => {
  await loginSeller(page, '930000107');
  await page.goto('/admin/sellers/rating');
  await expect(page.getByText('Xato 403')).toBeVisible();
  expect((await api<unknown>(page, '/admin/seller-ratings')).status).toBe(403);
  expect((await api<unknown>(page, INCIDENTS)).status).toBe(403);
  // Query DTO yo'q — boshqa sotuvchini so'rab bo'lmaydi: javob o'ziniki.
  const own = (await api<QualityDto>(page, QUALITY)).body.rating!;
  const other = await api<QualityDto>(page, `${QUALITY}?affiliateId=U-0106`);
  expect(other.status).toBe(200);
  expect(other.body.rating).toEqual(own);

  const admin = await secondPage(browser);
  await loginStaff(admin, '900000007');
  await admin.goto('/affiliate/quality/rating');
  await expect(admin.getByText('Xato 403')).toBeVisible();
  expect((await api<unknown>(admin, QUALITY)).status).toBe(403);
  const extra = await api<unknown>(admin, '/admin/seller-ratings?foo=1&limit=101&day=2099-01-01');
  expect(extra.status).toBe(400);
  expect(extra.message).toEqual(['property foo should not exist', 'day kelajakdagi kun bo‘lmasin', 'limit must not be greater than 100']);
  expect((await api<unknown>(admin, '/admin/seller-ratings?sort=name')).status).toBe(400);
  expect((await api<unknown>(admin, '/admin/seller-ratings?level=LOW')).message).toEqual(['property level should not exist']);

  const finance = await secondPage(browser);
  await loginStaff(finance, '900000006');
  await finance.goto('/admin/sellers/rating');
  await expect(finance.getByText('Xato 403')).toBeVisible();
  expect((await api<unknown>(finance, '/admin/seller-ratings')).status).toBe(403);
  await admin.context().close();
  await finance.context().close();
});
