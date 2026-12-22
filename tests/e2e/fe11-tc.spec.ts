import { expect, test, type Browser, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { addMockSupervisorQueueLead, setMockSupervisorOperatorState } from '../../src/mocks/handlers/supervisor';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-11 «Nazoratchi paneli (minimal) va yozuvlarni tinglash» — kartadagi TC1–4 va qabul mezonlari: real vaqt
 * (5 s), nazoratchi hamma yozuvni tinglaydi, lekin yuklab ololmaydi (TEL-7). Nazoratchi — Rustam Q. (900000004).
 */
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  test.setTimeout(60_000);
  await installMockApi(context);
});

async function signIn(page: Page, phone = '900000004') {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Admin — ikkinchi brauzerda (o'sha mock baza): audit jurnalini ko'radi. */
async function adminBrowser(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await installMockApi(context, { reset: false });
  const page = await context.newPage();
  await signIn(page, '900000007');
  return page;
}

/*
 * Yozuvlar sahifasi — «Oxirgi 7 kun»: mock qo'ng'iroqlar «hozirdan 4–325 daqiqa oldin», Toshkent 00:00–05:30 da ularning
 * bir qismi kechagi kunga tushadi va «Bugun» (standart) davri test vaqtiga qarab o'zgarardi.
 */
// Pilot boshidagi nizo belgilari (mock: admin `call.recording.dispute.set`, `CA-seed-*`) — sinovdagi amallar emas.
const callActions = () => db.userAudit.filter((entry) => entry.action.startsWith('call.recording.') && !entry.id.startsWith('CA-seed-')).map((entry) => entry.action);
const playerTitle = (page: Page) => page.getByTestId('call-player').getByRole('heading', { level: 2 });

test('TC1: yangi lid navbat soniga 5 s ichida qo‘shiladi', async ({ page }) => {
  await signIn(page);
  await page.goto('/supervisor');
  const total = page.getByTestId('queue-total');
  await expect(total).toHaveText(/^14\b/);
  await expect(page.getByRole('link', { name: 'Navbat, 14 ta lid' })).toBeVisible();

  addMockSupervisorQueueLead();
  // Jonli so'rov har 5 s — sahifa yangilanmasdan son o'zgaradi (+ chizish uchun kichik zaxira).
  await expect(total).toHaveText(/^15\b/, { timeout: 6_000 });
  await expect(page.getByRole('link', { name: 'Navbat, 15 ta lid' })).toBeVisible();
  await expect(page.getByText('Navbatda:')).toContainText('15 ta lid');
});

test('TC2: operator tanaffusga chiqsa — panelda ko‘rinadi', async ({ page }) => {
  await signIn(page);
  await page.goto('/supervisor/operators');
  const row = page.getByTestId('ops-row').filter({ hasText: 'Shohruh M.' });
  await expect(row).toHaveAttribute('data-state', 'ONLINE');

  setMockSupervisorOperatorState('U-1059', 'BREAK');
  await expect(row).toHaveAttribute('data-state', 'BREAK', { timeout: 6_000 });
  await expect(row).toContainText('Tanaffus');
});

/** Jadval o'z qutisiga sig'adimi (gorizontal aylantirish ortida ustun qolmaydi). */
const tableFits = (page: Page) => page.locator('table').first().evaluate((table) => table.scrollWidth <= (table.parentElement?.clientWidth ?? 0));

test('tor ish stoli (1280): uzun ism jadvalni kengaytirmaydi — «…», to‘liq ism title da; ikkinchi darajali ustunlar yashiriladi', async ({ page }) => {
  await signIn(page);
  const longName = 'Abdurahmonova Muhabbatxon Shavkatjon qizi';
  addMockSupervisorQueueLead({ id: 'L-1290', name: longName, region: 'Qoraqalpog‘iston Respublikasi', product: 'earbuds', status: 'NEW', at: 0 });
  await page.goto('/supervisor');
  const customer = page.getByTestId('queue-row').filter({ hasText: 'L-1290' }).locator('td[title]').first();
  await expect(customer).toHaveAttribute('title', longName);
  await expect(page.getByRole('columnheader', { name: 'Urinish', exact: true })).toBeVisible();
  await expect.poll(() => tableFits(page)).toBe(true);

  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.getByRole('columnheader', { name: 'Urinish', exact: true })).toBeHidden();
  await expect(page.getByRole('columnheader', { name: 'Oxirgi urinish' })).toBeInViewport();
  await expect.poll(() => tableFits(page)).toBe(true);

  await page.goto('/supervisor/operators');
  const row = page.getByTestId('ops-row').filter({ hasText: 'Shohruh M.' });
  await expect(page.getByRole('columnheader', { name: 'Birinchi qo‘ng‘iroq' })).toBeHidden();
  await expect(row.getByRole('button', { name: 'Shohruh M. amallari' })).toBeInViewport();
  await expect.poll(() => tableFits(page)).toBe(true);
});

test('TC3: tinglash audit jurnaliga yoziladi (kim, qachon, qaysi yozuv)', async ({ page, browser }) => {
  await signIn(page);
  await page.goto('/supervisor/recordings?period=week&operator=U-1059');
  // Avtomatik tanlangan yozuv hali tinglanmagan — auditga yozilmaydi (havola ▶ yoki tanlashda so'raladi).
  await expect(page.getByTestId('call-audit-note')).toContainText('Tinglash audit jurnaliga yoziladi');
  expect(callActions()).toEqual([]);

  await page.getByTestId('call-row').filter({ hasText: 'L-1276' }).click();
  await expect(playerTitle(page)).toHaveText(/L-1276/);
  await expect(page.getByTestId('call-playback')).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
  await expect(page.getByTestId('call-audit-note')).toContainText('Tinglash audit jurnaliga yozildi');
  expect(db.userAudit[0]).toMatchObject({ action: 'call.recording.listen', actorId: 'U-0004', entityType: 'Call', meta: { leadId: 'L-1276' } });

  const admin = await adminBrowser(browser);
  await admin.goto('/admin/audit-logs?action=call.recording.listen');
  const entry = admin.getByRole('row').filter({ hasText: 'call.recording.listen' });
  await expect(entry).toHaveCount(1);
  await expect(entry).toContainText('Rustam Qodirov');
  await admin.context().close();
});

test('TC4: nazoratchida «Yuklab olish» yo‘q; havola ochilsa — 403 va urinish auditda', async ({ page }) => {
  await signIn(page);
  await page.goto('/supervisor/recordings?period=week&operator=U-1059&call=9011');
  await expect(page.getByTestId('call-playback')).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
  await expect(page.getByRole('button', { name: /Yuklab olish/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Yuklab olish/ })).toHaveCount(0);
  await expect(page.getByTestId('call-player')).toContainText('Yuklab olish — faqat admin');

  await page.goto('/supervisor/recordings?period=week&operator=U-1059&call=9011&download=1');
  const denied = page.getByTestId('download-denied');
  await expect(denied).toContainText('Yozuvni yuklab olish faqat admin uchun');
  await expect(denied).toContainText('L-1276 · Shohruh M.');
  await expect(denied).toContainText('Rustam Q. · Nazoratchi');
  expect(db.userAudit[0]).toMatchObject({ action: 'call.recording.denied', actorId: 'U-0004', meta: { leadId: 'L-1276' } });

  // «Yozuvni tinglash» — o'sha yozuv pleyerda ochiladi (tinglash alohida auditda).
  await denied.getByTestId('download-denied-listen').click();
  await expect(page).not.toHaveURL(/download=1/);
  await expect(page.getByTestId('call-playback')).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
  expect(callActions().slice(0, 2)).toEqual(['call.recording.listen', 'call.recording.denied']);
});

test('yozuv ochilmasa: havola berilgan — so‘rov auditda; havolaning o‘zi xato — auditga yozilmaydi', async ({ page }) => {
  await signIn(page);
  // Havola berildi (audit yozildi), fayl esa kelmadi — real backendda provayder javob bermasa shunday.
  await page.route('**/api/v1/call-recordings/**', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ statusCode: 503, message: 'Provayder javob bermadi' }) }));
  await page.goto('/supervisor/recordings?period=week&operator=U-1059&call=9011');
  const player = page.getByTestId('call-player');
  await expect(player).toContainText('Yozuvni ochib bo‘lmadi', { timeout: 15_000 });
  await expect(page.getByTestId('call-audit-note')).toHaveText('Havola berilgan — tinglash so‘rovi audit jurnaliga yozildi');
  expect(callActions()).toEqual(['call.recording.listen']);

  // Havolaning o'zi xato — havola berilmagan, audit yo'q (dizayn matni).
  await page.route('**/api/v1/calls/*/recording-link', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ statusCode: 503, message: 'Audit yozilmadi' }) }));
  await player.getByRole('button', { name: 'Qayta urinish' }).click();
  await expect(page.getByTestId('call-audit-note')).toHaveText('Tinglash bo‘lmadi — audit jurnaliga yozilmaydi');
  expect(callActions()).toEqual(['call.recording.listen']);
});

test('qidiruv va «Natija» backendda yo‘q (400) — filtrsiz ro‘yxat emas, «serverda hali yoqilmagan»', async ({ page }) => {
  await signIn(page);
  // Real backend 6dd628d: `search` va `result` — «property … should not exist».
  await page.route('**/api/v1/calls?*', async (route) => {
    const params = new URL(route.request().url()).searchParams;
    const field = ['search', 'result'].find((name) => params.has(name));
    if (!field) return route.fallback();
    const error = `property ${field} should not exist`;
    return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ statusCode: 400, message: [error], errorCode: 'VALIDATION_ERROR', details: [{ field, error }] }) });
  });
  await page.goto('/supervisor/recordings?period=week&operator=U-1059');
  await expect(page.getByTestId('call-row').first()).toBeVisible();

  await page.getByRole('searchbox', { name: 'Yozuvlarni qidirish' }).fill('Yo‘q odam');
  const empty = page.getByTestId('calls-empty');
  await expect(empty).toContainText('Qidiruv va «Natija» filtri serverda hali yoqilmagan');
  await expect(page.getByTestId('call-row')).toHaveCount(0);

  await page.getByRole('searchbox', { name: 'Yozuvlarni qidirish' }).fill('');
  await expect(page.getByTestId('call-row').first()).toBeVisible();
  await page.getByRole('combobox', { name: /Natija/ }).selectOption({ label: 'Tasdiqlandi' });
  await expect(empty).toContainText('Qidiruvni tozalang va «Natija: Barchasi» ni tanlang');
  await expect(page.getByTestId('call-row')).toHaveCount(0);
});

test('nizo belgisi (BE-52): nazoratchi faqat ko‘radi — kim/nima, sabab, 1 yil; belgilash va yopish tugmasi yo‘q (adminda)', async ({ page }) => {
  await signIn(page);
  await page.goto('/supervisor/recordings?period=week&operator=U-1059&call=9011');
  await expect(playerTitle(page)).toHaveText(/L-1276/);
  await expect(page.getByTestId('call-playback')).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
  await expect(page.getByTestId('call-dispute')).toHaveCount(0);
  await expect(page.getByTestId('call-menu')).toHaveCount(0);
  await expect(page.getByTestId('call-player')).toContainText('Yuklab olish — faqat admin');

  // Nizoli yozuvlar (pilot): firibgarlik — tizim, mijoz e'tirozi — admin.
  await page.goto('/supervisor/recordings?period=week&tab=disputed');
  await page.getByTestId('call-row').filter({ hasText: 'L-1118' }).click();
  const facts = page.getByTestId('call-dispute-facts');
  await expect(facts).toContainText('Tizim (avtomatik)');
  await expect(facts).toContainText('Firibgarlik hodisasi');
  await expect(facts).toContainText('(1 yil)');
  await expect(facts).toContainText('nizo yopilsa — odatdagi muddat');
  await expect(page.getByTestId('call-player')).toContainText('Nizoni admin yopadi');
  await expect(page.getByTestId('call-dispute-close')).toHaveCount(0);
  await page.getByTestId('call-row').filter({ hasText: 'L-1092' }).click();
  await expect(facts).toContainText('Admin ·');
  await expect(facts).toContainText('Mijoz e’tirozi — «buyurtma bermaganman»');
  expect(db.userAudit.some((entry) => entry.action.startsWith('call.recording.dispute') && entry.actorId === 'U-0004')).toBe(false);
});

test.describe('telefon', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('qator pleyer sahifasini ochadi; orqaga — ro‘yxat va pastda mini-pleyer; nazoratchida «⋯» amallari yo‘q', async ({ page }) => {
    await signIn(page);
    await page.goto('/supervisor/recordings?period=week&operator=U-1059');
    await expect(page.getByTestId('call-player')).toHaveCount(0);
    await expect(page.getByTestId('calls-filters')).toContainText('2');

    await page.getByTestId('call-row').filter({ hasText: 'L-1276' }).click();
    await expect(page).toHaveURL(/player=1/);
    await expect(page.getByTestId('call-playback')).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
    // Yuklab olish va nizo belgisi — faqat admin (TEL-7, BE-52): nazoratchi pleyerida amallar varag'i yo'q.
    await expect(page.getByTestId('call-menu')).toHaveCount(0);
    await expect(page.getByTestId('call-player')).toContainText('Yuklab olish — faqat admin');

    await page.getByTestId('call-play').click();
    await page.getByRole('link', { name: /Qo‘ng‘iroq yozuvlari/ }).first().click();
    await expect(page).not.toHaveURL(/player=1/);
    const mini = page.getByTestId('mini-player');
    await expect(mini).toContainText('L-1276 · Rustam');
    await expect(page.getByTestId('call-row').filter({ hasText: 'L-1276' })).toHaveAttribute('aria-current', 'true');

    await mini.getByRole('link').click();
    await expect(page).toHaveURL(/player=1/);
    await expect(playerTitle(page)).toHaveText(/L-1276/);
  });

  test('«Filtrlar» varag‘i: operator qidiruvli varaqdan, son tugmada; chip bilan olib tashlanadi', async ({ page }) => {
    await signIn(page);
    await page.goto('/supervisor/recordings?period=week');
    await page.getByTestId('calls-filters').click();
    const filters = page.getByTestId('calls-filters-sheet');
    await filters.getByTestId('calls-filters-operator').click();
    const operators = page.getByTestId('calls-operator-sheet');
    await operators.getByRole('searchbox').fill('shoh');
    await operators.getByRole('option', { name: /Shohruh M\./ }).click();
    await expect(filters.getByTestId('calls-filters-operator')).toHaveText('Shohruh M.');
    await expect(filters.getByRole('button', { name: /ta qo‘ng‘iroqni ko‘rsatish/ })).toHaveText('41 ta qo‘ng‘iroqni ko‘rsatish');
    await filters.getByRole('button', { name: /ta qo‘ng‘iroqni ko‘rsatish/ }).click();

    await expect(page).toHaveURL(/operator=U-1059/);
    await expect(page.getByTestId('calls-filters')).toContainText('2');
    await page.getByRole('button', { name: '«Shohruh M.» filtrini olib tashlash' }).click();
    await expect(page).not.toHaveURL(/operator=/);

    // «Yana 10 ta qo‘ng‘iroq» — ro'yxat davom etadi.
    await page.goto('/supervisor/recordings?period=week&operator=U-1059');
    await expect(page.getByTestId('call-row')).toHaveCount(10);
    await page.getByTestId('calls-more').click();
    await expect(page.getByTestId('call-row')).toHaveCount(20);
    await expect(page.getByText('20 / 41 ta qo‘ng‘iroq ko‘rsatildi')).toBeVisible();
  });
});
