import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mockSiteBanners, mockSiteCollections } from '../../src/mocks/handlers/siteContent';
import { setMockNow } from '../../src/mocks/mockClock';
import { openStaffLogin } from './support/auth';
import { findClippedBlocks } from './support/layout';
import { installMockApi } from './support/mockApi';
import { mainNav, pageTitle } from './support/shell';

/**
 * FE-55 «Sayt kontenti» (admin-sayt-kontenti №185; taxta chizilmagan — «Akademiya» sahifasi naqshidan). Mock = backend:
 * bannerlar C6.9 (`/admin/content/banners`, ochiq `/storefront/banners`), to‘plamlar BE-136 (`/admin/content/collections`,
 * ochiq `/storefront/collections`). Namuna (mock soatidan): 1 — faol, 2 — faol davr bilan, 3 — rejalashtirilgan,
 * 4 — muddati o‘tgan, 5 — o‘chirilgan; to‘plamlar 1–2 saytda, 3 — sotuvdagi mahsulotsiz.
 * Cookie `mockSiteContent`: `collections-missing` (to‘plam yo‘llari yo‘q), `upload-down` (fayl xizmati 504), `error`.
 */
const NOW = Date.parse('2026-12-24T09:00:00Z'); // Toshkent 14:00
const HOUR = 3_600_000;
const ADMIN = '900000007';
const SUPERADMIN = '900000008';
const SUPERVISOR = '900000004';
const INTERNAL = /\b(?:BE|FE|SOT|EQ|QA|SF)-\d+|\bTZ\b|\[taklif\]|savol \d/;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context, page }) => {
  test.setTimeout(120_000);
  await installMockApi(context);
  setMockNow(NOW);
  // Rasm manzillari (media ombori va mahsulot rasmlari) — tarmoqqa chiqmasin.
  for (const host of ['https://media.elchi.test/**', 'https://cdn.elchi.example/**']) {
    await context.route(host, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  }
  await page.clock.setFixedTime(NOW);
});

async function loginStaff(page: Page, phone: string) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Saytning ochiq yo‘li — sayt shu javobni oladi (tokensiz). */
async function publicApi<T>(page: Page, path: string): Promise<T> {
  return page.evaluate(async (url) => {
    const response = await fetch(url);
    const json = (await response.json()) as { data: unknown };
    return json.data as T;
  }, `/api/v1${path}`);
}

const publicBannerTitles = async (page: Page) => (await publicApi<Array<{ title: string }>>(page, '/storefront/banners')).map((item) => item.title);
const publicCollections = (page: Page) => publicApi<Array<{ id: string; title: string; total: number; products: Array<{ id: string }> }>>(page, '/storefront/collections');

async function cookie(context: BrowserContext, value: 'collections-missing' | 'upload-down' | 'error') {
  await context.addCookies([{ name: 'mockSiteContent', value, url: test.info().project.use.baseURL }]);
}

/** Sahifa soati va mock soati birga suriladi (holat har soniyada qayta hisoblanadi). */
async function moveClock(page: Page, time: number) {
  setMockNow(time);
  await page.clock.setFixedTime(time);
}

const row = (page: Page, id: string) => page.getByTestId(`stc-banner-${id}`);
const lastBannerId = () => String(Math.max(...mockSiteBanners().map((item) => Number(item.id))));
const bannerDialog = (page: Page) => page.getByTestId('stc-banner-dialog');

async function openBanners(page: Page, phone = ADMIN) {
  await loginStaff(page, phone);
  await mainNav(page).getByRole('link', { name: 'Sayt kontenti', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/content$/);
  await expect(pageTitle(page)).toHaveText('Sayt kontenti');
  await expect(page.getByTestId('stc-banners-table')).toBeVisible();
}

async function fillNewBanner(page: Page, { title, link = '', starts = '', ends = '', active = true }: { title: string; link?: string; starts?: string; ends?: string; active?: boolean }) {
  await page.getByTestId('stc-add-banner').click();
  const dialog = bannerDialog(page);
  await expect(dialog).toBeVisible();
  await dialog.getByTestId('stc-banner-file').setInputFiles({ name: 'yangi-yil.png', mimeType: 'image/png', buffer: PNG });
  await expect(dialog.getByTestId('stc-banner-preview-image')).toHaveAttribute('src', /^https:\/\/media\.elchi\.test\/marketplace-media\/banners\/.+\.png$/);
  await dialog.getByTestId('stc-banner-title').fill(title);
  if (link) await dialog.getByTestId('stc-banner-link').fill(link);
  if (starts) await dialog.getByTestId('stc-banner-starts').fill(starts);
  if (ends) await dialog.getByTestId('stc-banner-ends').fill(ends);
  if (!active) await dialog.getByTestId('stc-banner-active').uncheck();
  return dialog;
}

test('TC1: yangi banner faollashtirilsa — ro‘yxatda «Faol» va saytning ochiq yo‘lida chiqadi', async ({ page }) => {
  await openBanners(page);
  await expect(page.getByTestId('stc-banners-cache')).toContainText('O‘zgarish saytda darhol ko‘rinadi');
  await expect(page.getByTestId('stc-count-ACTIVE')).toContainText('2');

  // Avval o‘chirilgan holda qo‘shiladi — saytda yo‘q.
  const dialog = await fillNewBanner(page, { title: 'Yangi yil sovg‘alari', link: '/katalog/sovgalar', active: false });
  await expect(dialog.getByTestId('stc-banner-preview')).toContainText('O‘chirilgan');
  await dialog.getByRole('button', { name: 'Banner qo‘shish' }).click();
  await expect(dialog).toHaveCount(0);
  const id = lastBannerId();
  await expect(row(page, id)).toHaveAttribute('data-status', 'OFF');
  await expect(row(page, id).getByTestId('stc-status')).toHaveText('O‘chirilgan');
  await expect(row(page, id)).toContainText('/katalog/sovgalar');
  expect(mockSiteBanners().find((item) => item.id === id)).toMatchObject({ title: 'Yangi yil sovg‘alari', isActive: false, sortOrder: 6, startsAt: null, endsAt: null });
  expect(await publicBannerTitles(page)).not.toContain('Yangi yil sovg‘alari');

  // Faollashtirish — tahrir oynasida «Saytda ko‘rsatish».
  await row(page, id).getByTestId('stc-edit').click();
  await expect(bannerDialog(page)).toContainText('Bannerni tahrirlash');
  await bannerDialog(page).getByTestId('stc-banner-active').check();
  await expect(bannerDialog(page).getByTestId('stc-banner-preview')).toContainText('Faol');
  await bannerDialog(page).getByRole('button', { name: 'Saqlash' }).click();
  await expect(bannerDialog(page)).toHaveCount(0);
  await expect(row(page, id)).toHaveAttribute('data-status', 'ACTIVE');
  await expect(row(page, id).getByTestId('stc-status')).toHaveText('Faol');
  await expect(page.getByTestId('stc-count-ACTIVE')).toContainText('3');
  expect(await publicBannerTitles(page)).toEqual(['Simsiz quloqchinlar — yangi kolleksiya', 'Oshxona uchun hammasi', 'Yangi yil sovg‘alari']);
  expect(await page.locator('body').innerText()).not.toMatch(INTERNAL);
});

test('TC2: muddati o‘tgan banner — «Muddati o‘tgan» bo‘ladi va saytdan yo‘qoladi', async ({ page }) => {
  await openBanners(page);
  // Namunadagi muddati o‘tgan banner saytda yo‘q.
  await expect(row(page, '4')).toHaveAttribute('data-status', 'EXPIRED');
  await expect(row(page, '4').getByTestId('stc-status')).toHaveText('Muddati o‘tgan');
  expect(await publicBannerTitles(page)).not.toContain('Kuzgi mavsum tovarlari');

  // Bugun 15:00 gacha (Toshkent) faol banner.
  const dialog = await fillNewBanner(page, { title: 'Bugungi yangiliklar', ends: '2026-12-24T15:00' });
  await expect(dialog.getByTestId('stc-banner-preview')).toContainText('Faol');
  await dialog.getByRole('button', { name: 'Banner qo‘shish' }).click();
  await expect(dialog).toHaveCount(0);
  const id = lastBannerId();
  expect(mockSiteBanners().find((item) => item.id === id)?.endsAt).toBe('2026-12-24T10:00:00.000Z');
  await expect(row(page, id)).toHaveAttribute('data-status', 'ACTIVE');
  await expect(row(page, id)).toContainText('24.12.2026, 15:00 gacha');
  expect(await publicBannerTitles(page)).toContain('Bugungi yangiliklar');

  // Vaqt o‘tdi: 15:00 dan keyin — sahifa yangilanmasdan holat o‘zgaradi, saytda yo‘q.
  await moveClock(page, NOW + HOUR + 60_000);
  await expect(row(page, id)).toHaveAttribute('data-status', 'EXPIRED');
  await expect(row(page, id).getByTestId('stc-status')).toHaveText('Muddati o‘tgan');
  expect(await publicBannerTitles(page)).not.toContain('Bugungi yangiliklar');

  // Filtr: «Muddati o‘tgan» — ikkalasi; filtr ostida tartib o‘zgartirilmaydi.
  await page.getByTestId('stc-count-EXPIRED').click();
  await expect(page).toHaveURL(/holat=EXPIRED/);
  await expect(page.locator('tbody tr')).toHaveCount(2);
  await expect(page.getByTestId('stc-down').first()).toBeDisabled();
});

test('rejalashtirilgan banner boshlanish vaqtida o‘zi saytga chiqadi', async ({ page }) => {
  await openBanners(page);
  await expect(row(page, '3')).toHaveAttribute('data-status', 'SCHEDULED');
  const dialog = await fillNewBanner(page, { title: 'Kechki takliflar', starts: '2026-12-24T18:00', ends: '2026-12-25T18:00' });
  await expect(dialog.getByTestId('stc-banner-preview')).toContainText('Rejalashtirilgan');
  await dialog.getByRole('button', { name: 'Banner qo‘shish' }).click();
  await expect(dialog).toHaveCount(0);
  const id = lastBannerId();
  await expect(row(page, id)).toHaveAttribute('data-status', 'SCHEDULED');
  await expect(row(page, id)).toContainText('24.12.2026, 18:00 dan');
  expect(await publicBannerTitles(page)).not.toContain('Kechki takliflar');

  await moveClock(page, NOW + 4 * HOUR);
  await expect(row(page, id)).toHaveAttribute('data-status', 'ACTIVE');
  expect(await publicBannerTitles(page)).toContain('Kechki takliflar');
});

test('chegirma va taymer matni, noto‘g‘ri havola va davr — saqlanmaydi, aniq xabar', async ({ page }) => {
  await openBanners(page);
  const posts: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && /\/admin\/content\/banners$/.test(request.url())) posts.push(request.url());
  });

  const dialog = await fillNewBanner(page, { title: 'Chegirma −50%' });
  const title = dialog.getByTestId('stc-banner-title');
  await expect(title).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog).toContainText('Chegirma va’dasi yozilmaydi: «50%». Soxta chegirma va eski narx aldovli reklama hisoblanadi.');
  await title.fill('Faqat bugun 23:59:59 gacha');
  await expect(dialog).toContainText('Taymer va shoshiltirish yozilmaydi: «23:59:59».');
  await title.fill('5 dona qoldi');
  await expect(dialog).toContainText('Taymer va shoshiltirish yozilmaydi: «5 dona qoldi».');
  await dialog.getByRole('button', { name: 'Banner qo‘shish' }).click();
  await expect(dialog).toBeVisible();

  await title.fill('Oshxona uchun yangi tovarlar');
  await expect(title).not.toHaveAttribute('aria-invalid', 'true');
  await dialog.getByTestId('stc-banner-link').fill('katalog/oshxona');
  await dialog.getByTestId('stc-banner-starts').fill('2026-12-25T10:00');
  await dialog.getByTestId('stc-banner-ends').fill('2026-12-25T09:00');
  await expect(dialog).toContainText('Tugash vaqti boshlanishidan keyin bo‘lishi kerak');
  await dialog.getByRole('button', { name: 'Banner qo‘shish' }).click();
  await expect(dialog).toContainText('Havola «/» bilan boshlanuvchi sayt yo‘li (masalan /katalog/telefon) yoki to‘liq https:// manzil bo‘lishi kerak');
  expect(posts).toEqual([]);

  // Tuzatilgach — saqlanadi.
  await dialog.getByTestId('stc-banner-link').fill('/katalog/oshxona');
  await dialog.getByTestId('stc-banner-ends').fill('2026-12-31T23:59');
  await dialog.getByRole('button', { name: 'Banner qo‘shish' }).click();
  await expect(dialog).toHaveCount(0);
  expect(posts).toHaveLength(1);
  expect(mockSiteBanners().find((item) => item.title === 'Oshxona uchun yangi tovarlar')).toMatchObject({
    linkUrl: '/katalog/oshxona', startsAt: '2026-12-25T05:00:00.000Z', endsAt: '2026-12-31T18:59:00.000Z',
  });
});

test('rasm: noto‘g‘ri tur serverga ketmaydi; fayl xizmati javob bermasa — server matni', async ({ page, context }) => {
  await openBanners(page);
  await page.getByTestId('stc-add-banner').click();
  const dialog = bannerDialog(page);
  await dialog.getByTestId('stc-banner-file').setInputFiles({ name: 'hujjat.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await expect(dialog.getByTestId('stc-banner-upload-error')).toContainText('Faqat JPEG, PNG va WEBP rasm yuklanadi.');

  await cookie(context, 'upload-down');
  await dialog.getByTestId('stc-banner-file').setInputFiles({ name: 'banner.png', mimeType: 'image/png', buffer: PNG });
  await expect(dialog.getByTestId('stc-banner-upload-error')).toContainText('Mikroservis belgilangan vaqtda javob bermadi');
  await dialog.getByTestId('stc-banner-title').fill('Oshxona uchun');
  await dialog.getByRole('button', { name: 'Banner qo‘shish' }).click();
  await expect(dialog).toContainText('Rasm yuklang');
  await expect(dialog).toBeVisible();
});

test('tartib: «pastga» — butun ro‘yxat yangi tartib bilan, sayt ham shu tartibda', async ({ page }) => {
  await openBanners(page);
  await row(page, '1').getByTestId('stc-down').click();
  await expect(page.locator('tbody tr').first()).toHaveAttribute('data-testid', 'stc-banner-2');
  await expect.poll(() => mockSiteBanners().map((item) => `${item.id}:${item.sortOrder}`)).toEqual(['2:1', '1:2', '3:3', '4:4', '5:5']);
  expect(await publicBannerTitles(page)).toEqual(['Oshxona uchun hammasi', 'Simsiz quloqchinlar — yangi kolleksiya']);
  await expect(row(page, '2').getByTestId('stc-up')).toBeDisabled();
  await expect(row(page, '5').getByTestId('stc-down')).toBeDisabled();
});

test('o‘chirish: tasdiqdan keyin ro‘yxatdan va saytdan yo‘qoladi', async ({ page }) => {
  await openBanners(page);
  await row(page, '1').getByTestId('stc-delete').click();
  const dialog = page.getByTestId('stc-banner-delete');
  await expect(dialog).toContainText('Banner saytdan darhol yo‘qoladi');
  await dialog.getByRole('button', { name: 'O‘chirish' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row(page, '1')).toHaveCount(0);
  expect(mockSiteBanners().map((item) => item.id)).toEqual(['2', '3', '4', '5']);
  expect(await publicBannerTitles(page)).toEqual(['Oshxona uchun hammasi']);
});

test('to‘plam: nom, mahsulot qidiruvi, tartib — saytning ochiq yo‘lida blok bo‘lib chiqadi', async ({ page }) => {
  await openBanners(page);
  await page.getByTestId('stc-tab-collections').click();
  await expect(page).toHaveURL(/\/admin\/content\/collections$/);
  // Tab — o‘sha sahifa: «Orqaga: Sayt kontenti» havolasi yo‘q, sarlavha o‘sha.
  await expect(pageTitle(page)).toHaveText('Sayt kontenti');
  await expect(page.getByRole('link', { name: 'Orqaga: Sayt kontenti' })).toHaveCount(0);
  await expect(page.getByTestId('stc-collections-cache')).toContainText('O‘zgarish saytda 1 daqiqa ichida ko‘rinadi');
  await expect(page.getByTestId('stc-collection-3')).toHaveAttribute('data-status', 'EMPTY');
  await expect(page.getByTestId('stc-collection-3')).toContainText('Saytda chiqmaydi');

  await page.getByTestId('stc-add-collection').click();
  const dialog = page.getByTestId('stc-collection-dialog');
  await dialog.getByTestId('stc-collection-title').fill('Sovg‘a uchun');
  await dialog.getByTestId('stc-product-search').fill('choynak');
  await dialog.getByTestId('stc-result-503').getByTestId('stc-add-product').click();
  await dialog.getByTestId('stc-product-search').fill('soat');
  await dialog.getByTestId('stc-result-505').getByTestId('stc-add-product').click();
  await expect(dialog.getByTestId('stc-collection-count')).toHaveText('2 / 50');
  await dialog.getByRole('button', { name: '«Aqlli soat» — yuqoriga' }).click();
  await dialog.getByRole('button', { name: 'To‘plam qo‘shish' }).click();
  await expect(dialog).toHaveCount(0);

  const created = mockSiteCollections().find((item) => item.title === 'Sovg‘a uchun');
  expect(created).toMatchObject({ productIds: ['505', '503'], isActive: true, sortOrder: 4 });
  await expect(page.getByTestId(`stc-collection-${created?.id ?? ''}`)).toHaveAttribute('data-status', 'VISIBLE');
  const blocks = await publicCollections(page);
  expect(blocks.map((item) => item.title)).toEqual(['Oshxona uchun', 'Gadjetlar', 'Sovg‘a uchun']);
  expect(blocks.at(-1)?.products.map((item) => item.id)).toEqual(['505', '503']);
  expect(await page.locator('body').innerText()).not.toMatch(INTERNAL);
});

test('to‘plam yo‘llari serverda yo‘q — «server hali bermaydi», bannerlar ishlayveradi', async ({ page, context }) => {
  await cookie(context, 'collections-missing');
  await openBanners(page);
  await page.getByTestId('stc-tab-collections').click();
  await expect(page.getByTestId('stc-collections-missing')).toContainText('To‘plamlarni server hali bermaydi');
  await expect(page.getByTestId('stc-add-collection')).toHaveCount(0);
  await page.getByTestId('stc-tab-banners').click();
  await expect(page.getByTestId('stc-banners-table')).toBeVisible();
});

test('rollar: superadmin ochadi, nazoratchiga — 403', async ({ page }) => {
  await openBanners(page, SUPERADMIN);
  await page.getByTestId('user-menu-button').click();
  await page.getByRole('menuitem', { name: 'Chiqish' }).click();
  await loginStaff(page, SUPERVISOR);
  await page.goto('/admin/content');
  await expect(page.getByTestId('forbidden-page')).toBeVisible();
  await expect(mainNav(page).getByRole('link', { name: 'Sayt kontenti' })).toHaveCount(0);
});

for (const width of [390, 900]) {
  test(`${width} px: bannerlar va to‘plamlar sig‘adi`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await loginStaff(page, ADMIN);
    await page.goto('/admin/content');
    await expect(page.getByTestId(width < 768 ? 'stc-banners-cards' : 'stc-banners-table')).toBeVisible();
    expect(await findClippedBlocks(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.goto('/admin/content/collections');
    await expect(page.getByTestId(width < 768 ? 'stc-collections-cards' : 'stc-collections-table')).toBeVisible();
    expect(await findClippedBlocks(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.getByTestId('stc-add-collection').click();
    await expect(page.getByTestId('stc-collection-dialog')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
