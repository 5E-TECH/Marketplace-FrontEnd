import { expect, test, type Page, type Request } from '@playwright/test';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-25 QA 2026-12-16 qaytargan bandlar: yangi mahsulotga video yo'q (mock backenddagidek 400), tanada `videos` va
 * `expiryTracked` yo'q, saqlangan mahsulot videosi «Kreativlar» yo'li bilan; optovikda «Rahbar (F.I.Sh.)» va sababsiz
 * to'xtatish yo'q. Mock: Namuna Savdo MChJ (7) — shartnomali; 501 — faol mahsulot (1 video, 4 rasm).
 */
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  await installMockApi(context);
});

const VIDEO = { name: 'quloqchin-video.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(4096, 1) };
const IMAGE = { name: 'kolonka.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70]) };
const VIDEO_LATER = 'Video mahsulot saqlangach «Kreativlar» bo‘limidan yuklanadi';
const toast = (page: Page) => page.locator('.ant-notification-notice').last();
const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
const status = (page: Page) => page.getByTestId('card-status');

async function signIn(page: Page) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill('900000007');
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\//);
}

/** Shu sahifadagi API so'rovlari (usul + yo'l) — «so'rov ketmadi» va «bitta so'rov» tekshiruvlari uchun. */
function track(page: Page, method: string, path: RegExp) {
  const seen: Request[] = [];
  page.on('request', (request) => {
    if (request.method() === method && path.test(new URL(request.url()).pathname)) seen.push(request);
  });
  return seen;
}

test('QA 12-16: yangi mahsulot — video tanlansa so‘rovsiz rad etiladi (izoh bilan), rasm yuklanadi', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/products/new?wholesaler=7');
  const uploads = track(page, 'POST', /\/api\/v1\/admin\/products\/media$/);
  const section = page.getByRole('region', { name: 'Rasm va video' });
  await expect(section.getByTestId('media-video-hint')).toHaveText('Video — saqlangach «Kreativlar» orqali');
  await expect(section).toContainText('Rasm: JPEG, PNG yoki WebP, 10 MB gacha.');
  await expect(section).not.toContainText('MP4');
  // Fayl tanlash oynasi — faqat rasm turlari.
  const tile = page.getByLabel('Rasm', { exact: true });
  await expect(tile).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp');

  // «Barcha fayllar» bilan tanlangan video ham — oynada rad etiladi, serverga ketmaydi.
  await tile.setInputFiles(VIDEO);
  const dialog = page.getByTestId('media-dialog');
  await expect(dialog.getByRole('heading', { name: 'Rasm qo‘shish' })).toBeVisible();
  await expect(dialog.getByRole('status')).toHaveText(VIDEO_LATER);
  await expect(dialog).toContainText('Rasm — JPG, PNG yoki WebP, 10 MB gacha');
  await expect(dialog).toContainText('Video — saqlangach «Kreativlar» orqali.');
  await expect(dialog.getByLabel('Fayl tanlash')).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp');
  await expect(dialog.getByRole('button', { name: 'Qo‘shish', exact: true })).toBeDisabled();
  expect(uploads).toHaveLength(0);

  // Aralash tanlov: video — rad, rasm — yuklanadi (bitta so'rov, 201).
  const uploaded = page.waitForResponse((response) => response.url().endsWith('/api/v1/admin/products/media'));
  await dialog.getByLabel('Fayl tanlash').setInputFiles([{ ...VIDEO, name: 'reklama.webm', mimeType: 'video/webm' }, IMAGE]);
  expect((await uploaded).status()).toBe(201);
  await expect(dialog.getByRole('status').filter({ hasText: 'Yuklandi' })).toHaveCount(1);
  await expect(dialog.getByRole('status').filter({ hasText: VIDEO_LATER })).toHaveCount(2);
  expect(uploads).toHaveLength(1);
  expect(uploads[0].postDataBuffer()?.toString('latin1')).toContain('filename="kolonka.jpg"');
  await dialog.getByRole('button', { name: 'Qo‘shish', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('product-media')).toContainText('Rasm 1/1');
  await expect(page.getByTestId('product-media')).not.toContainText('Video');
  await expect(section).toContainText('0 video, 1 rasm');
});

test('QA 12-16: mock backenddagidek — videoni to‘g‘ridan-to‘g‘ri yuborsa 400 FILE_TYPE_INVALID', async ({ page }) => {
  await signIn(page);
  const result = await page.evaluate(async () => {
    const form = new FormData();
    form.append('file', new File([new Uint8Array(64)], 'v.mp4', { type: 'video/mp4' }));
    const token = sessionStorage.getItem('elchi_access_token');
    const headers: Record<string, string> = { 'X-Requested-With': 'XMLHttpRequest', ...(token ? { authorization: `Bearer ${token}` } : {}) };
    const response = await fetch('/api/v1/admin/products/media', { method: 'POST', body: form, headers, credentials: 'include' });
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  });
  expect(result.status).toBe(400);
  expect(result.body).toMatchObject({ statusCode: 400, errorCode: 'FILE_TYPE_INVALID', message: 'Video mahsulot saqlangach «Kreativlar» bo‘limidan yuklanadi' });
});

test('QA 12-16: yangi mahsulot — bitta POST, tanada `videos` va `expiryTracked` yo‘q (201)', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/products/new?wholesaler=7');
  const posts = track(page, 'POST', /\/api\/v1\/admin\/products$/);
  await field(page, 'Nomi').fill('Simsiz kolonka QA');
  await page.getByRole('combobox', { name: 'Kategoriya' }).selectOption({ label: 'Elektronika' });
  await field(page, 'Tavsif').fill('Bluetooth kolonka: 12 soat quvvat.');
  await page.getByLabel('Rasm', { exact: true }).setInputFiles(IMAGE);
  const media = page.getByTestId('media-dialog');
  await expect(media.getByRole('status')).toHaveText('Yuklandi');
  await media.getByRole('button', { name: 'Qo‘shish', exact: true }).click();
  await field(page, 'Og‘irlik').fill('0.8');
  await field(page, 'Uzunlik').fill('20');
  await field(page, 'Eni').fill('10');
  await field(page, 'Balandlik').fill('9.5');
  await field(page, 'Optovik narxi (bazaviy), bitta dona').fill('150000');
  const created = page.waitForResponse((response) => response.request().method() === 'POST' && response.url().endsWith('/api/v1/admin/products'));
  await status(page).getByRole('button', { name: 'Moderatsiyaga yuborish' }).click();
  expect((await created).status()).toBe(201);
  await expect(page).toHaveURL(/\/admin\/products\/\d+$/);
  expect(posts).toHaveLength(1);
  const body = posts[0].postDataJSON() as Record<string, unknown>;
  expect(body).toMatchObject({ wholesalerId: '7', name: 'Simsiz kolonka QA', weightGrams: 800 });
  expect(body).not.toHaveProperty('videos');
  expect(body).not.toHaveProperty('expiryTracked');
  expect(body).not.toHaveProperty('draft');
});

test('QA 12-16: saqlangan mahsulot — video «Kreativlar» yo‘li bilan yuklanadi, /admin/products/media ga emas', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/products/501');
  const productMedia = track(page, 'POST', /\/api\/v1\/admin\/products\/media$/);
  const section = page.getByRole('region', { name: 'Rasm va video' });
  await expect(section).toContainText('1 video, 4 rasm');
  await expect(section.getByTestId('media-video-hint')).toHaveCount(0);
  await section.getByRole('button', { name: 'Rasm va video qo‘shish' }).click();
  const dialog = page.getByTestId('media-dialog');
  await expect(dialog.getByLabel('Fayl tanlash')).toHaveAttribute('accept', /video\/mp4/);
  const policy = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/api/v1/admin/products/501/creatives/upload'));
  await dialog.getByLabel('Fayl tanlash').setInputFiles(VIDEO);
  expect((await policy).postDataJSON()).toMatchObject({ type: 'VIDEO', contentType: 'video/mp4', size: 4096 });
  await expect(dialog.getByRole('status')).toHaveText('Yuklandi');
  const confirmed = page.waitForResponse((response) => response.request().method() === 'POST' && response.url().endsWith('/api/v1/admin/products/501/creatives'));
  await dialog.getByRole('button', { name: 'Qo‘shish', exact: true }).click();
  expect((await confirmed).status()).toBe(201);
  await expect(toast(page)).toContainText('Qo‘shildi: 1 ta fayl');
  await expect(section).toContainText('2 video, 4 rasm');
  expect(productMedia).toHaveLength(0);
});

test('QA 12-16: yaroqlilik muddati — faqat kategoriyadan, o‘zida belgilanmaydi; tahrir PATCH ida yo‘q', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/products/501');
  const section = page.getByRole('region', { name: 'Sertifikat va toifa' });
  const expiry = section.getByRole('checkbox', { name: 'Yaroqlilik muddati kuzatiladi' });
  await expect(expiry).toBeDisabled();
  await expect(section).toContainText('kategoriya sozlamasida o‘zgartiriladi');
  // BAD — o'zida belgilanadi (backend `isBad`), muddat tugmasi yo'q.
  await expect(section.getByRole('button', { name: 'O‘zida belgilash' })).toHaveCount(1);
  await field(page, 'Uzunlik').fill('13');
  const patched = page.waitForRequest((request) => request.method() === 'PATCH' && request.url().endsWith('/api/v1/admin/products/501'));
  await page.getByTestId('product-form-footer').getByRole('button', { name: 'Saqlash' }).click();
  expect((await patched).postDataJSON()).toEqual({ lengthMm: 130 });
  await expect(toast(page)).toContainText('Saqlandi');
});

test('QA 12-16: «Rahbar (F.I.Sh.)» — yangi optovikda va tahrirda saqlanadi, kartada ko‘rinadi', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/wholesalers/new');
  const form = page.getByTestId('wholesaler-form');
  await form.getByLabel(/Kompaniya nomi/).fill('Gadget Trade MChJ');
  await form.getByLabel(/^STIR/).fill('305123456');
  await form.getByLabel('Rahbar (F.I.Sh.)').fill('Karimov Akmal Botirovich');
  await expect(form.getByLabel('Rahbar (F.I.Sh.)')).toHaveAttribute('maxlength', '255');
  await form.getByLabel(/Yuridik manzil/).fill('Toshkent shahri, Mirobod tumani');
  await form.getByLabel(/^Telefon/).fill('901234567');
  await form.getByLabel(/^Bank/).fill('Kapitalbank');
  await form.getByLabel(/^MFO/).fill('01158');
  await form.getByLabel(/Hisob raqami/).fill('20208000900123456001');
  await form.getByLabel(/Shartnoma raqami/).fill('K-2027/042');
  await form.getByLabel(/Imzolangan sana/).fill('21.11.2026');
  await form.getByLabel(/Imzolangan sana/).press('Enter');
  const created = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/api/v1/admin/wholesalers'));
  await form.getByRole('button', { name: 'Optovikni saqlash' }).click();
  expect((await created).postDataJSON()).toMatchObject({ name: 'Gadget Trade MChJ', directorName: 'Karimov Akmal Botirovich' });
  await expect(page).toHaveURL(/\/admin\/wholesalers\/(\d+)$/);
  const id = /\/admin\/wholesalers\/(\d+)$/.exec(page.url())?.[1] ?? '';
  const requisites = page.getByRole('region', { name: 'Rekvizitlar' });
  await expect(requisites).toContainText('Karimov Akmal Botirovich');

  await requisites.getByRole('button', { name: 'Tahrirlash' }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/wholesalers/${id}/edit$`));
  await expect(form.getByLabel('Rahbar (F.I.Sh.)')).toHaveValue('Karimov Akmal Botirovich');
  await form.getByLabel('Rahbar (F.I.Sh.)').fill('Yusupov Anvar Karimovich');
  const patches = track(page, 'PATCH', new RegExp(`/api/v1/admin/wholesalers/${id}$`));
  const patched = page.waitForResponse((response) => response.request().method() === 'PATCH' && response.url().endsWith(`/api/v1/admin/wholesalers/${id}`));
  await form.getByRole('button', { name: 'O‘zgarishlarni saqlash' }).click();
  expect((await patched).status()).toBe(200);
  expect(patches).toHaveLength(1);
  expect(patches[0].postDataJSON()).toEqual({ directorName: 'Yusupov Anvar Karimovich' });
  await expect(page).toHaveURL(new RegExp(`/admin/wholesalers/${id}$`));
  await expect(page.getByRole('region', { name: 'Rekvizitlar' })).toContainText('Yusupov Anvar Karimovich');
});

test('QA 12-16: to‘xtatish — sababsiz so‘rov ketmaydi; sabab bilan bitta PATCH (status + reason)', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/wholesalers/7?dialog=suspend');
  const dialog = page.getByTestId('suspend-dialog');
  await expect(dialog).toBeVisible();
  const patches = track(page, 'PATCH', /\/api\/v1\/admin\/wholesalers\/7$/);
  await dialog.getByRole('button', { name: 'To‘xtatish' }).click();
  await expect(dialog).toContainText('Sababni yozing — u audit jurnaliga tushadi');
  await dialog.getByLabel('Sabab (majburiy)').fill('   ');
  await dialog.getByRole('button', { name: 'To‘xtatish' }).click();
  await expect(dialog).toContainText('Sababni yozing — u audit jurnaliga tushadi');
  expect(patches).toHaveLength(0);

  await dialog.getByLabel('Sabab (majburiy)').fill('  Sertifikat muddati o‘tgan — yangisini kutamiz ');
  const response = page.waitForResponse((item) => item.request().method() === 'PATCH' && item.url().endsWith('/api/v1/admin/wholesalers/7'));
  await dialog.getByRole('button', { name: 'To‘xtatish' }).click();
  expect((await response).status()).toBe(200);
  await expect(toast(page)).toContainText('Namuna Savdo MChJ to‘xtatildi');
  expect(patches).toHaveLength(1);
  expect(patches[0].postDataJSON()).toEqual({ status: 'SUSPENDED', reason: 'Sertifikat muddati o‘tgan — yangisini kutamiz' });
  await expect(page.getByTestId('suspended-banner')).toContainText('Sabab: «Sertifikat muddati o‘tgan — yangisini kutamiz»');
});
