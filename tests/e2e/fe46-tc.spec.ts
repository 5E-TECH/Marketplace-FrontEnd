import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { resetMockNotifications } from '../../src/mocks/handlers/common';
import { decideMockFraud, mockFraudSnapshot, resetMockFraud } from '../../src/mocks/handlers/fraud';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { findMockUserById } from '../../src/mocks/fixtures/users';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-46 «Sifat va choralar» (sotuvchi-sifat-choralar №87) va chegaralar auditi (superadmin-sozlama-firibgarlik №197).
 * Mock — taklif docs/api-taklif/fe-46-sifat-choralar.md (§1 choralar, §2 ushlangan haq, §3 sifat, §4 xabar, §5 audit)
 * va FE-21 firibgarlik ombori: admin qarori shu ombordan sotuvchiga ko'rinadi. Namuna vaqti — 14.01.2027, 14:37.
 * Sotuvchilar: Diyor S. (930000107, ogohlantirilgan), Ilhom B. (930000106, haq ushlangan), Firdavs O. (900104000,
 * ochiq spam hodisasi), Bobur Y. (930000110, bloklangan), Jasur (900000001, chorasiz).
 */
const NOW = Date.parse('2027-01-14T09:37:00Z');

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context, page }) => {
  test.setTimeout(90_000);
  await installMockApi(context);
  resetMockFraud(NOW);
  resetMockNotifications(NOW);
  await page.clock.setFixedTime(NOW);
});

async function loginSeller(page: Page, phone: string) {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/affiliate$/);
}

async function loginStaff(page: Page, phone = '900000007') {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Ikkinchi foydalanuvchi — o'sha mock bazada (reset yo'q), o'sha soat bilan. */
async function secondPage(browser: Browser, viewport = { width: 1440, height: 1000 }) {
  const context = await browser.newContext({ viewport });
  await installMockApi(context, { reset: false });
  const page = await context.newPage();
  await page.clock.setFixedTime(NOW);
  return page;
}

async function openQuality(page: Page, query = '') {
  await page.goto(`/affiliate/quality${query}`);
  await expect(page.getByTestId('sq-page')).toBeVisible();
}

/** Server javobi (`data`) — sahifa o'zi ishlatadigan sessiya bilan. */
async function api<T>(page: Page, path: string): Promise<{ status: number; body: T }> {
  return page.evaluate(async (url) => {
    const token = sessionStorage.getItem('elchi_access_token');
    const response = await fetch(url, { credentials: 'include', headers: token ? { authorization: `Bearer ${token}` } : {} });
    const json = (await response.json().catch(() => null)) as { data?: unknown } | null;
    return { status: response.status, body: (json && typeof json === 'object' && 'data' in json ? json.data : json) as T };
  }, `/api/v1${path}`);
}

/** Boshqa sotuvchi bilan kirish uchun — sessiyani tozalash. */
async function signOut(page: Page) {
  await page.context().clearCookies();
  await page.evaluate(() => { sessionStorage.clear(); localStorage.clear(); });
}

/** Mock holati: `missing` (404) | `slow` | `error` (500). */
async function scenario(context: BrowserContext, value: string) {
  await context.addCookies([{ name: 'mockSellerQuality', value, url: test.info().project.use.baseURL }]);
}

async function noHorizontalScroll(page: Page) {
  const size = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(size.scroll).toBeLessThanOrEqual(size.client);
}

/** Mijoz telefoni (998 bilan yoki 9 raqam) — sahifa matnida bo'lmasin (niqoblangani `****1234` bo'lishi mumkin). */
const PHONE = /(?<![\d*])(?:\+?998[\s-]?)?\(?\d{2}\)?[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}(?!\d)/;

interface MeasureDto { id: string; action: string; reason: string; status: string; streamCode: string | null; leadId: string | null }
interface QualityDto { items: { code: string; leads: number; valid: number; confirmed: number; delivered: number; refused: number }[]; thresholds: { validPercent: number; confirmPercent: number; minLeads: number } }

const banner = (page: Page) => page.getByTestId('sq-banner');
const measureRow = (page: Page, id: string) => page.getByTestId(`sq-measure-${id}`);

test.describe('FE-46 test holatlari', () => {
  test('TC1 ogohlantirilgan sotuvchi — qizil banner, jazo zinasi va choralar tarixi', async ({ page }) => {
    await loginSeller(page, '930000107');
    // Menyuda — «Sifat va choralar».
    await page.getByRole('link', { name: 'Sifat va choralar' }).first().click();
    await expect(page).toHaveURL(/\/affiliate\/quality$/);
    await expect(page.getByRole('heading', { name: 'Sifat va choralar', level: 1 })).toBeVisible();

    // Dizayn (sotuvchi-sifat-choralar №87): ogohlantirish banneri — sariq belgi; qizil — chegaradan past qiymatlar.
    await expect(banner(page)).toHaveAttribute('data-tone', 'warning');
    await expect(banner(page).getByRole('heading')).toHaveText('m5t8kd sahifasi: sifat past — ogohlantirish');
    const state = page.getByTestId('sq-quality-m5t8kd').getByTestId('sq-row-state');
    await expect(state).toHaveText('Chegaradan past');
    await expect(state).toHaveCSS('color', 'rgb(190, 42, 59)');
    await expect(banner(page)).toContainText('11.01.2027 da yaroqli lid 55% bo‘ldi (51 lid). Chegara — 60%, kamida 50 lidda. Takrorlansa, sahifa to‘xtatiladi. Bugungi tekshiruv ham chegaradan past.');
    const ladder = page.getByTestId('sq-ladder');
    await expect(ladder.locator('[data-step="1"]')).toHaveAttribute('data-done', 'true');
    await expect(ladder.locator('[data-step="2"]')).not.toHaveAttribute('data-done', 'true');
    await expect(ladder).toContainText('Haqni 30 kungacha ushlab turish');
    await expect(page.getByTestId('sq-now')).toHaveText('Hozir: 1-qadam — ogohlantirish');

    // Choralar tarixi: 1 ta, sabab FE-21 qaroridagi matn.
    const measures = page.getByTestId('sq-measures');
    await expect(measures.getByRole('heading')).toHaveText('Choralar — 1 ta');
    const row = measureRow(page, '4');
    await expect(row).toContainText('11.01.2027');
    await expect(row).toContainText('Ogohlantirish');
    await expect(row).toContainText('m5t8kd');
    await expect(row.getByTestId('sq-measure-reason')).toContainText('51 lid, yaroqli 55% (28 / 51) — chegara 60%');
    await expect(row.getByTestId('sq-measure-status')).toHaveText('Amalda');

    // Tafsilot — dalil va nima qilish kerak; URL da chora.
    await banner(page).getByRole('button', { name: 'Tafsilot' }).click();
    const dialog = page.getByTestId('sq-measure-dialog');
    await expect(page).toHaveURL(/measure=4/);
    await expect(dialog.getByRole('heading')).toHaveText('Ogohlantirish — m5t8kd');
    await expect(dialog).toContainText('Platforma (admin)');
    await expect(dialog.getByTestId('sq-dialog-evidence')).toContainText('51 lid');
    await expect(dialog).toContainText('Ogohlantirishdan keyin faqat yangi trafik o‘lchanadi.');
    await dialog.getByRole('button', { name: 'Yopish' }).last().click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/affiliate\/quality$/);
  });

  test('TC2 chegara o‘zgarishi audit jurnaliga yoziladi va sotuvchi qoidasida ko‘rinadi', async ({ page, browser }) => {
    await loginStaff(page, '900000008');
    await page.goto('/admin/settings/fraud');
    const card = page.getByTestId('fraud-settings');
    await card.getByRole('button', { name: 'O‘zgartirish' }).click();
    await page.getByLabel('Yaroqli lid, kamida').fill('65');
    await page.getByTestId('fraud-save').click();
    const dialog = page.getByTestId('fraud-save-dialog');
    await dialog.getByLabel('Izoh').fill('Pilot natijasi: chegara oshirildi');
    await dialog.getByRole('button', { name: 'Saqlash' }).click();
    await expect(page.getByText('Saqlandi', { exact: true })).toBeVisible();
    await expect(page.getByTestId('fraud-row-quality_min_valid_percent')).toContainText('65 %');

    // Audit jurnali: kim, nima edi → nima bo'ldi (taklif §5).
    await page.goto('/admin/audit-logs?entityType=FraudSetting');
    const log = page.getByRole('row').filter({ hasText: 'fraud.setting.update' });
    await expect(log).toHaveCount(1);
    await expect(log).toContainText('quality_min_valid_percent');
    const audit = await api<{ items: { action: string; entityId: string; meta: { before: number; after: number; comment: string } }[] }>(page, '/admin/audit?entityType=FraudSetting');
    expect(audit.body.items[0]).toMatchObject({ action: 'fraud.setting.update', entityId: 'quality_min_valid_percent', meta: { before: 60, after: 65, comment: 'Pilot natijasi: chegara oshirildi' } });

    // Sotuvchi «Qoidalar» va sifat chegarasi — yangi qiymat.
    const seller = await secondPage(browser);
    await loginSeller(seller, '930000107');
    await openQuality(seller);
    await expect(seller.getByTestId('sq-rules')).toContainText('50+ lidda yaroqli < 65% yoki tasdiq < 25%');
    await expect(seller.getByTestId('sq-meters-m5t8kd')).toContainText('chegara 65%');
    await seller.context().close();
  });

  test('TC3 360 px — gorizontal aylantirish yo‘q (banner, sifat, choralar, oyna)', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await loginSeller(page, '930000107');
    await openQuality(page);
    await expect(page.getByTestId('sq-page')).toHaveAttribute('data-layout', 'phone');
    await expect(page.getByTestId('sq-now')).toHaveText('Hozir: 1-qadam');
    await expect(page.getByTestId('sq-quality-list')).toBeVisible();
    await noHorizontalScroll(page);
    await page.getByRole('button', { name: /Ogohlantirish, 11\.01\.2027.* — tafsilot/ }).click();
    await expect(page.getByTestId('sq-measure-dialog')).toBeVisible();
    await noHorizontalScroll(page);
    await page.keyboard.press('Escape');

    // Ushlangan haq va blok holatlari ham.
    await signOut(page);
    await loginSeller(page, '930000106');
    await openQuality(page);
    await expect(page.getByTestId('sq-fee')).toBeVisible();
    await noHorizontalScroll(page);
  });

  test('TC4 admin ogohlantirishi (FE-21 qarori) — sotuvchida chora, sabab va kabinet xabari', async ({ page, browser }) => {
    const reason = 'Bir IP dan 7 ta ariza — raqobatchi trafigi; reklama manbasini tekshiring';
    await loginStaff(page);
    await page.goto('/admin/fraud?state=ALL&period=all&incident=11');
    const panel = page.getByTestId('fraud-incident');
    await expect(panel).toHaveAttribute('data-incident', '11');
    await panel.getByRole('radio', { name: /Ogohlantirish/ }).check();
    await panel.getByLabel('Sabab va dalil').fill(reason);
    await page.getByTestId('fraud-decide').click();
    const history = page.getByTestId('fraud-history');
    const adminRow = history.getByRole('row').filter({ hasText: reason });
    await expect(adminRow).toContainText('Ogohlantirish');
    await expect(adminRow).toContainText('Firdavs O.');

    const seller = await secondPage(browser);
    await loginSeller(seller, '900104000');
    // Kabinet xabari (backend BE-66: `data = {action, streamId, streamCode}`, matn — backenddagidek): qo'ng'iroqchada,
    // bosilsa — «Sifat va choralar» (chora ID si kelmaydi), chora oynasi «Tafsilot» bilan.
    const bell = seller.getByTestId('notification-bell');
    await expect(bell).toHaveAccessibleName(/Bildirishnomalar: \d+/);
    await bell.click();
    const item = seller.getByTestId('notification-item').filter({ hasText: 'Sahifa h2q7vz' });
    await expect(item).toHaveAttribute('data-type', 'fraud_measure');
    await expect(item).toContainText('Ogohlantirish');
    await expect(item).toContainText(`Sahifa h2q7vz bo‘yicha sizga ogohlantirish berildi. Sabab: ${reason}. Takrorlansa sahifa to‘xtatilishi mumkin.`);
    await item.getByRole('link').click();
    await expect(seller).toHaveURL(/\/affiliate\/quality$/);
    await banner(seller).getByRole('button', { name: 'Tafsilot' }).click();
    const dialog = seller.getByTestId('sq-measure-dialog');
    await expect(dialog.getByRole('heading')).toHaveText('Ogohlantirish — h2q7vz');
    await expect(dialog).toContainText(reason);
    await dialog.getByRole('button', { name: 'Yopish' }).last().click();

    // Banner va tarix — admin yozgan sabab o'zgarishsiz (2-mezon).
    await expect(banner(seller)).toHaveAttribute('data-tone', 'warning');
    await expect(banner(seller).getByRole('heading')).toHaveText('h2q7vz sahifasi: ogohlantirish — spam lid');
    await expect(banner(seller)).toContainText(`14.01.2027 · sabab: ${reason}. Takrorlansa, jazo zinasidagi keyingi qadam qo‘llanadi.`);
    const { body } = await api<{ items: MeasureDto[] }>(seller, '/affiliate/fraud/measures');
    const warn = body.items.find((measure) => measure.action === 'WARN');
    expect(warn?.reason).toBe(reason);
    await expect(measureRow(seller, warn?.id ?? '').getByTestId('sq-measure-reason')).toContainText(reason);
    const adminReason = await adminRow.textContent();
    expect(adminReason).toContain(reason);
    await seller.context().close();
  });

  test('TC5 ushlab turilgan haq — summa shu sahifada', async ({ page }) => {
    await loginSeller(page, '930000106');
    await openQuality(page);
    await expect(banner(page).getByRole('heading')).toHaveText('L-1242 bo‘yicha haq ushlab turilgan');
    await expect(page.getByTestId('sq-now')).toHaveText('Hozir: 2-qadam — haq ushlab turilgan');
    // Ogohlantirishsiz, tizim ushlagan: zinada faqat 2-qadam belgilangan (holatlar dizayni).
    await expect(page.getByTestId('sq-ladder').locator('[data-step="1"]')).not.toHaveAttribute('data-done', 'true');
    await expect(page.getByTestId('sq-ladder').locator('[data-step="2"]')).toHaveAttribute('data-done', 'true');
    const fee = page.getByTestId('sq-fee');
    // Buyurtma yetkazilmagan — summa hali yo'q (o'ylab topilmaydi).
    await expect(page.getByTestId('sq-fee-1242')).toContainText('L-1242 · b6n3xs');
    await expect(page.getByTestId('sq-fee-1242')).toContainText('hali yozilmagan');
    await expect(page.getByTestId('sq-fee-1242')).toContainText('admin qaroriga qadar · 30 kungacha');
    await expect(fee).toContainText('Buyurtma hali yetkazilmagan — haq yozilmagan.');

    // Yetkazildi: ledger dagi haq (taklif §2) — summa ushlangan.
    const hold = mockFraudSnapshot().store.holds.find((item) => item.leadId === '1242');
    if (!hold) throw new Error('hold 1242');
    Object.assign(hold, { delivered: true, amount: 65_000 });
    await page.reload();
    await expect(page.getByTestId('sq-fee-1242')).toContainText('65 000 so‘m');
    await expect(fee).not.toContainText('Buyurtma hali yetkazilmagan');
    const { body } = await api<{ heldAmount: number }>(page, '/affiliate/fraud/fee-holds');
    expect(body.heldAmount).toBe(65_000);

    // Bloklashda bekor qilingan haq — summasi bilan (Bobur; mock da kirish uchun blok olib turiladi).
    const bobur = findMockUserById('U-0110');
    if (!bobur) throw new Error('U-0110');
    bobur.isBlocked = false;
    try {
      await signOut(page);
      await loginSeller(page, '930000110');
      await openQuality(page);
      await expect(banner(page).getByRole('heading')).toHaveText('Hisobingiz bloklangan');
      await expect(banner(page)).toContainText('ushlab turilgan haq bekor qilingan — 58 000 so‘m');
      await expect(page.getByTestId('sq-fee-1187')).toContainText('58 000 so‘m');
      await expect(page.getByTestId('sq-fee-1187')).toContainText('Bekor qilindi');
    } finally {
      bobur.isBlocked = true;
    }
  });

  test('TC6 A sotuvchi B ning choralarini ko‘rmaydi', async ({ page }) => {
    await loginSeller(page, '900000001');
    await openQuality(page);
    await expect(banner(page).getByRole('heading')).toHaveText('Choralar yo‘q');
    await expect(page.getByTestId('sq-now')).toHaveText('Hozir: chora yo‘q');
    await expect(page.getByTestId('sq-measures')).toHaveCount(0);
    await expect(page.getByTestId('sq-fee-total')).toHaveText('0 so‘m');
    for (const other of ['m5t8kd', 'b6n3xs', 'h2q7vz', 'L-1242', '51 lid']) await expect(page.getByTestId('sq-page')).not.toContainText(other);
    const measures = await api<{ items: MeasureDto[]; total: number }>(page, '/affiliate/fraud/measures');
    expect(measures.body).toMatchObject({ items: [], total: 0 });
    const holds = await api<{ items: unknown[] }>(page, '/affiliate/fraud/fee-holds');
    expect(holds.body.items).toEqual([]);
    // Admin ro'yxati sotuvchiga yopiq.
    expect((await api(page, '/admin/fraud/actions')).status).toBe(403);

    // Diyor — faqat o'zi.
    await signOut(page);
    await loginSeller(page, '930000107');
    const own = await api<{ items: MeasureDto[] }>(page, '/affiliate/fraud/measures');
    expect(own.body.items.map((item) => item.id)).toEqual(['4']);
    await openQuality(page);
    for (const other of ['b6n3xs', 'h2q7vz', 'L-1242', 'Ilhom', 'Firdavs']) await expect(page.getByTestId('sq-page')).not.toContainText(other);
  });
});

test.describe('FE-46 mezonlar', () => {
  test('1-mezon: holatdagi qiymatlar — server javobi bilan bir xil', async ({ page }) => {
    await loginSeller(page, '930000107');
    await openQuality(page);
    const quality = await api<QualityDto>(page, '/affiliate/fraud/quality');
    expect(quality.status).toBe(200);
    const pct = (part: number, whole: number) => `${Math.round((part / whole) * 100).toString()}%`;
    for (const row of quality.body.items) {
      const ui = page.getByTestId(`sq-quality-${row.code}`);
      if (row.leads > 0) {
        await expect(ui).toContainText(String(row.leads));
        await expect(ui).toContainText(pct(row.valid, row.leads));
      }
    }
    await expect(page.getByTestId('sq-quality-check')).toContainText('oxirgi tekshiruv 14:20');
    const measures = await api<{ items: MeasureDto[]; total: number }>(page, '/affiliate/fraud/measures');
    await expect(page.getByTestId('sq-measures').getByRole('heading')).toHaveText(`Choralar — ${measures.body.total.toString()} ta`);
    for (const item of measures.body.items) await expect(measureRow(page, item.id).getByTestId('sq-measure-reason')).toContainText(item.reason);
  });

  test('3-mezon: mijoz telefoni hech qayerda yo‘q (sahifa, oyna, javoblar)', async ({ page }) => {
    // Admin sababiga telefon yozsa ham — sotuvchiga niqoblangan (taklif §1).
    expect(decideMockFraud('11', 'WARN', 'Mijoz +998 90 123 45 67 shikoyat qildi: spam')).toBe(201);
    await loginSeller(page, '900104000');
    await openQuality(page);
    const measures = await api<{ items: MeasureDto[] }>(page, '/affiliate/fraud/measures');
    expect(JSON.stringify(measures.body)).not.toMatch(/998|123 45 67/);
    expect(measures.body.items[0]?.reason).toBe('Mijoz ****4567 shikoyat qildi: spam');
    expect(await page.getByTestId('sq-page').innerText()).not.toMatch(PHONE);
    await expect(banner(page)).toContainText('****4567');
    for (const path of ['/affiliate/fraud/fee-holds', '/affiliate/fraud/quality']) {
      expect(JSON.stringify((await api(page, path)).body)).not.toMatch(PHONE);
    }
    await page.getByTestId('sq-measures').getByRole('button', { name: /— tafsilot$/ }).first().click();
    expect(await page.getByTestId('sq-measure-dialog').innerText()).not.toMatch(PHONE);
  });
});

test.describe('FE-46 holatlar (sotuvchi-sifat-choralar.holatlar)', () => {
  test('sahifa to‘xtatildi — banner, zina, sifat jadvalida «To‘xtatilgan»', async ({ page }) => {
    expect(decideMockFraud('12', 'STOP_STREAM', '11.01 dagi ogohlantirishdan keyin ham yaroqli lid 53%, tasdiq 21% (64 lid).')).toBe(201);
    await loginSeller(page, '930000107');
    await openQuality(page);
    await expect(banner(page).getByRole('heading')).toHaveText('m5t8kd sahifasi to‘xtatildi — sifatsiz trafik');
    await expect(banner(page)).toContainText('64 lid: yaroqli 53%, tasdiq 21%. Chegara — 60% va 25% (kamida 50 lidda). 11.01.2027 da ogohlantirish berilgan edi. Kelgan lidlar operatorlarda qoladi.');
    await expect(page.getByTestId('sq-now')).toHaveText('Hozir: 1-qadam · sahifa to‘xtatildi');
    await expect(page.getByTestId('sq-quality-m5t8kd').getByTestId('sq-row-state')).toHaveText('To‘xtatilgan');
    await expect(page.getByTestId('sq-measures').getByRole('heading')).toHaveText('Choralar — 2 ta');
    await expect(measureRow(page, '4').getByTestId('sq-measure-status')).toHaveText('Bajarildi');
  });

  test('haq qo‘yib yuborildi — yashil banner, faol chora yo‘q', async ({ page }) => {
    expect(decideMockFraud('10', 'RELEASE_FEE', 'Mijoz — sotuvchining qo‘shnisi, buyurtma haqiqiy')).toBe(201);
    await loginSeller(page, '930000106');
    await openQuality(page);
    await expect(banner(page)).toHaveAttribute('data-tone', 'success');
    await expect(banner(page).getByRole('heading')).toHaveText('Tekshiruv tugadi — L-1242 haqi qo‘yib yuborildi');
    await expect(page.getByTestId('sq-now')).toHaveText('Hozir: chora yo‘q');
    await expect(page.getByTestId('sq-fee-1242')).toContainText('qo‘yib yuborildi');
    await expect(measureRow(page, '7').getByTestId('sq-measure-status')).toHaveText('Tugadi');
  });

  test('oxirgi ogohlantirish — admin haqni ushlaganda', async ({ page }) => {
    expect(decideMockFraud('8', 'HOLD_FEE', 'Kuryer naqd pulni topshirmagan: L-1049')).toBe(201);
    await loginSeller(page, '930000107');
    await openQuality(page);
    await expect(banner(page).getByRole('heading')).toHaveText('L-1049 bo‘yicha haq ushlab turilgan');
    await expect(page.getByTestId('sq-final')).toContainText('Oxirgi ogohlantirish');
    await expect(page.getByTestId('sq-final')).toContainText('Yana qoida buzilsa — hisob bloklanadi va ushlab turilgan haq bekor qilinadi.');
    await expect(page.getByTestId('sq-now')).toHaveText('Hozir: 2-qadam — haq ushlab turilgan');
  });

  test('bloklangan — 3-qadam, kreativ o‘chirildi qatori', async ({ page }) => {
    const bobur = findMockUserById('U-0110');
    if (!bobur) throw new Error('U-0110');
    bobur.isBlocked = false;
    try {
      await loginSeller(page, '930000110');
      await openQuality(page);
      await expect(page.getByTestId('sq-now')).toHaveText('Hozir: 3-qadam — bloklandi');
      await expect(page.getByTestId('sq-measures').getByRole('heading')).toHaveText('Choralar — 2 ta');
      await expect(measureRow(page, '5')).toContainText('Kreativ o‘chirildi');
      await expect(measureRow(page, '6')).toContainText('Sotuvchi bloklandi');
      // Sahifalar to'xtatilgan — sifat jadvali ko'rsatilmaydi (holatlar dizayni 4).
      await expect(page.getByTestId('sq-quality')).toHaveCount(0);
    } finally {
      bobur.isBlocked = true;
    }
  });

  test('yuklanmoqda, xato va «server hali bermaydi» (404) — soxta qator yo‘q', async ({ page, context }) => {
    await loginSeller(page, '930000107');
    await scenario(context, 'slow');
    await page.goto('/affiliate/quality');
    await expect(page.getByTestId('sq-page').getByText('Yuklanmoqda…').first()).toBeVisible();

    await scenario(context, 'error');
    await page.goto('/affiliate/quality');
    await expect(page.getByTestId('sq-banner-error')).toContainText('Ma’lumot kelmadi', { timeout: 15_000 });
    await expect(page.getByTestId('sq-measures-error')).toContainText('Qayta urinish');

    await scenario(context, 'missing');
    await page.goto('/affiliate/quality');
    await expect(banner(page)).toHaveAttribute('data-state', 'missing');
    await expect(banner(page)).toContainText('Server choralar ro‘yxatini hali bermaydi.');
    await expect(page.getByTestId('sq-measures-missing')).toBeVisible();
    await expect(page.getByTestId('sq-fee-missing')).toBeVisible();
    await expect(page.getByTestId('sq-quality')).toHaveAttribute('data-source', 'stats');
    await expect(page.getByTestId('sq-quality-check')).toContainText('oxirgi 7 kun');
    await expect(page.locator('[data-testid^="sq-measure-"][data-testid$="4"]')).toHaveCount(0);
  });

  test('planshet — ustunlar: Sana, Chora, Sabab va dalil', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 1000 });
    await loginSeller(page, '930000107');
    await openQuality(page);
    const head = page.getByTestId('sq-measures-table').getByRole('columnheader');
    await expect(head.filter({ visible: true })).toHaveCount(4);
    expect(await head.filter({ visible: true }).allInnerTexts()).toEqual(['SANA', 'CHORA', 'SABAB VA DALIL', 'AMALLAR']);
    await noHorizontalScroll(page);
  });
});
