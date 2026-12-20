import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { fixClock } from './support/clock';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-42 «Moliya: «Hisoblar», «Elchi bilan hisob-kitob» va buyurtma pul izi» — kartadagi TC1–TC6 va qabul mezonlari
 * (raqamlar API bilan bir xil, taxtadagi holatlar, MOL-1 qoldiq = yozuvlar yig'indisi, MOL-2 dublikat yo'q).
 * Mock — backend BE-62 (b0e9ab7) aynan: `GET /admin/finance/accounts`, `…/accounts/{type}/{ownerId|-}/entries`,
 * `…/elchi-account`, `…/elchi-account/parcels`; pul izi va eksportlar — taklif (docs/api-taklif/fe-42-moliya-hisoblar.md).
 * Ssenariy cookie `mockAccountsScenario`: diff | pilot | late | missing (taklif yo'llari 404) | error | slow.
 */
fixClock(Date.parse('2026-12-16T14:37:00+05:00'));
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  await installMockApi(context);
});

const FINANCE = '900000006';
const ADMIN = '900000007';
const SUPERADMIN = '900000008';
const API = '/api/v1/admin/finance';

async function scenario(context: BrowserContext, cookies: Record<string, string>) {
  await context.addCookies(Object.entries(cookies).map(([name, value]) => ({ name, value, url: test.info().project.use.baseURL })));
}

async function signIn(page: Page, phone = FINANCE) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

interface Body<T> { statusCode?: number; message?: unknown; errorCode?: string; details?: unknown; data?: T }

/** Sessiya cookie'si bilan API (brauzer orqali — mock ushlaydi). */
async function api<T = unknown>(page: Page, path: string): Promise<{ status: number; body: Body<T> }> {
  const result = await page.evaluate(async (url) => {
    const response = await fetch(url);
    return { status: response.status, body: (await response.json()) as unknown };
  }, path);
  return { status: result.status, body: result.body as Body<T> };
}

/** «1 316 000», «−84 000», «+4 000» → son. */
const num = (text: string) => Number(text.replace(/[\s\u00a0]/g, '').replace('−', '-').replace('+', '').replace(/so‘m$/, ''));
/** Son → ekrandagi ko'rinish («−65 000»). */
const shown = (value: number) => `${value < 0 ? '−' : ''}${Math.abs(value).toLocaleString('ru-RU').replace(/\s/g, ' ')}`;

async function cellNumbers(row: Locator): Promise<number[]> {
  const cells = await row.getByRole('cell').allInnerTexts();
  return cells.map((text) => text.split('\n')[0]).filter((text) => /^[−+]?[\d\s\u00a0]+$/.test(text.trim())).map(num);
}

const typeRow = (page: Page, type: string) => page.getByTestId(`fac-type-${type}`);
const accountRow = (page: Page, name: string) => page.getByTestId('fac-account-row').filter({ hasText: name });

async function noHorizontalScroll(page: Page) {
  const [scroll, width] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(scroll).toBeLessThanOrEqual(width);
}

async function findOrder(page: Page, number: string) {
  await page.getByLabel('Buyurtma raqami').fill(number);
  await page.getByRole('button', { name: 'Topish' }).click();
  await expect(page.getByRole('heading', { name: new RegExp(`^${number} ·`) })).toBeVisible();
}

interface TypeTotal { type: string; accountCount: number; hold: number; available: number; nightlyDiff: number | null }
interface Owner { accountId: string | null; type: string; ownerId: string | null; hold: number; available: number; reversed: number }
interface Overview {
  types: TypeTotal[];
  totals: { hold: number; available: number; zeroSum: boolean };
  check: { ok: boolean; accountDiffCount: number; accountDiffs: Array<{ type: string; diff: number }> } | null;
  owners: { items: Owner[]; total: number } | null;
}
interface Verification { entries: number; holdSum: number; availableSum: number; reversedSum: number; entriesSum: number; ok: boolean }
interface Entry { orderNumber: string | null; state: string; amount: number; lineKind: string; reversesEntryId: string | null }
interface EntriesPage { account: Owner; verification: Verification; items: Entry[]; total: number }

test('TC1: kechki tekshiruvda farq ≠ 0 — qizil banner, sarlavha, belgi va hisob turi qatori; yozuvlarda kesh farqi', async ({ page, context }) => {
  await scenario(context, { mockAccountsScenario: 'diff' });
  await signIn(page);
  await page.goto('/finance/accounts');

  const banner = page.getByTestId('fac-diff-banner');
  await expect(banner).toHaveAttribute('role', 'alert');
  await expect(banner).toContainText('Kechki tekshiruvda farq: Qo‘ng‘iroq markazi — qoldiq yozuvlar yig‘indisidan 12 000 so‘m ko‘p.');
  await expect(banner).toContainText('Texnik jamoaga ogohlantirish ketdi.');
  await expect(banner).toHaveCSS('background-color', 'rgb(253, 232, 234)');
  await expect(page.getByRole('heading', { name: 'Bitta hisob qoldig‘i yozuvlar yig‘indisiga teng emas' })).toHaveCSS('color', 'rgb(190, 42, 59)');
  await expect(page.getByTestId('fac-check-badge')).toHaveText(/Kechki tekshiruv: 1 hisobda farq/);

  const callCenter = typeRow(page, 'CALL_CENTER');
  await expect(callCenter).toHaveAttribute('data-tone', 'danger');
  await expect(callCenter).toContainText('qoldiq yozuvlardan farq qiladi');
  await expect(callCenter).toContainText('2 028 000');
  await expect(callCenter).toContainText('yozuvlar: 2 016 000');
  await expect(callCenter).toContainText('+12 000');
  for (const type of ['AFFILIATE', 'WHOLESALER', 'ELCHI', 'TAX', 'PLATFORM_SERVICE']) await expect(typeRow(page, type)).not.toHaveAttribute('data-tone', 'danger');

  // Backend: `check.accountDiffs` — qo'ng'iroq markazi hisobi, |kesh − yozuvlar| = 12 000.
  const overview = await api<Overview>(page, `${API}/accounts`);
  expect(overview.body.data?.check?.accountDiffs).toEqual([expect.objectContaining({ type: 'CALL_CENTER', diff: 12_000 })]);

  // «Yozuvlarni ochish» — farqli hisobning yozuvlari: yig'indi 2 244 000, keshdagi qoldiq boshqa (qizil).
  await banner.getByRole('button', { name: 'Yozuvlarni ochish' }).click();
  const panel = page.getByTestId('fac-entries-panel');
  await expect(panel.getByRole('heading', { name: 'Qo‘ng‘iroq markazi — yozuvlar' })).toBeVisible();
  const formula = panel.getByTestId('fac-entries-formula');
  await expect(formula).toHaveAttribute('data-ok', 'false');
  await expect(formula).toContainText('2 244 000 so‘m');
  await expect(formula).toContainText('mavjud 2 028 000');

  // Farq yo'q — banner yo'q, «farq 0 so‘m».
  await context.clearCookies({ name: 'mockAccountsScenario' });
  await page.goto('/finance/accounts');
  await expect(page.getByTestId('fac-check-badge')).toHaveText(/Kechki tekshiruv: farq 0 so‘m/);
  await expect(page.getByTestId('fac-diff-banner')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Har hisob qoldig‘i yozuvlar yig‘indisiga teng' })).toBeVisible();
  await expect(typeRow(page, 'CALL_CENTER')).not.toHaveAttribute('data-tone', 'danger');
});

test('TC2: hisob bosildi — yozuvlar buyurtma raqami bilan; «Barcha yozuvlar» paneli holat bo‘yicha', async ({ page }) => {
  await signIn(page);
  await page.goto('/finance/accounts');
  // Standart — manfiy mavjudli hisob (Davron E.) tanlangan.
  await expect(page.getByTestId('fac-account-card')).toContainText('Davron E.');

  await accountRow(page, 'Kamola N.').click();
  await expect(page).toHaveURL(/hisob=AFFILIATE(%3A|:)U-0102/);
  const card = page.getByTestId('fac-account-card');
  await expect(card).toContainText('Kamola N.');
  const entries = card.getByTestId('fac-entry');
  await expect(entries.first()).toContainText('L-1163 — yetkazildi');
  await expect(entries.first()).toContainText('+65 000');
  await expect(entries.first()).toContainText('Ushlab turilgan');
  await expect(entries).toHaveCount(8);
  const titles = await entries.allInnerTexts();
  for (const title of titles) expect(title).toMatch(/L-\d+ — |Pul yechish/);

  // Backend yozuvlari bilan bir xil: oxirgi 8 tasi, yangisi birinchi.
  const served = await api<EntriesPage>(page, `${API}/accounts/AFFILIATE/U-0102/entries?page=1&limit=8`);
  expect(served.status).toBe(200);
  served.body.data?.items.forEach((item, index) => {
    if (item.orderNumber) expect(titles[index]).toContain(item.orderNumber);
  });

  await card.getByTestId('fac-all-entries').click();
  const panel = page.getByTestId('fac-entries-panel');
  await expect(panel.getByRole('heading', { name: 'Kamola N. — yozuvlar' })).toBeVisible();
  const tabs = panel.getByRole('tablist');
  await expect(tabs.getByRole('tab', { name: /Hammasi/ })).toContainText(String(served.body.data?.verification.entries));
  const labels = { HOLD: /Ushlab turilgan/, AVAILABLE: /Mavjud/, REVERSED: /Teskari/ } as const;
  for (const state of ['HOLD', 'AVAILABLE', 'REVERSED'] as const) {
    const count = await api<EntriesPage>(page, `${API}/accounts/AFFILIATE/U-0102/entries?state=${state}&page=1&limit=1`);
    await expect(tabs.getByRole('tab', { name: labels[state] })).toContainText(String(count.body.data?.total));
  }
  await tabs.getByRole('tab', { name: /Ushlab turilgan/ }).click();
  const held = panel.getByTestId('fac-entries-list-HOLD').getByTestId('fac-entry');
  await expect(held.first()).toContainText('L-1163');
  for (const view of await held.evaluateAll((items) => items.map((item) => item.getAttribute('data-view')))) expect(view).toBe('HOLD');
  for (const text of await held.allInnerTexts()) expect(text).toMatch(/^L-\d+ — /);
});

test('yuklanish: boshqa hisob yoki tab tanlanganda eski yozuvlar yangi sarlavha ostida chiqmaydi', async ({ page, context }) => {
  await signIn(page);
  await page.goto('/finance/accounts');
  const card = page.getByTestId('fac-account-card');
  await expect(card).toContainText('Davron E.');
  await expect(card.getByTestId('fac-entry').first()).toBeVisible();
  await expect(accountRow(page, 'Kamola N.')).toBeVisible();

  // Javob kelmaydi (slow) — Kamola kartasida Davron yozuvlari emas, yuklanish holati.
  await scenario(context, { mockAccountsScenario: 'slow' });
  await accountRow(page, 'Kamola N.').click();
  await expect(card.getByRole('status', { name: 'Yozuvlar yuklanmoqda…' })).toBeVisible();
  await expect(card.getByTestId('fac-entry')).toHaveCount(0);
  await expect(card).not.toContainText('Davron E.');

  // Panel: «Ushlab turilgan» yuklangach «Mavjud» tabi — HOLD qatorlari «Mavjud» ostida qolmaydi.
  await scenario(context, { mockAccountsScenario: 'none' });
  await page.reload();
  await expect(card).toContainText('Kamola N.');
  await card.getByTestId('fac-all-entries').click();
  const panel = page.getByTestId('fac-entries-panel');
  const tabs = panel.getByRole('tablist');
  await tabs.getByRole('tab', { name: /Ushlab turilgan/ }).click();
  await expect(panel.getByTestId('fac-entries-list-HOLD').getByTestId('fac-entry').first()).toBeVisible();
  await scenario(context, { mockAccountsScenario: 'slow' });
  await tabs.getByRole('tab', { name: /Mavjud/ }).click();
  await expect(panel.getByRole('status', { name: 'Yozuvlar yuklanmoqda…' })).toBeVisible();
  await expect(panel.getByTestId('fac-entry')).toHaveCount(0);
  await expect(panel.getByTestId('fac-entries-list-HOLD')).toHaveCount(0);
});

test.describe('TC3 — telefon (360)', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('TC3: 360 px — Hisoblar, hisob sahifasi, Pul izi va Elchi hisob-kitobi gorizontal aylantirishsiz ishlaydi', async ({ page }) => {
    await signIn(page);
    await page.goto('/finance/accounts');
    await expect(page.getByTestId('fac-summary')).toBeVisible();
    await expect(page.getByTestId('fac-type-AFFILIATE')).toContainText('8 752 500');
    await noHorizontalScroll(page);

    await accountRow(page, 'Davron E.').click();
    await expect(page).toHaveURL(/hisob=/);
    await expect(page.getByTestId('fac-account-available')).toContainText('−65 000');
    await expect(page.getByTestId('fac-entry').first()).toContainText(/L-\d+ — /);
    await noHorizontalScroll(page);
    await page.goBack();
    await expect(page.getByTestId('fac-summary')).toBeVisible();
    await page.getByTestId('fac-actions').click();
    await expect(page.getByTestId('fac-actions-sheet')).toBeVisible();
    await page.keyboard.press('Escape');

    await page.goto('/finance/accounts?bolim=izi&buyurtma=L-1071');
    await expect(page.getByTestId('fac-trail-row')).toHaveCount(5);
    await noHorizontalScroll(page);

    await page.goto('/finance/elchi-account');
    await expect(page.getByTestId('fac-elchi-parcel').first()).toBeVisible();
    await expect(page.getByTestId('fac-elchi-history-row').first()).toBeVisible();
    await noHorizontalScroll(page);
    await expect(page.getByTestId('fac-elchi-parcel')).toHaveCount(10);
    await expect(page.getByText('10 / 19 ta posilka ko‘rsatildi')).toBeVisible();
    await page.getByTestId('fac-elchi-more').click();
    await expect(page.getByTestId('fac-elchi-parcel')).toHaveCount(19);
    await expect(page.getByTestId('fac-elchi-more')).toHaveCount(0);
    await noHorizontalScroll(page);
  });
});

test('TC4: yetkazilgan buyurtma — taqsimot «Ushlab turilgan»; Elchi o‘tkazgach — «Mavjud»', async ({ page }) => {
  await signIn(page);
  await page.goto('/finance/accounts?bolim=izi');

  // Bugun yetkazilgan, Elchi hali o'tkazmagan.
  await findOrder(page, 'L-1183');
  const rows = page.getByTestId('fac-trail-row');
  await expect(rows).toHaveCount(5);
  for (const view of await rows.evaluateAll((items) => items.map((item) => item.getAttribute('data-view')))) expect(view).toBe('HOLD');
  await expect(page.getByTestId('fac-trail-badge')).toHaveText(/5 \/ 5 ushlab turilgan/);
  await expect(page.getByTestId('fac-trail-cash')).toContainText('kutilmoqda');
  await expect(page.getByTestId('fac-trail-events')).toContainText('5 yozuv «Ushlab turilgan» holatda yozildi.');

  // Elchi o'tkazgan: o'sha 5 yozuv «Mavjud», hodisalarda — avval «Ushlab turilgan», keyin «Mavjud»ga o'tdi.
  await findOrder(page, 'L-1071');
  await expect(rows).toHaveCount(5);
  for (const view of await rows.evaluateAll((items) => items.map((item) => item.getAttribute('data-view')))) expect(view).toBe('AVAILABLE');
  await expect(page.getByTestId('fac-trail-badge')).toHaveText(/5 \/ 5 mavjud/);
  const events = page.getByTestId('fac-trail-events');
  await expect(events).toContainText('5 yozuv «Ushlab turilgan» holatda yozildi.');
  await expect(events).toContainText('Elchi pulni o‘tkazdi — 252 000 so‘m');
  await expect(events).toContainText('5 yozuv «Mavjud»ga o‘tdi.');
  const amounts = (await rows.evaluateAll((items) => items.map((item) => item.querySelectorAll('td')[1]?.textContent ?? ''))).map(num);
  expect(amounts).toEqual([140_000, 65_000, 12_000, 10_000, 35_000]);
  expect(amounts.reduce((total, value) => total + value, 0)).toBe(262_000);
  await expect(page.getByTestId('fac-trail-remittance')).toContainText('252 000 so‘m');

  // Hisob yozuvlarida ham (backend BE-62, aniq qidiruv): L-1183 sotuvchi yozuvi — HOLD, L-1071 — AVAILABLE.
  const fresh = await api<EntriesPage>(page, `${API}/accounts/AFFILIATE/U-0001/entries?search=L-1183&page=1&limit=20`);
  expect(fresh.body.data?.items.map((item) => item.state)).toEqual(['HOLD']);
  const remitted = await api<EntriesPage>(page, `${API}/accounts/AFFILIATE/U-0001/entries?search=L-1071&page=1&limit=20`);
  expect(remitted.body.data?.items.map((item) => item.state)).toEqual(['AVAILABLE']);
});

test('TC5: qaytarilgan buyurtma — teskari yozuvlar, sotuvchi balansi manfiy (MOL-4)', async ({ page }) => {
  await signIn(page);
  await page.goto('/finance/accounts?bolim=izi&buyurtma=L-912');
  await expect(page.getByRole('heading', { name: /^L-912 ·/ })).toBeVisible();

  const rows = page.getByTestId('fac-trail-row');
  await expect(rows).toHaveCount(10);
  const views = await rows.evaluateAll((items) => items.map((item) => item.getAttribute('data-view')));
  expect(views.filter((view) => view === 'REVERSED')).toHaveLength(5);
  expect(views.filter((view) => view === 'AVAILABLE')).toHaveLength(5);
  const mirrors = rows.filter({ has: page.getByText('Teskari yozildi') });
  await expect(mirrors).toHaveCount(5);
  for (const tone of await mirrors.evaluateAll((items) => items.map((item) => item.getAttribute('data-tone')))) expect(tone).toBe('danger');
  const amounts = (await rows.evaluateAll((items) => items.map((item) => item.querySelectorAll('td')[1]?.textContent ?? ''))).map(num);
  expect(amounts.reduce((total, value) => total + value, 0)).toBe(0);
  await expect(page.getByTestId('fac-trail-badge')).toHaveText(/5 teskari/);
  await expect(page.getByText('asl va teskari yozuvlar yig‘indisi = 0')).toBeVisible();

  const negative = page.getByTestId('fac-trail-negative');
  await expect(negative).toContainText('Davron E. balansi manfiy: −65 000 so‘m');
  await negative.getByRole('button', { name: 'Hisobni ochish' }).click();
  const card = page.getByTestId('fac-account-card');
  await expect(card).toContainText('Davron E.');
  await expect(card.getByTestId('fac-account-available')).toContainText('−65 000');
  await expect(card.getByTestId('fac-account-negative')).toContainText('Mijoz L-912 ni qaytardi, haq teskari yozildi.');
  await expect(card.getByTestId('fac-entry').first()).toContainText('L-912 — mijoz qaytardi');
  await expect(card.getByTestId('fac-entry').first()).toContainText('Teskari yozildi');

  // Backend semantikasi: asl yozuv va ko'zgusi — ikkalasi REVERSED, juftlik yig'indisi 0; hisob `reversed` = −Σ ko'zgu.
  const served = await api<EntriesPage>(page, `${API}/accounts/AFFILIATE/U-0103/entries?search=L-912&page=1&limit=20`);
  const pair = served.body.data?.items ?? [];
  expect(pair).toHaveLength(2);
  expect(pair.map((item) => item.state)).toEqual(['REVERSED', 'REVERSED']);
  expect(pair.reduce((total, item) => total + item.amount, 0)).toBe(0);
  expect(served.body.data?.verification).toMatchObject({ reversedSum: 0, ok: true });
  expect(served.body.data?.account).toMatchObject({ available: -65_000, reversed: 65_000 });
});

test('TC6 / MOL-1: hisob qoldig‘i = yozuvlar yig‘indisi — har sotuvchi, optovik va platforma hisobida', async ({ page }) => {
  await signIn(page);
  await page.goto('/finance/accounts');

  // Dizayndagi formula — Davron E.: 8 yozuv, mavjud −65 000 + ushlab turilgan 130 000, teskari juftliklar 0.
  const formula = page.getByTestId('fac-account-formula');
  await expect(formula).toContainText('Qoldiq = yozuvlar yig‘indisi: 65 000 so‘m');
  await expect(formula).toContainText('8 yozuv: mavjud −65 000 + ushlab turilgan 130 000, teskari juftliklar 0');

  const check = async (name: string) => {
    const row = accountRow(page, name).first();
    await row.click();
    const [hold, available] = await cellNumbers(row);
    await expect(page.getByTestId('fac-account-formula')).toContainText(`Qoldiq = yozuvlar yig‘indisi: ${shown(hold + available)} so‘m`);
    await expect(page.getByTestId('fac-account-formula')).not.toHaveAttribute('data-tone', 'danger');
  };
  for (const name of ['Kamola N.', 'Sherzod A.', 'Jasur T.', 'Bekzod M.', 'Nigora T.', 'Zafar Q.', 'Sevara Y.', 'Akmal R.', 'Davron E.']) await check(name);

  const groups = page.getByRole('tablist', { name: 'Hisob guruhlari' });
  await groups.getByRole('tab', { name: /Optovik/ }).click();
  await check('Optovik #1');
  await groups.getByRole('tab', { name: /Platforma hisoblari/ }).click();
  for (const name of ['Platforma xizmati', 'Qo‘ng‘iroq markazi', 'Elchi', 'Soliq']) await check(name);

  // Panelda ham: holatlar yig'indisi = qoldiq, teskari juftliklar 0 (backend `verification`).
  await accountRow(page, 'Elchi').first().click();
  await page.getByTestId('fac-all-entries').click();
  const rows = page.getByTestId('fac-entries-formula');
  await expect(rows).toHaveAttribute('data-ok', 'true');
  await expect(rows).toContainText('Qoldiq = yozuvlar yig‘indisi');
  await expect(rows).toContainText('280 000 so‘m');

  // MOL-1 — har hisob (backend): kesh = holatlar yig'indisi, REVERSED juftliklar yig'indisi 0.
  const overview = await api<Overview>(page, `${API}/accounts?type=AFFILIATE&page=1&limit=100`);
  const owners = overview.body.data?.owners?.items ?? [];
  expect(owners).toHaveLength(9);
  for (const owner of owners) {
    const entries = await api<EntriesPage>(page, `${API}/accounts/AFFILIATE/${owner.ownerId}/entries?page=1&limit=1`);
    expect(entries.body.data?.verification, owner.ownerId ?? '').toMatchObject({ holdSum: owner.hold, availableSum: owner.available, reversedSum: 0, ok: true });
  }
});

test('Mezon 1: raqamlar API bilan bir xil — hisob turlari, sotuvchilar ro‘yxati va jami', async ({ page }) => {
  await signIn(page);
  const overviewResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname.endsWith('/admin/finance/accounts') && !url.search;
  });
  const ownersResponse = page.waitForResponse((response) => /\/admin\/finance\/accounts\?type=AFFILIATE/.test(response.url()));
  await page.goto('/finance/accounts');
  const overview = ((await (await overviewResponse).json()) as { data: Overview }).data;
  for (const type of overview.types.filter((row) => row.type !== 'COD_CLEARING')) {
    const numbers = await cellNumbers(typeRow(page, type.type));
    expect(numbers[0], type.type).toBe(type.accountCount);
    if (!(type.type === 'TAX' && type.hold === 0)) expect(numbers).toContain(type.hold);
    expect(numbers).toContain(type.available);
  }
  await expect(typeRow(page, 'COD_CLEARING')).toHaveCount(0);
  await expect(page.getByTestId('fac-zero-sum')).toHaveAttribute('data-ok', String(overview.totals.zeroSum));
  const sellers = overview.types.find((type) => type.type === 'AFFILIATE');
  await expect(page.getByTestId('fac-stat-available')).toContainText(shown(sellers?.available ?? 0));
  await expect(page.getByTestId('fac-stat-hold')).toContainText(shown(sellers?.hold ?? 0));

  const owners = ((await (await ownersResponse).json()) as { data: Overview }).data.owners;
  expect(owners?.total).toBe(sellers?.accountCount);
  const rows = page.getByTestId('fac-account-row');
  await expect(rows).toHaveCount(owners?.items.length ?? 0);
  for (const owner of owners?.items ?? []) {
    expect(await cellNumbers(page.locator(`[data-testid="fac-account-row"][data-account="AFFILIATE:${owner.ownerId}"]`))).toEqual([owner.hold, owner.available]);
  }
  // Ro'yxat — «Mavjud» bo'yicha kamayish (dizayn), jami — egalar yig'indisi = turlar jamidagi AFFILIATE.
  const values = (await rows.evaluateAll((items) => items.map((item) => item.querySelectorAll('td')[2]?.textContent ?? ''))).map(num);
  expect([...values].sort((a, b) => b - a)).toEqual(values);
  expect(await cellNumbers(page.getByTestId('fac-accounts-total'))).toEqual([sellers?.hold, sellers?.available]);
});

test('Mezon 4 / MOL-2: takroriy Elchi webhooki yozuv qo‘shmaydi — L-1157 da har hisob bitta', async ({ page }) => {
  await signIn(page);
  await page.goto('/finance/accounts?bolim=izi&buyurtma=L-1157');
  await expect(page.getByTestId('fac-trail-duplicate')).toContainText('Takroriy webhook — yozuv qo‘shilmadi');
  const labels = await page.getByTestId('fac-trail-row').evaluateAll((items) => items.map((item) => item.querySelector('strong')?.textContent ?? ''));
  expect(labels).toHaveLength(5);
  expect(new Set(labels).size).toBe(labels.length);
  await expect(page.getByTestId('fac-trail-events')).toContainText('O‘sha event_id — taqsimot qayta yozilmadi.');
  // Hisob yozuvlarida ham (backend): L-1157 bo'yicha sotuvchida har yozuv turi bitta.
  const served = await api<EntriesPage>(page, `${API}/accounts/AFFILIATE/U-0001/entries?search=L-1157&page=1&limit=20`);
  const kinds = served.body.data?.items.map((item) => item.lineKind) ?? [];
  expect(kinds.length).toBeGreaterThan(0);
  expect(new Set(kinds).size).toBe(kinds.length);
  // Oddiy buyurtmada sarlavha ostida «dublikat yozuv yo‘q».
  await page.goto('/finance/accounts?bolim=izi&buyurtma=L-1071');
  await expect(page.getByText(/dublikat yozuv yo‘q/).first()).toBeVisible();
});

test.describe('Mock = backend (BE-62)', () => {
  test('400 va 404 javoblari backend bilan bir xil; yozuvsiz hisob — nollar', async ({ page }) => {
    await signIn(page);
    const unknown = await api(page, `${API}/elchi-account/parcels?tab=late`);
    expect(unknown.status).toBe(400);
    expect(unknown.body).toMatchObject({ errorCode: 'VALIDATION_ERROR', message: ['property tab should not exist'] });
    const owner = await api(page, `${API}/accounts?ownerId=5`);
    expect(owner.status).toBe(400);
    expect(owner.body).toMatchObject({ errorCode: 'VALIDATION_ERROR', message: 'ownerId faqat WHOLESALER yoki AFFILIATE bilan' });
    const path = await api(page, `${API}/accounts/ELCHI/5/entries`);
    expect(path.status).toBe(400);
    expect(path.body.message).toBe('ownerId: tizim hisobi uchun «-», optovik/sotuvchi uchun raqam');
    const limit = await api(page, `${API}/accounts?limit=101`);
    expect(limit.body.message).toEqual(['limit must not be greater than 100']);
    const range = await api(page, `${API}/elchi-account?from=2026-12-10&to=2026-12-01`);
    expect(range.body).toMatchObject({ statusCode: 400, message: 'from > to' });
    // Yangi hisob (yozuvi yo'q) — 200, nollar, `accountId: null`, tekshiruv ok.
    const fresh = await api<EntriesPage>(page, `${API}/accounts/AFFILIATE/990001/entries`);
    expect(fresh.status).toBe(200);
    expect(fresh.body.data).toMatchObject({ account: { accountId: null, hold: 0, available: 0 }, verification: { entries: 0, ok: true }, total: 0 });
    // Taklif yo'llari backendda yo'q.
    await page.context().addCookies([{ name: 'mockAccountsScenario', value: 'missing', url: test.info().project.use.baseURL }]);
    for (const route of ['orders/L-1071/trail', 'accounts/export?format=csv', 'elchi-account/act?month=2026-12']) {
      const missing = await api(page, `${API}/${route}`);
      expect(missing.status, route).toBe(404);
      expect(missing.body.errorCode).toBe('NOT_FOUND');
    }
  });

  test('admin — 403 «Bu amal uchun ruxsat yetarli emas»', async ({ page }) => {
    await signIn(page, ADMIN);
    for (const route of ['accounts', 'accounts/ELCHI/-/entries', 'elchi-account', 'elchi-account/parcels']) {
      const denied = await api(page, `${API}/${route}`);
      expect(denied.status, route).toBe(403);
      expect(denied.body).toMatchObject({ errorCode: 'FORBIDDEN', message: 'Bu amal uchun ruxsat yetarli emas' });
    }
  });
});

test.describe('Mezon 2: taxtadagi holatlar', () => {
  test('pilot boshi — hisoblar 0, «Hali yozuv yo‘q», tekshiruv hali o‘tmagan', async ({ page, context }) => {
    await scenario(context, { mockAccountsScenario: 'pilot' });
    await signIn(page);
    await page.goto('/finance/accounts');
    await expect(page.getByTestId('fac-pilot-empty')).toContainText('Hali yozuv yo‘q');
    await expect(page.getByTestId('fac-check-badge')).toHaveText(/hali o‘tmagan/);
    await expect(page.getByTestId('fac-type-AFFILIATE')).toContainText('yozuv yo‘q');
  });

  test('taklif yo‘llari 404 — raqamlar joyida, eksport va pul izi «server hali bermaydi»', async ({ page, context }) => {
    await scenario(context, { mockAccountsScenario: 'missing' });
    await signIn(page);
    await page.goto('/finance/accounts');
    await expect(page.getByTestId('fac-type-AFFILIATE')).toContainText('8 752 500');
    await expect(page.getByTestId('fac-check-badge')).toHaveText(/farq 0 so‘m/);
    // Yechishga so'ralgan — haqiqiy pul yechish so'rovlaridan (FE-20).
    await expect(page.getByTestId('fac-stat-requested')).toContainText('7 520 000');
    await page.getByTestId('fac-export').click();
    await page.getByRole('menuitem', { name: /CSV/ }).click();
    await expect(page.getByText('Bu eksportni server hali bermaydi.')).toBeVisible();

    await page.goto('/finance/accounts?bolim=izi&buyurtma=L-1071');
    await expect(page.getByTestId('fac-trail-missing')).toContainText('server hali bermaydi');
  });

  test('xato (500) — qayta urinish', async ({ page, context }) => {
    await scenario(context, { mockAccountsScenario: 'error' });
    await signIn(page);
    await page.goto('/finance/accounts');
    await expect(page.getByText('Ma’lumot kelmadi').first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Qayta urinish/ }).first()).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText('8 752 500');
  });

  test('pul izi — topilmadi, noto‘g‘ri raqam, yig‘ilmoqda (yozuv yo‘q), rad etilgan', async ({ page }) => {
    await signIn(page);
    await page.goto('/finance/accounts?bolim=izi');
    await expect(page.getByTestId('fac-trail-start')).toBeVisible();
    await page.getByLabel('Buyurtma raqami').fill('abc');
    await page.getByRole('button', { name: 'Topish' }).click();
    await expect(page.getByText('Raqam «L-1071» yoki «1071» ko‘rinishida bo‘lsin')).toBeVisible();
    await page.getByLabel('Buyurtma raqami').fill('L-99999');
    await page.getByRole('button', { name: 'Topish' }).click();
    await expect(page.getByTestId('fac-trail-not-found')).toContainText('«L-99999» raqamli buyurtma topilmadi');
    await findOrder(page, 'L-1276');
    await expect(page.getByTestId('fac-trail-no-entries')).toContainText('Pul yozuvi hali yo‘q');
    await findOrder(page, 'L-1101');
    const rows = page.getByTestId('fac-trail-row');
    await expect(rows).toHaveCount(2);
    await expect(page.getByText('yozuvlar yig‘indisi = 0 — platforma Elchi’ga to‘laydi')).toBeVisible();
  });

  test('moliya: menyuda «Hisoblar», pul izida «Buyurtmani ochish» yo‘q (buyurtma kartasi moliyaga yopiq)', async ({ page }) => {
    await signIn(page);
    await page.goto('/finance/accounts?bolim=izi&buyurtma=L-1071');
    await expect(page.getByRole('heading', { name: /^L-1071 ·/ })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Buyurtmani ochish' })).toHaveCount(0);
    await expect(page.getByRole('navigation').getByRole('link', { name: 'Hisoblar' })).toBeVisible();
  });

  test('superadmin sahifani ochadi va «Buyurtmani ochish» ko‘radi', async ({ page }) => {
    await signIn(page, SUPERADMIN);
    await page.goto('/finance/accounts');
    await expect(page.getByTestId('fac-type-AFFILIATE')).toContainText('8 752 500');
    await page.goto('/finance/accounts?bolim=izi&buyurtma=L-1071');
    await expect(page.getByRole('heading', { name: /^L-1071 ·/ })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Buyurtmani ochish' })).toHaveAttribute('href', /\/admin\/orders\/1071/);
  });
});

interface ElchiAccount {
  generatedAt: string;
  awaiting: { count: number; amount: number; buckets: Array<{ bucket: string; count: number; amount: number }>; late: { count: number; amount: number } };
  ledger: { unexplained: number };
  balance: { hold: number; available: number; ok: boolean };
}
interface ParcelsPage { items: Array<{ orderNumber: string; remaining: number }>; total: number }

const elchiResponse = (page: Page, suffix: '' | '/parcels') => page.waitForResponse((response) => new URL(response.url()).pathname.endsWith(`/admin/finance/elchi-account${suffix}`));

test.describe('Elchi bilan hisob-kitob', () => {
  test('raqamlar API bilan bir xil: Elchi’dagi pul, yoshi bo‘yicha, ELCHI hisobi, posilkalar, tarix va eksport oynasi', async ({ page }) => {
    await signIn(page);
    const accountResponse = elchiResponse(page, '');
    const parcelsResponse = elchiResponse(page, '/parcels');
    await page.goto('/finance/elchi-account');
    await expect(page.getByRole('tab', { name: 'Hisob-kitob' })).toHaveAttribute('aria-selected', 'true');
    const account = ((await (await accountResponse).json()) as { data: ElchiAccount }).data;
    expect(account.awaiting.count).toBe(19);

    await expect(page.getByTestId('fac-elchi-at')).toContainText(shown(account.awaiting.amount));
    await expect(page.getByTestId('fac-elchi-stat-at')).toContainText('19 posilka — Elchi pulni o‘tkazmagan');
    for (const bucket of account.awaiting.buckets) await expect(page.getByTestId(`fac-elchi-age-${bucket.bucket}`)).toContainText(shown(bucket.amount));
    await expect(page.getByTestId('fac-elchi-age-total')).toHaveText(shown(account.awaiting.amount));
    await expect(page.getByTestId('fac-elchi-account-hold')).toContainText('290 000');
    await expect(page.getByTestId('fac-elchi-account-available')).toContainText('−10 000');
    expect(account.balance).toMatchObject({ hold: 290_000, available: -10_000, ok: true });
    await expect(page.getByTestId('fac-elchi-account-bad')).toHaveCount(0);
    await expect(page.getByTestId('fac-elchi-stat-late')).toContainText('yetkazilganiga 2 kundan oshgan — yo‘q');

    const tabs = page.getByRole('tablist', { name: 'Posilkalar' });
    await expect(tabs.getByRole('tab')).toHaveText([/Hammasi\s*19/, /0–2 kun\s*19/, /3–7 kun\s*0/, /8\+ kun\s*0/]);
    const parcels = ((await (await parcelsResponse).json()) as { data: ParcelsPage }).data;
    expect(parcels.total).toBe(19);
    const rows = page.getByTestId('fac-elchi-parcel');
    await expect(rows).toHaveCount(10);
    // Eskisi tepada — backend tartibi.
    const numbers = await rows.evaluateAll((items) => items.map((item) => item.textContent?.match(/L-\d+/)?.[0] ?? ''));
    expect(numbers).toEqual(parcels.items.slice(0, 10).map((item) => item.orderNumber));
    await expect(rows.first()).toContainText('L-1086');
    await tabs.getByRole('tab', { name: /3–7 kun/ }).click();
    await expect(page.getByText('Bu filtr bo‘yicha posilka yo‘q.')).toBeVisible();
    await tabs.getByRole('tab', { name: /Hammasi/ }).click();
    await page.getByTestId('fac-elchi-search').fill('L-1183');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('hech bir o‘tkazmaga kirmadi');
    await rows.first().getByRole('link').click();
    await expect(page).toHaveURL(/\/finance\/accounts\?bolim=izi&buyurtma=L-1183/);
    await page.goBack();

    const history = page.getByTestId('fac-elchi-history-row');
    await expect(history.first()).toContainText('kutilmoqda');
    await expect(history.filter({ hasText: 'Farq bor' })).toHaveAttribute('data-tone', 'danger');

    await page.getByTestId('fac-elchi-export-open').click();
    const dialog = page.getByTestId('fac-elchi-export');
    await expect(dialog).toContainText('19 posilka');
    await expect(dialog).toContainText('mijoz ismi va telefoni yo‘q');
    const download = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Yuklab olish' }).click();
    expect((await download).suggestedFilename()).toMatch(/^elchi_hisob_\d{4}-\d{2}-\d{2}\.csv$/);

    const act = page.waitForEvent('download');
    await page.getByTestId('fac-elchi-act').click();
    expect((await act).suggestedFilename()).toMatch(/^elchi_akt_\d{4}-\d{2}\.pdf$/);
  });

  test('kechikkan — banner, «3–7 kun» tabi, qizil qatorlar; qisman o‘tkazmada qoldig‘i', async ({ page, context }) => {
    await scenario(context, { mockAccountsScenario: 'late', mockReconScenario: 'late' });
    await signIn(page);
    const accountResponse = elchiResponse(page, '');
    await page.goto('/finance/elchi-account');
    const account = ((await (await accountResponse).json()) as { data: ElchiAccount }).data;
    expect(account.awaiting.late.count).toBe(2);
    const late = page.getByTestId('fac-elchi-late');
    await expect(late).toContainText(`Elchi 3 kundan beri ${shown(account.awaiting.late.amount)} so‘m o‘tkazmagan`);
    await expect(late).toContainText('L-1108 qoldig‘i');
    await expect(late).toContainText('L-1110 puli');
    await expect(page.getByTestId('fac-elchi-stat-late')).toHaveAttribute('data-tone', 'danger');
    await expect(page.getByTestId('fac-elchi-age-D3_7')).toHaveAttribute('data-tone', 'danger');
    const tabs = page.getByRole('tablist', { name: 'Posilkalar' });
    await tabs.getByRole('tab', { name: /3–7 kun/ }).click();
    const rows = page.getByTestId('fac-elchi-parcel');
    await expect(rows).toHaveCount(2);
    for (const tone of await rows.evaluateAll((items) => items.map((item) => item.getAttribute('data-tone')))) expect(tone).toBe('danger');
    await expect(rows.filter({ hasText: 'L-1108' })).toContainText('o‘tkazildi 123 000');
  });

  test('taklif yo‘llari 404 — Elchi raqamlari joyida, eksport va akt «server hali bermaydi»', async ({ page, context }) => {
    await scenario(context, { mockAccountsScenario: 'missing' });
    await signIn(page);
    await page.goto('/finance/elchi-account');
    await expect(page.getByTestId('fac-elchi-stat-at')).toContainText('19 posilka');
    await expect(page.getByTestId('fac-elchi-parcel')).toHaveCount(10);
    await page.getByTestId('fac-elchi-act').click();
    await expect(page.getByText('Oylik akt-sverkani server hali bermaydi.')).toBeVisible();
    await page.getByTestId('fac-elchi-export-open').click();
    await page.getByTestId('fac-elchi-export').getByRole('button', { name: 'Yuklab olish' }).click();
    await expect(page.getByText('Bu eksportni server hali bermaydi.')).toBeVisible();
  });

  test('xato (500) — Elchi hisobi kelmadi: soxta raqam yo‘q, qayta urinish', async ({ page, context }) => {
    await scenario(context, { mockAccountsScenario: 'error' });
    await signIn(page);
    await page.goto('/finance/elchi-account');
    await expect(page.getByTestId('fac-elchi-stat-at')).toContainText('yuklab bo‘lmadi');
    await expect(page.getByRole('button', { name: /Qayta urinish/ }).first()).toBeVisible();
  });
});
