import { expect, test, type Page } from '@playwright/test';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-38: «Optovikka topshirish» real BE-57 ga ulangan (mock — backend kabi). Mock: OT-000001 · Namuna Savdo MChJ — imzo
 * kutilmoqda: termos 2 (RCV-98, 4780012345707), tarozi 1 (RET-1012, 4780012345684), choynak 1 (RET-1031, 4780012345691);
 * tayyor ro'yxatda RR-000003 — optovik so'ragan partiya (quloqchin 5 dona, brak emas). Ombordagi brak: 504 — 2, 502 — 1,
 * 503 — 1 (jami 4). Optovik kabinetida `mockReturnActs=handed` — topshirilgan OT-000002 (qaytarib olish 5 dona).
 */
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  test.setTimeout(90_000);
  await installMockApi(context);
});

const toast = (page: Page) => page.locator('.ant-notification-notice').last();

async function staffLogin(page: Page, phone: string, home: RegExp) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(home);
}

async function smsLogin(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill('900000002');
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/wholesaler(\/contract)?$/);
}

/** Sessiya cookie'si bilan API (brauzer orqali — mock ushlaydi). */
async function api<T>(page: Page, method: string, path: string, body?: unknown) {
  return page.evaluate(async ({ method: verb, path: url, body: payload }) => {
    const response = await fetch(url, { method: verb, headers: payload === undefined ? {} : { 'Content-Type': 'application/json' }, body: payload === undefined ? undefined : JSON.stringify(payload) });
    const json = (await response.json()) as { data: unknown; errorCode?: string; message?: unknown };
    return { status: response.status, data: json.data as T, errorCode: json.errorCode, message: json.message };
  }, { method, path, body });
}

const scan = async (page: Page, code: string) => {
  const field = page.getByTestId('wholesaler-scan');
  await field.fill(code);
  await field.press('Enter');
};

/** OT-000001 ni vakilga topshirish: 4 / 4 skan, vakil ismi, «Ikki nusxa imzolandi». */
async function handOver(page: Page) {
  await page.getByTestId('wholesaler-start').click();
  for (const code of ['4780012345707', '4780012345707', '4780012345684', '4780012345691']) await scan(page, code);
  await page.getByTestId('wholesaler-rep').fill('Anvar Qodirov');
  await page.getByTestId('wholesaler-finish').click();
  const dialog = page.getByTestId('wholesaler-finish-dialog');
  await dialog.getByText('Ikki nusxa imzolandi').click();
  await dialog.getByRole('button', { name: 'Topshirildi' }).click();
}

const defectKpi = (page: Page) => page.locator('[class*="kpi_"]').nth(3);

test('TC1: akt tuzildi va topshirildi — brak soni kamaydi, RETURN_TO_SUPPLIER harakati yozildi', async ({ page }) => {
  await staffLogin(page, '900000005', /\/warehouse$/);
  await page.goto('/warehouse/stock');
  await expect(defectKpi(page)).toContainText('4');
  await expect(page.getByTestId('stock-table').locator('tbody tr').filter({ hasText: 'Bolalar termos shishasi' })).toBeVisible();

  await page.goto('/warehouse/wholesaler-handover');
  const act = page.getByTestId('wholesaler-act');
  await expect(act).toContainText('OT-000001 · Namuna Savdo MChJ');
  await expect(act).toContainText('Jami: 4 dona · 3 mahsulot');
  await handOver(page);
  await expect(toast(page)).toContainText('OT-000001 topshirildi');
  await expect(act).toHaveAttribute('data-mode', 'handed');
  await expect(act).toContainText('Brak qoldiqdan chiqdi: 4 → 0 dona');
  await expect(page.getByTestId('wholesaler-handed-OT-000001')).toContainText('imzoli skan yuklanmagan');

  // Brak soni kamaydi: ombor qoldig'i (AdminStockItemDto.defect = brak − topshirilgan).
  await page.goto('/warehouse/stock');
  await expect(defectKpi(page)).toContainText('0');
  // Har qatorga bitta RETURN_TO_SUPPLIER (−son, manba — OT-akt qatori).
  const moves = await api<{ items: Array<{ type: string; quantity: number; referenceType: string; referenceId: string }> }>(page, 'GET', '/api/v1/admin/inventory/movements?type=RETURN_TO_SUPPLIER');
  expect(moves.status).toBe(200);
  expect(moves.data.items.map((item) => [item.referenceType, item.referenceId, item.quantity]).sort()).toEqual([
    ['WHOLESALER_RETURN_LINE', 'RCV-98', -2], ['WHOLESALER_RETURN_LINE', 'RET-1012', -1], ['WHOLESALER_RETURN_LINE', 'RET-1031', -1],
  ]);
  // Qayta yuborilsa — o'sha akt (backend kabi), brak ikkinchi marta kamaymaydi.
  const again = await api<{ status: string }>(page, 'POST', '/api/v1/warehouse/wholesaler-returns/acts/OT-0001/handover', { representative: 'Anvar Qodirov', scans: [{ barcode: '4780012345707', quantity: 2 }] });
  expect([again.status, again.data.status]).toEqual([200, 'HANDED']);
});

test('TC1: imzoli skan — noto‘g‘ri tur backend xabari, to‘g‘ri fayl yuklangach tugma o‘rniga fayl nomi', async ({ page }) => {
  await staffLogin(page, '900000005', /\/warehouse$/);
  await page.goto('/warehouse/wholesaler-handover');
  await handOver(page);
  const act = page.getByTestId('wholesaler-act');
  await expect(act).toHaveAttribute('data-mode', 'handed');
  const input = page.getByTestId('wholesaler-upload-input');
  await input.setInputFiles({ name: 'akt.png', mimeType: 'image/png', buffer: Buffer.from('bu rasm emas') });
  await expect(toast(page)).toContainText('Imzolangan akt yuklanmadi');
  await expect(toast(page)).toContainText('Fayl JPG, PNG yoki PDF bo‘lsin');
  const upload = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/warehouse/wholesaler-returns/acts/OT-000001/signed'));
  await input.setInputFiles({ name: 'OT-000001-imzoli.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%imzoli akt\n') });
  await upload;
  await expect(page.getByTestId('wholesaler-signed-scan')).toContainText('Imzolangan skan yuklangan: OT-000001-imzoli.pdf');
  await expect(page.getByTestId('wholesaler-upload')).toHaveCount(0);
  await expect(page.getByTestId('wholesaler-handed-OT-000001')).toContainText('imzoli skan bor');
  // Ikkinchi marta — backend 409.
  const second = await page.evaluate(async () => {
    const form = new FormData();
    form.append('file', new File(['%PDF-1.4'], 'qayta.pdf', { type: 'application/pdf' }));
    const response = await fetch('/api/v1/warehouse/wholesaler-returns/acts/OT-000001/signed', { method: 'POST', body: form });
    return { status: response.status, message: ((await response.json()) as { message: string }).message };
  });
  expect(second).toEqual({ status: 409, message: 'Imzolangan akt allaqachon yuklangan' });
});

test('qaytarib olish qatori (RR) — tayyor ro‘yxatda, akt tuzish va bekor qilish (qatorlar qaytadi)', async ({ page }) => {
  await staffLogin(page, '900000005', /\/warehouse$/);
  await page.goto('/warehouse/wholesaler-handover');
  const ready = page.getByTestId('wholesaler-ready');
  await expect(ready).toContainText('Simsiz quloqchinlar');
  await expect(ready).toContainText('Qaytarib olish — optovik so‘rovi');
  // Tayyor ro'yxatda qisqa: so'rov va olib ketish kuni; akt kartasida — backend izohi to'liq.
  await expect(ready).toContainText(/So‘rov RR-000003 · olib ketish \d{2}\.\d{2}\.\d{4}/);
  await expect(page.getByTestId('wholesaler-takeback-requests')).toContainText('Hozir: 5 dona');

  await page.getByTestId('wholesaler-create').click();
  const create = page.getByTestId('wholesaler-create-dialog');
  await expect(create).toContainText('RR-000003 · qaytarib olish so‘rovi, brak emas');
  const created = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/warehouse/wholesaler-returns/acts'));
  await create.getByRole('button', { name: 'Akt yaratish va chop etish' }).click();
  expect((await created).postDataJSON()).toEqual({ wholesalerId: '7', lineIds: ['RR-000003'] });
  await expect(page.getByTestId('wholesaler-act-print')).toContainText('Topshirish akti OT-000002');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('wholesaler-ready')).toHaveCount(0);
  const second = page.getByTestId('wholesaler-act').filter({ hasText: 'OT-000002' });
  await expect(second).toContainText('Qaytarib olish — optovik so‘rovi');
  await expect(second).toContainText('Qaytarib olish so‘rovi RR-000003 · sotuvdagi partiya, brak emas');

  await second.getByTestId('wholesaler-cancel-act').click();
  const dialog = page.getByTestId('wholesaler-cancel-dialog');
  await expect(dialog).toContainText('OT-000002 aktini bekor qilish');
  await expect(dialog).toContainText('Topshirilgan aktni bekor qilib bo‘lmaydi');
  await page.getByTestId('wholesaler-cancel-reason').fill('Vakil kelmadi, akt qayta tuziladi');
  const cancel = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/warehouse/wholesaler-returns/acts/OT-000002/cancel'));
  await dialog.getByRole('button', { name: 'Bekor qilish' }).click();
  expect((await cancel).postDataJSON()).toEqual({ reason: 'Vakil kelmadi, akt qayta tuziladi' });
  await expect(toast(page)).toContainText('OT-000002 bekor qilindi');
  await expect(page.getByTestId('wholesaler-act')).toHaveCount(1);
  await expect(page.getByTestId('wholesaler-ready')).toContainText('RR-000003');
  // Bekor qilingan akt PDF i — 404 (backend kabi).
  const pdf = await api(page, 'GET', '/api/v1/warehouse/wholesaler-returns/acts/OT-000002/pdf');
  expect([pdf.status, pdf.message]).toEqual([404, 'Akt topilmadi']);
});

test('xato holatlari: skanerlash paytida akt bekor qilindi — 409 xabari; boshqa qator — 409; ID noto‘g‘ri — 400', async ({ page }) => {
  await staffLogin(page, '900000005', /\/warehouse$/);
  await page.goto('/warehouse/wholesaler-handover');
  await page.getByTestId('wholesaler-start').click();
  for (const code of ['4780012345707', '4780012345707', '4780012345684', '4780012345691']) await scan(page, code);
  await page.getByTestId('wholesaler-rep').fill('Anvar Qodirov');
  // Boshqa joyda (admin) akt bekor qilindi.
  expect((await api(page, 'POST', '/api/v1/warehouse/wholesaler-returns/acts/1/cancel', {})).status).toBe(200);
  await page.getByTestId('wholesaler-finish').click();
  const dialog = page.getByTestId('wholesaler-finish-dialog');
  await dialog.getByText('Ikki nusxa imzolandi').click();
  await dialog.getByRole('button', { name: 'Topshirildi' }).click();
  await expect(toast(page)).toContainText('Akt bekor qilingan');

  const taken = await api(page, 'POST', '/api/v1/warehouse/wholesaler-returns/acts', { wholesalerId: '7', lineIds: ['RR-3'] });
  expect(taken.status).toBe(201);
  const twice = await api(page, 'POST', '/api/v1/warehouse/wholesaler-returns/acts', { wholesalerId: '7', lineIds: ['RR-000003'] });
  expect([twice.status, twice.message]).toEqual([409, 'Qator allaqachon OT-000002 aktida: RR-000003']);
  const badId = await api(page, 'POST', '/api/v1/warehouse/wholesaler-returns/acts', { wholesalerId: '7', lineIds: ['XYZ-1'] });
  expect([badId.status, badId.message]).toEqual([400, 'Qator ID si noto‘g‘ri: XYZ-1']);
  const extra = await api(page, 'POST', '/api/v1/warehouse/wholesaler-returns/acts', { wholesalerId: '7', lineIds: ['RCV-98'], foo: 1 });
  expect([extra.status, extra.message]).toEqual([400, ['property foo should not exist']]);
});

test('mezon (rollar): admin — «Qoldiq» dan sahifaga, akt ko‘rinadi, skan va topshirish yo‘q (backend 403), bekor qilish bor', async ({ page }) => {
  await staffLogin(page, '900000007', /\/admin/);
  await page.goto('/admin/inventory');
  await page.getByTestId('admin-inventory-to-wholesaler').click();
  await expect(page).toHaveURL(/\/admin\/inventory\/wholesaler-returns$/);
  const act = page.getByTestId('wholesaler-act');
  await expect(act).toContainText('OT-000001 · Namuna Savdo MChJ');
  await expect(act).toContainText('Vakilga topshirish omborda — omborchi har tovarni skanerlaydi.');
  await expect(page.getByTestId('wholesaler-start')).toHaveCount(0);
  await expect(page.getByTestId('wholesaler-scan')).toHaveCount(0);
  await expect(page.getByTestId('wholesaler-admin-note')).toContainText('Vakilga topshirish — omborda');
  await expect(act.getByTestId('wholesaler-cancel-act')).toBeVisible();
  const handover = await api(page, 'POST', '/api/v1/warehouse/wholesaler-returns/acts/OT-000001/handover', { representative: 'Test', scans: [{ barcode: '4780012345707', quantity: 2 }] });
  expect([handover.status, handover.message]).toEqual([403, 'Bu amal uchun ruxsat yetarli emas']);
  // Admin «Qoldiq» jadvalida «Brak» ustuni.
  await page.goto('/admin/inventory');
  await expect(page.getByRole('columnheader', { name: 'Brak' })).toBeVisible();
});

test('optovik kabineti: aktlar ro‘yxati va jurnalda yangi tur «Optovikka topshirildi»', async ({ page, context }) => {
  await context.addCookies([{ name: 'mockReturnActs', value: 'handed', url: test.info().project.use.baseURL }]);
  await smsLogin(page);
  await page.goto('/wholesaler/stock');
  const row = page.getByTestId('stock-move-row').filter({ hasText: 'OT-000002' });
  await expect(row).toContainText('Optovikka topshirildi');
  await expect(row).toContainText('vakilingizga berildi');
  await expect(row).not.toContainText('Hisobdan chiqdi');
  await row.click();
  const dialog = page.getByTestId('stock-source-dialog');
  await expect(dialog).toContainText('optovikka topshirish akti OT-000002');
  await expect(dialog).toContainText('vakilingiz akt bilan oldi');
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Optovikka topshirish aktini ochish' }).click();
  expect((await download).suggestedFilename()).toBe('optovikka-topshirish-akti_OT-000002.pdf');
});

test('TC2: optovik kabinetida topshirilgan akt PDF ochildi (application/pdf, bo‘sh emas)', async ({ page, context }) => {
  await context.addCookies([{ name: 'mockReturnActs', value: 'handed', url: test.info().project.use.baseURL }]);
  await smsLogin(page);
  await page.goto('/wholesaler/returns?tab=PICKED_UP');
  const act = page.getByTestId('returns-act-OT-000002');
  await expect(act).toContainText('qaytarib olish 5');
  const response = page.waitForResponse((item) => item.url().endsWith('/wholesaler/stock/acts/OT-000002.pdf'));
  const download = page.waitForEvent('download');
  await act.getByRole('button', { name: 'OT-000002 — PDF' }).click();
  const pdf = await response;
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()['content-type']).toContain('application/pdf');
  const body = await pdf.body();
  expect(body.length).toBeGreaterThan(100);
  expect(body.subarray(0, 4).toString()).toBe('%PDF');
  expect((await download).suggestedFilename()).toBe('optovikka-topshirish-akti_OT-000002.pdf');
});

test('ro‘yxat chegarada qisqartirilgan (`truncated`) — ogohlantirish', async ({ page }) => {
  // Chegaradan oshish (optovikda 200 qator, jami 2000, aktlar 100) mockda yo'q — backend bayrog'i bilan javob.
  const line = {
    id: 'RCV-98', source: 'INBOUND', productName: 'Bolalar termos shishasi', sku: 'SKU-504', barcode: '4780012345707', lot: 'P-0098', basis: 'P-0098',
    basisAt: '2026-12-05T06:00:00.000Z', orderId: null, note: null, quantity: 2, pickupDate: null, variantId: '50401',
  };
  await page.route('**/api/v1/warehouse/wholesaler-returns', (route) => route.fulfill({
    json: { statusCode: 200, message: 'OK', data: { ready: [{ wholesalerId: '7', wholesalerName: 'Namuna Savdo MChJ', lines: [line] }], acts: [], upcoming: [], sortingReturns: 0, handed: [], truncated: true } },
  }));
  await staffLogin(page, '900000005', /\/warehouse$/);
  await page.goto('/warehouse/wholesaler-handover');
  await expect(page.getByTestId('wholesaler-truncated')).toContainText('Ro‘yxat to‘liq ko‘rsatilmadi');
  await expect(page.getByTestId('wholesaler-ready')).toContainText('Bolalar termos shishasi');
});
