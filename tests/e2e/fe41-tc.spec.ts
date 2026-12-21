import { expect, test, type Browser, type Page } from '@playwright/test';
import { setMockNow } from '../../src/mocks/mockClock';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { setMockPaymentsClock } from '../../src/mocks/handlers/wholesalerPayments';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';
import { pageTitle } from './support/shell';

/**
 * FE-41 kartasi: optovik «Buyurtmalar» (optovik-buyurtmalar №242) va «Qaytgan tovar va brak» (№246 — chizilmagan),
 * backend BE-61 (b0e9ab7) shakli: qator — buyurtma × mahsulot, tablar Omborda / Yo'lda / Yetkazildi / Mijoz olmadi /
 * Mijoz qaytardi / Bekor qilindi, `/wholesaler/returns` (tur, bosqich, saralash, OT-aktlar).
 * TC1 — holat tabi faqat shu holatni ko'rsatadi; TC2 — brak akti PDF ochiladi; TC3 — 360 px; TC4 — yetkazilgan
 * buyurtma sotilganga kiradi, summa moliya bilan bir xil; TC5 — optovik boshqa optovik tovarini ko'rmaydi.
 * Mezonlar: 1 — sonlar API bilan bir xil; 2 — raqamlar panel (FE-23) sotilgan va qaytgan soni bilan bir xil (OPT-3).
 * Vaqt: 14.01.2027 14:37 (Toshkent) — sahifa va mock bir soatda.
 */
const NOW = Date.parse('2027-01-14T09:37:00Z');
const WEEK = { from: '2027-01-08', to: '2027-01-14' };

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context, page }) => {
  await installMockApi(context);
  setMockNow(NOW);
  setMockPaymentsClock(NOW);
  await page.clock.setFixedTime(NOW);
});

const money = (value: number) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

async function smsLogin(page: Page, phone = '900000002') {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/wholesaler(\/contract)?$/);
}

async function openOrders(page: Page, path = '/wholesaler/orders') {
  await smsLogin(page);
  await page.goto(path);
  await expect(pageTitle(page)).toHaveText('Buyurtmalar');
}

/** Sessiya cookie'si bilan API (brauzer orqali — mock ushlaydi). */
async function api<T>(page: Page, path: string): Promise<{ status: number; data: T; errorCode?: string; message?: unknown; details?: unknown }> {
  return page.evaluate(async (url) => {
    const response = await fetch(url);
    const json = (await response.json()) as { data: T; errorCode?: string; message?: unknown; details?: unknown };
    return { status: response.status, data: json.data, errorCode: json.errorCode, message: json.message, details: json.details };
  }, path);
}

type TabKey = 'ALL' | 'WAREHOUSE' | 'TRANSIT' | 'DELIVERED' | 'REFUSED' | 'RETURNED' | 'CANCELLED';
type Counts = Record<TabKey, number>;
interface OrderRow { orderId: string; orderNumber: string; productId: string; productName: string; quantity: number; regionName: string | null; status: TabKey; orderStatus: string; amount: number | null }
interface OrderPage { items: OrderRow[]; total: number; counts: Counts; units: Counts }
interface ReturnsPage { items: { orderNumber: string; productId: string; kind: string; stage: string }[]; total: number; counts: { ALL: number; REFUSED: number; CUSTOMER_RETURN: number }; acts: { number: string; status: string }[] }
interface Sales { delivered: number; refused: number; saleRate: number | null; credited: { amount: number; units: number }; inProgress: { warehouse: number; transit: number }; lifetime: { units: number; amount: number } }

const TABS: [string, TabKey][] = [['Hammasi', 'ALL'], ['Omborda', 'WAREHOUSE'], ['Yo‘lda', 'TRANSIT'], ['Yetkazildi', 'DELIVERED'], ['Mijoz olmadi', 'REFUSED'], ['Mijoz qaytardi', 'RETURNED'], ['Bekor qilindi', 'CANCELLED']];
const table = (page: Page) => page.getByTestId('orders-table');
const tab = (page: Page, name: string) => page.getByRole('tablist', { name: 'Buyurtma holatlari' }).getByRole('tab', { name: new RegExp(`^${name}`) });
const kpi = (page: Page, id: string) => page.getByTestId(`kpi-${id}`);
/** Jadval qatoridagi holat belgisi (4-ustun: Buyurtma, Mahsulot, Viloyat, Holat). */
const statusCells = (page: Page) => table(page).locator('tbody tr td:nth-child(4) [data-tone]');
const rowIds = (page: Page) => table(page).locator('tbody tr').evaluateAll((list) => list.map((row) => row.getAttribute('data-testid')?.replace('order-row-', '')));
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function expectStatuses(page: Page, allowed: string[]) {
  await expect(table(page).locator('tbody tr').first()).toBeVisible();
  const texts = await statusCells(page).allInnerTexts();
  expect(texts.length).toBeGreaterThan(0);
  for (const text of texts) expect(allowed).toContain(text.trim());
}

/** Butun ro'yxat (sahifalab, `limit` ≤ 100 — backend chegarasi). */
async function allRows(page: Page, query: string): Promise<OrderRow[]> {
  const rows: OrderRow[] = [];
  for (let next = 1; ; next += 1) {
    const response = await api<OrderPage>(page, `/api/v1/wholesaler/orders?${query}${query ? '&' : ''}page=${next}&limit=100`);
    expect(response.status).toBe(200);
    rows.push(...response.data.items);
    if (rows.length >= response.data.total || !response.data.items.length) return rows;
  }
}

test('TC1 Holat tabi → faqat shu holat: Omborda, Yo‘lda, Yetkazildi, Mijoz olmadi, Mijoz qaytardi, Bekor qilindi', async ({ page }) => {
  await openOrders(page, '/wholesaler/orders?product=501');
  // Simsiz quloqchinlar, 08.01–14.01.2027 — 102 / 8 / 3 / 62 / 27 / 1 / 1 (BE-61: «Qaytish» ikkiga bo'lingan).
  await expect(page.getByRole('navigation', { name: 'Buyurtmalar bo‘limlari' })).toContainText('Buyurtmalar102');
  for (const [name, count] of [['Hammasi', 102], ['Omborda', 8], ['Yo‘lda', 3], ['Yetkazildi', 62], ['Mijoz olmadi', 27], ['Mijoz qaytardi', 1], ['Bekor qilindi', 1]] as const) {
    await expect(tab(page, name)).toContainText(String(count));
  }
  // Tartib — backend kabi: buyurtma sanasi bo'yicha yangisi tepada.
  await expect(table(page).locator('tbody tr')).toHaveCount(10);
  const first = await api<OrderPage>(page, `/api/v1/wholesaler/orders?productId=501&from=${WEEK.from}&to=${WEEK.to}&limit=10`);
  expect(await rowIds(page)).toEqual(first.data.items.map((item) => `${item.orderNumber}-${item.productId}`));
  await expect(table(page).locator('tbody tr').first()).toContainText('L-1262');
  await expect(table(page).locator('tbody tr').first()).toContainText('bugun, 14:24');

  const cases: [string, string[], number][] = [
    ['Omborda', ['Tasdiqlandi', 'Yig‘ilmoqda', 'Qadoqlandi'], 8],
    ['Yo‘lda', ['Elchi’ga topshirildi', 'Yo‘lda'], 3],
    ['Yetkazildi', ['Yetkazildi', 'Pul o‘tkazildi', 'Yopildi', 'Qaytarish so‘raldi'], 62],
    ['Mijoz olmadi', ['Rad etildi', 'Qaytmoqda', 'Qaytib keldi'], 27],
    ['Mijoz qaytardi', ['Qaytmoqda', 'Qaytib keldi'], 1],
    ['Bekor qilindi', ['Bekor qilindi'], 1],
  ];
  for (const [name, allowed, count] of cases) {
    await tab(page, name).click();
    await expect(tab(page, name)).toHaveAttribute('aria-selected', 'true');
    await expect(page).toHaveURL(/tab=/);
    await expectStatuses(page, allowed);
    if (count <= 10) await expect(table(page).locator('tbody tr')).toHaveCount(count);
    else await expect(page.getByText(`/ ${count} ta buyurtma`)).toBeVisible();
  }
  // «Mijoz olmadi» izohi: jami serverdan; tarkib faqat hamma qator qo'lda bo'lganda.
  await tab(page, 'Mijoz olmadi').click();
  await expect(page.getByTestId('orders-return-foot')).toHaveText('Mijoz olmadi — 27 ta. Ro‘yxatda oxirgi 10 tasi.');
  await tab(page, 'Mijoz qaytardi').click();
  await expect(page.getByTestId('orders-return-foot')).toHaveText('Mijoz qaytardi — 1 ta: qaytib keldi 1.');
  // Mijoz ma'lumoti yo'q: telefon va manzil hech qayerda.
  await expect(page.locator('main')).not.toContainText(/\+?998\s?\d{2}/);
});

test('TC2 Brak akti PDF ochiladi: qaytgan posilka qatori, oyna va «Brak» tabi (sabab, rasm, olib ketish)', async ({ page }) => {
  await smsLogin(page);
  await page.goto('/wholesaler/returns');
  await expect(pageTitle(page)).toHaveText('Qaytganlar va brak');
  const api40 = await api<ReturnsPage>(page, '/api/v1/wholesaler/returns?limit=1');
  for (const [key, count] of [['ALL', api40.data.counts.ALL], ['REFUSED', api40.data.counts.REFUSED], ['CUSTOMER_RETURN', api40.data.counts.CUSTOMER_RETURN], ['DEFECT', 3], ['PICKED_UP', 0]] as const) {
    await expect(page.getByTestId(`returns-tab-${key}`)).toContainText(String(count));
  }
  expect(api40.data.counts).toEqual({ ALL: 40, REFUSED: 39, CUSTOMER_RETURN: 1 });
  const rows = page.getByTestId('returns-table').locator('tbody tr');
  await expect(rows).toHaveCount(20);
  await expect(page.getByText('/ 40 ta qator')).toBeVisible();

  // Qidiruv (100 tagacha qatorda): L-1031 — mijoz olmagan choynak, saralashda brak.
  await page.getByRole('search').getByLabel('Qidiruv').fill('1031');
  await expect(rows).toHaveCount(1);
  const row = page.getByTestId('return-row-1031:503');
  await expect(row).toContainText('Brak');
  await expect(row).toContainText('Mijoz olmadi');
  await expect(row).toContainText('OT-000001 · imzo kutilmoqda');
  const fromRow = page.waitForEvent('download');
  await row.getByTestId('return-act-BA-0042').click();
  expect((await fromRow).suggestedFilename()).toBe('BA-0042.pdf');

  // Oyna: tur, viloyat, sabab (ombor brak yozuvidan), rasmlar, akt PDF, olib ketish (OT-akt `/returns` javobidan).
  await row.click();
  const panel = page.getByTestId('return-panel');
  await expect(panel).toContainText('Posilka L-1031');
  await expect(panel.getByTestId('return-kind')).toHaveText('Mijoz olmadi');
  await expect(panel.getByTestId('return-reason')).toHaveText('omborchi izoh yozmagan');
  // Rasm backendda yo'q (`WholesalerStockDefectsDto` da `photos` maydoni yo'q) — blok bor, izoh rost.
  await expect(panel.getByTestId('return-photos')).toHaveText('rasmlarni server hali bermaydi');
  await expect(panel.getByTestId('return-pickup')).toHaveText('OT-000001 · imzo kutilmoqda');
  const fromPanel = page.waitForEvent('download');
  await panel.getByTestId('return-act-pdf').click();
  expect((await fromPanel).suggestedFilename()).toBe('BA-0042.pdf');
  await panel.getByRole('button', { name: 'Yopish' }).click();
  await expect(panel).toBeHidden();
  await page.getByRole('search').getByLabel('Qidiruv').fill('');

  // «Mijoz qaytardi»: L-0912 — teskari yozilgan, saralashda yaroqli.
  await page.getByTestId('returns-tab-CUSTOMER_RETURN').click();
  await expect(rows).toHaveCount(1);
  await expect(page.getByTestId('return-row-912:501')).toContainText('Omborga qaytdi');
  await expect(page.getByTestId('return-row-912:501')).toContainText('140 000 so‘m teskari yozildi');

  // «Brak» tabi — ombordagi brak (qabulda va qaytgan posilkadan).
  await page.getByTestId('returns-tab-DEFECT').click();
  await expect(rows).toHaveCount(3);
  const third = page.waitForEvent('download');
  await page.getByTestId('return-act-BA-0041').click();
  expect((await third).suggestedFilename()).toBe('BA-0041.pdf');
  await page.getByTestId('return-row-defect-DF-0042').click();
  await expect(panel).toContainText('Brak — Elektr choynak');
  await expect(panel).toContainText('Posilka L-1031');
  await expect(panel.getByTestId('return-pickup')).toHaveText('OT-000001 · imzo kutilmoqda');
  await panel.getByRole('button', { name: 'Yopish' }).click();
  // Qabuldagi brak — sabab omborchi izohidan, asos — postavka qabul akti.
  await page.getByTestId('return-row-defect-DF-0098').click();
  await expect(panel).toContainText('Qabul akti P-0098');
  await expect(panel.getByTestId('return-reason')).toHaveText('2 ta shishaning qopqog‘i singan');
  await expect(panel.getByTestId('return-photos')).toHaveText('rasmlarni server hali bermaydi');
  await panel.getByRole('button', { name: 'Yopish' }).click();

  // Taklif §4 (backend `photos` qo'shsa): javobni shu testda kengaytiramiz — rasmlar ko'rinadi, bo'sh ro'yxat — «rasm yo'q».
  const defects = await api<{ items: { id: string }[] }>(page, '/api/v1/wholesaler/stock/defects');
  const svg = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="24"><rect width="32" height="24" fill="#e8edfd"/></svg>')}`;
  await page.route('**/api/v1/wholesaler/stock/defects', (route) => route.fulfill({ json: { data: { ...defects.data, items: defects.data.items.map((item) => ({ ...item, photos: item.id === 'DF-0098' ? [svg] : [] })) } } }));
  await page.reload();
  await page.getByTestId('return-row-defect-DF-0098').click();
  await expect(panel.getByTestId('return-photos').getByRole('img')).toHaveCount(1);
  await panel.getByRole('button', { name: 'Yopish' }).click();
  await page.getByTestId('return-row-defect-DF-0042').click();
  await expect(panel.getByTestId('return-photos')).toHaveText('rasm yo‘q');
  await panel.getByRole('button', { name: 'Yopish' }).click();
  await page.unroute('**/api/v1/wholesaler/stock/defects');
  await page.reload();

  // «Olib ketildi»: topshirilgan akt yo'q, imzo kutayotgani — OT-000001.
  await page.getByTestId('returns-tab-PICKED_UP').click();
  await expect(page.getByTestId('returns-picked-empty')).toContainText('Hali olib ketilgan brak yo‘q');
  await expect(page.getByTestId('returns-picked-empty')).toContainText('Tayyor akt: OT-000001 · 4 dona');
});

test('TC2 «Olib ketildi»: topshirilgan OT-akt — jadval va PDF', async ({ page, context }) => {
  await context.addCookies([{ name: 'mockReturnActs', value: 'handed', url: test.info().project.use.baseURL }]);
  await smsLogin(page);
  await page.goto('/wholesaler/returns?tab=PICKED_UP');
  await expect(page.getByTestId('returns-tab-PICKED_UP')).toContainText('1');
  const act = page.getByTestId('returns-act-OT-000002');
  await expect(act).toContainText('1 ta qator');
  await expect(act).toContainText('qaytarib olish 5');
  await expect(act).toContainText('5 dona');
  await expect(page.getByTestId('returns-picked-ready')).toHaveText('Tayyor akt: OT-000001 · 4 dona — vakilingiz imzosi kutilmoqda.');
  const pdf = page.waitForEvent('download');
  await act.getByRole('button', { name: 'OT-000002 — PDF' }).click();
  expect((await pdf).suggestedFilename()).toBe('optovikka-topshirish-akti_OT-000002.pdf');
});

test('TC3 360 px: gorizontal aylantirish yo‘q — ro‘yxat, filtr varag‘i, buyurtma sahifasi, hisobot, qaytganlar', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const requests: string[] = [];
  page.on('request', (request) => { if (request.url().includes('/api/v1/wholesaler/orders?')) requests.push(request.url()); });
  await openOrders(page);
  await expect(table(page).getByRole('listitem').first()).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);
  await expect(page.getByTestId('orders-filters')).toContainText('Filtrlar1');

  // Filtr varag'i (3.2): mahsulot tanlansa — tugmada son.
  await page.getByTestId('orders-filters').click();
  const sheet = page.getByTestId('orders-filter-sheet');
  await sheet.getByLabel('Mahsulot').selectOption('501');
  await expect(sheet.getByRole('button', { name: '102 ta buyurtmani ko‘rsatish' })).toBeVisible();
  await sheet.getByRole('button', { name: '102 ta buyurtmani ko‘rsatish' }).click();
  await expect(page.getByTestId('orders-filters')).toContainText('Filtrlar2');
  await expect(page.getByRole('button', { name: 'Mahsulot filtrini olib tashlash' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Yana 10 ta buyurtma' })).toBeVisible();
  await expect(page.getByText('10 / 102 ta ko‘rsatildi')).toBeVisible();
  await page.getByRole('button', { name: 'Yana 10 ta buyurtma' }).click();
  await expect(page.getByText('20 / 102 ta ko‘rsatildi')).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);
  // «Yana 10 ta» — keyingi sahifa, `limit` 10 dan oshmaydi (backend chegarasi 100).
  expect(requests.some((url) => /[?&]page=2(&|$)/.test(url) && /[?&]limit=10(&|$)/.test(url))).toBe(true);
  expect(requests.every((url) => Number(new URL(url).searchParams.get('limit') ?? '20') <= 100)).toBe(true);

  // Buyurtma — alohida sahifa (3.1), «‹ Buyurtmalar» filtrlarga qaytaradi.
  await table(page).getByRole('link', { name: /^L-1183,/ }).click();
  await expect(page).toHaveURL(/\/wholesaler\/orders\/1183$/);
  await expect(pageTitle(page)).toHaveText('Buyurtma L-1183');
  await expect(page.getByTestId('order-history')).toContainText('Yetkazildi');
  await expect(page.getByTestId('order-entries')).toContainText('+140 000 so‘m');
  expect(await noHorizontalScroll(page)).toBe(true);
  await page.getByRole('link', { name: 'Orqaga: Buyurtmalar' }).click();
  await expect(page).toHaveURL(/\/wholesaler\/orders\?product=501$/);

  await page.goto('/wholesaler/orders/report');
  await expect(page.getByTestId('report-row-TOTAL')).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);

  await page.goto('/wholesaler/returns');
  await expect(page.getByTestId('returns-table').getByRole('listitem').first()).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);
  await page.getByTestId('returns-table').getByRole('listitem').first().getByRole('button').click();
  await expect(page.getByTestId('return-panel')).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);
});

test('TC4 Yetkazilgan buyurtma → sotilganga kiradi, summa moliya yozuvi bilan bir xil', async ({ page }) => {
  await openOrders(page, '/wholesaler/orders?product=501&tab=DELIVERED');
  const row = page.getByTestId('order-row-L-1183-501');
  await expect(row).toContainText('Yetkazildi');
  await expect(row).toContainText('+140 000 so‘m');
  await expect(row).toContainText('sizga yozildi');
  // Yetkazildi tabidagi har qator: summa (bazaviy narx × dona) va «sizga yozildi» / «qaror kutilmoqda».
  const delivered = await allRows(page, `status=DELIVERED&productId=501&from=${WEEK.from}&to=${WEEK.to}`);
  expect(delivered).toHaveLength(62);
  expect(delivered.every((item) => item.amount === 140_000 * item.quantity)).toBe(true);

  await row.click();
  const panel = page.getByTestId('order-panel');
  await expect(panel).toContainText('Buyurtma L-1183');
  await expect(panel).toContainText('Simsiz quloqchinlar × 1 · Namangan viloyati');
  await expect(panel.getByTestId('order-history').locator('li[aria-current="step"]')).toContainText('Yetkazildi');
  await expect(panel.getByTestId('order-history')).toContainText('Elchi o‘tkazganda');
  const entries = panel.getByTestId('order-entries');
  await expect(entries).toContainText('+140 000 so‘m');
  await expect(entries).toContainText('yetkazilganda · 1 × 140 000 bazaviy narx');
  await expect(entries).toContainText('Ushlab turilgan');

  // Moliya (FE-24 pul harakatlari): o'sha kun va mahsulot — o'sha narx va holat.
  const detail = await api<{ entries: { amount: number; unitPrice: number; state: string; at: string }[] }>(page, '/api/v1/wholesaler/orders/1183');
  const sale = detail.data.entries[0];
  const day = new Date(Date.parse(sale.at) + 5 * 3_600_000).toISOString().slice(0, 10);
  const finance = await api<{ items: { unitPrice: number; state: string; day: string }[] }>(page, `/api/v1/wholesaler/money/movements?from=${day}&to=${day}&productId=501`);
  const sales = finance.data.items.filter((item) => item.state !== 'REVERSED');
  expect(sales).toHaveLength(1);
  expect(sales[0]).toMatchObject({ day, unitPrice: sale.unitPrice, state: sale.state });
  expect(sale.amount).toBe(sales[0].unitPrice);

  // Sotilganga kiradi: KPI «Yetkazilgan» = Yetkazildi + Mijoz qaytardi (bitta kogorta), «Sizga yozildi» — server sotuvi.
  await panel.getByRole('button', { name: 'Yopish' }).click();
  await expect(kpi(page, 'delivered')).toContainText('63 ta');
  await expect(kpi(page, 'credited')).toContainText('8 680 000 so‘m');
  await expect(kpi(page, 'credited')).toContainText('62 × 140 000 · 1 tasi keyin qaytarildi');

  // Pilot boshidan: Yetkazildi qatorlari summasi = `/sales` lifetime (panel «Sotilgan» va moliya bilan bir xil).
  const lifetime = await allRows(page, 'status=DELIVERED');
  const products = await api<{ items: { id: string; status: string }[] }>(page, '/api/v1/wholesaler/products?page=1&limit=100');
  const today = '2027-01-14';
  const life = await Promise.all(products.data.items.filter((item) => item.status === 'ACTIVE').map((item) => api<Sales>(page, `/api/v1/wholesaler/products/${item.id}/sales?from=${today}&to=${today}`)));
  expect(lifetime.reduce((sum, item) => sum + (item.amount ?? 0), 0)).toBe(life.reduce((sum, item) => sum + item.data.lifetime.amount, 0));
  expect(lifetime.reduce((sum, item) => sum + item.quantity, 0)).toBe(life.reduce((sum, item) => sum + item.data.lifetime.units, 0));

  // Mijoz qaytardi (L-0912): «Sizga» — teskari, oynada ikki yozuv, natija 0.
  await page.goto('/wholesaler/orders?product=501&tab=RETURNED');
  const reversed = page.getByTestId('order-row-L-0912-501');
  await expect(reversed).toContainText('−140 000 so‘m');
  await expect(reversed).toContainText('teskari yozildi');
  await expect(reversed).toContainText('saralandi — natija «Qaytganlar»da');
  await reversed.click();
  await expect(panel.getByTestId('order-entries')).toContainText('−140 000 so‘m');
  await expect(panel.getByTestId('order-entries')).toContainText('mijoz qaytardi — yozuv teskari qilindi');
  await expect(panel).toContainText('Natija: sizga 0 so‘m');
  await panel.getByRole('link', { name: 'To‘lovlar va aktlar' }).click();
  await expect(page).toHaveURL(/\/wholesaler\/payments$/);
});

/** Admin kartasidan kabinetga taklif va shartnoma (wholesaler-cabinet.spec dagi kabi). */
async function inviteToCabinet(browser: Browser, id: string) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await installMockApi(context, { reset: false });
  const admin = await context.newPage();
  await admin.clock.setFixedTime(NOW);
  await admin.goto('/login');
  await openStaffLogin(admin);
  await admin.getByLabel('Telefon raqami').fill('900000007');
  await admin.getByLabel('Parol').fill('Secure123');
  await admin.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(admin).toHaveURL(/\/admin\//);
  await admin.goto(`/admin/wholesalers/${id}`);
  await admin.getByRole('region', { name: 'Kabinet' }).getByRole('button', { name: 'Kabinetga taklif' }).click();
  await admin.getByTestId('invite-dialog').getByRole('button', { name: 'Taklif yuborish' }).click();
  await expect(admin.getByRole('region', { name: 'Kabinet' })).toContainText('Taklif yuborildi');
  return context;
}

async function signContract(page: Page) {
  // Avval imzo sahifasi chizilishini kutamiz (aks holda belgilar qo'yilmay, tugma o'chiq qoladi).
  await expect(page).toHaveURL(/\/wholesaler\/contract$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Komissiya shartnomasini imzolang' })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Shartnomani o‘qidim va qabul qilaman' }).check();
  await page.getByRole('checkbox', { name: /Shaxsiy ma’lumotlarim qayta ishlanishiga roziman/ }).check();
  await page.getByRole('button', { name: 'Shartnomani imzolash' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Imzolayman' }).click();
  await expect(page.getByText('Shartnoma imzolandi')).toBeVisible();
  await page.getByRole('link', { name: 'Kabinetga o‘tish' }).or(page.getByRole('button', { name: 'Kabinetga o‘tish' })).click();
  await expect(page).toHaveURL(/\/wholesaler$/);
}

test('TC5 Optovik boshqa optovik tovarini ko‘rmaydi: ro‘yxat, qaytganlar, buyurtma, sotuv va brak faqat o‘ziniki', async ({ page, browser }) => {
  // Uch kontekst (optovik, admin taklifi, ikkinchi optovik) va 6 ta sahifa: CI da ~31 s — 30 s ga sig'maydi.
  test.setTimeout(60_000);
  // Namuna Savdo (7): ro'yxatda faqat o'z mahsulotlari.
  await smsLogin(page);
  const own = await api<{ items: { id: string; name: string }[] }>(page, '/api/v1/wholesaler/products?page=1&limit=100');
  const ownIds = new Set(own.data.items.map((item) => item.id));
  const list = await allRows(page, `from=${WEEK.from}&to=${WEEK.to}`);
  expect(list.length).toBeGreaterThan(0);
  for (const row of list) expect(ownIds.has(row.productId)).toBe(true);
  const returns = await api<ReturnsPage>(page, '/api/v1/wholesaler/returns?limit=100');
  for (const row of returns.data.items) expect(ownIds.has(row.productId)).toBe(true);

  // Namuna Farm (8) — boshqa optovik, alohida brauzer kontekstida (o'sha mock bazasi).
  const admin = await inviteToCabinet(browser, '8');
  const farmContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await installMockApi(farmContext, { reset: false });
  const farm = await farmContext.newPage();
  await farm.clock.setFixedTime(NOW);
  await smsLogin(farm, '901112233');
  await signContract(farm);
  await farm.goto('/wholesaler/orders');
  await expect(farm.getByTestId('orders-empty')).toContainText('Hali buyurtma yo‘q');
  await expect(farm.locator('main')).not.toContainText('L-1276');
  await expect(farm.locator('main')).not.toContainText('Simsiz quloqchinlar');
  // Begona mahsulot bo'yicha ro'yxat — backend kabi 200 va bo'sh (403 emas); begona buyurtma — 404 (taklif §2).
  const foreignList = await api<OrderPage>(farm, '/api/v1/wholesaler/orders?productId=501');
  expect(foreignList.status).toBe(200);
  expect(foreignList.data.items).toEqual([]);
  expect(foreignList.data.counts.ALL).toBe(0);
  const foreignReturns = await api<ReturnsPage>(farm, '/api/v1/wholesaler/returns?productId=501');
  expect(foreignReturns.status).toBe(200);
  expect(foreignReturns.data).toMatchObject({ items: [], total: 0, acts: [] });
  const foreign = await api<unknown>(farm, '/api/v1/wholesaler/orders/1276');
  expect(foreign.status).toBe(404);
  expect(foreign.errorCode).toBe('ORDER_NOT_FOUND');
  expect((await api<unknown>(farm, `/api/v1/wholesaler/products/501/sales?from=${WEEK.from}&to=${WEEK.to}`)).status).toBe(403);
  expect(await farm.evaluate(async () => (await fetch('/api/v1/wholesaler/stock/acts/BA-0042.pdf')).status)).toBe(404);
  await farm.goto('/wholesaler/orders/1276');
  await expect(farm.getByTestId('order-detail-not-found')).toContainText('Buyurtma topilmadi');
  await farm.goto('/wholesaler/returns');
  await expect(farm.getByTestId('returns-empty')).toContainText('Qaytgan tovar va brak yo‘q');
  await expect(farm.locator('main')).not.toContainText('BA-0041');
  await farmContext.close();
  await admin.close();
});

test('mezon 1: sonlar API bilan bir xil — tablar, KPI, «Sotuv hisoboti» va qaytganlar', async ({ page }) => {
  await openOrders(page);
  const list = await api<OrderPage>(page, `/api/v1/wholesaler/orders?from=${WEEK.from}&to=${WEEK.to}&limit=1`);
  for (const [name, key] of TABS) await expect(tab(page, name)).toHaveText(`${name}${money(list.data.counts[key])}`);
  await expect(page.getByText(`/ ${money(list.data.counts.ALL)} ta buyurtma`)).toBeVisible();

  // KPI = har mahsulot `/sales` yig'indisi; bitta kogorta: yetkazilgan = Yetkazildi + Mijoz qaytardi, rad = Mijoz olmadi.
  const products = await api<{ items: { id: string; status: string }[] }>(page, '/api/v1/wholesaler/products?page=1&limit=100');
  const ids = products.data.items.filter((item) => ['ACTIVE', 'OUT_OF_STOCK', 'ARCHIVED'].includes(item.status)).map((item) => item.id);
  const sales = await Promise.all(ids.map((id) => api<Sales>(page, `/api/v1/wholesaler/products/${id}/sales?from=${WEEK.from}&to=${WEEK.to}`)));
  const sum = (pick: (row: Sales) => number) => sales.reduce((total, row) => total + pick(row.data), 0);
  expect(sum((row) => row.delivered)).toBe(list.data.counts.DELIVERED + list.data.counts.RETURNED);
  expect(sum((row) => row.refused)).toBe(list.data.counts.REFUSED);
  await expect(kpi(page, 'credited')).toContainText(`${money(sum((row) => row.credited.amount))} so‘m`);
  await expect(kpi(page, 'delivered')).toContainText(`${money(sum((row) => row.delivered))} ta`);
  await expect(kpi(page, 'refused')).toContainText(`${money(sum((row) => row.refused))} ta`);

  // «Sotuv hisoboti»: Jami qatori va Simsiz quloqchinlar qatori — `/sales` dan.
  await page.getByRole('link', { name: 'Sotuv hisoboti' }).click();
  await expect(page).toHaveURL(/\/wholesaler\/orders\/report$/);
  const earbuds = sales[ids.indexOf('501')].data;
  const sent = earbuds.delivered + earbuds.refused + earbuds.inProgress.warehouse + earbuds.inProgress.transit;
  await expect(page.getByTestId('report-row-501')).toContainText(money(sent));
  await expect(page.getByTestId('report-row-501')).toContainText(`${earbuds.saleRate}%`);
  await expect(page.getByTestId('report-row-501')).toContainText(`${money(earbuds.credited.amount)} so‘m`);
  await expect(page.getByTestId('report-row-TOTAL')).toContainText(`${money(sum((row) => row.credited.amount))} so‘m`);
  await expect(page.getByTestId('report-row-TOTAL')).toContainText(money(sum((row) => row.delivered)));
  const csv = page.waitForEvent('download');
  await page.getByTestId('report-csv').click();
  expect((await csv).suggestedFilename()).toBe('sotuv-hisoboti_08.01-14.01.2027.csv');

  // Viloyat filtri: sotuv viloyat kesimida yo'q — KPI «—» va izoh; ro'yxat 100 dan ko'p — ochiq izoh, tab soni «—».
  await page.goto('/wholesaler/orders');
  await page.getByRole('combobox', { name: /Viloyat/ }).selectOption({ label: 'Buxoro viloyati' });
  await expect(kpi(page, 'credited')).toContainText('viloyat kesimidagi hisobni server hali bermaydi');
  await expect(kpi(page, 'delivered')).toContainText('— ta');
  await expect(page.getByTestId('orders-local-limit')).toContainText(`Bu davrda ${money(list.data.counts.ALL)} ta qator bor`);
  await expect(tab(page, 'Hammasi')).toHaveText('Hammasi—');

  // Qaytganlar: tablar = `/returns` counts, «Brak» = `stock/defects`, «Olib ketildi» = topshirilgan aktlar.
  await page.goto('/wholesaler/returns');
  const returns = await api<ReturnsPage>(page, '/api/v1/wholesaler/returns?limit=1');
  const defects = await api<{ items: unknown[] }>(page, '/api/v1/wholesaler/stock/defects');
  await expect(page.getByTestId('returns-tab-ALL')).toHaveText(`Hammasi${returns.data.counts.ALL}`);
  await expect(page.getByTestId('returns-tab-REFUSED')).toHaveText(`Mijoz olmadi${returns.data.counts.REFUSED}`);
  await expect(page.getByTestId('returns-tab-CUSTOMER_RETURN')).toHaveText(`Mijoz qaytardi${returns.data.counts.CUSTOMER_RETURN}`);
  await expect(page.getByTestId('returns-tab-DEFECT')).toHaveText(`Brak${defects.data.items.length}`);
  await expect(page.getByTestId('returns-tab-PICKED_UP')).toHaveText(`Olib ketildi${returns.data.acts.filter((act) => act.status === 'HANDED').length}`);
});

test('mezon 2: raqamlar panel (FE-23) bilan bir xil — sotilgan, qaytgan, brak', async ({ page }) => {
  await smsLogin(page);
  const stock = page.getByRole('region', { name: 'Tovar holati' });
  await expect(stock).toContainText(/Sotilgan\s*187/);
  await expect(stock).toContainText(/Qaytgan\s*5/);
  await expect(stock).toContainText(/Brak\s*4/);
  // BE-61: pilot boshidan «Yetkazildi» donasi = panel «Sotilgan».
  const all = await api<OrderPage>(page, '/api/v1/wholesaler/orders?limit=1');
  expect(all.data.units.DELIVERED).toBe(187);

  // «Barchasi» (pilot boshidan): sizga yozilgan donalar 141 + 46 = panel «Sotilgan» 187 (narx — mahsulot bazaviy narxi).
  await page.goto('/wholesaler/orders?period=all');
  await expect(kpi(page, 'credited')).toContainText(/141 × 140 000 \+ 46 × 58 000/);

  await page.goto('/wholesaler/returns');
  await expect(kpi(page, 'returned')).toContainText('5 dona');
  await expect(kpi(page, 'defective')).toContainText('4 dona');
  await expect(kpi(page, 'defective')).toContainText('qabulda 2, qaytgan tovardan 2');
});

test('BE-61: qidiruv va viloyat sahifada (100 tagacha), ko‘p mahsulotli buyurtma — ikki qator, holat izohlari', async ({ page }) => {
  // Ko'p sahifa ochiladi: sekin CI da ~31 s — 30 s ga sig'maydi (2026-12-21 FE-47 CI da yiqildi).
  test.setTimeout(60_000);
  // Bugun (8 qator) — qidiruv ishlaydi.
  await openOrders(page, '/wholesaler/orders?product=501&period=today&q=1276');
  await expect(table(page).locator('tbody tr')).toHaveCount(1);
  await expect(page.getByTestId('order-row-L-1276-501')).toBeVisible();
  await expect(tab(page, 'Hammasi')).toHaveText('Hammasi1');
  // Hafta (102 qator > 100) — soxta natija o'rniga izoh.
  await page.goto('/wholesaler/orders?product=501&q=1276');
  await expect(page.getByTestId('orders-local-limit')).toContainText('Bu davrda 102 ta qator bor');
  await expect(page.getByTestId('orders-table')).toHaveCount(0);

  // Viloyat (termos, 31 qator): faqat shu viloyat qatorlari, soni API qatorlaridan.
  const rows504 = await allRows(page, `productId=504&from=${WEEK.from}&to=${WEEK.to}`);
  const region = rows504[0].regionName ?? '';
  const inRegion = rows504.filter((item) => item.regionName === region);
  await page.goto('/wholesaler/orders?product=504');
  await page.getByRole('combobox', { name: /Viloyat/ }).selectOption({ label: region });
  await expect(tab(page, 'Hammasi')).toHaveText(`Hammasi${inRegion.length}`);
  await expect(table(page).locator('tbody tr')).toHaveCount(Math.min(10, inRegion.length));
  for (const text of await table(page).locator('tbody tr td:nth-child(3)').allInnerTexts()) expect(text.trim()).toBe(region);

  // Ko'p mahsulotli L-0950 (pilot davrida bekor): bitta buyurtma — ikki qator.
  await page.goto('/wholesaler/orders?period=all&tab=CANCELLED');
  await expect(page.getByTestId('order-row-L-0950-501')).toContainText('× 1 dona');
  await expect(page.getByTestId('order-row-L-0950-504')).toContainText('× 2 dona');
  await expect(page.getByTestId('order-row-L-0950-504')).toContainText('yozilmaydi');
  await page.getByTestId('order-row-L-0950-504').click();
  await expect(page.getByTestId('order-panel')).toContainText('+ yana 1 ta mahsulot');
  await page.keyboard.press('Escape');

  // Holat izohlari (holatlar 1.5, vaqtsiz — BE-61 qatorida `statusAt` yo'q).
  await page.goto('/wholesaler/orders?product=501&tab=REFUSED&period=all');
  await expect(page.getByTestId('order-row-L-1101-501')).toContainText('Rad etildi');
  await expect(page.getByTestId('order-row-L-1101-501')).toContainText('Elchi’da — omborga qaytadi');
  await expect(page.getByTestId('order-row-L-1101-501')).toContainText('yozilmaydi');
  // Qaytarish so'ralgan (L-1093) — «Yetkazildi» tabida (BE-61), summa «qaror kutilmoqda»; 2-sahifada (yaratilgan vaqt bo'yicha).
  await page.goto('/wholesaler/orders?product=501&tab=DELIVERED&page=2');
  const requested = page.getByTestId('order-row-L-1093-501');
  await expect(requested).toContainText('Qaytarish so‘raldi');
  await expect(requested).toContainText('mijoz qaytarishni so‘radi · ko‘rib chiqilmoqda');
  await expect(requested).toContainText('+140 000 so‘m');
  await expect(requested).toContainText('qaror kutilmoqda');
});

test('QA: so‘rovlar backend tekshiruvidan o‘tadi — 400 yo‘q, `limit` ≤ 100; mock xatolari backend kabi', async ({ page }) => {
  const bad: string[] = [];
  page.on('response', (response) => { if (response.url().includes('/api/v1/') && response.status() === 400) bad.push(response.url()); });
  await openOrders(page, '/wholesaler/orders?product=501');
  for (const [name] of TABS) await tab(page, name).click();
  await page.getByRole('search').getByLabel('Qidiruv').fill('1183');
  await expect(page.getByTestId('orders-local-limit')).toBeVisible();
  await page.goto('/wholesaler/orders?period=today&q=12');
  await expect(table(page).locator('tbody tr').first()).toBeVisible();
  await page.goto('/wholesaler/returns');
  for (const key of ['REFUSED', 'CUSTOMER_RETURN', 'DEFECT', 'PICKED_UP', 'ALL']) await page.getByTestId(`returns-tab-${key}`).click();
  await page.getByRole('search').getByLabel('Qidiruv').fill('BA-0042');
  await expect(page.getByTestId('returns-table').locator('tbody tr')).toHaveCount(1);
  expect(bad).toEqual([]);

  // Mock = backend b0e9ab7: ortiqcha parametr, noto'g'ri qiymatlar, `from > to` (matn), begona mahsulot — 200 bo'sh.
  const search = await api<unknown>(page, '/api/v1/wholesaler/orders?status=ALL&search=1');
  expect(search).toMatchObject({
    status: 400, errorCode: 'VALIDATION_ERROR',
    message: ['property search should not exist', 'status — WAREHOUSE, TRANSIT, DELIVERED, REFUSED, RETURNED, CANCELLED dan biri'],
    details: [{ field: 'search', error: 'property search should not exist' }, { field: 'status', error: 'status — WAREHOUSE, TRANSIT, DELIVERED, REFUSED, RETURNED, CANCELLED dan biri' }],
  });
  expect(await api<unknown>(page, '/api/v1/wholesaler/orders?page=abc')).toMatchObject({ status: 400, message: ['page juda katta', 'page kamida 1', 'page butun son bo‘lsin'] });
  expect(await api<unknown>(page, '/api/v1/wholesaler/orders?limit=101&page=0')).toMatchObject({ status: 400, message: ['page kamida 1', 'limit 100 dan oshmasin'] });
  expect(await api<unknown>(page, '/api/v1/wholesaler/orders?regionCode=1703')).toMatchObject({ status: 400, message: ['property regionCode should not exist'] });
  expect(await api<unknown>(page, '/api/v1/wholesaler/orders?productId=abc')).toMatchObject({ status: 400, message: ['productId musbat son bo‘lishi kerak'] });
  expect(await api<unknown>(page, '/api/v1/wholesaler/orders?from=2027-13-01')).toMatchObject({ status: 400, message: ['from YYYY-MM-DD sana bo‘lishi kerak'] });
  expect(await api<unknown>(page, '/api/v1/wholesaler/orders?from=2027-02-01&to=2027-01-01')).toMatchObject({
    status: 400, errorCode: 'VALIDATION_ERROR', message: 'from to dan keyin bo‘lmasin', details: [{ field: 'from', error: 'from to dan keyin bo‘lmasin' }],
  });
  expect(await api<unknown>(page, '/api/v1/wholesaler/returns?kind=X')).toMatchObject({ status: 400, message: ['kind — REFUSED, CUSTOMER_RETURN dan biri'] });
  expect(await api<unknown>(page, '/api/v1/wholesaler/returns?status=REFUSED')).toMatchObject({ status: 400, message: ['property status should not exist'] });
  const other = await api<OrderPage>(page, '/api/v1/wholesaler/orders?productId=999999');
  expect(other).toMatchObject({ status: 200, data: { items: [], total: 0, counts: { ALL: 0 }, units: { ALL: 0 } } });
});

test('holatlar: yuklanish, xato, server bermaydi (404), bo‘sh filtr', async ({ page }) => {
  // Olti holat ketma-ket (xato, 404, tafsilot, bo'sh filtr, qaytganlar, sekin javob): sekin CI da 30 s dan oshadi.
  test.setTimeout(60_000);
  await smsLogin(page);
  // Xato (500) — qayta urinish.
  await page.route('**/api/v1/wholesaler/orders?**', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ statusCode: 500, message: 'Xato', errorCode: 'INTERNAL_ERROR' }) }));
  await page.goto('/wholesaler/orders');
  await expect(page.getByTestId('orders-error')).toContainText('Buyurtmalar yuklanmadi');
  await page.unroute('**/api/v1/wholesaler/orders?**');
  await page.getByTestId('orders-error').getByRole('button', { name: 'Qayta urinish' }).click();
  await expect(table(page).locator('tbody tr').first()).toBeVisible();

  // Yo'l yo'q (404 «Cannot GET», eski backend) — izoh; KPI, filtrlar va izoh joyida, soxta qator yo'q.
  const missing = { status: 404, contentType: 'application/json', body: JSON.stringify({ statusCode: 404, message: 'Cannot GET /api/v1/wholesaler/orders', errorCode: 'NOT_FOUND' }) };
  await page.route('**/api/v1/wholesaler/orders?**', (route) => route.fulfill(missing));
  await page.goto('/wholesaler/orders');
  await expect(page.getByTestId('orders-unsupported')).toContainText('Buyurtmalar ro‘yxatini server hali bermaydi');
  await expect(kpi(page, 'credited')).toContainText('so‘m');
  await expect(page.getByRole('search')).toBeVisible();
  await expect(page.getByTestId('orders-table')).toHaveCount(0);
  await page.unroute('**/api/v1/wholesaler/orders?**');

  // Buyurtma tafsiloti yo'q (b0e9ab7 da 404 «Cannot GET») — oynada izoh, holat va «Sizga» ro'yxat qatoridan.
  await page.route('**/api/v1/wholesaler/orders/*', (route) => route.fulfill({ ...missing, body: JSON.stringify({ statusCode: 404, message: 'Cannot GET', errorCode: 'NOT_FOUND' }) }));
  await page.goto('/wholesaler/orders?tab=DELIVERED');
  await table(page).locator('tbody tr').first().click();
  await expect(page.getByTestId('order-detail-unsupported')).toContainText('Holat tarixi va pul yozuvlarini server hali bermaydi');
  await expect(page.getByTestId('order-row-money')).toContainText(/Sizga: \+[\d\s]+so‘m · (sizga yozildi|qaror kutilmoqda)/);
  await page.keyboard.press('Escape');
  await page.unroute('**/api/v1/wholesaler/orders/*');

  // Bo'sh filtr (bugun — qatorlar 100 dan kam, qidiruv sahifada).
  await page.goto('/wholesaler/orders?period=today&q=L-99999');
  await expect(page.getByTestId('orders-empty-filter')).toContainText('Bu filtrda buyurtma yo‘q');

  // Qaytganlar yo'li yo'q (eski backend) — ro'yxat va «Olib ketildi» izohi, KPI va «Brak» tabi ishlaydi.
  await page.route('**/api/v1/wholesaler/returns**', (route) => route.fulfill({ ...missing, body: JSON.stringify({ statusCode: 404, message: 'Cannot GET', errorCode: 'NOT_FOUND' }) }));
  await page.goto('/wholesaler/returns');
  await expect(page.getByTestId('returns-unsupported')).toContainText('Qaytgan posilkalar ro‘yxatini server hali bermaydi');
  await expect(page.getByTestId('returns-tab-ALL')).toContainText('—');
  await page.getByTestId('returns-tab-PICKED_UP').click();
  await expect(page.getByTestId('returns-picked-unsupported')).toContainText('Olib ketilgan brak ro‘yxatini server hali bermaydi');
  await page.getByTestId('returns-tab-DEFECT').click();
  await expect(page.getByTestId('returns-table').locator('tbody tr')).toHaveCount(3);
  await expect(kpi(page, 'defective')).toContainText('4 dona');
  await page.unroute('**/api/v1/wholesaler/returns**');

  // Yuklanish — sekin javob.
  await page.route('**/api/v1/wholesaler/orders?**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    await route.fallback();
  });
  await page.goto('/wholesaler/orders?tab=CANCELLED');
  await expect(page.getByTestId('orders-table').getByRole('status')).toContainText('Yuklanmoqda…');
  await expect(page.getByTestId('order-row-L-1258-501')).toBeVisible();
});
