import { expect, test, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { answerMockDispute } from '../../src/mocks/handlers/wholesalerShipmentCard';
import { addDays, tashkentDate } from '../../src/shared/lib/tashkentTime';
import { findClippedBlocks } from './support/layout';
import { installMockApi } from './support/mockApi';

/**
 * FE-23 (optovik-postavkalar, optovik-postavka-karta; BE-30 + taklif §6): ro'yxat — holat tablari va sonlari, qator
 * menyusi («Jo‘natdim», bekor qilish sabab bilan), «keldi, hozir sanalmoqda», akt PDF; karta — tahrirlash (PATCH),
 * «Jo‘natdim» va postavka yo'li, qabul akti, brak qaytarish, akt e'tirozi (multipart) va admin javobi, 403/404.
 * Mock: Namuna Savdo MChJ — P-0113 yo'lda, P-0112 va P-0111 e'lon qilingan, P-0098 farq bor (OT-000001).
 */
test.beforeEach(async ({ context }) => {
  // Kirish (SMS) + bir necha sahifa — umumiy dev server band bo‘lganda 30 s yetmaydi.
  test.setTimeout(60_000);
  await installMockApi(context);
});

const toast = (page: Page) => page.locator('.ant-notification-notice').last();
const table = (page: Page) => page.getByRole('table', { name: 'Postavkalar' });
const row = (page: Page, number: string) => table(page).getByRole('row').filter({ has: page.getByRole('link', { name: number, exact: true }) });
const tab = (page: Page, name: RegExp) => page.getByRole('tablist', { name: 'Postavka holati' }).getByRole('tab', { name });
const dots = (iso: string) => iso.split('-').reverse().join('.');

async function smsLogin(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill('900000002');
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/wholesaler$/);
}

async function open(page: Page, path: string) {
  await smsLogin(page);
  await page.goto(path);
}

/**
 * Sahifa ekranga sig'adimi. Ataylab chetga chiqadiganlar hisobga olinmaydi: telefonning pastki amal paneli (sticky) va
 * «chetdan chetga» bloklar (`margin: 0 -16px; padding: 0 16px` — mazmun baribir main ichida).
 */
async function clippedBlocks(page: Page): Promise<string[]> {
  const bars = await page.evaluate(() => [...document.querySelectorAll('[data-app-main] *')]
    .filter((node) => {
      const style = getComputedStyle(node);
      const sticky = style.position === 'sticky' && style.bottom === '0px';
      const bleed = parseFloat(style.marginLeft) < 0 && parseFloat(style.marginLeft) === -parseFloat(style.paddingLeft)
        && parseFloat(style.marginRight) === -parseFloat(style.paddingRight);
      return sticky || bleed;
    })
    .map((node) => `${node.tagName.toLowerCase()}.${String(node.className).split(' ')[0]} `));
  return (await findClippedBlocks(page)).filter((entry) => !bars.some((bar) => entry.startsWith(bar)));
}

async function rowAction(page: Page, number: string, action: string) {
  await page.getByRole('button', { name: `${number} amallari` }).click();
  await page.getByRole('menuitem', { name: action }).click();
}

test.describe('ro‘yxat', () => {
  test.use({ viewport: { width: 1440, height: 1000 } });

  test('tablar va sonlar; P-0112 — «keldi, hozir sanalmoqda»; qabul qilingan — akt PDF', async ({ page }) => {
    await open(page, '/wholesaler/shipments');
    await expect(tab(page, /^Hammasi/)).toHaveText(/Hammasi\s*9/);
    await expect(tab(page, /^E’lon qilindi/)).toHaveText(/2/);
    await expect(tab(page, /^Yo‘lda/)).toHaveText(/1/);
    await expect(tab(page, /^Qabul qilindi/)).toHaveText(/5/);
    await expect(tab(page, /^Farq bor/)).toHaveText(/1/);
    await expect(row(page, 'P-0112')).toContainText('keldi, hozir sanalmoqda');
    await expect(row(page, 'P-0112')).toContainText('E’lon qilindi');

    // Bekor qilingan ariza yo'q — tab bo'sh holati.
    await tab(page, /^Bekor qilindi/).click();
    await expect(page.getByText('Bekor qilingan ariza yo‘q')).toBeVisible();
    await tab(page, /^Hammasi/).click();

    const pdf = page.waitForEvent('download');
    await row(page, 'P-0110').getByRole('button', { name: 'PDF' }).click();
    expect((await pdf).suggestedFilename()).toMatch(/P-0110.*\.pdf$/);

    await tab(page, /^Farq bor/).click();
    await expect(table(page).getByRole('row')).toHaveCount(2);
    await expect(row(page, 'P-0098')).toContainText('Farq bor');
  });

  test('menyu: «Jo‘natdim» — ariza «Yo‘lda», sonlar yangilanadi', async ({ page }) => {
    await open(page, '/wholesaler/shipments');
    await rowAction(page, 'P-0111', 'Jo‘natdim');
    const dialog = page.getByTestId('shipment-sent-dialog');
    await expect(dialog).toContainText('P-0111 «Yo‘lda» bo‘ladi');
    await expect(dialog).toContainText('Oshxona tarozisi');
    await dialog.getByRole('button', { name: 'Ha, jo‘natdim' }).click();
    await expect(toast(page)).toContainText('P-0111 «Yo‘lda»');
    await expect(row(page, 'P-0111')).toContainText('Yo‘lda');
    await expect(tab(page, /^Yo‘lda/)).toHaveText(/2/);
    await expect(tab(page, /^E’lon qilindi/)).toHaveText(/1/);
    // «Yo‘lda» — tahrirlash va bekor qilish yo'q.
    await page.getByRole('button', { name: 'P-0111 amallari' }).click();
    await expect(page.getByRole('menuitem', { name: 'Bekor qilish' })).toHaveCount(0);
    await expect(page.getByRole('menuitem', { name: 'Tahrirlash' })).toHaveCount(0);
  });

  test('menyu: bekor qilish — «Boshqa sabab» yozilmasa yuborilmaydi; «Bekor qilindi» tabida qoladi', async ({ page }) => {
    await open(page, '/wholesaler/shipments');
    await rowAction(page, 'P-0111', 'Bekor qilish');
    const dialog = page.getByTestId('shipment-cancel-dialog');
    await expect(dialog).toContainText('P-0111 arizasini bekor qilish');
    await dialog.getByLabel('Sabab').selectOption({ label: 'Boshqa sabab' });
    await dialog.getByRole('button', { name: 'Arizani bekor qilish' }).click();
    await expect(dialog).toContainText('Sababni yozing — ariza tarixida qoladi');
    await dialog.getByRole('textbox', { name: 'Sababni yozing' }).fill('Yuk mashinasi buzildi');
    const sent = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/wholesaler/shipments/111/cancel'));
    await dialog.getByRole('button', { name: 'Arizani bekor qilish' }).click();
    expect((await sent).postDataJSON()).toEqual({ reason: 'Yuk mashinasi buzildi' });
    await expect(toast(page)).toContainText('P-0111 bekor qilindi');
    await expect(tab(page, /^Bekor qilindi/)).toHaveText(/1/);
    await tab(page, /^Bekor qilindi/).click();
    await expect(table(page).getByRole('row')).toHaveCount(2);
    await expect(row(page, 'P-0111')).toContainText('Bekor qilindi');
  });

  test('qidiruv va filtrlar: raqam, mahsulot, kelish sanasi; topilmasa — bo‘sh holat', async ({ page }) => {
    await open(page, '/wholesaler/shipments');
    const rows = table(page).getByRole('row');
    await page.getByRole('textbox', { name: 'Postavka raqami yoki mahsulot' }).fill('P-0098');
    await expect(rows).toHaveCount(2);
    await page.getByRole('textbox', { name: 'Postavka raqami yoki mahsulot' }).fill('');
    await page.getByRole('combobox', { name: 'Mahsulot:' }).selectOption({ label: 'Elektr choynak' });
    await expect(rows).toHaveCount(3);
    await page.getByRole('combobox', { name: 'Kelish:' }).selectOption({ label: 'Bugun' });
    await expect(rows).toHaveCount(2);
    await expect(row(page, 'P-0110')).toBeVisible();
    await page.getByRole('textbox', { name: 'Postavka raqami yoki mahsulot' }).fill('P-9999');
    await expect(page.getByText('Filtr bo‘yicha postavka topilmadi')).toBeVisible();
  });
});

test.describe('karta', () => {
  test.use({ viewport: { width: 1440, height: 1000 } });

  test('e’lon qilingan: tahrirlash (miqdor, sana, izoh) → saqlandi; «Jo‘natdim» → postavka yo‘li', async ({ page }) => {
    // Kelish sanasi o'tib ketgan ariza — tahrirda sana xatosi ko'rinadi.
    const declared = db.inbound.shipments.find((item) => item.id === '111');
    if (declared) declared.expectedAt = addDays(tashkentDate(), -2);
    await open(page, '/wholesaler/shipments/111');
    const status = page.getByTestId('shipment-status-card');
    await expect(status).toContainText('E’lon qilindi');
    await status.getByRole('button', { name: 'Tahrirlash' }).click();
    const form = page.getByTestId('shipment-edit-form');
    const quantity = form.getByRole('textbox', { name: /Miqdor/ });
    const dateField = form.getByRole('textbox', { name: 'Kelish sanasi' });
    await expect(quantity).toHaveValue('50');
    await expect(dateField).toHaveValue(dots(addDays(tashkentDate(), -2)));
    await quantity.fill('');
    await form.getByRole('button', { name: 'Saqlash' }).click();
    await expect(form).toContainText('Miqdor 1 yoki undan katta butun son bo‘lsin');
    await expect(form).toContainText('Kelish sanasi bugundan oldin bo‘lmasin');
    // O'tgan sanani yozib bo'lmaydi — maydon `min=bugun`, qiymat olinmaydi.
    await dateField.fill(dots(addDays(tashkentDate(), -1)));
    await expect(form).toContainText('Kelish sanasini kiriting');

    const date = addDays(tashkentDate(), 3);
    await quantity.fill('60');
    await dateField.fill(dots(date));
    await form.getByRole('textbox', { name: /Izoh/ }).fill('Ikki mashinada');
    const patch = page.waitForRequest((request) => request.method() === 'PATCH' && request.url().endsWith('/wholesaler/shipments/111'));
    await form.getByRole('button', { name: 'Saqlash' }).click();
    expect((await patch).postDataJSON()).toMatchObject({ expectedAt: date, note: 'Ikki mashinada', items: [{ productId: '502', quantity: 60 }] });
    await expect(toast(page)).toContainText('P-0111 saqlandi');
    await expect(form).toBeHidden();
    await expect(status).toContainText('60 dona e’lon');
    await expect(page.getByTestId('shipment-request')).toContainText('Ikki mashinada');

    await status.getByRole('button', { name: 'Jo‘natdim' }).click();
    await page.getByTestId('shipment-sent-dialog').getByRole('button', { name: 'Ha, jo‘natdim' }).click();
    await expect(status).toContainText('Yo‘lda');
    await expect(status.getByRole('list', { name: 'Postavka yo‘li' })).toContainText(/Yo‘lda — bajarildi\s*\d{2}\.\d{2}\.\d{4}, \d{2}:\d{2} · siz jo‘natdingiz/);
    await expect(status.getByRole('button', { name: 'Tahrirlash' })).toHaveCount(0);
    await expect(status.getByRole('button', { name: 'Bekor qilish' })).toHaveCount(0);
  });

  test('farq bor (P-0098): qabul akti, brak qaytarish OT-000001, akt PDF', async ({ page }) => {
    await open(page, '/wholesaler/shipments/98');
    const status = page.getByTestId('shipment-status-card');
    await expect(status).toContainText('Farq bor');
    await expect(status.getByRole('list', { name: 'Postavka yo‘li' })).toContainText('admin, nomingizdan');
    const act = page.getByTestId('shipment-act');
    await expect(act).toContainText('Farq: −2 dona');
    await expect(act).toContainText('61 + 2 = 63');
    await expect(act).toContainText('«2 ta shishaning qopqog‘i singan»');
    const defect = page.getByTestId('shipment-defect-return');
    await expect(defect).toContainText('Imzo kutilmoqda');
    await expect(defect).toContainText('OT-000001');
    await expect(defect).toContainText('jami 4 dona');
    const pdf = page.waitForEvent('download');
    await status.getByRole('button', { name: 'Aktni yuklab olish (PDF)' }).click();
    expect((await pdf).suggestedFilename()).toMatch(/\.pdf$/);
  });

  test('akt e’tirozi: matn majburiy, fayl cheklovi, multipart; javob kutilmoqda → admin javobi; ikkinchisi yo‘q', async ({ page }) => {
    await open(page, '/wholesaler/shipments/98');
    const status = page.getByTestId('shipment-status-card');
    await status.getByRole('button', { name: 'E’tiroz bildirish' }).click();
    const dialog = page.getByTestId('shipment-dispute-dialog');
    await expect(dialog).toContainText('P-0098 · 63 e’lon · 61 qabul · 2 brak');
    await dialog.getByRole('button', { name: 'Yuborish' }).click();
    await expect(dialog).toContainText('E’tiroz matnini yozing');

    const files = dialog.locator('input[type="file"]');
    await files.setInputFiles({ name: 'video.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a') });
    await expect(dialog).toContainText('Fayl qo‘shilmadi: 5 tagacha JPG, PNG yoki PDF, har biri 10 MB gacha');
    await files.setInputFiles([
      { name: 'qopqoq.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('jpeg') },
      { name: 'yuk-xati.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') },
    ]);
    await expect(dialog.getByRole('button', { name: 'qopqoq.jpg — olib tashlash' })).toBeVisible();
    await dialog.getByRole('textbox', { name: 'E’tiroz matni' }).fill('Qopqoqlar yo‘lda emas, qabulda singan — videoda ko‘rinadi.');
    const sent = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/wholesaler/shipments/98/disputes'));
    await dialog.getByRole('button', { name: 'Yuborish' }).click();
    const request = await sent;
    expect(request.headers()['content-type']).toContain('multipart/form-data');
    expect(request.postData()).toContain('qopqoq.jpg');
    expect(request.postData()).toContain('yuk-xati.pdf');
    await expect(toast(page)).toContainText('E’tiroz yuborildi');

    const dispute = page.getByTestId('shipment-dispute');
    await expect(dispute).toContainText('Javob kutilmoqda');
    await expect(dispute).toContainText('Qopqoqlar yo‘lda emas');
    await expect(dispute).toContainText('ilova: qopqoq.jpg, yuk-xati.pdf');
    // Bitta aktga bitta e'tiroz.
    await expect(status.getByRole('button', { name: 'E’tiroz bildirish' })).toHaveCount(0);

    expect(answerMockDispute('98', 'Video ko‘rildi: qopqoqlar qabulda singan, akt to‘g‘ri.')).toBe(true);
    await page.reload();
    await expect(dispute).toContainText('Javob keldi');
    await expect(dispute).toContainText('Video ko‘rildi: qopqoqlar qabulda singan, akt to‘g‘ri.');
    await expect(dispute).toContainText('Nodira K.');
    await expect(dispute).toContainText('Akt o‘zgarmaydi: 63 e’lon · 61 qabul · 2 brak');
  });

  test('topilmadi va boshqa optovikniki — «Postavka topilmadi», 500 — qayta urinish', async ({ page }) => {
    await smsLogin(page);
    await page.goto('/wholesaler/shipments/9999');
    await expect(page.getByTestId('shipment-forbidden')).toBeVisible();

    const foreign = db.inbound.shipments.find((item) => item.id === '104');
    if (foreign) foreign.wholesalerId = '8';
    await page.goto('/wholesaler/shipments/104');
    await expect(page.getByTestId('shipment-forbidden')).toBeVisible();
    await page.getByTestId('shipment-forbidden').getByRole('link').click();
    await expect(page).toHaveURL(/\/wholesaler\/shipments$/);

    await page.route('**/api/v1/wholesaler/shipments/110', (route) => route.fulfill({ status: 500, json: { statusCode: 500, message: 'Server javob bermadi' } }));
    await page.goto('/wholesaler/shipments/110');
    await expect(page.getByTestId('shipment-error')).toBeVisible();
    await page.unroute('**/api/v1/wholesaler/shipments/110');
    await page.getByTestId('shipment-error').getByRole('button', { name: /Qayta urinish/ }).click();
    await expect(page.getByTestId('shipment-status-card')).toContainText('Qabul qilindi');
  });
});

test.describe('planshet', () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  test('ro‘yxat va karta ekranga sig‘adi', async ({ page }) => {
    await open(page, '/wholesaler/shipments');
    await expect(page.getByRole('link', { name: 'P-0113' }).first()).toBeVisible();
    expect(await clippedBlocks(page)).toEqual([]);
    await page.goto('/wholesaler/shipments/98');
    await expect(page.getByTestId('shipment-act')).toBeVisible();
    expect(await clippedBlocks(page)).toEqual([]);
  });
});

test.describe('telefon', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('ro‘yxat kartochkalari, karta va amallar pastki panelda', async ({ page }) => {
    await open(page, '/wholesaler/shipments');
    await expect(page.getByText('P-0113').first()).toBeVisible();
    await expect(page.getByText('keldi, hozir sanalmoqda').first()).toBeVisible();
    expect(await clippedBlocks(page)).toEqual([]);
    await page.getByText('P-0111').first().click();
    await expect(page).toHaveURL(/\/wholesaler\/shipments\/111$/);
    await expect(page.getByTestId('shipment-status-card')).toContainText('E’lon qilindi');
    expect(await clippedBlocks(page)).toEqual([]);
    await page.goto('/wholesaler/shipments/98');
    await expect(page.getByTestId('shipment-act')).toBeVisible();
    expect(await clippedBlocks(page)).toEqual([]);
  });
});
