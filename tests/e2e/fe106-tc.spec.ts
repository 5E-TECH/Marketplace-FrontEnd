import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { getResponse } from 'msw';
import { handlers } from '../../src/mocks/handlers';
import { setMockRemoteAllowed } from '../../src/mocks/remoteWork';
import { configureMockTelephony, setMockOperatorPhone } from '../../src/mocks/telephony';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-106 «Operator lid kartasida to‘liq raqam va «Qo‘ng‘iroq qilish» havolasi — telefoniyasiz rejim (BE-139)» — kartadagi
 * TC1–TC3 va qabul mezonlari. Mock = BE-139 (backend 650ad5d, `PhoneRevealService`): `phone` (E.164) faqat sozlama yoqilgan
 * (`configureMockTelephony({ phoneReveal: true })`, sukut — o'chiq) va telefoniya ulanmagan bo'lsa, lid BOOKED va bron
 * muddati o'tmagan, so'rovchi bron egasi (operator yoki nazoratchi) yoki egasi jamoasining nazoratchisi; har berilish —
 * audit `lead.phone.reveal`. Qolgan hollarda `phone: null`. Holatdagi `phoneReveal` — hali taklif
 * (docs/api-taklif/fe-106-operator-toliq-raqam.md). Operator — Dilnoza R. (U-0003, nazoratchi Rustam Q. jamoasida): bron —
 * Aziza (L-1284, ****4567 → +998 90 123 45 67), «Keyingi lid» — Sarvar (L-1275).
 */
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const TABLET = { width: 768, height: 1024 };
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPAD_UA = 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const AZIZA = '+998901234567';
const HIDDEN = 'Raqam yashirin — qo‘ng‘iroq tizim orqali';

test.use({ viewport: DESKTOP });

test.beforeEach(async ({ context }) => {
  test.setTimeout(90_000);
  await installMockApi(context);
});

async function signIn(page: Page, phone = '900000003') {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function goOnline(page: Page) {
  const online = page.getByRole('radio', { name: 'Onlayn' });
  await online.click();
  await expect(online).toHaveAttribute('aria-checked', 'true');
}

const card = (page: Page) => page.getByTestId('lead-card');
const callLink = (page: Page) => card(page).getByRole('link', { name: 'Qo‘ng‘iroq qilish' });
const copyButton = (page: Page) => card(page).getByRole('button', { name: 'Nusxalash' });
const tile = (page: Page, name: RegExp) => page.getByRole('radiogroup', { name: 'Natija' }).getByRole('radio', { name });
const footerAction = (page: Page) => page.getByTestId('footer-action');
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** «Bronlarim» dagi Aziza kartasini ochadi; `GET /operator/leads/L-1284` javobi qaytadi. */
async function openAziza(page: Page): Promise<Record<string, unknown>> {
  const response = page.waitForResponse((r) => r.url().endsWith('/api/v1/operator/leads/L-1284') && r.request().method() === 'GET');
  await page.getByRole('region', { name: 'Navbat' }).getByRole('button', { name: /^Aziza L-1284\b/ }).click();
  const body = (await (await response).json()) as { data: Record<string, unknown> };
  await expect(card(page).getByRole('heading', { level: 2 })).toContainText('Aziza');
  return body.data;
}

/** «Keyingi lid» → Sarvar; `POST /operator/leads/next` javobi qaytadi. */
async function takeSarvar(page: Page): Promise<Record<string, unknown>> {
  const response = page.waitForResponse((r) => r.url().endsWith('/api/v1/operator/leads/next'));
  await page.getByRole('button', { name: /Keyingi lid/ }).click();
  const body = (await (await response).json()) as { data: Record<string, unknown> };
  await expect(card(page).getByRole('heading', { level: 2 })).toHaveText('Sarvar');
  return body.data;
}

/** Brauzer sessiyasi bilan API (mock cookie). */
async function api(page: Page, method: string, path: string, body?: unknown) {
  return page.evaluate(async ({ method, path, body }) => {
    const response = await fetch(`/api/v1${path}`, {
      method, credentials: 'include', headers: { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const json = (await response.json()) as { data?: Record<string, unknown>; errorCode?: string };
    return { status: response.status, data: json.data ?? null, errorCode: json.errorCode ?? null };
  }, { method, path, body });
}

/**
 * Havola bosilganda sahifa joyida qoladi: navigatsiya ham, «Sahifani tark etasizmi?» oynasi ham yo'q. Headless Chromium da
 * `tel:` uchun dastur yo'q — navigatsiya bekor bo'ladi va shu sahifaga keyingi bosishlar yetib bormaydi (har qanday sahifada,
 * ilovaga bog'liq emas), shuning uchun havola test oxirida bosiladi.
 */
async function clickStays(page: Page, link: ReturnType<typeof callLink>) {
  const url = page.url();
  const dialogs: string[] = [];
  const navigations: string[] = [];
  const onDialog = (dialog: { type: () => string; dismiss: () => Promise<void> }) => { dialogs.push(dialog.type()); void dialog.dismiss(); };
  const onNavigate = (frame: { url: () => string; parentFrame: () => unknown }) => { if (!frame.parentFrame()) navigations.push(frame.url()); };
  page.on('dialog', onDialog);
  page.on('framenavigated', onNavigate);
  await link.click();
  await page.waitForTimeout(600);
  page.off('dialog', onDialog);
  page.off('framenavigated', onNavigate);
  expect(page.url()).toBe(url);
  expect(navigations).toEqual([]);
  expect(dialogs).toEqual([]);
  await expect(card(page)).toBeVisible();
}

async function phoneContext(browser: Browser, viewport = PHONE, userAgent = IPHONE_UA): Promise<BrowserContext> {
  const context = await browser.newContext({ viewport, hasTouch: true, isMobile: viewport === PHONE, userAgent });
  await installMockApi(context, { reset: false });
  return context;
}

/** Admin ruxsat bergan masofaviy operator (FE-50, BE-78): mobil raqam biriktirilgan va `remote_allowed`. */
function allowRemote() {
  setMockOperatorPhone('U-0003', 'MOBILE', '+998904123715', 'U-0007');
  setMockRemoteAllowed('U-0003', true);
}

test('TC1: `phone` bor → to‘liq raqam +998 90 123 45 67, «Nusxalash» (E.164) va `tel:` havola; natija avvalgidek qo‘lda', async ({ page, context }) => {
  configureMockTelephony({ phoneReveal: true });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await signIn(page);
  await expect(page).toHaveURL(/\/operator$/);
  await goOnline(page);
  const state = await api(page, 'GET', '/operator/state');
  expect(state.data).toMatchObject({ callEnabled: false, phoneReveal: true });

  const dto = await openAziza(page);
  expect(dto.phone).toBe(AZIZA);
  expect(dto.phoneMasked).toBe('****4567');
  const row = card(page).getByTestId('lead-phone-full');
  await expect(row.getByTestId('lead-phone-number')).toHaveText('+998 90 123 45 67');
  await expect(card(page)).not.toContainText(HIDDEN);
  await expect(card(page).getByTestId('lead-phone-masked')).toHaveCount(0);

  // `tel:` — haqiqiy havola, E.164 (bo'shliqsiz), yangi oyna emas.
  const link = callLink(page);
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', `tel:${AZIZA}`);
  expect(await link.evaluate((node) => [node.tagName, node.getAttribute('target')])).toEqual(['A', null]);

  // «Nusxalash» — buferga E.164, xabar «Raqam nusxalandi».
  await copyButton(page).click();
  await expect(page.getByText('Raqam nusxalandi')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(AZIZA);

  // Telefoniya ulanmagan: BE-15 tugmasi yo'q, natija avvalgidek qo'lda — «Band» saqlanadi.
  await expect(page.getByTestId('softphone')).toHaveCount(0);
  await expect(page.getByTestId('call-start')).toHaveCount(0);
  await tile(page, /Javob bermadi \/ Band \/ O‘chiq/).click();
  await page.getByTestId('next-attempt').getByRole('radio', { name: 'Band' }).click();
  const posted = page.waitForRequest((r) => r.url().endsWith('/api/v1/operator/leads/L-1284/result') && r.method() === 'POST');
  await footerAction(page).click();
  expect((await posted).postDataJSON()).toEqual({ outcome: 'BUSY' });
  await expect(page.getByText(/L-1284 · Aziza → keyingi urinish/)).toBeVisible();

  // «Keyingi lid» javobida ham raqam (backenddagi kabi hamma karta javobida).
  const next = await takeSarvar(page);
  expect(next.phone).toMatch(/^\+99890\d{7}$/);
  expect(String(next.phone).slice(-4)).toBe(String(next.phoneMasked).slice(-4));
  await expect(callLink(page)).toHaveAttribute('href', `tel:${String(next.phone)}`);
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  // Kompyuterda bosilsa ham sahifa (natijasiz ochiq lid bilan) joyida qoladi — tizimning qo'ng'iroq dasturi ochiladi,
  // «Sahifani tark etasizmi?» so'ralmaydi.
  await clickStays(page, callLink(page));
  // Istisno faqat `tel:` bosilgan lahza uchun: keyin natijasiz lidli sahifani yopishda ogohlantirish avvalgidek.
  await page.waitForTimeout(1100);
  expect(await page.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  })).toBe(true);
});

test('mezon 1: raqam faqat bron davomida, bron egasi va jamoa nazoratchisiga — rejalashtirilgan, admin va superadminga yo‘q; har berilish auditda (BE-139)', async ({ page, browser }) => {
  configureMockTelephony({ phoneReveal: true });
  await signIn(page);
  await goOnline(page);
  // O'z bronida — bor; o'zidagi rejalashtirilgan qo'ng'iroqda (CALLBACK, Muxlisa) — null.
  const booked = await api(page, 'GET', '/operator/leads/L-1284');
  expect(booked).toMatchObject({ status: 200, data: { status: 'BOOKED', phone: AZIZA, phoneMasked: '****4567' } });
  const callback = await api(page, 'GET', '/operator/leads/L-1255');
  expect(callback).toMatchObject({ status: 200, data: { status: 'CALLBACK', phone: null } });
  // Ro'yxatda raqam yo'q (niqob ham yo'q) — o'zgarmagan.
  const list = await api(page, 'GET', '/operator/leads');
  expect(JSON.stringify(list.data)).not.toContain(AZIZA.slice(4));

  // Nazoratchi (Rustam Q., Dilnoza R. jamoasi): operator yo'lida begona lid — 404; admin kartasida jamoa operatorining
  // broni — raqam bilan (BE-139 jadvali); o'z ish joyida olgan lid — raqam bilan.
  const supervisorContext = await browser.newContext({ viewport: DESKTOP });
  await installMockApi(supervisorContext, { reset: false });
  const supervisor = await supervisorContext.newPage();
  await signIn(supervisor, '900000004');
  expect(await api(supervisor, 'GET', '/operator/leads/L-1284')).toMatchObject({ status: 404, data: null });
  expect(await api(supervisor, 'GET', '/admin/leads/L-1284')).toMatchObject({ status: 200, data: { status: 'BOOKED', phone: AZIZA } });
  expect(await api(supervisor, 'GET', '/admin/leads/L-1255')).toMatchObject({ status: 200, data: { phone: null } });
  expect((await api(supervisor, 'PUT', '/operator/state', { state: 'ONLINE' })).status).toBe(200);
  const own = await api(supervisor, 'POST', '/operator/leads/next');
  expect(own.status).toBe(200);
  expect(own.data?.phone).toMatch(/^\+99890\d{7}$/);
  await supervisorContext.close();

  // Admin kartasida ham, superadmin o'z ish joyida ham — raqam yo'q (BE-139: faqat operator va nazoratchi).
  const adminContext = await browser.newContext({ viewport: DESKTOP });
  await installMockApi(adminContext, { reset: false });
  const admin = await adminContext.newPage();
  await signIn(admin, '900000007');
  expect(await api(admin, 'GET', '/admin/leads/L-1284')).toMatchObject({ status: 200, data: { status: 'BOOKED', phone: null } });
  // Audit: har berilish — `lead.phone.reveal` (kim, qaysi lid, bron egasi), raqamning o'zi yo'q.
  const audit = await api(admin, 'GET', '/admin/audit?action=lead.phone.reveal&limit=50');
  const rows = (audit.data as unknown as { items: Array<{ actorId: string; entityType: string; entityId: string; meta: Record<string, unknown> }> }).items;
  expect(rows.filter((row) => row.entityId === 'L-1284').map((row) => [row.actorId, row.meta.role, row.meta.operatorId])).toEqual(expect.arrayContaining([
    ['U-0003', 'OPERATOR_LEAD', 'U-0003'], ['U-0004', 'SUPERVISOR', 'U-0003'],
  ]));
  expect(rows.every((row) => row.entityType === 'Lead')).toBe(true);
  expect(JSON.stringify(rows)).not.toContain(AZIZA.slice(4));
  await adminContext.close();
  const superContext = await browser.newContext({ viewport: DESKTOP });
  await installMockApi(superContext, { reset: false });
  const superadmin = await superContext.newPage();
  await signIn(superadmin, '900000008');
  expect((await api(superadmin, 'PUT', '/operator/state', { state: 'ONLINE' })).status).toBe(200);
  const superNext = await api(superadmin, 'POST', '/operator/leads/next');
  expect(superNext.status).toBe(200);
  expect(superNext.data?.phone).toBeNull();
  await superContext.close();

  // Telefoniya ulangan bo'lsa sozlama e'tiborsiz: raqam yo'q, `phoneReveal: false`.
  configureMockTelephony({ configured: true });
  expect((await api(page, 'GET', '/operator/leads/L-1284')).data?.phone).toBeNull();
  expect((await api(page, 'GET', '/operator/state')).data).toMatchObject({ callEnabled: true, phoneReveal: false });
});

test('mezon 1: nazoratchi lid kartasida (jamoa operatorining broni) — raqam, nusxa va `tel:`; admin kartasida yashirin', async ({ page, browser }) => {
  configureMockTelephony({ phoneReveal: true });
  await signIn(page, '900000004');
  await page.goto('/supervisor/leads/L-1284');
  const customer = page.getByTestId('lead-phone-full');
  await expect(customer).toContainText('+998 90 123 45 67');
  await expect(customer.getByRole('link', { name: 'Qo‘ng‘iroq qilish' })).toHaveAttribute('href', `tel:${AZIZA}`);
  await expect(customer.getByRole('button', { name: 'Raqamni nusxalash' })).toBeVisible();
  await expect(page.getByText('bron davomida ko‘rinadi')).toBeVisible();

  const adminContext = await browser.newContext({ viewport: DESKTOP });
  await installMockApi(adminContext, { reset: false });
  const admin = await adminContext.newPage();
  await signIn(admin, '900000007');
  await admin.goto('/admin/leads/L-1284');
  await expect(admin.getByText('Raqam yashirin — qo‘ng‘iroq tizim orqali')).toBeVisible();
  await expect(admin.getByTestId('lead-phone-full')).toHaveCount(0);
  await expect(admin.locator('body')).not.toContainText('+998 90 123 45 67');
  await adminContext.close();
});

test('bron muddati o‘tsa raqam ekrandan olinadi (BE-139: faqat bron davomida)', async ({ page }) => {
  configureMockTelephony({ phoneReveal: true });
  await page.clock.install();
  await signIn(page);
  await goOnline(page);
  await openAziza(page);
  await expect(card(page).getByTestId('lead-phone-number')).toHaveText('+998 90 123 45 67');
  // Brauzer soati bron oxiridan o'tdi (server javobi hali kelmagan bo'lsa ham) — raqam va havola yo'q.
  await page.clock.fastForward('09:00');
  await expect(page.getByTestId('lead-phone-full')).toHaveCount(0);
  await expect(page.locator('a[href^="tel:"]')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('+998 90 123 45 67');
});

test('TC2: `phone` yo‘q → yashirin raqam, nusxa va havola yo‘q; ekran avvalgidek', async ({ page }) => {
  // Sozlama o'chiq (backend sukuti): mock `phone: null`, `phoneReveal: false`.
  await signIn(page);
  await goOnline(page);
  const dto = await openAziza(page);
  expect(dto.phone).toBeNull();
  await expect(card(page)).toContainText(`Telefon${HIDDEN}`);
  await expect(card(page).getByTestId('lead-phone-full')).toHaveCount(0);
  await expect(card(page).getByRole('link')).toHaveCount(0);
  await expect(card(page).locator('a[href^="tel:"]')).toHaveCount(0);
  await expect(copyButton(page)).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('+998 90 123 45 67');
  await expect(tile(page, /Javob bermadi \/ Band \/ O‘chiq/)).toBeEnabled();
});

test('TC2: real server shakli — `phone: null`, `phoneReveal` kelmaydi; telefoniya ulangan — yashirin raqam va BE-15 tugmasi', async ({ page }) => {
  // Real backend (BE-139): kartada `phone` har doim bor (null), holatda `phoneReveal` yo'q (taklif). Mock javobi shunday qilinadi.
  configureMockTelephony({ phoneReveal: true, configured: true });
  await page.route(/\/api\/v1\/operator\/(state|leads\/[^/]+)$/, async (route) => {
    const request = route.request();
    const body = request.postDataBuffer();
    const mocked = await getResponse(handlers, new Request(request.url(), {
      method: request.method(), headers: await request.allHeaders(), body: body && !['GET', 'HEAD'].includes(request.method()) ? new Uint8Array(body) : undefined,
    }));
    if (!mocked) return route.fallback();
    const json = (await mocked.json()) as { data?: Record<string, unknown> };
    if (json.data) {
      if ('phone' in json.data) json.data.phone = null;
      delete json.data.phoneReveal;
    }
    await route.fulfill({ status: mocked.status, json });
  });
  await signIn(page);
  await goOnline(page);
  const dto = await openAziza(page);
  expect(dto.phone).toBeNull();
  await expect(card(page)).toContainText(`Telefon${HIDDEN}`);
  await expect(card(page).locator('a[href^="tel:"]')).toHaveCount(0);
  // FE-10 / BE-15 oqimi o'zgarmagan: telefoniya ulangan — pastda «Qo‘ng‘iroq qilish» tugmasi (server qo'ng'irog'i).
  await expect(page.getByTestId('softphone').getByTestId('call-start')).toBeVisible();
});

test.describe('telefon va planshet (FE-50, masofadan)', () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true, userAgent: IPHONE_UA });

  test('TC3: telefonda (390 px) «Qo‘ng‘iroq qilish» — `tel:` havola, 44 px, bosilganda sahifa joyida (qo‘ng‘iroq oynasi)', async ({ page }) => {
    configureMockTelephony({ phoneReveal: true });
    allowRemote();
    await signIn(page);
    // Ruxsat kartasi telefoniyasiz rejimda: o'z telefonidan, raqam to'liq, natija qo'lda.
    const granted = page.getByTestId('remote-granted');
    await expect(granted).toContainText('Mijozga o‘z telefoningizdan qo‘ng‘iroq qilasiz');
    await expect(granted).toContainText('Mijoz raqami to‘liq ko‘rinadi — faqat siz bron qilgan lidda.');
    await expect(granted).not.toContainText('Qo‘ng‘iroq avval mobil raqamingizga keladi');
    await page.getByRole('button', { name: 'Onlayn bo‘lish' }).click();
    // Telefoniya ulanmagan, lekin telefoniyasiz rejim — «Keyingi lid» ochiq (FE-50 dagi «Qo‘ng‘iroq ulanmagan» yo'q).
    await expect(page.getByTestId('remote-no-call')).toHaveCount(0);
    const next = await takeSarvar(page);
    const phone = String(next.phone);
    expect(phone).toMatch(/^\+99890\d{7}$/);

    const link = callLink(page);
    await link.scrollIntoViewIfNeeded();
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', `tel:${phone}`);
    await expect(card(page).getByTestId('lead-phone-number')).toHaveText(`+998 90 ${phone.slice(6, 9)} ${phone.slice(9, 11)} ${phone.slice(11)}`);
    const box = await link.boundingBox();
    expect(box && box.height >= 44 && box.width >= 44).toBe(true);
    const copy = await copyButton(page).boundingBox();
    expect(copy && copy.height >= 44).toBe(true);
    await expect(page.getByTestId('lead-phone-digits')).toHaveCount(0);

    // Bosiladi: tizim qo'ng'iroq oynasini ochadi, sahifa (va ochiq lid) joyida qoladi.
    await clickStays(page, link);
    // Natija qo'lda: pastki panelda server qo'ng'irog'i tugmasi yo'q, plitkalar ochiq.
    await expect(page.getByTestId('remote-footer').getByTestId('call-start')).toHaveCount(0);
    await expect(tile(page, /Javob bermadi \/ Band \/ O‘chiq/)).toBeEnabled();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test('TC3 planshetda (768) ham — havola 44 px; telefoniyasiz rejim o‘chiq bo‘lsa FE-50 qoidasi o‘zgarmaydi', async ({ browser }) => {
    configureMockTelephony({ phoneReveal: true });
    allowRemote();
    const tablet = await phoneContext(browser, TABLET, IPAD_UA);
    const page = await tablet.newPage();
    await signIn(page);
    await page.getByRole('button', { name: /Oflayn/ }).click();
    await page.getByRole('menuitemradio', { name: 'Onlayn' }).click();
    const next = await takeSarvar(page);
    await expect(callLink(page)).toHaveAttribute('href', `tel:${String(next.phone)}`);
    const box = await callLink(page).boundingBox();
    expect(box && box.height >= 44).toBe(true);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await tablet.close();
  });

  test('mezon 2: telefonda `phone` kelmasa ekran o‘zgarmaydi — rejim o‘chiq: «Qo‘ng‘iroq ulanmagan»; telefoniya ulangan: ****NNNN va server qo‘ng‘irog‘i', async ({ page }) => {
    allowRemote();
    await signIn(page);
    await page.getByRole('button', { name: 'Onlayn bo‘lish' }).click();
    // Telefoniya ham, telefoniyasiz rejim ham yo'q — FE-50 dagidek lid olinmaydi.
    await expect(page.getByTestId('remote-no-call')).toContainText('Qo‘ng‘iroq ulanmagan');
    await expect(page.getByRole('button', { name: /Keyingi lid/ })).toBeDisabled();

    // Telefoniya ulangan (sozlama e'tiborsiz): oxirgi 4 raqam, nusxalanmaydi; pastda «Qo‘ng‘iroq qilish» tugmasi.
    configureMockTelephony({ configured: true, phoneReveal: true });
    await page.reload();
    await takeSarvar(page);
    await expect(page.getByTestId('lead-phone-digits')).toHaveText(/^\*{4}\d{4}$/);
    await expect(page.getByTestId('lead-phone-masked')).toContainText('yashirin, nusxalanmaydi');
    await expect(card(page).locator('a[href^="tel:"]')).toHaveCount(0);
    await expect(page.getByTestId('remote-footer').getByTestId('call-start')).toHaveText('Qo‘ng‘iroq qilish');
  });
});
