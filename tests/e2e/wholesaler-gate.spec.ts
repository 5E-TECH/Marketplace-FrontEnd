import { expect, test, type Browser, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';
import { mainNav, pageTitle } from './support/shell';

/**
 * FE-23 (optovik-royxat, optovik-yopiq, optovik-imzo; BE-30): kabinet darvozasi. O'zi ro'yxatdan o'tish (SMS →
 * rekvizitlar → shartnoma → PENDING), qoralama, STIR band; holat sahifasi (tekshiruvda, hujjat so'raldi, rad etildi,
 * to'xtatilgan); imzo sahifasi (imzolangan, qog'oz shartnoma, imzo yiqildi). Mock SMS kod — 123456.
 */
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  await installMockApi(context);
});

const CABINET_MENU = ['Bosh sahifa', 'Mahsulotlar', 'Postavkalar', 'Qoldiq', 'Buyurtmalar', 'Qaytganlar va brak', 'To‘lovlar va aktlar', 'Profil'];
const SAVDO = () => db.inbound.wholesalers.find((item) => item.id === '7')!;

/** Rekvizit maydoni (yorliq «STIR *» — YaTT radio izohida ham «STIR» so'zi bor). */
const field = (page: Page, label: string) => page.getByRole('textbox', { name: new RegExp(`^${label.replace(/[()]/g, '\\$&')}`) });

async function smsLogin(page: Page, phone: string) {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
}

/** Admin optovik kartasidan «Kabinetga taklif» (BE-30 `POST /admin/wholesalers/{id}/owner`). */
async function inviteToCabinet(browser: Browser, id: string) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await installMockApi(context, { reset: false });
  const admin = await context.newPage();
  await admin.goto('/login');
  await openStaffLogin(admin);
  await admin.getByLabel('Telefon raqami').fill('900000007');
  await admin.getByLabel('Parol').fill('Secure123');
  await admin.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(admin).toHaveURL(/\/admin\//);
  await admin.goto(`/admin/wholesalers/${id}`);
  await admin.getByRole('region', { name: 'Kabinet' }).getByRole('button', { name: 'Kabinetga taklif' }).click();
  await admin.getByTestId('invite-dialog').getByRole('button', { name: 'Taklif yuborish' }).click();
  await expect(admin.getByRole('region', { name: 'Kabinet' })).toContainText('Taklif yuborildi');
  await context.close();
}

/** Ro'yxat 1-qadami: raqam → SMS kod → «Tasdiqlash». */
async function verifyPhone(page: Page, phone: string) {
  await expect(page.getByRole('heading', { level: 1, name: 'Optovik sifatida ro‘yxatdan o‘tish' })).toBeVisible();
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Tasdiqlash', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Kompaniya va bank rekvizitlari' })).toBeVisible();
}

async function fillCompany(page: Page, values: { name: string; tin: string; director: string; bank?: string; mfo?: string; account?: string }) {
  await page.getByRole('radio', { name: /Yuridik shaxs/ }).check();
  await field(page, 'Kompaniya nomi').fill(values.name);
  await field(page, 'STIR').fill(values.tin);
  await field(page, 'Rahbar (F.I.Sh.)').fill(values.director);
  await field(page, 'Yuridik manzil').fill('Toshkent shahri, Mirobod tumani');
  await field(page, 'Bank').fill(values.bank ?? 'Kapitalbank ATB');
  await field(page, 'MFO').fill(values.mfo ?? '01158');
  await field(page, 'Hisob raqami').fill(values.account ?? '20208000900123456789');
}

/** 3-qadam: ikkala belgi → «Arizani yuborish». */
async function acceptContract(page: Page) {
  await expect(page.getByRole('heading', { level: 1, name: 'Komissiya shartnomasi' })).toBeVisible();
  const submit = page.getByRole('button', { name: 'Arizani yuborish' });
  await expect(submit).toBeDisabled();
  await page.getByRole('checkbox', { name: 'Shartnomani o‘qidim va qabul qilaman' }).check();
  await page.getByRole('checkbox', { name: /Shaxsiy ma’lumotlarim qayta ishlanishiga roziman/ }).check();
  await expect(submit).toBeEnabled();
  return submit;
}

async function signChecks(page: Page) {
  await page.getByRole('checkbox', { name: 'Shartnomani o‘qidim va qabul qilaman' }).check();
  await page.getByRole('checkbox', { name: /Shaxsiy ma’lumotlarim qayta ishlanishiga roziman/ }).check();
}

test.describe('o‘zi ro‘yxatdan o‘tish', () => {
  test('SMS → rekvizitlar (xatolar) → shartnoma → ariza yuborildi → tekshiruvda; kutayotganda faqat mahsulotlar ochiq', async ({ page }) => {
    await page.goto('/register/wholesaler');
    await verifyPhone(page, '977771301');
    await expect(page.getByText('Tasdiqlangan raqam: +998 97 777 13 01.')).toBeVisible();

    // Tur tanlanmaguncha maydonlar yo'q, «Davom etish» yopiq.
    await expect(page.getByRole('button', { name: 'Davom etish' })).toBeDisabled();
    await fillCompany(page, { name: 'Yangi Savdo MChJ', tin: '30741', director: 'Karimov Aziz Botirovich', mfo: '011', account: '2020 8000' });
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await expect(page.getByText('3 ta maydonda xato')).toBeVisible();
    await expect(page.getByText('STIR 9 raqamdan iborat bo‘lishi kerak')).toBeVisible();
    await expect(page.getByText('MFO 5 raqamdan iborat bo‘lishi kerak')).toBeVisible();
    await expect(page.getByText('Hisob raqami 20 raqamdan iborat bo‘lishi kerak')).toBeVisible();

    await field(page, 'STIR').fill('309112233');
    await field(page, 'MFO').fill('01158');
    await field(page, 'Hisob raqami').fill('20208000900123456789');
    // Hisob raqami 4 tadan guruhlanadi.
    await expect(field(page, 'Hisob raqami')).toHaveValue('2020 8000 9001 2345 6789');
    await expect(page.getByText(/Qoralama shu qurilmada saqlandi/)).toBeVisible();
    await page.getByRole('button', { name: 'Davom etish' }).click();

    const submit = await acceptContract(page);
    await expect(page.getByText('komissioner — platforma, komitent — Yangi Savdo MChJ, STIR 309112233.')).toBeVisible();
    const sent = page.waitForRequest((request) => request.url().endsWith('/api/v1/auth/register/wholesaler'));
    await submit.click();
    const body = (await sent).postDataJSON() as Record<string, unknown>;
    expect(body).toMatchObject({
      name: 'Yangi Savdo MChJ', legalType: 'LEGAL_ENTITY', tin: '309112233', directorName: 'Karimov Aziz Botirovich',
      bankName: 'Kapitalbank ATB', bankMfo: '01158', bankAccount: '20208000900123456789', contractVersion: '1.0', consentVersion: '1.0',
    });

    await expect(page.getByRole('heading', { level: 1, name: 'Hujjatlarni yuklang' })).toBeVisible();
    await expect(page.getByText('Yangi Savdo MChJ · STIR 309112233. Admin tekshiradi — natija kabinetda chiqadi.')).toBeVisible();
    await page.getByRole('button', { name: 'Keyinroq yuklash' }).click();

    await expect(page).toHaveURL(/\/wholesaler\/status$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Arizangiz tekshirilmoqda' })).toBeVisible();
    await expect(page.getByText('Tekshiruvda')).toBeVisible();
    await expect(page.getByText('Shartnoma qabul qilindi')).toBeVisible();
    await expect(page.getByText('309112233')).toBeVisible();
    await expect(page.getByText('Kapitalbank ATB · MFO 01158')).toBeVisible();
    await expect(page.getByText('···· 6789')).toBeVisible();

    // Kutayotganda mahsulot taklifi ochiq (o'zi ro'yxatdan o'tgan — `OPT-E-<id>`), postavka — yopiq.
    await expect(page.getByText('Kutayotganda mahsulot taklifini tayyorlang')).toBeVisible();
    await page.getByRole('link', { name: 'Mahsulot taklif qilish' }).click();
    await expect(page).toHaveURL(/\/wholesaler\/products\/new$/);
    await expect(pageTitle(page)).toHaveText('Mahsulot taklifi');
    await page.goto('/wholesaler/shipments');
    await expect(page).toHaveURL(/\/wholesaler\/status$/);
    await page.goto('/wholesaler');
    await expect(page).toHaveURL(/\/wholesaler\/status$/);
  });

  test('qoralama: sahifa qayta ochilganda raqam va rekvizitlar tiklanadi, «Boshidan to‘ldirish»', async ({ page }) => {
    await page.goto('/register/wholesaler');
    await verifyPhone(page, '977771302');
    await page.getByRole('radio', { name: /Yuridik shaxs/ }).check();
    await field(page, 'Kompaniya nomi').fill('Qoralama Savdo MChJ');
    await field(page, 'STIR').fill('309445566');
    await expect(page.getByText(/Qoralama shu qurilmada saqlandi/)).toBeVisible();

    await page.reload();
    // Raqam qoralamadan; SMS kod qayta so'raladi (ro'yxat tokeni saqlanmaydi).
    await expect(page.getByLabel('Telefon raqami')).toHaveValue('97 777 13 02');
    await page.getByRole('button', { name: 'Kod olish' }).click();
    await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
    await page.getByRole('button', { name: 'Tasdiqlash', exact: true }).click();
    await expect(page.getByText('Qoralama tiklandi')).toBeVisible();
    await expect(field(page, 'Kompaniya nomi')).toHaveValue('Qoralama Savdo MChJ');
    await expect(field(page, 'STIR')).toHaveValue('309445566');

    await page.getByRole('button', { name: 'Boshidan to‘ldirish' }).click();
    await expect(page.getByText('Qoralama tiklandi')).toHaveCount(0);
    await expect(field(page, 'Kompaniya nomi')).toHaveCount(0);
    await expect(page.getByRole('radio', { name: /Yuridik shaxs/ })).not.toBeChecked();
  });

  test('STIR band: hisob ochiladi, yozuv yo‘q → «STIR ni tuzatish» → kabinetda tuzatib yuboriladi', async ({ page }) => {
    await page.goto('/register/wholesaler');
    await verifyPhone(page, '977771303');
    await fillCompany(page, { name: 'Takror Savdo MChJ', tin: '307418562', director: 'Aliyev Sardor' });
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await (await acceptContract(page)).click();

    const dialog = page.getByRole('dialog', { name: 'STIR ro‘yxatda' });
    await expect(dialog).toContainText('Hisobingiz ochildi, lekin optovik yozuvi ochilmadi');
    await expect(dialog).toContainText('307418562');
    await dialog.getByRole('button', { name: 'STIR ni tuzatish' }).click();

    await expect(page).toHaveURL(/\/wholesaler\/register$/);
    await expect(page.getByText('Bu STIR bilan optovik allaqachon bor: bitta STIR — bitta optovik.')).toBeVisible();
    await expect(field(page, 'Kompaniya nomi')).toHaveValue('Takror Savdo MChJ');
    await field(page, 'STIR').fill('309778899');
    await expect(page.getByText('Bu STIR bilan optovik allaqachon bor: bitta STIR — bitta optovik.')).toHaveCount(0);
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await (await acceptContract(page)).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Hujjatlarni yuklang' })).toBeVisible();
    await page.getByRole('button', { name: 'Davom etish' }).click();
    await expect(page).toHaveURL(/\/wholesaler\/status$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Arizangiz tekshirilmoqda' })).toBeVisible();
    await expect(page.getByText('309778899')).toBeVisible();
  });
});

test.describe('holat sahifasi', () => {
  test('hujjat so‘raldi: admin izohi va hujjat yuklash; kabinet yopiq', async ({ page }) => {
    Object.assign(SAVDO(), { status: 'PENDING', documentRequest: { note: 'Bank ma’lumotnomasini yuklang', at: '2026-12-03T06:15:00.000Z' } });
    await smsLogin(page, '900000002');
    await expect(page).toHaveURL(/\/wholesaler\/status$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Admin qo‘shimcha hujjat so‘radi' })).toBeVisible();
    await expect(page.getByText('Hujjat so‘raldi')).toBeVisible();
    await expect(page.getByText('Admin izohi · 03.12.2026, 11:15')).toBeVisible();
    await expect(page.getByText('«Bank ma’lumotnomasini yuklang»')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Hujjat yuklash' })).toBeVisible();
    await page.goto('/wholesaler/stock');
    await expect(page).toHaveURL(/\/wholesaler\/status$/);
  });

  test('rad etildi: sabab, «Arizani tuzatish» → to‘ldirilgan forma → qayta yuborish → tekshiruvda', async ({ page }) => {
    Object.assign(SAVDO(), { status: 'REJECTED', moderationNote: 'Bank hisobi STIR ga mos emas', statusChangedBy: 'Nodira Karimova' });
    await smsLogin(page, '900000002');
    await expect(page).toHaveURL(/\/wholesaler\/status$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Ariza rad etildi' })).toBeVisible();
    await expect(page.getByText('Sabab · Nodira Karimova, admin')).toBeVisible();
    await expect(page.getByText('«Bank hisobi STIR ga mos emas»')).toBeVisible();
    await page.getByRole('button', { name: 'Arizani tuzatish' }).click();

    await expect(page).toHaveURL(/\/wholesaler\/register$/);
    await expect(field(page, 'Kompaniya nomi')).toHaveValue('Namuna Savdo MChJ');
    await expect(field(page, 'STIR')).toHaveValue('307418562');
    await expect(field(page, 'Rahbar (F.I.Sh.)')).toHaveValue('Nazarov Botir Akmalovich');
    await field(page, 'Hisob raqami').fill('20208000405128739999');
    await page.getByRole('button', { name: 'Davom etish' }).click();
    const submit = await acceptContract(page);
    await expect(page.getByText('Ariza qayta tekshiruvga yuboriladi.')).toBeVisible();
    await submit.click();

    await expect(page).toHaveURL(/\/wholesaler\/status$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Arizangiz tekshirilmoqda' })).toBeVisible();
    await expect(page.getByText('···· 9999')).toBeVisible();
    expect(SAVDO().status).toBe('PENDING');
  });

  test('to‘xtatilgan: sabab, tovar va pul; kabinet sahifalari yopiq', async ({ page }) => {
    Object.assign(SAVDO(), { status: 'SUSPENDED', suspendReason: 'Sertifikat muddati o‘tgan', statusChangedBy: 'Nodira Karimova', statusChangedAt: '2026-12-02T09:00:00.000Z' });
    await smsLogin(page, '900000002');
    await expect(page).toHaveURL(/\/wholesaler\/status$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Kabinet to‘xtatilgan' })).toBeVisible();
    await expect(page.getByText('Namuna Savdo MChJ · 02.12.2026, 14:00 dan. Kabinetga kirish va yangi postavka arizasi yopiq.')).toBeVisible();
    await expect(page.getByText('«Sertifikat muddati o‘tgan»')).toBeVisible();
    await expect(page.getByText('206 dona')).toBeVisible();
    for (const path of ['/wholesaler', '/wholesaler/products', '/wholesaler/shipments/new']) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/wholesaler\/status$/);
    }
    await expect(mainNav(page)).toHaveCount(0);
  });

  test('faol optovik holat va ro‘yxat sahifalarini ochsa — bosh sahifaga', async ({ page }) => {
    await smsLogin(page, '900000002');
    await expect(page).toHaveURL(/\/wholesaler$/);
    // `/register/wholesaler` — ro'yxat sahifasi: kirgan foydalanuvchi qayta yuklasa ham o'z bosh sahifasiga.
    for (const path of ['/wholesaler/status', '/wholesaler/register', '/wholesaler/contract', '/register/wholesaler']) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/\/[^/]+\/wholesaler$/);
      await expect(pageTitle(page)).toHaveText('Bosh sahifa');
    }
    await expect(mainNav(page).getByRole('link')).toHaveText(CABINET_MENU);
  });
});

test.describe('shartnomani imzolash', () => {
  test('matn e’lon qilinmagan — qog‘oz shartnoma bilan kabinetga, qayta so‘ralmaydi', async ({ page, browser }) => {
    await inviteToCabinet(browser, '8');
    await page.route('**/api/v1/legal/documents/wholesaler-contract', (route) => route.fulfill({
      json: { statusCode: 200, message: 'OK', data: { type: 'wholesaler-contract', version: '1.0', effectiveAt: null, summary: [], sections: [] } },
    }));
    await smsLogin(page, '901112233');
    await expect(page).toHaveURL(/\/wholesaler\/contract$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Komissiya shartnomasini imzolang' })).toBeVisible();
    const contractDate = db.inbound.wholesalers.find((item) => item.id === '8')?.contractDate ?? '';
    await expect(page.getByText(`Shu vaqtgacha qog‘ozdagi shartnomangiz (${contractDate.split('-').reverse().join('.')}) amal qiladi`)).toBeVisible();
    await expect(page.getByRole('checkbox')).toHaveCount(0);
    await page.getByRole('button', { name: 'Kabinetga o‘tish' }).click();

    await expect(page).toHaveURL(/\/wholesaler$/);
    await expect(mainNav(page).getByRole('link')).toHaveText(CABINET_MENU);
    await page.reload();
    await expect(pageTitle(page)).toHaveText('Bosh sahifa');
    await page.goto('/wholesaler/products');
    await expect(page).toHaveURL(/\/wholesaler\/products$/);
  });

  test('imzo yiqildi — «Imzolanmadi», belgilar saqlanadi, qayta urinishda imzolanadi', async ({ page, browser }) => {
    await inviteToCabinet(browser, '8');
    await smsLogin(page, '901112233');
    await expect(page).toHaveURL(/\/wholesaler\/contract$/);
    await signChecks(page);

    let offline = true;
    await page.route('**/api/v1/wholesaler/contract/accept', (route) => (offline ? route.abort('internetdisconnected') : route.fallback()));
    await page.getByRole('button', { name: 'Shartnomani imzolash' }).click();
    const confirm = page.getByRole('dialog', { name: 'Shartnomani imzolaysizmi?' });
    await expect(confirm).toContainText('Namuna Farm MChJ · STIR 307418570');
    await expect(confirm).toContainText('komissiya · versiya 1.0');
    await confirm.getByRole('button', { name: 'Imzolayman' }).click();
    await expect(page.getByText('Imzolanmadi')).toBeVisible();
    await expect(page.getByText('Internet uzildi yoki tizim javob bermadi. Belgilaringiz saqlandi — qayta urinib ko‘ring.')).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Shartnomani o‘qidim va qabul qilaman' })).toBeChecked();

    offline = false;
    await page.getByRole('button', { name: 'Qayta urinish' }).click();
    await page.getByRole('dialog', { name: 'Shartnomani imzolaysizmi?' }).getByRole('button', { name: 'Imzolayman' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Shartnoma imzolandi' })).toBeVisible();
    await expect(page.getByText('versiya, vaqt va IP manzil')).toBeVisible();
    expect(db.inbound.wholesalers.find((item) => item.id === '8')?.contractVersion).toBe('1.0');
  });

  test('imzo yo‘li backendda yo‘q (404, taklif §3) — qog‘oz shartnoma bilan kabinetga', async ({ page, browser }) => {
    await inviteToCabinet(browser, '9');
    await page.route('**/api/v1/wholesaler/contract/accept', (route) => route.fulfill({
      status: 404, json: { statusCode: 404, message: 'Cannot POST /api/v1/wholesaler/contract/accept', errorCode: 'NOT_FOUND' },
    }));
    await smsLogin(page, '934182705');
    await expect(page).toHaveURL(/\/wholesaler\/contract$/);
    await signChecks(page);
    await page.getByRole('button', { name: 'Shartnomani imzolash' }).click();
    await page.getByRole('dialog', { name: 'Shartnomani imzolaysizmi?' }).getByRole('button', { name: 'Imzolayman' }).click();
    // Barakat (9) — qog'oz shartnoma sanasi yo'q.
    await expect(page.getByText('Elektron imzo matn e’lon qilingach ochiladi. Shu vaqtgacha qog‘ozdagi shartnomangiz amal qiladi — kabinetga o‘tishingiz mumkin.')).toBeVisible();
    await page.getByRole('button', { name: 'Kabinetga o‘tish' }).click();
    await expect(page).toHaveURL(/\/wholesaler$/);
    await expect(mainNav(page).getByRole('link')).toHaveText(CABINET_MENU);
  });

  test('«Imzolamasdan chiqish» — tasdiq oynasi, chiqilsa login sahifasi', async ({ page, browser }) => {
    await inviteToCabinet(browser, '8');
    await smsLogin(page, '901112233');
    await expect(page).toHaveURL(/\/wholesaler\/contract$/);
    await page.getByRole('button', { name: 'Imzolamasdan chiqish' }).click();
    const leave = page.getByRole('dialog', { name: 'Imzolamasdan chiqasizmi?' });
    await expect(leave).toBeVisible();
    await leave.getByRole('button', { name: 'Chiqish' }).click();
    await expect(page).toHaveURL(/\/login/);
  });
});
