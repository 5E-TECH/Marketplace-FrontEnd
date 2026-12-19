import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { fixClock } from './support/clock';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-42 «Moliya: «Hisoblar», «Elchi bilan hisob-kitob» va buyurtma pul izi» — kartadagi TC1–TC6 va qabul mezonlari
 * (raqamlar API bilan bir xil, taxtadagi holatlar, MOL-1 qoldiq = yozuvlar yig'indisi, MOL-2 dublikat yo'q).
 * Mock — taklif yo'llari (docs/api-taklif/fe-42-moliya-hisoblar.md) aynan; namuna lahzasi — dizayndagi 14:37.
 * Ssenariy cookie `mockAccountsScenario`: diff | pilot | late | missing (backenddagi kabi 404) | error | slow.
 */
fixClock(Date.parse('2026-12-16T14:37:00+05:00'));
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  await installMockApi(context);
});

const FINANCE = '900000006';
const SUPERADMIN = '900000008';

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

/** «1 316 000», «−84 000», «+4 000» → son. */
const num = (text: string) => Number(text.replace(/[\s\u00a0]/g, '').replace('−', '-').replace('+', '').replace(/so‘m$/, ''));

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

  // «Yozuvlarni ochish» — farqli hisobning yozuvlari: yig'indi 2 244 000, keshdagi qoldiq boshqa (qizil).
  await banner.getByRole('button', { name: 'Yozuvlarni ochish' }).click();
  const panel = page.getByTestId('fac-entries-panel');
  await expect(panel.getByRole('heading', { name: 'Qo‘ng‘iroq markazi — yozuvlar' })).toBeVisible();
  const formula = panel.getByTestId('fac-entries-formula');
  await expect(formula).toContainText('2 244 000 so‘m');
  await expect(formula).toContainText('mavjud 2 028 000');

  // Farq yo'q — banner yo'q, «farq 0 so‘m», sverka qatori o'z joyida.
  await context.clearCookies({ name: 'mockAccountsScenario' });
  await page.goto('/finance/accounts');
  await expect(page.getByTestId('fac-check-badge')).toHaveText(/Kechki tekshiruv: farq 0 so‘m/);
  await expect(page.getByTestId('fac-diff-banner')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Har hisob qoldig‘i yozuvlar yig‘indisiga teng' })).toBeVisible();
});

test('TC2: hisob bosildi — yozuvlar buyurtma raqami bilan; «Barcha yozuvlar» paneli holat bo‘yicha', async ({ page }) => {
  await signIn(page);
  await page.goto('/finance/accounts');
  // Standart — manfiy mavjudli hisob (Davron E.) tanlangan.
  await expect(page.getByTestId('fac-account-card')).toContainText('Davron E.');

  await accountRow(page, 'Kamola N.').click();
  const card = page.getByTestId('fac-account-card');
  await expect(card).toContainText('Kamola N.');
  const entries = card.getByTestId('fac-entry');
  await expect(entries.first()).toContainText('L-1163 — yetkazildi');
  await expect(entries.first()).toContainText('+65 000');
  await expect(entries.first()).toContainText('Ushlab turilgan');
  const titles = await card.getByTestId('fac-entry').evaluateAll((items) => items.map((item) => item.textContent ?? ''));
  expect(titles.length).toBe(8);
  for (const title of titles) expect(title).toMatch(/L-\d+ — |Pul yechish/);

  await card.getByTestId('fac-all-entries').click();
  const panel = page.getByTestId('fac-entries-panel');
  await expect(panel.getByRole('heading', { name: 'Kamola N. — yozuvlar' })).toBeVisible();
  const tabs = panel.getByRole('tablist');
  await expect(tabs.getByRole('tab', { name: /Hammasi/ })).toContainText(/\d+/);
  await tabs.getByRole('tab', { name: /Ushlab turilgan/ }).click();
  const held = panel.getByTestId('fac-entry');
  await expect(held.first()).toContainText('L-1163');
  for (const view of await held.evaluateAll((items) => items.map((item) => item.getAttribute('data-view')))) expect(view).toBe('HOLD');
  for (const text of await held.allInnerTexts()) expect(text).toMatch(/^L-\d+ — /);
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
    await page.getByTestId('fac-elchi-more').click();
    await expect(page.getByText(/20 \/ \d+ ta posilka ko‘rsatildi/)).toBeVisible();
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
});

test('TC6 / MOL-1: hisob qoldig‘i = yozuvlar yig‘indisi — har sotuvchi, optovik va platforma hisobida', async ({ page }) => {
  await signIn(page);
  await page.goto('/finance/accounts');

  // Dizayndagi formula — Davron E.
  const formula = page.getByTestId('fac-account-formula');
  await expect(formula).toContainText('Qoldiq = yozuvlar yig‘indisi: 65 000 so‘m');
  await expect(formula).toContainText('4 × 65 000 − 260 000 − 65 000 + 2 × 65 000 = −65 000 mavjud + 130 000 ushlab turilgan');

  const check = async (name: string) => {
    const row = accountRow(page, name).first();
    await row.click();
    const [hold, available] = await cellNumbers(row);
    await expect(page.getByTestId('fac-account-formula')).toContainText(`Qoldiq = yozuvlar yig‘indisi: ${(hold + available).toLocaleString('ru-RU').replace(/\s/g, ' ').replace('-', '−')} so‘m`);
    await expect(page.getByTestId('fac-account-formula')).not.toHaveAttribute('data-tone', 'danger');
  };
  for (const name of ['Kamola N.', 'Sherzod A.', 'Jasur T.', 'Bekzod M.', 'Nigora T.', 'Zafar Q.', 'Sevara Y.', 'Akmal R.', 'Davron E.']) await check(name);

  const groups = page.getByRole('tablist', { name: 'Hisob guruhlari' });
  await groups.getByRole('tab', { name: /Optovik/ }).click();
  await check('Namuna Savdo MChJ');
  await groups.getByRole('tab', { name: /Platforma hisoblari/ }).click();
  for (const name of ['Platforma xizmati', 'Qo‘ng‘iroq markazi', 'Elchi', 'Soliq']) await check(name);

  // Panelda ham: ustunlar yig'indisi = qoldiq (Elchi — rad to'lovlari bilan).
  await accountRow(page, 'Elchi').first().click();
  await page.getByTestId('fac-all-entries').click();
  const rows = page.getByTestId('fac-entries-formula');
  await expect(rows).toContainText('Qoldiq = yozuvlar yig‘indisi');
  await expect(rows).toContainText('280 000 so‘m');
});

test('Mezon 1: raqamlar API bilan bir xil — hisob turlari, sotuvchilar ro‘yxati va jami', async ({ page }) => {
  await signIn(page);
  const summaryResponse = page.waitForResponse((response) => response.url().includes('/admin/finance/accounts/summary'));
  const listResponse = page.waitForResponse((response) => /\/admin\/finance\/accounts\?/.test(response.url()));
  await page.goto('/finance/accounts');
  const summary = await (await summaryResponse).json() as { data?: unknown } & Record<string, unknown>;
  const body = (summary.data ?? summary) as { types: Array<{ type: string; accounts: number; hold: number; available: number }> };
  for (const type of body.types) {
    const numbers = await cellNumbers(typeRow(page, type.type));
    expect(numbers[0], type.type).toBe(type.accounts);
    if (!(type.type === 'TAX' && type.hold === 0)) expect(numbers).toContain(type.hold);
    expect(numbers).toContain(type.available);
  }
  const sellers = body.types.find((type) => type.type === 'AFFILIATE');
  await expect(page.getByTestId('fac-stat-available')).toContainText((sellers?.available ?? 0).toLocaleString('ru-RU').replace(/\s/g, ' '));
  await expect(page.getByTestId('fac-stat-hold')).toContainText((sellers?.hold ?? 0).toLocaleString('ru-RU').replace(/\s/g, ' '));

  const list = await (await listResponse).json() as { data?: unknown } & Record<string, unknown>;
  const page1 = (list.data ?? list) as { items: Array<{ ownerName: string; hold: number; available: number }>; totals: { hold: number; available: number } };
  const rows = page.getByTestId('fac-account-row');
  await expect(rows).toHaveCount(page1.items.length);
  for (const [index, item] of page1.items.entries()) expect(await cellNumbers(rows.nth(index))).toEqual([item.hold, item.available]);
  expect(await cellNumbers(page.getByTestId('fac-accounts-total'))).toEqual([page1.totals.hold, page1.totals.available]);
});

test('Mezon 4 / MOL-2: takroriy Elchi webhooki yozuv qo‘shmaydi — L-1157 da har hisob bitta', async ({ page }) => {
  await signIn(page);
  await page.goto('/finance/accounts?bolim=izi&buyurtma=L-1157');
  await expect(page.getByTestId('fac-trail-duplicate')).toContainText('Takroriy webhook — yozuv qo‘shilmadi');
  const labels = await page.getByTestId('fac-trail-row').evaluateAll((items) => items.map((item) => item.querySelector('strong')?.textContent ?? ''));
  expect(labels).toHaveLength(5);
  expect(new Set(labels).size).toBe(labels.length);
  await expect(page.getByTestId('fac-trail-events')).toContainText('O‘sha event_id — taqsimot qayta yozilmadi.');
  // Oddiy buyurtmada sarlavha ostida «dublikat yozuv yo‘q».
  await page.goto('/finance/accounts?bolim=izi&buyurtma=L-1071');
  await expect(page.getByText(/dublikat yozuv yo‘q/).first()).toBeVisible();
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

  test('server hali bermaydi (404) — bloklar joyida, soxta raqam yo‘q; eksport toast bilan aytadi', async ({ page, context }) => {
    await scenario(context, { mockAccountsScenario: 'missing' });
    await signIn(page);
    await page.goto('/finance/accounts');
    await expect(page.getByTestId('fac-summary-missing')).toContainText('server hali bermaydi');
    // Tekshiruv natijasi ko'rinmaydi — sarlavha «teng» deb da'vo qilmaydi.
    await expect(page.getByRole('heading', { name: 'Hisob qoldiqlari va yozuvlar yig‘indisi' })).toBeVisible();
    await expect(page.getByTestId('fac-types-missing')).toBeVisible();
    await expect(page.getByTestId('fac-accounts-missing')).toBeVisible();
    await expect(page.getByTestId('fac-check-badge')).toHaveText(/server hali bermaydi/);
    await expect(page.getByTestId('fac-summary')).not.toContainText('8 752 500');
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
    await page.goto('/finance/accounts?bolim=izi&buyurtma=L-1071');
    await expect(page.getByRole('heading', { name: /^L-1071 ·/ })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Buyurtmani ochish' })).toHaveAttribute('href', /\/admin\/orders\/1071/);
  });
});

test.describe('Elchi bilan hisob-kitob', () => {
  test('raqamlar: Elchi’dagi pul, yoshi bo‘yicha, ELCHI hisobi, posilkalar, tarix va eksport oynasi', async ({ page }) => {
    await signIn(page);
    await page.goto('/finance/elchi-account');
    await expect(page.getByRole('tab', { name: 'Hisob-kitob' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('fac-elchi-at')).toContainText('4 492 000');
    await expect(page.getByTestId('fac-elchi-stat-at')).toContainText('24 posilka: 19 yetkazildi, 5 rad etildi');
    await expect(page.getByTestId('fac-elchi-transfer')).toContainText('1 899 000');
    await expect(page.getByTestId('fac-elchi-age-0')).toContainText('2 593 000');
    await expect(page.getByTestId('fac-elchi-age-1')).toContainText('1 899 000');
    await expect(page.getByTestId('fac-elchi-age-total')).toHaveText('4 492 000');
    await expect(page.getByTestId('fac-elchi-account-hold')).toContainText('290 000');
    await expect(page.getByTestId('fac-elchi-account-available')).toContainText('−10 000');

    const tabs = page.getByRole('tablist', { name: 'Posilkalar' });
    await expect(tabs.getByRole('tab')).toHaveText([/Hammasi\s*24/, /Yetkazildi\s*19/, /Rad etildi\s*5/, /Kechikkan\s*0/]);
    await expect(page.getByTestId('fac-elchi-parcel')).toHaveCount(10);
    await expect(page.getByTestId('fac-elchi-parcel').first()).toContainText('L-1086');
    await tabs.getByRole('tab', { name: /Rad etildi/ }).click();
    await expect(page.getByTestId('fac-elchi-parcel')).toHaveCount(5);
    await expect(page.getByTestId('fac-elchi-parcel').first()).toContainText('−20 000');
    await page.getByTestId('fac-elchi-parcel').first().getByRole('link').click();
    await expect(page).toHaveURL(/\/finance\/accounts\?bolim=izi&buyurtma=L-1078/);
    await page.goBack();

    const history = page.getByTestId('fac-elchi-history-row');
    await expect(history.first()).toContainText('kutilmoqda');
    await expect(history.filter({ hasText: 'Farq bor' })).toHaveAttribute('data-tone', 'danger');

    await page.getByTestId('fac-elchi-export-open').click();
    const dialog = page.getByTestId('fac-elchi-export');
    await expect(dialog).toContainText('24 posilka');
    await expect(dialog).toContainText('mijoz ismi va telefoni yo‘q');
    const download = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Yuklab olish' }).click();
    expect((await download).suggestedFilename()).toMatch(/^elchi_hisob_\d{4}-\d{2}-\d{2}\.csv$/);

    const act = page.waitForEvent('download');
    await page.getByTestId('fac-elchi-act').click();
    expect((await act).suggestedFilename()).toMatch(/^elchi_akt_\d{4}-\d{2}\.pdf$/);
  });

  test('kechikkan — qizil qator va «Kechikkan» tabi', async ({ page, context }) => {
    await scenario(context, { mockAccountsScenario: 'late', mockReconScenario: 'late' });
    await signIn(page);
    await page.goto('/finance/elchi-account');
    const late = page.getByTestId('fac-elchi-late');
    await expect(late).toContainText(/Elchi \d kundan beri .* so‘m o‘tkazmagan/);
    await expect(late).toContainText('L-1108');
    const tabs = page.getByRole('tablist', { name: 'Posilkalar' });
    await tabs.getByRole('tab', { name: /Kechikkan/ }).click();
    const rows = page.getByTestId('fac-elchi-parcel');
    await expect(rows).toHaveCount(2);
    for (const tone of await rows.evaluateAll((items) => items.map((item) => item.getAttribute('data-tone')))) expect(tone).toBe('danger');
  });

  test('taklif yo‘llari 404 — haqiqiy sverka ma’lumotidan: Elchi’dagi pul, posilkalar izoh bilan; akt toast', async ({ page, context }) => {
    await scenario(context, { mockAccountsScenario: 'missing' });
    await signIn(page);
    await page.goto('/finance/elchi-account');
    await expect(page.getByTestId('fac-elchi-at-derived')).toContainText('bugun yakunlanganlari kirmagan');
    await expect(page.getByTestId('fac-elchi-at')).toContainText('1 899 000');
    await expect(page.getByTestId('fac-elchi-account-missing')).toContainText('server hali bermaydi');
    await expect(page.getByTestId('fac-elchi-parcels-derived')).toBeVisible();
    await expect(page.getByTestId('fac-elchi-parcel')).toHaveCount(10);
    await page.getByRole('tablist', { name: 'Posilkalar' }).getByRole('tab', { name: /Rad etildi/ }).click();
    await expect(page.getByTestId('fac-elchi-parcel').first()).toContainText('−20 000');
    await page.getByTestId('fac-elchi-act').click();
    await expect(page.getByText('Oylik akt-sverkani server hali bermaydi.')).toBeVisible();
  });
});
