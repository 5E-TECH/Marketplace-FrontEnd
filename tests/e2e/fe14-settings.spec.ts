import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-14 «Sozlamalar (ADM-2)»: yetkazish ko'rinishi va Elchi tarifi (admin-yetkazish), narx kalkulyatori
 * (superadmin-sozlama-narx), pul va lid qoidalari, qo'ng'iroq vaqti (superadmin-sozlama-qoidalar). Sana qotirilgan:
 * 14.01.2027, 14:37 (Toshkent) — brauzer soati va server soati (`mockNow`) bir xil.
 * Superadmin — Akmal S. (900000008), admin — Nodira K. (900000007), operator — 900000003.
 */
test.use({ viewport: { width: 1440, height: 1000 } });

const NOW = Date.parse('2027-01-14T09:37:00.000Z');
const TOMORROW = Date.parse('2027-01-15T09:37:00.000Z');

async function setNow(page: Page, context: BrowserContext, at: number) {
  await context.addCookies([{ name: 'mockNow', value: new Date(at).toISOString(), url: test.info().project.use.baseURL }]);
  await page.clock.setFixedTime(at);
}

test.beforeEach(async ({ page, context }) => {
  test.setTimeout(90_000);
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

/** Eski backend (be908a7, prod hozir): lid qoidalari, rejalashtirish va ta'sir hisobi yo'q (404), `scheduled` yo'q. */
async function oldApi(context: BrowserContext) {
  await context.addCookies([{ name: 'mockSettingsApi', value: 'old', url: test.info().project.use.baseURL }]);
}

const global = (page: Page) => page.getByTestId('delivery-global');
const panel = (page: Page) => page.getByTestId('delivery-edit');
const tariff = (page: Page) => page.getByTestId('tariff-card');
const audit = (page: Page) => page.getByTestId('delivery-audit');
/** Pul maydonidagi qiymat guruhlarni bo'linmas bo'shliq bilan ajratadi (matn tekshiruvida Playwright bo'shliqni o'zi tekislaydi). */
const money = (value: string) => new RegExp(`^${value.replace(/\s/g, '\\s')}$`);

async function openDelivery(page: Page) {
  await page.goto('/admin/settings/delivery');
  await expect(page.getByRole('heading', { name: 'Yetkazish ko‘rinishi', level: 1 })).toBeVisible();
  await expect(page.getByTestId('delivery-center-value')).toContainText('30 000');
}

test('ko‘rinish: global sukut, rejimlar (server hisobi), Elchi tarifi va audit', async ({ page }) => {
  await signIn(page);
  await openDelivery(page);
  await expect(global(page)).toContainText('Qisman rejim. Kategoriya yoki mahsulotda o‘z qiymati yozilmagan bo‘lsa, shu ishlaydi.');
  await expect(page.getByTestId('delivery-address-value')).toContainText('50 000');
  await expect(global(page).getByRole('img', { name: /^Markazgacha — mijoz ko‘radi: ko‘rinadi 30 000 so‘m, tovar narxida 10 000 so‘m, jami 40 000 so‘m$/ })).toBeVisible();
  await expect(page.getByTestId('delivery-hidden-note')).toContainText('Yashirilgan 10 000 tovar narxiga qo‘shiladi: 10 000 / 0.9415 → 1 000 gacha yuqoriga = +11 000.');
  const modes = page.getByTestId('delivery-modes');
  await expect(modes.getByRole('row')).toHaveText([
    'Rejim · qachonMijoz ko‘radiMijoz jamiPlatforma natijasi',
    'Alohidaog‘ir yoki katta tovartovar 251 000 + yetkazish 40 000291 0009 828',
    'Qisman · sukutko‘pchilik tovartovar 262 000 + yetkazish 30 000292 00010 185',
    'Bepulqimmat tovar yoki aksiyatovar 294 000, yetkazish bepul294 00010 313',
  ]);
  await expect(page.getByTestId('delivery-global-in-effect')).toContainText('Kuchga kirgan: 28.11.2026, 09:00 · Akmal S. · Ko‘rinadigan summa Elchi tarifidan oshmaydi.');

  await expect(tariff(page)).toContainText('Kuchga kirgan: 01.11.2026');
  await expect(page.getByTestId('tariff-current')).toContainText('Markazgacha, 3 kg gacha40 000 so‘m');
  await expect(page.getByTestId('tariff-current')).toContainText('Eshikkacha, 3 kg gacha40 000 + 20 00060 000 so‘m');
  await expect(tariff(page)).toContainText('48 0004.2 kg, markazgacha: 40 000 + 2 × 4 000');

  await expect(audit(page)).toContainText('Audit — yetkazish va tarifHar o‘zgarish kuchga kirish vaqti bilan yoziladi. O‘chirib bo‘lmaydi.');
  const rows = page.getByTestId('delivery-audit-rows').getByRole('row');
  await expect(rows.nth(1)).toContainText('Global sukut');
  await expect(rows.nth(1)).toContainText('Kiritildi: rejim Qisman · markazgacha 30 000 · eshikkacha 50 000');
  await expect(rows.nth(2)).toContainText('Kiritildi: markazgacha 40 000 (3 kg gacha) · +4 000 har kg · eshikkacha +20 000');
  await expect(rows.nth(2)).toContainText('01.11.2026');
});

test('TC1: global eshikkacha 45 000 → operator ekranida 45 000; TC4: auditda oldin/keyin va kuchga kirish', async ({ page, browser }) => {
  await signIn(page);
  await openDelivery(page);
  await page.getByTestId('delivery-global-edit').click();
  await expect(panel(page)).toContainText('Tahrirlash — global sukut');
  await expect(page.getByTestId('delivery-save')).toBeDisabled();
  await expect(page.getByTestId('delivery-save-reason')).toHaveText('Hech bir qiymat o‘zgarmagan — «Saqlash» o‘zgarishdan keyin yonadi.');

  // Qisman rejimda eshikkacha = markazgacha + eshik qo'shimchasi (BE-09): 45 000 ↔ 25 000.
  await page.locator('#delivery-address-input').fill('45000');
  await expect(page.locator('#delivery-address-input')).toHaveValue(money('45 000'));
  await expect(panel(page)).toContainText('Qisman rejimda eshikkacha = markazgacha + eshik qo‘shimchasi: 50 000 so‘m');
  await expect(page.getByTestId('delivery-save')).toBeDisabled();
  await page.locator('#delivery-center-input').fill('25000');
  await expect(page.getByTestId('delivery-check')).toHaveText('Ikkala summa Elchi tarifidan oshmaydi');
  await expect(panel(page)).toContainText('Yashirilgan qism — 15 000');
  await expect(page.getByTestId('delivery-change')).toContainText('Markazgacha:Oldin:30 000 so‘mKeyin:25 000 so‘m');
  // Izoh majburiy (backend `comment` 3–500): yozilmaguncha «Saqlash» yopiq, sababi ostida.
  await expect(page.getByTestId('delivery-save')).toBeDisabled();
  await expect(page.getByTestId('delivery-save-reason')).toHaveText('Izoh yozing (kamida 3 belgi): kim so‘radi va nega. Keyin «Saqlash» yonadi.');
  await page.locator('#delivery-comment').fill('Elchi bilan yangi kelishuv');
  await page.getByTestId('delivery-save').click();

  const dialog = page.getByTestId('delivery-confirm');
  await expect(dialog).toContainText('Global sukutni saqlaysizmi?');
  await expect(dialog).toContainText('Kuchga kiradiDarhol');
  await expect(dialog).toContainText('IzohElchi bilan yangi kelishuv');
  await expect(dialog).toContainText('Elchi tarifidan oshmaydi: 25 000 ≤ 40 000 · 45 000 ≤ 60 000');
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Global sukut: markazgacha 25 000 so‘m, eshikkacha 45 000 so‘m — darhol. Audit jurnaliga yozildi.')).toBeVisible();
  await expect(panel(page)).toBeHidden();
  await expect(page.getByTestId('delivery-address-value')).toContainText('45 000');
  await expect(page.getByTestId('delivery-center-value')).toContainText('25 000');

  // TC4: audit — kim, oldin → keyin, kuchga kirish vaqti.
  const first = page.getByTestId('delivery-audit-rows').getByRole('row').nth(1);
  await expect(first).toContainText('14.01.2027 14:37Akmal S.');
  await expect(first).toContainText('Markazgacha: 30 000 → 25 000 · Eshikkacha: 50 000 → 45 000');
  await expect(first.getByRole('cell').last()).toHaveText('14.01.2027 14:37');
  await page.getByTestId('delivery-global-history').click();
  const history = page.getByTestId('delivery-history-list');
  await expect(history.getByTestId('settings-history-item').first()).toContainText('Global sukut · o‘zgardi');
  await expect(history.getByTestId('settings-history-item').first()).toContainText('Markazgacha:Oldin:30 000 so‘mKeyin:25 000 so‘m');
  await expect(history.getByTestId('settings-history-item').first()).toContainText('Eshikkacha:Oldin:50 000 so‘mKeyin:45 000 so‘m');
  await expect(history.getByTestId('settings-history-item').first()).toContainText('Kuchga kirdi: darhol');
  await page.getByLabel('Daraja').selectOption('tariff');
  await expect(history.getByTestId('settings-history-item')).toHaveCount(1);
  await expect(history.getByTestId('settings-history-item')).toContainText('Elchi tarifi · kiritildi');

  // Operator ekrani: Aziza (qisman rejim) — eshikkacha 45 000, markazgacha 25 000. Operator broni mockda haqiqiy
  // soatdan hisoblanadi — operator alohida kontekstda (soat qotirilmagan), mock bazasi o'sha (sozlama saqlangan).
  await page.keyboard.press('Escape');
  const operatorContext = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport: { width: 1440, height: 1000 } });
  await installMockApi(operatorContext, { reset: false });
  const operator = await operatorContext.newPage();
  await operator.goto('/login');
  await openStaffLogin(operator);
  await operator.getByLabel('Telefon raqami').fill('900000003');
  await operator.getByLabel('Parol').fill('Secure123');
  await operator.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(operator).toHaveURL(/\/operator$/);
  const online = operator.getByRole('radio', { name: 'Onlayn' });
  await online.click();
  await expect(online).toHaveAttribute('aria-checked', 'true');
  await operator.getByRole('button', { name: /^Aziza/ }).first().click();
  await expect(operator.getByTestId('lead-card').getByRole('heading', { level: 2 })).toContainText('Aziza');
  await operator.keyboard.press('Alt+1');
  const form = operator.getByTestId('order-form');
  await expect(form).toContainText('Markazgacha 25 000 so‘m · eshikkacha 45 000 so‘m');
  await form.getByRole('radio', { name: 'Eshikkacha' }).click();
  await expect(operator.getByTestId('order-sum')).toContainText('Yetkazish (eshikkacha) 45 000 so‘m');
  await operatorContext.close();
});

test('TC2: ko‘rinadigan summa Elchi tarifidan katta — maydon xatosi, saqlab bo‘lmaydi', async ({ page }) => {
  await signIn(page);
  await openDelivery(page);
  await page.getByTestId('delivery-global-edit').click();
  await page.locator('#delivery-center-input').fill('45000');
  await expect(page.locator('#delivery-center-input')).toHaveAttribute('aria-invalid', 'true');
  await expect(panel(page)).toContainText('Elchi tarifi 40 000 so‘m dan oshmasin');
  await expect(page.getByTestId('delivery-check')).toHaveText('Markazgacha summa tarifdan 5 000 so‘m katta');
  await expect(page.getByTestId('delivery-save')).toBeDisabled();
  await expect(page.getByTestId('delivery-save-reason')).toHaveText('1 ta maydonda xato. Tuzatilmaguncha saqlab bo‘lmaydi.');

  // Alohida rejimda ham chegara saqlanadi (backend NRX-8 har rejimda).
  await page.getByTestId('delivery-mode').getByRole('radio', { name: 'Alohida' }).click();
  await expect(page.getByTestId('delivery-save')).toBeDisabled();
  await page.locator('#delivery-center-input').fill('40000');
  await page.locator('#delivery-address-input').fill('61000');
  await expect(panel(page)).toContainText('Elchi tarifi 60 000 so‘m dan oshmasin');
  await expect(page.getByTestId('delivery-save')).toBeDisabled();
  await panel(page).getByRole('button', { name: 'Yopish' }).click();
  await expect(panel(page)).toBeHidden();
  await expect(page.getByTestId('delivery-center-value')).toContainText('30 000');
});

test('TC3: yangi Elchi tarifi ertangi sanadan — bugun eski tarif; ertaga yangisi amalda', async ({ page, context }) => {
  await signIn(page);
  await openDelivery(page);
  await page.getByTestId('tariff-new').click();
  const dialog = page.getByTestId('tariff-dialog');
  await expect(dialog).toContainText('Hozirgi tarif 01.11.2026 dan amalda · summalar Elchi hujjatidan kiritiladi');
  await expect(dialog.getByRole('button', { name: 'Tarifni saqlash' })).toBeDisabled();
  await expect(dialog).toContainText('Uchala summani kiriting');
  await dialog.getByLabel('Markazgacha, bazaviy og‘irlikgacha').fill('45000');
  await dialog.getByLabel('Har ortiqcha kg').fill('5000');
  await dialog.getByLabel('Eshikkacha qo‘shimcha').fill('25000');
  await expect(dialog.getByLabel('Kuchga kirish sanasi')).toHaveValue('15.01.2027');
  await expect(dialog).toContainText('Yaratilgan va yo‘ldagi buyurtmalarga 01.11.2026 tarifi muhrlangan. Yangi tarif 15.01.2027, 00:00 dan keyin yaratilgan buyurtmalarga qo‘llanadi.');
  // Asos (izoh) majburiy — backend `comment` 3–500.
  await expect(dialog.getByRole('button', { name: 'Tarifni saqlash' })).toBeDisabled();
  await expect(dialog).toContainText('Asosni yozing (kamida 3 belgi)');
  await dialog.getByLabel('Asos — Elchi tariflari hujjati').fill('Elchi 2027-01 shartnomasi');
  await dialog.getByRole('button', { name: 'Tarifni saqlash' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Elchi tarifi 15.01.2027, 00:00 dan. Bugungi buyurtmalar 01.11.2026 tarifida qoladi.')).toBeVisible();

  // Bugun: amaldagi tarif o'zgarmadi, kelgusi — alohida blokda.
  await expect(page.getByTestId('tariff-current')).toContainText('Markazgacha, 3 kg gacha40 000 so‘m');
  const upcoming = page.getByTestId('tariff-upcoming');
  await expect(upcoming).toContainText('Kelgusi tarifRejalashtirilgan');
  await expect(upcoming).toContainText('15.01.2027, 00:00 dan · kiritildi 14.01.2027, 14:37, Akmal S.');
  await expect(upcoming).toContainText('Markazgacha, 3 kg gacha45 000 so‘m');
  await expect(global(page).getByRole('img', { name: /^Markazgacha — mijoz ko‘radi: .*jami 40 000 so‘m$/ })).toBeVisible();

  // TC4: tarif auditi — kuchga kirish vaqti, rejalashtirilgan; tarix — oldin → keyin.
  const first = page.getByTestId('delivery-audit-rows').getByRole('row').nth(1);
  await expect(first).toContainText('Elchi tarifi');
  await expect(first).toContainText('Yangi tarif: markazgacha 45 000 (3 kg gacha) · +5 000 har kg · eshikkacha +25 000');
  await expect(first).toContainText('15.01.2027 00:00Rejalashtirilgan');
  await page.getByTestId('tariff-history').click();
  const history = page.getByTestId('delivery-history-list');
  await expect(page.getByRole('dialog', { name: 'Tarif tarixi' })).toContainText('2 ta yozuv · 1 ta rejalashtirilgan');
  const item = history.getByTestId('settings-history-item').first();
  await expect(item).toContainText('Elchi tarifi · yangi tarif');
  await expect(item).toContainText('Markazgacha, 3 kg gacha:Oldin:40 000 so‘mKeyin:45 000 so‘m');
  await expect(item).toContainText('Har ortiqcha kg:Oldin:+4 000 so‘mKeyin:+5 000 so‘m');
  await expect(item).toContainText('Kuchga kiradi: 15.01.2027, 00:00 · izoh: «Elchi 2027-01 shartnomasi»');
  await page.keyboard.press('Escape');

  // Ertaga — yangi tarif amalda, ko'rinadigan summa o'zgarmagan, yashirilgan qism tarifdan.
  await setNow(page, context, TOMORROW);
  await page.reload();
  await expect(tariff(page)).toContainText('Kuchga kirgan: 15.01.2027');
  await expect(page.getByTestId('tariff-current')).toContainText('Markazgacha, 3 kg gacha45 000 so‘m');
  await expect(page.getByTestId('tariff-upcoming')).toHaveCount(0);
  await expect(global(page).getByRole('img', { name: /^Markazgacha — mijoz ko‘radi: ko‘rinadi 30 000 so‘m, tovar narxida 15 000 so‘m, jami 45 000 so‘m$/ })).toBeVisible();
});

test('kelgusi tarifni tuzatish va bekor qilish', async ({ page }) => {
  await signIn(page);
  await openDelivery(page);
  await page.getByTestId('tariff-new').click();
  let dialog = page.getByTestId('tariff-dialog');
  await dialog.getByLabel('Markazgacha, bazaviy og‘irlikgacha').fill('45000');
  await dialog.getByLabel('Har ortiqcha kg').fill('5000');
  await dialog.getByLabel('Eshikkacha qo‘shimcha').fill('25000');
  await dialog.getByLabel('Asos — Elchi tariflari hujjati').fill('Elchi 2027-01 shartnomasi');
  await dialog.getByRole('button', { name: 'Tarifni saqlash' }).click();
  await expect(dialog).toBeHidden();

  await page.getByTestId('tariff-upcoming-edit').click();
  dialog = page.getByTestId('tariff-dialog');
  await expect(dialog).toContainText('Kelgusi tarifni tahrirlash');
  await expect(dialog.getByLabel('Markazgacha, bazaviy og‘irlikgacha')).toHaveValue(money('45 000'));
  await dialog.getByLabel('Markazgacha, bazaviy og‘irlikgacha').fill('44000');
  // Tuzatishda ham asos majburiy (backend `UpdateElchiTariffDto.comment`).
  await expect(dialog.getByRole('button', { name: 'Tarifni saqlash' })).toBeDisabled();
  await dialog.getByLabel('Asos — Elchi tariflari hujjati').fill('Elchi xati: markazgacha 44 000');
  await dialog.getByRole('button', { name: 'Tarifni saqlash' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('tariff-upcoming')).toContainText('Markazgacha, 3 kg gacha44 000 so‘m');

  await page.getByTestId('tariff-upcoming-cancel').click();
  const cancel = page.getByTestId('settings-cancel-dialog');
  await expect(cancel).toContainText('Elchi tarifi · 15.01.2027, 00:00 dan');
  await cancel.getByRole('button', { name: 'O‘zgarishni bekor qilish' }).click();
  await expect(cancel).toBeHidden();
  await expect(page.getByTestId('tariff-upcoming')).toHaveCount(0);
  await expect(page.getByTestId('delivery-audit-rows').getByRole('row').nth(1)).toContainText('Bekor qilindi: markazgacha 44 000');
});

test('TC5: rad to‘lovi ertangi sanadan — auditda oldin/keyin, kuchga kirish, izoh; bugun eski qiymat', async ({ page, context }) => {
  await signIn(page);
  await page.goto('/admin/settings/money');
  const card = page.getByTestId('money-settings');
  await expect(page.getByTestId('money-row-refusal_fee')).toContainText('20 000 so‘m');
  await page.getByTestId('money-settings-edit').click();
  await page.locator('#pst-field-refusal_fee').fill('25000');
  await page.getByTestId('money-settings-save').click();
  const dialog = page.getByTestId('settings-save-dialog');
  await expect(dialog).toContainText('Rad to‘loviOldin:20 000Keyin:25 000 so‘m');
  await dialog.getByRole('radio', { name: 'Belgilangan vaqtda' }).click();
  await expect(dialog.getByLabel('Sana')).toHaveValue('15.01.2027');
  await expect(dialog.getByRole('button', { name: 'Rejalashtirish' })).toBeDisabled();
  await dialog.getByLabel('Izoh').fill('Elchi bilan yangi kelishuv');
  await dialog.getByRole('button', { name: 'Rejalashtirish' }).click();
  await expect(dialog).toBeHidden();

  // Bugun — 20 000; rejalashtirilgani kartada.
  await expect(page.getByTestId('money-row-refusal_fee')).toContainText('20 000 so‘m');
  const scheduled = card.getByTestId('settings-scheduled');
  await expect(scheduled).toContainText('Rejalashtirilgan o‘zgarish · 15.01.2027, 00:00 dan');
  await expect(scheduled).toContainText(/Rad to‘lovi:\s?Oldin:\s?20\s000(\sso‘m)?\s?Keyin:\s?25\s000\sso‘m/);
  await expect(scheduled).toContainText('Akmal S. · 14.01.2027, 14:37 · izoh: «Elchi bilan yangi kelishuv»');

  await page.getByTestId('money-settings-history').click();
  const item = page.getByTestId('money-settings-history-list').getByTestId('settings-history-item').first();
  await expect(item).toContainText('Rejalashtirilgan');
  await expect(item).toContainText(/Oldin:\s?20\s000(\sso‘m)?\s?Keyin:\s?25\s000/);
  await expect(item).toContainText('Kuchga kiradi: 15.01.2027, 00:00 · izoh: «Elchi bilan yangi kelishuv»');
  await page.keyboard.press('Escape');

  await setNow(page, context, TOMORROW);
  await page.reload();
  await expect(page.getByTestId('money-row-refusal_fee')).toContainText('25 000 so‘m');
  await expect(card.getByTestId('settings-scheduled')).toHaveCount(0);
});

test('TC6: M o‘zgardi — ta’sir jadvali va FE-13 kalkulyatori bir xil yangi tavsiya narx', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/settings');
  await expect(page.getByTestId('price-tile-targetMargin')).toContainText('9 000 so‘m');
  await page.getByTestId('price-edit').click();
  await page.locator('#pst-field-targetMargin').fill('12000');
  const row = page.getByTestId('price-impact-140000');
  await expect(row).toContainText('254 000');
  await expect(row).toContainText('oldin 251 000');
  await expect(page.getByTestId('price-impact-badge')).toContainText('Farq bor');
  await page.getByTestId('settings-save').click();
  const dialog = page.getByTestId('settings-save-dialog');
  await expect(dialog).toContainText('140 000 lik tovarda tavsiya narx 251 000 → 254 000 so‘m');
  await expect(dialog).toContainText('majburiy · audit jurnaliga yoziladi');
  await expect(dialog.getByRole('button', { name: 'Saqlash' })).toBeDisabled();
  await dialog.getByLabel('Izoh').fill('Moliya bo‘limi so‘rovi');
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('price-tile-targetMargin')).toContainText('12 000 so‘m');

  // FE-13: narx navbati va kalkulyator — server bilan bir xil tavsiya narx.
  await page.goto('/admin/moderation?tab=prices');
  const calc = page.getByTestId('price-calculation');
  await expect(calc).toContainText('Tavsiya narx254 000 so‘m');
  await expect(calc).toContainText('(0.96 × 205 000 + 29 688 + 12 000) / 0.9415');
});

test('TC7: bron muddati (5-qoida) o‘zgardi — saqlandi va ko‘rinadi', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/settings/lead-rules');
  await expect(page.getByTestId('lead-rule-5')).toContainText('10 daqiqa ichida natija kiritilmasa, lid navbatga qaytadi');
  await page.getByTestId('lead-settings-edit').click();
  await page.getByTestId('pst-field-booking_minutes').fill('15');
  await page.getByTestId('lead-settings-save').click();
  const dialog = page.getByTestId('settings-save-dialog');
  await expect(dialog).toContainText('Bron muddatiOldin:10 daqKeyin:15 daq');
  await expect(dialog.getByRole('button', { name: 'Saqlash' })).toBeDisabled();
  await dialog.getByLabel('Izoh').fill('Operatorlar bo‘limi so‘rovi');
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('lead-rule-5')).toContainText('15 daqiqa ichida natija kiritilmasa, lid navbatga qaytadi');
  await page.reload();
  await expect(page.getByTestId('lead-rule-5')).toContainText('15 daqiqa ichida natija kiritilmasa, lid navbatga qaytadi');
});

// QA 2026-12-16: ega qarori (2026-11-28) — 12-qoida qo'llanmaydi, backend `UPSELL_WINDOW` bo'sh. Qo'shimcha taklif
// uchun alohida vaqt oynasi yo'q: ko'rishda «istalgan vaqtda», tahrirda oyna ham, 09:00–18:00 tekshiruvi ham yo'q.
test('QA 12-16: qo‘ng‘iroq vaqti — qo‘shimcha taklif istalgan vaqtda, 09:00–18:00 oynasi yo‘q', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/settings/call-hours');
  const card = page.getByTestId('call-settings');
  const timeline = page.getByTestId('call-timeline');
  await expect(timeline).toContainText('Qo‘ng‘iroqlar · 09:00–21:00');
  await expect(timeline).toHaveAttribute('aria-label', 'Qo‘ng‘iroqlar oralig‘i: 09:00–21:00, hozir 14:37');
  await expect(timeline).not.toContainText('Qo‘shimcha');
  await expect(page.getByTestId('call-upsell-any')).toHaveText('Qo‘shimcha tovar taklifi — istalgan vaqtda: alohida vaqt oralig‘i yo‘q.');
  await expect(card).not.toContainText('09:00–18:00');
  await expect(card).not.toContainText('Qo‘shimcha tovar taklifi faqat');
  await expect(card).not.toContainText('12-qoida');
  // Lid qoidalari kartasidagi izoh ham faqat 3-qoidani «Qo‘ng‘iroq vaqti» ga yo'naltiradi.
  await expect(page.getByTestId('lead-settings')).toContainText('3-qoida — «Qo‘ng‘iroq vaqti» bo‘limida.');
  await expect(page.getByTestId('lead-settings')).not.toContainText('12-qoida');
});

test('QA 12-16: tahrirda qo‘shimcha taklif oynasi yo‘q — tekshiruv saqlashni to‘smaydi', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/settings/call-hours');
  const card = page.getByTestId('call-settings');
  await page.getByTestId('call-settings-edit').click();
  await expect(card.getByRole('group')).toHaveCount(1);
  await expect(card.getByRole('group')).toHaveAccessibleName('Qo‘ng‘iroqlar oralig‘i (3-qoida)');
  await expect(page.getByTestId('pst-field-upsell_window_start')).toHaveCount(0);
  await expect(page.getByTestId('pst-field-upsell_window_end')).toHaveCount(0);
  await expect(card).not.toContainText('18:00 dan keyin bo‘lmaydi');

  // Qo'ng'iroqlar tugashi 21:00 → 22:00 (18:00 dan keyin) — xato yo'q, saqlanadi.
  await page.getByTestId('pst-field-call_window_end').locator('.ant-select').click();
  for (let step = 0; step < 4; step += 1) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('pst-field-call_window_end')).toContainText('22:00');
  await expect(card.getByRole('alert')).toHaveCount(0);
  await expect(page.getByTestId('call-settings-save')).toBeEnabled();
  await page.getByTestId('call-settings-save').click();
  const dialog = page.getByTestId('settings-save-dialog');
  await expect(dialog).toContainText('Qo‘ng‘iroqlar tugashiOldin:21:00Keyin:22:00');
  await expect(dialog).not.toContainText('Qo‘shimcha');
  await dialog.getByLabel('Izoh').fill('Kechki smena uzaytirildi');
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('call-timeline')).toContainText('Qo‘ng‘iroqlar · 09:00–22:00');
  await expect(page.getByTestId('call-upsell-any')).toContainText('istalgan vaqtda');
});

test('QA 12-16: eski backend (404) — lid qoidalari va qo‘ng‘iroq vaqti faqat ko‘rish, izoh bilan, tahrir yo‘q', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await oldApi(context);
  await signIn(page);
  await page.goto('/admin/settings/lead-rules');
  const NOTE = 'Faqat ko‘rish. Bu qiymatlarni hozircha paneldan o‘zgartirib bo‘lmaydi: ular tizimda belgilangan va ko‘rsatilganidek ishlaydi. O‘zgartirish kerak bo‘lsa, texnik jamoaga yozing.';
  for (const id of ['lead-settings', 'call-settings']) {
    await expect(page.getByTestId(`${id}-view-only`)).toHaveText(NOTE);
    // Superadmin ham o'zgartira olmaydi: belgi «Faqat ko‘rish», «O‘zgartirish» va «Tarix» yo'q, yuklanish qolmagan.
    await expect(page.getByTestId(`${id}-read-only`)).toHaveText('Faqat ko‘rish');
    await expect(page.getByTestId(`${id}-edit`)).toHaveCount(0);
    await expect(page.getByTestId(`${id}-history`)).toHaveCount(0);
    await expect(page.getByTestId(id).getByRole('status')).toHaveCount(0);
    await expect(page.getByTestId(id)).not.toContainText('EQ-');
  }
  // Tizimdagi qiymatlar (backend kodi): bron 10 daqiqa (TC7), qo'ng'iroqlar 09:00–21:00, qo'shimcha taklif — istalgan vaqtda.
  await expect(page.getByTestId('lead-rule-5')).toContainText('10 daqiqa ichida natija kiritilmasa, lid navbatga qaytadi');
  await expect(page.getByTestId('call-timeline')).toContainText('Qo‘ng‘iroqlar · 09:00–21:00');
  await expect(page.getByTestId('call-upsell-any')).toContainText('istalgan vaqtda');
  await expect(page.getByTestId('call-settings')).not.toContainText('09:00–18:00');
  // Pul qoidalari (BE-27) — haqiqiy API: tahrir bor, izoh yo'q.
  await expect(page.getByTestId('money-settings-edit')).toBeVisible();
  await expect(page.getByTestId('money-settings-view-only')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('QA 12-16: admin, eski backend — «Faqat superadmin o‘zgartiradi» emas, «Faqat ko‘rish»', async ({ page, context }) => {
  await oldApi(context);
  await signIn(page, '900000007');
  await page.goto('/admin/settings/call-hours');
  await expect(page.getByTestId('call-settings-read-only')).toHaveText('Faqat ko‘rish');
  await expect(page.getByTestId('lead-settings-read-only')).toHaveText('Faqat ko‘rish');
  await expect(page.getByTestId('call-settings-view-only')).toBeVisible();
  await expect(page.getByTestId('money-settings-read-only')).toHaveText('Faqat superadmin o‘zgartiradi');
});

test('QA 12-16: TC7 bron muddati — backend saqlamasa muvaffaqiyat ko‘rsatilmaydi', async ({ page }) => {
  await signIn(page);
  // O'qish — lid qoidalari API si (mock), yozish — yo'l yo'q (404): eski backend yoki yarim yangilangan server.
  await page.route('**/api/v1/admin/settings/leads/booking_minutes', (route) => route.fulfill({
    status: 404,
    contentType: 'application/json',
    body: JSON.stringify({ statusCode: 404, message: 'Cannot PUT /api/v1/admin/settings/leads/booking_minutes', errorCode: 'NOT_FOUND' }),
  }));
  await page.goto('/admin/settings/lead-rules');
  await page.getByTestId('lead-settings-edit').click();
  await page.getByTestId('pst-field-booking_minutes').fill('15');
  await page.getByTestId('lead-settings-save').click();
  const dialog = page.getByTestId('settings-save-dialog');
  await dialog.getByLabel('Izoh').fill('Operatorlar bo‘limi so‘rovi');
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(dialog.getByTestId('fraud-save-error')).toContainText('Saqlanmadi');
  await expect(dialog.getByTestId('fraud-save-error')).toContainText('Bu amal serverda hali yoqilmagan.');
  await expect(dialog).toBeVisible();
  await expect(page.getByText('darhol kuchga kirdi')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Bekor qilish' }).click();
  await expect(dialog).toBeHidden();
  await page.getByTestId('lead-settings').getByRole('button', { name: 'Bekor qilish' }).click();
  await expect(page.getByTestId('lead-rule-5')).toContainText('10 daqiqa ichida natija kiritilmasa, lid navbatga qaytadi');
});

test('QA 12-16: lid sozlamalari yuklanmasa — xato va «Qayta urinish», cheksiz yuklanish yo‘q', async ({ page }) => {
  let fail = true;
  await page.route('**/api/v1/admin/settings/leads', (route) => (fail
    ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ statusCode: 500, message: 'Internal server error', errorCode: 'INTERNAL_ERROR' }) })
    : route.fallback()));
  await signIn(page);
  await page.goto('/admin/settings/lead-rules');
  const card = page.getByTestId('lead-settings');
  await expect(card.getByTestId('settings-load-error')).toBeVisible({ timeout: 15_000 });
  await expect(card.getByRole('status')).toHaveCount(0);
  await expect(page.getByTestId('lead-settings-edit')).toHaveCount(0);
  await expect(page.getByTestId('call-settings').getByTestId('settings-load-error')).toBeVisible();
  fail = false;
  await card.getByRole('button', { name: 'Qayta urinish' }).click();
  await expect(page.getByTestId('lead-rule-5')).toContainText('10 daqiqa');
  await expect(page.getByTestId('lead-settings-edit')).toBeVisible();
});

test('admin: hamma bo‘limni ko‘radi, o‘zgartira olmaydi', async ({ page }) => {
  await signIn(page, '900000007');
  await openDelivery(page);
  await expect(page.getByTestId('delivery-global-read-only')).toHaveText('Faqat superadmin o‘zgartiradi');
  await expect(page.getByTestId('delivery-global-edit')).toHaveCount(0);
  await expect(page.getByTestId('tariff-new')).toHaveCount(0);
  await page.getByTestId('delivery-global-history').click();
  await expect(page.getByTestId('delivery-history-list').getByTestId('settings-history-item')).toHaveCount(2);
  await page.keyboard.press('Escape');

  await page.goto('/admin/settings');
  await expect(page.getByTestId('price-settings')).toContainText('Siz bu qiymatlarni ko‘rasiz.');
  await expect(page.getByTestId('price-edit')).toHaveCount(0);
  await expect(page.getByTestId('price-read-only')).toBeVisible();
  await page.goto('/admin/settings/money');
  await expect(page.getByTestId('money-settings-edit')).toHaveCount(0);
});

test('eski backend (404): faqat «Darhol», hisob «—», lid qoidalari faqat ko‘rish', async ({ page, context }) => {
  await oldApi(context);
  await signIn(page);
  await openDelivery(page);
  await expect(page.getByTestId('delivery-hidden-note')).toHaveText('Yashirilgan qism tovar narxiga qo‘shiladi; aniq summa server hisobi qo‘shilgach ko‘rinadi.');
  await expect(page.getByTestId('delivery-mode-PARTIAL')).toContainText('—');
  await page.getByTestId('delivery-global-edit').click();
  await expect(page.getByTestId('delivery-no-schedule')).toBeVisible();
  await expect(panel(page).getByRole('radio', { name: 'Belgilangan sana va vaqtdan' })).toBeDisabled();
  await page.locator('#delivery-center-input').fill('25000');
  await page.locator('#delivery-address-input').fill('45000');
  await page.locator('#delivery-comment').fill('Elchi bilan yangi kelishuv');
  await page.getByTestId('delivery-save').click();
  await page.getByTestId('delivery-confirm').getByRole('button', { name: 'Saqlash' }).click();
  await expect(page.getByTestId('delivery-confirm')).toBeHidden();
  await expect(page.getByTestId('delivery-address-value')).toContainText('45 000');

  await page.goto('/admin/settings/lead-rules');
  await expect(page.getByTestId('lead-settings-view-only')).toContainText('Bu qiymatlarni hozircha paneldan o‘zgartirib bo‘lmaydi');
  await expect(page.getByTestId('lead-settings-edit')).toHaveCount(0);
  await expect(page.getByTestId('lead-rule-5')).toContainText('10 daqiqa');
});

// Backend b0e9ab7: lid qoidalari API si (BE-48) — o'zgartirilmagan kalitda `current` null, amaldagi qiymat `value` da;
// 9-qoidaning yakunlangan buyurtma tarmog'i (BE-50) — o'chirib-yoqish; muddati backendda sozlama emas.
test('b0e9ab7: 9-qoida — yakunlangan buyurtmadan keyingi ariza o‘chirib-yoqiladi, muddat tizimda belgilangan', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/settings/lead-rules');
  const rule9 = page.getByTestId('lead-rule-9');
  await expect(rule9).toContainText('ichida yangi lid ochilmaydi, avvalgisiga qo‘shiladi');
  await expect(rule9).toContainText('Avvalgi buyurtma yakunlangan bo‘lsa (yetkazildi, rad etildi, bekor qilindi): yangi lid ochiladi');
  await expect(rule9.getByTestId('lead-rule-code-note')).toHaveText('Tizimda belgilangan — paneldan o‘zgarmaydi.');
  // Backend sozlamasi bor qoidalarda «tizimda belgilangan» izohi yo'q.
  await expect(page.getByTestId('lead-rule-5').getByTestId('lead-rule-code-note')).toHaveCount(0);

  await page.getByTestId('lead-settings-edit').click();
  const flag = page.getByTestId('pst-field-finished_order_new_lead');
  await expect(flag.getByRole('radio', { name: 'yangi lid ochiladi' })).toHaveAttribute('aria-checked', 'true');
  await flag.getByRole('radio', { name: 'avvalgisiga qo‘shiladi' }).click();
  await expect(flag.getByRole('radio', { name: 'avvalgisiga qo‘shiladi' })).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('lead-settings-save').click();
  const dialog = page.getByTestId('settings-save-dialog');
  await expect(dialog).toContainText('Yakunlangan buyurtmadan keyin yangi lidOldin:yoqiqKeyin:o‘chiq');
  await expect(dialog.getByRole('button', { name: 'Saqlash' })).toBeDisabled();
  await dialog.getByLabel('Izoh').fill('Ega qarori: avvalgi lidga qo‘shilsin');
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(dialog).toBeHidden();
  await expect(rule9).toContainText('Avvalgi buyurtma yakunlangan bo‘lsa (yetkazildi, rad etildi, bekor qilindi): avvalgisiga qo‘shiladi');
  await page.reload();
  await expect(page.getByTestId('lead-rule-9')).toContainText('bekor qilindi): avvalgisiga qo‘shiladi');
  await page.getByTestId('lead-settings-history').click();
  const item = page.getByTestId('lead-settings-history-list').getByTestId('settings-history-item').first();
  await expect(item).toContainText('Akmal S.');
  await expect(item).toContainText('izoh: «Ega qarori: avvalgi lidga qo‘shilsin»');
});

test('b0e9ab7: bron muddati chegarasi serverdan — 1–60 daqiqa, 61 saqlanmaydi', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/settings/lead-rules');
  await page.getByTestId('lead-settings-edit').click();
  await page.getByTestId('pst-field-booking_minutes').fill('61');
  await expect(page.getByTestId('lead-rule-5')).toContainText('Bron muddati: 1 dan 60 gacha');
  await expect(page.getByTestId('lead-settings-save')).toBeDisabled();
  await page.getByTestId('pst-field-booking_minutes').fill('60');
  await expect(page.getByTestId('lead-rule-5')).not.toContainText('1 dan 60 gacha');
  await expect(page.getByTestId('lead-settings-save')).toBeEnabled();
});

test('b0e9ab7: lid qiymati ertangi sanadan — rejalashtiriladi; bekor qilishda sabab majburiy, tarixda bekor qilingan', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/settings/lead-rules');
  const card = page.getByTestId('lead-settings');
  await page.getByTestId('lead-settings-edit').click();
  await page.getByTestId('pst-field-booking_minutes').fill('15');
  await page.getByTestId('lead-settings-save').click();
  const dialog = page.getByTestId('settings-save-dialog');
  await dialog.getByRole('radio', { name: 'Belgilangan vaqtda' }).click();
  await expect(dialog.getByLabel('Sana')).toHaveValue('15.01.2027');
  await dialog.getByLabel('Izoh').fill('Operatorlar bo‘limi so‘rovi');
  await dialog.getByRole('button', { name: 'Rejalashtirish' }).click();
  await expect(dialog).toBeHidden();

  // Bugun — 10 daqiqa; rejalashtirilgani kartada (ism va izoh API dan).
  await expect(page.getByTestId('lead-rule-5')).toContainText('10 daqiqa ichida natija kiritilmasa');
  const scheduled = card.getByTestId('settings-scheduled');
  await expect(scheduled).toContainText('Rejalashtirilgan o‘zgarish · 15.01.2027, 00:00 dan');
  await expect(scheduled).toContainText('Akmal S. · 14.01.2027, 14:37 · izoh: «Operatorlar bo‘limi so‘rovi»');

  await scheduled.getByRole('button', { name: 'Rejalashtirilganni bekor qilish' }).click();
  const cancel = page.getByTestId('settings-cancel-dialog');
  await expect(cancel.getByRole('button', { name: 'O‘zgarishni bekor qilish' })).toBeDisabled();
  await cancel.getByLabel('Sabab').fill('Xato kiritildi');
  await cancel.getByRole('button', { name: 'O‘zgarishni bekor qilish' }).click();
  await expect(cancel).toBeHidden();
  await expect(card.getByTestId('settings-scheduled')).toHaveCount(0);

  await page.getByTestId('lead-settings-history').click();
  const items = page.getByTestId('lead-settings-history-list').getByTestId('settings-history-item');
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText('15.01.2027, 00:00 dagi o‘zgarish bekor qilindi · izoh: «Xato kiritildi»');
  await expect(items.nth(1)).toContainText('Bekor qilingan · 15.01.2027, 00:00 da kuchga kirmadi · izoh: «Operatorlar bo‘limi so‘rovi»');
});

test('b0e9ab7: global sukut ertangi sanadan — rejalashtiriladi, bekor qilishda sabab majburiy', async ({ page }) => {
  await signIn(page);
  await openDelivery(page);
  await page.getByTestId('delivery-global-edit').click();
  await page.locator('#delivery-center-input').fill('25000');
  await page.locator('#delivery-address-input').fill('45000');
  await page.locator('#delivery-comment').fill('Elchi bilan yangi kelishuv');
  await panel(page).getByRole('radio', { name: 'Belgilangan sana va vaqtdan' }).check();
  await expect(page.locator('#delivery-when-date')).toHaveValue('15.01.2027');
  await page.getByTestId('delivery-save').click();
  await page.getByTestId('delivery-confirm').getByRole('button', { name: 'Saqlash' }).click();
  await expect(page.getByTestId('delivery-confirm')).toBeHidden();

  await expect(page.getByTestId('delivery-center-value')).toContainText('30 000');
  const scheduled = global(page).getByTestId('settings-scheduled');
  await expect(scheduled).toContainText('Rejalashtirilgan o‘zgarish · 15.01.2027, 00:00 dan');
  await expect(scheduled).toContainText('izoh: «Elchi bilan yangi kelishuv»');
  await scheduled.getByRole('button', { name: 'Rejalashtirilganni bekor qilish' }).click();
  const cancel = page.getByTestId('settings-cancel-dialog');
  await expect(cancel.getByRole('button', { name: 'O‘zgarishni bekor qilish' })).toBeDisabled();
  await cancel.getByLabel('Sabab').fill('Elchi kelishuvi kechiktirildi');
  await cancel.getByRole('button', { name: 'O‘zgarishni bekor qilish' }).click();
  await expect(cancel).toBeHidden();
  await expect(global(page).getByTestId('settings-scheduled')).toHaveCount(0);
  await expect(page.getByTestId('delivery-center-value')).toContainText('30 000');
});

test('b0e9ab7: izoh juda qisqa — maydon xatosi, saqlanmaydi', async ({ page }) => {
  await signIn(page);
  await openDelivery(page);
  await page.getByTestId('delivery-global-edit').click();
  await page.locator('#delivery-center-input').fill('25000');
  await page.locator('#delivery-address-input').fill('45000');
  await page.locator('#delivery-comment').fill('ok');
  await expect(page.locator('#delivery-comment-error')).toHaveText('Izoh kamida 3 belgi');
  await expect(page.getByTestId('delivery-save')).toBeDisabled();
  await page.locator('#delivery-comment').fill('   ');
  await expect(page.getByTestId('delivery-save-reason')).toHaveText('Izoh yozing (kamida 3 belgi): kim so‘radi va nega. Keyin «Saqlash» yonadi.');
  await expect(page.getByTestId('delivery-save')).toBeDisabled();
});

test.describe('planshet 768', () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  test('yetkazish: kartalar bitta ustunda, tahrir paneli tarifdan keyin', async ({ page }) => {
    await signIn(page);
    await openDelivery(page);
    await page.getByTestId('delivery-global-edit').click();
    const boxes = await Promise.all(['delivery-global', 'tariff-card', 'delivery-edit', 'delivery-audit'].map((id) => page.getByTestId(id).boundingBox()));
    const tops = boxes.map((box) => box?.y ?? 0);
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
  });
});

test.describe('telefon 390', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('yetkazish: rejimlar va audit ro‘yxat ko‘rinishida, tarix pastki bandda', async ({ page }) => {
    await signIn(page);
    await openDelivery(page);
    await expect(page.getByTestId('delivery-modes').getByRole('listitem')).toHaveCount(3);
    await expect(page.getByTestId('delivery-audit-rows').getByRole('listitem')).toHaveCount(2);
    await global(page).getByRole('button', { name: 'O‘zgarishlar tarixi' }).click();
    await expect(page.getByTestId('delivery-history-list').getByTestId('settings-history-item')).toHaveCount(2);
  });
});
