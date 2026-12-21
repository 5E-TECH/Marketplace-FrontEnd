import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { LIVE_POLICY, settingsState } from '../../src/mocks/settingsStore';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-48 «Narx siyosati darajalari»: kategoriya va mahsulot darajasida ko'rinadigan yetkazish summasi va ustama
 * (`/admin/settings/price-levels`; №171 dizayni yo'q — admin-yetkazish «Kategoriya va mahsulot» naqshi). Mock backend
 * qoidalarini takrorlaydi (BE-09 `setPolicy`, `assertVisibleWithinTariff`; kategoriya — SUPERADMIN, mahsulot — ADMIN).
 * Sana qotirilgan: 14.01.2027, 14:37 (Toshkent) — brauzer va server soati (`mockNow`) bir xil.
 * Superadmin — Akmal S. (900000008), admin — Nodira K. (900000007), operator — 900000003, sotuvchi — 900000001.
 */
test.use({ viewport: { width: 1440, height: 1000 } });

const NOW = Date.parse('2027-01-14T09:37:00.000Z');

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

async function openLevels(page: Page) {
  await page.goto('/admin/settings/price-levels');
  await expect(page.getByRole('heading', { name: 'Narx darajalari', level: 1 })).toBeVisible();
  await expect(page.getByTestId('level-tree')).toBeVisible();
}

const row = (page: Page, key: string) => page.getByTestId('level-tree').locator(`[data-row="${key}"]`);
const editor = (page: Page) => page.getByTestId('level-edit');
const confirm = (page: Page) => page.getByTestId('level-confirm');
/** Pul maydonidagi qiymat guruhlarni bo'linmas bo'shliq bilan ajratadi. */
const money = (value: string) => new RegExp(`^${value.replace(/\s/g, '\\s')}$`);

/** Izoh majburiy (backend: izohsiz 400) — tahrir panelidagi (yoki oynadagi) yagona izoh maydoni. */
const comment = (page: Page) => page.locator('#level-category-comment, #level-product-comment');

async function saveLevel(page: Page, note = 'Narx siyosati qarori') {
  await comment(page).fill(note);
  await page.getByTestId('level-save').click();
  await confirm(page).getByRole('button', { name: 'Saqlash' }).click();
  await expect(confirm(page)).toBeHidden();
}

/** Operator ekrani (alohida kontekst, mock bazasi o'sha): Aziza — «Simsiz quloqchinlar» (501, Elektronika). */
async function operatorSees(browser: Browser, center: string, door: string) {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport: { width: 1440, height: 1000 } });
  await installMockApi(context, { reset: false });
  const operator = await context.newPage();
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
  await expect(form).toContainText(`Markazgacha ${center} so‘m · eshikkacha ${door} so‘m`);
  await form.getByRole('radio', { name: 'Eshikkacha' }).click();
  await expect(operator.getByTestId('order-sum')).toContainText(`Yetkazish (eshikkacha) ${door} so‘m`);
  await context.close();
}

test('TC1 kategoriya «eshikkacha» 45 000 → shu kategoriyadagi mahsulot sahifasi va operator ekranida 45 000; auditga yoziladi', async ({ page, browser }) => {
  await signIn(page);
  await openLevels(page);
  await expect(row(page, 'global')).toContainText('Global sukut');
  await expect(row(page, 'global')).toContainText('30 000');
  await expect(row(page, 'c:11')).toContainText('globaldan');
  await expect(row(page, 'p:501')).toContainText('50 000');

  await page.getByTestId('level-edit-c:11').click();
  await expect(editor(page)).toContainText('Tahrirlash — kategoriya sozlamasi');
  await expect(editor(page)).toContainText('Elektronika');
  await expect(page.getByTestId('level-save')).toBeDisabled();
  // Qisman rejimda eshikkacha = markazgacha + eshik qo'shimchasi (backend qoidasi): 45 000 ↔ 25 000.
  await page.locator('#level-category-address').fill('45000');
  await expect(editor(page)).toContainText('Qisman rejimda eshikkacha = markazgacha + eshik qo‘shimchasi: 50 000 so‘m');
  await expect(page.getByTestId('level-save')).toBeDisabled();
  await page.locator('#level-category-center').fill('25000');
  await expect(page.locator('#level-category-center')).toHaveValue(money('25 000'));
  await expect(page.getByTestId('level-check')).toHaveText('Ikkala summa Elchi tarifidan oshmaydi');
  await page.locator('#level-category-comment').fill('Elektronika aksiyasi');
  await expect(page.getByTestId('level-change')).toContainText('Eshikkacha:Oldin:50 000 so‘m (global sukutdan)Keyin:45 000 so‘m');
  await page.getByTestId('level-save').click();
  await expect(confirm(page)).toContainText('«Elektronika» sozlamasini saqlaysizmi?');
  await expect(confirm(page)).toContainText('Elchi tarifidan oshmaydi: 25 000 ≤ 40 000 · 45 000 ≤ 60 000');
  await confirm(page).getByRole('button', { name: 'Saqlash' }).click();
  await expect(confirm(page)).toBeHidden();
  await expect(page.getByText('Elektronika: markazgacha 25 000 so‘m, eshikkacha 45 000 so‘m — darhol. Audit jurnaliga yozildi.')).toBeVisible();
  expect(db.categoryPolicies['11']).toMatchObject({ visibleCenter: 25_000, visibleAddress: 45_000 });

  await expect(row(page, 'c:11')).toContainText('25 000');
  await expect(row(page, 'c:11')).toContainText('45 000');
  await expect(row(page, 'c:11')).toContainText('o‘zidamarkazgacha, eshikkacha');
  await expect(row(page, 'p:501')).toContainText('45 000');
  await expect(row(page, 'p:501')).toContainText('Elektronikadan');
  // Audit: kim, daraja, oldin → keyin, izoh (mezon 2).
  const audit = page.getByTestId('level-audit-rows').getByRole('row').first();
  await expect(audit).toContainText('14.01.2027 14:37Akmal S.');
  await expect(audit).toContainText('Elektronika');
  // Daraja birinchi marta yozildi (oldin qator yo'q) — «Kiritildi».
  await expect(audit).toContainText('Kiritildi: markazgacha 25 000 · eshikkacha 45 000');
  await expect(audit).toContainText('Izoh: Elektronika aksiyasi');
  expect(db.policyAudit[0]).toMatchObject({ action: 'pricing.policy.update', entityType: 'PricePolicy', entityId: '11', meta: { scope: 'CATEGORY', comment: 'Elektronika aksiyasi' } });

  // Mahsulot sahifasi: narx darajasi va asosiy yorliqdagi «Yetkazish — mijoz ko‘radi».
  await page.goto('/admin/products/501?tab=price');
  const level = page.getByTestId('product-level');
  await expect(level.getByTestId('product-level-visible')).toContainText('Eshikkacha — mijoz ko‘radi45 000 so‘m');
  await expect(level.getByTestId('product-level-visible')).toContainText('«Elektronika» kategoriyasidan');
  // Narx kartasi: mijoz jami = tasdiqlangan narx + markazgacha (262 000 + 25 000).
  await expect(page.getByTestId('price-tab')).toContainText('mijoz jami 287 000 so‘m');
  await page.goto('/admin/products/501');
  await expect(page.getByText('25 000 · 45 000 so‘m')).toBeVisible();

  await operatorSees(browser, '25 000', '45 000');
});

test('TC2 mahsulot darajasida 40 000 kategoriyadagi 45 000 ni bekor qiladi (ADMIN o‘zgartiradi)', async ({ page, browser }) => {
  db.categoryPolicies['11'] = { visibleCenter: 25_000, visibleAddress: 45_000 };
  await signIn(page, '900000007');
  await page.goto('/admin/products/501?tab=price');
  const level = page.getByTestId('product-level');
  await expect(level.getByTestId('product-level-own')).toHaveText('o‘z qiymati yo‘q');
  await expect(level.getByTestId('product-level-visible')).toContainText('45 000');
  await level.getByTestId('product-level-edit').click();
  const dialog = page.getByTestId('level-dialog');
  await expect(dialog).toContainText('Simsiz quloqchinlar');
  // Mahsulotda ustama o'zgarmaydi (backend `ProductPricePolicyDto`) — faqat o'qiladi.
  await expect(dialog.getByTestId('level-markup-readonly')).toContainText('global sukutdan');
  await page.locator('#level-product-address').fill('40000');
  await expect(dialog).toContainText('Qisman rejimda eshikkacha = markazgacha + eshik qo‘shimchasi: 45 000 so‘m');
  await page.locator('#level-product-center').fill('20000');
  await page.locator('#level-product-comment').fill('Raqobatchi narxi');
  await page.getByTestId('level-save').click();
  // Ko'rinadigan summa kamaydi — yashirilgan qism tovar narxiga qo'shilishi va tasdiq oqibati ogohlantiriladi.
  await expect(confirm(page).getByTestId('level-hidden-warn')).toContainText('mahsulot qayta tasdiqlanguncha sotuvchilarga ko‘rinmaydi');
  await confirm(page).getByRole('button', { name: 'Saqlash' }).click();
  await expect(confirm(page)).toBeHidden();
  await expect(dialog).toBeHidden();
  await expect(level.getByTestId('product-level-own')).toHaveText('markazgacha 20 000 · eshikkacha 40 000');
  await expect(level.getByTestId('product-level-visible')).toContainText('Eshikkacha — mijoz ko‘radi40 000 so‘m');
  expect(db.productPolicies['501']).toEqual({ visibleCenter: 20_000, visibleAddress: 40_000 });
  expect(db.policyAudit[0]).toMatchObject({ entityType: 'Product', entityId: '501', meta: { scope: 'PRODUCT', comment: 'Raqobatchi narxi' } });
  // Shu mahsulot auditi (mezon 2): summalar ham ko'rinadi.
  await page.goto('/admin/products/501?tab=audit');
  await expect(page.getByTestId('product-audit')).toContainText('Yetkazish rejimi: yuqori sozlamadan · ko‘rinadigan yetkazish: markazgacha 20 000 so‘m, eshikkacha 40 000 so‘m');

  await openLevels(page);
  await expect(row(page, 'c:11')).toContainText('45 000');
  await expect(row(page, 'p:501')).toContainText('40 000');
  await expect(row(page, 'p:501')).toContainText('o‘zida');
  await expect(row(page, 'p:505')).toContainText('45 000');
  await operatorSees(browser, '20 000', '40 000');
});

test('TC3 tarifdan katta summa: maydon xatosi (saqlab bo‘lmaydi) va server xatosi o‘zgarishsiz ko‘rinadi', async ({ page }) => {
  await signIn(page);
  await openLevels(page);
  await page.getByTestId('level-edit-c:13').click();
  await page.getByRole('radio', { name: 'Alohida' }).click();
  await page.locator('#level-category-address').fill('70000');
  await expect(page.locator('#level-category-address')).toHaveAttribute('aria-invalid', 'true');
  await expect(editor(page)).toContainText('Elchi tarifi 60 000 so‘m dan oshmasin');
  await expect(page.getByTestId('level-save')).toBeDisabled();
  await expect(page.getByTestId('level-save-reason')).toContainText('1');

  // Mahsulot — o'z og'irligi bilan (508 Changyutgich, 6 kg: markazgacha tarifi 52 000).
  await page.getByTestId('level-edit-p:508').click();
  await expect(editor(page)).toContainText('Changyutgich');
  await page.locator('#level-product-center').fill('53000');
  await expect(editor(page)).toContainText('Elchi tarifi 52 000 so‘m dan oshmasin');
  await page.locator('#level-product-center').fill('52000');
  await expect(page.getByTestId('level-check')).toHaveText('Ikkala summa Elchi tarifidan oshmaydi');

  // Server: tarif shu orada arzonlashgan (boshqa oynada yangi tarif) — ekran eski tarif bilan o'tkazadi, server 400.
  await page.getByTestId('level-edit-p:501').click();
  await expect(editor(page)).toContainText('Simsiz quloqchinlar');
  settingsState.tariffs.push({ id: '9', centerBase: 35_000, baseWeightGrams: 3_000, perExtraKg: 4_000, addressExtra: 20_000, effectiveFrom: new Date(NOW - 60_000).toISOString(), createdBy: 'U-0008', createdAt: new Date(NOW - 60_000).toISOString(), isDeleted: false });
  await page.locator('#level-product-center').fill('38000');
  await page.locator('#level-product-address').fill('58000');
  await expect(page.getByTestId('level-check')).toHaveText('Ikkala summa Elchi tarifidan oshmaydi');
  await comment(page).fill('Tarif kelishuvi');
  await page.getByTestId('level-save').click();
  await confirm(page).getByRole('button', { name: 'Saqlash' }).click();
  await expect(confirm(page).getByRole('alert')).toContainText('Ko‘rinadigan yetkazish (markazgacha) Elchi tarifidan (35000) oshmaydi');
  await expect(confirm(page)).toBeVisible();
  expect(db.productPolicies['501']).toBeUndefined();
});

test('TC4 «Merosga qaytarish» → kategoriya qiymati o‘chadi, global sukut ishlaydi', async ({ page }) => {
  db.categoryPolicies['11'] = { visibleCenter: 25_000, visibleAddress: 45_000, markupCapPercent: 20 };
  await signIn(page);
  await openLevels(page);
  await expect(row(page, 'c:11')).toContainText('45 000');
  await page.getByTestId('level-edit-c:11').click();
  // Bitta maydon — o'z «Merosga qaytarish»; hammasi — pastdagi tugma.
  await page.getByTestId('level-category-markup-reset').click();
  await expect(page.locator('#level-category-markup')).toHaveValue('');
  await page.getByTestId('level-reset-all').click();
  await expect(page.locator('#level-category-center')).toHaveValue('');
  await expect(page.locator('#level-category-address')).toHaveValue('');
  await expect(page.getByTestId('level-change')).toContainText('Markazgacha:Oldin:25 000 so‘mKeyin:30 000 so‘m (global sukutdan)');
  await comment(page).fill('Kategoriya globalga qaytdi');
  await page.getByTestId('level-save').click();
  await expect(confirm(page)).toBeVisible();
  await expect(confirm(page).getByTestId('level-hidden-warn')).toHaveCount(0);
  await confirm(page).getByRole('button', { name: 'Saqlash' }).click();
  await expect(confirm(page)).toBeHidden();
  expect(db.categoryPolicies['11']).toMatchObject({ visibleCenter: null, visibleAddress: null, markupCapPercent: null });
  await expect(row(page, 'c:11')).toContainText('30 000');
  await expect(row(page, 'c:11')).toContainText('50 000');
  await expect(row(page, 'c:11')).toContainText('globaldan');
  await expect(row(page, 'p:501')).toContainText('50 000');
  await expect(row(page, 'p:501')).toContainText('+10%');
  await expect(page.getByTestId('level-audit-rows').getByRole('row').first()).toContainText('Ustama chegarasi: 20% → meros · Markazgacha: 25 000 → meros · Eshikkacha: 45 000 → meros');
});

test('TC5 kategoriya ustamasi o‘zgardi → sotuvchi sahifasidagi narx chegarasi ham (FE-05 TC4: 276 000 → 299 000)', async ({ page, browser }) => {
  await signIn(page);
  await openLevels(page);
  await expect(row(page, 'p:505')).toContainText('+10%');
  await page.getByTestId('level-edit-c:11').click();
  await page.locator('#level-category-markup').fill('20');
  await saveLevel(page);
  await expect(row(page, 'c:11')).toContainText('+20%');
  await expect(row(page, 'p:505')).toContainText('+20%');
  await expect(row(page, 'p:505')).toContainText('Elektronikadan');

  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport: { width: 1440, height: 1000 } });
  await installMockApi(context, { reset: false });
  const seller = await context.newPage();
  await seller.goto('/login');
  await seller.getByLabel('Telefon raqami').fill('900000001');
  await seller.getByRole('button', { name: 'Kod olish' }).click();
  await seller.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await seller.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(seller).toHaveURL(/\/affiliate$/);
  await seller.goto('/affiliate/offers/505');
  await expect(seller.getByText(/Narxni 299 000 so‘mgacha oshirsangiz/)).toBeVisible();
  // Sahifa sozlamasi: chegara 251 000 – 299 000; 277 000 endi chegarada (oldin 276 000 dan oshardi).
  await seller.goto('/affiliate/offers');
  const card = seller.getByTestId('offer-card').filter({ has: seller.getByRole('heading', { name: 'Aqlli soat' }) });
  await card.getByRole('button', { name: 'Sahifa yaratish' }).click();
  await seller.getByTestId('stream-ready').getByRole('link', { name: 'Sozlash' }).click();
  const price = seller.getByLabel('Sahifadagi narx', { exact: true });
  await price.fill('300000');
  await expect(seller.getByTestId('price-card').getByRole('alert')).toContainText('Narx 251 000 – 299 000 so‘m oralig‘ida bo‘lishi kerak');
  await price.fill('299000');
  await seller.getByTestId('changes-card').getByRole('button', { name: 'Saqlash' }).click();
  await expect(seller.getByText('Sozlamalar saqlandi', { exact: true })).toBeVisible();
  await context.close();
});

test('mezon 3: ustama chegarasi serverdan (kodda qotirilmagan) — global 12.5% daraxt va tahrirda', async ({ page }) => {
  LIVE_POLICY.markupCapPercent = 12.5;
  await signIn(page);
  await openLevels(page);
  await expect(row(page, 'global')).toContainText('+12.5%');
  await expect(row(page, 'p:501')).toContainText('+12.5%');
  await page.getByTestId('level-edit-c:12').click();
  await expect(page.locator('#level-category-markup')).toHaveAttribute('placeholder', '12.5');
  await expect(editor(page)).toContainText('bo‘sh — yuqoridan 12.5%');
});

test('taklif: kuchga kirish vaqti — ertaga 00:00 dan «Alohida» — belgi, audit «Rejalashtirilgan», vaqti kelgach amalda', async ({ page, context }) => {
  // Kategoriya va mahsulotda rejalashtirish backendda yo'q (faqat global) — taklif rejimi (`mockSettingsApi=taklif`).
  await context.addCookies([{ name: 'mockSettingsApi', value: 'taklif', url: test.info().project.use.baseURL }]);
  await signIn(page);
  await openLevels(page);
  await page.getByTestId('level-edit-c:13').click();
  await page.getByRole('radio', { name: 'Alohida' }).click();
  await page.getByTestId('level-when-later').check();
  await expect(page.getByTestId('level-change')).toContainText('15.01.2027, 00:00 dan');
  await comment(page).fill('Yangi yetkazish shartnomasi');
  await page.getByTestId('level-save').click();
  await expect(confirm(page)).toContainText(/Kuchga kiradi\s*15\.01\.2027,? 00:00/);
  await confirm(page).getByRole('button', { name: 'Saqlash' }).click();
  await expect(confirm(page)).toBeHidden();
  await expect(row(page, 'c:13')).toContainText('15.01 dan: Alohida');
  await expect(row(page, 'c:13')).toContainText('Qisman');
  const audit = page.getByTestId('level-audit-rows').getByRole('row').first();
  await expect(audit).toContainText('Kiritildi: rejim Alohida');
  await expect(audit).toContainText(/15\.01\.2027,? 00:00/);
  await expect(audit).toContainText('Rejalashtirilgan');

  await setNow(page, context, Date.parse('2027-01-14T19:05:00.000Z'));
  await page.reload();
  await expect(row(page, 'c:13')).toContainText('Alohida');
  await expect(row(page, 'c:13')).not.toContainText('15.01 dan');
  await expect(row(page, 'p:504')).toContainText('Alohida');
});

test('backend b0e9ab7: rejalashtirish yo‘q (darhol), mahsulot qiymati audit jurnalidan; ADMIN kategoriyani faqat ko‘radi', async ({ page, context }) => {
  await signIn(page, '900000007');
  await openLevels(page);
  await expect(page.getByTestId('level-audit-fallback')).toBeVisible();
  await page.getByTestId('level-edit-c:11').click();
  await expect(page.getByTestId('level-locked')).toHaveText('Kategoriya sozlamasini superadmin o‘zgartiradi.');
  await expect(page.locator('#level-category-center')).toBeDisabled();
  await expect(page.getByTestId('level-save')).toHaveCount(0);

  await page.getByTestId('level-edit-p:502').click();
  await expect(editor(page)).toContainText('Oshxona tarozisi');
  await expect(page.getByTestId('level-when-later')).toBeDisabled();
  await expect(page.getByTestId('level-no-schedule')).toHaveText('Belgilangan vaqtga saqlash serverda hali yo‘q — o‘zgarish darhol kuchga kiradi.');
  await page.getByRole('radio', { name: 'Bepul' }).click();
  // Sahifa ochilgandan 2 daqiqa keyin saqlanadi: darhol o'zgarish «Rejalashtirilgan» deb ko'rinmasin (real backendda topilgan).
  await setNow(page, context, NOW + 120_000);
  await saveLevel(page);
  await expect(row(page, 'p:502')).toContainText('Bepul');
  await expect(row(page, 'p:502')).toContainText('o‘zidarejim');
  const audit = page.getByTestId('level-audit-rows').getByRole('row').first();
  await expect(audit).toContainText('Oshxona tarozisi');
  await expect(audit).toContainText('14.01.2027 14:39');
  await expect(audit).not.toContainText('Rejalashtirilgan');
  await page.reload();
  await expect(row(page, 'p:502')).toContainText('Bepul');
});

test('b0e9ab7: izoh majburiy — izohsiz «Saqlash» yopiq va sababi yozilgan; 1–2 belgi — maydon xatosi', async ({ page }) => {
  await signIn(page);
  await openLevels(page);
  await page.getByTestId('level-edit-c:13').click();
  await page.getByRole('radio', { name: 'Alohida' }).click();
  await expect(page.locator('#level-category-comment')).toHaveAttribute('aria-required', 'true');
  await expect(editor(page)).toContainText('Sozlama o‘zgarsa majburiy: 3–500 belgi, kim so‘radi va nega — audit jurnaliga yoziladi.');
  await expect(page.getByTestId('level-save')).toBeDisabled();
  await expect(page.getByTestId('level-save-reason')).toHaveText('Izoh yozing (kamida 3 belgi): kim so‘radi va nega. Keyin «Saqlash» yonadi.');
  await comment(page).fill('ab');
  await expect(page.locator('#level-category-comment')).toHaveAttribute('aria-invalid', 'true');
  await expect(editor(page)).toContainText('Izoh kamida 3 belgi');
  await expect(page.getByTestId('level-save')).toBeDisabled();
  await comment(page).fill('  Yetkazish shartnomasi  ');
  await expect(page.getByTestId('level-save')).toBeEnabled();
  await page.getByTestId('level-save').click();
  await expect(confirm(page)).toContainText('IzohYetkazish shartnomasi');
  const sent = page.waitForRequest((request) => request.url().includes('/admin/pricing/policy/categories/13') && request.method() === 'PUT');
  await confirm(page).getByRole('button', { name: 'Saqlash' }).click();
  expect((await sent).postDataJSON()).toEqual({ deliveryMode: 'SEPARATE', comment: 'Yetkazish shartnomasi' });
  await expect(confirm(page)).toBeHidden();
  expect(db.policyAudit[0]).toMatchObject({ entityId: '13', meta: { scope: 'CATEGORY', comment: 'Yetkazish shartnomasi' } });
});

test('b0e9ab7: server izohsiz yoki «effectiveFrom» bilan so‘rovni rad etadi — xato oynada, qiymat o‘zgarmaydi', async ({ page }) => {
  await signIn(page);
  await openLevels(page);
  // Brauzerdagi so'rov tanasi almashtiriladi: izoh olib tashlanadi va `effectiveFrom` qo'shiladi (backend 400 massivi).
  await page.route('**/api/v1/admin/products/502/price-policy', async (route) => {
    const rest = { ...(route.request().postDataJSON() as Record<string, unknown>) };
    delete rest.comment;
    // `fallback` — mock marshrutiga o'zgargan tana bilan (`continue` tarmoqqa ketardi).
    await route.fallback({ postData: JSON.stringify({ ...rest, effectiveFrom: '2027-01-15T00:00:00+05:00' }) });
  });
  await page.getByTestId('level-edit-p:502').click();
  await page.getByRole('radio', { name: 'Bepul' }).click();
  await comment(page).fill('Aksiya');
  await page.getByTestId('level-save').click();
  const response = page.waitForResponse((item) => item.url().includes('/admin/products/502/price-policy') && item.request().method() === 'PUT');
  await confirm(page).getByRole('button', { name: 'Saqlash' }).click();
  // Backend `ValidationPipe`: avval noma'lum maydon, keyin izoh xabarlari (dekoratorlar pastdan); ekranda — birinchisi.
  expect((await response).status()).toBe(400);
  expect(await (await response).json()).toMatchObject({
    errorCode: 'VALIDATION_ERROR',
    message: ['property effectiveFrom should not exist', 'comment must be shorter than or equal to 500 characters', 'comment must be longer than or equal to 3 characters', 'comment must be a string'],
    details: [{ field: 'effectiveFrom' }, { field: 'comment' }, { field: 'comment' }, { field: 'comment' }],
  });
  await expect(confirm(page).getByRole('alert')).toContainText('property effectiveFrom should not exist');
  await expect(confirm(page)).toBeVisible();
  expect(db.productPolicies['502']).toBeUndefined();
});

test('planshet (900) va telefon (390): gorizontal aylanma yo‘q, telefonda tahrir — oynada', async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 900, height: 1000 });
  await openLevels(page);
  await expect(page.getByTestId('level-tree').getByRole('columnheader', { name: 'Daraja · qayerdan' })).toBeVisible();
  await page.getByTestId('level-edit-c:12').click();
  await expect(editor(page)).toBeVisible();
  // Saqlangan eshikkacha qisman rejim qoidasiga mos emas — jadvalda amaldagisi va yozilgani.
  await expect(row(page, 'c:12')).toContainText('yozilgan 45 000');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await openLevels(page);
  await expect(row(page, 'c:11')).toContainText('Qisman · 30 000 · 50 000 · +10%');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.getByTestId('level-edit-c:11').click();
  const dialog = page.getByTestId('level-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('#level-category-center')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
