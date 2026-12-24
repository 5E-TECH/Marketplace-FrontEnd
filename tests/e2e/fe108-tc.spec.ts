import { expect, test, type Page } from '@playwright/test';
import { MOCK_LINKED_LEADS, seedMockLinkedLeads } from '../../src/mocks/handlers/operator';
import { setMockOperatorCallsMoment } from '../../src/mocks/handlers/operatorCalls';
import { orderStore } from '../../src/mocks/orderStore';
import { setMockRemoteAllowed } from '../../src/mocks/remoteWork';
import { configureMockTelephony, setMockOperatorPhone } from '../../src/mocks/telephony';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';
import { tashkentDate } from '../../src/shared/lib/tashkentTime';

/**
 * FE-108 «Operator lid kartasi: boshqa sotuvchidan bog‘langan ariza va «Takror» natijasi (BE-141)» — kartadagi TC1–TC3 va
 * qabul mezonlari. BE-141 backendda hali yo'q: `streamCode`, `linkedLeads` (lid kartasi), `closedAsDuplicate` (natija
 * javobi) va 409 `LINKED_LEAD_CONFIRMED` — taklif (docs/api-taklif/fe-108-boglangan-ariza-takror.md). Mock backend
 * qoidasidek: Nodira ikki sotuvchi sahifasidan (L-1301 · k7m2qa, 4 daqiqa oldin; L-1302 · p3v9tx, 1 daqiqa oldin) bir
 * tovarga ariza qoldirgan (`seedMockLinkedLeads`), oldingi lidi — 20 kun oldin rad etilgan («Kerak emas»).
 * Operator — Dilnoza R. (U-0003).
 */
const DESKTOP = { width: 1440, height: 1000 };
const TABLET = { width: 900, height: 1000 };
const PHONE = { width: 390, height: 844 };
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const [FIRST, SECOND] = MOCK_LINKED_LEADS;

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
  if ((page.viewportSize()?.width ?? 1440) < 1280) {
    await page.getByRole('button', { name: 'Holat: Oflayn — o‘zgartirish' }).click();
    await page.getByRole('menuitemradio', { name: 'Onlayn' }).click();
    await expect(page.getByRole('button', { name: 'Holat: Onlayn — o‘zgartirish' })).toBeVisible();
    return;
  }
  const online = page.getByRole('radio', { name: 'Onlayn' });
  await online.click();
  await expect(online).toHaveAttribute('aria-checked', 'true');
}

const card = (page: Page) => page.getByTestId('lead-card');
const dialog = (page: Page) => page.getByRole('dialog');
const linked = (page: Page) => card(page).getByTestId('linked-leads');
const row = (page: Page, id: string) => card(page).getByTestId(`linked-row-${id}`);
const chooseButton = (page: Page, id: string) => row(page, id).getByRole('button', { name: /^Mijoz shuni tanladi/ });
const tile = (page: Page, name: RegExp) => page.getByRole('radiogroup', { name: 'Natija' }).getByRole('radio', { name });
const footerAction = (page: Page) => page.getByTestId('footer-action');
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const queueButton = (page: Page, id: string) => page.getByRole('region', { name: 'Navbat' }).getByRole('button', { name: new RegExp(`^Nodira ${id}\\b`) });

/** Kartadagi vaqt (Toshkent): shu kun — «14:34», boshqa kun — «23.12.2026, 23:58» (LeadCardView `at`). */
function at(iso: string): string {
  const zone = { timeZone: 'Asia/Tashkent' } as const;
  const time = new Intl.DateTimeFormat('en-GB', { ...zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
  const day = (value: Date) => new Intl.DateTimeFormat('en-GB', { ...zone, day: '2-digit', month: '2-digit', year: 'numeric' }).format(value).replace(/\//g, '.');
  return day(new Date(iso)) === day(new Date()) ? time : `${day(new Date(iso))}, ${time}`;
}

const dayOf = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso)).replace(/\//g, '.');

type Linked = { id: string; createdAt: string; status: string; streamCode: string | null; productName: string; quantity: number; salePrice: number };
type CardDto = { id: string; status: string; createdAt: string; streamCode?: string | null; linkedLeads?: Linked[]; previousLeads: Array<{ id: string; status: string; rejectReason: string | null; createdAt: string; productName: string }> };

/** «Bronlarim» dagi Nodira kartasini ochadi; `GET /operator/leads/{id}` javobi qaytadi. */
async function openNodira(page: Page, id: string): Promise<CardDto> {
  const response = page.waitForResponse((r) => r.url().endsWith(`/api/v1/operator/leads/${id}`) && r.request().method() === 'GET');
  await queueButton(page, id).click();
  const body = (await (await response).json()) as { data: CardDto };
  await expect(card(page).getByRole('heading', { level: 2 })).toContainText('Nodira');
  await expect(row(page, id)).toContainText('Shu lid');
  return body.data;
}

/** Brauzer sessiyasi bilan API (mock cookie). */
async function api(page: Page, method: string, path: string, body?: unknown) {
  return page.evaluate(async ({ method, path, body }) => {
    const response = await fetch(`/api/v1${path}`, {
      method, credentials: 'include', headers: { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const json = (await response.json()) as { data?: unknown; errorCode?: string; message?: unknown; confirmedLeadId?: string };
    return { status: response.status, data: json.data ?? null, errorCode: json.errorCode ?? null, message: json.message ?? null, confirmedLeadId: json.confirmedLeadId ?? null };
  }, { method, path, body });
}

/** Buyurtmani tasdiqlash: «Buyurtma tasdiqlandi» → manzil mijoz yozganidek → «Buyurtmani tasdiqlash»; natija so'rovi va javobi. */
async function confirmOrder(page: Page, id: string) {
  await page.keyboard.press('Alt+1');
  await expect(page.getByTestId('order-form')).toBeVisible();
  await expect(footerAction(page)).toBeEnabled();
  const [request, response] = await Promise.all([
    page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith(`/operator/leads/${id}/result`)),
    page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith(`/operator/leads/${id}/result`)),
    footerAction(page).click(),
  ]);
  const body = (await response.json()) as { data: { status: string; closedAsDuplicate?: string[] } };
  return { sent: request.postDataJSON() as Record<string, unknown>, result: body.data };
}

test('TC1: ikki sotuvchidan ariza → «Keyingi lid» ikkalasini bitta operatorga beradi, kartada ikkalasi (sahifa, vaqt, narx, holat)', async ({ page }) => {
  seedMockLinkedLeads();
  await signIn(page);
  await expect(page).toHaveURL(/\/operator$/);
  await goOnline(page);
  // Navbat boshida vaqti kelgan qo'ng'iroqlar (Sarvar, Nargiza) — yopiladi, keyin eng yangi lid — Nodira (p3v9tx).
  for (const name of ['Sarvar', 'Nargiza']) {
    await page.getByRole('button', { name: /Keyingi lid/ }).click();
    await expect(card(page).getByRole('heading', { level: 2 })).toContainText(name);
    await page.keyboard.press('Alt+6');
    await dialog(page).getByRole('button', { name: /Yaroqsiz deb saqlash/ }).click();
    await expect(card(page)).toHaveCount(0);
  }
  const response = page.waitForResponse((r) => r.url().endsWith('/api/v1/operator/leads/next'));
  await page.getByRole('button', { name: /Keyingi lid/ }).click();
  const dto = ((await (await response).json()) as { data: CardDto }).data;
  expect(dto).toMatchObject({ id: SECOND, status: 'BOOKED', streamCode: 'p3v9tx' });
  expect(dto.linkedLeads).toEqual([expect.objectContaining({ id: FIRST, status: 'BOOKED', streamCode: 'k7m2qa', quantity: 1, salePrice: 262_000 })]);
  const first = dto.linkedLeads?.[0] as Linked;

  // Ikkalasi shu operatorda (bitta operatorga birga beriladi).
  const mine = await api(page, 'GET', '/operator/leads');
  expect((mine.data as Array<{ id: string; status: string }>).filter((item) => item.id === FIRST || item.id === SECOND).map((item) => item.status)).toEqual(['BOOKED', 'BOOKED']);
  await expect(queueButton(page, FIRST)).toBeVisible();
  await expect(queueButton(page, SECOND)).toBeVisible();

  await expect(card(page).getByTestId('linked-badge')).toHaveText(`Bog‘langan ariza · ${at(first.createdAt)}`);
  const notice = card(page).getByTestId('linked-notice');
  await expect(notice).toContainText(`Mijoz boshqa sahifadan ham ariza qoldirgan — ${at(first.createdAt)}`);
  await expect(notice).toContainText('Mijozdan qaysi sahifadan buyurtma berganini so‘rang');
  await expect(notice).toContainText('haq faqat tanlangan sahifa sotuvchisiga');
  await expect(linked(page).getByRole('heading', { name: 'Mijozning arizalari' })).toBeVisible();
  const rows = linked(page).getByRole('list', { name: /Mijozning arizalari/ }).getByRole('listitem');
  await expect(rows).toHaveCount(2);
  // Birinchi ariza tepada: vaqt, sahifa, lid · tovar · narx, holat, «Mijoz shuni tanladi».
  await expect(rows.nth(0)).toHaveAttribute('data-testid', `linked-row-${FIRST}`);
  await expect(row(page, FIRST)).toContainText(at(first.createdAt));
  await expect(row(page, FIRST)).toContainText('Sahifa k7m2qa');
  await expect(row(page, FIRST)).toContainText(`${FIRST} · ${first.productName} · 262 000 so‘m`);
  await expect(row(page, FIRST)).toContainText('Bronda');
  await expect(chooseButton(page, FIRST)).toHaveAccessibleName(`Mijoz shuni tanladi: ${FIRST}, sahifa k7m2qa`);
  await expect(row(page, SECOND)).toContainText('Sahifa p3v9tx');
  await expect(row(page, SECOND)).toContainText('Shu lid');
  await expect(row(page, SECOND).getByRole('button')).toHaveCount(0);
  // Bog'langan ariza «Oldingi lidlar» da takrorlanmaydi (server `previousLeads` ga ham qo'shgan); TC3 — bog'langan
  // arizalar bilan birga ham oldingi rad etilgan lid sababi bilan ko'rinadi.
  expect(dto.previousLeads.map((item) => item.id)).toContain(FIRST);
  const previous = card(page).getByTestId('previous-leads');
  await expect(previous).not.toContainText(FIRST);
  const old = dto.previousLeads.find((item) => item.id === 'L-0912');
  expect(old).toMatchObject({ status: 'REJECTED', rejectReason: 'NOT_NEEDED' });
  await expect(previous).toContainText(dayOf(String(old?.createdAt)));
  await expect(previous).toContainText(String(old?.productName));
  await expect(previous).toContainText('Rad etildi');
  await expect(previous).toContainText('«Kerak emas»');
  // Ichki belgilar va xom kodlar ko'rinmaydi.
  await expect(card(page)).not.toContainText(/BE-\d|FE-\d|\[taklif\]|DUPLICATE|MERGED/);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test('TC2 + mezon 1: shu lid tasdiqlandi → ikkinchisi server tomonidan «Takror» (haq yozilmaydi), qo‘shimcha so‘rov yo‘q', async ({ page }) => {
  seedMockLinkedLeads({ booked: true });
  await signIn(page);
  await goOnline(page);
  await openNodira(page, SECOND);
  await expect(chooseButton(page, FIRST)).toBeVisible();

  const results: string[] = [];
  page.on('request', (request) => { if (request.method() === 'POST' && /\/operator\/leads\/[^/]+\/result$/.test(request.url())) results.push(request.url()); });
  const { sent, result } = await confirmOrder(page, SECOND);
  expect(sent).toEqual({ outcome: 'CONFIRMED', quantity: 1 });
  expect(result).toMatchObject({ status: 'CONFIRMED', closedAsDuplicate: [FIRST] });

  const done = page.getByTestId('order-done');
  await expect(done).toContainText('Buyurtma yaratildi');
  await expect(done.getByTestId('order-done-duplicates')).toHaveText(`${FIRST} — haq yozilmaydi`);
  await expect(page.getByText(`${FIRST} «Takror» bilan yopildi — haq yozilmaydi.`)).toBeVisible();
  // Kartada: bog'langan ariza «Dublikat» (yopilgan), tanlash tugmasi va «so'rang» izohi yo'q.
  await expect(row(page, FIRST)).toContainText('Dublikat');
  await expect(chooseButton(page, FIRST)).toHaveCount(0);
  await expect(card(page).getByTestId('linked-notice')).toHaveCount(0);
  await expect(queueButton(page, FIRST)).toHaveCount(0);

  // Server holati: bitta buyurtma (tanlangan sahifa), ikkinchi lid — MERGED, operatorda emas; frontend bitta natija yubordi.
  expect(results).toHaveLength(1);
  const mine = await api(page, 'GET', '/operator/leads');
  expect((mine.data as Array<{ id: string }>).map((item) => item.id)).not.toContain(FIRST);
  const orders = [...orderStore().orders.values()].filter((order) => order.leadId === FIRST || order.leadId === SECOND);
  expect(orders.map((order) => order.leadId)).toEqual([SECOND]);
});

test('TC2 + mezon 1: «Mijoz shuni tanladi» → shu lid «Takror», tanlangan ariza ochiladi va tasdiqlanadi', async ({ page }) => {
  seedMockLinkedLeads({ booked: true });
  await signIn(page);
  await goOnline(page);
  const dto = await openNodira(page, SECOND);
  const first = dto.linkedLeads?.[0] as Linked;

  await chooseButton(page, FIRST).click();
  await expect(dialog(page)).toContainText('Takror');
  const candidate = dialog(page).getByTestId('duplicate-candidate');
  await expect(candidate).toHaveCount(1);
  await expect(candidate).toContainText(`${FIRST} · Sahifa k7m2qa · ariza ${at(first.createdAt)}`);
  await expect(dialog(page)).toContainText('boshqa sahifadan, shu mahsulot');
  await expect(dialog(page)).toContainText(`${SECOND} → ${FIRST}`);
  await expect(dialog(page)).toContainText(`${SECOND} «Takror» bilan yopiladi, haq yozilmaydi. ${FIRST} kartasi ochiladi — buyurtmani o‘sha lidda tasdiqlang.`);

  const [request] = await Promise.all([
    page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith(`/operator/leads/${SECOND}/result`)),
    dialog(page).getByRole('button', { name: /Takror deb yopish/ }).click(),
  ]);
  expect(request.postDataJSON()).toEqual({ outcome: 'DUPLICATE', duplicateOfLeadId: FIRST });
  await expect(page.getByText(`${SECOND} · Nodira → «Dublikat». ${FIRST} ochildi — buyurtmani shu kartada tasdiqlang.`)).toBeVisible();

  // Tanlangan ariza kartasi: o'zi «Shu lid», ikkinchisi «Dublikat»; so'rash izohi yo'q.
  await expect(row(page, FIRST)).toContainText('Shu lid');
  await expect(row(page, SECOND)).toContainText('Dublikat');
  await expect(card(page).getByTestId('linked-notice')).toHaveCount(0);
  await expect(card(page).getByTestId('linked-badge')).toHaveText(`Bog‘langan ariza · ${at(dto.createdAt)}`);
  const { result } = await confirmOrder(page, FIRST);
  expect(result).toMatchObject({ status: 'CONFIRMED', closedAsDuplicate: [] });
  await expect(page.getByTestId('order-done')).toContainText('Buyurtma yaratildi');
  await expect(page.getByTestId('order-done-duplicates')).toHaveCount(0);
  const orders = [...orderStore().orders.values()].filter((order) => order.leadId === FIRST || order.leadId === SECOND);
  expect(orders.map((order) => order.leadId)).toEqual([FIRST]);
});

test('«Takror» plitkasi (Alt+7): bog‘langan ariza nomzod, natija nomi hamma joyda «Takror» — xom kod yo‘q', async ({ page }) => {
  seedMockLinkedLeads({ booked: true });
  await signIn(page);
  await goOnline(page);
  await openNodira(page, SECOND);
  await expect(tile(page, /Takror/)).toBeVisible();
  await page.keyboard.press('Alt+7');
  await expect(dialog(page).getByTestId('duplicate-candidate')).toContainText(`${FIRST} · Sahifa k7m2qa`);
  await expect(dialog(page)).toContainText('boshqa sahifadan, shu mahsulot');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);

  // «Mening qo'ng'iroqlarim» (kunduzgi namuna, FE-34 dagidek soat 14:37): natija «Takror» (xom `DUPLICATE` emas).
  const now = Date.parse(`${tashkentDate()}T14:37:00+05:00`);
  setMockOperatorCallsMoment(now);
  await page.clock.setFixedTime(now);
  await page.goto('/operator/calls');
  await expect(page.getByTestId('operator-call-play').first()).toBeVisible();
  // «Takror» — «Yaroqsiz» guruhida (natija filtri o'zgarmagan: dublikat yaroqli lidga kirmaydi).
  await page.getByRole('combobox', { name: 'Natija:' }).selectOption({ label: 'Yaroqsiz' });
  const duplicateRow = page.getByTestId('operator-calls-page').getByRole('row').filter({ hasText: 'Takror' }).first();
  await expect(duplicateRow).toBeVisible();
  await expect(duplicateRow.getByRole('cell').nth(5)).toHaveText('YaroqsizTakror');
  await expect(page.getByTestId('operator-calls-page')).not.toContainText(/DUPLICATE|Oldin ham ariza bergan/);
});

test('409 LINKED_LEAD_CONFIRMED: ikkinchi oynada bog‘langan ariza tasdiqlangan — karta yopiladi, sabab ko‘rinadi', async ({ page }) => {
  seedMockLinkedLeads({ booked: true });
  await signIn(page);
  await goOnline(page);
  const dto = await openNodira(page, FIRST);
  expect(dto.linkedLeads?.map((item) => item.id)).toEqual([SECOND]);
  // Boshqa oyna: mijoz p3v9tx sahifasini tanladi — L-1302 tasdiqlandi, L-1301 server tomonidan «Takror».
  const address = await api(page, 'PATCH', `/operator/leads/${SECOND}/address`, { regionSoato: '1726', districtSoato: '1726266', addressLine: '19-mavze, 4-uy, 27-xonadon', whereDeliver: 'CENTER' });
  expect(address.status).toBe(200);
  const confirmed = await api(page, 'POST', `/operator/leads/${SECOND}/result`, { outcome: 'CONFIRMED', quantity: 1 });
  expect(confirmed).toMatchObject({ status: 200, data: { status: 'CONFIRMED', closedAsDuplicate: [FIRST] } });

  await page.keyboard.press('Alt+6');
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith(`/operator/leads/${FIRST}/result`)),
    dialog(page).getByRole('button', { name: /Yaroqsiz deb saqlash/ }).click(),
  ]);
  expect(response.status()).toBe(409);
  expect(await response.json()).toMatchObject({ errorCode: 'LINKED_LEAD_CONFIRMED', confirmedLeadId: SECOND });
  await expect(page.getByText('Mijoz boshqa arizasini tasdiqlagan')).toBeVisible();
  await expect(page.getByText(`${FIRST} · Nodira «Takror» bilan yopildi: ${SECOND} tasdiqlangan.`)).toBeVisible();
  await expect(card(page)).toHaveCount(0);
});

test('mock = backend qoidalari: 400 (class-validator xabarlari), 404 boshqa operator, 403 operator bo‘lmagan rol', async ({ page, browser }) => {
  seedMockLinkedLeads({ booked: true });
  await signIn(page);
  await goOnline(page);
  const missing = await api(page, 'POST', `/operator/leads/${SECOND}/result`, { outcome: 'DUPLICATE' });
  expect(missing).toMatchObject({ status: 400, errorCode: 'VALIDATION_ERROR', message: ['duplicateOfLeadId avvalgi lid ID si majburiy'] });
  for (const target of [SECOND, 'L-0912', 'L-9999']) {
    // O'zi, boshqa mahsulotdagi oldingi lid, umuman yo'q lid.
    const wrong = await api(page, 'POST', `/operator/leads/${SECOND}/result`, { outcome: 'DUPLICATE', duplicateOfLeadId: target });
    expect(wrong).toMatchObject({ status: 400, errorCode: 'VALIDATION_ERROR', message: ['duplicateOfLeadId shu raqam va mahsulotdagi boshqa lid bo‘lishi kerak'] });
  }
  // Natija faqat o'z bronida: navbatdagi (bron qilinmagan) lid — 404.
  const notMine = await api(page, 'POST', '/operator/leads/L-1287/result', { outcome: 'DUPLICATE', duplicateOfLeadId: 'L-1203' });
  expect(notMine).toMatchObject({ status: 404, errorCode: 'NOT_FOUND' });

  const seller = await browser.newContext({ viewport: DESKTOP });
  await installMockApi(seller, { reset: false });
  const sellerPage = await seller.newPage();
  await signIn(sellerPage, '900000001');
  const denied = await api(sellerPage, 'GET', `/operator/leads/${SECOND}`);
  expect(denied).toMatchObject({ status: 403, errorCode: 'FORBIDDEN' });
  const deniedResult = await api(sellerPage, 'POST', `/operator/leads/${SECOND}/result`, { outcome: 'DUPLICATE', duplicateOfLeadId: FIRST });
  expect(deniedResult).toMatchObject({ status: 403, errorCode: 'FORBIDDEN' });
  await seller.close();
});

test('TC3 + mezon 2: rad etilgan oldingi lid kartada — sana, mahsulot, «Rad etildi» va rad sababi', async ({ page }) => {
  await signIn(page);
  await goOnline(page);
  // Aziza: bog'langan ariza yo'q — blok va belgi chiqmaydi, karta avvalgidek; oldingi lid 13 kun oldin «Qimmat».
  const response = page.waitForResponse((r) => r.url().endsWith('/api/v1/operator/leads/L-1284') && r.request().method() === 'GET');
  await page.getByRole('region', { name: 'Navbat' }).getByRole('button', { name: /^Aziza L-1284\b/ }).click();
  const aziza = ((await (await response).json()) as { data: CardDto }).data;
  expect(aziza.linkedLeads).toEqual([]);
  const rejected = aziza.previousLeads.find((item) => item.id === 'L-0736');
  expect(rejected).toMatchObject({ status: 'REJECTED', rejectReason: 'TOO_EXPENSIVE' });
  await expect(card(page).getByTestId('linked-leads')).toHaveCount(0);
  await expect(card(page).getByTestId('linked-badge')).toHaveCount(0);
  const azizaRows = card(page).getByTestId('previous-leads');
  await expect(azizaRows).toContainText(dayOf(String(rejected?.createdAt)));
  await expect(azizaRows).toContainText(String(rejected?.productName));
  await expect(azizaRows).toContainText('Rad etildi');
  await expect(azizaRows).toContainText('«Qimmat»');
});

test('900 px: bog‘langan arizalar bloki sig‘adi, «Mijoz shuni tanladi» bosiladi', async ({ page }) => {
  await page.setViewportSize(TABLET);
  seedMockLinkedLeads({ booked: true });
  await signIn(page);
  await goOnline(page);
  await openNodira(page, SECOND);
  await expect(linked(page)).toBeVisible();
  const box = await chooseButton(page, FIRST).boundingBox();
  const area = await linked(page).boundingBox();
  expect(box && area && box.x + box.width <= area.x + area.width + 1).toBe(true);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await chooseButton(page, FIRST).click();
  await expect(dialog(page).getByTestId('duplicate-candidate')).toContainText(FIRST);
});

test.describe('telefon (390 px, masofadan)', () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true, userAgent: IPHONE_UA });

  test('bog‘langan arizalar va «Mijoz shuni tanladi» — gorizontal siljish yo‘q, tugma 44 px', async ({ page }) => {
    configureMockTelephony({ phoneReveal: true });
    setMockOperatorPhone('U-0003', 'MOBILE', '+998904123715', 'U-0007');
    setMockRemoteAllowed('U-0003', true);
    seedMockLinkedLeads({ booked: true });
    await signIn(page);
    await page.getByRole('button', { name: 'Onlayn bo‘lish' }).click();
    await openNodira(page, SECOND);
    await expect(card(page).getByTestId('linked-notice')).toBeVisible();
    const button = chooseButton(page, FIRST);
    await button.scrollIntoViewIfNeeded();
    const box = await button.boundingBox();
    expect(box && box.height >= 44).toBe(true);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
});
