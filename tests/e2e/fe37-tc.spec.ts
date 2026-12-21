import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { openStaffLogin } from './support/auth';
import { fixClock } from './support/clock';
import { installMockApi } from './support/mockApi';

/**
 * FE-37 «Admin: Elchi posilkalari navbati, webhooklar va integratsiya jurnali» — kartadagi TC1–5 va qabul mezoni
 * («navbatda qolgan posilka xatosi bilan ko‘rinadi»), dizayn holatlari (admin-elchi-posilkalar, admin-integratsiya-
 * jurnali): API ishlamayapti, yaratish xatosi, backend hozirgi shakli, bo'sh, viloyatlarni sinxronlash, telefon.
 * Ssenariy — `mockIntegrationScenario` (default | empty | down | failed | legacy), jurnal — `mockJournalScenario`.
 */
fixClock();
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  test.setTimeout(60_000);
  await installMockApi(context);
});

async function scenario(context: BrowserContext, cookies: Record<string, string>) {
  await context.addCookies(Object.entries(cookies).map(([name, value]) => ({ name, value, url: test.info().project.use.baseURL })));
}

async function signIn(page: Page, phone = '900000007') {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

const queueRow = (page: Page, order: string) => page.getByTestId('queue-table').locator(`tr[data-order="${order}"]`);
const webhooks = (page: Page) => page.getByTestId('webhooks-table');

test('TC1: Elchi 500 qaytardi — posilka navbatda xato javobi bilan ko‘rinadi; 400 — «Xato» va qayta yuborish', async ({ page, context }) => {
  await scenario(context, { mockIntegrationScenario: 'down' });
  await signIn(page);
  await page.goto('/admin/integrations?tab=queue');

  // API ishlamayapti banneri va KPI (holatlar №2).
  await expect(page.getByTestId('elchi-down-banner')).toContainText('Elchi API javob bermayapti');
  await expect(page.getByTestId('elchi-down-banner')).toContainText('Yaratish navbatidagi 5 posilka navbatda');
  await expect(page.getByTestId('kpi-queue')).toHaveAttribute('data-tone', 'danger');
  await expect(page.getByTestId('kpi-queue')).toContainText('5');

  const row = queueRow(page, '1192');
  await expect(row).toContainText('L-1192');
  await expect(row.getByTestId('queue-error')).toHaveText('500 · Internal Server Error');
  await expect(row).toContainText('Navbatda');
  await expect(row).toContainText('keyingi urinish — avtomatik');
  await expect(queueRow(page, '1188').getByTestId('queue-error')).toHaveText('vaqt tugadi (15 s)');
  await expect(page.getByText('5xx va vaqt tugashi — vaqtinchalik')).toBeVisible();

  // 400 — Elchi rad etdi: «Xato», backend xato matni va «Qayta yuborish».
  await context.clearCookies({ name: 'mockIntegrationScenario' });
  await scenario(context, { mockIntegrationScenario: 'failed' });
  await page.reload();
  await expect(page.getByTestId('create-failed-banner')).toContainText('1 ta posilka yaratilmadi — L-1188');
  const failed = queueRow(page, '1188');
  await expect(failed).toHaveAttribute('data-tone', 'danger');
  await expect(failed).toContainText('Xato');
  await expect(failed).toContainText('qo‘lda tekshirish kerak');
  await expect(failed.getByTestId('queue-error')).toContainText('400 · Manzil Elchi ro‘yxatida topilmadi (district_id)');

  await failed.getByRole('button', { name: 'Qayta yuborish' }).click();
  const dialog = page.getByTestId('resend-dialog');
  await expect(dialog).toContainText('Posilkani qayta yuborish');
  await expect(dialog.getByTestId('resend-last-answer')).toContainText('ELCHI_REJECTED: Manzil Elchi ro‘yxatida topilmadi (district_id)');
  await expect(dialog).toContainText('266 000 so‘m');
  await dialog.getByRole('button', { name: 'Qayta yuborish' }).click();
  await expect(page.getByText('L-1188 qayta yuborildi')).toBeVisible();
  await expect(queueRow(page, '1188')).toContainText('Navbatda');
});

test('Mezon: navbatda qolgan posilka xatosi bilan ko‘rinadi — backend hozirgi shakli (xato buyurtma kartasidan)', async ({ page, context }) => {
  await scenario(context, { mockIntegrationScenario: 'legacy' });
  await signIn(page);
  const parcelRequests: string[] = [];
  page.on('request', (request) => { if (/\/admin\/orders\/\d+$/.test(new URL(request.url()).pathname)) parcelRequests.push(new URL(request.url()).pathname); });
  await page.goto('/admin/integrations');

  // Xulosa (taklif) yo'q — KPI backend sonlaridan, «Diqqat talab qiladi» yashirin; «Elchi’da» tabi hammasini ko'rsatadi.
  await expect(page.getByTestId('kpi-api')).toHaveCount(0);
  await expect(page.getByTestId('kpi-elchi')).toContainText('Elchi’da yaratilgan');
  await expect(page.getByTestId('attention-card')).toHaveCount(0);
  await expect(page.getByTestId('view-dropped')).toBeVisible();
  await expect(page.getByTestId('kpi-queue')).toContainText('2');

  await page.getByRole('tab', { name: /Yaratish navbati/ }).click();
  await expect(page).toHaveURL(/tab=queue/);
  const failed = queueRow(page, '1188');
  await expect(failed).toContainText('Xato');
  await expect(failed.getByTestId('queue-error')).toHaveText('Elchi rad etdi: Manzil Elchi ro‘yxatida topilmadi (district_id)');
  const pending = queueRow(page, '1189');
  await expect(pending).toContainText('Navbatda');
  await expect(pending).toContainText('Elchi javobi hali yo‘q');
  expect(parcelRequests).toEqual(expect.arrayContaining(['/api/v1/admin/orders/1188', '/api/v1/admin/orders/1189']));
  // Ro'yxatda yo'q ustunlar yashirin, «Urinish» yo'q.
  await expect(page.getByTestId('queue-table').getByRole('columnheader', { name: 'Urinish' })).toHaveCount(0);

  // Qidiruv serverda yo'q (400 → parametrsiz): oxirgi posilkalar ichidan buyurtma raqami bo'yicha, halol izoh bilan.
  await page.getByRole('tab', { name: /Hammasi/ }).click();
  await page.getByLabel('Buyurtma, trek yoki mijoz bo‘yicha qidirish').fill('L-1189');
  await expect(page.getByTestId('search-note')).toContainText('Qidiruv oxirgi');
  await expect(page.getByTestId('parcels-table').locator('tbody tr')).toHaveCount(1);
  await expect(page.getByTestId('parcels-table').locator('tr[data-order="1189"]')).toBeVisible();
});

test('TC2: webhook tarixi buyurtma raqami bo‘yicha qidiriladi — server `orderId` parametri bilan', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/integrations');
  await expect(webhooks(page).getByRole('row')).toHaveCount(11);

  const requests: URL[] = [];
  page.on('request', (request) => { const url = new URL(request.url()); if (url.pathname.endsWith('/admin/integration/webhooks')) requests.push(url); });
  await page.getByLabel('Posilka:').fill('L-1183');
  await expect(webhooks(page).getByRole('row')).toHaveCount(3);
  await expect(webhooks(page)).toContainText('Orqaga — rad');
  await expect(webhooks(page).getByRole('row').nth(1)).toContainText('L-1183');
  await expect.poll(() => requests.at(-1)?.searchParams.get('orderId')).toBe('1183');
  await expect(page).toHaveURL(/posilka=L-1183/);

  // Natija chipi + boshqa buyurtma — bo'sh holat; noto'g'ri matn — so'rov yuborilmaydi.
  await page.getByLabel('Posilka:').fill('L-9999');
  await expect(page.getByTestId('webhooks-empty')).toContainText('L-9999 bo‘yicha Elchi’dan webhook kelmagan.');
  await page.getByLabel('Posilka:').fill('Aziz');
  await expect(page.getByTestId('webhooks-empty')).toContainText('Buyurtma raqamini kiriting');

  // Qator menyusidagi «Webhooklar» — shu posilka bo'yicha filtr.
  await page.getByRole('button', { name: 'Posilka filtrini tozalash' }).click();
  // Tozalash URL ga yozilib, ro'yxat to'liq qaytguncha kutiladi: yuklangan CI da menyu undan oldin bosilsa,
  // kechikkan tozalash keyingi filtrni bosib ketardi (QA da odam tezligida bunday bo'lmaydi).
  await expect(page.getByLabel('Posilka:')).toHaveValue('');
  await expect(page).not.toHaveURL(/posilka=/);
  await expect(webhooks(page).getByRole('row')).toHaveCount(11);
  await page.getByRole('button', { name: 'L-1166 amallari' }).click();
  await page.getByRole('menuitem', { name: 'Webhooklar' }).click();
  await expect(page.getByLabel('Posilka:')).toHaveValue('L-1166');
  await expect.poll(() => requests.at(-1)?.searchParams.get('orderId')).toBe('1166');
  await expect(webhooks(page).getByRole('row').nth(1)).toContainText('on the road');
});

test('TC3: nazoratchi — sahifa 403, server ham 403 qaytaradi', async ({ page }) => {
  await signIn(page, '900000004');
  await page.goto('/admin/integrations');
  await expect(page.getByTestId('forbidden-page')).toBeVisible();
  await expect(page.getByTestId('parcels-table')).toHaveCount(0);
  for (const path of ['/api/v1/admin/integration/shipments', '/api/v1/admin/integration/webhooks?orderId=1183']) {
    const status = await page.evaluate(async (url) => (await fetch(url, { credentials: 'include' })).status, path);
    expect(status).toBe(403);
  }
  const sync = await page.evaluate(async () => (await fetch('/api/v1/admin/integration/geo/sync', { method: 'POST', credentials: 'include' })).status);
  expect(sync).toBe(403);
  await page.goto('/admin/integrations/journal');
  await expect(page.getByTestId('forbidden-page')).toBeVisible();
});

test('TC4: takroriy webhook — jurnalda «Dublikat», holat o‘zgarmaydi', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/integrations?tab=all&q=L-1166');
  const body = JSON.stringify({ event_id: 'evt-tc4-1166', type: 'shipment.status_changed', external_order_id: 'mp-order:1166', shipment_id: '881166', status: 'sold', occurred_at: new Date(Date.now() - 60_000).toISOString() });
  const send = () => page.evaluate(async (payload) => {
    const response = await fetch('/api/v1/webhooks/elchi', { method: 'POST', headers: { 'content-type': 'application/json', 'x-elchi-signature': 'mock-signature' }, body: payload });
    return { status: response.status, body: await response.json() as unknown };
  }, body);
  const first = await send();
  expect(first.status).toBe(201);
  expect(first.body).toMatchObject({ received: true, result: 'APPLIED', status: 'DELIVERED' });
  const second = await send();
  expect(second.status).toBe(201);
  expect(second.body).toMatchObject({ received: true, duplicate: true });

  await page.getByLabel('Posilka:').fill('L-1166');
  const rows = webhooks(page).getByRole('row');
  await expect(rows.nth(1)).toContainText('Dublikat');
  await expect(rows.nth(1)).toContainText('o‘zgarish yo‘q');
  await expect(rows.nth(1)).toContainText(/dagi event_id bilan bir xil/);
  await expect(rows.nth(2)).toContainText('Qo‘llandi');
  await expect(rows.nth(2)).toContainText('Yetkazildi');

  // Dublikat holatni o'zgartirmadi: posilka bir marta «Yetkazildi» bo'ldi; uchinchi marta ham shunday.
  const third = await send();
  expect(third.body).toMatchObject({ duplicate: true });
  await page.reload();
  const parcel = page.getByTestId('parcels-table').locator('tr[data-order="1166"]');
  await expect(parcel).toContainText('Yetkazildi');
  // L-1166 filtri: ikkinchi va uchinchi yuborish — 2 ta dublikat (L-1157 dagi seed dublikat sanalmaydi).
  await expect(page.getByRole('button', { name: /Dublikat/ })).toHaveText(/Dublikat\s*2$/);

  // Tana oynasi: dublikat izohi va sirsiz JSON.
  await webhooks(page).getByRole('row').nth(1).getByRole('button', { name: /webhook tanasi/ }).click();
  const detail = page.getByTestId('webhook-detail');
  await expect(detail).toContainText('Shu event_id');
  await expect(detail).toContainText('ikkinchi marta ishlanmadi, holat o‘zgarmadi');
  await expect(detail.getByTestId('webhook-json')).toContainText('"eventId": "evt-tc4-1166"');
  await expect(detail).toContainText('tekshirildi · ••••••••');
});

test('TC5: xato postback jurnalda javob kodi bilan — «Xato», 500, 5 / 5; qayta yuborish', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/integrations/journal');
  await expect(page.getByTestId('channel-POSTBACK')).toContainText('Qayta urinishda');
  await expect(page.getByTestId('postback-retry-banner')).toContainText('Sherzod A. trekeri javob bermayapti');

  await page.getByRole('button', { name: /^Xato/ }).click();
  await expect(page).toHaveURL(/holat=FAILED/);
  const row = page.getByTestId('deliveries-table').locator('tr[data-delivery="D-1121"]');
  await expect(row).toContainText('L-1121');
  await expect(row.getByTestId('delivery-code')).toHaveText('500');
  await expect(row).toContainText('5 / 5');
  await expect(row.getByTestId('delivery-state')).toHaveText('Xato');
  await expect(row).toContainText('5 urinish tugadi');
  await expect(page.getByText('Postback xatosi: treker 5 marta javob bermadi')).toBeVisible();

  await row.getByRole('button', { name: /so‘rov va javob/ }).click();
  const detail = page.getByTestId('delivery-detail');
  await expect(detail).toContainText('Postback · HMAC imzo');
  await expect(detail).toContainText('5-urinish');
  await expect(detail).toContainText('500 · Internal Server Error');
  await expect(detail).toContainText('•••••••• · sir ko‘rsatilmaydi');
  await page.getByRole('button', { name: 'Hozir qayta yuborish' }).click();
  const dialog = page.getByTestId('retry-delivery-dialog');
  await expect(dialog).toContainText('Sotuvchi trekeriga — Jasur T.');
  await expect(dialog).toContainText('5 / 5');
  await dialog.getByRole('button', { name: 'Qayta yuborish' }).click();
  await expect(page.getByText('Postback qayta yuborildi')).toBeVisible();
  await expect(page.getByText(/L-1121 · Rad etildi — 1-urinish 200/)).toBeVisible();
  await expect(page.getByTestId('deliveries-empty')).toContainText('Filtr bo‘yicha yozuv yo‘q');
});

test('Jurnal: backendda yo‘q — halol «ulanmagan» holati; karta to‘lovi va DLQ xatolari', async ({ page, context }) => {
  await scenario(context, { mockJournalScenario: 'off' });
  await signIn(page);
  await page.goto('/admin/integrations/journal');
  await expect(page.getByTestId('journal-off')).toContainText('Integratsiya jurnali hali ulanmagan');

  await context.clearCookies({ name: 'mockJournalScenario' });
  await scenario(context, { mockJournalScenario: 'failed' });
  await page.reload();
  await expect(page.getByTestId('card-payouts')).toContainText('Humo ···· 4417');
  await expect(page.getByTestId('card-payouts')).toContainText('990 000 so‘m');
  await expect(page.getByTestId('card-payouts')).toContainText('1 000 000 so‘m balansga qaytdi');
  const dlq = page.getByTestId('dlq');
  await expect(dlq).toContainText('order.status.changed');
  await dlq.getByRole('button', { name: 'Qayta yuborish · 2' }).click();
  const dialog = page.getByTestId('dlq-dialog');
  await expect(dialog).toContainText('2 ta xabar tanlangan');
  await dialog.getByRole('button', { name: 'Qayta yuborish · 2' }).click();
  await expect(page.getByText('2 ta DLQ xabari qayta yuborildi')).toBeVisible();
  await expect(page.getByTestId('dlq')).toHaveCount(0);
});

test('Holatni yangilash: Elchi’dan yangi holat qo‘llanadi; API ishlamasa — oynada xato', async ({ page, context }) => {
  await signIn(page);
  await page.goto('/admin/integrations');
  await page.getByRole('button', { name: 'L-1144 amallari' }).click();
  await page.getByRole('menuitem', { name: 'Holatni yangilash' }).click();
  const dialog = page.getByTestId('refresh-dialog');
  await expect(dialog).toContainText('Holatni yangilash — L-1144');
  await dialog.getByRole('button', { name: 'Holatni yangilash' }).click();
  await expect(page.getByText('L-1144 — Yetkazildi')).toBeVisible();
  await expect(page.getByTestId('refresh-dialog')).toHaveCount(0);
  await expect(webhooks(page).getByRole('row').nth(1)).toContainText('admin «Holatni yangilash» so‘rovi');

  await scenario(context, { mockIntegrationScenario: 'down' });
  await page.reload();
  await page.getByRole('button', { name: 'L-1166 amallari' }).click();
  await page.getByRole('menuitem', { name: 'Holatni yangilash' }).click();
  await page.getByTestId('refresh-dialog').getByRole('button', { name: 'Holatni yangilash' }).click();
  await expect(page.getByTestId('refresh-error')).toContainText('Elchi javob bermadi');
  await expect(page.getByTestId('refresh-dialog').getByRole('button', { name: 'Qayta urinish' })).toBeVisible();
});

test('Viloyatlarni sinxronlash: natija toastda; Elchi javob bermasa — oynada xato, ro‘yxat o‘zgarmaydi', async ({ page, context }) => {
  await signIn(page);
  await page.goto('/admin/integrations');
  await page.getByRole('button', { name: 'Viloyatlarni sinxronlash' }).click();
  const dialog = page.getByTestId('geo-sync-dialog');
  await expect(dialog).toContainText('mavjud ro‘yxat o‘zgarmaydi');
  await dialog.getByRole('button', { name: 'Sinxronlash' }).click();
  await expect(page.getByText('Viloyatlar sinxronlandi')).toBeVisible();
  await expect(page.getByText('14 viloyat, 181 tuman · qo‘shildi 2, yangilandi 3, o‘chirildi 0.')).toBeVisible();

  await scenario(context, { mockGeoSync: 'fail' });
  await page.getByRole('button', { name: 'Viloyatlarni sinxronlash' }).click();
  await page.getByTestId('geo-sync-dialog').getByRole('button', { name: 'Sinxronlash' }).click();
  await expect(page.getByTestId('geo-sync-error')).toContainText('Elchi geo ro‘yxati bo‘sh qaytdi; mavjud cache o‘zgartirilmadi');
});

test('Bo‘sh holat: posilka va webhook yo‘q, API ulanmagan', async ({ page, context }) => {
  await scenario(context, { mockIntegrationScenario: 'empty' });
  await signIn(page);
  await page.goto('/admin/integrations');
  await expect(page.getByTestId('kpi-api')).toContainText('Ulanmagan');
  await expect(page.getByTestId('parcels-empty')).toContainText('Hali posilka yo‘q');
  await expect(page.getByTestId('webhooks-empty')).toContainText('Webhook kelmagan');
});

test.describe('telefon 360', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('gorizontal aylantirish yo‘q; posilka amallari varag‘i; webhook — alohida sahifa', async ({ page }) => {
    await signIn(page);
    await page.goto('/admin/integrations');
    await expect(page.getByRole('button', { name: /L-1081 · .* — amallar/ })).toBeVisible();
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await overflow()).toBeLessThanOrEqual(0);

    await page.getByRole('button', { name: /L-1144 · .* — amallar/ }).click();
    const sheet = page.getByTestId('parcel-actions');
    await expect(sheet.getByRole('menuitem', { name: 'Holatni yangilash' })).toBeEnabled();
    await sheet.getByRole('menuitem', { name: 'Webhooklar' }).click();
    await expect(page.getByLabel('Posilka:')).toHaveValue('L-1144');

    await page.getByLabel('Posilka:').fill('L-1183');
    await page.getByRole('button', { name: /L-1183, .* — webhookni ochish/ }).first().click();
    await expect(page).toHaveURL(/\/admin\/integrations\/webhooks\//);
    await expect(page.getByTestId('webhook-detail')).toContainText('Tana — sirsiz');
    expect(await overflow()).toBeLessThanOrEqual(0);

    await page.goto('/admin/integrations/journal');
    await expect(page.getByTestId('channel-POSTBACK')).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(0);

    // Telefon: «So‘rov va javob» — alohida sahifa, uzun URL/javob ham sig'adi.
    await page.getByRole('button', { name: 'L-1121, Postback — so‘rov va javob' }).click();
    await expect(page).toHaveURL(/\/admin\/integrations\/journal\/D-1121/);
    await expect(page.getByTestId('delivery-detail')).toContainText('500 · Internal Server Error');
    expect(await overflow()).toBeLessThanOrEqual(0);
  });
});
