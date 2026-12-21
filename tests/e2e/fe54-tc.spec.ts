import { readFile } from 'node:fs/promises';
import { expect, test, type Browser, type Download, type Page, type Response } from '@playwright/test';
import { getResponse } from 'msw';
import { db } from '../../src/mocks/db';
import { allMockAccounts, findMockUserById } from '../../src/mocks/fixtures/users';
import { handlers } from '../../src/mocks/handlers';
import { setMockMetricsToday } from '../../src/mocks/handlers/metrics';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-54 «Nazoratchi: operatorlar hisoboti va KPI eksporti». Nazoratchi «Operatorlar → Hisobot»da admin
 * «Operatorlar» hisobotining o'zini ko'radi: BE-55 `GET /supervisor/metrics?groupBy=OPERATOR` (faqat o'z jamoasi) —
 * admin BE-46 `GET /admin/metrics?groupBy=OPERATOR` bilan bitta SQL. KPI fayli: admin — server (BE-79
 * `GET /admin/metrics/operators/export`), nazoratchi — ekrandagi qatorlardan aynan BE-79 formatida (upsell bo'sh).
 * Namuna — 14.01.2027, 14:37; jamoa T-1 (Rustam Qodirov) — 12 operator.
 */
const NOW = Date.parse('2027-01-14T09:37:00Z');
const TODAY = '2027-01-14';
const SUPERVISOR = '900000004';
const ADMIN = '900000007';
/** BE-79 sarlavhasi — backend `apps/api-gateway/src/exports/metrics-report.ts` (OPERATOR_KPI_COLUMNS). */
const BE79_HEADER = 'Operator ID si;Operator;Urinishlar;Ishlagan yaroqli lidlar;Tasdiqlangan;Sotuv (mijoz oldi);Rad etilgan;Tasdiq, %;Sotilish, %;Birinchi qo‘ng‘iroq (median), daq;Upsell, %;Upsell bonusi, so‘m;Upsell bonusi, dona';

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  test.setTimeout(90_000);
  await installMockApi(context);
  setMockMetricsToday(TODAY);
});

async function signIn(page: Page, phone: string) {
  await page.clock.setFixedTime(NOW);
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Ikkinchi rol alohida kontekstda — o'sha mock baza (`reset: false`). */
async function secondUser(browser: Browser, phone: string, viewport = { width: 1440, height: 1000 }) {
  const context = await browser.newContext({ viewport, acceptDownloads: true });
  await installMockApi(context, { reset: false });
  const page = await context.newPage();
  await signIn(page, phone);
  return { page, close: () => context.close() };
}

interface ScreenRow { id: string; name: string; cells: string[] }

/** Jadval qatorlari: ID — ism havolasidan (`/supervisor/operators/U-…` yoki `/admin/users/U-…`), kataklar — matn. */
const screenRows = (page: Page) => page.getByTestId('operators-table').getByTestId('operator-row').evaluateAll((rows) => rows.map((row) => {
  const link = row.querySelector('td a');
  return {
    id: decodeURIComponent((link?.getAttribute('href') ?? '').split('/').pop() ?? ''),
    name: link?.textContent?.trim() ?? '',
    // «2 207» → «2207»: ming ajratgichi faylda yo'q.
    cells: [...row.querySelectorAll('td')].slice(1).map((cell) => (cell as HTMLElement).innerText.replace(/(\d)\s(?=\d{3}\b)/g, '$1').replace(/\s+/g, ' ').trim()),
  };
}));
const totalCells = (page: Page) => page.getByTestId('operators-table').getByTestId('operators-total').locator('td').evaluateAll((cells) => cells.slice(1).map((cell) => (cell as HTMLElement).innerText.replace(/(\d)\s(?=\d{3}\b)/g, '$1').replace(/\s+/g, ' ').trim()));
const byId = (rows: ScreenRow[]) => new Map(rows.map((row) => [row.id, row]));

const operatorMetrics = (path: string, from: string, to: string) => (response: Response) => {
  const url = new URL(response.url());
  return url.pathname === `/api/v1${path}` && url.searchParams.get('groupBy') === 'OPERATOR' && url.searchParams.get('from') === from && url.searchParams.get('to') === to;
};
interface ApiRow { key: string; attempts: number; worked: number; confirmed: number; delivered: number; refused: number; approveRate: number | null; saleRate: number | null; firstCallMedianMinutes: number | null; name?: string | null }
const apiRows = async (response: Response) => ((await response.json()) as { data: { leads: { rows: ApiRow[] } } }).data.leads.rows;
const numbersOf = (row: ApiRow | undefined) => row && [row.attempts, row.worked, row.confirmed, row.delivered, row.refused, row.approveRate, row.saleRate, row.firstCallMedianMinutes];

/** Davr pilli → tayyor davr → «Qo‘llash» (nazoratchi sahifasidagi «Davr:»). */
async function choosePeriod(page: Page, label: string) {
  await page.getByTestId('period-pill').click();
  await page.getByTestId('period-dialog').getByRole('menuitemradio', { name: label }).click();
  await page.getByTestId('period-dialog').getByRole('button', { name: 'Qo‘llash' }).click();
}

/** Yuklangan CSV: BOM, «;», CRLF — qatorlar katakchalarga. */
async function csvOf(download: Download) {
  const text = await readFile(await download.path(), 'utf8');
  expect(text.startsWith('\uFEFF')).toBe(true);
  expect(text.endsWith('\r\n')).toBe(true);
  const lines = text.slice(1, -2).split('\r\n');
  expect(lines.every((line) => !line.includes('\n'))).toBe(true);
  return { header: lines[0], rows: lines.slice(1).map((line) => line.split(';')) };
}

async function exportCsv(page: Page) {
  await page.getByTestId('report-export').click();
  const dialog = page.getByTestId('report-export-dialog');
  await expect(dialog).toBeVisible();
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Yuklab olish' }).click();
  const file = await download;
  await expect(dialog).toHaveCount(0);
  return file;
}

const digits = (text: string) => text.replace(/[^\d,-]/g, '');

const PERIODS = [
  { label: 'Bugun', preset: 'today', from: TODAY, to: TODAY },
  { label: 'Kecha', preset: 'yesterday', from: '2027-01-13', to: '2027-01-13' },
  { label: 'Oxirgi 7 kun', preset: 'last7', from: '2027-01-08', to: TODAY },
  { label: 'Oxirgi 30 kun', preset: 'last30', from: '2026-12-16', to: TODAY },
] as const;

test('TC1: davr filtri — nazoratchi hisobotidagi raqamlar admin operatorlar hisobotidagi bilan bir xil', async ({ page, browser }) => {
  await signIn(page, SUPERVISOR);
  const admin = await secondUser(browser, ADMIN);
  try {
    // Bugun (sukut) — keyin davr pilli orqali.
    let supervisorResponse = page.waitForResponse(operatorMetrics('/supervisor/metrics', TODAY, TODAY));
    await page.goto('/supervisor/operators?tab=report');
    for (const period of PERIODS) {
      if (period.preset !== 'today') {
        supervisorResponse = page.waitForResponse(operatorMetrics('/supervisor/metrics', period.from, period.to));
        await choosePeriod(page, period.label);
      }
      const ownRows = await apiRows(await supervisorResponse);
      const adminResponse = admin.page.waitForResponse(operatorMetrics('/admin/metrics', period.from, period.to));
      await admin.page.goto(`/admin/reports/operators?davr=${period.preset}`);
      const allRows = await apiRows(await adminResponse);

      // API: har nazoratchi qatori — admin qatori (bitta SQL); nazoratchida faqat jamoa operatorlari.
      expect(ownRows.length).toBeGreaterThan(0);
      for (const row of ownRows) expect(numbersOf(allRows.find((item) => item.key === row.key)), `${period.label} ${row.key}`).toEqual(numbersOf(row));

      // Ekran: ishlagan operatorlar soni javob bilan bir xil, keyin har qator admin ekranidagi shu operator qatori bilan.
      const worked = (rows: ScreenRow[]) => rows.filter((row) => row.cells[0] !== '—').map((row) => row.id).sort();
      await expect.poll(async () => worked(await screenRows(page)), { message: `${period.label}: nazoratchi jadvali` }).toEqual(ownRows.map((row) => row.key).sort());
      await expect.poll(async () => worked(await screenRows(admin.page)), { message: `${period.label}: admin jadvali` }).toEqual(allRows.map((row) => row.key).sort());
      const own = await screenRows(page);
      const all = byId(await screenRows(admin.page));
      for (const row of own) expect(all.get(row.id), `${period.label} ${row.name}`).toEqual(row);
      // Jamoa = hamma operator (namuna) — jami va KPI ham bir xil.
      expect(await totalCells(page)).toEqual(await totalCells(admin.page));
      const kpis = ['kpi-attempts', 'kpi-approve', 'kpi-sale', 'kpi-firstCall', ...(period.preset === 'today' ? [] : ['kpi-refused'])];
      for (const kpi of kpis) {
        const text = (target: Page) => target.getByTestId(kpi).innerText().then((value) => value.replace(/\s+/g, ' ').trim());
        expect(await text(page), `${period.label} ${kpi}`).toBe(await text(admin.page));
      }
    }
  } finally {
    await admin.close();
  }
});

test('mezon: jamoadan chiqqan operator nazoratchi hisobotida yo‘q, qolganlari admin qatori bilan bir xil', async ({ page, browser }) => {
  // Temur K. va Lola A. — boshqa jamoaga (jamoasiz) o'tkazildi: admin hisobotida bor, nazoratchida yo'q.
  for (const id of ['U-1062', 'U-1066']) {
    const account = findMockUserById(id);
    if (account?.staff) account.staff.teamId = null;
  }
  await signIn(page, SUPERVISOR);
  const admin = await secondUser(browser, ADMIN);
  try {
    const own = page.waitForResponse(operatorMetrics('/supervisor/metrics', '2027-01-08', TODAY));
    await page.goto('/supervisor/operators?tab=report&davr=last7');
    const ownRows = await apiRows(await own);
    const all = admin.page.waitForResponse(operatorMetrics('/admin/metrics', '2027-01-08', TODAY));
    await admin.page.goto('/admin/reports/operators?davr=last7');
    const allRows = await apiRows(await all);
    expect(ownRows.map((row) => row.key)).not.toContain('U-1062');
    expect(allRows.map((row) => row.key)).toContain('U-1062');

    await expect(page.getByTestId('operators-table').getByTestId('operator-row')).toHaveCount(ownRows.length);
    await expect(admin.page.getByTestId('operators-table').getByTestId('operator-row')).toHaveCount(allRows.length);
    const ownScreen = await screenRows(page);
    const allScreen = byId(await screenRows(admin.page));
    expect(ownScreen.map((row) => row.id)).not.toContain('U-1062');
    for (const row of ownScreen) expect(allScreen.get(row.id), row.name).toEqual(row);
    // Jami — faqat jamoa operatorlari yig'indisi (admin jamisidan kichik).
    const attempts = ownRows.reduce((sum, row) => sum + row.attempts, 0);
    await expect(page.getByTestId('kpi-attempts')).toContainText(`${String(ownRows.length)} operator, 7 kun`);
    await expect(page.getByTestId('operators-total')).toContainText(`Jamoa · ${String(ownRows.length)} operator`);
    expect(digits((await totalCells(page))[0])).toBe(String(attempts));
    expect(Number(digits((await totalCells(admin.page))[0]))).toBeGreaterThan(attempts);
  } finally {
    await admin.close();
  }
});

test('TC2: KPI CSV — BE-79 ustunlari va formati, qiymatlar ekrandagi bilan bir xil; admin server fayli bilan mos', async ({ page, browser }) => {
  await signIn(page, SUPERVISOR);
  await page.goto('/supervisor/operators?tab=report&davr=last7');
  await expect(page.getByTestId('operators-table').getByTestId('operator-row')).toHaveCount(12);
  const screen = byId(await screenRows(page));
  const total = await totalCells(page);

  await page.getByTestId('report-export').click();
  const dialog = page.getByTestId('report-export-dialog');
  await expect(dialog).toContainText('Oxirgi 7 kun (08.01–14.01.2027)');
  await expect(dialog).toContainText('Operatorlar kesimi');
  await expect(dialog).toContainText('12 qator va jami');
  await expect(dialog).toContainText('Faylda faqat jamoangiz operatorlari va jamlangan sonlar');
  await expect(dialog).toContainText('Upsell ustunlari hozircha bo‘sh');
  await dialog.getByRole('button', { name: 'Bekor qilish' }).click();
  const file = await exportCsv(page);
  expect(file.suggestedFilename()).toBe('operatorlar-kpi_2027-01-08_2027-01-14.csv');
  const csv = await csvOf(file);
  expect(csv.header).toBe(BE79_HEADER);
  const columns = csv.header.split(';');
  expect(columns).toHaveLength(13);
  const operators = csv.rows.slice(0, -1);
  const jami = csv.rows.at(-1) ?? [];
  expect(operators).toHaveLength(screen.size);

  // Har fayl qatori = ekrandagi shu operator qatori (ustun ma'nosi bo'yicha).
  for (const line of operators) {
    expect(line).toHaveLength(13);
    const [id, name, attempts, worked, confirmed, delivered, refused, approve, sale, firstCall, upsell, bonus, bonusCount] = line;
    const row = screen.get(id);
    expect(row, `${id} ekranda bor`).toBeDefined();
    if (!row) continue;
    const [sAttempts, sConfirmed, sApprove, sSale, sRefused, sFirstCall, sUpsell, sBonus] = row.cells;
    expect(name.split(' ')[0]).toBe(row.name.split(' ')[0]);
    expect(digits(sAttempts)).toBe(attempts);
    expect(digits(sConfirmed)).toBe(confirmed);
    expect(sApprove).toBe(`${approve}% ${confirmed} / ${worked}`);
    const finished = Number(delivered) + Number(refused);
    expect(sSale).toBe(finished ? `${sale}% ${delivered} / ${String(finished)}` : '—');
    expect(finished ? sRefused.endsWith(`${refused} / ${String(finished)}`) : sRefused === '—').toBe(true);
    expect(digits(sFirstCall)).toBe(firstCall);
    // Upsell — nazoratchiga hali berilmaydi: ekranda «—», faylda bo'sh.
    expect([sUpsell, sBonus]).toEqual(['—', '—']);
    expect([upsell, bonus, bonusCount]).toEqual(['', '', '']);
  }
  // «Jami» qatori — jadvaldagi jamoa jami.
  expect(jami.slice(0, 2)).toEqual(['Jami', '']);
  expect(jami[2]).toBe(digits(total[0]));
  expect(jami[4]).toBe(digits(total[1]));
  expect(total[2]).toBe(`${jami[7]}% ${jami[4]} / ${jami[3]}`);
  expect(total[3]).toBe(`${jami[8]}% ${jami[5]} / ${String(Number(jami[5]) + Number(jami[6]))}`);
  expect(digits(total[5])).toBe(jami[9]);

  // Admin server fayli (BE-79) shu davr uchun: sarlavha va 10 ta son ustuni bir xil; farqi — upsell (adminda bor).
  const admin = await secondUser(browser, ADMIN);
  try {
    await admin.page.goto('/admin/reports/operators?davr=last7');
    await expect(admin.page.getByTestId('operators-table').getByTestId('operator-row')).toHaveCount(12);
    const request = admin.page.waitForRequest((item) => item.url().includes('/api/v1/admin/metrics/operators/export'));
    const adminFile = await exportCsv(admin.page);
    const url = new URL((await request).url());
    expect([...url.searchParams.keys()].sort()).toEqual(['from', 'to']);
    expect(adminFile.suggestedFilename()).toBe('operatorlar-kpi_2027-01-08_2027-01-14.csv');
    const server = await csvOf(adminFile);
    expect(server.header).toBe(csv.header);
    expect(server.rows.map((line) => line.slice(0, 10))).toEqual(csv.rows.map((line) => line.slice(0, 10)));
    expect(server.rows.at(-1)?.slice(10)).toEqual(['', '0', '0']);
  } finally {
    await admin.close();
  }
});

test('admin: KPI fayli serverdan — xato oynada ko‘rinadi, fayl berilmaydi; qayta urinishda yuklanadi', async ({ page }) => {
  await signIn(page, ADMIN);
  let fail = true;
  await page.route('**/api/v1/admin/metrics/operators/export?*', (route) => (fail
    ? route.fulfill({ status: 503, json: { statusCode: 503, errorCode: 'SERVICE_UNAVAILABLE', message: 'Audit yozilmadi — eksport berilmadi' } })
    : route.fallback()));
  await page.goto('/admin/reports/operators?davr=last7');
  await page.getByTestId('report-export').click();
  const dialog = page.getByTestId('report-export-dialog');
  await expect(dialog).toContainText('eksport audit jurnaliga yoziladi');
  await dialog.getByRole('button', { name: 'Yuklab olish' }).click();
  await expect(dialog.getByTestId('report-export-error')).toHaveText('Fayl berilmadi: Audit yozilmadi — eksport berilmadi');
  fail = false;
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Yuklab olish' }).click();
  expect((await download).suggestedFilename()).toBe('operatorlar-kpi_2027-01-08_2027-01-14.csv');
  await expect(dialog).toHaveCount(0);
});

test('bo‘sh davr: jamoada operator yo‘q — «Bu davrda ma’lumot yo‘q», fayl faqat sarlavha va jami', async ({ page }) => {
  for (const account of allMockAccounts()) if (account.staff?.teamId === 'T-1') account.staff.teamId = null;
  await signIn(page, SUPERVISOR);
  await page.goto('/supervisor/operators?tab=report&davr=last7');
  const report = page.getByTestId('operators-report');
  await expect(report.getByTestId('report-empty')).toContainText('Bu davrda ma’lumot yo‘q');
  await expect(report.getByRole('heading')).toHaveText('Operatorlar');
  await expect(page.getByTestId('operators-kpi')).toHaveCount(0);
  const csv = await csvOf(await exportCsv(page));
  expect(csv.header).toBe(BE79_HEADER);
  expect(csv.rows).toEqual([['Jami', '', '0', '0', '0', '0', '0', '', '', '', '', '', '']]);

  // Davrni kengaytirish (.holatlar «Bo‘sh»): 7 kundan «Oxirgi 30 kun», bugundan «Oxirgi 7 kun».
  await report.getByTestId('report-widen').click();
  await expect(page).toHaveURL(/davr=last30/);
  await expect(page.getByTestId('period-pill')).toContainText('Oxirgi 30 kun');
  await expect(page.getByTestId('operators-report').getByTestId('report-empty')).toBeVisible();
  await expect(page.getByTestId('report-widen')).toHaveCount(0);
  await page.goto('/supervisor/operators?tab=report&davr=today');
  await expect(page.getByTestId('operators-report').getByTestId('report-empty')).toBeVisible();
  await expect(page.getByTestId('report-widen')).toHaveText('Oxirgi 7 kun');
});

test('jamoa biriktirilmagan nazoratchi: izoh, eksport yo‘q', async ({ page }) => {
  db.teams.splice(0, db.teams.length);
  await signIn(page, SUPERVISOR);
  await page.goto('/supervisor/operators?tab=report');
  await expect(page.getByTestId('operators-no-team')).toContainText('Sizga hali jamoa biriktirilmagan');
  await expect(page.getByTestId('operators-no-team').getByRole('heading')).toHaveText('Operatorlar');
  await expect(page.getByTestId('report-export')).toHaveCount(0);
  await expect(page.getByTestId('operators-kpi')).toHaveCount(0);
});

test('huquq: hisobot va API faqat nazoratchiga (403), KPI server fayli faqat admin', async ({ page }) => {
  const call = async (path: string, phone: string | null, headers: Record<string, string> = { 'X-Requested-With': 'XMLHttpRequest' }) => {
    const response = await getResponse(handlers, new Request(`http://localhost/api/v1${path}`, { headers: { ...headers, ...(phone ? { authorization: `Bearer mock.${phone}` } : {}) } }));
    return { status: response?.status, body: (await response?.clone().text()) ?? '' };
  };
  const metrics = `/supervisor/metrics?from=2027-01-08&to=${TODAY}&groupBy=OPERATOR`;
  const kpi = `/admin/metrics/operators/export?from=2027-01-08&to=${TODAY}`;
  // BE-55: faqat SUPERVISOR (admin ham 403 — u o'z hisobotini `/admin/metrics` dan oladi).
  expect((await call(metrics, SUPERVISOR)).status).toBe(200);
  for (const phone of ['900000003', ADMIN, '900000008', '900000006', '900000005', '900000001', '900000009']) {
    expect((await call(metrics, phone)).status, phone).toBe(403);
  }
  expect((await call(metrics, null)).status).toBe(401);
  // BE-79: ADMIN va SUPERADMIN; nazoratchi va operatorga 403; ortiqcha parametr — 400 (massiv xabar).
  expect((await call(kpi, ADMIN)).status).toBe(200);
  expect((await call(kpi, '900000008')).status).toBe(200);
  for (const phone of [SUPERVISOR, '900000003', '900000006']) expect((await call(kpi, phone)).status, phone).toBe(403);
  const extra = await call(`${kpi}&groupBy=OPERATOR`, ADMIN);
  expect(extra.status).toBe(400);
  expect(JSON.parse(extra.body)).toMatchObject({ message: ['property groupBy should not exist'] });
  expect(JSON.parse((await call(`/admin/metrics/operators/export?from=${TODAY}&to=2027-01-08`, ADMIN)).body)).toMatchObject({ statusCode: 400, message: 'from to dan katta' });

  // Sahifa: operator va admin «Operatorlar → Hisobot»ni ocha olmaydi.
  await signIn(page, '900000003');
  await page.goto('/supervisor/operators?tab=report');
  await expect(page.getByTestId('forbidden-page')).toBeVisible();
  await expect(page.getByTestId('supervisor-report')).toHaveCount(0);
});

for (const width of [390, 360]) {
  test(`telefon ${String(width)}: kartalar, «⋮» eksport, gorizontal toshish yo‘q`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await signIn(page, SUPERVISOR);
    await page.goto('/supervisor/operators?tab=report');
    const cards = page.getByTestId('operators-cards');
    await expect(cards.locator('li')).toHaveCount(12);
    // .holatlar «Telefon, 390» (bugun): Urinishlar · Tasdiq / Birinchi qo'ng'iroq · Sotilish.
    const temur = cards.locator('li').filter({ hasText: 'Temur K.' });
    await expect(temur).toContainText('8 tasdiq');
    await expect(temur.locator('dt')).toHaveText(['Urinishlar', 'Tasdiq', 'Birinchi qo‘ng‘iroq', 'Sotilish']);
    await expect(temur).toContainText('47% · 8 / 17');
    await expect(page.getByTestId('operators-total').locator('dt')).toHaveText(['Jamoa', 'Tasdiq', 'Birinchi qo‘ng‘iroq']);
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await overflow()).toBeLessThanOrEqual(0);

    await page.goto('/supervisor/operators?tab=report&davr=last7');
    await expect(temur.locator('dt')).toHaveText(['Urinishlar', 'Tasdiq', 'Sotilish', 'Mijoz olmadi', 'Birinchi qo‘ng‘iroq', 'Bonus']);
    await expect(page.getByTestId('operators-total').locator('dt').first()).toHaveText('Jamoa · 12 operator');
    const exportButton = page.getByTestId('report-export');
    await expect(exportButton).toHaveAccessibleName('Eksport');
    expect(await overflow()).toBeLessThanOrEqual(0);
    await exportButton.click();
    await expect(page.getByTestId('report-export-dialog')).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(0);
  });
}
