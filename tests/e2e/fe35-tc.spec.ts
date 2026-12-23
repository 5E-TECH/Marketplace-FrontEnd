import { expect, test, type Browser, type Page, type Request, type Response } from '@playwright/test';
import { formatMoney } from '../../src/shared/ui/MoneyText/formatMoney';
import { mockSellerAvailable } from '../../src/mocks/handlers/financeWithdrawals';
import { openStaffLogin } from './support/auth';
import { fixClock } from './support/clock';
import { installMockApi } from './support/mockApi';

/**
 * FE-35 «Admin: Sotuvchilar, sotuvchi kartasi, Sahifalar va operatorlar jamoasi» — kartadagi TC1–TC7 va qabul
 * mezonlari 1–5. Mock — backend BE-55 (b0e9ab7) bilan bir xil: ortiqcha parametr 400, telefon faqat oxirgi 4 raqam,
 * `POST /admin/streams/{id}/stop|resume`, bloklash tanasi `{ reason }`. Eski backend (yo'l yo'q, 404 «Cannot GET») —
 * mavjud endpointlardan yig'ish. Statistika — BE-46 mock'i (FE-22 bilan bir manba), mavjud balans — FE-20 mock'i.
 */
test.use({ viewport: { width: 1440, height: 1000 } });

// Mock vaqtlari nisbiy: brauzer va Node soati Toshkent 12:00 da (support/clock.ts).
fixClock();

test.beforeEach(async ({ context }) => {
  test.setTimeout(90_000);
  await installMockApi(context);
});

const notFound = { status: 404, json: { statusCode: 404, message: 'Cannot GET /api/v1/admin/sellers', errorCode: 'NOT_FOUND' } };
/** BE-55 niqobi: faqat oxirgi 4 raqam — ekranda «+998 ** *** 00 01». */
const MASKED = '+998 ** *** 00 01';
const INTERNAL = /\[taklif|\bEQ-\d|\bBE-\d|\bFE-\d|API da yo‘q|\bTZ\b/;

async function signIn(page: Page, phone = '900000007') {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function openList(page: Page, query = '') {
  await signIn(page);
  await page.goto(`/admin/sellers${query}`);
  await expect(page.getByTestId('sellers-table').or(page.getByTestId('sellers-cards')).first()).toBeVisible();
}

async function openCard(page: Page, id = 'U-0001') {
  await signIn(page);
  await page.goto(`/admin/sellers/${id}`);
  await expect(page.getByTestId('seller-header')).toBeVisible();
}

const isPath = (suffix: string) => (url: URL) => url.pathname.endsWith(`/api/v1${suffix}`);
const metricsOf = (response: Response) => {
  const url = new URL(response.url());
  return url.pathname.endsWith('/api/v1/admin/metrics') && url.searchParams.get('groupBy') === 'AFFILIATE';
};

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

/** Ekranda to'liq telefon raqami yo'q (mezon 5): «+998 90 000 00 01» ham, «900000001» ham. */
async function noFullPhone(page: Page, digits: string) {
  const text = (await page.locator('body').innerText()).replace(/[\s\u00a0]/g, '');
  expect(text).not.toContain(digits);
}

test('TC1 qidiruv: ism, telefon va sahifa kodi bo‘yicha topiladi, bosilganda karta ochiladi', async ({ page }) => {
  await openList(page);
  const search = page.getByTestId('sellers-search');
  await search.fill('Jasur');
  await expect(page).toHaveURL(/q=Jasur/);
  await expect(page.getByTestId('sellers-table').locator('tbody tr')).toHaveCount(1);
  await expect(page.getByTestId('seller-row-U-0001')).toContainText('Jasur T.');

  await search.fill('930000107');
  await expect(page.getByTestId('sellers-table').locator('tbody tr')).toHaveCount(1);
  await expect(page.getByTestId('seller-row-U-0107')).toContainText('Diyor S.');

  // Sahifa kodi — aniq, 6 belgi (backend `STREAM_CODE_PATTERN`).
  await search.fill('k7m2qa');
  await expect(page.getByTestId('sellers-table').locator('tbody tr')).toHaveCount(1);
  await expect(page.getByTestId('seller-row-U-0001')).toBeVisible();
  await page.getByTestId('seller-row-U-0001').getByRole('link', { name: 'Jasur T.' }).click();
  await expect(page).toHaveURL(/\/admin\/sellers\/U-0001$/);
  const header = page.getByTestId('seller-header');
  await expect(header.getByRole('heading', { name: 'Jasur Toshmatov' })).toBeVisible();
  await expect(header).toContainText(MASKED);

  await page.goto('/admin/sellers?q=yo%E2%80%98qsotuvchi');
  await expect(page.getByTestId('sellers-filter-empty')).toContainText('«yo‘qsotuvchi» bo‘yicha sotuvchi yo‘q');
});

test('TC2 sahifani to‘xtatish: sababsiz so‘rov ketmaydi (mezon 2); sabab bilan — «To‘xtatilgan»', async ({ page }) => {
  await openCard(page);
  const row = page.getByTestId('stream-row-k7m2qa');
  await expect(row).toContainText('Faol');
  const pauses: Request[] = [];
  page.on('request', (request) => {
    if (/\/admin\/streams\/[^/]+\/stop$/.test(new URL(request.url()).pathname)) pauses.push(request);
  });

  await page.getByTestId('stream-menu-k7m2qa').click();
  await page.getByRole('menuitem', { name: 'Sahifani to‘xtatish' }).click();
  const dialog = page.getByTestId('stream-pause-dialog');
  await expect(dialog).toContainText('k7m2qa sahifasini to‘xtatish');
  await expect(dialog).toContainText('Havola yangi ariza qabul qilmaydi; kelgan lidlar operatorlarda qoladi.');
  await dialog.getByRole('button', { name: 'Sahifani to‘xtatish' }).click();
  await expect(dialog).toContainText('Sababni yozing — sababsiz qaror yuborilmaydi.');
  await dialog.getByTestId('seller-dialog-reason').fill('   ');
  await dialog.getByRole('button', { name: 'Sahifani to‘xtatish' }).click();
  await page.waitForTimeout(300);
  expect(pauses).toHaveLength(0);

  await dialog.getByTestId('seller-dialog-reason').fill('Sifatsiz trafik: 40 liddan 12 tasi dublikat');
  const response = page.waitForResponse((item) => /\/admin\/streams\/[^/]+\/stop$/.test(new URL(item.url()).pathname));
  await dialog.getByRole('button', { name: 'Sahifani to‘xtatish' }).click();
  expect((await response).status()).toBe(200);
  expect(pauses).toHaveLength(1);
  expect(pauses[0].postDataJSON()).toEqual({ reason: 'Sifatsiz trafik: 40 liddan 12 tasi dublikat' });
  await expect(page.getByText('k7m2qa sahifasi to‘xtatildi')).toBeVisible();
  await expect(row).toContainText('To‘xtatilgan');
  await expect(row).toContainText('admin to‘xtatgan');

  // «Sahifalar» bo'limida ham — «To‘xtatilgan» tabida; choralar tarixida yozuv.
  await page.goto('/admin/sellers/pages?holat=STOPPED');
  await expect(page.getByTestId('stream-row-k7m2qa')).toContainText('To‘xtatilgan');
  await expect(page.getByTestId('pages-count-STOPPED')).toHaveAttribute('aria-pressed', 'true');

  // Yoqish — sabab bilan, «Faol» ga qaytadi.
  await page.getByTestId('stream-menu-k7m2qa').click();
  await page.getByRole('menuitem', { name: 'Sahifani yoqish' }).click();
  const resume = page.getByTestId('stream-resume-dialog');
  await expect(resume.getByTestId('stream-override-fraud')).toHaveCount(0);
  await resume.getByTestId('seller-dialog-reason').fill('Trafik manbasi almashtirildi');
  const resumed = page.waitForRequest((item) => /\/admin\/streams\/[^/]+\/resume$/.test(new URL(item.url()).pathname));
  await resume.getByRole('button', { name: 'Sahifani yoqish' }).click();
  expect((await resumed).postDataJSON()).toEqual({ reason: 'Trafik manbasi almashtirildi' });
  await expect(page.getByText('k7m2qa sahifasi yoqildi')).toBeVisible();
  await expect(page.getByTestId('stream-row-k7m2qa')).toHaveCount(0);
});

test('Planshet va kichik noutbuk (768–1280 px): jadvallar panelga sig‘adi, ⋯ ko‘rinadi, «Bloklash» ⋯ varag‘ida', async ({ page }) => {
  const tablesFit = async () => {
    await noHorizontalScroll(page);
    const overflow = await page.evaluate(() => Array.from(document.querySelectorAll('table')).map((table) => table.parentElement!.scrollWidth - table.parentElement!.clientWidth));
    expect(Math.max(0, ...overflow)).toBeLessThanOrEqual(0);
  };
  await openList(page);
  for (const width of [1280, 900, 768]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/admin/sellers');
    await expect(page.getByTestId('sellers-table')).toHaveAttribute('data-layout', 'tablet');
    await page.getByTestId('seller-menu-U-0001').scrollIntoViewIfNeeded();
    await expect(page.getByTestId('seller-menu-U-0001')).toBeInViewport({ ratio: 1 });
    await tablesFit();
    await page.goto('/admin/sellers/U-0001');
    await expect(page.getByTestId('seller-card')).toHaveAttribute('data-layout', 'tablet');
    await expect(page.getByTestId('stream-row-k7m2qa')).toBeVisible();
    await tablesFit();
    await page.goto('/admin/sellers/pages');
    await expect(page.getByTestId('streams-table')).toBeVisible();
    await tablesFit();
  }
  await page.goto('/admin/sellers/U-0001');
  await expect(page.getByTestId('seller-action-warn')).toBeVisible();
  await expect(page.getByTestId('seller-action-block')).toHaveCount(0);
  await page.getByTestId('seller-actions-sheet').click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Bloklash' })).toBeVisible();
});

test.describe('360 px', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('TC3 360 px: jadval o‘rniga kartalar va varaqlar, gorizontal aylanish yo‘q, telefon niqoblangan', async ({ page }) => {
    await openList(page);
    await expect(page.getByTestId('sellers-cards')).toBeVisible();
    await expect(page.getByTestId('sellers-table')).toHaveCount(0);
    await expect(page.getByTestId('seller-card-U-0001')).toContainText('Jasur T.');
    await expect(page.getByTestId('seller-card-U-0001')).toContainText(MASKED);
    await noHorizontalScroll(page);
    await noFullPhone(page, '900000001');

    await page.getByTestId('sellers-filters').click();
    const sheet = page.getByRole('dialog', { name: 'Filtrlar' });
    await expect(sheet).toBeVisible();
    await sheet.getByLabel('JShShIR').selectOption({ label: 'Tasdiqlanmagan' });
    await expect(page).toHaveURL(/jshshir=NOT_VERIFIED/);
    await sheet.getByRole('button', { name: /ta sotuvchini ko‘rsatish$/ }).click();
    await expect(page.getByText('JShShIR: Tasdiqlanmagan', { exact: true })).toBeVisible();
    await noHorizontalScroll(page);

    await page.goto('/admin/sellers/U-0001');
    await expect(page.getByTestId('seller-card')).toHaveAttribute('data-layout', 'phone');
    await expect(page.getByTestId('seller-header')).toContainText(MASKED);
    await expect(page.getByTestId('profile-phone')).toContainText(MASKED);
    await noFullPhone(page, '900000001');
    await page.getByTestId('seller-actions-sheet').click();
    const actions = page.getByRole('dialog', { name: 'Jasur T. — amallar' });
    await expect(actions.getByRole('button')).toContainText(['Ogohlantirish', 'Haqni ushlab turish', 'Bloklash']);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('streams-cards')).toBeVisible();
    await page.getByTestId('stream-card-p3v9tx').click();
    await expect(page.getByRole('dialog', { name: 'p3v9tx sahifasi' }).getByRole('button', { name: 'Sahifani to‘xtatish' })).toBeVisible();
    await page.keyboard.press('Escape');
    await noHorizontalScroll(page);

    await page.goto('/admin/sellers/pages');
    await expect(page.getByTestId('streams-cards')).toBeVisible();
    await expect(page.getByTestId('streams-table')).toHaveCount(0);
    await noHorizontalScroll(page);
  });
});

test('EQ-40: superadmin kartasida «Nomidan ko‘rish» yo‘q (sarlavha va ⋯ varag‘i) — boshqa amallar joyida', async ({ page }) => {
  await signIn(page, '900000008');
  await page.goto('/admin/sellers/U-0001');
  const header = page.getByTestId('seller-header');
  await expect(header).toBeVisible();
  for (const key of ['warn', 'hold', 'block']) await expect(page.getByTestId(`seller-action-${key}`)).toBeVisible();
  await expect(header.getByRole('button', { name: 'Nomidan ko‘rish' })).toHaveCount(0);

  await page.setViewportSize({ width: 360, height: 780 });
  await page.getByTestId('seller-actions-sheet').click();
  const actions = page.getByRole('dialog', { name: 'Jasur T. — amallar' });
  await expect(actions.getByRole('button')).toContainText(['Ogohlantirish', 'Haqni ushlab turish', 'Bloklash']);
  await expect(actions.getByRole('button', { name: 'Nomidan ko‘rish' })).toHaveCount(0);
});

test('TC4 holat tabi: «Bloklangan» va «Ogohlantirilgan» — faqat shu holatdagilar, son kartadagiga teng', async ({ page }) => {
  await signIn(page);
  // Backend holat sonini bermaydi: 100 tagacha sotuvchi bitta `limit=100` so'rovida — son shu javobdan.
  const first = page.waitForResponse((response) => isPath('/admin/sellers')(new URL(response.url())) && new URL(response.url()).searchParams.get('limit') === '100');
  await page.goto('/admin/sellers');
  const { data } = (await (await first).json()) as { data: { items: Array<{ status: string }>; total: number } };
  expect(data.total).toBeLessThanOrEqual(100);
  const blockedCount = data.items.filter((item) => item.status === 'BLOCKED').length;
  await expect(page.getByTestId('sellers-count-ALL')).toContainText(String(data.total));
  await expect(page.getByTestId('sellers-count-BLOCKED')).toContainText(String(blockedCount));
  await page.getByTestId('sellers-count-BLOCKED').click();
  await expect(page).toHaveURL(/holat=BLOCKED/);
  await expect(page.getByTestId('sellers-count-BLOCKED')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: `Bloklangan — ${blockedCount.toString()}` })).toBeVisible();
  const rows = page.getByTestId('sellers-table').locator('tbody tr');
  await expect(rows).toHaveCount(blockedCount);
  for (const text of await rows.allInnerTexts()) expect(text).toContain('Bloklangan');
  await expect(page.getByTestId('seller-row-U-0110')).toContainText('Bobur Y.');

  await page.getByTestId('sellers-count-WARNING').click();
  await expect(page).toHaveURL(/holat=WARNING/);
  await expect(page.getByTestId('seller-row-U-0107')).toContainText('Ogohlantirilgan');
  await page.getByTestId('sellers-count-WARNING').click();
  await expect(page).not.toHaveURL(/holat=/);
});

async function secondBrowser(browser: Browser, phone: string): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await installMockApi(context, { reset: false });
  const page = await context.newPage();
  await signIn(page, phone);
  return page;
}

test('TC5 operatorni nazoratchiga biriktirish (FE-15 «Operatorlar jamoasi») — nazoratchi panelida ko‘rinadi', async ({ page, browser }) => {
  await signIn(page);
  await page.goto('/admin/users?tab=teams');
  await page.getByRole('button', { name: 'Operator qo‘shish' }).click();
  const add = page.getByTestId('add-operator-dialog');
  await add.getByLabel('Ism').fill('Bahrom');
  await add.getByLabel('Familiya').fill('Olimov');
  await add.getByLabel('Telefon raqami').fill('912457013');
  await add.getByLabel('Jamoa').selectOption({ label: 'Jamoasiz' });
  await add.getByRole('button', { name: 'Operatorni qo‘shish' }).click();
  const unassigned = page.getByTestId('operators-unassigned');
  await expect(unassigned).toContainText('Bahrom O.');
  await unassigned.getByRole('button', { name: 'Jamoaga biriktirish' }).click();
  const dialog = page.getByTestId('assign-team-dialog');
  await expect(dialog.getByRole('radio', { name: 'Rustam Q. jamoasi' })).toBeChecked();
  await dialog.getByRole('button', { name: 'Biriktirish' }).click();
  await expect(page.getByText('Bahrom O. Rustam Q. jamoasiga biriktirildi')).toBeVisible();

  const supervisor = await secondBrowser(browser, '900000004');
  await supervisor.goto('/supervisor/operators?tab=team');
  const team = supervisor.getByTestId('supervisor-team-table');
  await expect(team.locator('tbody tr')).toHaveCount(14);
  await expect(team).toContainText('Bahrom O.');
  await supervisor.context().close();
});

test('TC6 va mezon 3/4: karta sonlari API (BE-46) va «Hisobot: sotuvchi» bilan, «Mavjud» — BE-22 balansi bilan teng', async ({ page }) => {
  await signIn(page);
  const metrics = page.waitForResponse(metricsOf);
  await page.goto('/admin/sellers/U-0001');
  const body = (await (await metrics).json()) as { data: { leads: { rows: Array<Record<string, number | string | null>> } } };
  const row = body.data.leads.rows.find((item) => item.key === 'U-0001');
  expect(row).toBeTruthy();
  const n = (key: string) => formatMoney(Number(row?.[key] ?? 0));
  await expect(page.getByTestId('kpi-clicks')).toContainText(n('clicks'));
  await expect(page.getByTestId('kpi-leads')).toContainText(n('leads'));
  await expect(page.getByTestId('kpi-valid')).toContainText(`${n('validLeads')}${row?.validLeadRate as number}%`);
  await expect(page.getByTestId('kpi-confirmed')).toContainText(`tasdiq ${row?.approveRate as number}% = ${n('confirmed')} / ${n('validLeads')}`);
  await expect(page.getByTestId('kpi-delivered')).toContainText(n('delivered'));
  await expect(page.getByTestId('kpi-income')).toContainText(n('affiliateIncome'));

  // TC6: «Mavjud» — sotuvchi hisobidagi (BE-22) qiymat; FE-20 arizasidagi bilan bir xil.
  const available = mockSellerAvailable('U-0001');
  expect(available).not.toBeNull();
  await expect(page.getByTestId('balance-available')).toContainText(`${formatMoney(available ?? 0)} so‘m`);
  await expect(page.getByTestId('balance-hold')).toContainText('302 500 so‘m');

  // Ro'yxat qatori va «Hisobot: sotuvchi» — o'sha sonlar.
  await page.goto('/admin/sellers?q=Jasur');
  const listRow = page.getByTestId('seller-row-U-0001');
  await expect(listRow).toContainText(`${n('leads')}${row?.validLeadRate as number}%${row?.approveRate as number}%`);
  await expect(listRow).toContainText(`${formatMoney(available ?? 0)} so‘m`);
  await page.goto('/admin/reports/sellers');
  const report = page.getByTestId('seller-row').filter({ hasText: 'Jasur T.' });
  await expect(report).toContainText(n('leads'));
  await expect(report).toContainText(`${row?.validLeadRate as number}%`);
  await expect(report).toContainText(`${row?.approveRate as number}%`);
});

test('TC7 bloklangan sotuvchi — «Bloklangan», sahifalari «To‘xtatilgan»; blokdan chiqarilsa qayta ochiladi', async ({ page }) => {
  await openCard(page);
  const blocks: Request[] = [];
  page.on('request', (request) => {
    if (/\/admin\/users\/U-0001\/block$/.test(new URL(request.url()).pathname)) blocks.push(request);
  });
  await page.getByTestId('seller-action-block').click();
  const dialog = page.getByTestId('seller-block-dialog');
  await expect(dialog).toContainText('Jasur T. ni bloklash');
  await expect(dialog).toContainText('Sessiyasi darhol tugaydi, tizimga qayta kira olmaydi.');
  await expect(dialog).toContainText('Ushlab turilgan 302 500 so‘m bekor qilinadi.');
  await dialog.getByRole('button', { name: 'Bloklash' }).click();
  await expect(dialog.getByTestId('seller-dialog-rule')).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByTestId('seller-dialog-reason')).toHaveAttribute('aria-invalid', 'true');
  await page.waitForTimeout(300);
  expect(blocks).toHaveLength(0);
  await dialog.getByTestId('seller-dialog-rule').selectOption({ label: 'Aldovli reklama' });
  await dialog.getByTestId('seller-dialog-reason').fill('Kreativda soxta chegirma');
  await dialog.getByRole('button', { name: 'Bloklash' }).click();
  await expect(page.getByText('Jasur T. bloklandi')).toBeVisible();
  expect(blocks).toHaveLength(1);
  // Backend tanada faqat `reason` ni qabul qiladi (`rule` — 400): qoida sabab boshiga yoziladi.
  expect(blocks[0].postDataJSON()).toEqual({ reason: 'Aldovli reklama: Kreativda soxta chegirma' });

  const header = page.getByTestId('seller-header');
  await expect(header).toContainText('Bloklangan');
  await expect(page.getByTestId('seller-blocked-banner')).toContainText('sabab: Aldovli reklama: Kreativda soxta chegirma');
  await expect(page.getByTestId('seller-ladder')).toContainText('Hozir: 3-qadam — bloklangan');
  const streams = page.getByTestId('seller-streams').getByTestId('streams-table').locator('tbody tr');
  await expect(streams).toHaveCount(3);
  for (const text of await streams.allInnerTexts()) {
    expect(text).toContain('To‘xtatilgan');
    expect(text).toContain('sotuvchi bloklangan');
  }
  await expect(page.getByTestId('balance-hold')).toContainText('0 so‘m');

  await page.goto('/admin/sellers?holat=BLOCKED');
  await expect(page.getByTestId('seller-row-U-0001')).toContainText('Bloklangan');
  await expect(page.getByTestId('seller-row-U-0001')).toContainText('3 sahifa to‘xtatilgan');

  await page.goto('/admin/sellers/U-0001');
  await page.getByTestId('seller-action-unblock').click();
  const unblock = page.getByTestId('seller-unblock-dialog');
  await expect(unblock).toContainText('Bloklashda to‘xtagan sahifalar qayta ishlaydi; alohida to‘xtatilgan sahifa to‘xtaganicha qoladi.');
  await unblock.getByTestId('seller-dialog-reason').fill('Kreativ almashtirildi');
  const unblocked = page.waitForResponse((item) => /\/admin\/users\/U-0001\/unblock$/.test(new URL(item.url()).pathname));
  await unblock.getByRole('button', { name: 'Blokdan chiqarish' }).click();
  expect((await unblocked).status()).toBe(201);
  await expect(page.getByText('Jasur T. blokdan chiqarildi')).toBeVisible();
  await expect(page.getByTestId('seller-header')).toContainText('Faol');
  await expect(page.getByTestId('stream-row-k7m2qa')).toContainText('Faol');
});

test('Mezon 1/5: filtrlar (JShShIR, mahsulot, davr), qidiruv, holat kartalari; telefon hech qayerda to‘liq emas', async ({ page }) => {
  await openList(page);
  const counts = page.getByTestId('sellers-counts');
  await expect(counts).toContainText('Hammasi');
  await expect(counts).toContainText('1-qadam: ogohlantirish');
  await expect(counts).toContainText('2-qadam: haq ushlab turiladi');
  await expect(counts).toContainText('3-qadam: kira olmaydi');
  await expect(page.getByTestId('sellers-queue-banner')).toContainText('JShShIR navbatida');
  await expect(page.getByTestId('sellers-queue-banner').getByRole('link', { name: 'Navbatni ochish' })).toHaveAttribute('href', '/admin/sellers/self-employed');
  // 1440 px: jadval panelga sig‘adi — ⋯ ustuni ko‘rinadi, ichki gorizontal aylanish yo‘q.
  await expect(page.getByTestId('seller-menu-U-0001')).toBeInViewport({ ratio: 1 });
  expect(await page.getByTestId('sellers-table').evaluate((table) => table.parentElement!.scrollWidth - table.parentElement!.clientWidth)).toBeLessThanOrEqual(0);

  // JShShIR filtri va saralash backendda yo'q (parametr — 400): 100 tagacha sotuvchida brauzerda qo'llanadi.
  const sent: URL[] = [];
  page.on('request', (request) => { const url = new URL(request.url()); if (isPath('/admin/sellers')(url)) sent.push(url); });
  await page.getByLabel('JShShIR:').selectOption({ label: 'Tasdiqlanmagan' });
  await expect(page).toHaveURL(/jshshir=NOT_VERIFIED/);
  await expect(page.getByTestId('sellers-panel')).toContainText(/Tasdiqlanmagan: kiritilmagan \d+ · tekshiruvda \d+ · rad etilgan \d+/);
  for (const text of await page.getByTestId('sellers-table').locator('tbody tr').allInnerTexts()) expect(text).not.toContain('Tasdiqlangan');
  await page.getByTestId('sellers-table').getByRole('button', { name: 'Balans' }).click();
  await expect(page).toHaveURL(/saralash=balance/);
  expect(sent.every((url) => !url.searchParams.has('selfEmployed') && !url.searchParams.has('sort'))).toBe(true);
  await page.getByRole('button', { name: 'Filtrlarni tozalash' }).click();
  await expect(page).not.toHaveURL(/jshshir=/);

  const product = page.waitForRequest((request) => isPath('/admin/sellers')(new URL(request.url())) && new URL(request.url()).searchParams.get('productId') === '504');
  await page.getByLabel('Mahsulot:').selectOption({ label: 'Bolalar termos shishasi' });
  await product;
  await expect(page.getByTestId('seller-row-U-0108')).toBeVisible();
  await expect(page.getByTestId('seller-row-U-0001')).toHaveCount(0);
  await expect(page.getByTestId('sellers-panel')).toContainText('Mahsulot filtri — shu mahsulotda sahifasi bor sotuvchilar');

  await noFullPhone(page, '900000001');
  await page.goto('/admin/sellers/U-0001');
  await expect(page.getByTestId('profile-phone')).toContainText(MASKED);
  await noFullPhone(page, '900000001');
  const leads = page.getByTestId('seller-leads');
  await expect(leads).toBeVisible();
  expect(await page.locator('body').innerText()).not.toMatch(INTERNAL);
});

test('Server bermasa (404): ro‘yxat va karta mavjud endpointlardan yig‘iladi, yo‘q bloklar joyida — halol izoh', async ({ page }) => {
  await page.route((url) => isPath('/admin/sellers')(url), (route) => route.fulfill(notFound));
  await page.route((url) => /\/api\/v1\/admin\/sellers\/U-0001(\/.*)?$/.test(url.pathname), (route) => route.fulfill(notFound));
  await page.route((url) => isPath('/admin/streams')(url), (route) => route.fulfill({ status: 404, json: { statusCode: 404, message: 'Cannot GET /api/v1/admin/streams', errorCode: 'NOT_FOUND' } }));
  await openList(page);
  await expect(page.getByTestId('sellers-source-note')).toContainText('Ro‘yxat hisoblar, statistika va choralardan yig‘ildi');
  await expect(page.getByTestId('sellers-count-ALL')).toContainText('41');
  await expect(page.getByTestId('sellers-count-BLOCKED')).toContainText('1');
  await page.getByTestId('sellers-search').fill('Jasur');
  await expect(page.getByTestId('seller-row-U-0001')).toContainText('Jasur T.');
  await noFullPhone(page, '900000001');

  await page.goto('/admin/sellers/U-0001');
  await expect(page.getByTestId('seller-header')).toContainText('Jasur Toshmatov');
  await expect(page.getByTestId('profile-phone')).toContainText('+998 90 *** 00 01');
  await expect(page.getByTestId('balance-available')).toContainText(`${formatMoney(mockSellerAvailable('U-0001') ?? 0)} so‘m`);
  await expect(page.getByTestId('balance-hold')).toHaveText('—');
  await expect(page.getByTestId('ledger-not-served')).toContainText('server tomonidan hali berilmaydi');
  await expect(page.getByTestId('streams-not-served')).toContainText('server tomonidan hali berilmaydi');
  await expect(page.getByTestId('keys-not-served')).toContainText('server tomonidan hali berilmaydi');
  await expect(page.getByTestId('seller-results')).toBeVisible();
  expect(await page.locator('body').innerText()).not.toMatch(INTERNAL);

  await page.goto('/admin/sellers/pages');
  await expect(page.getByTestId('pages-not-served')).toContainText('Sahifalar ro‘yxati server tomonidan hali berilmaydi');
});

test('«Sahifalar»: holat kartalari, sotuvchi filtri, aniq kod; davr va qidiruv yuborilmaydi; ruxsatsiz rol — 403', async ({ page }) => {
  await signIn(page);
  const sent: URL[] = [];
  page.on('request', (request) => { const url = new URL(request.url()); if (isPath('/admin/streams')(url)) sent.push(url); });
  await page.goto('/admin/sellers/pages');
  await expect(page.getByTestId('streams-table')).toBeVisible();
  // Backendda «Qoldiq 0» va davr yo'q: uchta holat kartasi, davr tanlagichi yo'q.
  await expect(page.getByTestId('pages-counts').getByRole('button')).toHaveCount(3);
  await expect(page.getByTestId('pages-panel').getByTestId('period-pill')).toHaveCount(0);
  await expect(page.getByTestId('pages-panel')).toContainText('kliklar va lidlar — sahifa ochilgandan beri');
  await page.getByTestId('pages-count-STOPPED').click();
  await expect(page.getByTestId('stream-row-y3m9lc')).toContainText('admin to‘xtatgan');
  await expect(page.getByTestId('stream-row-o9e5wx')).toContainText('sotuvchi bloklangan');
  await expect(page.getByTestId('stream-row-v5d8nq')).toContainText('firibgarlik qarori');
  const total = await page.getByTestId('pages-count-STOPPED').innerText();
  await expect(page.getByRole('heading', { name: new RegExp(`^To‘xtatilgan — ${/\d+/.exec(total)?.[0] ?? ''}$`) })).toBeVisible();

  // Qidiruv — faqat to'liq 6 belgili kod; boshqa matnda so'rov ketmaydi, izoh chiqadi.
  await page.getByTestId('pages-count-STOPPED').click();
  await page.getByTestId('pages-search').fill('Jasur');
  await expect(page.getByTestId('pages-filter-empty')).toContainText('Sahifa kodini to‘liq kiriting — 6 belgi');
  await page.getByTestId('pages-search').fill('k7m2qa');
  await expect(page.getByTestId('streams-table').locator('tbody tr')).toHaveCount(1);
  await expect(page.getByTestId('stream-row-k7m2qa')).toBeVisible();
  expect(sent.some((url) => url.searchParams.get('code') === 'k7m2qa')).toBe(true);
  expect(sent.every((url) => !url.searchParams.has('search') && !url.searchParams.has('from') && !url.searchParams.has('to'))).toBe(true);

  await page.goto('/admin/sellers/pages?sotuvchi=U-0001');
  await expect(page.getByTestId('pages-seller-chip')).toContainText('Sotuvchi: Jasur T.');
  await expect(page.getByTestId('streams-table').locator('tbody tr')).toHaveCount(3);
  await expect(page.getByTestId('pages-count-ALL')).toContainText('3');

  const status = await page.evaluate(async () => (await fetch('/api/v1/admin/streams', { headers: { Authorization: 'Bearer x' } })).status);
  expect([401, 403]).toContain(status);
});

test('Firibgarlik qarori bilan to‘xtatilgan sahifa: belgisiz so‘rov ketmaydi; belgi bilan — `overrideFraud: true`, «Faol»', async ({ page }) => {
  await openCard(page, 'U-0103');
  const row = page.getByTestId('stream-row-v5d8nq');
  await expect(row).toContainText('firibgarlik qarori');
  const resumes: Request[] = [];
  page.on('request', (request) => {
    if (/\/admin\/streams\/[^/]+\/resume$/.test(new URL(request.url()).pathname)) resumes.push(request);
  });
  await page.getByTestId('stream-menu-v5d8nq').click();
  await page.getByRole('menuitem', { name: 'Sahifani yoqish' }).click();
  const dialog = page.getByTestId('stream-resume-dialog');
  const override = dialog.getByTestId('stream-override-fraud');
  await expect(override).toContainText('Sahifa firibgarlik qarori bilan to‘xtatilgan — qarorni bekor qilib, sahifani qayta ochaman');
  await dialog.getByTestId('seller-dialog-reason').fill('Qurilmalar tekshirildi — mijozlar haqiqiy');
  await dialog.getByRole('button', { name: 'Sahifani yoqish' }).click();
  await expect(dialog).toContainText('Firibgarlik qarorini bekor qilishni tasdiqlang');
  await page.waitForTimeout(300);
  expect(resumes).toHaveLength(0);
  await override.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Sahifani yoqish' }).click();
  await expect(page.getByText('v5d8nq sahifasi yoqildi')).toBeVisible();
  expect(resumes).toHaveLength(1);
  expect(resumes[0].postDataJSON()).toEqual({ reason: 'Qurilmalar tekshirildi — mijozlar haqiqiy', overrideFraud: true });
  await expect(row).toContainText('Faol');
});

test('Davr ko‘pi bilan 92 kun (backend chegarasi): uzunroq davr qo‘llanmaydi, URL dagi uzun davr — sukutga', async ({ page }) => {
  await signIn(page);
  const sent: URL[] = [];
  page.on('request', (request) => { const url = new URL(request.url()); if (isPath('/admin/sellers')(url)) sent.push(url); });
  await page.goto('/admin/sellers?davr=custom&dan=2026-01-01&gacha=2026-12-16');
  await expect(page.getByTestId('sellers-table')).toBeVisible();
  await expect(page.getByTestId('period-pill')).toContainText('Oxirgi 7 kun');
  expect(sent.length).toBeGreaterThan(0);
  for (const url of sent) {
    const from = url.searchParams.get('from') ?? '';
    const to = url.searchParams.get('to') ?? '';
    expect((Date.parse(to) - Date.parse(from)) / 86_400_000 + 1).toBeLessThanOrEqual(92);
  }
  await expect(page.locator('body')).not.toContainText('Davr 92 kundan oshmasin');
});
