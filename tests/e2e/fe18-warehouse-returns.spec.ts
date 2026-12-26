import { expect, test, type Page } from '@playwright/test';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-18: «Qaytganlarni saralash» (ombor-qaytganlar). Mock (src/mocks/handlers/returns.ts): bugun Elchi ikki marta keldi —
 * QQ-0018 (L-1031 brak, L-1047 va L-1029 yaroqli; L-1081 kelmadi) va QQ-0019 (L-1044, L-1036, L-1056 — saralanmagan).
 * Qoldiq: «Simsiz quloqchinlar» (L-1044, L-1056) — 128 dona, B-02-1.
 */
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  await installMockApi(context);
});

const toast = (page: Page) => page.locator('.ant-notification-notice').last();
const scan = async (page: Page, code: string) => {
  const field = page.getByTestId('returns-scan');
  await field.fill(code);
  await field.press('Enter');
};

async function openReturns(page: Page) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill('900000005');
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/warehouse/);
  await page.goto('/warehouse/returns');
  await expect(page.getByTestId('returns-list')).toBeVisible();
}

test('TC1: yaroqli → qoldiqqa qaytdi (128 → 129), ro‘yxatda «Sotuvga yaroqli», qayta skanda — baho o‘zgarmaydi', async ({ page }) => {
  await openReturns(page);
  await scan(page, 'QR1044');
  const card = page.getByTestId('returns-sort-card');
  await expect(card).toContainText('Simsiz quloqchinlar');
  await expect(page.getByTestId('returns-save')).toBeDisabled();
  await card.getByText('Sotuvga yaroqli', { exact: true }).click();
  await expect(card).toContainText('mavjud 128 → 129 dona');
  const graded = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/warehouse/returns/1044/grade'));
  await page.getByTestId('returns-save').click();
  expect((await graded).postDataJSON()).toMatchObject({ items: [{ sellable: 1, defective: 0 }] });
  await expect(toast(page)).toContainText('L-1044 saralandi');
  await expect(toast(page)).toContainText('Sotuvga yaroqli · qoldiqqa qaytdi · B-02-1');
  await expect(card).toHaveCount(0);
  const row = page.getByTestId('returns-row').filter({ hasText: 'L-1044' });
  await expect(row).toContainText('Sotuvga yaroqli');
  await expect(row).toContainText('qoldiqqa qaytdi');
  // Qoldiq oshdi: shu mahsulotning keyingi posilkasi 129 dan boshlanadi.
  await scan(page, 'QR1056');
  await expect(page.getByTestId('returns-sort-card').getByText('Sotuvga yaroqli', { exact: true })).toBeVisible();
  await page.getByTestId('returns-sort-card').getByText('Sotuvga yaroqli', { exact: true }).click();
  await expect(page.getByTestId('returns-sort-card')).toContainText('mavjud 129 → 130 dona');
  // Saralangan posilka qayta skanerlansa — yakuniy holat, baho o'zgarmaydi.
  await scan(page, 'QR1044');
  await expect(page.getByTestId('returns-notice')).toContainText('L-1044 allaqachon saralangan');
});

test('TC2: brak → tasdiq → «Brak akti yaratildi», akt PDF chop etish oynasi; brak aktlari ro‘yxatida', async ({ page }) => {
  await openReturns(page);
  await scan(page, 'L-1036');
  const card = page.getByTestId('returns-sort-card');
  await card.getByText('Brak', { exact: true }).click();
  await card.getByPlaceholder(/Nima shikastlangan/).fill('Qopqoq singan');
  await page.getByTestId('returns-save').click();
  const confirm = page.getByTestId('defect-confirm-dialog');
  await expect(confirm).toContainText('L-1036');
  const graded = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/warehouse/returns/1036/grade'));
  await confirm.getByRole('button', { name: 'Brak deb saqlash' }).click();
  expect((await graded).postDataJSON()).toMatchObject({ items: [{ sellable: 0, defective: 1 }], comment: 'Qopqoq singan' });
  const created = page.getByTestId('defect-created-dialog');
  await expect(created).toContainText('Brak akti yaratildi');
  await expect(created).toContainText('BA-0043');
  await expect(created).toContainText('Qopqoq singan');
  const pdf = page.waitForRequest((request) => request.url().endsWith('/warehouse/returns/1036/defect-act.pdf'));
  await created.getByRole('button', { name: 'Chop etish' }).click();
  await pdf;
  await expect(page.getByTestId('defect-act-print')).toContainText('Brak akti BA-0043');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('returns-row').filter({ hasText: 'L-1036' })).toContainText('akt BA-0043');
  await expect(page.getByTestId('returns-acts')).toContainText('BA-0043');
});

test('TC3: kun oxirida saralanmaganlar — qizil ogohlantirish, ro‘yxat boshida qoladi (qat’iy sana)', async ({ page }) => {
  // 11.12.2026, 09:30 Toshkent — kecha (10.12) kelgan ikki posilka saralanmagan, bittasi bugun keldi.
  await page.clock.setFixedTime(new Date('2026-12-11T09:30:00+05:00'));
  const line = { variantId: '501', productName: 'Simsiz quloqchinlar', sku: 'SQ-501', barcode: '4780012345677', quantity: 1, wholesalerName: 'Namuna Savdo MChJ', lot: 'P-0097', lotNote: null, cell: 'B-02-1', onHand: 128 };
  const parcel = (orderId: string, arrivedAt: string, receiptId: string) => ({
    orderId, status: 'RETURNING', parcelId: null, shipmentId: `ELC${orderId}`, trackingUrl: null, updatedAt: arrivedAt, items: [line], reason: 'REFUSED',
    reasonAt: '2026-12-09T15:00:00+05:00', deliveredAt: null, arrivedAt, receiptId, qrCodeToken: `QR${orderId}`, scannedBy: 'Otabek N.', sortDeadline: null,
  });
  await page.route('**/api/v1/warehouse/returns', (route) => route.fulfill({ json: { data: [
    parcel('2001', '2026-12-10T16:05:00+05:00', 'QQ-0031'),
    parcel('2002', '2026-12-10T16:06:00+05:00', 'QQ-0031'),
    parcel('2003', '2026-12-11T09:10:00+05:00', 'QQ-0032'),
  ] } }));
  await page.route('**/api/v1/warehouse/returns/graded**', (route) => route.fulfill({ json: { data: { items: [] } } }));
  await page.route('**/api/v1/warehouse/return-receipts**', (route) => route.fulfill({ status: 404, json: { message: 'Not Found' } }));
  await page.route('**/api/v1/warehouse/defect-acts', (route) => route.fulfill({ json: { data: { items: [] } } }));
  await openReturns(page);
  const overdue = page.getByTestId('returns-overdue');
  await expect(overdue).toContainText('Kun oxiri o‘tdi — 2 posilka saralanmagan');
  await expect(overdue).toContainText('Posilkalar ertaga ham ro‘yxat boshida turadi.');
  const rows = page.getByTestId('returns-row');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText('L-2001');
  await expect(rows.nth(0)).toContainText('Kun oxiri o‘tdi');
  await expect(rows.nth(1)).toContainText('L-2002');
  await expect(rows.nth(2)).toContainText('L-2003');
  await expect(rows.nth(2)).toContainText('Saralanmagan');
  // Saralanmagan posilka ro'yxatdan tushmaydi — «Saralanmagan» tabida ham bor.
  await expect(page.getByRole('tab', { name: /Saralanmagan/ })).toHaveAttribute('aria-selected', 'true');
});

test('qabul rejimi: kuryer hujjatida 2 → L-1081 skan → «Yetishmaydi», kuryer izohi majburiy; ro‘yxatda yo‘q kod — qabul qilinmaydi', async ({ page }) => {
  await openReturns(page);
  await page.getByTestId('receipt-start').click();
  const start = page.getByTestId('receipt-start-dialog');
  await start.getByTestId('receipt-start-count').fill('2000');
  await expect(start).toContainText('1 dan 1000 gacha butun son kiriting');
  await expect(start.getByRole('button', { name: 'Qabulni boshlash' })).toBeDisabled();
  await start.getByTestId('receipt-start-count').fill('2');
  await start.getByTestId('receipt-start-list').fill('ER-2210');
  const [create] = await Promise.all([
    page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/warehouse/return-receipts')),
    start.getByRole('button', { name: 'Qabulni boshlash' }).click(),
  ]);
  expect(create.postDataJSON()).toEqual({ elchiListNo: 'ER-2210', expectedCount: 2 });
  const receiving = page.getByTestId('returns-receiving');
  await expect(receiving).toContainText('Elchi’dan qabul · QQ-0020');
  await expect(receiving).toContainText('ER-2210');
  await expect(receiving.getByRole('button', { name: 'Bekor qilish' })).toBeVisible();
  await scan(page, 'QR9999');
  await expect(page.getByTestId('returns-notice')).toContainText('QR9999 Elchi ro‘yxatida yo‘q — qabul qilinmadi');
  // Dizayn: ro'yxatda yo'q posilka — shu ogohlantirishdan adminga xabar.
  const [alert] = await Promise.all([
    page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/warehouse/returns/alerts')),
    page.getByTestId('returns-notice').getByRole('button', { name: 'Adminga xabar berish' }).click(),
  ]);
  expect(alert.postDataJSON()).toEqual({ code: 'QR9999' });
  await expect(toast(page)).toContainText('Adminga xabar yuborildi');
  await scan(page, 'QR1081');
  await expect(page.getByTestId('returns-notice')).toContainText('L-1081 qabul qilindi');
  await expect(page.getByTestId('receipt-scanned')).toHaveText('1');
  await expect(receiving).toContainText('1 ta kutilmoqda');
  // Backend: qabul qilingan posilkasi bor akt bekor qilinmaydi — tugma yo'q.
  await expect(receiving.getByRole('button', { name: 'Bekor qilish' })).toHaveCount(0);
  await scan(page, 'QR1081');
  await expect(page.getByTestId('returns-notice')).toContainText('L-1081 allaqachon skanerlangan');
  await page.getByTestId('receipt-finish').click();
  const finish = page.getByTestId('receipt-finish-dialog');
  await expect(finish).toContainText('Kuryer ro‘yxatidagi 2 tadan 1 tasi kelmadi');
  await finish.getByText('Kuryer bilan sanadik — akt imzolanadi').click();
  const submit = finish.getByRole('button', { name: /Yetishmaydi deb yakunlash/ });
  await expect(submit).toBeDisabled();
  await finish.getByLabel('Kuryer izohi').fill('Bitta posilka Elchi omborida qoldi');
  const [done] = await Promise.all([
    page.waitForRequest((r) => r.method() === 'POST' && /\/warehouse\/return-receipts\/QQ-0020\/finish$/.test(r.url())),
    submit.click(),
  ]);
  expect(done.postDataJSON()).toEqual({ note: 'Bitta posilka Elchi omborida qoldi' });
  await expect(receiving).toHaveCount(0);
  await expect(page.getByTestId('receipt-print')).toBeVisible();
  await page.keyboard.press('Escape');
  const visits = page.getByTestId('returns-receipts');
  await expect(visits).toContainText('QQ-0020 · kuryer keldi');
  await expect(visits).toContainText('Elchi ro‘yxatida 2 · qabul qilindi 1 · 1 ta kelmadi');
  await expect(visits).toContainText('QQ-0020: kuryer ro‘yxatidagi 1 ta posilka kelmadi');
  await expect(visits).toContainText('Kuryer izohi: Bitta posilka Elchi omborida qoldi');
  await expect(page.getByTestId('returns-row').filter({ hasText: 'L-1081' })).toContainText('Saralanmagan');
});

test('qabul rejimi: kuryer hujjatisiz (bo‘sh oyna) → skanerlanganlar bilan to‘liq yakunlanadi; skansiz akt bekor qilinadi', async ({ page }) => {
  await openReturns(page);
  await page.getByTestId('receipt-start').click();
  const [create] = await Promise.all([
    page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/warehouse/return-receipts')),
    page.getByTestId('receipt-start-dialog').getByRole('button', { name: 'Qabulni boshlash' }).click(),
  ]);
  expect(create.postDataJSON()).toEqual({});
  const receiving = page.getByTestId('returns-receiving');
  await expect(receiving).toContainText('son kiritilmagan');
  // Skansiz akt — bekor qilinadi, «Elchi’dan qabul» yana chiqadi.
  await receiving.getByRole('button', { name: 'Bekor qilish' }).click();
  await expect(receiving).toHaveCount(0);
  await page.getByTestId('receipt-start').click();
  await page.getByTestId('receipt-start-dialog').getByRole('button', { name: 'Qabulni boshlash' }).click();
  await expect(receiving).toContainText('Elchi’dan qabul · QQ-0021');
  await scan(page, 'QR1081');
  await expect(page.getByTestId('receipt-scanned')).toHaveText('1');
  await page.getByTestId('receipt-finish').click();
  const finish = page.getByTestId('receipt-finish-dialog');
  await expect(finish).toContainText('QQ-0021 · to‘liq: 1 / 1');
  await finish.getByText('Kuryer bilan sanadik — akt imzolanadi').click();
  await finish.getByRole('button', { name: /Yakunlash va chop etish/ }).click();
  await expect(receiving).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('returns-receipts')).toContainText('QQ-0021 · kuryer keldi');
});

/** Ikkinchi qurilma: shu sessiya tokeni bilan akt ochadi (backend bir nechta ochiq aktga ruxsat beradi). */
const openOnOtherDevice = (page: Page) => page.evaluate(async () => {
  const token = sessionStorage.getItem('elchi_access_token') ?? '';
  const response = await fetch('/api/v1/warehouse/return-receipts', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: '{}' });
  return ((await response.json()) as { data: { id: string } }).data.id;
});

test('ikki qurilma: oyna ochiq turganda boshqa qurilma akt ochsa — yangisi yaratilmaydi; ikki ochiq akt — ogohlantirish, akt sakramaydi', async ({ page }) => {
  await openReturns(page);
  await page.getByTestId('receipt-start').click();
  const dialog = page.getByTestId('receipt-start-dialog');
  await expect(dialog).toBeVisible();
  expect(await openOnOtherDevice(page)).toBe('QQ-0020');
  let created = 0;
  page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/warehouse/return-receipts')) created += 1; });
  await dialog.getByRole('button', { name: 'Qabulni boshlash' }).click();
  await expect(toast(page)).toContainText('QQ-0020 allaqachon ochiq');
  const receiving = page.getByTestId('returns-receiving');
  await expect(receiving).toContainText('Elchi’dan qabul · QQ-0020');
  expect(created).toBe(0);

  // Shu qurilma QQ-0020 ga skanerlaydi; keyin boshqa qurilma yana akt ochadi — yangilanishda QQ-0020 qoladi.
  await scan(page, 'QR1081');
  await expect(page.getByTestId('receipt-scanned')).toHaveText('1');
  expect(await openOnOtherDevice(page)).toBe('QQ-0021');
  await page.getByRole('button', { name: 'Yangilash' }).click();
  const other = page.getByTestId('receipt-other-open');
  await expect(other).toContainText('Yana ochiq qabul akti bor: QQ-0021');
  await expect(receiving).toContainText('Elchi’dan qabul · QQ-0020');
  // Bittasiga o'tish — qo'lda.
  await other.getByRole('button', { name: 'QQ-0021 ga o‘tish' }).click();
  await expect(receiving).toContainText('Elchi’dan qabul · QQ-0021');
  await expect(page.getByTestId('receipt-other-open')).toContainText('QQ-0020');
});

test('noma’lum kod: «qaytganlar ro‘yxatida yo‘q» — adminga xabar; taklif endpointlari 404 bo‘lsa ham sahifa ishlaydi', async ({ page }) => {
  await page.route('**/api/v1/warehouse/returns/graded**', (route) => route.fulfill({ status: 404, json: { message: 'Not Found' } }));
  await page.route('**/api/v1/warehouse/return-receipts**', (route) => route.fulfill({ status: 404, json: { message: 'Not Found' } }));
  await page.route('**/api/v1/warehouse/defect-acts', (route) => route.fulfill({ status: 404, json: { message: 'Not Found' } }));
  await openReturns(page);
  await expect(page.getByTestId('returns-receipts')).toHaveCount(0);
  // Saralanganlar ro'yxati yo'q — faqat BE-17 dagi omborga kelgan 3 posilka (L-1081 hali Elchi'da).
  await expect(page.getByTestId('returns-row')).toHaveCount(3);
  await scan(page, 'XYZ123');
  const notice = page.getByTestId('returns-notice');
  await expect(notice).toContainText('XYZ123 qaytganlar ro‘yxatida yo‘q — qabul qilinmadi');
  await notice.getByRole('button', { name: 'Adminga xabar berish' }).click();
  await expect(toast(page)).toContainText('Adminga xabar yuborildi');
});
