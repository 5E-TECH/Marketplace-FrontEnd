import { expect, test, type Page } from '@playwright/test';
import { clearMockFraud, closeMockIncident, mockFraudFailures, resetMockFraud, setMockFraudNow } from '../../src/mocks/handlers/fraud';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-21 «Firibgarlik markazi» va «Ushlab turilgan haqlar» (admin-firibgarlik №174, admin-ushlangan-haqlar №176):
 * TC2 «Chora tarixda ko‘rinadi», har qoida dalili, tasdiq oynalari, «Asossiz», 409 / 400 / 502, qo'lda hodisa
 * ochish, haqni qo'yib yuborish va bekor qilish, planshet va telefon. Namuna sanasi — 14.01.2027, 14:37 (Toshkent).
 */
const NOW = Date.parse('2027-01-14T09:37:00Z');

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context, page }) => {
  test.setTimeout(60_000);
  await installMockApi(context);
  resetMockFraud(NOW);
  await page.clock.setFixedTime(NOW);
});

async function signIn(page: Page, phone = '900000007') {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function openIncident(page: Page, id: string) {
  await page.goto(`/admin/fraud?state=ALL&period=all&incident=${id}`);
  await expect(page.getByTestId('fraud-incident')).toHaveAttribute('data-incident', id);
}

test.describe('Firibgarlik markazi — hodisalar', () => {
  test('TC2: chora tarixda ko‘rinadi — sahifani to‘xtatish tasdiq oynasi bilan, keyingi hodisa tanlanadi', async ({ page }) => {
    await signIn(page);
    await page.goto('/admin/fraud');
    const panel = page.getByTestId('fraud-incident');
    await expect(panel).toHaveAttribute('data-incident', '12');
    await expect(panel.getByRole('heading', { name: 'Sahifa m5t8kd: yaroqli lid 53%, tasdiq 21% (64 lid)' })).toBeVisible();
    await expect(page.getByTestId('fraud-state-OPEN')).toContainText('5');
    await expect(page.getByTestId('fraud-history').getByRole('heading')).toHaveText('Choralar tarixi — 7 ta yozuv, 7 kun');

    // Sabab majburiy: bo'sh bo'lsa yuborilmaydi.
    const reason = panel.getByLabel('Sabab va dalil');
    await reason.fill('');
    await page.getByTestId('fraud-decide').click();
    await expect(panel.getByText('Sabab va dalilni yozing — u choralar tarixiga yoziladi.')).toBeVisible();
    await expect(page.getByTestId('fraud-stop-dialog')).toHaveCount(0);

    await reason.fill('11.01 dagi ogohlantirishdan keyin ham yaroqli lid 53%, tasdiq 21% (64 lid).');
    await page.getByTestId('fraud-decide').click();
    const dialog = page.getByTestId('fraud-stop-dialog');
    await expect(dialog.getByRole('heading', { name: 'Sahifa m5t8kd to‘xtatilsinmi?' })).toBeVisible();
    await expect(dialog).toContainText('Havola yangi ariza qabul qilmaydi');
    await expect(dialog).toContainText('11.01 dagi ogohlantirishdan keyin ham yaroqli lid 53%');
    await dialog.getByRole('button', { name: 'Sahifani to‘xtatish' }).click();

    await expect(page.getByText('Sahifa m5t8kd to‘xtatildi')).toBeVisible();
    await expect(page.getByTestId('fraud-state-OPEN')).toContainText('4');
    await expect(panel).toHaveAttribute('data-incident', '11');

    const history = page.getByTestId('fraud-history');
    await expect(history.getByRole('heading')).toHaveText('Choralar tarixi — 8 ta yozuv, 7 kun');
    const row = history.getByRole('row').filter({ hasText: 'Sahifa to‘xtatildi' });
    await expect(row).toContainText('Diyor S.');
    await expect(row).toContainText('sahifa m5t8kd');
    await expect(row).toContainText('Sifatsiz trafik');
    await expect(row).toContainText('11.01 dagi ogohlantirishdan keyin ham yaroqli lid 53%');
    await expect(row).toContainText('Nodira K.');

    // «Kim:» — admin choralari; tizimnikilar yashiriladi.
    await history.getByLabel('Kim:').selectOption('ADMIN');
    await expect(page).toHaveURL(/by=ADMIN/);
    await expect(history.getByRole('row').filter({ hasText: 'Sahifa to‘xtatildi' })).toBeVisible();
    await expect(history.getByRole('row').filter({ hasText: 'Lidlar tekshiruvga olindi' })).toHaveCount(0);
    await history.getByLabel('Kim:').selectOption('SYSTEM');
    await expect(history.getByRole('row').filter({ hasText: 'Sahifa to‘xtatildi' })).toHaveCount(0);
    await expect(history.getByRole('row').filter({ hasText: 'Lidlar tekshiruvga olindi' }).first()).toBeVisible();

    // Yopilgan hodisa — faqat o'qish.
    await page.getByTestId('fraud-state-CLOSED').click();
    await page.getByTestId('fraud-item-12').click();
    await expect(panel).toHaveAttribute('data-incident', '12');
    await expect(panel).toContainText('— faqat o‘qish');
    await expect(panel).toContainText('Yopilgan hodisaga qaror berilmaydi');
    await expect(page.getByTestId('fraud-decide')).toHaveCount(0);
  });

  test('dalil paneli — har qoida bo‘yicha', async ({ page }) => {
    await signIn(page);
    const panel = page.getByTestId('fraud-incident');

    await openIncident(page, '12');
    await expect(panel).toContainText('Yaroqli lid');
    await expect(panel).toContainText('(64 − 24 − 6) / 64 = 34 / 64');
    await expect(panel).toContainText('chegara 60%');
    await expect(panel).toContainText('Ogohlantirish berildi');

    await openIncident(page, '11');
    await expect(panel.getByRole('heading', { name: 'Bir IP dan 10 daqiqada 7 ta ariza' })).toBeVisible();
    await expect(panel).toContainText('7 ta · 12:31–12:40');
    await expect(panel).toContainText('203.0.113.47');
    await expect(panel.getByRole('link', { name: /Tekshiruvdagi lidlar · 7/ })).toHaveAttribute('href', '/admin/leads?tab=REVIEW');

    await openIncident(page, '10');
    await expect(panel).toContainText('L-1242 · Bolalar termos shishasi');
    await expect(panel).toContainText('mijoz raqami = sotuvchi profilidagi raqam');
    await expect(panel).toContainText('summa hali yozilmagan — buyurtma yetkazilmagan');
    await expect(page.getByTestId('fraud-incident-status')).toHaveText('Haq ushlab turildi');
    await expect(panel.getByRole('radio', { name: /Sotuvchini bloklash/ })).toBeChecked();

    await openIncident(page, '9');
    await expect(panel.getByRole('heading', { name: 'Temur K.: tasdiqlagan buyurtmalarida rad 42%, jamoada 30%' })).toBeVisible();
    await expect(panel).toContainText('Admin yozgan dalil · 13.01, 18:00');
    await expect(panel).not.toContainText('EQ-04');
    await expect(panel.getByRole('radio')).toHaveCount(1);
    await expect(page.getByTestId('fraud-incident-status')).toHaveText('Ko‘rib chiqilmoqda');

    await openIncident(page, '8');
    await expect(panel).toContainText('Elchi sverkasi');
    await expect(panel).toContainText('L-1049');

    await openIncident(page, '5');
    await expect(panel).toContainText('— faqat o‘qish');
    await expect(panel).toContainText('Ofis Wi-Fi: 6 ariza, 4 tasi tasdiqlandi');
    await expect(page.getByTestId('fraud-incident-status')).toHaveText('Asossiz');
  });

  test('«Asossiz»: sabab majburiy, ushlangan haq qo‘yib yuboriladi', async ({ page }) => {
    await signIn(page);
    await openIncident(page, '10');
    await page.getByTestId('fraud-dismiss').click();
    const dialog = page.getByTestId('fraud-dismiss-dialog');
    await expect(dialog.getByRole('heading', { name: 'Hodisani asossiz deb yopish' })).toBeVisible();
    await expect(dialog.getByRole('status')).toContainText('L-1242 bo‘yicha haq ushlovi olinadi.');
    await dialog.getByRole('button', { name: 'Asossiz deb yopish' }).click();
    await expect(dialog.getByText('Sabab va dalilni yozing — u choralar tarixiga yoziladi.')).toBeVisible();
    await dialog.getByLabel('Sabab va dalil').fill('Mijoz — sotuvchining qo‘shnisi, buyurtma haqiqiy');
    await dialog.getByRole('button', { name: 'Asossiz deb yopish' }).click();
    await expect(page.getByText('Hodisa asossiz deb yopildi')).toBeVisible();

    await page.goto('/admin/fraud/fees');
    await expect(page.getByTestId('fee-row-1242')).toContainText('Qo‘yib yuborildi');
  });

  test('bloklash: tasdiq oynasi; 502 — akkaunt bloklanmadi', async ({ page }) => {
    await signIn(page);
    await openIncident(page, '10');
    await page.getByLabel('Sabab va dalil').fill('Uchinchi qoidabuzarlik');
    await page.getByTestId('fraud-decide').click();
    const dialog = page.getByTestId('fraud-block-dialog');
    await expect(dialog.getByRole('heading', { name: 'Ilhom B. bloklansinmi?' })).toBeVisible();
    await expect(dialog).toContainText('Jazoning 3-qadami');
    mockFraudFailures.blockIdentity = true;
    await dialog.getByRole('button', { name: 'Sotuvchini bloklash' }).click();
    const alert = page.getByTestId('fraud-decision-alert');
    await expect(alert).toContainText('Qaror yozildi va sahifalar to‘xtatildi, lekin akkaunt bloklanmadi.');
    await expect(alert.getByRole('link', { name: 'Foydalanuvchilar' })).toHaveAttribute('href', '/admin/users/U-0106');
  });

  test('bloklash muvaffaqiyatli: toast va tarix', async ({ page }) => {
    await signIn(page);
    await openIncident(page, '11');
    await page.getByRole('radio', { name: /Sotuvchini bloklash/ }).check();
    await page.getByLabel('Sabab va dalil').fill('Raqobatchidan spam — ikkinchi marta');
    await page.getByTestId('fraud-decide').click();
    await page.getByTestId('fraud-block-dialog').getByRole('button', { name: 'Sotuvchini bloklash' }).click();
    await expect(page.getByText('Firdavs O. bloklandi')).toBeVisible();
    await expect(page.getByTestId('fraud-history').getByRole('row').filter({ hasText: 'Raqobatchidan spam — ikkinchi marta' })).toContainText('Sotuvchi bloklandi');
  });

  test('409: boshqa admin qaror qildi; 400: chora mos emas', async ({ page }) => {
    await signIn(page);
    await openIncident(page, '12');
    await page.getByRole('radio', { name: /Yana ogohlantirish/ }).check();
    closeMockIncident('12', new Date(NOW + 60_000).toISOString());
    await page.getByTestId('fraud-decide').click();
    const alert = page.getByTestId('fraud-decision-alert');
    await expect(alert).toContainText('Bu hodisa allaqachon yopilgan.');
    await expect(alert).toContainText('Boshqa admin 14:38 da qaror qildi');

    await openIncident(page, '11');
    mockFraudFailures.notApplicable = true;
    await page.getByLabel('Sabab va dalil').fill('Ofis tarmog‘i emas');
    await page.getByTestId('fraud-decide').click();
    await expect(page.getByTestId('fraud-decision-alert')).toContainText('Bu chora shu hodisaga mos emas.');
  });

  test('hodisa ochish: qo‘lda; ochiq hodisa bor — 409 va «#8 hodisani ochish»', async ({ page }) => {
    await signIn(page);
    await page.goto('/admin/fraud');
    await page.getByTestId('fraud-create').click();
    const dialog = page.getByTestId('fraud-create-dialog');
    await expect(dialog.getByRole('heading', { name: 'Hodisa ochish' })).toBeVisible();
    await dialog.getByLabel('Xavf').selectOption('COURIER_CASH');
    await dialog.getByLabel('Lid').fill('L-1049');
    await dialog.getByLabel('Sabab va dalil').fill('Elchi sverkasida 120 000 so‘m farq');
    await dialog.getByRole('button', { name: 'Hodisa ochish' }).click();
    const conflict = page.getByTestId('fraud-create-conflict');
    await expect(conflict).toContainText('#8 hodisani ochish');
    await conflict.getByRole('button', { name: '#8 hodisani ochish' }).click();
    await expect(page.getByTestId('fraud-incident')).toHaveAttribute('data-incident', '8');

    await page.getByTestId('fraud-create').click();
    await dialog.getByLabel('Xavf').selectOption('CUSTOMER_THEFT');
    await dialog.getByLabel('Sotuvchi').selectOption({ index: 1 });
    await dialog.getByLabel('Sabab va dalil').fill('Mijoz bazasini eksport qilishga urindi');
    await dialog.getByRole('button', { name: 'Hodisa ochish' }).click();
    await expect(page.getByText('Hodisa ochildi', { exact: true })).toBeVisible();
    await expect(page.getByTestId('fraud-incident-status')).toHaveText('Ko‘rib chiqilmoqda');
    await expect(page.getByTestId('fraud-incident')).toContainText('Mijoz bazasini eksport qilishga urindi');
  });

  test('yuklash xatolari: ro‘yxat, hodisa va tarix alohida', async ({ page }) => {
    await signIn(page);
    mockFraudFailures.incidents = true;
    await page.goto('/admin/fraud');
    await expect(page.getByTestId('fraud-list-error')).toContainText('Hodisalarni yuklab bo‘lmadi');
    await expect(page.getByTestId('fraud-history').getByRole('heading')).toHaveText('Choralar tarixi — 7 ta yozuv, 7 kun');
    mockFraudFailures.incidents = false;
    mockFraudFailures.actions = true;
    await page.getByTestId('fraud-list-error').getByRole('button', { name: 'Qayta urinish' }).click();
    await expect(page.getByTestId('fraud-incident')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('fraud-history')).toContainText('Choralar tarixi yuklanmadi');
    mockFraudFailures.actions = false;
    mockFraudFailures.incident = true;
    await page.goto('/admin/fraud?incident=11');
    await expect(page.getByTestId('fraud-incident-error')).toContainText('Hodisani ochib bo‘lmadi');
    await expect(page.getByTestId('fraud-item-12')).toBeVisible();
  });

  test('bo‘sh: ochiq hodisa yo‘q', async ({ page }) => {
    await signIn(page);
    clearMockFraud();
    await page.goto('/admin/fraud');
    await expect(page.getByTestId('fraud-empty')).toContainText('Ochiq hodisa yo‘q');
  });
});

test.describe('Ushlab turilgan haqlar', () => {
  test('qo‘yib yuborish: sabab majburiy, toast va holat; tarixda yozuv', async ({ page }) => {
    await signIn(page);
    await page.goto('/admin/fraud/fees');
    await expect(page.getByTestId('fee-kpi-held')).toHaveText('1');
    const detail = page.getByTestId('fee-detail');
    await expect(detail).toHaveAttribute('data-lead', '1242');
    await expect(detail.getByRole('heading', { name: 'L-1242 · haq' })).toBeVisible();
    await expect(detail).toContainText('b6n3xs · Bolalar termos shishasi');
    await expect(detail).toContainText('1-kun · 30 kungacha');
    await expect(detail).toContainText('Hodisa ochildi — Firibgarlik markazida');

    await page.getByTestId('fee-release').click();
    const dialog = page.getByTestId('fee-release-dialog');
    await expect(dialog).toContainText('1 kun · 14.01.2027, 10:41 dan');
    await dialog.getByRole('button', { name: 'Qo‘yib yuborish' }).click();
    await expect(dialog.getByText('Sababni yozing — qaror jurnalga shu bilan tushadi')).toBeVisible();
    await dialog.getByLabel('Sabab').fill('Tekshirildi: mijoz — sotuvchining qo‘shnisi, buyurtma haqiqiy');
    await dialog.getByRole('button', { name: 'Qo‘yib yuborish' }).click();
    await expect(page.getByText('L-1242 haqi qo‘yib yuborildi')).toBeVisible();
    await expect(page.getByText('Hodisa yopildi. Ilhom B.ga xabar yuborildi.')).toBeVisible();
    await expect(page.getByTestId('fee-row-1242')).toContainText('Qo‘yib yuborildi');
    await expect(page.getByTestId('fee-row-1242')).toContainText('qaror 14:37');
    await expect(page.getByTestId('fee-kpi-released')).toHaveText('1');

    await page.goto('/admin/fraud?state=ALL&period=all&incident=10');
    await expect(page.getByTestId('fraud-history').getByRole('row').filter({ hasText: 'Tekshirildi: mijoz — sotuvchining qo‘shnisi' })).toContainText('Haq qo‘yib yuborildi');
  });

  test('bekor qilish: xavfli tasdiq, sabab majburiy; qator menyusi', async ({ page }) => {
    await signIn(page);
    await page.goto('/admin/fraud/fees');
    await page.getByTestId('fee-menu-1242').click();
    const menu = page.getByRole('menu');
    await expect(menu.getByRole('menuitem', { name: 'Hodisani ochish' })).toBeVisible();
    await menu.getByRole('menuitem', { name: 'Bekor qilish' }).click();
    const dialog = page.getByTestId('fee-cancel-dialog');
    await expect(dialog.getByRole('heading', { name: 'Haqni bekor qilish' })).toBeVisible();
    await expect(dialog).toContainText('Bu qaror sotuvchining pulini oladi');
    await dialog.getByRole('button', { name: 'Haqni bekor qilish' }).click();
    await expect(dialog.getByText('Sababni yozing', { exact: true })).toBeVisible();
    await dialog.getByLabel('Sabab').fill('Uchinchi qoidabuzarlik — dalil hodisada');
    await dialog.getByRole('button', { name: 'Haqni bekor qilish' }).click();
    await expect(page.getByText('L-1242 haqi bekor qilindi')).toBeVisible();
    await expect(page.getByTestId('fee-row-1242')).toContainText('Bekor qilindi');
    await expect(page.getByTestId('fee-row-1242')).toContainText('sotuvchiga o‘tmaydi');
    await expect(page.getByTestId('fee-detail-status')).toHaveText('Bekor qilindi');
  });

  test('qo‘yib yuborish: hodisa yopilgan (409) va haq yo‘q (400)', async ({ page }) => {
    await signIn(page);
    await page.goto('/admin/fraud/fees');
    mockFraudFailures.notApplicable = true;
    await page.getByTestId('fee-release').click();
    await page.getByTestId('fee-release-dialog').getByLabel('Sabab').fill('Tekshirildi');
    await page.getByTestId('fee-release-dialog').getByRole('button', { name: 'Qo‘yib yuborish' }).click();
    await expect(page.getByTestId('fee-alert')).toContainText('Bu haqni endi qo‘yib yuborib bo‘lmaydi');

    mockFraudFailures.notApplicable = false;
    closeMockIncident('10');
    await page.getByTestId('fee-release').click();
    await page.getByTestId('fee-release-dialog').getByLabel('Sabab').fill('Tekshirildi');
    await page.getByTestId('fee-release-dialog').getByRole('button', { name: 'Qo‘yib yuborish' }).click();
    await expect(page.getByTestId('fee-alert')).toContainText('Hodisa allaqachon yopilgan');
  });

  test('28-kun — «Qaror», 31-kun — 30 kun o‘tdi ogohlantirishi', async ({ page }) => {
    await signIn(page);
    const day28 = Date.parse('2027-02-11T09:00:00Z');
    setMockFraudNow(day28);
    await page.clock.setFixedTime(day28);
    await page.goto('/admin/fraud/fees?status=HELD');
    const row = page.getByTestId('fee-row-1242');
    await expect(row).toContainText('28-kun');
    await expect(row).toContainText('30 kungacha 2 kun qoldi');
    await expect(row.getByRole('button', { name: 'Qaror' })).toBeVisible();
    await expect(page.getByTestId('fee-overdue')).toHaveCount(0);

    const day31 = Date.parse('2027-02-14T09:00:00Z');
    setMockFraudNow(day31);
    await page.clock.setFixedTime(day31);
    await page.reload();
    await expect(page.getByTestId('fee-overdue')).toContainText('1 ta haq 30 kundan ortiq ushlab turilibdi');
    await expect(row).toContainText('31-kun');
    await expect(row).toContainText('30 kun o‘tdi — qaror kerak');
  });

  test('bo‘sh va xato', async ({ page }) => {
    await signIn(page);
    mockFraudFailures.holds = true;
    await page.goto('/admin/fraud/fees');
    const error = page.getByTestId('fee-list-error');
    await expect(error).toContainText('Ro‘yxat ochilmadi');
    await expect(error).toContainText('Tizim javob bermadi. Haqlar holati o‘zgarmagan.');
    mockFraudFailures.holds = false;
    clearMockFraud();
    await error.getByRole('button', { name: 'Qayta urinish' }).click();
    await expect(page.getByTestId('fee-empty')).toContainText('Ushlab turilgan haq yo‘q');
    await expect(page.getByRole('heading', { name: 'Haqlar — 0' })).toBeVisible();
    await page.getByRole('button', { name: 'Hodisalarni ochish' }).click();
    await expect(page).toHaveURL(/\/admin\/fraud$/);
  });
});

test.describe('Planshet va telefon', () => {
  test('planshet 768: ro‘yxat va hodisa ketma-ket; haqlar jadvali 4 ustun, tafsilot ostida', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1000 });
    await signIn(page);
    await page.goto('/admin/fraud');
    const list = page.getByTestId('fraud-item-12');
    const panel = page.getByTestId('fraud-incident');
    await expect(panel).toHaveAttribute('data-incident', '12');
    const listBox = await list.boundingBox();
    const panelBox = await panel.boundingBox();
    expect(panelBox!.y).toBeGreaterThan(listBox!.y + listBox!.height);
    await expect(page.getByLabel('Kim:')).toBeHidden();

    await page.goto('/admin/fraud/fees');
    await expect(page.getByRole('columnheader', { name: 'Holat' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Summa' })).toBeHidden();
    await expect(page.getByTestId('fee-menu-1242')).toBeHidden();
    await expect(page.getByTestId('fee-row-1242')).toContainText('mijoz raqami = sotuvchi raqami');
    const table = await page.getByTestId('fee-row-1242').boundingBox();
    const detail = await page.getByTestId('fee-detail').boundingBox();
    expect(detail!.y).toBeGreaterThan(table!.y);
  });

  test('telefon 390: hodisa alohida sahifa, filtrlar; haq tafsiloti va qo‘yib yuborish varag‘i', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page);
    await page.goto('/admin/fraud');
    await expect(page.getByRole('button', { name: /Filtrlar/ })).toBeVisible();
    await page.getByTestId('fraud-item-12').click();
    await expect(page).toHaveURL(/\/admin\/fraud\/incidents\/12$/);
    await expect(page.getByText('Sahifa m5t8kd: yaroqli lid 53%, tasdiq 21% (64 lid)')).toBeVisible();
    await page.getByTestId('fraud-decide').click();
    await expect(page.getByTestId('fraud-stop-dialog')).toContainText('Kelgan lidlar operatorlarda qoladi.');
    await page.getByTestId('fraud-stop-dialog').getByRole('button', { name: 'Bekor qilish' }).click();

    await page.goto('/admin/fraud/fees');
    await expect(page.getByRole('heading', { name: 'Haqlar — 2 ta' })).toBeVisible();
    await expect(page.getByText('2 / 2 ta yozuv — hammasi ko‘rsatildi')).toBeVisible();
    await page.getByRole('link', { name: 'L-1242, Ilhom B. — tafsilot' }).click();
    await expect(page).toHaveURL(/\/admin\/fraud\/fees\/1242$/);
    await expect(page.getByTestId('fee-detail')).toContainText('yozilmagan — buyurtma yetkazilmagan');
    await page.getByTestId('fee-release').click();
    const sheet = page.getByTestId('fee-release-dialog');
    await expect(sheet).toContainText('Haq Elchi o‘tkazmasidan keyin «mavjud»ga o‘tadi.');
    await sheet.getByLabel('Sabab').fill('Tekshirildi');
    await sheet.getByRole('button', { name: 'Qo‘yib yuborish' }).click();
    await expect(page.getByText('L-1242 haqi qo‘yib yuborildi')).toBeVisible();
    await expect(page.getByTestId('fee-detail-status')).toHaveText('Qo‘yib yuborildi');
  });
});
