import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { configureMockTelephony, deleteMockOperatorPhone, mockOperatorPhone } from '../../src/mocks/telephony';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-105 «Admin: operatorga telefon biriktirish va «Softfon hisobi» ni haqiqiy API ga ulash» — kartadagi TC1–TC3 va qabul
 * mezonlari: admin operatorga telefon biriktiradi va olib tashlaydi (`PUT|DELETE /admin/operators/{id}/phone`), panel
 * faqat backendda bor yo'llarni chaqiradi. TC1 ikki brauzerda: admin va operator (Dilnoza R., U-0003) — mock baza umumiy.
 */
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  // Ikki brauzer, ikki kirish va sahifani qayta yuklash — odatdagi 30 s yetmaydi.
  test.setTimeout(90_000);
  await installMockApi(context);
});

async function signIn(page: Page, phone: string) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Admin panel API so'rovlari: `/admin/operators/*` va softfon yo'llari yoziladi (Vite modullari emas). */
function trackAdminOperatorCalls(page: Page): string[] {
  const calls: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/v1/') && (url.pathname.includes('/admin/operators/') || url.pathname.includes('softphone'))) calls.push(`${request.method()} ${url.pathname}`);
  });
  return calls;
}

/** Operator ikkinchi brauzerda (o'sha mock baza): onlayn bo'ladi va lid oladi. */
async function operatorBrowser(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await installMockApi(context, { reset: false });
  const page = await context.newPage();
  await signIn(page, '900000003');
  await expect(page).toHaveURL(/\/operator$/);
  const online = page.getByRole('radio', { name: 'Onlayn' });
  await online.click();
  await expect(online).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: /Keyingi lid/ }).click();
  await expect(page.getByTestId('lead-card').getByRole('heading', { level: 2 })).toHaveText('Sarvar');
  return page;
}

const callButton = (page: Page) => page.getByTestId('softphone').getByRole('button', { name: 'Qo‘ng‘iroq qilish' });
const phoneRow = (page: Page) => page.getByTestId('staff-card-phone');

test('TC1: admin telefon biriktiradi → operator lid kartasida «Qo‘ng‘iroq qilish» faol (callEnabled); olib tashlasa — yo‘q', async ({ page, browser }) => {
  // Telefoniya provayderi ulangan, lekin Dilnoza R. da telefon yo'q — `callEnabled: false`. Stol telefoni rejimi
  // (brauzer softfoni berilmagan) — mikrofon ruxsatisiz tugma darhol chiqadi.
  configureMockTelephony({ configured: true, softphone: false });
  deleteMockOperatorPhone('U-0003');
  const operator = await operatorBrowser(browser);
  await expect(operator.getByTestId('lead-card')).toBeVisible();
  await expect(operator.getByTestId('softphone')).toHaveCount(0);

  const calls = trackAdminOperatorCalls(page);
  await signIn(page, '900000007');
  await page.goto('/admin/users/U-0003');
  await expect(phoneRow(page)).toContainText('Biriktirilmagan');
  await expect(phoneRow(page)).toContainText('«Qo‘ng‘iroq qilish» tugmasi chiqmaydi — natija qo‘lda kiritiladi');
  await phoneRow(page).getByRole('button', { name: 'Biriktirish' }).click();
  const dialog = page.getByTestId('operator-phone-dialog');
  await expect(dialog.getByTestId('operator-phone-current')).toContainText('Biriktirilmagan');
  await expect(dialog.getByRole('button', { name: 'Olib tashlash' })).toHaveCount(0);
  await expect(dialog.getByRole('radio', { name: 'Ichki raqam (ofis)' })).toBeChecked();
  await dialog.getByRole('textbox', { name: 'Ichki raqam' }).fill('1003');
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(page.getByText('Telefon biriktirildi')).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(phoneRow(page)).toContainText('1003ichki raqam');
  await expect(phoneRow(page).getByRole('button', { name: 'O‘zgartirish' })).toBeVisible();
  expect(mockOperatorPhone('U-0003')).toMatchObject({ kind: 'EXTENSION', value: '1003', updatedBy: 'U-0007' });
  expect(db.userAudit[0]).toMatchObject({ action: 'operator.phone.set', entityType: 'Operator', entityId: 'U-0003', meta: { before: null, after: { kind: 'EXTENSION', value: '1003' } } });

  // Operator: `GET /operator/state` → `callEnabled: true` — lid kartasida tugma.
  await operator.reload();
  await expect(operator.getByTestId('lead-card')).toBeVisible();
  await expect(callButton(operator)).toBeEnabled();

  // Olib tashlash — tasdiq oynasi bilan; operatorda tugma yo'qoladi, natija qo'lda.
  await phoneRow(page).getByRole('button', { name: 'O‘zgartirish' }).click();
  await dialog.getByRole('button', { name: 'Olib tashlash' }).click();
  const confirm = page.getByTestId('operator-phone-remove');
  await expect(confirm).toContainText('Dilnoza R. dan 1003 olib tashlanadi.');
  await confirm.getByRole('button', { name: 'Olib tashlash' }).click();
  await expect(page.getByText('Telefon olib tashlandi')).toBeVisible();
  await expect(phoneRow(page)).toContainText('Biriktirilmagan');
  expect(mockOperatorPhone('U-0003')).toBeNull();
  expect(db.userAudit[0]).toMatchObject({ action: 'operator.phone.delete', entityId: 'U-0003', meta: { before: { kind: 'EXTENSION', value: '1003' } } });

  await operator.reload();
  await expect(operator.getByTestId('lead-card')).toBeVisible();
  await expect(operator.getByTestId('softphone')).toHaveCount(0);

  // Panel faqat backenddagi yo'llarni chaqirdi: telefon — GET, PUT, DELETE; kartadagi «Masofadan ishlash» bo'limi
  // (FE-50, BE-78) — `GET /remote-access`; softfon yo'llari yo'q.
  expect(calls.filter((call) => call.includes('softphone'))).toEqual([]);
  expect(new Set(calls)).toEqual(new Set(['GET /api/v1/admin/operators/U-0003/phone', 'PUT /api/v1/admin/operators/U-0003/phone', 'DELETE /api/v1/admin/operators/U-0003/phone', 'GET /api/v1/admin/operators/U-0003/remote-access']));
  await operator.context().close();
});

test('TC2: noto‘g‘ri raqam → backend xatosi raqam maydoni ostida; band raqam — 409; telefon saqlanmaydi', async ({ page }) => {
  await signIn(page, '900000007');
  await page.goto('/admin/users/U-1055');
  await expect(phoneRow(page)).toContainText('Biriktirilmagan');
  await phoneRow(page).getByRole('button', { name: 'Biriktirish' }).click();
  const dialog = page.getByTestId('operator-phone-dialog');
  const save = dialog.getByRole('button', { name: 'Saqlash' });

  // Bo'sh — so'rovsiz.
  await save.click();
  await expect(dialog.getByRole('alert')).toHaveText('Raqamni kiriting');

  // Ichki raqam 1 ta raqam — backend 400, matn «Ichki raqam» maydoni ostida, maydon xato holatida.
  const extension = dialog.getByRole('textbox', { name: 'Ichki raqam' });
  await extension.fill('1');
  await save.click();
  await expect(dialog.getByRole('alert')).toHaveText('Ichki raqam 2–10 ta raqam bo‘lishi kerak');
  await expect(extension).toHaveAttribute('aria-invalid', 'true');
  await expect(extension).toHaveAccessibleDescription('Ichki raqam 2–10 ta raqam bo‘lishi kerak');
  // Tahrir boshlansa xato yo'qoladi.
  await extension.fill('10');
  await expect(dialog.getByRole('alert')).toHaveCount(0);

  // Boshqa operatorniki — 409.
  await extension.fill('1059');
  await save.click();
  await expect(dialog.getByRole('alert')).toHaveText('Bu telefon boshqa operatorga biriktirilgan');

  // Mobil — to'liq bo'lmagan raqam.
  await dialog.getByRole('radio', { name: 'Mobil raqam (masofadan)' }).check();
  const mobile = dialog.getByRole('textbox', { name: 'Mobil raqam' });
  await mobile.fill('90123');
  await save.click();
  await expect(dialog.getByRole('alert')).toHaveText('Mobil raqam +998XXXXXXXXX ko‘rinishida bo‘lishi kerak');
  await expect(mobile).toHaveAttribute('aria-invalid', 'true');
  expect(mockOperatorPhone('U-1055')).toBeNull();
  expect(db.userAudit.some((entry) => entry.action === 'operator.phone.set')).toBe(false);

  // To'g'rilangach saqlanadi.
  await mobile.fill('901231055');
  await save.click();
  await expect(page.getByText('Telefon biriktirildi')).toBeVisible();
  await expect(phoneRow(page)).toContainText('+998 90 123 10 55mobil');
  await expect(page.getByTestId('staff-card')).toContainText('Ish joyiMasofadan');
});

test('TC3: contract:check 0 — softfon yo‘llari ro‘yxatda yo‘q, telefon yo‘llari backend sxemasida', () => {
  const output = execFileSync(process.execPath, ['scripts/check-contract.mjs'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  expect(output).toContain('Barcha chaqiruvlar backend sxemasiga mos.');
  const pending = readFileSync('contract/pending-endpoints.json', 'utf8');
  expect(pending).not.toContain('/admin/operators/softphones');
  expect(pending).not.toContain('/admin/operators/{}/softphone');
  const spec = JSON.parse(readFileSync('contract/openapi.json', 'utf8')) as { paths: Record<string, Record<string, unknown>> };
  expect(Object.keys(spec.paths['/api/v1/admin/operators/{id}/phone'] ?? {}).sort()).toEqual(['delete', 'get', 'put']);
});

test('kim ko‘radi: bloklangan operatorda «O‘zgartirish» yo‘q (jadval menyusida bor — raqamni bo‘shatish uchun); nazoratchi kartasida telefon qatori yo‘q', async ({ page }) => {
  await signIn(page, '900000007');
  await page.goto('/admin/users/U-1078');
  await expect(phoneRow(page)).toContainText('1078ichki raqam');
  await expect(phoneRow(page).getByRole('button')).toHaveCount(0);
  // Bloklash telefonga tegmaydi (backend `setBlocked` — faqat isBlocked va authVersion): matnlar shuni aytadi.
  const card = page.getByTestId('staff-card');
  await expect(card.getByRole('note').filter({ hasText: 'Bloklangan — tizimga kira olmaydi' })).toContainText('qo‘ng‘iroq qila olmaydi; qo‘ng‘iroq telefoni o‘zgarmagan.');
  await expect(card).toContainText('Xodim eski paroli bilan qayta kira oladi; qo‘ng‘iroq telefoni bloklashdan oldingidek qoladi. Audit jurnaliga yoziladi.');
  await expect(card).not.toContainText('softfon');

  await page.goto('/admin/users/U-0004');
  await expect(page.getByTestId('staff-card')).toBeVisible();
  await expect(phoneRow(page)).toHaveCount(0);

  await page.goto('/admin/users?tab=teams');
  await page.getByTestId('operator-row-U-1078').getByRole('button', { name: 'Kamron D. amallari' }).click();
  await page.getByRole('menuitem', { name: 'Qo‘ng‘iroq telefoni' }).click();
  const dialog = page.getByTestId('operator-phone-dialog');
  await dialog.getByRole('button', { name: 'Olib tashlash' }).click();
  await page.getByTestId('operator-phone-remove').getByRole('button', { name: 'Olib tashlash' }).click();
  await expect(page.getByTestId('operator-row-U-1078')).toContainText('Biriktirilmagan');
  expect(mockOperatorPhone('U-1078')).toBeNull();
});
