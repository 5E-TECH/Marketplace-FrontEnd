import { expect, test, type Browser, type Page } from '@playwright/test';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { setMockNow } from '../../src/mocks/mockClock';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';
import { mainNav, pageTitle } from './support/shell';

/**
 * FE-57 «YaTT operator kabineti (ro‘yxat, balans, pul yechish) va admin «Operator bozori»» — TC1–TC3 va qabul
 * mezonlari. Backendda hali yo'q (BE-80, BE-81) — mock taklif bo'yicha (docs/api-taklif/fe-57-yatt-operator.md).
 * Namuna YaTT operatorlar (SMS kod 123456): 900005701 Sardor — faol, balansi bor; 900005702 Malika — tekshiruvda;
 * 900005703 Bekzod — rad etilgan; 900005705 Javohir — shartnomaning yangi versiyasi. Soat — 14.01.2027, 14:37 (Toshkent).
 */
const NOW = Date.parse('2027-01-14T09:37:00Z');
const STAFF_OPERATOR_MENU = ['Ish joyi', 'Rejalashtirilgan qo‘ng‘iroqlar', 'Mening qo‘ng‘iroqlarim', 'Mening buyurtmalarim', 'Smenam', 'Statistikam'];

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context, page }) => {
  test.setTimeout(90_000);
  await installMockApi(context);
  setMockNow(NOW);
  await page.clock.setFixedTime(NOW);
});

async function smsLogin(page: Page, phone: string) {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
}

async function staffLogin(page: Page, phone: string) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
}

/** Boshqa foydalanuvchi bilan kirish uchun: sessiya cookie'si va saqlangan token o'chiriladi. */
async function signOut(page: Page) {
  await page.context().clearCookies();
  await page.evaluate(() => sessionStorage.clear());
}

/** Ariza maydoni (yorliq «JShShIR *»). */
const field = (page: Page, label: string) => page.getByRole('textbox', { name: new RegExp(`^${label}`) });

async function fillApplication(page: Page, values: { pinfl?: string; certificateDate?: string } = {}) {
  await field(page, 'Familiya').fill('Rahimov');
  await field(page, 'Ism').fill('Aziz');
  await field(page, 'JShShIR').fill(values.pinfl ?? '31507996540011');
  await field(page, 'STIR').fill('567890123');
  await field(page, 'Guvohnoma raqami').fill('9012346');
  await page.getByRole('textbox', { name: 'Berilgan sana' }).fill(values.certificateDate ?? '10.05.2026');
  await field(page, 'Bank').fill('Kapitalbank');
  await field(page, 'MFO').fill('01158');
  await field(page, 'Hisob raqami').fill('20218000900987654321');
}

/** Admin «Operator bozori» da arizani tasdiqlaydi (alohida kontekst, o'sha mock baza). */
async function approveAsAdmin(browser: Browser, applicationId: string, name: string) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await installMockApi(context, { reset: false });
  const admin = await context.newPage();
  await admin.clock.setFixedTime(NOW);
  await staffLogin(admin, '900000007');
  await expect(admin).toHaveURL(/\/admin\//);
  await admin.goto('/admin/users?tab=market');
  await expect(admin.getByRole('tab', { name: 'Operator bozori' })).toHaveAttribute('aria-selected', 'true');
  await admin.getByTestId(`market-item-${applicationId}`).click();
  const detail = admin.getByTestId('market-detail');
  await expect(detail).toContainText(name);
  const approve = detail.getByTestId('market-approve');
  await expect(approve).toBeDisabled();
  for (const box of await detail.getByTestId('market-checklist').getByRole('checkbox').all()) await box.check();
  await expect(approve).toBeEnabled();
  await approve.click();
  const dialog = admin.getByTestId('market-approve-dialog');
  await dialog.getByRole('button', { name: 'Tasdiqlash' }).click();
  await expect(dialog).toBeHidden();
  await expect(admin.getByTestId(`market-item-${applicationId}`)).toHaveCount(0);
  await context.close();
}

test.describe('FE-57 test holatlari', () => {
  test('TC1: ro‘yxat (telefon → ma’lumotlar → shartnoma) → «Tekshiruvda», ish joyi yopiq', async ({ page }) => {
    await page.goto('/register/operator');
    await expect(pageTitle(page)).toHaveText('YaTT operator arizasi');
    await page.getByLabel('Telefon raqami').fill('933001122');
    await page.getByRole('button', { name: 'Kod olish' }).click();
    await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
    await page.getByRole('button', { name: 'Tasdiqlash', exact: true }).click();

    await expect(pageTitle(page)).toHaveText('Shaxs, YaTT va bank ma’lumotlari');
    // Bo'sh forma — xatolar, keyingi qadam ochilmaydi.
    await page.getByTestId('operator-application-submit').click();
    await expect(page.getByText('Maydonni to‘ldiring').first()).toBeVisible();
    await fillApplication(page, { certificateDate: '15.01.2027' });
    await page.getByTestId('operator-application-submit').click();
    await expect(pageTitle(page)).toHaveText('Shaxs, YaTT va bank ma’lumotlari');
    await page.getByRole('textbox', { name: 'Berilgan sana' }).fill('10.05.2026');
    await expect(field(page, 'Hisob raqami')).toHaveValue('2021 8000 9009 8765 4321');
    await page.getByTestId('operator-application-submit').click();

    await expect(pageTitle(page)).toHaveText('Xizmat shartnomasi');
    await expect(page.getByTestId('operator-contract')).toContainText('YaTT operator xizmat shartnomasi');
    const submit = page.getByTestId('operator-register-submit');
    await expect(submit).toBeDisabled();
    await page.getByRole('checkbox', { name: 'Shartnomani o‘qidim va qabul qilaman' }).check();
    await page.getByRole('checkbox', { name: /Shaxsiy ma’lumotlarim qayta ishlanishiga roziman/ }).check();
    await submit.click();

    await expect(page).toHaveURL(/\/operator\/application$/);
    await expect(page.getByTestId('operator-application-badge')).toHaveText('Tekshiruvda');
    await expect(pageTitle(page)).toHaveText('Arizangiz tekshirilmoqda');
    await expect(page.getByTestId('operator-application-pending')).toContainText('Rahimov Aziz');
    // Mezon 1: tasdiqsiz ish joyi va kabinet ochilmaydi.
    for (const path of ['/operator', '/operator/cabinet', '/operator/calls']) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/operator\/application$/);
    }
    await expect(mainNav(page)).toHaveCount(0);
  });

  test('TC2: admin tasdiqladi → ish joyi va «Kabinetim» ochildi (mezon 1)', async ({ browser, page }) => {
    await smsLogin(page, '900005702');
    await expect(page).toHaveURL(/\/operator\/application$/);
    await expect(page.getByTestId('operator-application-badge')).toHaveText('Tekshiruvda');

    await approveAsAdmin(browser, 'OA-5702', 'Ergasheva Malika');

    await page.reload();
    await expect(page).toHaveURL(/\/operator$/);
    await expect(mainNav(page).getByRole('link')).toHaveText([...STAFF_OPERATOR_MENU, 'Kabinetim']);
    await mainNav(page).getByRole('link', { name: 'Kabinetim' }).click();
    await expect(page).toHaveURL(/\/operator\/cabinet$/);
    await expect(page.getByTestId('cabinet-status')).toContainText('Faol');
    // Yangi operator: haq hali yo'q — pul yechish yopiq, sababi ko'rinadi.
    await expect(page.getByTestId('wallet-available')).toHaveText('0 so‘m');
    const panel = page.getByTestId('withdraw-panel');
    await expect(panel).toContainText('Hali yechadigan pul yo‘q');
    await expect(panel.getByTestId('withdraw-submit')).toBeDisabled();
    await expect(panel.getByTestId('withdraw-lock')).toHaveText('«Mavjud» kamida 50 000 so‘m bo‘lganda ochiladi.');
  });

  test('TC3: 40 000 — «Kamida 50 000 so‘m kiriting», yuborish yopiq; server ham rad etadi; 50 000 — so‘rov ketdi', async ({ page }) => {
    await smsLogin(page, '900005701');
    await expect(page).toHaveURL(/\/operator$/);
    await page.goto('/operator/cabinet');
    const panel = page.getByTestId('withdraw-panel');
    const submit = panel.getByTestId('withdraw-submit');
    await expect(submit).toBeDisabled();

    let posted = 0;
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().includes('/operator/withdrawals')) posted += 1;
    });
    const input = panel.getByTestId('withdraw-amount');
    await input.fill('40000');
    await expect(panel.getByTestId('withdraw-error')).toHaveText('Kamida 50 000 so‘m kiriting');
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(submit).toBeDisabled();
    await input.press('Enter');
    expect(posted).toBe(0);

    // Server ham o'sha qoidani tutadi (UI chetlab o'tilsa ham).
    const forced = await page.evaluate(async () => {
      const token = sessionStorage.getItem('elchi_access_token');
      const response = await fetch('/api/v1/operator/withdrawals', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ amount: 40_000 }),
      });
      return { status: response.status, body: (await response.json()) as { errorCode?: string; reason?: string } };
    });
    expect(forced).toMatchObject({ status: 400, body: { errorCode: 'BUSINESS_RULE_VIOLATION', reason: 'WITHDRAWAL_BELOW_MIN' } });

    await input.fill('50000');
    await expect(panel.getByTestId('withdraw-error')).toHaveCount(0);
    await expect(panel.getByTestId('calc-net')).toHaveText('50 000 so‘m');
    await submit.click();
    const confirm = page.getByTestId('withdraw-confirm');
    await expect(confirm.getByTestId('confirm-net')).toHaveText('50 000 so‘m');
    await confirm.getByRole('button', { name: 'So‘rov yuborish' }).click();
    await expect(page.locator('.ant-notification-notice').last()).toContainText('So‘rov yuborildi');
    await expect(page).toHaveURL(/tab=withdrawals/);
    await expect(page.getByTestId('withdrawal-rows')).toContainText('50 000');
    // Kuniga 1 ta: bugungi so'rov — forma o'rnida, keyingisi ertaga.
    await expect(panel.getByTestId('today-request')).toBeVisible();
    await expect(panel.getByTestId('withdraw-amount')).toHaveCount(0);
  });
});

test.describe('FE-57 qabul mezonlari', () => {
  test('mezon 2: balans moliya ta’riflari bilan — jami = mavjud + ushlab turilgan + o‘tkazilgan, tarix bilan bir xil', async ({ page }) => {
    await smsLogin(page, '900005701');
    await page.goto('/operator/cabinet');
    await expect(page.getByTestId('wallet-available')).toHaveText('66 000 so‘m');
    await expect(page.getByTestId('wallet-hold')).toHaveText('27 000 so‘m');
    await expect(page.getByTestId('wallet-total')).toHaveText('153 000 so‘m');
    await expect(page.getByTestId('wallet-equation')).toHaveText('Jami 153 000 = mavjud 66 000 + ushlab turilgan 27 000 + hisobga o‘tkazilgan 60 000');
    await expect(page.getByTestId('cabinet-fee')).toContainText('17 ta buyurtma · har biri 9 000 so‘m');
    const rows = page.getByTestId('movement-rows');
    await expect(rows).toContainText('Teskari yozuv');
    await expect(rows).toContainText('−9 000');
  });

  test('mezon 3: soliq va to‘lov 8-bo‘lim bo‘yicha — YaTT soliqni o‘zi to‘laydi, pul YaTT hisobiga', async ({ page }) => {
    await smsLogin(page, '900005701');
    await page.goto('/operator/cabinet');
    const panel = page.getByTestId('withdraw-panel');
    await expect(panel.getByTestId('withdraw-account')).toContainText('Kapitalbank');
    await expect(panel.getByTestId('withdraw-account')).toContainText('6701');
    await panel.getByTestId('withdraw-amount').fill('60000');
    await expect(panel.getByTestId('withdraw-calc')).toContainText('YaTT soliqni o‘zi to‘laydi');
    await expect(panel.getByTestId('calc-net')).toHaveText('60 000 so‘m');
  });

  test('rad etilgan ariza: sabab ko‘rinadi, tuzatib qayta yuboriladi → yana «Tekshiruvda»', async ({ page }) => {
    await smsLogin(page, '900005703');
    await expect(page).toHaveURL(/\/operator\/application$/);
    await expect(page.getByTestId('operator-reject-reason')).toContainText('YaTT guvohnomasi topilmadi yoki amal qilmaydi');
    await expect(page.getByTestId('operator-application-rejected')).toContainText('«Guvohnoma raqami reyestrda topilmadi — guvohnomadagi raqamni tekshirib qayta yuboring.»');
    await field(page, 'Guvohnoma raqami').fill('6789014');
    await page.getByTestId('operator-application-submit').click();
    await expect(page.getByTestId('operator-application-badge')).toHaveText('Tekshiruvda');
  });

  test('shartnomaning yangi versiyasi: qabul qilguncha ish joyi yopiq, qabul qilgach ochiladi', async ({ page }) => {
    await smsLogin(page, '900005705');
    await expect(page).toHaveURL(/\/operator\/application$/);
    await expect(page.getByTestId('operator-application-contract')).toContainText('Shartnoma kutilmoqda');
    const submit = page.getByTestId('operator-contract-submit');
    await expect(submit).toBeDisabled();
    await page.getByRole('checkbox', { name: 'Shartnomani o‘qidim va qabul qilaman' }).check();
    await submit.click();
    await expect(page).toHaveURL(/\/operator$/);
    await expect(mainNav(page).getByRole('link', { name: 'Kabinetim' })).toBeVisible();
  });

  test('shtatdagi operator: menyu o‘zgarmagan, YaTT so‘rovi yo‘q, «Kabinetim» — 403', async ({ page }) => {
    const independentCalls: string[] = [];
    page.on('request', (request) => {
      if (/\/operator\/(independent|earnings|withdrawals)/.test(request.url())) independentCalls.push(request.url());
    });
    await staffLogin(page, '900000003');
    await expect(page).toHaveURL(/\/operator$/);
    await expect(mainNav(page).getByRole('link')).toHaveText(STAFF_OPERATOR_MENU);
    await page.goto('/operator/cabinet');
    await expect(page.getByTestId('forbidden-page')).toContainText('Bu kabinet YaTT operatorlar uchun');
    expect(independentCalls).toEqual([]);
  });

  test('admin: «Operator bozori» — navbat, rad etish oynasi (sabab va izoh majburiy), qabul qilinganlar jadvali; noto‘g‘ri rol — 403', async ({ page }) => {
    await staffLogin(page, '900000007');
    await expect(page).toHaveURL(/\/admin\//);
    await page.goto('/admin/users?tab=market');
    await expect(page.getByTestId('market-card-PENDING')).toContainText('2');
    await expect(page.getByTestId('market-queue').getByTestId(/^market-item-/)).toHaveCount(2);
    // Navbat — eskisi tepada va tanlangan.
    await expect(page.getByTestId('market-detail')).toContainText('Qodirova Shahnoza');
    await page.getByTestId('market-reject').click();
    const dialog = page.getByTestId('market-reject-dialog');
    await dialog.getByRole('button', { name: 'Rad etish' }).click();
    await expect(dialog.getByText('Sababni tanlang').last()).toBeVisible();
    await dialog.getByTestId('market-reject-reason').selectOption({ label: 'JShShIR F.I.Sh. ga mos emas' });
    await dialog.getByTestId('market-reject-comment').fill('JShShIR boshqa shaxsga tegishli');
    await dialog.getByRole('button', { name: 'Rad etish' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('market-card-REJECTED')).toContainText('2');
    await page.getByTestId('market-card-APPROVED').click();
    await expect(page).toHaveURL(/holat=APPROVED/);
    const approved = page.getByTestId('market-table-APPROVED').locator('tbody tr');
    await expect(approved).toHaveCount(2);
    await expect(approved.first()).toContainText('Aliyev S.');
    await expect(approved.first()).toContainText('Nodira Karimova');

    // Moliya — /admin/users ga kira olmaydi.
    await signOut(page);
    await staffLogin(page, '900000006');
    await page.goto('/admin/users?tab=market');
    await expect(page.getByTestId('forbidden-page')).toBeVisible();
  });

  test('server hali bermasa (404): ariza holati, balans va navbat — halol izoh, soxta raqam yo‘q', async ({ browser, page }) => {
    await page.route('**/api/v1/operator/independent/me', (route) => route.fulfill({ status: 404, json: { statusCode: 404, message: 'Cannot GET /api/v1/operator/independent/me', errorCode: 'NOT_FOUND' } }));
    await smsLogin(page, '900005701');
    await expect(page).toHaveURL(/\/operator\/application$/);
    await expect(pageTitle(page)).toHaveText('Ariza holati hali mavjud emas');
    await expect(page.getByTestId('operator-gate-missing')).toContainText('Server ariza holatini hali bermaydi.');
    await expect(mainNav(page)).toHaveCount(0);

    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await installMockApi(context, { reset: false });
    await context.route('**/api/v1/admin/operator-applications**', (route) => route.fulfill({ status: 404, json: { statusCode: 404, message: 'Cannot GET /api/v1/admin/operator-applications', errorCode: 'NOT_FOUND' } }));
    const admin = await context.newPage();
    await staffLogin(admin, '900000007');
    await admin.goto('/admin/users?tab=market');
    await expect(admin.getByTestId('market-missing')).toBeVisible();
    await expect(admin.getByTestId('market-card-PENDING')).toContainText('—');
    await admin.getByRole('tab', { name: 'Xodimlar' }).click();
    await expect(admin.getByRole('table').first()).toBeVisible();
    await context.close();

    // Ariza bor, lekin haq va pul yechish yo'llari yo'q (BE-81 BE-80 dan keyin) — bloklar ichida halol izoh.
    const cabinet = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await installMockApi(cabinet, { reset: false });
    await cabinet.route(/\/api\/v1\/operator\/(earnings|withdrawals)/, (route) => route.fulfill({ status: 404, json: { statusCode: 404, message: 'Cannot GET', errorCode: 'NOT_FOUND' } }));
    const operator = await cabinet.newPage();
    await operator.clock.setFixedTime(NOW);
    await smsLogin(operator, '900005701');
    await operator.goto('/operator/cabinet');
    await expect(operator.getByTestId('cabinet-balance-missing')).toContainText('Haq balansi hali mavjud emas');
    await expect(operator.getByTestId('history-missing-movements')).toContainText('Tarix hali mavjud emas');
    await expect(operator.getByTestId('cabinet-fee')).toContainText('server hali bermaydi');
    await expect(operator.getByTestId('withdraw-panel')).toHaveCount(0);
    await expect(operator.getByTestId('cabinet-status')).toContainText('Faol');
    await cabinet.close();
  });

  test('360 px: ro‘yxat, ariza holati va kabinet gorizontal siljimaydi', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    const noOverflow = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.goto('/register/operator');
    await expect(pageTitle(page)).toHaveText('YaTT operator arizasi');
    await noOverflow();
    await smsLogin(page, '900005702');
    await expect(page.getByTestId('operator-application-badge')).toHaveText('Tekshiruvda');
    await noOverflow();
    await signOut(page);
    await smsLogin(page, '900005701');
    await page.goto('/operator/cabinet');
    await expect(page.getByTestId('operator-cabinet')).toHaveAttribute('data-layout', 'phone');
    await expect(page.getByTestId('wallet-available')).toHaveText('66 000 so‘m');
    await noOverflow();
  });
});
