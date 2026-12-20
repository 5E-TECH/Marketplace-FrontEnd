import { expect, test, type Browser, type Page } from '@playwright/test';
import { setMockNow } from '../../src/mocks/mockClock';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { setMockPaymentsClock } from '../../src/mocks/handlers/wholesalerPayments';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';
import { pageTitle } from './support/shell';

/**
 * FE-41 kartasi: optovik «Buyurtmalar» (optovik-buyurtmalar №242) va «Qaytgan tovar va brak» (№246 — chizilmagan).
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
async function api<T>(page: Page, path: string): Promise<{ status: number; data: T; errorCode?: string }> {
  return page.evaluate(async (url) => {
    const response = await fetch(url);
    const json = (await response.json()) as { data: T; errorCode?: string; error?: { code?: string } };
    return { status: response.status, data: json.data, errorCode: json.errorCode ?? json.error?.code };
  }, path);
}

interface Counts { ALL: number; WAREHOUSE: number; TRANSIT: number; DELIVERED: number; RETURN: number; CANCELLED: number }
interface OrderPage { items: { number: string; status: string; lines: { productName: string }[] }[]; total: number; counts: Counts }
interface Sales { delivered: number; refused: number; saleRate: number | null; credited: { amount: number; units: number }; inProgress: { warehouse: number; transit: number } }

const table = (page: Page) => page.getByTestId('orders-table');
const tab = (page: Page, name: string) => page.getByRole('tablist', { name: 'Buyurtma holatlari' }).getByRole('tab', { name: new RegExp(`^${name}`) });
const kpi = (page: Page, id: string) => page.getByTestId(`kpi-${id}`);
/** Jadval qatoridagi holat belgisi (4-ustun: Buyurtma, Mahsulot, Viloyat, Holat). */
const statusCells = (page: Page) => table(page).locator('tbody tr td:nth-child(4) [data-tone]');
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function expectStatuses(page: Page, allowed: string[]) {
  await expect(table(page).locator('tbody tr').first()).toBeVisible();
  const texts = await statusCells(page).allInnerTexts();
  expect(texts.length).toBeGreaterThan(0);
  for (const text of texts) expect(allowed).toContain(text.trim());
}

test('TC1 Holat tabi → faqat shu holat: Omborda, Yo‘lda, Yetkazildi, Qaytish, Bekor qilindi', async ({ page }) => {
  await openOrders(page, '/wholesaler/orders?product=501');
  // Dizayn (optovik-buyurtmalar): Simsiz quloqchinlar, 08.01–14.01.2027 — 102 / 8 / 3 / 61 / 29 / 1.
  await expect(page.getByRole('navigation', { name: 'Buyurtmalar bo‘limlari' })).toContainText('Buyurtmalar102');
  for (const [name, count] of [['Hammasi', 102], ['Omborda', 8], ['Yo‘lda', 3], ['Yetkazildi', 61], ['Qaytish', 29], ['Bekor qilindi', 1]] as const) {
    await expect(tab(page, name)).toContainText(String(count));
  }
  await expect(table(page).locator('tbody tr')).toHaveCount(10);
  await expect(table(page).locator('tbody tr').first()).toContainText('L-1276');
  await expect(table(page).locator('tbody tr').first()).toContainText('14:36 dan');

  const cases: [string, string[], number][] = [
    ['Omborda', ['Tasdiqlandi', 'Yig‘ilmoqda', 'Qadoqlandi'], 8],
    ['Yo‘lda', ['Elchi’ga topshirildi', 'Yo‘lda'], 3],
    ['Yetkazildi', ['Yetkazildi', 'Pul o‘tkazildi', 'Yopildi'], 61],
    ['Qaytish', ['Qaytarish so‘raldi', 'Rad etildi', 'Qaytmoqda', 'Qaytib keldi'], 29],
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
  // «Qaytish» izohi — tab tarkibi serverdan (returnCounts).
  await tab(page, 'Qaytish').click();
  // Mock tarkibi: bugun rad etilgan yo'q, Elchi'da 13.01 dan 2 + omborda saralanmoqda 2 (dizaynda 2 · 2 · 4 · 21 — hisobotda).
  await expect(page.getByTestId('orders-return-foot')).toContainText('Qaytish — 29 ta: qaytarish so‘raldi 2 · rad etildi (mijoz olmadi) 0 · qaytmoqda 4 · qaytib keldi 23.');
  // Mijoz ma'lumoti yo'q: telefon va manzil hech qayerda.
  await expect(page.locator('main')).not.toContainText(/\+?998\s?\d{2}/);
});

test('TC2 Brak akti PDF ochiladi: jadvaldan va brak oynasidan (sabab, rasm, olib ketish)', async ({ page }) => {
  await smsLogin(page);
  await page.goto('/wholesaler/returns');
  await expect(pageTitle(page)).toHaveText('Qaytganlar va brak');
  await page.getByTestId('returns-tab-DEFECT').click();
  const rows = page.getByTestId('returns-table').locator('tbody tr');
  await expect(rows).toHaveCount(3);

  // Jadvaldagi akt tugmasi.
  const first = page.waitForEvent('download');
  await page.getByTestId('return-act-BA-0041').click();
  expect((await first).suggestedFilename()).toBe('BA-0041.pdf');

  // Oyna: qaytgan posilkadan brak — rasmlar, akt PDF, olib ketish holati.
  await page.getByTestId('return-row-defect-DF-0042').click();
  const panel = page.getByTestId('return-panel');
  await expect(panel).toContainText('Brak — Elektr choynak');
  await expect(panel).toContainText('Posilka L-1031');
  await expect(panel.getByTestId('return-reason')).toHaveText('omborchi izoh yozmagan');
  await expect(panel.getByTestId('return-photos').getByRole('img')).toHaveCount(2);
  await expect(panel.getByTestId('return-pickup')).toHaveText('OT-0001 · imzo kutilmoqda');
  const second = page.waitForEvent('download');
  await panel.getByTestId('return-act-pdf').click();
  expect((await second).suggestedFilename()).toBe('BA-0042.pdf');
  await panel.getByRole('button', { name: 'Yopish' }).click();
  await expect(panel).toBeHidden();

  // Qabuldagi brak — sabab omborchi izohidan, asos — postavka qabul akti.
  await page.getByTestId('return-row-defect-DF-0098').click();
  await expect(panel).toContainText('Qabul akti P-0098');
  await expect(panel.getByTestId('return-reason')).toHaveText('2 ta shishaning qopqog‘i singan');
  await expect(panel.getByTestId('return-photos').getByRole('img')).toHaveCount(1);
  await panel.getByRole('button', { name: 'Yopish' }).click();

  // «Olib ketildi»: imzolangan akt yo'q, tayyori — OT-0001.
  await page.getByTestId('returns-tab-PICKED_UP').click();
  await expect(page.getByTestId('returns-picked-empty')).toContainText('Hali olib ketilgan brak yo‘q');
  await expect(page.getByTestId('returns-picked-empty')).toContainText('Tayyor akt: OT-0001 · 4 dona');
});

test('TC3 360 px: gorizontal aylantirish yo‘q — ro‘yxat, filtr varag‘i, buyurtma sahifasi, hisobot, qaytganlar', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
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
  await openOrders(page, '/wholesaler/orders?product=501&tab=DELIVERED&q=1183');
  const row = page.getByTestId('order-row-L-1183');
  await expect(row).toContainText('Yetkazildi');
  await expect(row).toContainText('+140 000 so‘m');
  await expect(row).toContainText('ushlab turilgan');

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
  // Shu kunning sotuv qatori (teskari yozuv qatori — L-0912 — alohida).
  const sales = finance.data.items.filter((item) => item.state !== 'REVERSED');
  expect(sales).toHaveLength(1);
  expect(sales[0]).toMatchObject({ day, unitPrice: sale.unitPrice, state: sale.state });
  expect(sale.amount).toBe(sales[0].unitPrice);

  // Sotilganga kiradi: KPI «Yetkazilgan» va «Sizga yozildi» shu davr sotuvidan (server hisobi).
  await panel.getByRole('button', { name: 'Yopish' }).click();
  await expect(kpi(page, 'delivered')).toContainText('63 ta');
  await expect(kpi(page, 'credited')).toContainText('8 680 000 so‘m');
  await expect(kpi(page, 'credited')).toContainText('62 × 140 000 · 1 tasi keyin qaytarildi');

  // Teskari yozilgan (L-0912): ikki yozuv, natija 0.
  await page.goto('/wholesaler/orders?product=501&tab=RETURN&q=0912');
  await page.getByTestId('order-row-L-0912').click();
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

test('TC5 Optovik boshqa optovik tovarini ko‘rmaydi: ro‘yxat, buyurtma, sotuv va brak faqat o‘ziniki', async ({ page, browser }) => {
  // Namuna Savdo (7): ro'yxatda faqat o'z mahsulotlari.
  await smsLogin(page);
  const own = await api<{ items: { name: string }[] }>(page, '/api/v1/wholesaler/products?page=1&limit=100');
  const ownNames = new Set(own.data.items.map((item) => item.name));
  const list = await api<OrderPage>(page, `/api/v1/wholesaler/orders?from=${WEEK.from}&to=${WEEK.to}&limit=100`);
  expect(list.data.items.length).toBeGreaterThan(0);
  for (const order of list.data.items) for (const line of order.lines) expect(ownNames.has(line.productName)).toBe(true);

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
  // Begona buyurtma — 404 (borligi bilinmaydi), begona mahsulot — 403.
  const foreign = await api<unknown>(farm, '/api/v1/wholesaler/orders/1276');
  expect(foreign.status).toBe(404);
  expect(foreign.errorCode).toBe('ORDER_NOT_FOUND');
  expect((await api<unknown>(farm, '/api/v1/wholesaler/orders?productId=501')).status).toBe(403);
  expect((await api<unknown>(farm, `/api/v1/wholesaler/products/501/sales?from=${WEEK.from}&to=${WEEK.to}`)).status).toBe(403);
  await farm.goto('/wholesaler/orders/1276');
  await expect(farm.getByTestId('order-detail-not-found')).toContainText('Buyurtma topilmadi');
  await farm.goto('/wholesaler/returns');
  await expect(farm.getByTestId('returns-empty')).toContainText('Qaytgan tovar va brak yo‘q');
  await expect(farm.locator('main')).not.toContainText('BA-0041');
  await farmContext.close();
  await admin.close();
});

test('mezon 1: sonlar API bilan bir xil — tablar, KPI va «Sotuv hisoboti»', async ({ page }) => {
  await openOrders(page);
  const list = await api<OrderPage>(page, `/api/v1/wholesaler/orders?from=${WEEK.from}&to=${WEEK.to}&limit=1`);
  for (const [name, key] of [['Hammasi', 'ALL'], ['Omborda', 'WAREHOUSE'], ['Yo‘lda', 'TRANSIT'], ['Yetkazildi', 'DELIVERED'], ['Qaytish', 'RETURN'], ['Bekor qilindi', 'CANCELLED']] as const) {
    await expect(tab(page, name)).toHaveText(`${name}${money(list.data.counts[key])}`);
  }
  await expect(page.getByText(`/ ${money(list.data.counts.ALL)} ta buyurtma`)).toBeVisible();

  // KPI = har mahsulot `/sales` yig'indisi (sahifa o'zi sanamaydi).
  const products = await api<{ items: { id: string; status: string }[] }>(page, '/api/v1/wholesaler/products?page=1&limit=100');
  const ids = products.data.items.filter((item) => ['ACTIVE', 'OUT_OF_STOCK', 'ARCHIVED'].includes(item.status)).map((item) => item.id);
  const sales = await Promise.all(ids.map((id) => api<Sales>(page, `/api/v1/wholesaler/products/${id}/sales?from=${WEEK.from}&to=${WEEK.to}`)));
  const sum = (pick: (row: Sales) => number) => sales.reduce((total, row) => total + pick(row.data), 0);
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

  // Viloyat filtri: server sotuvni viloyat kesimida bermaydi — KPI «—» va izoh (soxta son yo'q).
  await page.goto('/wholesaler/orders');
  await page.getByRole('combobox', { name: /Viloyat/ }).selectOption({ label: 'Buxoro viloyati' });
  await expect(kpi(page, 'credited')).toContainText('viloyat kesimidagi hisobni server hali bermaydi');
  await expect(kpi(page, 'delivered')).toContainText('— ta');
});

test('mezon 2: raqamlar panel (FE-23) bilan bir xil — sotilgan, qaytgan, brak', async ({ page }) => {
  await smsLogin(page);
  const stock = page.getByRole('region', { name: 'Tovar holati' });
  await expect(stock).toContainText(/Sotilgan\s*187/);
  await expect(stock).toContainText(/Qaytgan\s*5/);
  await expect(stock).toContainText(/Brak\s*4/);

  // «Barchasi» (pilot boshidan): sizga yozilgan donalar 141 + 46 = panel «Sotilgan» 187 (narx — mahsulot bazaviy narxi).
  await page.goto('/wholesaler/orders?period=all');
  await expect(kpi(page, 'credited')).toContainText(/141 × 140 000 \+ 46 × 58 000/);

  await page.goto('/wholesaler/returns');
  await expect(kpi(page, 'returned')).toContainText('5 dona');
  await expect(kpi(page, 'defective')).toContainText('4 dona');
  await expect(kpi(page, 'defective')).toContainText('qabulda 2, qaytgan tovardan 2');
});

test('holatlar: yuklanish, xato, server bermaydi (404), bo‘sh filtr', async ({ page }) => {
  await smsLogin(page);
  // Xato (500) — qayta urinish.
  await page.route('**/api/v1/wholesaler/orders?**', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ statusCode: 500, message: 'Xato', errorCode: 'INTERNAL_ERROR' }) }));
  await page.goto('/wholesaler/orders');
  await expect(page.getByTestId('orders-error')).toContainText('Buyurtmalar yuklanmadi');
  await page.unroute('**/api/v1/wholesaler/orders?**');
  await page.getByTestId('orders-error').getByRole('button', { name: 'Qayta urinish' }).click();
  await expect(table(page).locator('tbody tr').first()).toBeVisible();

  // Yo'l yo'q (404 «Cannot GET») — izoh; KPI, filtrlar va izoh joyida, soxta qator yo'q.
  const missing = { status: 404, contentType: 'application/json', body: JSON.stringify({ statusCode: 404, message: 'Cannot GET /api/v1/wholesaler/orders', errorCode: 'NOT_FOUND' }) };
  await page.route('**/api/v1/wholesaler/orders?**', (route) => route.fulfill(missing));
  await page.goto('/wholesaler/orders');
  await expect(page.getByTestId('orders-unsupported')).toContainText('Buyurtmalar ro‘yxatini server hali bermaydi');
  await expect(kpi(page, 'credited')).toContainText('so‘m');
  await expect(page.getByRole('search')).toBeVisible();
  await expect(page.getByTestId('orders-table')).toHaveCount(0);
  await page.unroute('**/api/v1/wholesaler/orders?**');

  // Buyurtma tafsiloti yo'q (404 «Cannot GET») — oynada izoh, holat va summa ro'yxatdan.
  await page.route('**/api/v1/wholesaler/orders/*', (route) => route.fulfill({ ...missing, body: JSON.stringify({ statusCode: 404, message: 'Cannot GET', errorCode: 'NOT_FOUND' }) }));
  await page.goto('/wholesaler/orders');
  await table(page).locator('tbody tr').first().click();
  await expect(page.getByTestId('order-detail-unsupported')).toContainText('Holat tarixi va pul yozuvlarini server hali bermaydi');
  await expect(page.getByTestId('order-panel')).toContainText('Buyurtma L-1276');
  await page.keyboard.press('Escape');
  await page.unroute('**/api/v1/wholesaler/orders/*');

  // Bo'sh filtr.
  await page.goto('/wholesaler/orders?q=L-99999');
  await expect(page.getByTestId('orders-empty-filter')).toContainText('Bu filtrda buyurtma yo‘q');

  // Qaytganlar: topshirish aktlari yo'li yo'q — «Olib ketildi» izohi, qolgan tablar ishlaydi.
  await page.route('**/api/v1/wholesaler/stock/return-acts', (route) => route.fulfill({ ...missing, body: JSON.stringify({ statusCode: 404, message: 'Cannot GET', errorCode: 'NOT_FOUND' }) }));
  await page.goto('/wholesaler/returns?tab=PICKED_UP');
  await expect(page.getByTestId('returns-picked-unsupported')).toContainText('Olib ketilgan brak ro‘yxatini server hali bermaydi');
  await expect(page.getByTestId('returns-tab-PICKED_UP')).toContainText('—');
  await page.getByTestId('returns-tab-ALL').click();
  await expect(page.getByTestId('returns-table').locator('tbody tr').first()).toBeVisible();

  // Yuklanish — sekin javob.
  await page.route('**/api/v1/wholesaler/orders?**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    await route.fallback();
  });
  await page.goto('/wholesaler/orders?tab=CANCELLED');
  await expect(page.getByTestId('orders-table').getByRole('status')).toContainText('Yuklanmoqda…');
  await expect(page.getByTestId('order-row-L-1258')).toBeVisible();
});

test('dizayn holati 1.5: qaytish yo‘li va vaqt matnlari (Qaytish tabi)', async ({ page }) => {
  await openOrders(page, '/wholesaler/orders?product=501&tab=RETURN');
  // Tartib — holat o'zgargan vaqti bo'yicha, dizayndagidek; oldin rad etilib Elchi'da turgani — «Qaytmoqda».
  const rows = page.getByTestId('orders-table').locator('tbody tr');
  await expect(rows).toHaveCount(10);
  const numbers = (await rows.evaluateAll((list) => list.map((row) => row.getAttribute('data-testid')))).map((id) => id?.replace('order-row-', ''));
  expect(numbers.slice(0, 8)).toEqual(['L-1056', 'L-1044', 'L-0912', 'L-1029', 'L-1093', 'L-1101', 'L-1078', 'L-0981']);
  await expect(page.getByTestId('order-row-L-1101')).toContainText('Qaytmoqda');
  await expect(page.getByTestId('order-row-L-1101')).toContainText('Elchi’da · 13.01 dan');
  await expect(page.getByTestId('order-row-L-1101')).not.toContainText('Rad etildi');
  // «Hammasi» 1-sahifa: dizayndagi tartib; L-1056 / L-1044 (omborda 14:21 / 14:20 — 1.5 taxtasi) vaqt bo'yicha shu yerga tushadi.
  await page.goto('/wholesaler/orders?product=501');
  await expect(rows).toHaveCount(10);
  const all = (await rows.evaluateAll((list) => list.map((row) => row.getAttribute('data-testid')))).map((id) => id?.replace('order-row-', ''));
  expect(all).toEqual(['L-1276', 'L-1233', 'L-1262', 'L-1056', 'L-1044', 'L-1222', 'L-1209', 'L-1245', 'L-1183', 'L-1157']);
  for (const [number, text] of [
    ['1056', 'omborda 14:21 · saralanmoqda'],
    ['1029', '10:21 · yaroqli, omborga'],
    ['1093', '10:12 · ko‘rib chiqilmoqda'],
    ['0912', '−140 000 so‘m'],
  ] as const) {
    await page.goto(`/wholesaler/orders?product=501&tab=RETURN&q=${number}`);
    await expect(page.getByTestId(`order-row-L-${number}`)).toContainText(text);
  }
  await expect(page.getByTestId('order-row-L-0912')).toContainText('teskari yozildi');
});

