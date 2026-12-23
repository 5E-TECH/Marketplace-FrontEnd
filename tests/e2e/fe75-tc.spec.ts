import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { mockInventoryCounts } from '../../src/mocks/handlers/inventoryCounts';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';
import { mainNav, pageTitle } from './support/shell';

/**
 * FE-75 (ombor-inventarizatsiya №218, hujjat-inventarizatsiya №286; TZ 6.6 OMB-7): «Qoldiq → Inventarizatsiya» (omborchi)
 * — oylik to‘liq va kunlik tanlab sanash, skan bilan sanash, natija; admin «Qoldiq → Inventarizatsiya» — farqni tasdiqlash.
 * Taxta chizilmagan (DZ-18, DZ-26) — UI «Qoldiq» / «Muddat» va «Qabul» uslubida. Backendda API yo‘q (BE-97) — mock
 * taklif bo‘yicha (docs/api-taklif/fe-75-inventarizatsiya.md); tasdiq yo‘li yo‘q bo‘lsa — real BE-16 `adjust` bilan.
 * TC1 — skan bilan sanash; TC2 — farq > 0,5% qizil; TC3 — tasdiq → qoldiq yangilandi; TC4 — farq qatori va tuzatish
 * taklifi; mezon — OMB-7 chegarasi (aniq 0,5% oshmagan); rollar; 360 px; server yo‘li yo‘q (404) holati.
 * Namuna (mock): INV-000014 — bugungi tanlab sanash (quloqchin, tarozi, choynak), INV-000013 — kechagi, tarozi 49 → 48 (2%).
 */
const HEADPHONES = '4780012345677';
const SCALE = '4780012345684';
const THERMOS = '4780012345707';
const UNKNOWN = '4600000017822';

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  await installMockApi(context);
});

async function login(page: Page, phone: string, home: RegExp) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(home);
}

/** Boshqa rol bilan kirish uchun — sessiyani tozalash (cookie va saqlangan token). */
async function signOut(page: Page) {
  await page.context().clearCookies();
  await page.evaluate(() => { sessionStorage.clear(); localStorage.clear(); });
}

const worker = (page: Page) => login(page, '900000005', /\/warehouse/);
const admin = (page: Page) => login(page, '900000007', /\/admin/);

/** Sessiya cookie'si bilan API (brauzer orqali — mock ushlaydi). */
async function api<T>(page: Page, method: string, path: string, body?: unknown) {
  return page.evaluate(async ({ method: verb, path: url, body: payload }) => {
    const response = await fetch(`/api/v1${url}`, { method: verb, headers: payload === undefined ? {} : { 'Content-Type': 'application/json' }, body: payload === undefined ? undefined : JSON.stringify(payload) });
    const json = (await response.json()) as { data: unknown; errorCode?: string; message?: unknown };
    return { status: response.status, data: json.data as T, errorCode: json.errorCode, message: json.message };
  }, { method, path, body });
}

async function scan(page: Page, code: string) {
  const field = page.getByTestId('count-scan-field');
  await field.fill(code);
  await field.press('Enter');
}

const row = (page: Page, sku: string) => page.locator(`[data-line="${sku}"]`);
const sku = (variantId: string) => db.inbound.skus.find((item) => item.variantId === variantId);
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

/** Qatorga qo‘lda son: «Sonni kiritish» → son → «Saqlash». */
async function enter(page: Page, product: string, value: number) {
  await page.getByRole('button', { name: `${product}: sonni kiritish` }).click();
  const dialog = page.getByTestId('count-manual-dialog');
  await dialog.getByLabel('Sanalgan son').fill(String(value));
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(dialog).toBeHidden();
}

/** INV-000014 ni API bilan sanash (omborchi): boshlash, har qatorga son, yakunlash. */
async function countByApi(page: Page, values: Record<string, number>) {
  expect((await api(page, 'POST', '/admin/inventory/counts/14/start')).status).toBe(200);
  for (const [variantId, counted] of Object.entries(values)) {
    expect((await api(page, 'PUT', `/admin/inventory/counts/14/lines/${variantId}`, { counted })).status).toBe(200);
  }
  return api<{ status: string; summary: { overThreshold: boolean; percent: number } }>(page, 'POST', '/admin/inventory/counts/14/finish');
}

test('TC1 skan bilan sanash: «Qoldiq → Inventarizatsiya» → boshlash → skan +1, qo‘lda son, ko‘r-ko‘rona → yakunlash', async ({ page }) => {
  await worker(page);
  await page.goto('/warehouse/stock');
  await page.getByRole('tab', { name: /Inventarizatsiya/ }).click();
  await expect(page).toHaveURL(/\/warehouse\/stock\?tab=inventory$/);
  // Yorliq soni — rejalashtirilgan va sanalayotgan vazifalar (bugungi tanlab + keyingi oyning to‘liq sanashi).
  await expect(page.getByRole('tab', { name: /Inventarizatsiya/ })).toContainText('2');
  await expect(page.getByTestId('inventory-rules')).toContainText('Oyiga 1 marta');
  await expect(page.getByTestId('inventory-rules')).toContainText('> 0,5%');
  const task = page.locator('[data-count="INV-000014"]');
  await expect(task).toContainText('Rejalashtirilgan');
  await expect(task).toContainText('0 / 3');
  await task.getByTestId('count-action').click();

  await expect(page).toHaveURL(/\/warehouse\/stock\/inventory\/14$/);
  await expect(pageTitle(page)).toHaveText('INV-000014');
  await expect(mainNav(page).getByRole('link', { name: 'Qoldiq' })).toHaveAttribute('aria-current', 'page');
  await page.getByTestId('count-start').click();
  await expect(page.getByTestId('warehouse-count')).toHaveAttribute('data-status', 'COUNTING');
  await expect(page.getByTestId('count-header')).toContainText('Sanalmoqda');

  // Ko‘r-ko‘rona: tizimdagi son na ekranda, na API javobida.
  await expect(page.getByTestId('count-lines-card')).not.toContainText('Tizimda');
  const blind = await api<{ lines: { expected: number | null }[] }>(page, 'GET', '/admin/inventory/counts/14');
  expect(blind.data.lines.every((line) => line.expected === null)).toBe(true);

  // Skan — +1: uch marta quloqchin.
  for (let index = 0; index < 3; index += 1) await scan(page, HEADPHONES);
  await expect(page.getByTestId('count-scan-done')).toContainText('Simsiz quloqchinlar — 3 dona sanaldi');
  await expect(row(page, 'SKU-501')).toContainText('3');
  await expect(page.getByTestId('count-progress')).toContainText('1 / 3 ta tovar');
  // Noma'lum kod va vazifada yo‘q tovar — ogohlantirish, son o‘zgarmaydi.
  await scan(page, UNKNOWN);
  await expect(page.getByTestId('count-scan-problem')).toContainText(`Kod topilmadi: ${UNKNOWN}`);
  await scan(page, THERMOS);
  await expect(page.getByTestId('count-scan-problem')).toContainText('Bolalar termos shishasi bu sanashda yo‘q');
  // SKU kodi bilan ham sanaladi.
  await scan(page, 'SKU-502');
  await expect(page.getByTestId('count-scan-done')).toContainText('Oshxona tarozisi — 1 dona sanaldi');
  await expect(page.getByTestId('count-finish')).toBeDisabled();
  await expect(page.getByTestId('count-finish-hint')).toContainText('1 ta tovar hali sanalmagan');

  // Qo‘lda son skanlarni almashtiradi (quti); oxirgisi — choynak.
  await enter(page, 'Simsiz quloqchinlar', 128);
  await enter(page, 'Oshxona tarozisi', 49);
  await enter(page, 'Elektr choynak', 28);
  await expect(page.getByTestId('count-progress')).toContainText('3 / 3 ta tovar');
  const counted = mockInventoryCounts().find((item) => item.id === '14');
  expect(counted?.lines.map((line) => [line.variantId, line.counted, line.expected])).toEqual([['50101', 128, 128], ['50201', 49, 49], ['50301', 28, 28]]);

  await page.getByTestId('count-finish').click();
  await page.getByTestId('count-finish-dialog').getByRole('button', { name: 'Yakunlash' }).click();
  await expect(page.getByTestId('warehouse-count')).toHaveAttribute('data-status', 'COMPLETED');
  await expect(page.getByTestId('count-equal')).toContainText('Farq yo‘q — qoldiq o‘zgarmadi');
  await expect(page.getByTestId('count-kpis').locator('[data-kpi="percent"]')).toContainText('0%');
  expect(sku('50101')?.onHand).toBe(128);
});

test('TC2 farq > 0,5% — qizil: holat, KPI, ogohlantirish va qator (omborchi va admin)', async ({ page }) => {
  await worker(page);
  await page.goto('/warehouse/stock?tab=inventory');
  const task = page.locator('[data-count="INV-000013"]');
  await expect(task).toContainText('Farq > 0,5%');
  await expect(task).toContainText('2%');
  await expect(page.locator('[data-kpi="over"]')).toContainText('1');
  await expect(page.locator('[data-kpi="over"] [data-tone="danger"]')).toBeVisible();
  await expect(page.getByTestId('inventory-over')).toContainText('INV-000013: farq 2% — chegara 0,5% dan oshdi');

  await task.click();
  await expect(page).toHaveURL(/\/warehouse\/stock\/inventory\/13$/);
  await expect(page.getByTestId('count-over')).toContainText('Farq 2% — chegara 0,5% dan oshdi');
  const over = row(page, 'SKU-502');
  await expect(over).toHaveAttribute('data-over', 'true');
  await expect(over).toContainText('2,04%');
  // Qizil — xavf rangi (OMB-7 «ogohlantirish»), chegaradan oshmagan qator oddiy.
  const red = await over.locator('[data-over]').evaluate((node) => getComputedStyle(node).color);
  const danger = await page.evaluate(() => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--color-danger)';
    document.body.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  });
  expect(red).toBe(danger);
  await page.getByRole('tab', { name: /Hammasi/ }).click();
  await expect(row(page, 'SKU-504')).not.toHaveAttribute('data-over', 'true');
  await expect(row(page, 'SKU-504')).toContainText('0%');

  // Admin: xato ogohlantirishi va qator holati.
  await signOut(page);
  await admin(page);
  await page.goto('/admin/inventory?tab=counts');
  await expect(page.getByTestId('counts-over-alert')).toContainText('1 ta inventarizatsiyada farq 0,5% dan oshdi — tasdiqlash kerak');
  await expect(page.locator('[data-count="INV-000013"]')).toContainText('Farq > 0,5%');
});

test('TC3 «Farqni tasdiqlash» → qoldiq yangilandi (API, «Qoldiq» va harakatlar jurnali)', async ({ page }) => {
  await admin(page);
  await page.goto('/admin/inventory');
  await page.getByRole('tab', { name: 'Inventarizatsiya' }).click();
  await expect(page).toHaveURL(/tab=counts/);
  await page.locator('[data-count="INV-000013"]').click();
  await expect(page).toHaveURL(/\/admin\/inventory\/counts\/13$/);
  await expect(pageTitle(page)).toHaveText('INV-000013');
  await expect(mainNav(page).getByRole('link', { name: 'Qoldiq' })).toHaveAttribute('aria-current', 'page');

  await page.getByTestId('count-approve').click();
  const dialog = page.getByTestId('count-approve-dialog');
  await expect(dialog.getByTestId('approve-corrections')).toContainText('Oshxona tarozisi · A-01-3');
  await expect(dialog.getByTestId('approve-corrections')).toContainText('49 → 48 (−1)');
  await expect(dialog).toContainText('Farq 2% — chegara 0,5% dan oshdi');
  // Izoh majburiy.
  await dialog.getByRole('button', { name: 'Tasdiqlash va qoldiqni yangilash' }).click();
  await expect(dialog).toContainText('Kamida 3 ta belgi yozing');
  expect(sku('50201')?.onHand).toBe(49);
  await dialog.getByLabel('Izoh').fill('Qayta sanaldi — bitta tarozi singan, hisobdan chiqarildi');
  await dialog.getByRole('button', { name: 'Tasdiqlash va qoldiqni yangilash' }).click();
  await expect(page.getByText('Qoldiq yangilandi', { exact: true })).toBeVisible();
  await expect(page.getByTestId('admin-count')).toHaveAttribute('data-status', 'COMPLETED');
  await expect(page.getByTestId('count-approved')).toContainText('Nodira Karimova');
  await expect(row(page, 'SKU-502')).toContainText('Tuzatildi');

  // Qoldiq: mock ombor, API va harakat (ADJUST, INVENTORY_COUNT #13).
  expect(sku('50201')?.onHand).toBe(48);
  const movement = db.inbound.movements.find((item) => item.referenceType === 'INVENTORY_COUNT' && item.referenceId === '13');
  expect(movement).toMatchObject({ variantId: '50201', type: 'ADJUST', quantity: -1, onHandAfter: 48 });
  expect(movement?.reason).toContain('Inventarizatsiya INV-000013: sanaldi 48, tizimda 49');
  const stock = await api<{ items: { variantId: string; onHand: number }[] }>(page, 'GET', '/admin/inventory/stock?page=1&limit=100');
  expect(stock.data.items.find((item) => item.variantId === '50201')?.onHand).toBe(48);
  // Takror tasdiq — 409, qoldiq ikkinchi marta o‘zgarmaydi.
  const again = await api(page, 'POST', '/admin/inventory/counts/13/approve', { comment: 'takror' });
  expect(again.status).toBe(409);
  expect(sku('50201')?.onHand).toBe(48);
});

test('TC3: tasdiq yo‘li serverda yo‘q (404) — qoldiq real `adjust` bilan tuzatiladi, takror bosish ikki marta yozmaydi', async ({ page }) => {
  await admin(page);
  let approveCalls = 0;
  await page.route('**/api/v1/admin/inventory/counts/13/approve', async (route) => {
    approveCalls += 1;
    await route.fulfill({ status: 404, json: { statusCode: 404, message: 'Cannot POST /api/v1/admin/inventory/counts/13/approve', error: 'Not Found' } });
  });
  const adjusts: unknown[] = [];
  page.on('request', (request) => { if (request.url().endsWith('/admin/inventory/adjust')) adjusts.push(request.postDataJSON()); });
  await page.goto('/admin/inventory/counts/13');
  await page.getByTestId('count-approve').click();
  const dialog = page.getByTestId('count-approve-dialog');
  await dialog.getByLabel('Izoh').fill('Qayta sanaldi');
  await dialog.getByRole('button', { name: 'Tasdiqlash va qoldiqni yangilash' }).click();
  await expect(page.getByTestId('count-adjusted')).toContainText('Qoldiq tuzatildi (1 ta tovar). Vazifa holatini server hali saqlamaydi');
  await expect(row(page, 'SKU-502')).toContainText('Tuzatildi');
  await expect(page.getByTestId('count-approve')).toHaveCount(0);
  expect(approveCalls).toBe(1);
  expect(adjusts).toEqual([{ variantId: '50201', delta: -1, reason: 'Inventarizatsiya INV-000013: sanaldi 48, tizimda 49 — Qayta sanaldi', idempotencyKey: 'inventory-count:13:50201' }]);
  expect(sku('50201')?.onHand).toBe(48);
  // Xuddi shu kalit bilan qayta (sahifa yangilanib, yana bosilsa) — saqlangan javob, qoldiq 48 da qoladi.
  const replay = await api<{ operation: string; onHand: number }>(page, 'POST', '/admin/inventory/adjust', adjusts[0]);
  expect(replay).toMatchObject({ status: 201, data: { operation: 'ADJUST', onHand: 48 } });
  expect(sku('50201')?.onHand).toBe(48);
});

test('TC4 sanalgan son qoldiqdan farq qildi → farq qatori va tuzatish taklifi (optovik bo‘yicha)', async ({ page }) => {
  await worker(page);
  await page.goto('/warehouse/stock/inventory/14');
  await page.getByTestId('count-start').click();
  await enter(page, 'Simsiz quloqchinlar', 128);
  await enter(page, 'Oshxona tarozisi', 47);
  await enter(page, 'Elektr choynak', 28);
  await page.getByTestId('count-finish').click();
  await page.getByTestId('count-finish-dialog').getByRole('button', { name: 'Yakunlash' }).click();
  await expect(page.getByText('1 ta tovarda farq bor — admin tasdig‘iga yuborildi.')).toBeVisible();
  await expect(page.getByTestId('warehouse-count')).toHaveAttribute('data-status', 'REVIEW');

  // «Farqi bor» — sukut: faqat farq qatori, optovik guruhi bilan.
  await expect(page.getByRole('tab', { name: /Farqi bor/ })).toHaveAttribute('aria-selected', 'true');
  const lines = page.getByTestId('count-lines');
  await expect(lines.locator('tr[data-line]')).toHaveCount(1);
  await expect(lines.locator('tr[data-group]')).toContainText('Namuna Savdo MChJ · 1 ta tovar · farq −2');
  const diff = row(page, 'SKU-502');
  await expect(diff).toContainText('Oshxona tarozisi');
  await expect(diff.locator('td').nth(2)).toHaveText('49');
  await expect(diff.locator('td').nth(3)).toHaveText('47');
  await expect(diff.locator('td').nth(4)).toHaveText('−2');
  await expect(diff.getByTestId('correction')).toContainText('49 → 47 (−2)');
  await expect(diff.getByTestId('correction')).toContainText('Tuzatish taklifi');
  await expect(page.getByTestId('count-kpis').locator('[data-kpi="difference"]')).toContainText('−2');
  // Qoldiq hali o‘zgarmagan — faqat admin tasdig‘idan keyin.
  expect(sku('50201')?.onHand).toBe(49);
  await page.getByRole('tab', { name: /Hammasi/ }).click();
  await expect(lines.locator('tr[data-line]')).toHaveCount(3);

  // Natija hujjati (№286) — server PDF i yuklanadi.
  const download = page.waitForEvent('download');
  await page.getByTestId('count-pdf').click();
  expect((await download).suggestedFilename()).toBe('inventarizatsiya-INV-000014.pdf');

  // Admin ham xuddi shu taklifni ko‘radi.
  await signOut(page);
  await admin(page);
  await page.goto('/admin/inventory/counts/14');
  await expect(row(page, 'SKU-502').getByTestId('correction')).toContainText('49 → 47 (−2)');
});

test('Mezon OMB-7: aniq 0,5% — oshmagan (qizil emas); 0,503% — qator qizil, vazifa foizi chegarada bo‘lmasa holat «Tasdiq kutilmoqda»', async ({ page }) => {
  await worker(page);
  const quloqchin = sku('50101');
  if (!quloqchin) throw new Error('Mock SKU 50101 yo‘q');
  quloqchin.onHand = 200;
  const exact = await countByApi(page, { 50101: 199, 50201: 49, 50301: 28 });
  expect(exact.data.status).toBe('REVIEW');
  expect(exact.data.summary.overThreshold).toBe(false);
  await page.goto('/warehouse/stock/inventory/14');
  await expect(page.getByTestId('count-header')).toContainText('Tasdiq kutilmoqda');
  await expect(page.getByTestId('count-review')).toBeVisible();
  await expect(row(page, 'SKU-501')).not.toHaveAttribute('data-over', 'true');
  await expect(row(page, 'SKU-501')).toContainText('0,5%');
  await expect(row(page, 'SKU-501').locator('[data-over]')).toHaveCount(0);
});

test('Mezon OMB-7: 199 dan 1 (0,503%) — qator qizil, «0,5%» deb yaxlitlanmaydi', async ({ page }) => {
  await worker(page);
  const quloqchin = sku('50101');
  if (!quloqchin) throw new Error('Mock SKU 50101 yo‘q');
  quloqchin.onHand = 199;
  const result = await countByApi(page, { 50101: 198, 50201: 49, 50301: 28 });
  expect(result.data.summary.overThreshold).toBe(false);
  await page.goto('/warehouse/stock/inventory/14');
  await expect(page.getByTestId('count-review')).toContainText('Qizil qatorlarda tovarning o‘z farqi 0,5% dan oshgan.');
  await expect(row(page, 'SKU-501')).toHaveAttribute('data-over', 'true');
  await expect(row(page, 'SKU-501')).toContainText('0,503%');
});

test('Rollar: omborchi tasdiqlay olmaydi, admin sanay olmaydi; sahifalar boshqa rolga yopiq', async ({ page }) => {
  await worker(page);
  expect(await api(page, 'POST', '/admin/inventory/counts/13/approve', { comment: 'Tasdiq' })).toMatchObject({ status: 403, message: 'Bu amal uchun ruxsat yetarli emas' });
  expect(await api(page, 'POST', '/admin/inventory/counts', { type: 'SAMPLE', plannedFor: '2099-01-01', sampleSize: 3 })).toMatchObject({ status: 403 });
  await page.goto('/admin/inventory/counts/13');
  await expect(page.getByTestId('forbidden-page')).toBeVisible();

  await signOut(page);
  await admin(page);
  expect(await api(page, 'POST', '/admin/inventory/counts/14/start')).toMatchObject({ status: 403, message: 'Bu amal uchun ruxsat yetarli emas' });
  expect(await api(page, 'POST', '/admin/inventory/counts/14/scans', { code: HEADPHONES })).toMatchObject({ status: 403 });
  await page.goto('/warehouse/stock/inventory/14');
  await expect(page.getByTestId('forbidden-page')).toBeVisible();
  // Validatsiya — NestJS shaklida.
  const bad = await api(page, 'POST', '/admin/inventory/counts/13/approve', { comment: 'ok', extra: 1 });
  expect(bad.status).toBe(400);
  expect(bad.errorCode).toBe('VALIDATION_ERROR');
});

test('Admin «Inventarizatsiya ochish» → yangi tanlab sanash omborchi ro‘yxatida chiqadi; bekor qilish', async ({ page }) => {
  await admin(page);
  await page.goto('/admin/inventory?tab=counts');
  await page.getByTestId('count-create').click();
  const dialog = page.getByTestId('count-create-dialog');
  await dialog.getByRole('radio', { name: /Kunlik tanlab sanash/ }).click();
  await dialog.getByLabel('Tovarlar soni').fill('2');
  await dialog.getByLabel('Izoh').fill('B qatoridagi tokchalar');
  await dialog.getByRole('button', { name: 'Ochish' }).click();
  await expect(page).toHaveURL(/\/admin\/inventory\/counts\/16$/);
  await expect(page.getByTestId('count-header')).toContainText('2 ta tovar');
  await expect(page.getByTestId('count-header')).toContainText('B qatoridagi tokchalar');
  await expect(page.getByTestId('admin-count-progress')).toContainText('0 / 2 ta tovar');

  await signOut(page);
  await worker(page);
  await page.goto('/warehouse/stock?tab=inventory');
  await expect(page.locator('[data-count="INV-000016"]')).toContainText('admin ochgan');

  await signOut(page);
  await admin(page);
  await page.goto('/admin/inventory/counts/16');
  await page.getByTestId('count-cancel').click();
  const cancel = page.getByTestId('count-cancel-dialog');
  await cancel.getByLabel('Sabab').fill('Ombor ta’mirlanmoqda');
  await cancel.getByRole('button', { name: 'Bekor qilish' }).click();
  await expect(page.getByTestId('admin-count')).toHaveAttribute('data-status', 'CANCELLED');
  await expect(page.getByTestId('count-cancelled')).toContainText('Ombor ta’mirlanmoqda');
});

test('360 px: ro‘yxat, sanash va natija — gorizontal aylantirish yo‘q', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await worker(page);
  await page.goto('/warehouse/stock?tab=inventory');
  await expect(page.locator('[data-count="INV-000014"]')).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);
  await page.goto('/warehouse/stock/inventory/14');
  await page.getByTestId('count-start').click();
  await scan(page, SCALE);
  await expect(page.getByTestId('count-scan-done')).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);
  await page.goto('/warehouse/stock/inventory/13');
  await expect(page.getByTestId('count-over')).toBeVisible();
  await expect(row(page, 'SKU-502')).toContainText('2,04%');
  expect(await noHorizontalScroll(page)).toBe(true);
});

async function routeMissing(context: BrowserContext) {
  await context.addCookies([{ name: 'mockInventoryCounts', value: 'missing', url: test.info().project.use.baseURL }]);
}

test('Server inventarizatsiyani hali bermaydi (404): halol holat, boshqa yorliqlar va menyu ishlaydi', async ({ page, context }) => {
  await routeMissing(context);
  await worker(page);
  await page.goto('/warehouse/stock?tab=inventory');
  await expect(page.getByTestId('inventory-missing')).toContainText('Inventarizatsiya vazifalarini server hali bermaydi');
  await expect(page.getByRole('tab', { name: /Inventarizatsiya/ })).toContainText('—');
  await expect(page.locator('[data-kpi]')).toHaveCount(0);
  await page.getByRole('tab', { name: /Ro‘yxat/ }).click();
  await expect(page.getByTestId('stock-table')).toBeVisible();
  await page.goto('/warehouse/stock/inventory/14');
  await expect(page.getByTestId('count-missing')).toContainText('Bu inventarizatsiyani server hali bermaydi');
  await expect(mainNav(page).getByRole('link', { name: 'Qoldiq' })).toHaveAttribute('aria-current', 'page');

  await signOut(page);
  await routeMissing(context);
  await admin(page);
  await page.goto('/admin/inventory?tab=counts');
  await expect(page.getByTestId('count-missing')).toContainText('Inventarizatsiya vazifalarini server hali bermaydi');
  await page.getByRole('tab', { name: 'Qoldiq', exact: true }).click();
  await expect(page.getByTestId('count-missing')).toHaveCount(0);
});
