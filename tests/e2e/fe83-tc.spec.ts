import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { deliverMockRepeatOrder, mockRepeatGrantedCustomer, releaseMockRepeatShares, setMockRepeatSharePercent } from '../../src/mocks/handlers/repeatPurchase';
import { setMockNow } from '../../src/mocks/mockClock';
import { formatMoney } from '../../src/shared/ui/MoneyText/formatMoney';
import { openStaffLogin } from './support/auth';
import { findClippedBlocks } from './support/layout';
import { installMockApi } from './support/mockApi';
import { mainNav, pageTitle } from './support/shell';

/**
 * FE-83: admin «Sayt kontenti · Takroriy xarid» (kampaniyalar, ulush foizi, mijoz roziligi) va sotuvchi «Balans ·
 * Takroriy xarid» (ulush). Taxtalar chizilmagan — «Ommaviy xabarlar» (FE-62) va «Balans» / «Reyting» (FE-07, FE-58)
 * naqshlari. Mock = backend (`src/mocks/handlers/repeatPurchase.ts`): BE-110 statistika va BE-108 rozilik — real
 * shakl; BE-109 kampaniyalari — taklif (docs/api-taklif/fe-83-takroriy-xarid.md), real serverda 404.
 * Sotuvchilar: Jasur (900000001, U-0001), Sevara (900000010, U-0010); admin Nodira K. (900000007), superadmin
 * Akmal S. (900000008). Vaqt — 23.12.2026, 10:00 (Toshkent).
 */
const NOW = Date.parse('2026-12-23T10:00:00+05:00');
const SELLER_PAGE = '/affiliate/balance/repeat-share';
const ADMIN_PAGE = '/admin/site-content/repeat-purchase';
const INTERNAL = /\[taklif\]|\bBE-\d|\bFE-\d|\bEQ-\d|\bTZ\b|API da yo/;

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context, page }) => {
  test.setTimeout(120_000);
  await installMockApi(context);
  setMockNow(NOW);
  await page.clock.setFixedTime(NOW);
});

const sum = (value: number) => `${formatMoney(value)} so‘m`;

async function loginSeller(page: Page, phone = '900000001') {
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

/** Ikkinchi foydalanuvchi — o'sha mock bazada (reset yo'q). */
async function secondPage(browser: Browser, viewport = { width: 1440, height: 1000 }) {
  const context = await browser.newContext({ viewport });
  await installMockApi(context, { reset: false });
  const page = await context.newPage();
  await page.clock.setFixedTime(NOW);
  return page;
}

/** Server javobi — sahifa o'zi ishlatadigan sessiya bilan. */
async function api<T>(page: Page, method: string, path: string, body?: unknown): Promise<{ status: number; data: T; message: unknown }> {
  return page.evaluate(async ({ verb, url, payload }) => {
    const token = sessionStorage.getItem('elchi_access_token');
    const headers: Record<string, string> = { 'content-type': 'application/json', 'X-Requested-With': 'XMLHttpRequest', ...(token ? { authorization: `Bearer ${token}` } : {}) };
    const response = await fetch(`/api/v1${url}`, { method: verb, credentials: 'include', headers, body: payload === undefined ? undefined : JSON.stringify(payload) });
    const json = (await response.json().catch(() => null)) as { data?: unknown; message?: unknown } | null;
    return { status: response.status, data: (json?.data ?? null) as T, message: json?.message ?? null };
  }, { verb: method, url: path, payload: body });
}

async function scenario(context: BrowserContext, value: string) {
  await context.addCookies([{ name: 'mockRepeatPurchase', value, url: test.info().project.use.baseURL }]);
}

interface Stats { orders: number; total: number; hold: number; available: number; reversed: number; lastSharePercent: number | null }
interface Results { candidates: number; recipients: number; excludedNoConsent: number; sent: number; failed: number; unsubscribed: number; opened: number; ordered: number; confirmed: number; delivered: number; revenue: number; shareTotal: number }
interface Campaign { id: string; name: string; status: string; results: Results; product: { id: string; name: string } }
interface CampaignsPage { items: Campaign[]; total: number; counts: Record<string, number> }
interface Preview { candidates: number; recipients: number; excluded: { noConsent: number; revoked: number; noChannel: number }; offer: { offerPrice: number; regularPrice: number; share: number; sharePercent: number } | null }
interface Balance { hold: number; available: number }

/** Kampaniya taklif qilinadigan birinchi faol tovar (mock segmenti shu ro'yxatdan). */
const firstProduct = () => {
  const item = db.adminProducts.find((product) => product.status === 'ACTIVE' && product.cpaEnabled && product.approvedPrice);
  if (!item) throw new Error('faol tovar yo‘q');
  return item;
};

async function expectSellerStats(page: Page, stats: Stats) {
  await expect(page.getByTestId('repeat-kpi-orders-value')).toHaveText(formatMoney(stats.orders));
  await expect(page.getByTestId('repeat-kpi-total-value')).toHaveText(sum(stats.total));
  await expect(page.getByTestId('repeat-kpi-hold-value')).toHaveText(sum(stats.hold));
  await expect(page.getByTestId('repeat-kpi-available-value')).toHaveText(sum(stats.available));
  await expect(page.getByTestId('repeat-kpi-reversed-value')).toHaveText(sum(stats.reversed));
}

async function openNewCampaign(page: Page) {
  await page.getByTestId('repeat-new').click();
  const dialog = page.getByTestId('repeat-campaign-dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

async function fillCampaign(page: Page, name: string, productName: string) {
  const dialog = page.getByTestId('repeat-campaign-dialog');
  await dialog.getByTestId('repeat-form-name').fill(name);
  await dialog.getByRole('combobox', { name: 'Taklif qilinadigan tovar' }).click();
  await page.getByRole('option', { name: new RegExp(`^${productName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }).first().click();
}

async function runPreview(page: Page): Promise<Preview> {
  const dialog = page.getByTestId('repeat-campaign-dialog');
  const [response] = await Promise.all([
    page.waitForResponse((item) => item.url().includes('/api/v1/admin/repeat-campaigns/preview') && item.request().method() === 'POST'),
    dialog.getByTestId('repeat-preview-run').click(),
  ]);
  const json = (await response.json()) as { data: Preview };
  await expect(dialog.getByTestId('repeat-preview-count')).toBeVisible();
  return json.data;
}

test('TC1: kampaniya natijalari API bilan bir xil — jadval, holat sonlari, natijalar oynasi; yangi kampaniya ko‘rib chiqish = server', async ({ page }) => {
  await loginStaff(page);
  await mainNav(page).getByRole('link', { name: 'Sayt kontenti', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/site-content$/);
  await expect(pageTitle(page)).toHaveText('Sayt kontenti');
  await expect(page.getByTestId('site-content-tab-repeat')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('repeat-settings-percent')).toHaveText('3%');

  const list = await api<CampaignsPage>(page, 'GET', '/admin/repeat-campaigns?page=1&limit=20');
  expect(list.status).toBe(200);
  const rows = page.getByTestId('repeat-campaign-row');
  await expect(rows).toHaveCount(list.data.items.length);
  const total = Object.values(list.data.counts).reduce((acc, value) => acc + value, 0);
  await expect(page.getByTestId('repeat-filter-all')).toContainText(String(total));
  for (const [status, count] of Object.entries(list.data.counts)) {
    if (count) await expect(page.getByTestId(`repeat-filter-${status}`)).toContainText(String(count));
  }
  for (const item of list.data.items) {
    const row = page.locator(`[data-testid="repeat-campaign-row"][data-id="${item.id}"]`);
    await expect(row).toHaveAttribute('data-status', item.status);
    await expect(row.getByTestId('repeat-cell-recipients')).toHaveText(formatMoney(item.results.recipients));
    await expect(row.getByTestId('repeat-cell-opened')).toHaveText(formatMoney(item.results.opened));
    await expect(row.getByTestId('repeat-cell-ordered')).toHaveText(formatMoney(item.results.ordered));
    await expect(row.getByTestId('repeat-cell-delivered')).toHaveText(formatMoney(item.results.delivered));
    await expect(row.getByTestId('repeat-cell-share')).toHaveText(sum(item.results.shareTotal));
  }

  // Natijalar oynasi = GET /admin/repeat-campaigns/{id}.
  const sent = list.data.items.find((item) => item.status === 'SENT');
  expect(sent).toBeTruthy();
  const detail = await api<Campaign>(page, 'GET', `/admin/repeat-campaigns/${sent?.id ?? ''}`);
  await page.locator(`[data-testid="repeat-campaign-row"][data-id="${sent?.id ?? ''}"]`).click();
  const dialog = page.getByTestId('repeat-result-dialog');
  await expect(dialog).toBeVisible();
  const r = detail.data.results;
  const numbers: Array<[string, string]> = [
    ['candidates', formatMoney(r.candidates)], ['excluded', formatMoney(r.excludedNoConsent)], ['recipients', formatMoney(r.recipients)],
    ['sent', formatMoney(r.sent)], ['failed', formatMoney(r.failed)], ['unsubscribed', formatMoney(r.unsubscribed)],
    ['confirmed', formatMoney(r.confirmed)], ['revenue', sum(r.revenue)], ['share', sum(r.shareTotal)],
  ];
  for (const [id, text] of numbers) await expect(dialog.getByTestId(`repeat-result-${id}`).locator('dd')).toHaveText(text);
  await expect(dialog.getByTestId('repeat-result-opened').locator('dd')).toContainText(formatMoney(r.opened));
  await expect(dialog.getByTestId('repeat-result-opened').locator('small')).toHaveText(`${String(Math.round((r.opened / r.sent) * 100))}% yuborilganlardan`);
  await expect(dialog.getByTestId('repeat-result-ordered').locator('dd')).toContainText(formatMoney(r.ordered));
  await expect(dialog.getByTestId('repeat-result-delivered').locator('dd')).toContainText(formatMoney(r.delivered));
  await expect(dialog).not.toContainText(INTERNAL);
  await dialog.getByRole('button', { name: 'Yopish' }).last().click();

  // Yangi kampaniya: ko'rib chiqish soni va narxi — server javobi; yaratilgani ro'yxatda o'sha son bilan.
  const product = firstProduct();
  await openNewCampaign(page);
  await fillCampaign(page, 'Qishki takroriy taklif', product.name);
  const form = page.getByTestId('repeat-campaign-dialog');
  // Ertaga 10:00 ga rejalashtiriladi — holat yuborilguncha «Rejalashtirilgan» bo'lib turadi (ro'yxat har 10 s yangilanadi).
  await form.getByTestId('repeat-form-when').getByRole('radio', { name: 'Rejalashtirish' }).click();
  await form.getByLabel('Sana', { exact: true }).fill('24.12.2026');
  await form.getByTestId('repeat-form-name').click(); // kalendar oynasi yopiladi (Escape butun oynani yopadi)
  const preview = await runPreview(page);
  await expect(form.getByTestId('repeat-preview-send-at')).toContainText('24.12.2026');
  await expect(form.getByTestId('repeat-preview-count')).toContainText(`${formatMoney(preview.recipients)} ta mijozga ketadi`);
  await expect(form.getByTestId('repeat-preview-candidates')).toHaveText(`Segmentda: ${formatMoney(preview.candidates)}`);
  expect(preview.offer).not.toBeNull();
  await expect(form.getByTestId('repeat-preview-offer')).toContainText(sum(preview.offer?.offerPrice ?? 0));
  await expect(form.getByTestId('repeat-preview-offer')).toContainText(`${sum(preview.offer?.share ?? 0)} (3%)`);
  await form.getByRole('button', { name: `Yaratish · ${formatMoney(preview.recipients)} ta mijoz` }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByText('«Qishki takroriy taklif» kampaniyasi yaratildi')).toBeVisible();
  const created = page.getByTestId('repeat-campaign-row').filter({ hasText: 'Qishki takroriy taklif' });
  await expect(created).toHaveAttribute('data-status', 'SCHEDULED');
  await expect(created.getByTestId('repeat-cell-recipients')).toHaveText(formatMoney(preview.recipients));
  const after = await api<CampaignsPage>(page, 'GET', '/admin/repeat-campaigns?page=1&limit=20');
  expect(after.data.items[0]).toMatchObject({ name: 'Qishki takroriy taklif', status: 'SCHEDULED', results: { recipients: preview.recipients } });
  await expect(page.getByTestId('repeat-campaigns-page')).not.toContainText(INTERNAL);
});

test('rozilik filtri: qulflangan, so‘rovda yo‘q; admin rozilikni bekor qilsa — ko‘rib chiqishda bir kishi kam, eski namuna — 409', async ({ page }) => {
  const product = firstProduct();
  await loginStaff(page);
  await page.goto(ADMIN_PAGE);
  await openNewCampaign(page);
  const consentBox = page.getByTestId('repeat-form-consent').getByRole('checkbox');
  await expect(consentBox).toBeChecked();
  await expect(consentBox).toBeDisabled();
  await fillCampaign(page, 'Rozilik sinovi', product.name);
  const bodies: unknown[] = [];
  page.on('request', (request) => { if (request.url().includes('/repeat-campaigns/preview')) bodies.push(request.postDataJSON()); });
  const before = await runPreview(page);
  expect(before.candidates).toBe(before.recipients + before.excluded.noConsent + before.excluded.revoked + before.excluded.noChannel);
  expect(bodies[0]).not.toHaveProperty('consent');
  await expect(page.getByTestId('repeat-preview-noconsent')).toHaveText(`Rozilik yo‘q: ${formatMoney(before.excluded.noConsent)}`);
  await page.getByTestId('repeat-campaign-dialog').getByRole('button', { name: 'Bekor qilish' }).click();

  // Mijoz so'radi — admin roziligini bekor qiladi (BE-108).
  const phone = mockRepeatGrantedCustomer(product.id);
  expect(phone).toBeTruthy();
  const consent = page.getByTestId('repeat-consent');
  await consent.getByTestId('repeat-consent-phone').fill((phone ?? '').slice(4));
  await consent.getByTestId('repeat-consent-check').click();
  await expect(consent.getByTestId('repeat-consent-status')).toHaveText('Rozilik bor');
  await consent.getByTestId('repeat-consent-revoke').click();
  const revoke = page.getByTestId('repeat-revoke-dialog');
  await revoke.getByTestId('repeat-revoke-note').fill('Mijoz qo‘ng‘iroqda so‘radi');
  await revoke.getByRole('button', { name: 'Bekor qilish', exact: true }).click();
  await expect(revoke).toHaveCount(0);
  await expect(consent.getByTestId('repeat-consent-status')).toHaveText('Rozilik bekor qilingan');
  await expect(consent.getByTestId('repeat-consent-history').locator('li').first()).toContainText('Bekor qildi · Admin, mijoz so‘rovi bilan');
  await expect(consent.getByTestId('repeat-consent-history').locator('li').first()).toContainText('Mijoz qo‘ng‘iroqda so‘radi');
  const server = await api<{ status: string }>(page, 'GET', `/admin/marketing-consents?phone=${encodeURIComponent(phone ?? '')}`);
  expect(server.data.status).toBe('REVOKED');

  await openNewCampaign(page);
  await fillCampaign(page, 'Rozilik sinovi', product.name);
  const fewer = await runPreview(page);
  expect(fewer.recipients).toBe(before.recipients - 1);
  expect(fewer.excluded.revoked).toBe(before.excluded.revoked + 1);
  await expect(page.getByTestId('repeat-preview-revoked')).toHaveText(`Bekor qilgan: ${formatMoney(fewer.excluded.revoked)}`);

  // Ko'rib chiqilgandan keyin yana bir mijoz bekor qildi — yaratish 409, qayta ko'rib chiqiladi.
  const next = mockRepeatGrantedCustomer(product.id);
  expect((await api(page, 'POST', '/admin/marketing-consents/revoke', { phone: next })).status).toBe(200);
  const dialog = page.getByTestId('repeat-campaign-dialog');
  await dialog.getByRole('button', { name: `Yaratish · ${formatMoney(fewer.recipients)} ta mijoz` }).click();
  await expect(dialog.getByTestId('repeat-preview-conflict')).toHaveText('Ko‘rib chiqilgandan keyin segment, narx yoki rozilik o‘zgardi — qayta ko‘rib chiqing.');
  await expect(dialog.getByRole('button', { name: 'Kampaniyani yaratish' })).toBeDisabled();
  const again = await runPreview(page);
  expect(again.recipients).toBe(fewer.recipients - 1);
  await dialog.getByRole('button', { name: `Yaratish · ${formatMoney(again.recipients)} ta mijoz` }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('repeat-campaign-row').filter({ hasText: 'Rozilik sinovi' }).getByTestId('repeat-cell-recipients')).toHaveText(formatMoney(again.recipients));
});

test('TC2: sotuvchi faqat o‘z ulushini ko‘radi — Jasur va Sevara turli, begona ID — 400, admin — 403', async ({ page, browser, context }) => {
  await scenario(context, 'history');
  await loginSeller(page);
  // Menyu bandi (menyu ostidagi «Mavjud … · Balans» cho'ntagi emas).
  await mainNav(page).getByRole('list').getByRole('link', { name: 'Balans', exact: true }).click();
  await expect(page.getByTestId('balance-tab-balance')).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('balance-tab-repeat').click();
  await expect(page).toHaveURL(new RegExp(`${SELLER_PAGE}$`));
  await expect(pageTitle(page)).toHaveText('Balans');
  await expect(mainNav(page).locator('[aria-current="page"]')).toHaveText('Balans');

  const jasur = await api<Stats>(page, 'GET', '/affiliate/stats/repeat-share');
  expect(jasur.data.orders).toBe(6);
  await expectSellerStats(page, jasur.data);
  await expect(page.getByTestId('repeat-record')).toHaveCount(6);
  await expect(page.getByTestId('repeat-share-percent')).toHaveText('Oxirgi ulush — sotuv narxining 3%');
  const foreign = await api<Stats>(page, 'GET', '/affiliate/stats/repeat-share?affiliateId=U-0010');
  expect(foreign).toMatchObject({ status: 400, message: ['property affiliateId should not exist'] });
  // Davr: shu oy — server davr bilan.
  await page.getByTestId('repeat-share-period').getByRole('radio', { name: 'Shu oy' }).click();
  await expect(page).toHaveURL(/davr=month/);
  const month = await api<Stats>(page, 'GET', '/affiliate/stats/repeat-share?from=2026-12-01&to=2026-12-23');
  await expectSellerStats(page, month.data);
  await expect(page.getByTestId('repeat-record')).toHaveCount(month.data.orders);
  await expect(page.getByTestId('repeat-share-hero')).toContainText('Yetkazilgan kun: 01.12.2026 — 23.12.2026');

  const sevaraContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await installMockApi(sevaraContext, { reset: false });
  await sevaraContext.addCookies([{ name: 'mockRepeatPurchase', value: 'history', url: test.info().project.use.baseURL }]);
  const sevara = await sevaraContext.newPage();
  await sevara.clock.setFixedTime(NOW);
  await loginSeller(sevara, '900000010');
  await sevara.goto(SELLER_PAGE);
  const own = await api<Stats>(sevara, 'GET', '/affiliate/stats/repeat-share');
  expect(own.data.orders).toBe(1);
  expect(own.data.total).not.toBe(jasur.data.total);
  await expectSellerStats(sevara, own.data);
  await expect(sevara.getByTestId('repeat-record')).toHaveCount(1);
  await sevaraContext.close();

  const admin = await secondPage(browser);
  await loginStaff(admin);
  expect((await api(admin, 'GET', '/affiliate/stats/repeat-share')).status).toBe(403);
  await admin.goto(SELLER_PAGE);
  await expect(admin.getByTestId('forbidden-page')).toBeVisible();
  await admin.context().close();
  await page.goto(ADMIN_PAGE);
  await expect(page.getByTestId('forbidden-page')).toBeVisible();
});

test('TC3: takroriy xarid yetkazildi → ulush balansda (HOLD), Elchi o‘tkazgach — mavjud; foiz serverdan', async ({ page }) => {
  await loginSeller(page);
  await page.goto(SELLER_PAGE);
  await expect(page.getByTestId('repeat-share-empty')).toContainText('Hali takroriy xarid yo‘q');
  await expectSellerStats(page, { orders: 0, total: 0, hold: 0, available: 0, reversed: 0, lastSharePercent: null });
  await expect(page.getByTestId('repeat-share-percent')).toHaveText('Ulush foizini platforma belgilaydi — birinchi ulush yozilganda shu yerda ko‘rinadi.');
  await expect(page.getByTestId('repeat-records-empty')).toBeVisible();
  const balance0 = (await api<Balance>(page, 'GET', '/affiliate/balance')).data;

  // Platforma foizi 2,5% (sahifa foizni o'zi yozmaydi) — yetkazilgan takroriy buyurtma.
  setMockRepeatSharePercent(2.5);
  const record = deliverMockRepeatOrder({ affiliateId: 'U-0001' });
  expect(record).toMatchObject({ state: 'HOLD', sharePercent: 2.5 });
  const share = record?.amount ?? 0;
  expect(share).toBeGreaterThan(0);
  await page.reload();
  const stats = await api<Stats>(page, 'GET', '/affiliate/stats/repeat-share');
  expect(stats.data).toEqual({ orders: 1, total: share, hold: share, available: 0, reversed: 0, lastSharePercent: 2.5 });
  await expectSellerStats(page, stats.data);
  await expect(page.getByTestId('repeat-share-empty')).toHaveCount(0);
  await expect(page.getByTestId('repeat-share-percent')).toHaveText('Oxirgi ulush — sotuv narxining 2,5%');
  await expect(page.getByTestId('repeat-rules-amount')).toContainText('Sotuv narxining 2,5%');
  const row = page.getByTestId('repeat-record');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(record?.orderNumber ?? '');
  await expect(row).toContainText('Ushlab turilgan');
  await expect(row).toContainText(sum(share));
  await expect(row).toContainText('2,5%');

  const balance1 = (await api<Balance>(page, 'GET', '/affiliate/balance')).data;
  expect(balance1).toMatchObject({ hold: balance0.hold + share, available: balance0.available });
  await page.getByTestId('balance-tab-balance').click();
  await expect(page).toHaveURL(/\/affiliate\/balance$/);
  await expect(page.getByTestId('wallet-hold')).toHaveText(sum(balance1.hold));

  // Elchi pulni o'tkazdi — ulush «mavjud»ga o'tadi.
  releaseMockRepeatShares('U-0001');
  await page.reload();
  const balance2 = (await api<Balance>(page, 'GET', '/affiliate/balance')).data;
  expect(balance2).toMatchObject({ hold: balance0.hold, available: balance0.available + share });
  await expect(page.getByTestId('wallet-available')).toHaveText(sum(balance2.available));
  await page.getByTestId('balance-tab-repeat').click();
  await expect(page.getByTestId('repeat-kpi-available-value')).toHaveText(sum(share));
  await expect(page.getByTestId('repeat-record')).toContainText('Mavjud');
});

test('mezon «Ulush avtomatik yoziladi»: kampaniya buyurtmasi yetkazildi — sotuvchida yozuv, kampaniya natijasida yetkazildi va ulush', async ({ page, browser }) => {
  await loginStaff(page);
  await page.goto(ADMIN_PAGE);
  const before = (await api<Campaign>(page, 'GET', '/admin/repeat-campaigns/31')).data;
  expect(before.status).toBe('SENT');

  const record = deliverMockRepeatOrder({ affiliateId: 'U-0001', productId: before.product.id, campaignId: '31' });
  expect(record).toBeTruthy();
  const share = record?.amount ?? 0;
  await page.reload();
  const after = (await api<Campaign>(page, 'GET', '/admin/repeat-campaigns/31')).data;
  expect(after.results.delivered).toBe(before.results.delivered + 1);
  expect(after.results.shareTotal).toBe(before.results.shareTotal + share);
  const row = page.locator('[data-testid="repeat-campaign-row"][data-id="31"]');
  await expect(row.getByTestId('repeat-cell-delivered')).toHaveText(formatMoney(after.results.delivered));
  await expect(row.getByTestId('repeat-cell-share')).toHaveText(sum(after.results.shareTotal));
  await row.click();
  await expect(page.getByTestId('repeat-result-share').locator('dd')).toHaveText(sum(after.results.shareTotal));

  const seller = await secondPage(browser);
  await loginSeller(seller);
  await seller.goto(SELLER_PAGE);
  const item = seller.getByTestId('repeat-record');
  await expect(item).toHaveCount(1);
  await expect(item).toContainText(`${record?.orderNumber ?? ''}`);
  await expect(item).toContainText('kampaniya taklifidan');
  await expect(seller.getByTestId('repeat-kpi-hold-value')).toHaveText(sum(share));
  await seller.context().close();
});

test('server bermaydi (404) va xato: kampaniyalar — ochiq holat, yaratish yo‘q, rozilik ishlaydi; sotuvchi yozuvlari — izoh', async ({ page, context, browser }) => {
  await scenario(context, 'campaigns-missing,records-missing');
  await loginStaff(page);
  await page.goto('/admin/site-content');
  await expect(page.getByTestId('repeat-campaigns-missing')).toContainText('Kampaniyalarni server hali bermaydi');
  await expect(page.getByTestId('repeat-settings-missing')).toHaveText('Ulush foizi va taklif sozlamasini server hali bermaydi.');
  await expect(page.getByTestId('repeat-new')).toHaveCount(0);
  await expect(page.getByTestId('repeat-campaign-filters')).toHaveCount(0);
  const consent = page.getByTestId('repeat-consent');
  await consent.getByTestId('repeat-consent-phone').fill('977001020');
  await consent.getByTestId('repeat-consent-check').click();
  await expect(consent.getByTestId('repeat-consent-status')).toHaveText('Rozilik bekor qilingan');
  await expect(consent.getByTestId('repeat-consent-history').locator('li').first()).toContainText('SMS «STOP» javobi');
  await expect(consent.getByTestId('repeat-consent-revoke')).toHaveCount(0);
  await expect(page.getByTestId('repeat-campaigns-page')).not.toContainText(INTERNAL);

  const sellerContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await installMockApi(sellerContext, { reset: false });
  await sellerContext.addCookies([{ name: 'mockRepeatPurchase', value: 'history,records-missing', url: test.info().project.use.baseURL }]);
  const seller = await sellerContext.newPage();
  await seller.clock.setFixedTime(NOW);
  await loginSeller(seller);
  await seller.goto(SELLER_PAGE);
  await expect(seller.getByTestId('repeat-records-missing')).toHaveText('Har buyurtma bo‘yicha ro‘yxatni server hali bermaydi. Yuqoridagi jami summalar — server hisobidan.');
  const stats = await api<Stats>(seller, 'GET', '/affiliate/stats/repeat-share');
  await expectSellerStats(seller, stats.data);
  await expect(seller.getByTestId('repeat-share-page')).not.toContainText(INTERNAL);

  // Statistika 500 — xato va «Qayta urinish».
  await sellerContext.addCookies([{ name: 'mockRepeatPurchase', value: 'stats-error', url: test.info().project.use.baseURL }]);
  await seller.reload();
  await expect(seller.getByTestId('repeat-share-error')).toContainText('Ulush o‘zgarmagan — faqat sahifa ochilmadi.');
  await expect(seller.getByTestId('repeat-share-error').getByRole('button', { name: 'Qayta urinish' })).toBeVisible();
  await sellerContext.close();
});

test('rollar: admin foizni ko‘radi, superadmin o‘zgartiradi (0..99,99); sotuvchi menyusi o‘zgarmagan; admin menyusida «Sayt kontenti»', async ({ page, browser }) => {
  await loginStaff(page);
  await page.goto(ADMIN_PAGE);
  await expect(page.getByTestId('repeat-settings-admin-note')).toHaveText('Foizni faqat superadmin o‘zgartiradi.');
  await expect(page.getByTestId('repeat-settings-edit')).toHaveCount(0);
  await expect(page.getByTestId('repeat-new')).toBeEnabled();
  await expect(mainNav(page).locator('[aria-current="page"]')).toHaveText('Sayt kontenti');
  expect((await api(page, 'PATCH', '/admin/repeat-campaigns/settings', { sharePercent: 2 })).status).toBe(403);

  const boss = await secondPage(browser);
  await loginStaff(boss, '900000008');
  await boss.goto(ADMIN_PAGE);
  await expect(boss.getByTestId('repeat-settings-admin-note')).toHaveCount(0);
  await boss.getByTestId('repeat-settings-edit').click();
  const dialog = boss.getByTestId('repeat-percent-dialog');
  await dialog.getByTestId('repeat-percent-input').fill('100');
  await dialog.getByRole('button', { name: /Saqlash/ }).click();
  await expect(dialog).toContainText('Foiz 0 dan 99,99 gacha bo‘lsin, ko‘pi bilan 2 xona kasr.');
  await dialog.getByTestId('repeat-percent-input').fill('2,5');
  await dialog.getByRole('button', { name: /Saqlash/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect(boss.getByText('Ulush foizi saqlandi: 2,5%')).toBeVisible();
  await expect(boss.getByTestId('repeat-settings-percent')).toHaveText('2,5%');
  await expect(boss.getByTestId('repeat-settings-updated')).toContainText('Akmal Sobirov');
  expect((await api<{ sharePercent: number }>(boss, 'GET', '/admin/repeat-campaigns/settings')).data.sharePercent).toBe(2.5);
  await boss.context().close();

  // Admin sahifasi ham yangi foizni serverdan oladi.
  await page.reload();
  await expect(page.getByTestId('repeat-settings-percent')).toHaveText('2,5%');

  const seller = await secondPage(browser);
  await loginSeller(seller);
  await expect(mainNav(seller).getByRole('list').getByRole('link')).toHaveText(['Bosh sahifa', 'Offerlar', 'Mening sahifalarim', 'Statistika', 'Lidlar', 'Balans', 'Postback va API', 'Lid taqsimoti', 'Sifat va choralar', 'Akademiya', 'Profil']);
  await seller.context().close();
});

test('360 px: sotuvchi va admin sahifalari, yangi kampaniya oynasi — kesilish va gorizontal aylanish yo‘q', async ({ page, browser, context }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await scenario(context, 'history');
  await loginSeller(page);
  await page.goto(SELLER_PAGE);
  await expect(page.getByTestId('repeat-records-list')).toBeVisible();
  await expect(page.getByTestId('repeat-share-period')).toBeVisible();
  expect(await findClippedBlocks(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByTestId('repeat-share-period').getByRole('radio', { name: 'O‘tgan oy' }).click();
  await expect(page).toHaveURL(/davr=prevMonth/);
  expect(await findClippedBlocks(page)).toEqual([]);

  const admin = await secondPage(browser, { width: 360, height: 780 });
  await loginStaff(admin);
  await admin.goto(ADMIN_PAGE);
  await expect(admin.getByTestId('repeat-campaign-cards')).toBeVisible();
  expect(await findClippedBlocks(admin)).toEqual([]);
  expect(await admin.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await admin.getByTestId('repeat-new').click();
  const dialog = admin.getByTestId('repeat-campaign-dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByTestId('repeat-form-when').getByRole('radio', { name: 'Rejalashtirish' }).click();
  await expect(dialog.getByTestId('repeat-form-day')).toBeVisible();
  const box = await dialog.boundingBox();
  expect((box?.x ?? -1) >= 0 && (box?.width ?? 999) <= 360).toBe(true);
  // Telefonda oyna pastki varaq: tana va pastki qator ekran chetigacha (umumiy Dialog), shuning uchun tekshiruv —
  // hech bir element ekrandan chiqmaydi va aylanadigan qismlarda gorizontal aylanish yo'q.
  const outside = await dialog.evaluate((node) => {
    const width = window.innerWidth;
    const bad: string[] = [];
    [node, ...node.querySelectorAll<HTMLElement>('*')].forEach((element) => {
      const rect = element.getBoundingClientRect();
      if (rect.width > 4 && (rect.left < -0.5 || rect.right > width + 0.5)) bad.push(`${element.tagName.toLowerCase()} ${Math.round(rect.left)}..${Math.round(rect.right)}`);
      const style = getComputedStyle(element);
      const scrolls = ['auto', 'scroll'].includes(style.overflowX) || ['auto', 'scroll'].includes(style.overflowY);
      if (scrolls && element.scrollWidth > element.clientWidth + 1) bad.push(`${element.tagName.toLowerCase()} aylanadi ${element.scrollWidth}>${element.clientWidth}`);
    });
    return bad;
  });
  expect(outside).toEqual([]);
  await admin.context().close();
});
