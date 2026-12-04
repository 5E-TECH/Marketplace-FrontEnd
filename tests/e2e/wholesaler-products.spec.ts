import { expect, test, type Page } from '@playwright/test';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { findClippedBlocks } from './support/layout';
import { installMockApi } from './support/mockApi';

/**
 * FE-23 (optovik-mahsulotlar, optovik-taklif; BE-30): mahsulotlar ro'yxati — holat tablari va sonlari (brauzerda, taklif
 * §4), «qoldiq tugadi» va «rad etildi» bannerlari, qidiruv, kategoriya, shu qurilmadagi qoralama; mahsulot taklifi —
 * majburiy maydonlar, rasm va sertifikat, tizim hisobi (taklif §5), yuborish, rad etilgandan nusxa va xatoda forma
 * saqlanishi. Mock: Namuna Savdo MChJ (900000002) — 13 mahsulot.
 */
test.beforeEach(async ({ context }) => {
  await installMockApi(context);
});

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

const toast = (page: Page) => page.locator('.ant-notification-notice').last();
const table = (page: Page) => page.getByRole('table', { name: 'Mahsulotlar va holati' });
const row = (page: Page, name: string) => table(page).locator('tbody tr').filter({ hasText: name });

async function smsLogin(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill('900000002');
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/wholesaler$/);
}

async function openProducts(page: Page) {
  await smsLogin(page);
  await page.goto('/wholesaler/products');
  await expect(page.getByRole('tab', { name: /Hammasi/ })).toHaveText(/13/);
}

/** To'liq taklif: nom, kategoriya, tavsif, bitta rasm, o'lcham va narx. */
async function fillOffer(page: Page, name: string) {
  await page.getByRole('textbox', { name: 'Nomi' }).fill(name);
  await page.getByRole('combobox', { name: 'Kategoriya' }).selectOption({ label: 'Uy-ro‘zg‘or' });
  await page.getByRole('textbox', { name: 'Tavsif' }).fill('Oshxona uchun blender: 600 Vt, 1.5 litr idish, 3 tezlik.');
  await page.locator('#offer-images input[type="file"]').setInputFiles({ name: 'blender.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.locator('#offer-images')).toContainText('1 ta rasm');
  await page.getByRole('textbox', { name: 'Og‘irlik' }).fill('1.6');
  await page.getByRole('textbox', { name: 'Uzunlik' }).fill('32');
  await page.getByRole('textbox', { name: 'Eni' }).fill('14');
  await page.getByRole('textbox', { name: 'Balandlik' }).fill('17');
  await page.getByRole('textbox', { name: 'Bazaviy narx' }).fill('100000');
}

test.describe('kompyuter', () => {
  test.use({ viewport: { width: 1440, height: 1000 } });

  test('ro‘yxat: tablar va sonlar, bannerlar, «Narx — mijoz ko‘radi», qidiruv va kategoriya', async ({ page }) => {
    await openProducts(page);
    await expect(page.getByRole('tab')).toHaveText([/Hammasi\s*13/, /Ko‘rib chiqilmoqda\s*2/, /Faol\s*9/, /Rad etildi\s*1/, /To‘xtatilgan\s*0/, /Qoralama\s*1/]);
    await expect(page.getByText('13 ta mahsulot · 9 tasi sotuvda')).toBeVisible();

    // Bannerlar: qoldiq tugadi (kelayotgan postavka bilan) va rad etildi (sabab oynasi).
    await expect(page.getByText('Bolalar termos shishasi — qoldiq tugadi')).toBeVisible();
    await expect(page.getByRole('link', { name: 'P-0113 postavkasini ochish' })).toHaveAttribute('href', '/wholesaler/shipments/113');
    await expect(page.getByText('Magniy B6 kapsulalari rad etildi')).toBeVisible();
    await page.getByRole('button', { name: 'Sababni ko‘rish' }).click();
    const reason = page.getByRole('dialog', { name: 'Magniy B6 kapsulalari rad etildi' });
    await expect(reason).toContainText('Tavsifda «uyquni davolaydi» deyilgan');
    await expect(reason).toContainText('Biologik faol qo‘shimchalar · bazaviy narx 60 000 so‘m');
    await reason.getByRole('button', { name: 'Yopish' }).last().click();
    await expect(reason).toHaveCount(0);

    // Jadval: mijoz ko'radigan narx (tasdiqlangan yoki tavsiya) + yetkazish, siz olasiz, qoldiq, sotilgan.
    await expect(table(page).locator('thead')).toContainText('Narx — mijoz ko‘radi');
    await expect(row(page, 'Simsiz quloqchinlar')).toContainText('262 000 so‘m');
    await expect(row(page, 'Simsiz quloqchinlar')).toContainText('+ 30 000 yetkazish · qisman');
    await expect(row(page, 'Simsiz quloqchinlar')).toContainText('140 000 so‘m');
    await expect(row(page, 'Simsiz quloqchinlar')).toContainText('omborda 128 · band 8');
    await expect(row(page, 'Simsiz quloqchinlar')).toContainText('19 740 000 so‘m');
    await expect(row(page, 'Bug‘li dazmol')).toContainText('221 000 so‘m tavsiya');
    await expect(row(page, 'Bug‘li dazmol')).toContainText('postavka yo‘q');
    await expect(row(page, 'Changyutgich')).toContainText('admin to‘ldirmoqda');

    // Tab — manzilda; qidiruv tab ichida, boshqa tabdagisi taklif qilinadi.
    await page.getByRole('tab', { name: /Faol/ }).click();
    await expect(page).toHaveURL(/\?tab=ACTIVE$/);
    await expect(table(page).locator('tbody tr')).toHaveCount(9);
    await page.getByRole('textbox', { name: 'Mahsulot nomi' }).fill('choynak');
    await expect(table(page).locator('tbody tr')).toHaveCount(1);
    await expect(table(page).locator('tbody tr')).toContainText('Elektr choynak');
    await page.getByRole('textbox', { name: 'Mahsulot nomi' }).fill('Magniy');
    await expect(page.getByRole('heading', { name: '«Magniy» Faol tabida yo‘q' })).toBeVisible();
    await expect(page.getByText('Magniy B6 kapsulalari — «Rad etildi» tabida (1).')).toBeVisible();
    await page.getByRole('button', { name: 'Rad etildi tabi' }).click();
    await expect(page.getByRole('tab', { name: /Rad etildi/ })).toHaveAttribute('aria-selected', 'true');
    await expect(row(page, 'Magniy B6 kapsulalari')).toBeVisible();
    await page.getByRole('textbox', { name: 'Mahsulot nomi' }).fill('');

    // Kategoriya filtri (barcha tab).
    await page.getByRole('tab', { name: /Hammasi/ }).click();
    await page.getByRole('combobox', { name: 'Kategoriya:' }).selectOption({ label: 'Elektronika' });
    await expect(table(page).locator('tbody tr')).toHaveCount(3);
    await expect(table(page).locator('tbody')).toContainText('Simsiz quloqchinlar');
    await expect(table(page).locator('tbody')).toContainText('Aqlli soat');
    await expect(table(page).locator('tbody')).toContainText('Elektr ustara');

    // To'xtatilgan tab bo'sh.
    await page.getByRole('combobox', { name: 'Kategoriya:' }).selectOption({ label: 'Barchasi' });
    await page.getByRole('tab', { name: /To‘xtatilgan/ }).click();
    await expect(table(page)).toHaveCount(0);
  });

  test('qoralama: saqlash → «Qoralama» tabida (faqat sizda), davom ettirish va o‘chirish', async ({ page }) => {
    await smsLogin(page);
    await page.goto('/wholesaler/products/new');
    await page.getByRole('textbox', { name: 'Nomi' }).fill('Sinov blender');
    await page.getByRole('textbox', { name: 'Bazaviy narx' }).fill('90000');
    await page.getByRole('button', { name: 'Qoralamani saqlash' }).click();
    await expect(toast(page)).toContainText('Qoralama saqlandi');
    await expect(page).toHaveURL(/\/wholesaler\/products\/new\?draft=/);
    await expect(page.getByText(/da saqlandi · yuborilmaguncha admin ko‘rmaydi/).first()).toBeVisible();

    await page.goto('/wholesaler/products');
    await expect(page.getByRole('tab', { name: /Qoralama/ })).toHaveText(/2/);
    await expect(row(page, 'Sinov blender')).toContainText('faqat sizda');
    await expect(row(page, 'Sinov blender')).toContainText('90 000 so‘m');
    await row(page, 'Sinov blender').getByRole('link', { name: /Sinov blender/ }).click();
    await expect(page).toHaveURL(/\?draft=/);
    await expect(page.getByRole('textbox', { name: 'Nomi' })).toHaveValue('Sinov blender');
    await expect(page.getByRole('textbox', { name: 'Bazaviy narx' })).toHaveValue(/90\s000/);

    await page.goto('/wholesaler/products');
    await row(page, 'Sinov blender').getByRole('button', { name: 'Sinov blender — amallar' }).click();
    await page.getByRole('menuitem', { name: 'Qoralamani o‘chirish' }).click();
    const dialog = page.getByRole('dialog', { name: 'Qoralamani o‘chirasizmi?' });
    await dialog.getByRole('button', { name: 'O‘chirish' }).click();
    await expect(page.getByText('Qoralama o‘chirildi')).toBeVisible();
    await expect(page.getByRole('tab', { name: /Qoralama/ })).toHaveText(/1/);
    await expect(row(page, 'Sinov blender')).toHaveCount(0);
  });

  test('taklif: majburiy maydonlar — xatolar ro‘yxati va maydon ostida, havola maydonga olib boradi', async ({ page }) => {
    await smsLogin(page);
    await page.goto('/wholesaler/products/new');
    await expect(page.getByText('Bazaviy narxni yozing — tavsiya narx, mijoz narxi va taqsimot shu yerda chiqadi.')).toBeVisible();
    await page.getByRole('button', { name: 'Moderatsiyaga yuborish' }).first().click();
    const summary = page.getByRole('alert').filter({ hasText: 'yuborilmadi' });
    await expect(summary).toContainText('9 ta maydon to‘ldirilmagan — yuborilmadi');
    await expect(summary.getByRole('link')).toHaveText(['Nomi', 'Kategoriya', 'Tavsif', 'Rasm — kamida bitta', 'Og‘irlik', 'Uzunlik', 'Eni', 'Balandlik', 'Bazaviy narx']);
    await expect(page.getByText('Mahsulot nomini yozing — sotuvchi va mijoz shu nomni ko‘radi')).toBeVisible();
    await expect(page.getByText('Kamida bitta rasm yuklang — birinchisi sotuvchi sahifasida asosiy bo‘ladi')).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Nomi' })).toHaveAttribute('aria-invalid', 'true');
    await summary.getByRole('link', { name: 'Bazaviy narx' }).click();
    await expect(page.getByRole('textbox', { name: 'Bazaviy narx' })).toBeFocused();

    // Noto'g'ri o'lcham — «Musbat son yozing».
    await page.getByRole('textbox', { name: 'Og‘irlik' }).fill('0');
    await expect(page.getByText('Musbat son yozing, masalan 2.4')).toBeVisible();
    await page.getByRole('textbox', { name: 'Nomi' }).fill('Sinov');
    await expect(page.getByText('Mahsulot nomini yozing — sotuvchi va mijoz shu nomni ko‘radi')).toHaveCount(0);
  });

  test('taklif: rasm va sertifikat, tizim hisobi, yuborish → «Ko‘rib chiqilmoqda», sertifikat kartada', async ({ page }) => {
    await smsLogin(page);
    await page.goto('/wholesaler/products/new');
    await fillOffer(page, 'Oshxona blenderi');

    // Tizim hisobi (taklif §5): admin kalkulyatori qatorlari, kategoriyadan yetkazish rejimi.
    const breakdown = page.getByTestId('pricing-breakdown');
    await expect(breakdown).toContainText('Mijoz ko‘radi');
    await expect(breakdown).toContainText('Tavsiya narx');
    await expect(breakdown).toContainText('Zararsizlik narxi');
    await expect(breakdown).toContainText('Qat’iy pastki chegara');
    await expect(page.getByText(/yetkazish qisman, mijozga 30 000 so‘m · BAD emas · yaroqlilik muddati kuzatilmaydi/)).toBeVisible();
    const before = await breakdown.innerText();
    await page.getByRole('textbox', { name: 'Bazaviy narx' }).fill('150000');
    await expect(breakdown).not.toHaveText(before);

    // Sertifikat — oynada tanlanadi, taklif bilan birga yuklanadi.
    await page.getByRole('button', { name: 'Sertifikat qo‘shish' }).click();
    const certDialog = page.getByRole('dialog', { name: 'Sertifikat qo‘shish' });
    await certDialog.locator('input[type="file"]').setInputFiles({ name: 'muvofiqlik.pdf', mimeType: 'application/pdf', buffer: PDF });
    await certDialog.getByRole('button', { name: 'Qo‘shish' }).click();
    await expect(page.locator('#offer-certs')).toContainText('muvofiqlik.pdf');

    await page.getByRole('button', { name: 'Moderatsiyaga yuborish' }).first().click();
    const confirm = page.getByRole('dialog', { name: 'Moderatsiyaga yuborasizmi?' });
    await expect(confirm).toContainText('Oshxona blenderi');
    await expect(confirm).toContainText('1 ta rasm · 1 ta sertifikat');
    await expect(confirm).toContainText('150 000 so‘m');
    const sent = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/api/v1/wholesaler/products'));
    await confirm.getByRole('button', { name: 'Yuborish' }).click();
    const body = (await sent).postDataJSON() as Record<string, unknown>;
    expect(body).toMatchObject({ name: 'Oshxona blenderi', basePrice: 150_000, weightGrams: 1600, lengthMm: 320, widthMm: 140, heightMm: 170 });
    expect(body.images).toEqual([expect.stringContaining('blender.png')]);

    await expect(toast(page)).toContainText('Moderatsiyaga yuborildi');
    await expect(page).toHaveURL(/\/wholesaler\/products\?tab=PENDING_REVIEW$/);
    await expect(page.getByRole('tab', { name: /Ko‘rib chiqilmoqda/ })).toHaveText(/3/);
    await row(page, 'Oshxona blenderi').getByRole('link', { name: /Oshxona blenderi/ }).click();
    await expect(page.getByTestId('product-status-card')).toContainText('Ko‘rib chiqilmoqda');
    await expect(page.getByRole('region', { name: 'Hujjatlar' })).toContainText('muvofiqlik.pdf');
  });

  test('rad etilgandan nusxa (?from=507): sabab banneri, davolash va’dasi xatosi, yangi taklif sifatida yuborish', async ({ page }) => {
    await openProducts(page);
    // Ro'yxatdagi sabab qatori — «Yangi taklif sifatida tuzatish».
    await table(page).getByRole('button', { name: 'Yangi taklif sifatida tuzatish' }).click();
    await expect(page).toHaveURL(/\/wholesaler\/products\/new\?from=507$/);
    await expect(page.getByText('Rad etilgan taklifdan nusxa — Magniy B6 kapsulalari')).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Nomi' })).toHaveValue('Magniy B6 kapsulalari');
    await expect(page.getByText(/Davolash va’dasini olib tashlang — admin shu sabab rad etgan/)).toBeVisible();
    await expect(page.getByText('BAD').first()).toBeVisible();

    // Taqiqlangan jumla — xato ko'rinadi, lekin yuborish yopilmaydi (optovik-taklif holatlar 1.5, 1.7); tuzatsa yo'qoladi.
    await page.getByRole('textbox', { name: 'Tavsif' }).fill('Magniy va B6 vitamini: kundalik qo‘shimcha. 60 kapsula.');
    await expect(page.getByText(/Davolash va’dasini olib tashlang/)).toHaveCount(0);
    await page.getByRole('button', { name: 'Yangi taklif sifatida yuborish' }).first().click();
    await page.getByRole('dialog', { name: 'Moderatsiyaga yuborasizmi?' }).getByRole('button', { name: 'Yuborish' }).click();
    await expect(page).toHaveURL(/\?tab=PENDING_REVIEW$/);
    // Eskisi «Rad etildi» bo'lib qoladi.
    await expect(page.getByRole('tab', { name: /Rad etildi/ })).toHaveText(/1/);
    await expect(page.getByRole('tab', { name: /Ko‘rib chiqilmoqda/ })).toHaveText(/3/);
  });

  test('taklif: server xatosi va aloqa uzilishi — oynada sabab, kiritilganlar saqlanadi, qayta yuboriladi', async ({ page }) => {
    await smsLogin(page);
    await page.goto('/wholesaler/products/new');
    await fillOffer(page, 'Qayta urinish blenderi');
    await expect(page.getByTestId('pricing-breakdown')).toBeVisible();

    let mode: 'error' | 'offline' | 'pass' = 'error';
    await page.route('**/api/v1/wholesaler/products', (route) => {
      if (route.request().method() !== 'POST' || mode === 'pass') return route.fallback();
      return mode === 'error'
        ? route.fulfill({ status: 500, json: { statusCode: 500, error: 'INTERNAL_ERROR', message: 'Server javob bermadi' } })
        : route.abort('internetdisconnected');
    });
    await page.getByRole('button', { name: 'Moderatsiyaga yuborish' }).first().click();
    const confirm = page.getByRole('dialog', { name: 'Moderatsiyaga yuborasizmi?' });
    await confirm.getByRole('button', { name: 'Yuborish' }).click();
    await expect(confirm).toContainText('Taklif yuborilmadi');
    await expect(confirm).toContainText('Server javob bermadi. Kiritganlaringiz shu sahifada qoldi — qayta urinib ko‘ring.');

    mode = 'offline';
    await confirm.getByRole('button', { name: /Qayta yuborish|Yuborish/ }).click();
    await expect(confirm).toContainText('Taklif yuborilmadi');
    await confirm.getByRole('button', { name: 'Bekor qilish' }).click();
    await expect(page.getByRole('textbox', { name: 'Nomi' })).toHaveValue('Qayta urinish blenderi');
    await expect(page.locator('#offer-images')).toContainText('1 ta rasm');

    mode = 'pass';
    await page.getByRole('button', { name: 'Moderatsiyaga yuborish' }).first().click();
    await confirm.getByRole('button', { name: 'Yuborish' }).click();
    await expect(page).toHaveURL(/\?tab=PENDING_REVIEW$/);
    await expect(row(page, 'Qayta urinish blenderi')).toBeVisible();
  });
});

test.describe('telefon', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('ro‘yxat telefonda: kartochkalar, bazaviy narx o‘ngda, ekrandan chiqmaydi', async ({ page }) => {
    await openProducts(page);
    await expect(page.getByText('O‘ngdagi summa — siz oladigan bazaviy narx, bitta dona')).toBeVisible();
    const item = page.getByRole('link', { name: /Simsiz quloqchinlar/ });
    await expect(item).toContainText('Qoldiq 120 · sotilgan 141');
    await expect(item).toContainText('140 000 so‘m');
    await expect(page.getByText('13 ta · 9 tasi sotuvda')).toBeVisible();
    // Pastki amallar paneli ataylab chetdan chetga (PageActionBar) — hisobga olinmaydi.
    expect((await findClippedBlocks(page)).filter((block) => !/^div\._bar_/.test(block))).toEqual([]);
    await item.click();
    await expect(page).toHaveURL(/\/wholesaler\/products\/501$/);
  });
});
