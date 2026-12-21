import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { currentLegalRow, legalState } from '../../src/mocks/legalStore';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';
import { pageTitle } from './support/shell';

/**
 * FE-49 «Ofertalar va shartnomalar» (superadmin-ofertalar, umumiy-oferta-qayta): versiya e'lon qilish va sotuvchining
 * qayta qabuli. Mock backend qoidalarini takrorlaydi (be908a7: `PUT /admin/legal/documents/{type}` — faqat SUPERADMIN,
 * 409 takror versiya, `effectiveAt` kelajakda — GET eski versiyani qaytaradi; audit `legal.document.publish`;
 * profil `pendingAgreements`; `POST /affiliate/agreements` faqat joriy versiya).
 * Sana qotirilgan: 14.01.2027, 14:37 (Toshkent). Superadmin — Akmal S. (900000008), admin — Nodira K. (900000007),
 * sotuvchi — Jasur (900000001), Sevara (900000010).
 */
test.use({ viewport: { width: 1440, height: 1000 } });

const NOW = Date.parse('2027-01-14T09:37:00.000Z');
const OFFERS = '/admin/settings/offers';

async function setNow(page: Page, context: BrowserContext, at: number) {
  await context.addCookies([{ name: 'mockNow', value: new Date(at).toISOString(), url: test.info().project.use.baseURL }]);
  await page.clock.setFixedTime(at);
}

test.beforeEach(async ({ page, context }) => {
  test.setTimeout(120_000);
  await installMockApi(context);
  await setNow(page, context, NOW);
});

async function signIn(page: Page, phone = '900000008') {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function loginSeller(page: Page, phone = '900000001') {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/affiliate$/);
}

/** Ikkinchi kontekst (boshqa rol) — o'sha mock baza va o'sha soat. */
async function secondPage(browser: Browser, viewport = { width: 1440, height: 1000 }) {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport });
  await installMockApi(context, { reset: false });
  const page = await context.newPage();
  await setNow(page, context, NOW);
  return { context, page };
}

/** Brauzerdan to'g'ridan-to'g'ri API (sahifa sessiyasi bilan). */
function callApi(page: Page, method: string, path: string, body?: unknown) {
  return page.evaluate(async ({ method: verb, path: url, body: payload }) => {
    const token = sessionStorage.getItem('elchi_access_token');
    const headers: Record<string, string> = { 'content-type': 'application/json', 'X-Requested-With': 'XMLHttpRequest', ...(token ? { authorization: `Bearer ${token}` } : {}) };
    const response = await fetch(`/api/v1${url}`, { method: verb, headers, credentials: 'include', body: payload === undefined ? undefined : JSON.stringify(payload) });
    return { status: response.status, body: (await response.json()) as { data?: Record<string, unknown>; message?: unknown; errorCode?: string } };
  }, { method, path, body });
}

const doc = (page: Page) => page.getByTestId('legal-doc');
const publishDialog = (page: Page) => page.getByTestId('legal-publish-dialog');

/** Muharrir: joriy matndan qoralama, birinchi bo'lim va xulosa matni o'zgartiriladi. */
async function openEditor(page: Page, sectionBody: string) {
  await page.goto(OFFERS);
  await doc(page).getByTestId('legal-new-version').click();
  await expect(page).toHaveURL(/\/admin\/settings\/offers\/affiliate-offer\/new$/);
  await expect(page.getByTestId('legal-draft-version')).toHaveValue('1.1');
  await page.getByTestId('legal-draft-section').first().getByLabel('Bo‘lim matni').fill(sectionBody);
  await page.getByTestId('legal-draft-summary-row').first().getByLabel('Sotuvchi ko‘radigan xulosa').fill('Haq faqat yetkazilgan va to‘langan buyurtma uchun.');
}

async function confirmPublish(page: Page) {
  const dialog = publishDialog(page);
  await dialog.getByTestId('legal-publish-lawyer').check();
  const put = page.waitForRequest((request) => request.method() === 'PUT' && request.url().endsWith('/api/v1/admin/legal/documents/affiliate-offer'));
  await dialog.getByRole('button', { name: 'E’lon qilish' }).click();
  return (await put).postDataJSON() as Record<string, unknown>;
}

test('TC1: yangi versiya e’lon qilindi → GET legal/documents/affiliate-offer shu versiyani qaytaradi', async ({ page }) => {
  await signIn(page);
  await page.goto(OFFERS);
  await expect(pageTitle(page)).toHaveText('Ofertalar va shartnomalar');
  await expect(doc(page).getByTestId('legal-doc-status')).toHaveText('Amalda · 1.0-versiya');

  await openEditor(page, 'Superadmin yozgan 1.1 matni');
  await page.getByTestId('legal-draft-publish').click();
  const dialog = publishDialog(page);
  await expect(dialog).toContainText('1.1-versiyani e’lon qilasizmi?');
  await expect(dialog.getByTestId('legal-publish-change')).toContainText('1.0 → 1.1');
  await expect(dialog.getByTestId('legal-publish-when')).toHaveText('E’lon qilingan zahoti kuchga kiradi.');
  // Yurist belgisisiz e'lon qilinmaydi.
  await dialog.getByRole('button', { name: 'E’lon qilish' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Belgini qo‘ying — matn yurist bilan kelishilgan bo‘lishi kerak');

  const body = await confirmPublish(page);
  // Darhol — `effectiveAt` yuborilmaydi; tana `PublishLegalDocumentDto` dan oshmaydi.
  expect(Object.keys(body).sort()).toEqual(['sections', 'summary', 'version']);
  expect(body.version).toBe('1.1');
  await expect(page.locator('.ant-notification-notice').filter({ hasText: 'E’lon qilindi' })).toContainText('1.0 → 1.1-versiya');
  await expect(page).toHaveURL(new RegExp(`${OFFERS}$`));
  await expect(doc(page).getByTestId('legal-doc-status')).toHaveText('Amalda · 1.1-versiya');
  await expect(page.getByTestId('legal-version-1.1')).toHaveAttribute('data-status', 'CURRENT');

  const current = await callApi(page, 'GET', '/legal/documents/affiliate-offer');
  expect(current.status).toBe(200);
  expect(current.body.data).toMatchObject({ type: 'affiliate-offer', version: '1.1', effectiveAt: '2027-01-14T09:37:00.000Z' });
  expect(JSON.stringify(current.body.data)).toContain('Superadmin yozgan 1.1 matni');

  // Takror versiya — server 409, xabar o'zgarishsiz.
  const again = await callApi(page, 'PUT', '/admin/legal/documents/affiliate-offer', body);
  expect(again.status).toBe(409);
  expect(again.body.message).toBe('Bu versiya allaqachon e’lon qilingan');
});

test('TC2: ADMIN — e’lon sahifasi yo‘q (URL → 403 sahifa), server PUT → 403', async ({ page }) => {
  await signIn(page, '900000007');
  await page.goto(`${OFFERS}/affiliate-offer/new`);
  await expect(page.getByRole('heading', { name: 'Bu sahifa admin uchun yopiq' })).toBeVisible();
  await expect(page.getByText('«Ofertalar va shartnomalar» faqat superadmin uchun.', { exact: false })).toBeVisible();
  await expect(page.getByTestId('legal-editor')).toHaveCount(0);

  const put = await callApi(page, 'PUT', '/admin/legal/documents/affiliate-offer', {
    version: '1.1', summary: [{ term: 'Haq', text: 'x' }], sections: [{ id: 's1', title: '1. Umumiy', body: 'x' }],
  });
  expect(put.status).toBe(403);
  expect(put.body).toMatchObject({ errorCode: 'FORBIDDEN', message: 'Bu amal uchun ruxsat yetarli emas' });
  expect(currentLegalRow('affiliate-offer', NOW)?.version).toBe('1.0');
});

test('TC3: kuchga kirish sanasi kelajakda → «E’lon qilinadi», GET eski versiyani qaytaradi, vaqti kelganda yangisi', async ({ page, context }) => {
  await signIn(page);
  await openEditor(page, 'Ertadan kuchga kiradigan matn');
  await page.getByTestId('legal-draft-when').getByRole('radio', { name: 'Belgilangan vaqtda' }).click();
  await page.getByTestId('legal-draft-publish').click();
  await expect(publishDialog(page).getByTestId('legal-publish-when')).toHaveText('15.01.2027, 09:00 da kuchga kiradi.');
  const body = await confirmPublish(page);
  expect(body.effectiveAt).toBe('2027-01-15T04:00:00.000Z');

  await expect(page).toHaveURL(new RegExp(`${OFFERS}$`));
  await expect(doc(page).getByTestId('legal-doc-status')).toHaveText('Amalda · 1.0-versiya');
  await expect(doc(page).getByTestId('legal-doc-scheduled')).toHaveText('1.1-versiya · 15.01.2027, 09:00 dan');
  const row = page.getByTestId('legal-version-1.1');
  await expect(row).toHaveAttribute('data-status', 'SCHEDULED');
  await expect(row).toContainText('E’lon qilinadi');
  expect((await callApi(page, 'GET', '/legal/documents/affiliate-offer')).body.data?.version).toBe('1.0');

  // Vaqt keldi — server yangisini qaytaradi, sahifada «Amalda».
  await setNow(page, context, Date.parse('2027-01-15T04:05:00.000Z'));
  await page.reload();
  expect((await callApi(page, 'GET', '/legal/documents/affiliate-offer')).body.data?.version).toBe('1.1');
  await expect(doc(page).getByTestId('legal-doc-status')).toHaveText('Amalda · 1.1-versiya');
});

test('TC4: superadmin e’lon qildi → sotuvchi keyingi kirishda qayta qabul oynasini ko‘radi, qabul qiladi, kabinetga o‘tadi', async ({ page, browser }) => {
  await signIn(page);
  await openEditor(page, 'Qayta qabul uchun matn');
  await page.getByTestId('legal-draft-publish').click();
  await confirmPublish(page);
  await expect(doc(page).getByTestId('legal-doc-status')).toHaveText('Amalda · 1.1-versiya');

  const seller = await secondPage(browser);
  await loginSeller(seller.page);
  const dialog = seller.page.getByTestId('reaccept-dialog');
  await expect(dialog).toContainText('Sotuvchi ofertasining yangi versiyasi');
  await expect(dialog).toContainText('1.1-versiya · e’lon qilindi 14.01.2027');
  await expect(dialog).toContainText('Siz qabul qilgan1.0-versiya');
  await expect(dialog).toContainText('Haq faqat yetkazilgan va to‘langan buyurtma uchun.');
  // To'liq matn — serverdagi (superadmin yozgan) matn.
  await dialog.getByTestId('reaccept-read').click();
  await expect(seller.page.getByRole('document', { name: 'Oferta matni' })).toContainText('Qayta qabul uchun matn');
  await seller.page.getByRole('button', { name: 'Yopish' }).click();

  await dialog.getByRole('button', { name: 'Qabul qilish' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Qabul qilish uchun belgini qo‘ying');
  await dialog.getByTestId('reaccept-check').check();
  const accept = seller.page.waitForRequest('**/api/v1/affiliate/agreements');
  await dialog.getByRole('button', { name: 'Qabul qilish' }).click();
  expect((await accept).postDataJSON()).toEqual({ type: 'affiliate-offer', version: '1.1' });
  await expect(seller.page.locator('.ant-notification-notice').filter({ hasText: 'Oferta qabul qilindi' })).toContainText('1.1-versiya · 14.01.2027, 14:37');
  await expect(dialog).toBeHidden();
  await expect(pageTitle(seller.page)).toHaveText('Bosh sahifa');
  expect(legalState.acceptances.some((row) => row.userId === 'U-0001' && row.version === '1.1' && row.source === 'CABINET')).toBe(true);
  // Qayta kirishda oyna chiqmaydi.
  await seller.page.reload();
  await expect(pageTitle(seller.page)).toHaveText('Bosh sahifa');
  await expect(dialog).toHaveCount(0);
  await seller.context.close();
});

test('TC4: «Keyinroq» — shu kirishda yopiladi, keyingi kirishda yana chiqadi', async ({ page, browser }) => {
  await signIn(page);
  await openEditor(page, 'Keyinroq uchun matn');
  await page.getByTestId('legal-draft-publish').click();
  await confirmPublish(page);
  await expect(doc(page).getByTestId('legal-doc-status')).toHaveText('Amalda · 1.1-versiya');

  const seller = await secondPage(browser);
  await loginSeller(seller.page, '900000010');
  const dialog = seller.page.getByTestId('reaccept-dialog');
  await dialog.getByRole('button', { name: 'Keyinroq' }).click();
  await expect(dialog).toBeHidden();
  await seller.page.getByRole('link', { name: 'Statistika' }).first().click();
  await expect(dialog).toHaveCount(0);
  await seller.page.reload();
  await expect(seller.page.getByTestId('reaccept-dialog')).toBeVisible();
  await seller.context.close();
});

test('TC5: Admin «E’lon qilish» va «Yangi versiya» tugmalarini ko‘rmaydi — faqat ko‘radi', async ({ page }) => {
  await signIn(page, '900000007');
  await page.goto(OFFERS);
  await expect(doc(page).getByTestId('legal-doc-status')).toHaveText('Amalda · 1.0-versiya');
  await expect(doc(page).getByTestId('legal-only-super')).toHaveText('Faqat superadmin e’lon qiladi');
  await expect(page.getByTestId('legal-new-version')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'E’lon qilish' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Yangi versiya' })).toHaveCount(0);
  // Ko'rish ochiq: versiyalar, qabul jurnali, audit.
  await expect(page.getByTestId('legal-version-1.0')).toBeVisible();
  await expect(page.getByTestId('legal-journal-row').first()).toBeVisible();
  await page.getByTestId('legal-audit-open').click();
  await expect(page.getByTestId('legal-audit')).toBeVisible();
});

test('TC6: e’lon audit jurnalida eski va yangi versiya bilan (1.0 → 1.1, 1.1 → 1.2)', async ({ page }) => {
  await signIn(page);
  await openEditor(page, 'Birinchi e’lon');
  await page.getByTestId('legal-draft-publish').click();
  await confirmPublish(page);
  await expect(doc(page).getByTestId('legal-doc-status')).toHaveText('Amalda · 1.1-versiya');

  await doc(page).getByTestId('legal-new-version').click();
  await expect(page.getByTestId('legal-draft-version')).toHaveValue('1.2');
  await page.getByTestId('legal-draft-publish').click();
  await expect(publishDialog(page).getByTestId('legal-publish-change')).toContainText('1.1 → 1.2');
  await confirmPublish(page);
  await expect(doc(page).getByTestId('legal-doc-status')).toHaveText('Amalda · 1.2-versiya');

  const audit = db.userAudit.filter((row) => row.action === 'legal.document.publish');
  expect(audit.map((row) => [row.entityId, row.meta.fromVersion])).toEqual([['affiliate-offer@1.2', '1.1'], ['affiliate-offer@1.1', '1.0']]);

  await page.getByTestId('legal-audit-open').click();
  const rows = page.getByTestId('legal-audit').getByTestId('legal-audit-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('1.1 → 1.2');
  await expect(rows.nth(1)).toContainText('1.0 → 1.1');
  await expect(rows.nth(0)).toContainText('Akmal');
  // Umumiy audit jurnalida ham shu yozuvlar.
  await page.getByTestId('legal-audit').getByRole('link', { name: 'Audit jurnalida ochish' }).click();
  await expect(page).toHaveURL(/\/admin\/audit-logs\?action=legal\.document\.publish/);
});

test('TC6: hozirgi backend (meta.fromVersion yo‘q) — eski versiya oldingi audit yozuvidan', async ({ page, context }) => {
  await context.addCookies([{ name: 'mockLegalApi', value: 'real', url: test.info().project.use.baseURL }]);
  await signIn(page);
  await openEditor(page, 'Birinchi e’lon');
  await page.getByTestId('legal-draft-publish').click();
  await confirmPublish(page);
  await doc(page).getByTestId('legal-new-version').click();
  await page.getByTestId('legal-draft-publish').click();
  await confirmPublish(page);
  await expect(doc(page).getByTestId('legal-doc-status')).toHaveText('Amalda · 1.2-versiya');
  expect(db.userAudit.filter((row) => row.action === 'legal.document.publish').every((row) => !('fromVersion' in row.meta))).toBe(true);

  await page.getByTestId('legal-audit-open').click();
  const rows = page.getByTestId('legal-audit').getByTestId('legal-audit-row');
  await expect(rows.nth(0)).toContainText('1.1 → 1.2');
  // Halol holat: versiyalar va jurnal endpointlari yo'q.
  await page.getByTestId('legal-audit').getByRole('button', { name: 'Yopish' }).last().click();
  await expect(page.getByTestId('legal-stats-none')).toBeVisible();
  await expect(page.getByTestId('legal-journal-none')).toBeVisible();
  await expect(page.getByTestId('legal-versions')).toContainText('Ro‘yxat e’lonlar jurnalidan yig‘iladi');
});

test('Mezon 1: e’lon qilingan versiya ro‘yxatdan o‘tishda va kabinetda ko‘rinadi', async ({ page, browser }) => {
  await signIn(page);
  await openEditor(page, 'Ro‘yxat uchun matn');
  await page.getByTestId('legal-draft-publish').click();
  await confirmPublish(page);
  await expect(doc(page).getByTestId('legal-doc-status')).toHaveText('Amalda · 1.1-versiya');

  // Ro'yxatdan o'tish: oferta qadamida 1.1, ro'yxat 1.1 bilan yoziladi.
  const guest = await secondPage(browser);
  await guest.page.goto('/register');
  await guest.page.getByLabel('Telefon raqami').fill('977771149');
  await guest.page.getByRole('button', { name: 'Kod olish' }).click();
  await guest.page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await guest.page.getByRole('button', { name: 'Tasdiqlash', exact: true }).click();
  await expect(guest.page.getByText('1.1-versiya', { exact: true })).toBeVisible();
  await guest.page.getByRole('checkbox', { name: 'Ofertani o‘qidim va qabul qilaman' }).check();
  await guest.page.getByRole('checkbox', { name: /Shaxsiy ma’lumotlarim/ }).check();
  const register = guest.page.waitForRequest('**/api/v1/auth/register/affiliate');
  await guest.page.getByRole('button', { name: 'Ro‘yxatdan o‘tish' }).click();
  expect((await register).postDataJSON()).toMatchObject({ offerVersion: '1.1', consentVersion: '1.0' });
  await expect(guest.page).toHaveURL(/\/affiliate$/);
  // Yangi sotuvchida qayta qabul oynasi yo'q; kabinetda («Oferta va roziliklar») — 1.1.
  await expect(guest.page.getByTestId('reaccept-dialog')).toHaveCount(0);
  await guest.page.goto('/profile/offer');
  await expect(pageTitle(guest.page)).toHaveText('Oferta va roziliklar');
  await expect(guest.page.getByRole('region', { name: 'Sotuvchi ofertasi' })).toContainText('1.1-versiya');
  await guest.context.close();
});

test('Mezon 2: faqat SUPERADMIN e’lon qiladi; ADMIN faqat ko‘radi (sahifa ochiq, tugma yo‘q, PUT 403)', async ({ page, browser }) => {
  await signIn(page, '900000007');
  await page.goto(OFFERS);
  await expect(doc(page)).toBeVisible();
  await expect(page.getByTestId('legal-new-version')).toHaveCount(0);
  const put = await callApi(page, 'PUT', '/admin/legal/documents/wholesaler-contract', {
    version: '1.1', summary: [{ term: 'Komissiya', text: 'x' }], sections: [{ id: 's1', title: '1. Umumiy', body: 'x' }],
  });
  expect(put.status).toBe(403);

  const superadmin = await secondPage(browser);
  await signIn(superadmin.page);
  await superadmin.page.goto(OFFERS);
  await expect(superadmin.page.getByTestId('legal-new-version')).toBeVisible();
  await superadmin.context.close();
});

test('Mezon 3: matnni frontend yozmaydi — superadmin kiritgani serverga ketadi va sotuvchiga serverdan ko‘rsatiladi', async ({ page }) => {
  await signIn(page);
  await page.goto(OFFERS);
  await doc(page).getByTestId('legal-new-version').click();
  // Qoralama joriy server matnidan ochiladi (frontendda oferta matni yo'q).
  const server = currentLegalRow('affiliate-offer', NOW);
  await expect(page.getByTestId('legal-draft-section').first().getByLabel('Bo‘lim matni')).toHaveValue(server?.sections[0]?.body ?? '');
  await page.getByTestId('legal-draft-section').first().getByLabel('Bo‘lim matni').fill('Yurist xulosasidagi matn (sinov)');
  await page.getByTestId('legal-draft-preview').click();
  await expect(page.getByRole('document', { name: 'Oferta matni' })).toContainText('Yurist xulosasidagi matn (sinov)');
  await page.getByRole('button', { name: 'Yopish' }).click();
  await page.getByTestId('legal-draft-publish').click();
  const body = await confirmPublish(page);
  expect(JSON.stringify(body.sections)).toContain('Yurist xulosasidagi matn (sinov)');
  expect(currentLegalRow('affiliate-offer', NOW)?.sections[0]?.body).toBe('Yurist xulosasidagi matn (sinov)');
});

test('Qoralama: xatolar sanaladi, takror versiya — server bilan bir xil xabar; saqlash va o‘chirish', async ({ page }) => {
  await signIn(page);
  await page.goto(`${OFFERS}/affiliate-offer/new`);
  await page.getByTestId('legal-draft-version').fill('1.0');
  await page.getByTestId('legal-draft-section').first().getByLabel('Bo‘lim matni').fill('');
  await page.getByTestId('legal-draft-publish').click();
  await expect(page.getByTestId('legal-draft-errors')).toHaveText('2 ta xato');
  await expect(page.getByText('1.0-versiya allaqachon e’lon qilingan')).toBeVisible();
  await expect(page.getByText('Matnni yozing')).toBeVisible();
  await expect(publishDialog(page)).toHaveCount(0);

  await page.getByTestId('legal-draft-version').fill('1.1');
  await page.getByTestId('legal-draft-section').first().getByLabel('Bo‘lim matni').fill('Saqlangan qoralama');
  await page.getByTestId('legal-draft-save').click();
  await expect(page.locator('.ant-notification-notice').filter({ hasText: 'Qoralama saqlandi' })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('legal-draft-section').first().getByLabel('Bo‘lim matni')).toHaveValue('Saqlangan qoralama');
  await expect(page.getByTestId('legal-version-draft')).toBeVisible();
  await page.getByTestId('legal-draft-delete').click();
  await expect(page).toHaveURL(new RegExp(`${OFFERS}$`));
});

test('Telefon (390) va planshet (900): hujjat tanlovi, pastki panel, tasdiq varaq bo‘lib', async ({ page, browser }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto(OFFERS);
  await expect(page.getByTestId('legal-picker')).toBeVisible();
  await expect(page.getByTestId('legal-nav')).toHaveCount(0);
  await expect(page.getByTestId('legal-bar')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  const tablet = await secondPage(browser, { width: 900, height: 1100 });
  await signIn(tablet.page);
  await tablet.page.goto(OFFERS);
  await expect(tablet.page.getByTestId('legal-picker')).toBeVisible();
  await expect(tablet.page.getByTestId('legal-version-1.0')).toBeVisible();
  await tablet.context.close();
});
