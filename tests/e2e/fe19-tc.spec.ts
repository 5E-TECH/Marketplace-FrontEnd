import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-19 «Moliya: Elchi sverkasi va farqlar» — kartadagi TC1–3 va qabul mezoni («farqlar alohida ko‘rinadi»),
 * dizayn holatlari (moliya-sverka.holatlar): tekshiruv kartasi, qisman, kechikkan, bo'sh, eksport, telefon.
 * Mock: kecha — 16 posilkali kun, L-1049 da Elchi haqi 4 000 ortiq (−4 000); bugun — o'tkazma kutilmoqda.
 */
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  await installMockApi(context);
});

async function scenario(context: BrowserContext, cookies: Record<string, string>) {
  await context.addCookies(Object.entries(cookies).map(([name, value]) => ({ name, value, url: test.info().project.use.baseURL })));
}

async function signInFinance(page: Page) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill('900000006');
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/finance/);
}

const parcels = (page: Page) => page.getByRole('table', { name: 'Posilkalar sverkasi' });
const parcelRow = (page: Page, order: string) => parcels(page).getByRole('row').filter({ hasText: new RegExp(`^${order} ·`) });

test('TC1: farq qatori qizil — L-1049, «Farq bor −4 000 so‘m», qolganlari «Mos»', async ({ page }) => {
  await signInFinance(page);
  await expect(page.getByRole('heading', { name: /o‘tkazmasida 1 ta farq ochiq: Elchi 4 000 so‘m ortiqcha haq ushlagan/ })).toBeVisible();

  const row = parcelRow(page, 'L-1049');
  await expect(row).toHaveAttribute('data-tone', 'danger');
  await expect(row.getByRole('cell').first()).toHaveCSS('background-color', 'rgb(253, 232, 234)');
  await expect(row).toContainText('Farq bor');
  await expect(row).toContainText('−4 000 so‘m');
  await expect(row).toContainText('tizimda 40 000');

  // Farqlilari tepada; mos qator — oq, «Mos».
  await expect(parcels(page).getByRole('row').nth(1)).toContainText('L-1049');
  const matched = parcelRow(page, 'L-1052');
  await expect(matched).not.toHaveAttribute('data-tone', 'danger');
  await expect(matched).toContainText('Mos');

  // Qabul mezoni: farqlar alohida — «Farq bor» tabida faqat farqli posilka.
  const tabs = page.getByRole('tablist', { name: 'Sverka holati' });
  await tabs.getByRole('tab', { name: /Farq bor/ }).click();
  await expect(parcels(page).getByRole('row')).toHaveCount(1 + 1 + 1); // sarlavha, L-1049, ochilgan tafsilot
  await expect(parcels(page)).toContainText('L-1049');
  await expect(parcels(page)).not.toContainText('L-1052');
});

test('TC2: farq izoh bilan yopildi — bo‘sh izoh xatosi, toast, «Hal qilindi» va kim/qachon/izoh qatori', async ({ page }) => {
  await signInFinance(page);
  // Birinchi farqli qator o'zi ochiq: «Nima farq qildi» va izoh formasi.
  const form = page.getByRole('group', { name: 'L-1049 farqini hal qilish' });
  await expect(page.getByText('Nima farq qildi')).toBeVisible();
  await expect(page.getByText('40 000 + 4 000 qo‘shimcha')).toBeVisible();

  await form.getByRole('button', { name: 'Hal qilindi deb yopish' }).click();
  await expect(form.getByRole('alert')).toHaveText('Izoh yozing — yopilgan farq audit jurnaliga sababi bilan yoziladi.');
  await expect(form.getByLabel(/Izoh/)).toHaveAttribute('aria-invalid', 'true');

  await form.getByLabel(/Izoh/).fill('ok');
  await form.getByRole('button', { name: 'Hal qilindi deb yopish' }).click();
  await expect(form.getByRole('alert')).toHaveText('Izoh kamida 3 belgidan iborat bo‘lsin.');

  const comment = 'Elchi bilan gaplashildi: og‘irlik xato kiritilgan, Elchi xatoni tan oldi.';
  await form.getByLabel(/Izoh/).fill(comment);
  await form.getByRole('button', { name: 'Hal qilindi deb yopish' }).click();

  // Toast sarlavhasi aniq matn bilan: tarixdagi «… · farq yopildi:» qatorlari ham qisman mos keladi (bugun yopilgan farq bo'lsa).
  await expect(page.getByText('Farq yopildi', { exact: true })).toBeVisible();
  await expect(page.getByText(/L-1049 · \d{2}\.\d{2} o‘tkazmasi «Hal qilindi»\. Izoh audit jurnaliga yozildi\./)).toBeVisible();
  await expect(page.getByRole('heading', { name: /o‘tkazmasidagi farqlar hal qilindi/ })).toBeVisible();

  const row = parcelRow(page, 'L-1049');
  await expect(row).not.toHaveAttribute('data-tone', 'danger');
  await expect(row).toContainText('Hal qilindi');
  await expect(row).toContainText('tizimda 252 000');
  await expect(parcels(page)).toContainText(`Gulnora S.`);
  await expect(parcels(page)).toContainText(comment);
  const dayTabs = page.getByRole('tablist', { name: 'Sverka holati' });
  await expect(dayTabs.getByRole('tab', { name: /Hal qilindi\s*1/ })).toBeVisible();
  await expect(dayTabs.getByRole('tab', { name: /Farq bor\s*0/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /shanba|yakshanba|dushanba|seshanba|chorshanba|payshanba|juma/ }).filter({ hasText: 'Hal qilindi' }).first()).toBeVisible();
});

test('TC3: kun bo‘yicha jami — Elchi hisobi tizim hisobi bilan, farq qatori qizil', async ({ page }) => {
  await signInFinance(page);
  const totals = page.getByRole('table', { name: 'Kun jami, so‘m' });
  await expect(totals.getByRole('columnheader')).toHaveText(['Hisob', 'Yig‘ilgan', 'Elchi haqi', 'Rad to‘lovi', 'O‘tkazma']);

  const system = totals.getByRole('row', { name: /Tizim hisobi/ });
  await expect(system.getByRole('cell')).toHaveText(['3 303 000', '500 000', '80 000', '2 723 000']);
  const elchi = totals.getByRole('row', { name: /Elchi hisobi/ });
  await expect(elchi.getByRole('cell')).toHaveText(['3 303 000', '504 000', '80 000', '2 719 000']);
  const diff = totals.getByRole('row', { name: /Farq/ });
  await expect(diff.getByRole('cell')).toHaveText(['0', '+4 000', '0', '−4 000']);

  await expect(page.getByText('Ochiq farq')).toBeVisible();
  // QA 12-16: formula faqat ochiq MISMATCH qatorlaridan (L-1049: Elchi o‘tkazdi − tizim kutgan) = −4 000.
  await expect(page.getByText('248 000 − 252 000')).toBeVisible();

  // Kunlar ustunida — Elchi o'tkazmasi summasi va holat.
  const selected = page.locator('button[aria-current="true"]');
  await expect(selected).toContainText('Farq bor');
  await expect(selected).toContainText('16 posilka · 2 719 000 so‘m');
});

test('Elchi bilan tekshiruv: farqlar ro‘yxati, izoh bilan yopish va «Hozir tekshirish»', async ({ page }) => {
  await signInFinance(page);
  await expect(page.getByRole('heading', { name: 'Elchi bilan tekshiruv: 2 ta farq ochiq' })).toBeVisible();
  await page.getByRole('button', { name: 'Farqlarni ko‘rish' }).click();
  const diffs = page.getByRole('table', { name: 'Elchi bilan tekshiruv farqlari' });
  await expect(diffs).toBeInViewport();
  await expect(diffs).toContainText('Elchi qo‘shimcha xarajat yozgan');
  await expect(diffs).toContainText('Rad to‘lovi farq qiladi');

  await diffs.getByRole('button', { name: 'Izoh bilan yopish' }).first().click();
  const form = page.getByRole('group', { name: 'L-1097 farqini yopish' });
  await form.getByLabel(/Izoh/).fill('Elchi qo‘shimcha xarajatni qaytardi.');
  await form.getByRole('button', { name: 'Hal qilindi deb yopish' }).click();
  await expect(page.getByText('L-1097 · Elchi bilan tekshiruv. Izoh audit jurnaliga yozildi.')).toBeVisible();
  await expect(page.getByRole('tablist', { name: 'Tekshiruv holati' }).getByRole('tab', { name: /Hal qilindi\s*2/ })).toBeVisible();

  await page.getByRole('button', { name: 'Hozir tekshirish' }).click();
  await expect(page.getByText('Tekshiruv boshlandi')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Elchi bilan tekshiruv ishlamoqda…' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tekshirilmoqda…' })).toBeDisabled();
});

const CHECK_STATES = [
  { value: 'running', title: 'Elchi bilan tekshiruv ishlamoqda…', view: true },
  { value: 'clean', title: 'Elchi bilan tekshiruv: farq yo‘q', view: false },
  { value: 'none', title: 'Elchi bilan tekshiruv hali bo‘lmagan', view: false },
  { value: 'failed', title: 'Elchi bilan tekshiruv bajarilmadi', view: true },
  { value: 'truncated', title: 'Elchi bilan tekshiruv: 2 ta farq ochiq', view: true },
  { value: 'unread', title: 'Elchi bilan tekshiruv: 2 ta farq ochiq, 1 posilka o‘qilmadi', view: true },
] as const;

for (const state of CHECK_STATES) {
  test(`tekshiruv holati: ${state.value}`, async ({ page, context }) => {
    await scenario(context, { mockElchiCheck: state.value });
    await signInFinance(page);
    await expect(page.getByRole('heading', { name: state.title, exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Farqlarni ko‘rish' })).toHaveCount(state.view ? 1 : 0);
    await expect(page.getByRole('heading', { name: 'Elchi bilan tekshiruv — farqlar' })).toHaveCount(state.view ? 1 : 0);
    if (state.value === 'failed') await expect(page.getByRole('alert').filter({ hasText: 'Elchi javob bermadi — tekshiruv to‘xtatildi' })).toBeVisible();
    if (state.value === 'truncated') await expect(page.getByText('Hamma posilka tekshirilmadi')).toBeVisible();
    if (state.value === 'unread') {
      await page.getByRole('tablist', { name: 'Tekshiruv holati' }).getByRole('tab', { name: /O‘qilmadi\s*1/ }).click();
      const row = page.getByRole('table', { name: 'Elchi bilan tekshiruv farqlari' }).getByRole('row').nth(1);
      await expect(row).toContainText('javob kelmadi');
      await expect(row).toContainText('O‘qilmadi');
    }
  });
}

test('qisman o‘tkazilgan kun: «Keyingi o‘tkazmada», FIFO izohi, «Qisman» va «Kutilmoqda» tablari', async ({ page, context }) => {
  await scenario(context, { mockReconScenario: 'partial' });
  await signInFinance(page);
  await expect(page.getByRole('heading', { name: /o‘tkazmasi: 299 000 so‘m keyingi o‘tkazmada kutilmoqda/ })).toBeVisible();
  await expect(page.getByText('Keyingi o‘tkazmada', { exact: true })).toBeVisible();
  await expect(page.getByText(/eng eskisidan boshlab taqsimlaydi/)).toBeVisible();
  await expect(page.getByText(/Tizim hisobi — buyurtmaga muhrlangan narx va Elchi tarifi/)).toHaveCount(0);
  const tabs = page.getByRole('tablist', { name: 'Sverka holati' });
  await expect(tabs.getByRole('tab')).toHaveText([/Hammasi\s*11/, /Qisman\s*1/, /Kutilmoqda\s*1/, /Mos\s*9/]);
  await expect(parcelRow(page, 'L-1108')).toContainText('Qisman o‘tkazildi');
  await expect(parcelRow(page, 'L-1108')).toContainText('qoldi 129 000');
});

test('kechikkan posilkalar: panel ogohlantirishi va faqat «Kechikkan» tabi', async ({ page, context }) => {
  await scenario(context, { mockReconScenario: 'late' });
  await signInFinance(page);
  await expect(page.getByRole('heading', { name: 'Kechikkan posilkalar — 299 000 so‘m' })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: '2 posilka puli 3 kundan beri kelmagan — 299 000 so‘m' })).toBeVisible();
  const tabs = page.getByRole('tablist', { name: 'Sverka holati' });
  await expect(tabs.getByRole('tab')).toHaveText([/Hammasi\s*11/, /Kechikkan\s*2/, /Mos\s*9/]);
  await expect(tabs.getByRole('tab', { name: /Kechikkan/ })).toHaveAttribute('aria-selected', 'true');
  await expect(parcelRow(page, 'L-1108')).toContainText('Kechikkan · 3 kun');
});

test('bo‘sh: o‘tkazma ham, tekshiruv ham yo‘q', async ({ page, context }) => {
  await scenario(context, { mockReconScenario: 'empty' });
  await signInFinance(page);
  await expect(page.getByRole('heading', { name: 'Elchi bilan tekshiruv hali bo‘lmagan' })).toBeVisible();
  await expect(page.getByText('Hali Elchi o‘tkazmasi yo‘q')).toBeVisible();
  await expect(page.getByRole('table', { name: 'Posilkalar sverkasi' })).toHaveCount(0);
});

test('kun eksporti: qism tanlanmasa xato, CSV yuklab olinadi', async ({ page }) => {
  await signInFinance(page);
  await page.getByRole('button', { name: 'Kun eksporti' }).click();
  const dialog = page.getByTestId('frc-export');
  await expect(dialog.getByRole('heading', { name: 'Kun eksporti' })).toBeVisible();
  for (const name of [/Posilkalar — 16 qator/, 'Kun jami: tizim, Elchi, farq', 'Farqlar va izohlar']) await dialog.getByRole('checkbox', { name }).uncheck();
  await dialog.getByRole('button', { name: 'Yuklab olish' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Faylga kamida bitta qism tanlang.');
  await dialog.getByRole('checkbox', { name: /Posilkalar — 16 qator/ }).check();
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Yuklab olish' }).click();
  expect((await download).suggestedFilename()).toMatch(/\.csv$/);
  await expect(page.getByText('Fayl yuklab olindi')).toBeVisible();
});

test.describe('telefon (390)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('farq kartasi ochiq, forma — avval «Hal qilindi deb yopish»; ⋮ — kun amallari varag‘i', async ({ page }) => {
    await signInFinance(page);
    const card = page.getByRole('button', { name: 'L-1049 — farqni yopish' });
    await expect(card).toHaveAttribute('aria-expanded', 'true');
    await expect(card).toHaveAttribute('data-tone', 'danger');
    const region = page.getByRole('region', { name: 'L-1049 farqini hal qilish' });
    await expect(region.getByRole('button')).toHaveText([/Hal qilindi deb yopish/, 'Bekor qilish']);
    await expect(page.getByRole('button', { name: /Yana 6 ta posilka/ })).toBeVisible();

    await page.getByRole('button', { name: /Kun amallari/ }).click();
    const sheet = page.getByTestId('frc-actions');
    await expect(sheet.getByRole('menuitem')).toHaveText([/Hozir tekshirish/, /Kun eksporti/]);
    await sheet.getByRole('menuitem', { name: /Kun eksporti/ }).click();
    await expect(page.getByTestId('frc-export')).toBeVisible();
  });
});
