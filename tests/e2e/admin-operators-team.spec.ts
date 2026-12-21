import { expect, test, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { findMockUserById } from '../../src/mocks/fixtures/users';
import { mockOperatorPhone } from '../../src/mocks/telephony';
import { openStaffLogin } from './support/auth';
import { fixClock } from './support/clock';
import { installMockApi } from './support/mockApi';
import { pageTitle } from './support/shell';

/**
 * FE-15 «Operatorlar jamoasi» (admin-operatorlar-jamoasi + .planshet/.mobil/.holatlar): jamoa kartasi, jonli holat
 * (queue-summary), qo'ng'iroq telefoni va ish joyi (FE-105, `GET /admin/operators/{id}/phone`), ko'rsatkichlar davri,
 * bronlar; oynalar — operator qo'shish, qo'ng'iroq telefoni, jamoaga biriktirish, jamoa yaratish. Mock: Rustam Q.
 * jamoasi, 13 operator (6 onlayn, Kamron D. bloklangan; 11 tasida telefon, Marjona I. va Ravshan T. da yo'q).
 */
test.use({ viewport: { width: 1440, height: 1000 } });

// Mock vaqtlari «hozirdan N soat oldin»: brauzer va mock soati Toshkent 12:00 da — tunda ham «bugun» (support/clock.ts).
fixClock();

test.beforeEach(async ({ context }) => {
  await installMockApi(context);
});

async function signIn(page: Page, phone = '900000007') {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function openTeam(page: Page, query = '') {
  await signIn(page);
  await page.goto(`/admin/users?tab=teams${query}`);
  await expect(page.getByTestId('operators-table').or(page.getByTestId('operators-cards')).first()).toBeVisible();
}

const table = (page: Page) => page.getByTestId('operators-table');
const row = (page: Page, code: string) => page.getByTestId(`operator-row-${code}`);

test('jamoa kartasi va jadval: jonli holat, telefon, ish joyi, bugungi ko‘rsatkichlar, bronlar, jami', async ({ page }) => {
  await openTeam(page);
  const card = page.getByTestId('team-card-T-1');
  await expect(card.getByRole('heading', { name: 'Rustam Q. jamoasi' })).toBeVisible();
  await expect(card).toContainText(/nazoratchi Rustam Q\. · U-0004 · bugun \d{2}:\d{2} dan tizimda/);
  await expect(card).toContainText('Jamoada13operator');
  await expect(card).toContainText('Hozir6onlayn');
  await expect(card).toContainText('Bugun312urinish');
  await expect(card).toContainText('Tasdiq foizi42%72 / 170');
  await expect(card.getByRole('img', { name: 'Operatorlar: 6 onlayn, 2 tanaffusda, 4 oflayn, 1 bloklangan' })).toBeVisible();
  await expect(card).toContainText('Lidlar jamoaga bo‘linmaydi');

  await expect(table(page).locator('tbody tr')).toHaveCount(13);
  await expect(row(page, 'U-1059')).toContainText(/Onlayn\d{2}:\d{2} dan · suhbatda \d{2}:\d{2} · L-1249/);
  await expect(row(page, 'U-1059')).toContainText('1059ichki raqam');
  await expect(row(page, 'U-1059')).toContainText('OfisSIP telefon yoki softfon');
  await expect(row(page, 'U-1059')).toContainText('41 · 46%tasdiq 11 / 24 · 5 daq');
  await expect(row(page, 'U-1059')).toContainText('2/5 · +4');
  await expect(row(page, 'U-1062')).toContainText('+998 90 123 10 62mobil');
  await expect(row(page, 'U-1062')).toContainText('Masofadanmobil raqam orqali');
  await expect(row(page, 'U-1055')).toContainText('Biriktirilmagan');
  await expect(row(page, 'U-1066')).toContainText(/Tanaffus\d{2}:\d{2} dan · 22 daq/);
  await expect(row(page, 'U-1078')).toContainText('Bloklangan');
  await expect(row(page, 'U-1078')).toContainText('1078ichki raqam');
  await expect(row(page, 'U-1078').getByRole('button', { name: 'Blokdan chiqarish' })).toBeVisible();
  // «bugun kirmagan» kun vaqtiga bog'liq (mock — nisbiy vaqt) — unit testda (operatorFormat.test.ts).
  await expect(row(page, 'U-1055')).toContainText('Oflayn');
  const foot = table(page).locator('tfoot');
  await expect(foot).toContainText('Jamoa · 13 operator');
  await expect(foot).toContainText('6 onlayn2 tanaffusda, 4 oflayn, 1 bloklangan');
  await expect(foot).toContainText('11 ta telefon biriktirilgan');
  await expect(foot).toContainText('9 ofis · 1 masofadan');
  await expect(foot).toContainText('312 · 42%tasdiq 72 / 170 · 5 daq');
  await expect(page.getByText('Hozir — operator holati va qachondan (real vaqtda).')).toBeVisible();
});

test('filtrlar: holat «Bloklangan» (17-qaror izohi), telefon, davr «Oxirgi 7 kun» va urinishlar bo‘yicha saralash', async ({ page }) => {
  await openTeam(page);
  await page.getByLabel('Holat:').selectOption({ label: 'Bloklangan' });
  await expect(page).toHaveURL(/state=BLOCKED/);
  await expect(table(page).locator('tbody tr')).toHaveCount(1);
  await expect(page.getByText('Bloklanganda sessiyasi tugadi — qo‘ng‘iroq qila olmaydi. Qo‘ng‘iroq telefoni biriktirilgan qoladi va raqam bo‘shamaydi; kerak bo‘lsa, menyudagi «Qo‘ng‘iroq telefoni» orqali olib tashlang.')).toBeVisible();
  await page.getByLabel('Holat:').selectOption({ label: 'Barchasi' });

  await page.getByLabel('Telefon:').selectOption({ label: 'Biriktirilmagan' });
  await expect(page).toHaveURL(/phone=NONE/);
  await expect(table(page).locator('tbody tr')).toHaveCount(2);
  await page.getByLabel('Telefon:').selectOption({ label: 'Mobil raqam' });
  await expect(table(page).locator('tbody tr')).toHaveCount(1);
  await page.getByLabel('Telefon:').selectOption({ label: 'Barchasi' });

  await page.getByRole('radio', { name: 'Oxirgi 7 kun' }).click();
  await expect(page).toHaveURL(/period=week/);
  await expect(page.getByTestId('team-card-T-1')).toContainText('Oxirgi 7 kun');
  // Ko'rsatkichlar — `GET /admin/metrics?groupBy=OPERATOR` (QA 12-21): Dilnoza R. 7 kunda 391 urinish — «Statistikam» va
  // operator profili bilan bir xil kunlardan (FE-31); eng ko'p urinish — Shohruh M. (412).
  await expect(row(page, 'U-0003')).toContainText('391 · 44%tasdiq 94 / 216');
  await table(page).getByRole('button', { name: '7 kun' }).click();
  await expect(table(page).locator('tbody tr').first()).toContainText('Shohruh M.');
  await expect(table(page).locator('tbody tr').first()).toContainText('412 · 45%tasdiq 98 / 218');
  await expect(table(page).getByRole('columnheader', { name: '7 kun' })).toHaveAttribute('aria-sort', 'descending');

  await page.getByRole('searchbox', { name: 'Operatorlarni qidirish' }).fill('zzz');
  await expect(table(page)).toContainText('Filtr bo‘yicha operator topilmadi');
});

test('operator qo‘shish: telefon majburiy; Rustam Q. jamoasiga, qo‘ng‘iroq telefoni ixtiyoriy — toast va yangi qator', async ({ page }) => {
  await openTeam(page);
  await page.getByRole('button', { name: 'Operator qo‘shish' }).click();
  const dialog = page.getByTestId('add-operator-dialog');
  await expect(dialog).toContainText('Rol — Operator. Hisob, jamoa va qo‘ng‘iroq telefoni bir oynada.');
  await dialog.getByLabel('Ism').fill('Bahrom');
  await dialog.getByLabel('Familiya').fill('Olimov');
  await dialog.getByRole('button', { name: 'Operatorni qo‘shish' }).click();
  await expect(dialog).toContainText('Telefon raqamini kiriting — vaqtinchalik parol shunga boradi');
  await expect(dialog.getByLabel('Jamoa')).toHaveValue('T-1');
  await expect(dialog.getByRole('radio', { name: 'Ichki raqam (ofis)' })).toBeChecked();
  await dialog.getByLabel('Telefon raqami').fill('912457013');
  await dialog.getByRole('textbox', { name: 'Ichki raqam' }).fill('2088');
  await dialog.getByRole('button', { name: 'Operatorni qo‘shish' }).click();

  await expect(page.getByText('Bahrom O. qo‘shildi')).toBeVisible();
  await expect(page.getByText('Rustam Q. jamoasiga, vaqtinchalik parol SMS bilan yuborildi. Telefon: ichki raqam 2088.')).toBeVisible();
  await expect(table(page).locator('tbody tr')).toHaveCount(14);
  await expect(row(page, 'U-2088')).toContainText('2088ichki raqam');
  await expect(row(page, 'U-2088')).toContainText('Ofis');
  expect(findMockUserById('U-2088')?.staff?.teamId).toBe('T-1');
  expect(mockOperatorPhone('U-2088')).toMatchObject({ kind: 'EXTENSION', value: '2088' });
});

test('qo‘ng‘iroq telefoni: operator suhbatda — ogohlantirish; mobil raqamga almashtirish, ustunda yangi raqam', async ({ page }) => {
  await openTeam(page);
  await row(page, 'U-1059').getByRole('button', { name: 'Shohruh M. amallari' }).click();
  await expect(page.getByRole('menuitem')).toHaveText(['Qo‘ng‘iroq telefoni', 'Jamoaga biriktirish', 'Xodim kartasi', 'Parolni tiklash', 'Bloklash']);
  await page.getByRole('menuitem', { name: 'Qo‘ng‘iroq telefoni' }).click();
  const dialog = page.getByTestId('operator-phone-dialog');
  await expect(dialog.getByTestId('operator-phone-current')).toContainText('1059');
  await expect(dialog).not.toContainText('EQ-02');
  await expect(dialog).toContainText('Shohruh M. hozir suhbatda');
  await expect(dialog.getByRole('button', { name: 'Saqlash' })).toBeDisabled();
  await dialog.getByRole('radio', { name: 'Mobil raqam (masofadan)' }).check();
  await dialog.getByRole('textbox', { name: 'Mobil raqam' }).fill('901231059');
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(page.getByText('Telefon biriktirildi')).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(row(page, 'U-1059')).toContainText('+998 90 123 10 59mobil');
  await expect(row(page, 'U-1059')).toContainText('Masofadan');
  expect(db.userAudit[0]).toMatchObject({ action: 'operator.phone.set', entityType: 'Operator', entityId: 'U-1059', meta: { before: { kind: 'EXTENSION', value: '1059' }, after: { kind: 'MOBILE', value: '+998901231059' } } });
});

test('jamoasiz operator → «Jamoaga biriktirish»; «Jamoa yaratish» — bo‘sh nazoratchi yo‘q', async ({ page }) => {
  await openTeam(page);
  await page.getByRole('button', { name: 'Operator qo‘shish' }).click();
  const add = page.getByTestId('add-operator-dialog');
  await add.getByLabel('Ism').fill('Bahrom');
  await add.getByLabel('Familiya').fill('Olimov');
  await add.getByLabel('Telefon raqami').fill('912457013');
  await add.getByLabel('Jamoa').selectOption({ label: 'Jamoasiz' });
  await add.getByRole('button', { name: 'Operatorni qo‘shish' }).click();
  await expect(page.getByText('Jamoasiz, vaqtinchalik parol SMS bilan yuborildi. Telefon biriktirilmagan.')).toBeVisible();

  const unassigned = page.getByTestId('operators-unassigned');
  await expect(unassigned).toContainText('Jamoasiz operatorlar — 1');
  await expect(unassigned).toContainText('Bahrom O.');
  await unassigned.getByRole('button', { name: 'Jamoaga biriktirish' }).click();
  const dialog = page.getByTestId('assign-team-dialog');
  await expect(dialog).toContainText('Bahrom O. · U-2088');
  await expect(dialog).toContainText('Operator · hali kirmagan · jamoasiz');
  await expect(dialog.getByRole('radio', { name: 'Rustam Q. jamoasi' })).toBeChecked();
  await expect(dialog).toContainText('Nazoratchi Rustam Q. · bugun 6 onlayn');
  await expect(dialog).toContainText('Boshqa jamoa yo‘q.');
  await dialog.getByRole('button', { name: 'Biriktirish' }).click();
  await expect(page.getByText('Bahrom O. Rustam Q. jamoasiga biriktirildi')).toBeVisible();
  await expect(unassigned).toHaveCount(0);
  await expect(table(page).locator('tbody tr')).toHaveCount(14);

  await page.getByTestId('team-card-T-1').getByRole('button', { name: 'Jamoa yaratish' }).click();
  const team = page.getByTestId('team-supervisor-dialog');
  await expect(team).toContainText('Jamoasiz nazoratchi yo‘q.');
  await expect(team.getByRole('link', { name: 'Xodimlar tabi' })).toHaveAttribute('href', '/admin/users?role=SUPERVISOR');
});

test('bloklash oynasida operator holati va bronlar; xodim kartasida qo‘ng‘iroq telefoni va ish joyi', async ({ page }) => {
  await openTeam(page);
  await row(page, 'U-1053').getByRole('button', { name: 'Jamshid E. amallari' }).click();
  await page.getByRole('menuitem', { name: 'Bloklash' }).click();
  const block = page.getByTestId('staff-block-dialog');
  await expect(block).toContainText(/Operator · U-1053 · tanaffusda \d{2}:\d{2} dan/);
  await expect(block).toContainText('Qo‘ng‘iroq qila olmaydi. Qo‘ng‘iroq telefoni o‘zgarmaydi — biriktirilgan raqam bo‘shamaydi.');
  await expect(block).toContainText('Bronlar: 0 · rejalashtirilgan qo‘ng‘iroq yo‘q.');
  await block.getByRole('button', { name: 'Bekor qilish' }).click();

  await row(page, 'U-1053').getByRole('button', { name: 'Jamshid E. amallari' }).click();
  await page.getByRole('menuitem', { name: 'Xodim kartasi' }).click();
  await expect(page).toHaveURL(/\/admin\/users\/U-1053$/);
  const card = page.getByTestId('staff-card');
  await expect(card.getByTestId('staff-card-phone')).toContainText('Qo‘ng‘iroq telefoni1053ichki raqam');
  await expect(card).toContainText('Ish joyiOfis');
  expect(db.teams).toHaveLength(1);
});

test.describe('planshet', () => {
  test.use({ viewport: { width: 768, height: 1000 } });

  test('5 ustun: ish joyi telefon ostida, onlayn — ikki qator', async ({ page }) => {
    await openTeam(page);
    await expect(table(page).getByRole('columnheader')).toHaveText(['Operator', 'Hozir', 'Telefon', 'Bugun', 'Amallar']);
    await expect(row(page, 'U-1057')).toContainText('1057ichki raqamOfis');
    await expect(row(page, 'U-1062')).toContainText('+998 90 123 10 62mobilMasofadan');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test.describe('telefon', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('kartochkalar → xodim kartasi; jamoa amallari ⋮; «Operator qo‘shish» pastki panelda', async ({ page }) => {
    await openTeam(page);
    const cards = page.getByTestId('operators-cards');
    const shohruh = cards.getByRole('link', { name: 'Shohruh M., Onlayn — xodim kartasi' });
    await expect(shohruh).toContainText('U-1059 · Ofis');
    await expect(shohruh).toContainText('Telefon 1059 · ichki raqam');
    await expect(shohruh).toContainText('bugun 41 · 46%');
    await expect(cards.getByRole('link', { name: 'Kamron D., Bloklangan — xodim kartasi' })).toContainText('Telefon 1078 · ichki raqam');
    await expect(cards.getByRole('link', { name: /^Marjona I\., / })).toContainText('Telefon biriktirilmagan');

    await page.getByRole('button', { name: 'Jamoa amallari' }).click();
    await expect(page.getByRole('menuitem')).toHaveText(['Nazoratchini almashtirish', 'Jamoa yaratish']);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Operator qo‘shish' }).click();
    await expect(page.getByTestId('add-operator-dialog')).toBeVisible();
    await page.getByTestId('add-operator-dialog').getByRole('button', { name: 'Bekor qilish' }).click();

    await shohruh.click();
    await expect(pageTitle(page)).toHaveText('Shohruh M.');
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });
});
