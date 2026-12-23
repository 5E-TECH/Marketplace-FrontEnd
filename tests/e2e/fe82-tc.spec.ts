import { expect, test, type BrowserContext, type Page, type Response } from '@playwright/test';
import { addMockElchiTransfer } from '../../src/mocks/handlers/financeAccounts';
import { openStaffLogin } from './support/auth';
import { fixClock } from './support/clock';
import { findClippedBlocks } from './support/layout';
import { installMockApi } from './support/mockApi';
import { mainNav } from './support/shell';

/**
 * FE-82 «Moliya paneli» (sahifalar ro'yxati №230 `moliya-panel`, TZ 6.8 MOL-9) — kartadagi TC1–TC4 va «Real vaqtda»
 * mezoni. Real API lar (mock — backend aynan): `GET /admin/finance/accounts`, `…/elchi-account?from&to` (BE-62),
 * `…/withdrawals` (BE-32). Taklif (docs/api-taklif/fe-82-moliya-paneli.md): `GET /admin/finance/panel?from&to`;
 * cookie `mockFinancePanel=missing` — haqiqiy backend kabi 404 «Cannot GET».
 * Vaqt — 16.12.2026 12:00 (Toshkent): sukut davri «Oxirgi 7 kun» = 10.12–16.12.2026.
 */
fixClock();
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  await installMockApi(context);
});

const FINANCE = '900000006';
const ADMIN = '900000007';
const SUPERADMIN = '900000008';
const TODAY = '2026-12-16';
const BASE = '/api/v1/admin/finance';
const BALANCE_TYPES = ['AFFILIATE', 'WHOLESALER', 'PLATFORM_SERVICE', 'CALL_CENTER', 'TAX'] as const;

interface Flow {
  inflow: { elchi: number; other: number };
  outflow: { affiliatePayouts: number; wholesalerPayouts: number; other: number };
  net: number;
}
interface Panel {
  from: string;
  to: string;
  cashFlow: { rows: Array<Flow & { day: string }>; totals: Flow };
  withdrawals: { paidCount: number; paidAmount: number; paidNet: number; medianHours: number | null };
}
interface Day { day: string; transferAt: string | null; elchiTotal: number; openDiff: number; diffCount: number; orders: number }
interface Money { count: number; amount: number }
interface Elchi {
  awaiting: Money & { buckets: Array<Money & { bucket: string }>; late: Money; notYetDue: Money };
  balance: { balance: number };
  transfers: { from: string; to: string; days: Day[] };
}
interface Accounts { types: Array<{ type: string; hold: number; available: number; balance: number; accountCount: number }> }
interface Withdrawal { amount: number; netAmount: number; status: string; createdAt: string }
interface Body<T> { statusCode?: number; message?: unknown; errorCode?: string; data?: T }

async function signIn(page: Page, phone = FINANCE) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function scenario(context: BrowserContext, cookies: Record<string, string>) {
  await context.addCookies(Object.entries(cookies).map(([name, value]) => ({ name, value, url: test.info().project.use.baseURL })));
}

/** Sessiya bilan API (brauzer orqali — mock ushlaydi). */
async function api<T>(page: Page, path: string): Promise<{ status: number; body: Body<T> }> {
  return page.evaluate(async (url) => {
    const response = await fetch(url);
    return { status: response.status, body: (await response.json()) as Body<T> };
  }, path);
}

const isGet = (path: string, from?: string) => (response: Response) => {
  const url = new URL(response.url());
  return response.request().method() === 'GET' && url.pathname === `${BASE}/${path}` && (from === undefined || url.searchParams.get('from') === from);
};
const dataOf = async <T,>(response: Response) => ((await response.json()) as Body<T>).data as T;

/** «1 316 000», «−4 000» (ekrandagi ko'rinish). */
const spaced = (value: number) => Math.abs(value).toLocaleString('en-US').replaceAll(',', ' ');
const signed = (value: number) => `${value < 0 ? '−' : ''}${spaced(value)}`;
const inflowOf = (flow: Flow) => flow.inflow.elchi + flow.inflow.other;
const outflowOf = (flow: Flow) => flow.outflow.affiliatePayouts + flow.outflow.wholesalerPayouts + flow.outflow.other;
const arrived = (days: readonly Day[]) => days.filter((day) => day.transferAt);
const transferSum = (days: readonly Day[]) => arrived(days).reduce((total, day) => total + day.elchiTotal, 0);
/** «5 soat 7 daq» / «45 daq» (`formatMinutes`). */
const duration = (hours: number) => {
  const minutes = Math.round(hours * 60);
  if (minutes < 60) return `${minutes} daq`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} soat ${m} daq` : `${h} soat`;
};

/** Panelni ochadi va birinchi javoblarni qaytaradi. */
async function openPanel(page: Page, url = '/finance/panel') {
  const panel = page.waitForResponse(isGet('panel'));
  const elchi = page.waitForResponse(isGet('elchi-account'));
  const accounts = page.waitForResponse(isGet('accounts'));
  await page.goto(url);
  await expect(page.getByTestId('finance-panel')).toBeVisible();
  return { panel: await panel, elchi: await elchi, accounts: await accounts };
}

/** Ochiq yechish so'rovlari — API dan (REQUESTED, APPROVED, PAYING). */
async function openWithdrawals(page: Page): Promise<Withdrawal[]> {
  const items: Withdrawal[] = [];
  for (const status of ['REQUESTED', 'APPROVED', 'PAYING']) {
    const { body } = await api<{ items: Withdrawal[] }>(page, `${BASE}/withdrawals?status=${status}&page=1&limit=100`);
    items.push(...(body.data?.items ?? []));
  }
  return items;
}

const flowTable = (page: Page) => page.getByTestId('fpn-flow-table');
async function showTable(page: Page) {
  await page.getByTestId('fpn-flow').getByRole('radio', { name: 'Jadval' }).click();
  await expect(flowTable(page)).toBeVisible();
}
const cellsOf = (page: Page, day: string) => flowTable(page).locator(`tr[data-day="${day}"] td`);

test('menyu: FINANCE «Moliya» bo‘limida birinchi band — «Moliya paneli»', async ({ page }) => {
  await signIn(page);
  const links = mainNav(page).getByRole('link');
  await expect(links.first()).toHaveText('Moliya paneli');
  await expect(links.first()).toHaveAttribute('href', '/finance/panel');
  await links.first().click();
  await expect(page).toHaveURL(/\/finance\/panel$/);
  await expect(page.getByTestId('finance-panel')).toBeVisible();
  await expect(mainNav(page).locator('[aria-current="page"]')).toHaveText('Moliya paneli');
});

test('TC1: panel sonlari API bilan bir xil (pul oqimi, KPI, Elchi bloki, qoldiqlar, ochiq so‘rovlar)', async ({ page }) => {
  await signIn(page);
  const responses = await openPanel(page);
  const panel = await dataOf<Panel>(responses.panel);
  const elchi = await dataOf<Elchi>(responses.elchi);
  const accounts = await dataOf<Accounts>(responses.accounts);
  expect([panel.from, panel.to]).toEqual(['2026-12-10', TODAY]);
  expect([elchi.transfers.from, elchi.transfers.to]).toEqual(['2026-12-10', TODAY]);
  // Taklif: Elchi kirimi — aynan `elchi-account.transfers` (o'tkazma kelgan kunda `elchiTotal`).
  expect(panel.cashFlow.totals.inflow.elchi).toBe(transferSum(elchi.transfers.days));
  expect(panel.cashFlow.rows.map((row) => row.day)).toEqual(['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', TODAY]);

  // KPI
  const transfers = arrived(elchi.transfers.days);
  expect(transfers.length).toBeGreaterThan(0);
  await expect(page.getByTestId('fpn-kpi-transfers')).toContainText(`${spaced(transferSum(elchi.transfers.days))} so‘m`);
  await expect(page.getByTestId('fpn-kpi-transfers')).toContainText(`${transfers.length} ta o‘tkazma`);
  await expect(page.getByTestId('fpn-kpi-outflow')).toContainText(`${spaced(outflowOf(panel.cashFlow.totals))} so‘m`);
  await expect(page.getByTestId('fpn-kpi-outflow')).toContainText(`sotuvchilarga ${spaced(panel.cashFlow.totals.outflow.affiliatePayouts)}`);
  const diffDays = elchi.transfers.days.filter((day) => day.diffCount > 0);
  const diff = diffDays.reduce((total, day) => total + day.openDiff, 0);
  expect(diff).toBe(-4000);
  await expect(page.getByTestId('fpn-kpi-diff')).toContainText(`${signed(diff)} so‘m`);
  await expect(page.getByTestId('fpn-kpi-diff')).toContainText(`${diffDays.length} kunda ochiq farq`);
  await expect(page.getByTestId('fpn-kpi-diff')).toContainText('Maqsad: 0 so‘m');
  await expect(page.getByTestId('fpn-kpi-diff').getByTestId('status-chip')).toHaveText('Farq bor');
  await expect(page.getByTestId('fpn-kpi-diff').getByRole('link')).toHaveAttribute('href', `/finance?kun=${diffDays[0].day}`);
  const { medianHours, paidCount } = panel.withdrawals;
  expect(paidCount).toBeGreaterThan(0);
  expect(medianHours).not.toBeNull();
  await expect(page.getByTestId('fpn-kpi-payout')).toContainText(duration(medianHours ?? 0));
  await expect(page.getByTestId('fpn-kpi-payout')).toContainText(`median · ${paidCount} ta to‘langan so‘rov`);
  await expect(page.getByTestId('fpn-kpi-payout')).toContainText('Maqsad: ≤ 24 soat');

  // Pul oqimi: grafik — har kun ustuni, jadval — server qatorlari va jami.
  await expect(page.getByTestId('fpn-flow-chart').getByTestId('fpn-flow-day')).toHaveCount(7);
  await expect(page.getByTestId('fpn-flow')).toContainText(`Kirim ${spaced(inflowOf(panel.cashFlow.totals))}`);
  await showTable(page);
  for (const row of panel.cashFlow.rows) {
    await expect(cellsOf(page, row.day).nth(1)).toHaveText(spaced(row.inflow.elchi));
    await expect(cellsOf(page, row.day).nth(3)).toHaveText(spaced(row.outflow.affiliatePayouts));
    await expect(cellsOf(page, row.day).nth(4)).toHaveText(spaced(row.outflow.wholesalerPayouts));
    await expect(cellsOf(page, row.day).nth(6)).toHaveText(signed(row.net));
  }
  const totals = cellsOf(page, 'total');
  await expect(totals.nth(0)).toHaveText('Jami, 7 kun');
  await expect(totals.nth(1)).toHaveText(spaced(panel.cashFlow.totals.inflow.elchi));
  await expect(totals.nth(3)).toHaveText(spaced(panel.cashFlow.totals.outflow.affiliatePayouts));
  await expect(totals.nth(6)).toHaveText(signed(panel.cashFlow.totals.net));
  // O'tkazma vaqti va posilkalar soni — Elchi hisobi kunlaridan.
  const last = transfers.sort((a, b) => b.day.localeCompare(a.day))[0];
  await expect(cellsOf(page, last.day).nth(7)).toContainText(`${last.orders} posilka`);

  // Elchi bloki
  await expect(page.getByTestId('fpn-elchi-awaiting')).toHaveText(`${spaced(elchi.awaiting.amount)} so‘m`);
  await expect(page.getByTestId('fpn-elchi-awaiting-count')).toContainText(`${elchi.awaiting.count} posilka`);
  for (const bucket of elchi.awaiting.buckets) {
    await expect(page.getByTestId(`fpn-elchi-bucket-${bucket.bucket}`)).toContainText(`${spaced(bucket.amount)} so‘m`);
    await expect(page.getByTestId(`fpn-elchi-bucket-${bucket.bucket}`)).toContainText(`${bucket.count} posilka`);
  }
  await expect(page.getByTestId('fpn-elchi-period')).toContainText(`${spaced(transferSum(elchi.transfers.days))} so‘m`);
  await expect(page.getByTestId('fpn-elchi-balance')).toContainText(`${signed(elchi.balance.balance)} so‘m`);

  // Qoldiqlar — hisob turlari (kesh qoldiqlari)
  for (const type of BALANCE_TYPES) {
    const item = accounts.types.find((entry) => entry.type === type);
    expect(item, type).toBeTruthy();
    await expect(page.getByTestId(`fpn-balance-${type}-hold`)).toHaveText(`${signed(item?.hold ?? 0)} so‘m`);
    await expect(page.getByTestId(`fpn-balance-${type}-available`)).toHaveText(`${signed(item?.available ?? 0)} so‘m`);
  }
  await expect(page.getByTestId('fpn-balance-ELCHI')).toHaveCount(0);
  await expect(page.getByTestId('fpn-balance-COD_CLEARING')).toHaveCount(0);
  const open = await openWithdrawals(page);
  expect(open.length).toBeGreaterThan(0);
  await expect(page.getByTestId('fpn-balance-open')).toContainText(`${spaced(open.reduce((total, item) => total + item.amount, 0))} so‘m`);
  await expect(page.getByTestId('fpn-balance-open')).toContainText(`${open.length} ta ochiq yechish so‘rovi`);
  await expect(page.getByTestId('fpn-balance-open-net')).toHaveText(`${spaced(open.reduce((total, item) => total + item.netAmount, 0))} so‘m`);
  const overdue = open.filter((item) => Date.now() - Date.parse(item.createdAt) > 24 * 3_600_000).length;
  await expect(page.getByTestId('fpn-balance-open-overdue')).toHaveText(`${overdue} ta so‘rov`);

  // «Real vaqtda» belgisi
  await expect(page.getByTestId('live-status')).toHaveText(/Real vaqtda yangilanadi · \d{2}:\d{2}/);
});

test('TC2: davr filtri — so‘rov parametrlari, URL va sonlar yangilanadi', async ({ page }) => {
  await signIn(page);
  await openPanel(page);
  await expect(page.getByTestId('period-pill')).toHaveText(/Oxirgi 7 kun \(10\.12–16\.12\.2026\)/);

  // «Oxirgi 30 kun»
  const panel30 = page.waitForResponse(isGet('panel', '2026-11-17'));
  const elchi30 = page.waitForResponse(isGet('elchi-account', '2026-11-17'));
  await page.getByTestId('period-pill').click();
  const dialog = page.getByTestId('period-dialog');
  await dialog.getByRole('menuitemradio', { name: 'Oxirgi 30 kun' }).click();
  await dialog.getByRole('button', { name: 'Qo‘llash' }).click();
  const [panelResponse, elchiResponse] = await Promise.all([panel30, elchi30]);
  for (const response of [panelResponse, elchiResponse]) {
    const params = new URL(response.url()).searchParams;
    expect([...params.keys()].sort()).toEqual(['from', 'to']);
    expect([params.get('from'), params.get('to')]).toEqual(['2026-11-17', TODAY]);
  }
  const panel = await dataOf<Panel>(panelResponse);
  const elchi = await dataOf<Elchi>(elchiResponse);
  expect(panel.cashFlow.rows).toHaveLength(30);
  await expect(page).toHaveURL(/davr=last30/);
  await expect(page.getByTestId('period-pill')).toHaveText(/Oxirgi 30 kun \(17\.11–16\.12\.2026\)/);
  await expect(page.getByTestId('fpn-kpi-transfers')).toContainText(`${spaced(transferSum(elchi.transfers.days))} so‘m`);
  await expect(page.getByTestId('fpn-kpi-transfers')).toContainText(`${arrived(elchi.transfers.days).length} ta o‘tkazma`);
  await expect(page.getByTestId('fpn-kpi-outflow')).toContainText(`${spaced(outflowOf(panel.cashFlow.totals))} so‘m`);
  await expect(page.getByTestId('fpn-flow-chart').getByTestId('fpn-flow-day')).toHaveCount(30);
  await showTable(page);
  await expect(cellsOf(page, 'total').nth(0)).toHaveText('Jami, 30 kun');
  await expect(cellsOf(page, 'total').nth(1)).toHaveText(spaced(panel.cashFlow.totals.inflow.elchi));

  // «Boshqa davr»: kalendardan 10.12–12.12.
  const panelCustom = page.waitForResponse(isGet('panel', '2026-12-10'));
  const elchiCustom = page.waitForResponse(isGet('elchi-account', '2026-12-10'));
  await page.getByTestId('period-pill').click();
  await dialog.getByRole('button', { name: '10.12.2026' }).click();
  await dialog.getByRole('button', { name: '12.12.2026' }).click();
  await expect(dialog.getByRole('button', { name: '17.12.2026' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Qo‘llash' }).click();
  const [customPanel, customElchi] = await Promise.all([panelCustom, elchiCustom]);
  expect(new URL(customPanel.url()).searchParams.get('to')).toBe('2026-12-12');
  expect(new URL(customElchi.url()).searchParams.get('to')).toBe('2026-12-12');
  const custom = await dataOf<Panel>(customPanel);
  await expect(page).toHaveURL(/davr=custom&dan=2026-12-10&gacha=2026-12-12/);
  await expect(flowTable(page).locator('tbody tr')).toHaveCount(4);
  await expect(cellsOf(page, 'total').nth(0)).toHaveText('Jami, 3 kun');
  await expect(cellsOf(page, 'total').nth(6)).toHaveText(signed(custom.cashFlow.totals.net));

  // URL dagi davr qayta yuklashda saqlanadi.
  const reloaded = page.waitForResponse(isGet('panel', '2026-12-10'));
  await page.reload();
  await reloaded;
  await expect(page.getByTestId('period-pill')).toHaveText(/Boshqa davr \(10\.12–12\.12\.2026\)/);
});

test('TC3: 360 px — bloklar sig‘adi, sahifa yonga surilmaydi', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signIn(page);
  await openPanel(page);
  for (const id of ['fpn-kpi-transfers', 'fpn-kpi-outflow', 'fpn-kpi-diff', 'fpn-kpi-payout', 'fpn-flow', 'fpn-elchi', 'fpn-balances']) {
    await expect(page.getByTestId(id)).toBeVisible();
  }
  await expect(page.getByTestId('fpn-balance-AFFILIATE')).toBeVisible();
  expect(await findClippedBlocks(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  // KPI — bitta ustun, hammasi ekranda.
  const boxes = await Promise.all(['fpn-kpi-transfers', 'fpn-kpi-outflow', 'fpn-kpi-diff', 'fpn-kpi-payout'].map((id) => page.getByTestId(id).boundingBox()));
  const lefts = new Set(boxes.map((box) => Math.round(box?.x ?? -1)));
  expect(lefts.size).toBe(1);
  for (const box of boxes) expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(360);
  // Grafik o'z oynasida suriladi (sahifa emas), jadval ham.
  const chart = await page.getByTestId('fpn-flow-chart').boundingBox();
  expect((chart?.x ?? 0) + (chart?.width ?? 999)).toBeLessThanOrEqual(360);
  await showTable(page);
  expect(await findClippedBlocks(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('TC4: Elchi o‘tkazmasi kiritildi → panel qayta yuklanmasdan yangilanadi (oynaga qaytish va 30 soniyalik so‘rov)', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  const responses = await openPanel(page);
  const elchi = await dataOf<Elchi>(responses.elchi);
  const panel = await dataOf<Panel>(responses.panel);
  const awaiting = elchi.awaiting;
  const transfersBefore = transferSum(elchi.transfers.days);
  await expect(page.getByTestId('fpn-elchi-awaiting')).toHaveText(`${spaced(awaiting.amount)} so‘m`);
  await showTable(page);
  await expect(cellsOf(page, TODAY).nth(1)).toHaveText('0');
  await expect(cellsOf(page, TODAY).nth(7)).toHaveText('o‘tkazma yo‘q');
  await page.evaluate(() => { (window as unknown as { fe82Marker?: number }).fe82Marker = 1; });

  // 1) Elchi o'tkazmasi keldi; foydalanuvchi oynaga qaytdi — darhol yangilanadi.
  const first = addMockElchiTransfer();
  expect(first.day).toBe(TODAY);
  const refreshed = page.waitForResponse(isGet('elchi-account'));
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  await refreshed;
  await expect(page.getByTestId('fpn-elchi-awaiting')).toHaveText(`${spaced(awaiting.amount - first.amount)} so‘m`);
  await expect(page.getByTestId('fpn-elchi-awaiting-count')).toContainText(`${awaiting.count - 1} posilka`);
  await expect(page.getByTestId('fpn-kpi-transfers')).toContainText(`${spaced(transfersBefore + first.amount)} so‘m`);
  await expect(cellsOf(page, TODAY).nth(1)).toHaveText(spaced(first.amount));
  await expect(cellsOf(page, TODAY).nth(7)).toContainText('1 posilka');
  await expect(cellsOf(page, 'total').nth(1)).toHaveText(spaced(panel.cashFlow.totals.inflow.elchi + first.amount));
  await expect(cellsOf(page, 'total').nth(6)).toHaveText(signed(panel.cashFlow.totals.net + first.amount));

  // 2) Yana bitta o'tkazma — hech narsa bosilmaydi: 30 soniyalik so'rov o'zi olib keladi.
  const second = addMockElchiTransfer();
  await expect(page.getByTestId('fpn-elchi-awaiting')).toHaveText(`${spaced(awaiting.amount - first.amount - second.amount)} so‘m`, { timeout: 45_000 });
  await expect(page.getByTestId('fpn-kpi-transfers')).toContainText(`${spaced(transfersBefore + first.amount + second.amount)} so‘m`);
  await expect(cellsOf(page, TODAY).nth(1)).toHaveText(spaced(first.amount + second.amount));
  await expect(cellsOf(page, TODAY).nth(7)).toContainText('2 posilka');
  await expect(page.getByTestId('live-status')).toHaveText(/Real vaqtda yangilanadi · \d{2}:\d{2}/);

  // Sahifa qayta yuklanmagan.
  expect(await page.evaluate(() => (window as unknown as { fe82Marker?: number }).fe82Marker)).toBe(1);
});

test('taklif yo‘li yo‘q (404): chiqim va muddat «server hali bermaydi», qolgan bloklar real API dan', async ({ page, context }) => {
  await scenario(context, { mockFinancePanel: 'missing' });
  await signIn(page);
  const responses = await openPanel(page);
  expect(responses.panel.status()).toBe(404);
  expect(((await responses.panel.json()) as Body<never>).message).toBe('Cannot GET /api/v1/admin/finance/panel');
  const elchi = await dataOf<Elchi>(responses.elchi);

  await expect(page.getByTestId('fpn-outflow-missing')).toHaveText('Chiqimlarni server hali bermaydi');
  await expect(page.getByTestId('fpn-payout-missing')).toHaveText('Muddatni server hali bermaydi');
  await expect(page.getByTestId('fpn-flow-missing')).toContainText('server hali bermaydi');
  // Grafik — faqat real Elchi o'tkazmalari; soxta chiqim yo'q.
  await expect(page.getByTestId('fpn-kpi-transfers')).toContainText(`${spaced(transferSum(elchi.transfers.days))} so‘m`);
  await showTable(page);
  await expect(flowTable(page).locator('thead th')).toHaveText(['Kun', 'Elchi o‘tkazmasi', 'O‘tkazma']);
  for (const day of elchi.transfers.days) {
    await expect(cellsOf(page, day.day).nth(1)).toHaveText(spaced(day.transferAt ? day.elchiTotal : 0));
  }
  await expect(cellsOf(page, 'total').nth(1)).toHaveText(spaced(transferSum(elchi.transfers.days)));
  await expect(page.getByTestId('fpn-elchi-awaiting')).toHaveText(`${spaced(elchi.awaiting.amount)} so‘m`);
  await expect(page.getByTestId('fpn-balance-AFFILIATE')).toBeVisible();
  await expect(page.getByTestId('stale-banner')).toHaveCount(0);
  await expect(page.getByTestId('live-status')).toHaveText(/Real vaqtda yangilanadi/);
  await expect(page.getByTestId('finance-panel')).not.toContainText(/BE-|FE-|MOL-|TZ|taklif|EQ-/);
});

test('taklif yo‘li 500: pul oqimida xato va «Qayta urinish», boshqa bloklar ishlaydi', async ({ page, context }) => {
  await scenario(context, { mockFinancePanel: 'error' });
  await signIn(page);
  await page.goto('/finance/panel');
  await expect(page.getByTestId('fpn-flow')).toContainText('Pul oqimi yuklanmadi', { timeout: 15_000 });
  await expect(page.getByTestId('fpn-outflow-missing')).toHaveText('Pul oqimi yuklanmadi');
  await expect(page.getByTestId('fpn-flow')).toContainText('Panelning qolgan bloklari ishlashda davom etadi.');
  await expect(page.getByTestId('fpn-kpi-transfers')).toContainText('so‘m');
  await expect(page.getByTestId('fpn-elchi-awaiting')).toBeVisible();
  await expect(page.getByTestId('fpn-balance-AFFILIATE')).toBeVisible();

  // Server tiklandi — «Qayta urinish» blokni to'ldiradi (sahifa yangilanmaydi).
  await scenario(context, { mockFinancePanel: '' });
  await page.getByTestId('fpn-flow').getByRole('button', { name: 'Qayta urinish' }).click();
  await expect(page.getByTestId('fpn-flow-chart')).toBeVisible();
  await expect(page.getByTestId('fpn-kpi-outflow')).toContainText('sotuvchilarga');
});

test('rollar: ADMIN — sahifa yopiq va taklif API 403', async ({ page }) => {
  await signIn(page, ADMIN);
  await page.goto('/finance/panel');
  await expect(page.getByTestId('forbidden-page')).toBeVisible();
  await expect(mainNav(page).getByRole('link', { name: 'Moliya paneli' })).toHaveCount(0);
  const denied = await api(page, `${BASE}/panel?from=2026-12-10&to=${TODAY}`);
  expect(denied.status).toBe(403);
  expect(denied.body.errorCode).toBe('FORBIDDEN');
});

test('rollar: SUPERADMIN panelni ochadi (menyusida yo‘q, havola bilan)', async ({ page }) => {
  await signIn(page, SUPERADMIN);
  const responses = await openPanel(page);
  expect([responses.panel.status(), responses.elchi.status(), responses.accounts.status()]).toEqual([200, 200, 200]);
  await expect(page.getByTestId('fpn-kpi-transfers')).toContainText('so‘m');
  await expect(page.getByTestId('fpn-balance-AFFILIATE')).toBeVisible();
  await expect(mainNav(page).getByRole('link', { name: 'Moliya paneli' })).toHaveCount(0);
});

test('taklif API qat’iy: parametrlar, davr chegarasi, jami = qatorlar yig‘indisi', async ({ page }) => {
  await signIn(page);
  const okResponse = await api<Panel>(page, `${BASE}/panel?from=2026-12-10&to=${TODAY}`);
  expect(okResponse.status).toBe(200);
  const panel = okResponse.body.data as Panel;
  const sum = (pick: (flow: Flow) => number) => panel.cashFlow.rows.reduce((total, row) => total + pick(row), 0);
  expect(panel.cashFlow.totals.inflow.elchi).toBe(sum((row) => row.inflow.elchi));
  expect(panel.cashFlow.totals.outflow.affiliatePayouts).toBe(sum((row) => row.outflow.affiliatePayouts));
  expect(panel.cashFlow.totals.net).toBe(sum((row) => row.net));
  for (const row of panel.cashFlow.rows) expect(row.net).toBe(inflowOf(row) - outflowOf(row));

  const missing = await api(page, `${BASE}/panel`);
  expect(missing.status).toBe(400);
  expect(missing.body.message).toEqual(expect.arrayContaining(['from should not be empty', 'to must match /^\\d{4}-\\d{2}-\\d{2}$/ regular expression']));
  const extra = await api(page, `${BASE}/panel?from=2026-12-10&to=${TODAY}&page=1`);
  expect(extra.status).toBe(400);
  expect(extra.body.message).toEqual(['property page should not exist']);
  const reversed = await api(page, `${BASE}/panel?from=${TODAY}&to=2026-12-10`);
  expect([reversed.status, reversed.body.message]).toEqual([400, 'from > to']);
  const long = await api(page, `${BASE}/panel?from=2025-12-01&to=${TODAY}`);
  expect([long.status, long.body.message]).toEqual([400, 'Davr 366 kundan oshmasin']);
});
