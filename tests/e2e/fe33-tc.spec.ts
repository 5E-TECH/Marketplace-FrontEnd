import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { pushMockLandingLead, resetMockLandingLeads, setMockSellerLeadsNow } from '../../src/mocks/handlers/affiliate';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { installMockApi } from './support/mockApi';

/**
 * FE-33 «Lidlar va buyurtmalar» (sotuvchi-lidlar №74, hujjat-statistika-csv): `GET /affiliate/leads` (BE-28) — davr,
 * sahifa va lid holati serverda; mijoz raqami faqat `****4567`; ism, manzil va S1/S3 varianti yo'q; CSV — FE-06
 * dagi «Lidlar» fayli bilan bir xil. Vaqt qat'iy: 14.01.2027, 14:37 (Toshkent). Mock: oxirgi 7 kunda 62 lid
 * (Statistika bilan bir manba), bugun — 5 ta; sotuvchi A — Jasur (900000001: k7m2qa, p3v9tx), B — Sevara
 * (900000010: s4n8yd).
 */
const NOW = Date.parse('2027-01-14T09:37:00.000Z');
const at = (clock: string) => Date.parse(`2027-01-14T${clock}:00+05:00`);
const CSV_HEADER = 'Keldi;Lid;Sahifa;sub1;Mijoz;Lid holati;Buyurtma;Haq;Haq holati';
const MASK = /^\*{4}\d{4}$/;
/** Backend `AffiliateLeadRowDto` — javobda shundan boshqa maydon yo'q. */
const DTO_KEYS = ['commission', 'commissionState', 'createdAt', 'id', 'orderStatus', 'phoneLast4', 'status', 'streamCode', 'sub1', 'sub2', 'sub3', 'sub4', 'sub5'];
/** `AffiliateLeadsQueryDto` — backend boshqa parametrni 400 bilan qaytaradi (`forbidNonWhitelisted`). */
const QUERY_KEYS = ['from', 'limit', 'page', 'status', 'streamId', 'to'];
/** Backend `DELIVERED_LIKE`: «Yetkazildi» guruhi. */
const DELIVERED_LIKE = ['DELIVERED', 'REMITTED', 'RETURN_REQUESTED', 'SETTLED'];
const LEAD_STATUS_NAMES = ['Yangi', 'Bronda', 'Qayta qo‘ng‘iroq', 'Tasdiqlandi', 'Rad etildi', 'Yaroqsiz', 'Dublikat', 'Aloqa bo‘lmadi'];
const A_CODES = ['k7m2qa', 'p3v9tx'];
const B_CODES = ['s4n8yd'];

interface LeadRow {
  id: string;
  createdAt: string;
  streamCode: string;
  sub1: string | null;
  phoneLast4: string;
  status: string;
  orderStatus: string | null;
  commission: number | null;
  commissionState: string | null;
}
interface LeadsPage {
  items: LeadRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
interface StatsTotals {
  leads: number;
  validLeads: number;
  confirmed: number;
  delivered: number;
  refused: number;
  incomeHold: number;
  incomeAvailable: number;
}

test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ context }) => {
  await installMockApi(context);
  resetMockLandingLeads();
  setMockSellerLeadsNow(NOW);
});

test.afterEach(() => {
  setMockSellerLeadsNow(null);
  resetMockLandingLeads();
});

async function loginSeller(page: Page, phone = '900000001') {
  await page.clock.install({ time: NOW });
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/affiliate$/);
}

/** Sahifadagi hamma `GET /affiliate/leads` so'rovi va javobi (parametrlar, maydonlar). */
function leadsLog(page: Page) {
  const calls: { url: URL; body: LeadsPage | null; status: number }[] = [];
  page.on('response', async (response) => {
    const url = new URL(response.url());
    if (!url.pathname.endsWith('/api/v1/affiliate/leads')) return;
    const json = (await response.json().catch(() => null)) as { data?: LeadsPage } | null;
    calls.push({ url, body: json?.data ?? null, status: response.status() });
  });
  return calls;
}

const leadsResponse = (page: Page, match: (url: URL) => boolean = () => true) =>
  page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname.endsWith('/api/v1/affiliate/leads') && match(url);
  });
const bodyOf = async (response: { json: () => Promise<unknown> }) => ((await response.json()) as { data: LeadsPage }).data;

async function openLeads(page: Page, path = '/affiliate/leads') {
  const response = leadsResponse(page);
  await page.goto(path);
  const body = await bodyOf(await response);
  await expect(page.getByTestId('lead-list')).toBeVisible();
  return body;
}

/** Sotuvchining davrdagi hamma lidi — sahifa ichidan (cookie sessiyasi bilan), 100 tadan. */
async function allLeads(page: Page, apiOrigin: string, from: string, to: string, extra = ''): Promise<LeadRow[]> {
  return page.evaluate(async ({ base, from, to, extra }) => {
    const items: LeadRow[] = [];
    for (let index = 1; index <= 50; index += 1) {
      const response = await fetch(`${base}/api/v1/affiliate/leads?from=${from}&to=${to}&page=${index}&limit=100${extra}`, { credentials: 'include' });
      const data = ((await response.json()) as { data: LeadsPage }).data;
      items.push(...data.items);
      if (index >= data.totalPages) break;
    }
    return items;
  }, { base: apiOrigin, from, to, extra });
}

const rows = (page: Page) => page.getByTestId('lead-row');
const rowIds = async (page: Page) => (await rows(page).getByRole('button', { name: /^L-\d+$/ }).allTextContents()).map((text) => text.replace(/^L-/, ''));

async function pickOption(page: Page, name: string, text: RegExp) {
  const select = page.getByRole('combobox', { name });
  const value = await select.locator('option', { hasText: text }).first().getAttribute('value');
  await select.selectOption(value ?? '');
}

async function download(page: Page, action: () => Promise<void>) {
  const [file] = await Promise.all([page.waitForEvent('download'), action()]);
  const raw = await readFile(await file.path(), 'utf8');
  return { name: file.suggestedFilename(), raw, lines: raw.replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/) };
}

/** Sahifada (va tafsilotda) to'liq raqam, manzil va S1/S3 varianti yo'q (mezon 1, 4). */
async function expectNoPrivateData(page: Page, secrets: readonly string[] = []) {
  const text = await page.locator('body').innerText();
  expect(text).not.toMatch(/\+?998[\s-]?\d{2}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}/);
  expect(text).not.toMatch(/\b\d{9}\b/);
  expect(text).not.toMatch(/\bS[13]\b/);
  expect(text).not.toMatch(/Variant|Manzil:|Yetkazish manzili/);
  const html = await page.content();
  for (const secret of secrets) expect(html).not.toContain(secret);
}

const shot = async (page: Page, name: string) => {
  if (process.env.E2E_SHOTS_DIR) await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/${name}.png`, fullPage: true });
};

const noHorizontalScroll = async (page: Page) => {
  const overflow = await page.evaluate(() => ({
    doc: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    body: document.body.scrollWidth - document.body.clientWidth,
  }));
  expect(overflow.doc, 'hujjat gorizontal aylanmaydi').toBeLessThanOrEqual(0);
  expect(overflow.body, 'body gorizontal aylanmaydi').toBeLessThanOrEqual(0);
};

/** Ikkinchi sotuvchi — o'sha mock bazada (reset yo'q), o'z oynasida va o'z soati bilan. */
async function secondSeller(browser: Browser): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await installMockApi(context, { reset: false });
  const page = await context.newPage();
  await loginSeller(page, '900000010');
  return { context, page };
}

test('TC1 — 10 ta lid → 10 qator; raqam faqat ****xxxx, ism, manzil va to‘liq raqam yo‘q', async ({ page }) => {
  // Bugun mockda 5 lid (Statistika bilan bir manba) + sotuvchi sahifasi formasidan yana 5 ta — jami 10.
  const phones = ['+998901110101', '+998935550202', '+998977770303', '+998998880404', '+998331230505'];
  phones.forEach((phone, index) => pushMockLandingLead({ code: A_CODES[index % 2], phone, name: 'Aziza Karimova', addressLine: 'Chilonzor 9-kvartal, 14-uy', sub1: 'tg-kanal', at: at(`${10 + index}:05`) }));
  const log = leadsLog(page);
  await loginSeller(page);
  const body = await openLeads(page, '/affiliate/leads?period=today');

  expect(body.total).toBe(10);
  await expect(rows(page)).toHaveCount(10);
  await expect(page.getByTestId('lead-list')).toContainText('/ 10 ta lid');
  const customers = await rows(page).locator('td[data-col="customer"]').allTextContents();
  expect(customers).toHaveLength(10);
  for (const customer of customers) expect(customer).toMatch(MASK);
  for (const phone of phones) expect(customers).toContain(`****${phone.slice(-4)}`);
  // Qatorlar API javobi bilan bir xil va eng yangisi tepada.
  expect(await rowIds(page)).toEqual(body.items.map((item) => item.id));

  // Javobda faqat backend DTO maydonlari; so'rovda faqat ruxsat etilgan parametrlar.
  const calls = log.filter((call) => call.body);
  expect(calls.length).toBeGreaterThan(0);
  for (const call of calls) {
    expect([...new Set(call.url.searchParams.keys())].every((key) => QUERY_KEYS.includes(key))).toBe(true);
    for (const item of call.body!.items) {
      expect(Object.keys(item).sort()).toEqual(DTO_KEYS);
      expect(item.phoneLast4).toMatch(MASK);
    }
  }
  await expectNoPrivateData(page, [...phones.map((phone) => phone.slice(4)), 'Aziza Karimova', 'Chilonzor']);
  await shot(page, 'tc1-10-lid');
});

test('TC2 — «Buyurtma: Yetkazildi» → faqat yetkazilganlar; «Lid holati» — server filtri', async ({ page }) => {
  const log = leadsLog(page);
  await loginSeller(page);
  const first = await openLeads(page);
  expect(first.total).toBe(62);
  await expect(rows(page)).toHaveCount(10);

  // «Yetkazildi» — buyurtma bosqichi (backend `DELIVERED_LIKE`): serverda bunday filtr yo'q — davrdagi hamma lid 100 tadan
  // olinib, shu yerda saralanadi. Backendga noma'lum parametr yuborilmaydi (u 400 qaytaradi).
  const full = leadsResponse(page, (url) => url.searchParams.get('limit') === '100');
  await pickOption(page, 'Buyurtma', /^Yetkazildi$/);
  await expect(page).toHaveURL(/order=DELIVERED/);
  const all = await bodyOf(await full);
  expect(all.total).toBe(62);
  const expected = all.items.filter((item) => item.orderStatus && DELIVERED_LIKE.includes(item.orderStatus));
  expect(expected.length).toBeGreaterThan(0);
  await expect(rows(page)).toHaveCount(Math.min(10, expected.length));
  expect(await rowIds(page)).toEqual(expected.slice(0, 10).map((item) => item.id));
  await expect(page.getByTestId('lead-list')).toContainText(`/ ${expected.length} ta lid`);
  const badges = await rows(page).locator('td:nth-child(7)').allInnerTexts();
  for (const badge of badges) expect(badge).toMatch(/^(Yetkazildi|Pul o‘tkazildi|Qaytarish so‘raldi|Yopildi)/);
  for (const call of log) expect([...call.url.searchParams.keys()].every((key) => QUERY_KEYS.includes(key))).toBe(true);
  await shot(page, 'tc2-yetkazildi');

  // «Lid holati: Tasdiqlandi» — server `status=CONFIRMED`, sahifa ham serverda (limit=10).
  await page.getByRole('button', { name: 'Buyurtma filtrini tozalash' }).click();
  const confirmed = leadsResponse(page, (url) => url.searchParams.get('status') === 'CONFIRMED' && url.searchParams.get('limit') === '10');
  await pickOption(page, 'Lid holati', /^Tasdiqlandi$/);
  const server = await bodyOf(await confirmed);
  expect(server.items.every((item) => item.status === 'CONFIRMED')).toBe(true);
  await expect(page.getByTestId('lead-list')).toContainText(`/ ${server.total} ta lid`);
  await expect(rows(page)).toHaveCount(Math.min(10, server.total));
  const statuses = await rows(page).locator('td:nth-child(6)').allInnerTexts();
  for (const status of statuses) expect(status).toMatch(/^Tasdiqlandi/);
});

test('Filtrlar — ketma-ket ikki o‘zgarish yo‘qolmaydi («Buyurtma» tozalash → «Lid holati» tanlash)', async ({ page }) => {
  await loginSeller(page);
  await openLeads(page, '/affiliate/leads?order=DELIVERED');
  const clear = page.getByRole('button', { name: 'Buyurtma filtrini tozalash' });
  const select = await page.getByRole('combobox', { name: 'Lid holati' }).elementHandle();
  const confirmed = leadsResponse(page, (url) => url.searchParams.get('status') === 'CONFIRMED' && url.searchParams.get('limit') === '10');
  // Ikkala hodisa bitta vazifada: sahifa qayta render qilinishiga ulgurmaydi — ikkinchisi birinchisini o'chirmasligi kerak.
  await clear.evaluate((button, element) => {
    (button as HTMLButtonElement).click();
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(element, 'CONFIRMED');
    (element as HTMLSelectElement).dispatchEvent(new Event('change', { bubbles: true }));
  }, select);
  await expect(page).toHaveURL(/status=CONFIRMED/);
  await expect(page).not.toHaveURL(/order=/);
  const server = await bodyOf(await confirmed);
  await expect(page.getByTestId('lead-list')).toContainText(`/ ${server.total} ta lid`);
  await expect(page.getByRole('combobox', { name: 'Buyurtma' })).toHaveValue('');
});

test('TC3 — CSV: ustunlar hujjat-statistika-csv bilan bir xil; manzil va variant ustuni yo‘q', async ({ page }) => {
  await loginSeller(page);
  await openLeads(page);
  const apiOrigin = new URL(page.url()).origin;
  const all = await allLeads(page, apiOrigin, '2027-01-08', '2027-01-14');
  expect(all).toHaveLength(62);

  const file = await download(page, () => page.getByTestId('lead-csv').click());
  expect(file.name).toBe('lidlar_08.01-14.01.2027.csv');
  expect(file.raw.startsWith('\uFEFF')).toBe(true);
  expect(file.lines[0]).toBe(CSV_HEADER);
  expect(file.lines[0]).not.toMatch(/manzil|variant|ism|telefon|address|name|phone|S1|S3/i);
  const data = file.lines.slice(1).map((line) => line.split(';'));
  expect(data).toHaveLength(62);
  for (const cells of data) {
    expect(cells).toHaveLength(9);
    expect(cells[4]).toMatch(MASK);
    expect(LEAD_STATUS_NAMES).toContain(cells[5]);
  }
  expect(data.map((cells) => cells[1])).toEqual(all.map((item) => `L-${item.id}`));
  expect(file.raw).not.toMatch(/\+?998\d{9}/);
  await expect(page.getByText(/lidlar_08\.01-14\.01\.2027\.csv/)).toBeVisible();

  // FE-06 «Statistika» → Eksport → «Lidlar»: xuddi shu fayl (bitta quruvchi, bitta manba).
  await page.goto('/affiliate/stats');
  await expect(page.getByTestId('stats-funnel')).toBeVisible();
  await page.getByRole('button', { name: 'Eksport', exact: true }).click();
  await page.getByRole('menuitem', { name: /^CSV/ }).click();
  const dialog = page.getByRole('dialog', { name: /Eksport — Statistika/ });
  await dialog.getByRole('radio', { name: /^Lidlar/ }).check();
  const stats = await download(page, () => dialog.getByRole('button', { name: 'Eksport qilish' }).click());
  expect(stats.name).toBe(file.name);
  expect(stats.lines).toEqual(file.lines);

  // Filtrlangan CSV: «Buyurtma: Yetkazildi» — faqat ekrandagi lidlar.
  await page.goto('/affiliate/leads?order=DELIVERED');
  await expect(rows(page).first()).toBeVisible();
  const delivered = all.filter((item) => item.orderStatus && DELIVERED_LIKE.includes(item.orderStatus));
  const filtered = await download(page, () => page.getByTestId('lead-csv').click());
  expect(filtered.lines[0]).toBe(CSV_HEADER);
  expect(filtered.lines.slice(1).map((line) => line.split(';')[1])).toEqual(delivered.map((item) => `L-${item.id}`));
  for (const line of filtered.lines.slice(1)) expect(line.split(';')[6]).toMatch(/^(Yetkazildi|Pul o‘tkazildi|Qaytarish so‘raldi|Yopildi)$/);
});

test('TC4 — sotuvchi A sotuvchi B ning lidlarini ko‘rmaydi (va aksincha)', async ({ page, browser }) => {
  const logA = leadsLog(page);
  await loginSeller(page);
  await openLeads(page, '/affiliate/leads?period=last30');
  const apiOrigin = new URL(page.url()).origin;
  const leadsA = await allLeads(page, apiOrigin, '2026-12-16', '2027-01-14');
  expect(leadsA.length).toBeGreaterThan(0);
  expect(new Set(leadsA.map((item) => item.streamCode))).toEqual(new Set(A_CODES));
  const streamsA = await page.evaluate(async (base) => ((await (await fetch(`${base}/api/v1/affiliate/streams`, { credentials: 'include' })).json()) as { data: { items: { id: string }[] } }).data.items, apiOrigin);

  const { context, page: other } = await secondSeller(browser);
  const logB = leadsLog(other);
  await openLeads(other, '/affiliate/leads?period=last30');
  const leadsB = await allLeads(other, apiOrigin, '2026-12-16', '2027-01-14');
  expect(leadsB.length).toBeGreaterThan(0);
  expect(new Set(leadsB.map((item) => item.streamCode))).toEqual(new Set(B_CODES));
  const idsA = new Set(leadsA.map((item) => item.id));
  expect(leadsB.filter((item) => idsA.has(item.id))).toEqual([]);
  // Ekranda B faqat o'z sahifasini ko'radi.
  const chips = await other.getByTestId('lead-row').locator('td:nth-child(3)').allInnerTexts();
  expect(chips.length).toBeGreaterThan(0);
  for (const chip of chips) expect(chip).toContain('s4n8yd');

  // A ning lid raqami bo'yicha qidiruv — «… sizning lidlaringiz orasida yo‘q».
  const foreign = leadsA[0].id;
  await other.getByRole('searchbox', { name: 'Qidiruv' }).fill(`L-${foreign}`);
  await expect(other.getByTestId('lead-search-empty')).toContainText(`L-${foreign} sizning lidlaringiz orasida yo‘q`);
  // A ning lidi havolasi — «Lid ochilmadi»; A ning sahifasi (`streamId`) — server bo'sh ro'yxat qaytaradi.
  await other.goto(`/affiliate/leads?lead=${foreign}`);
  await expect(other.getByTestId('lead-detail')).toContainText('Lid ochilmadi');
  const viaForeignStream = await allLeads(other, apiOrigin, '2026-12-16', '2027-01-14', `&streamId=${streamsA[0].id}`);
  expect(viaForeignStream).toEqual([]);
  await other.goto(`/affiliate/leads?period=last30&page=${streamsA[0].id}`);
  await expect(other.getByTestId('lead-row').first()).toBeVisible();
  for (const chip of await other.getByTestId('lead-row').locator('td:nth-child(3)').allInnerTexts()) expect(chip).toContain('s4n8yd');

  // Sotuvchi tokendan aniqlanadi: hech bir so'rovda `affiliateId` yo'q.
  for (const call of [...logA, ...logB]) expect(call.url.searchParams.has('affiliateId')).toBe(false);
  await context.close();
});

test('TC5 — sotuvchi sahifasidan kelgan lid ro‘yxatda paydo bo‘ladi, raqam ****4567', async ({ page }) => {
  await loginSeller(page);
  const before = await openLeads(page);
  await expect(rows(page)).toHaveCount(10);
  expect(before.total).toBe(62);

  // Mijoz p3v9tx sahifasida formani to'ldirdi (backend `POST /leads`): bazada ism, to'liq raqam va manzil bor.
  const id = pushMockLandingLead({ code: 'p3v9tx', phone: '+998901234567', name: 'Aziza Rahimova', addressLine: 'Turkiston ko‘chasi, 27-uy', sub1: 'fb-reels-1', at: NOW });
  const next = leadsResponse(page);
  // «Real vaqtda»: ro'yxat 30 soniyada yangilanadi.
  await page.clock.fastForward('00:31');
  const after = await bodyOf(await next);
  expect(after.total).toBe(63);
  expect(after.items[0]).toEqual({ id, createdAt: new Date(NOW).toISOString(), streamCode: 'p3v9tx', sub1: 'fb-reels-1', sub2: null, sub3: null, sub4: null, sub5: null, phoneLast4: '****4567', status: 'NEW', orderStatus: null, commission: null, commissionState: null });

  const top = rows(page).first();
  await expect(top.getByRole('button', { name: `L-${id}`, exact: true })).toBeVisible();
  await expect(top.locator('td[data-col="customer"]')).toHaveText('****4567');
  await expect(top).toContainText('p3v9tx');
  await expect(top).toContainText('fb-reels-1');
  await expect(top).toContainText('Yangi');
  await expect(top).toHaveAttribute('data-fresh', 'true');
  await expect(page.getByTestId('lead-list')).toContainText('/ 63 ta lid');

  // Tafsilot ham faqat ****4567: ism, manzil va to'liq raqam yo'q.
  await top.getByRole('button', { name: `L-${id}`, exact: true }).click();
  const detail = page.getByTestId('lead-detail');
  await expect(detail.getByRole('heading', { name: `L-${id}` })).toBeVisible();
  await expect(detail.locator('dl')).toContainText('Mijoz****4567');
  await expect(detail.locator('dl')).toContainText('Sahifap3v9tx');
  await expectNoPrivateData(page, ['901234567', 'Aziza Rahimova', 'Turkiston']);
  await shot(page, 'tc5-yangi-lid');
});

test.describe('360 px', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('TC6 — 360 px: ro‘yxat, filtrlar, «Yana 10 ta» va lid sahifasi gorizontal aylanmaydi', async ({ page }) => {
    await loginSeller(page);
    await openLeads(page);
    const cards = page.getByTestId('lead-card');
    await expect(cards).toHaveCount(10);
    await expect(page.getByText('10 / 62 ta lid ko‘rsatildi')).toBeVisible();
    await noHorizontalScroll(page);
    await expect(page.getByTestId('lead-csv')).toBeVisible();
    await shot(page, 'tc6-360-royxat');

    // «Filtrlar» varag'i: 5 filtr butun kenglikda.
    await page.getByRole('button', { name: 'Filtrlar', exact: true }).click();
    const sheet = page.getByTestId('lead-filter-sheet');
    await expect(sheet).toBeVisible();
    await noHorizontalScroll(page);
    await sheet.getByLabel('Lid holati').selectOption('CONFIRMED');
    await shot(page, 'tc6-360-filtrlar');
    const confirmed = leadsResponse(page, (url) => url.searchParams.get('status') === 'CONFIRMED');
    await sheet.getByRole('button', { name: /lidni ko‘rsatish|Ko‘rsatish/ }).click();
    const server = await bodyOf(await confirmed);
    await expect(cards).toHaveCount(Math.min(10, server.total));
    await expect(page.getByRole('button', { name: /^Filtrlar/ })).toContainText('1');
    // Faol filtr qidiruv ostida «Lid holati: Tasdiqlandi ✕» (sotuvchi-lidlar.mobil).
    const active = page.getByTestId('lead-active-filters');
    await expect(active.getByRole('combobox', { name: 'Lid holati' })).toHaveValue('CONFIRMED');
    await noHorizontalScroll(page);
    await shot(page, 'tc6-360-faol-filtr');
    await active.getByRole('button', { name: 'Lid holati filtrini tozalash' }).click();
    await expect(active).toHaveCount(0);
    await expect(page).not.toHaveURL(/status=/);

    // «Yana 10 ta lid» — 20 ta.
    await page.goto('/affiliate/leads');
    await expect(cards).toHaveCount(10);
    await page.getByRole('button', { name: 'Yana 10 ta lid' }).click();
    await expect(cards).toHaveCount(20);
    await expect(page.getByText('20 / 62 ta lid ko‘rsatildi')).toBeVisible();
    await noHorizontalScroll(page);

    // Lid sahifasi (telefon): «Orqaga: Lidlar», raqam ****xxxx.
    const label = await cards.first().getAttribute('aria-label');
    const id = /L-(\d+)/.exec(label ?? '')?.[1];
    expect(id).toBeTruthy();
    await cards.first().click();
    await expect(page).toHaveURL(new RegExp(`/affiliate/leads/${id}$`));
    const detail = page.getByTestId('lead-detail');
    await expect(detail.locator('dl')).toContainText(/Mijoz\*{4}\d{4}/);
    await noHorizontalScroll(page);
    await expectNoPrivateData(page);
    await shot(page, 'tc6-360-lid');
  });
});

test('Mezon 1, 4 — to‘liq raqam, manzil va S1/S3 varianti ro‘yxatda, tafsilotda va javobda yo‘q', async ({ page, context }) => {
  // Taklif maydonlari bilan ham (manba, holat vaqti, tafsilot) — raqam faqat ****xxxx.
  await context.addCookies([{ name: 'mockSellerLeads', value: 'taklif', url: test.info().project.use.baseURL }]);
  const log = leadsLog(page);
  await loginSeller(page);
  await openLeads(page);
  await expect(rows(page)).toHaveCount(10);
  await expectNoPrivateData(page);
  const detailResponse = page.waitForResponse((response) => /\/api\/v1\/affiliate\/leads\/\d+$/.test(new URL(response.url()).pathname));
  await rows(page).first().getByRole('button', { name: /^L-\d+$/ }).click();
  const detail = ((await (await detailResponse).json()) as { data: Record<string, unknown> }).data;
  for (const key of ['name', 'customerName', 'phone', 'address', 'addressLine', 'variant', 'variantId', 'landingVariant']) expect(detail).not.toHaveProperty(key);
  expect(String(detail.phoneLast4)).toMatch(MASK);
  await expect(page.getByTestId('lead-detail')).toContainText('Lid yo‘li');
  await expectNoPrivateData(page);
  for (const call of log) {
    for (const item of call.body?.items ?? []) {
      for (const key of ['name', 'phone', 'address', 'addressLine', 'variant']) expect(item).not.toHaveProperty(key);
    }
  }
  await shot(page, 'mezon-tafsilot');
});

test('Mezon 3 — «Lidlaringiz taqdiri» raqamlari FE-06 «Statistika» bilan bir xil', async ({ page }) => {
  await loginSeller(page);
  const statsResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname.endsWith('/api/v1/affiliate/stats') && url.searchParams.get('groupBy') === 'DAY' && !url.searchParams.has('streamId');
  });
  await page.goto('/affiliate/stats');
  const totals = ((await (await statsResponse).json()) as { data: { totals: StatsTotals } }).data.totals;
  const funnel = page.getByTestId('stats-funnel');
  await expect(funnel).toBeVisible();
  const kpi = async (field: string) => Number(((await funnel.locator(`[data-kpi="${field}"]`).locator('span').nth(1).textContent()) ?? '').replace(/\D/g, ''));
  const onStats = { leads: await kpi('leads'), confirmed: await kpi('confirmed'), delivered: await kpi('delivered'), refused: await kpi('refused') };
  expect(onStats).toEqual({ leads: totals.leads, confirmed: totals.confirmed, delivered: totals.delivered, refused: totals.refused });

  await page.getByRole('link', { name: 'Lidlar' }).first().click();
  await expect(page).toHaveURL(/\/affiliate\/leads/);
  const fate = page.getByTestId('lead-fate');
  const legend = async (key: string) => Number(await fate.locator(`li[data-fate="${key}"] strong`).textContent());
  await expect(fate.locator('li[data-fate="delivered"] strong')).toHaveText(String(totals.delivered));
  expect(await legend('refused')).toBe(totals.refused);
  expect(await legend('invalid')).toBe(totals.leads - totals.validLeads);
  expect(await legend('noOrder')).toBe(Math.max(0, totals.validLeads - totals.confirmed));
  expect(await legend('inTransit')).toBe(Math.max(0, totals.confirmed - totals.delivered - totals.refused));
  await expect(fate).toContainText(`${totals.leads} lid → ${totals.confirmed} buyurtma → ${totals.delivered} yetkazildi`);
  const income = totals.incomeHold + totals.incomeAvailable;
  expect(Number(((await fate.getByTestId('lead-fate-income').textContent()) ?? '').replace(/\D/g, ''))).toBe(income);
  await expect(fate).toContainText('Statistika bilan bir xil');
  await shot(page, 'mezon-taqdir');
});

test('Holatlar — yuklanmoqda, xato va qayta urinish, bo‘sh, filtr bo‘sh, tekshiruvda', async ({ page, context }) => {
  await loginSeller(page);

  // Yuklanmoqda (skelet) → xato (500) → «Qayta urinish» → ro'yxat.
  let mode: 'slow' | 'fail' | 'ok' = 'slow';
  await page.route('**/api/v1/affiliate/leads?*', async (route) => {
    if (mode === 'slow') {
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      await route.fallback();
    } else if (mode === 'fail') {
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ statusCode: 500, message: 'Internal server error', errorCode: 'INTERNAL' }) });
    } else {
      await route.fallback();
    }
  });
  await page.goto('/affiliate/leads');
  await expect(page.getByTestId('lead-skeleton')).toBeVisible();
  await shot(page, 'holat-yuklanmoqda');
  await expect(rows(page)).toHaveCount(10);
  mode = 'fail';
  await page.goto('/affiliate/leads?period=yesterday');
  const error = page.getByTestId('lead-list').getByTestId('load-error');
  await expect(error).toContainText('Ma’lumotni yuklab bo‘lmadi', { timeout: 15_000 });
  await shot(page, 'holat-xato');
  mode = 'ok';
  await error.getByRole('button', { name: 'Qayta urinish' }).click();
  await expect(rows(page)).toHaveCount(5);
  await page.unroute('**/api/v1/affiliate/leads?*');

  // Filtr bo'yicha bo'sh: yaroqsiz lidda buyurtma bo'lmaydi — «Lid holati: Yaroqsiz» + «Buyurtma: Yetkazildi».
  await page.goto('/affiliate/leads?period=today&status=INVALID&order=DELIVERED');
  await expect(page.getByTestId('lead-filter-empty')).toContainText('Bu filtr bo‘yicha lid yo‘q');
  await page.getByRole('button', { name: 'Filtrlarni tozalash' }).click();
  await expect(rows(page)).toHaveCount(5);

  // Hali lid yo'q (backend: bo'sh sahifa, `totalPages: 0`).
  await page.route('**/api/v1/affiliate/leads?*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ statusCode: 200, message: 'OK', data: { items: [], total: 0, page: 1, limit: 10, totalPages: 0 } }) }));
  await page.goto('/affiliate/leads?period=today');
  await expect(page.getByTestId('lead-empty')).toContainText('Hali lid yo‘q');
  await expect(page.getByTestId('lead-empty').getByRole('button', { name: 'Havolani nusxalash' })).toBeVisible();
  await shot(page, 'holat-bosh');
  await page.unroute('**/api/v1/affiliate/leads?*');

  // Tekshiruvda (bir IP dan ko'p ariza): backend raqam o'rniga «****» beradi — «yashirin», lid ochilmaydi.
  await context.addCookies([{ name: 'mockSellerLeads', value: 'review', url: test.info().project.use.baseURL }]);
  await page.goto('/affiliate/leads?period=today');
  await expect(page.getByTestId('lead-review')).toContainText('7 ta ariza tekshiruvda');
  const review = rows(page).filter({ hasText: 'Tekshiruvda' });
  await expect(review.first()).toBeVisible();
  await expect(review.first().locator('td[data-col="customer"]')).toHaveText('yashirin');
  await expect(review.first().getByRole('button')).toHaveCount(0);
  await shot(page, 'holat-tekshiruvda');
});
