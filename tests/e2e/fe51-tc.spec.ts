import { readFile } from 'node:fs/promises';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { addMockSettlement, paymentsStore } from '../../src/mocks/fixtures/wholesalerPayments';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { setMockPaymentsClock } from '../../src/mocks/handlers/wholesalerPayments';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-51 «Moliya: optoviklar bilan haftalik hisob-kitob, akt va optovik e’tirozlari» (MOL-7; BE-33, BE-46, BE-47):
 * TC1 — optovik e'tirozi moliya ro'yxatida, moliya javobi optovik aktida; TC2 — «To‘landi» → optovikka bitta «Pul
 * o‘tkazildi»; TC3 — bank fayli qatorlari soni to'lanadigan aktlar soniga teng; mezon 1 — akt summasi optovik
 * kabinetidagi bilan bir xil. Rollar: OPERATOR, optovik va ADMIN moliya sahifasiga kirmaydi, ADMIN javob yoza olmaydi.
 * Vaqt: 14.01.2027 14:37 (Toshkent, payshanba) — `run` davri 04.01–10.01.2027.
 */
const NOW = Date.parse('2027-01-14T09:37:00Z');
const VIEWPORT = { width: 1440, height: 1000 };
const FINANCE = '900000006';
const ADMIN = '900000007';
const SUPERADMIN = '900000008';
const OPERATOR = '900000003';
const PATH = '/finance/wholesaler-settlements';

test.use({ viewport: VIEWPORT });

test.beforeEach(async ({ context, page }) => {
  test.setTimeout(60_000);
  await installMockApi(context);
  await page.clock.setFixedTime(NOW);
  setMockPaymentsClock(NOW);
});

const money = (value: number) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const toast = (page: Page, title: string) => page.locator('.ant-notification-notice').filter({ hasText: title });

async function staffSignIn(page: Page, phone: string) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Ikkinchi rol (optovik yoki moliya) — o'sha mock bazasi bilan alohida kontekstda. */
async function otherPage(browser: Browser, signIn: (page: Page) => Promise<void>) {
  const context = await browser.newContext({ viewport: VIEWPORT });
  await installMockApi(context, { reset: false });
  const page = await context.newPage();
  await page.clock.setFixedTime(NOW);
  await signIn(page);
  return { context, page };
}

/** Optovik (Namuna Savdo MChJ, 7) — SMS kod bilan. */
async function wholesalerSignIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill('900000002');
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/wholesaler$/);
}

/** Sessiya cookie'si bilan API (brauzer orqali — mock ushlaydi). */
async function api<T>(page: Page, path: string, init?: { method: string; body?: string }): Promise<{ status: number; data: T; message: unknown }> {
  return page.evaluate(async ([url, options]) => {
    const response = await fetch(url, options ? { method: options.method, body: options.body, headers: { 'Content-Type': 'application/json' } } : undefined);
    const json = (await response.json()) as { data: T; message: unknown };
    return { status: response.status, data: json.data, message: json.message };
  }, [path, init ?? null] as const);
}

/** AS-0001 (Namuna Savdo, 04.01–10.01.2027): 3 buyurtma 400 000 so'm. */
function as0001WithItems() {
  Object.assign(paymentsStore.settlements[0], {
    totalAmount: 400_000,
    items: [
      { orderId: '1188', productId: '501', quantity: 1, amount: 140_000, deliveredAt: '2026-12-30T06:20:00.000Z' },
      { orderId: '1187', productId: '504', quantity: 2, amount: 120_000, deliveredAt: '2026-12-30T08:05:00.000Z' },
      { orderId: '1179', productId: '501', quantity: 1, amount: 140_000, deliveredAt: '2026-12-31T10:40:00.000Z' },
    ],
  });
}

const row = (page: Page, id: string) => page.locator(`[data-testid="fws-row"][data-id="${id}"]`);

test('TC1 Optovik e’tiroz yubordi → moliya ro‘yxatida; javob yozilgach optovikda ko‘rindi', async ({ page, browser }) => {
  as0001WithItems();
  const comment = 'L-1187 bo‘yicha 2 dona emas, 1 dona yetkazilgan — summani tekshiring';
  const answer = 'Tekshirdik: L-1187 da 2 dona yetkazilgan, kuryer imzosi bor. Summa to‘g‘ri.';

  // Optovik o'z kabinetidan e'tiroz yuboradi (FE-24 oynasi)
  const wholesaler = await otherPage(browser, wholesalerSignIn);
  await wholesaler.page.goto('/wholesaler/payments/acts/1');
  await wholesaler.page.getByTestId('act-dispute').click();
  await wholesaler.page.getByRole('dialog').getByRole('textbox').fill(comment);
  await wholesaler.page.getByRole('dialog').getByRole('button', { name: 'Yuborish', exact: true }).click();
  await expect(wholesaler.page.getByTestId('act-thread')).toContainText(comment);

  // Moliya ro'yxatida: e'tirozlar kartasi va akt qatorida «E’tiroz — javob kutilmoqda»
  await staffSignIn(page, FINANCE);
  await page.goto(PATH);
  const dispute = page.getByTestId('fws-dispute');
  await expect(dispute).toHaveCount(1);
  await expect(dispute).toContainText('AS-0001');
  await expect(dispute).toContainText(comment);
  await expect(dispute).toContainText('Optovik #7');
  await expect(row(page, '1').getByTestId('fws-response')).toHaveAttribute('data-kind', 'open');

  // Javob — oynada; 3 belgidan kam — yuborilmaydi
  await dispute.getByTestId('fws-dispute-answer').click();
  const dialog = page.getByTestId('fws-answer-dialog');
  await expect(dialog).toContainText(comment);
  await dialog.getByRole('textbox', { name: 'Javob' }).fill('ok');
  await dialog.getByRole('button', { name: 'Javobni yuborish' }).click();
  await expect(dialog).toContainText('Javob kamida 3 belgi bo‘lsin');
  expect(paymentsStore.settlements[0].disputes[0].status).toBe('OPEN');
  await dialog.getByRole('textbox', { name: 'Javob' }).fill(answer);
  await dialog.getByRole('button', { name: 'Javobni yuborish' }).click();
  await expect(toast(page, 'Javob yuborildi')).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('fws-disputes')).toContainText('Ochiq e’tiroz yo‘q.');
  await expect(page.getByTestId('fws-disputes')).toContainText('1 ta e’tirozga javob berilgan');
  await expect(row(page, '1').getByTestId('fws-response')).toHaveAttribute('data-kind', 'answered');

  // Akt sahifasida — e'tiroz va javob
  await row(page, '1').getByRole('link', { name: 'AS-0001' }).click();
  await expect(page).toHaveURL(`${PATH}/1`);
  await expect(page.getByTestId('fws-thread-answer')).toContainText(answer);
  await expect(page.getByTestId('fws-reply')).toHaveCount(0);

  // Optovik kabinetida javob ko'rinadi
  await wholesaler.page.reload();
  const thread = wholesaler.page.getByTestId('act-thread');
  await expect(thread).toContainText('Moliya javobi');
  await expect(thread).toContainText(answer);
  await wholesaler.context.close();
});

test('TC1: ochiq e’tirozga javob akt sahifasida ham yoziladi; ikkinchi javob — server 409 matni', async ({ page }) => {
  as0001WithItems();
  paymentsStore.settlements[0].disputes.push({
    id: '41', settlementId: '1', settlementNumber: 'AS-0001', wholesalerId: '7', comment: 'Termos narxi boshqa edi', createdBy: 'U-0002',
    createdAt: '2027-01-14T06:10:00.000Z', status: 'OPEN', answer: null, answeredBy: null, answeredAt: null,
  });
  await staffSignIn(page, FINANCE);
  await page.goto(`${PATH}/1`);
  await expect(page.getByTestId('fws-act')).toHaveAttribute('data-status', 'READY');
  await expect(page.getByTestId('fws-response')).toHaveAttribute('data-kind', 'open');
  const reply = page.getByTestId('fws-reply');
  await reply.getByRole('textbox', { name: 'Javob' }).fill('Narx shartnoma bo‘yicha 60 000 so‘m.');
  // Boshqa moliyachi shu orada javob berdi
  Object.assign(paymentsStore.settlements[0].disputes[0], { status: 'ANSWERED', answer: 'Boshqa javob', answeredBy: 'U-0008', answeredAt: '2027-01-14T09:00:00.000Z' });
  await reply.getByTestId('fws-reply-send').click();
  // 409 — server matni xabarda; akt yangilanadi: forma yopiladi, boshqa javob ko'rinadi
  await expect(toast(page, 'Javob yuborilmadi')).toContainText('E’tirozga allaqachon javob berilgan');
  await expect(page.getByTestId('fws-reply')).toHaveCount(0);
  await expect(page.getByTestId('fws-thread-answer')).toContainText('Boshqa javob');
});

test('TC2 «To‘landi» → optovikka «Pul o‘tkazildi» xabari: bitta, takror bosilsa ham', async ({ page, browser }) => {
  addMockSettlement({
    id: '2', number: 'AS-000002', periodStart: '2026-12-28', periodEnd: '2027-01-03', status: 'EXPORTED', totalAmount: 300_000, exportedTotal: 260_000,
    debtDeducted: 40_000, exportedAt: '2027-01-05T06:00:00.000Z',
    items: [{ orderId: '1101', productId: '501', quantity: 2, amount: 300_000, deliveredAt: '2026-12-20T07:00:00.000Z' }],
  });
  const paidNotifications = () => db.notifications.filter((item) => item.userId === 'U-0002' && item.type === 'wholesaler_paid');
  expect(paidNotifications()).toHaveLength(0);

  await staffSignIn(page, FINANCE);
  await page.goto(PATH);
  const registry = page.getByTestId('fws-exported');
  await expect(registry).toContainText('«To‘landi» kutilmoqda: 1 ta akt, 260 000 so‘m');
  // READY akt — «To‘landi» yo'q (faqat bank faylidan keyin)
  await expect(page.locator('[data-testid="fws-exported-row"][data-id="1"]')).toHaveCount(0);
  await registry.locator('[data-testid="fws-exported-row"][data-id="2"]').getByTestId('fws-mark-paid').click();
  const dialog = page.getByTestId('fws-paid-dialog');
  await expect(dialog).toContainText('AS-000002 — to‘landi deb belgilash');
  await expect(dialog).toContainText('260 000 so‘m');
  await dialog.getByRole('button', { name: 'To‘landi', exact: true }).click();
  await expect(toast(page, 'AS-000002 to‘landi')).toBeVisible();
  await expect(registry).toContainText('Bank faylida akt yo‘q');
  await expect(page.getByTestId('fws-tab-PAID')).toContainText('1');

  expect(paymentsStore.settlements.find((item) => item.id === '2')?.status).toBe('PAID');
  expect(paidNotifications()).toHaveLength(1);
  expect(paidNotifications()[0]).toMatchObject({
    title: 'Pul o‘tkazildi',
    body: 'Elchi Market: 2026-12-28 – 2027-01-03 davri uchun 260 000 so‘m o‘tkazildi (akt AS-000002).',
    data: { settlementId: '2', number: 'AS-000002' },
  });

  // Takror «To‘landi» (API) — o'sha natija, ikkinchi xabar yo'q
  const again = await api<{ status: string }>(page, '/api/v1/admin/finance/settlements/2/paid', { method: 'POST' });
  expect(again.status).toBe(200);
  expect(again.data.status).toBe('PAID');
  expect(paidNotifications()).toHaveLength(1);
  // READY akt — 409 (bank faylidan oldin)
  const early = await api(page, '/api/v1/admin/finance/settlements/1/paid', { method: 'POST' });
  expect(early.status).toBe(409);
  expect(early.message).toBe('Akt READY holatida — «To‘landi» faqat bank faylidan keyin');

  // Optovik kabineti: qo'ng'iroqchada bitta «Pul o‘tkazildi», bosilsa — shu akt
  const wholesaler = await otherPage(browser, wholesalerSignIn);
  await wholesaler.page.getByTestId('notification-bell').click();
  const item = wholesaler.page.getByTestId('notification-panel').locator('[data-testid="notification-item"][data-type="wholesaler_paid"]');
  await expect(item).toHaveCount(1);
  await expect(item).toContainText('Pul o‘tkazildi');
  await expect(item).toContainText('260 000 so‘m o‘tkazildi (akt AS-000002)');
  await item.getByRole('link').click();
  await expect(wholesaler.page).toHaveURL('/wholesaler/payments/acts/2');
  await expect(wholesaler.page.getByTestId('act-sum-payout')).toContainText('260 000');
  await wholesaler.context.close();
});

test('TC3 Bank fayli qatorlari soni to‘lanadigan aktlar soniga teng (0 so‘mlik akt kirmaydi)', async ({ page }) => {
  // 04.01–10.01: AS-0001 (Namuna Savdo) — 0 so'm (qaytarish muddati o'tgan sotuv yo'q), AS-000003 (Namuna Farm) — 240 000
  addMockSettlement({
    id: '3', number: 'AS-000003', wholesalerId: '8', periodStart: '2027-01-04', periodEnd: '2027-01-10', totalAmount: 240_000,
    items: [
      { orderId: '1150', productId: '501', quantity: 1, amount: 140_000, deliveredAt: '2026-12-29T07:00:00.000Z' },
      { orderId: '1151', productId: '504', quantity: 1, amount: 100_000, deliveredAt: '2026-12-30T07:00:00.000Z' },
    ],
  });
  await staffSignIn(page, FINANCE);
  await page.goto(PATH);
  await expect(page.getByTestId('fws-head')).toHaveText('2 ta akt bank fayliga tayyor — 240 000 so‘m');
  await expect(page.getByTestId('fws-tab-READY')).toContainText('2');

  await page.getByTestId('fws-bank').click();
  const dialog = page.getByTestId('fws-bank-dialog');
  await expect(dialog.getByTestId('fws-bank-period')).toHaveValue('2027-01-10');
  await expect(dialog.getByTestId('fws-bank-plan')).toContainText('2 ta akt · 240 000 so‘m');
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Faylni yaratish' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('bank-topshiriqnoma_2027-01-14.csv');
  const csv = await readFile(await file.path(), 'utf8');
  const lines = csv.replace(/^\uFEFF/, '').split('\r\n').filter(Boolean);
  // sarlavha + har EXPORTED akt bitta qator
  const exported = paymentsStore.settlements.filter((item) => item.periodEnd === '2027-01-10' && item.status === 'EXPORTED');
  expect(exported.map((item) => item.id)).toEqual(['3']);
  expect(lines).toHaveLength(1 + exported.length);
  expect(lines[0].split(';')).toHaveLength(16);
  expect(lines[1].split(';').slice(1, 2)).toEqual(['AS-000003']);
  expect(lines[1]).toContain(';240000;');
  expect(paymentsStore.settlements.find((item) => item.id === '1')?.status).toBe('VOID');

  await expect(dialog.getByTestId('fws-bank-result')).toContainText('Faylda 1 ta qator · 240 000 so‘m · «Bank faylida» holatida 1 ta akt');
  await expect(dialog.getByTestId('fws-bank-result')).not.toContainText('Diqqat');
  await expect(toast(page, 'Bank fayli yuklandi: 1 ta qator, 240 000 so‘m')).toBeVisible();
  await dialog.getByRole('button', { name: 'Yopish' }).last().click();
  await expect(page.getByTestId('fws-exported')).toContainText('«To‘landi» kutilmoqda: 1 ta akt, 240 000 so‘m');
  await expect(page.getByTestId('fws-tab-VOID')).toContainText('1');
  await expect(page.getByTestId('fws-head')).toHaveText('Bank fayliga tayyor akt yo‘q');

  // Qayta yuklab olish — o'sha qatorlar va summa (muzlatilgan)
  await page.getByTestId('fws-exported').getByRole('button', { name: 'Faylni qayta yuklab olish' }).click();
  const again = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Faylni qayta yuklab olish' }).click();
  const second = await readFile(await (await again).path(), 'utf8');
  expect(second.replace(/^\uFEFF/, '').split('\r\n').filter(Boolean)).toHaveLength(2);
  await expect(dialog.getByTestId('fws-bank-result')).toContainText('Faylda 1 ta qator · 240 000 so‘m');
});

test('TC3: hammasi qarzga ketgan akt faylga kirmaydi — «to‘lanadigan akt yo‘q» (server 404 matni)', async ({ page }) => {
  addMockSettlement({
    id: '4', number: 'AS-000004', periodStart: '2026-12-28', periodEnd: '2027-01-03', totalAmount: 150_000,
    items: [{ orderId: '1120', productId: '501', quantity: 1, amount: 150_000, deliveredAt: '2026-12-21T07:00:00.000Z' }],
  });
  paymentsStore.debts['7'] = 150_000;
  await staffSignIn(page, FINANCE);
  await page.goto(PATH);
  await page.getByTestId('fws-bank').click();
  const dialog = page.getByTestId('fws-bank-dialog');
  await dialog.getByTestId('fws-bank-period').selectOption('2027-01-03');
  await dialog.getByRole('button', { name: 'Faylni yaratish' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Bu davrda to‘lanadigan akt yo‘q');
  expect(paymentsStore.settlements.find((item) => item.id === '4')).toMatchObject({ status: 'NETTED', debtDeducted: 150_000, exportedTotal: null });
});

test('TC3: to‘lovchi rekvizitlari yo‘q — fayl tugmasi yopiq, sabab yoziladi; superadmin kiritgach fayl chiqadi', async ({ page }) => {
  as0001WithItems();
  Object.assign(paymentsStore.settings, { payerTin: null, paymentPurposeCode: null });
  // Moliya: sabab ko'rinadi, o'zgartirish tugmasi yo'q
  await staffSignIn(page, FINANCE);
  await page.goto(PATH);
  await expect(page.getByTestId('fws-settings-missing')).toContainText('to‘lovchi rekvizitlari to‘liq emas: STIR, to‘lov maqsadi kodi');
  await expect(page.getByTestId('fws-settings-edit')).toHaveCount(0);
  await page.getByTestId('fws-bank').click();
  const dialog = page.getByTestId('fws-bank-dialog');
  await expect(dialog.getByRole('alert')).toContainText('Bank fayli chiqmaydi — to‘lovchi rekvizitlari to‘liq emas: STIR, to‘lov maqsadi kodi.');
  await expect(dialog.getByRole('button', { name: 'Faylni yaratish' })).toBeDisabled();
  // Server ham xuddi shunday (409), ichki belgisiz
  const direct = await api(page, '/api/v1/admin/finance/settlements/bank-file?periodEnd=2027-01-10');
  expect(direct.status).toBe(409);
  // Moliya sozlamani o'zgartira olmaydi (faqat superadmin)
  expect((await api(page, '/api/v1/admin/finance/settlements/settings', { method: 'PUT', body: JSON.stringify({ payerTin: '309876543' }) })).status).toBe(403);
});

test('superadmin: hisob-kitob sozlamalari — tekshiruv, izoh majburiy, faqat o‘zgargani yuboriladi', async ({ page }) => {
  Object.assign(paymentsStore.settings, { payerTin: null, paymentPurposeCode: null });
  await staffSignIn(page, SUPERADMIN);
  await page.goto(PATH);
  // Server (BE-27): izohsiz — class-validator 400; izoh bor, maydon yo'q — 400
  const noComment = await api(page, '/api/v1/admin/finance/settlements/settings', { method: 'PUT', body: JSON.stringify({ payerTin: '309876543' }) });
  expect(noComment.status).toBe(400);
  expect(noComment.message).toContain('comment must be longer than or equal to 3 characters');
  const noField = await api(page, '/api/v1/admin/finance/settlements/settings', { method: 'PUT', body: JSON.stringify({ comment: 'Bank hisobi almashdi' }) });
  expect(noField.status).toBe(400);
  expect(noField.message).toBe('O‘zgartiriladigan sozlama berilmagan (kamida bitta maydon kerak)');
  expect(paymentsStore.settings.payerTin).toBeNull();

  await page.getByTestId('fws-settings-edit').click();
  const dialog = page.getByTestId('fws-settings-dialog');
  await expect(dialog).toContainText('Majburiy: kim so‘radi va nima uchun. Audit jurnaliga yoziladi.');
  await dialog.getByRole('textbox', { name: 'STIR' }).fill('30987654');
  await dialog.getByRole('textbox', { name: 'To‘lov maqsadi kodi' }).fill('00668');
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(dialog).toContainText('STIR 9 raqam bo‘lishi kerak');
  await expect(dialog).toContainText('Izoh yozing: kamida 3 belgi');
  expect(paymentsStore.settings.payerTin).toBeNull();
  await dialog.getByRole('textbox', { name: 'STIR' }).fill('309876543');
  await dialog.getByRole('textbox', { name: 'Izoh' }).fill('  ab ');
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(dialog).toContainText('Izoh yozing: kamida 3 belgi');
  expect(paymentsStore.settings.payerTin).toBeNull();
  await dialog.getByRole('textbox', { name: 'Izoh' }).fill('  Moliya bo‘limi so‘rovi: STIR va kod kiritildi ');
  const sent = page.waitForRequest((r) => r.url().endsWith('/admin/finance/settlements/settings') && r.method() === 'PUT');
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  expect((await sent).postDataJSON()).toEqual({ payerTin: '309876543', paymentPurposeCode: '00668', comment: 'Moliya bo‘limi so‘rovi: STIR va kod kiritildi' });
  await expect(toast(page, 'Sozlamalar saqlandi')).toBeVisible();
  await expect(page.getByTestId('fws-settings-missing')).toHaveCount(0);
  expect(paymentsStore.settings).toMatchObject({ payerTin: '309876543', paymentPurposeCode: '00668', payerName: 'Elchi Market MChJ' });
  expect(paymentsStore.settings).not.toHaveProperty('comment');
});

test('Mezon 1: akt summasi optovik kabinetidagi bilan bir xil (ro‘yxat, akt sahifasi, optovik akti, API)', async ({ page, browser }) => {
  as0001WithItems();
  addMockSettlement({
    id: '2', number: 'AS-000002', periodStart: '2026-12-28', periodEnd: '2027-01-03', status: 'PAID', totalAmount: 300_000, exportedTotal: 260_000,
    debtDeducted: 40_000, exportedAt: '2027-01-05T06:00:00.000Z', paidAt: '2027-01-05T10:00:00.000Z', paidBy: 'U-0006',
    items: [{ orderId: '1101', productId: '501', quantity: 2, amount: 300_000, deliveredAt: '2026-12-20T07:00:00.000Z' }],
  });
  const wholesaler = await otherPage(browser, wholesalerSignIn);
  await staffSignIn(page, FINANCE);
  await page.goto(PATH);
  for (const [id, payout, items] of [['1', 400_000, 400_000], ['2', 260_000, 300_000]] as const) {
    await expect(row(page, id).getByTestId('fws-row-payout')).toHaveText(money(payout));
    await page.goto(`${PATH}/${id}`);
    await expect(page.getByTestId('fws-act-payout')).toHaveText(`${money(payout)} so‘m`);
    await expect(page.getByTestId('fws-act-items-sum')).toHaveText(`${money(items)} so‘m`);
    const finance = await api<{ settlement: { totalAmount: number; exportedTotal: number | null; debtDeducted: number } }>(page, `/api/v1/admin/finance/act-responses/acts/${id}`);
    expect(finance.data.settlement.exportedTotal ?? finance.data.settlement.totalAmount - finance.data.settlement.debtDeducted).toBe(payout);
    await wholesaler.page.goto(`/wholesaler/payments/acts/${id}`);
    await expect(wholesaler.page.getByTestId('act-sum-payout')).toContainText(money(payout));
    await expect(wholesaler.page.getByTestId('act-sum-items')).toContainText(money(items));
    await page.goto(PATH);
  }
  await wholesaler.context.close();
});

test('hisob-kitobni qo‘lda tuzish: muddati o‘tgan sotuv aktga kiradi, takror — yangi akt yo‘q; muddat yo‘q — sabab', async ({ page }) => {
  paymentsStore.due.push(
    { wholesalerId: '8', orderId: '1160', productId: '501', quantity: 1, amount: 140_000, deliveredAt: '2026-12-31T10:00:00.000Z' },
    // 05.01 + 10 kun > dushanba 11.01 00:00 — keyingi haftaga qoladi
    { wholesalerId: '8', orderId: '1161', productId: '504', quantity: 1, amount: 60_000, deliveredAt: '2027-01-05T10:00:00.000Z' },
  );
  await staffSignIn(page, FINANCE);
  await page.goto(PATH);
  await expect(page.getByTestId('fws-head-window')).toHaveText('Qaytarish muddati: 10 kun');
  await page.getByTestId('fws-run').click();
  await page.getByTestId('fws-run-dialog').getByRole('button', { name: 'Tuzish' }).click();
  await expect(toast(page, '1 ta akt tuzildi (1 ta tovar qatori)')).toBeVisible();
  const created = row(page, '2');
  await expect(created).toContainText('AS-000002');
  await expect(created).toContainText('Optovik #8');
  await expect(created.getByTestId('fws-row-payout')).toHaveText('140 000');
  expect(paymentsStore.due.map((entry) => entry.orderId)).toEqual(['1161']);

  await page.getByTestId('fws-run').click();
  await page.getByTestId('fws-run-dialog').getByRole('button', { name: 'Tuzish' }).click();
  await expect(toast(page, 'Yangi akt yo‘q — qaytarish muddati o‘tgan yangi sotuv yo‘q')).toBeVisible();

  paymentsStore.settings.returnWindowDays = null;
  await page.reload();
  await expect(page.getByTestId('fws-window-alert')).toContainText('Qaytarish muddati noma’lum:');
  await expect(page.getByTestId('fws-head-window')).toHaveText('Qaytarish muddati kiritilmagan');
  await page.getByTestId('fws-run').click();
  await page.getByTestId('fws-run-dialog').getByRole('button', { name: 'Tuzish' }).click();
  await expect(toast(page, 'Akt tuzilmadi: qaytarish muddati kiritilmagan')).toBeVisible();
});

test('holat tablari va davr filtri; akt yo‘q — dushanba haqida bo‘sh holat', async ({ page }) => {
  addMockSettlement({ id: '2', number: 'AS-000002', periodStart: '2026-12-28', periodEnd: '2027-01-03', status: 'PAID', totalAmount: 50_000, exportedTotal: 50_000, paidAt: '2027-01-05T10:00:00.000Z' });
  await staffSignIn(page, FINANCE);
  await page.goto(PATH);
  await expect(page.getByTestId('fws-tab-ALL')).toContainText('2');
  await page.getByTestId('fws-tab-PAID').click();
  await expect(page).toHaveURL(/tab=PAID/);
  await expect(page.getByTestId('fws-row')).toHaveCount(1);
  await expect(row(page, '2')).toBeVisible();
  await page.getByTestId('fws-tab-NETTED').click();
  await expect(page.getByTestId('fws-empty')).toContainText('Bu holatda akt yo‘q');
  await page.getByTestId('fws-empty').getByRole('button', { name: 'Hamma aktlar' }).click();
  await expect(page.getByTestId('fws-row')).toHaveCount(2);

  paymentsStore.settlements = [];
  await page.reload();
  await expect(page.getByTestId('fws-empty')).toContainText('Hali akt yo‘q');
  await expect(page.getByTestId('fws-empty')).toContainText('dushanba 09:00');
});

test('rollar: OPERATOR, optovik va ADMIN moliya sahifasiga kirmaydi; ADMIN javob yoza olmaydi (403)', async ({ page, browser }) => {
  as0001WithItems();
  paymentsStore.settlements[0].disputes.push({
    id: '51', settlementId: '1', settlementNumber: 'AS-0001', wholesalerId: '7', comment: 'Summa kam', createdBy: 'U-0002',
    createdAt: '2027-01-14T06:10:00.000Z', status: 'OPEN', answer: null, answeredBy: null, answeredAt: null,
  });
  await staffSignIn(page, OPERATOR);
  await page.goto(PATH);
  await expect(page.getByTestId('forbidden-page')).toBeVisible();
  expect((await api(page, '/api/v1/admin/finance/settlements')).status).toBe(403);

  const admin = await otherPage(browser, (adminPage) => staffSignIn(adminPage, ADMIN));
  await admin.page.goto(`${PATH}/1`);
  await expect(admin.page.getByTestId('forbidden-page')).toBeVisible();
  const answer = await api(admin.page, '/api/v1/admin/finance/act-responses/disputes/51/answer', { method: 'POST', body: JSON.stringify({ comment: 'Admin javobi' }) });
  expect(answer.status).toBe(403);
  expect(answer.message).toBe('Bu amal uchun ruxsat yetarli emas');
  expect(paymentsStore.settlements[0].disputes[0].status).toBe('OPEN');
  await admin.context.close();

  const wholesaler = await otherPage(browser, wholesalerSignIn);
  await wholesaler.page.goto(PATH);
  await expect(wholesaler.page.getByTestId('forbidden-page')).toBeVisible();
  expect((await api(wholesaler.page, '/api/v1/admin/finance/settlements/1/paid', { method: 'POST' })).status).toBe(403);
  await wholesaler.context.close();
});

test('telefon (390): aktlar kartalar ko‘rinishida, gorizontal siljish yo‘q', async ({ page }) => {
  as0001WithItems();
  await page.setViewportSize({ width: 390, height: 844 });
  await staffSignIn(page, FINANCE);
  await page.goto(PATH);
  await expect(page.getByTestId('fws-cards')).toBeVisible();
  await expect(page.getByTestId('fws-row')).toHaveCount(1);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.goto(`${PATH}/1`);
  await expect(page.getByTestId('fws-act-payout')).toHaveText('400 000 so‘m');
  const actOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(actOverflow).toBeLessThanOrEqual(0);
});
