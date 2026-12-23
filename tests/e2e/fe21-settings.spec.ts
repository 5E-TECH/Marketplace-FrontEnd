import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { addDays, tashkentDate, tashkentDay } from '../../src/shared/lib/tashkentTime';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-21 «Sozlamalar → Firibgarlik qoidalari» (superadmin-sozlama-firibgarlik): superadmin ko'radi, tahrirlaydi
 * (tekshiruv 0–100 %), darhol yoki belgilangan vaqtda saqlaydi, rejalashtirilganini bekor qiladi; admin faqat
 * ko'radi; yuklanish, xato va API yo'q (404) holatlari; planshet va telefonda bo'lim tanlovi. Izoh — backend BE-65 da
 * majburiy (3–500 belgi): saqlash va bekor qilishda doim yuboriladi.
 * Superadmin — Akmal S. (900000008), admin — Nodira K. (900000007).
 */
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  test.setTimeout(60_000);
  await installMockApi(context);
});

async function signIn(page: Page, phone = '900000008') {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Mock holati: `slow` | `error` | `missing` (404) | `saveError` | `scheduled`. */
async function scenario(context: BrowserContext, value: string) {
  await context.addCookies([{ name: 'mockFraudSettings', value, url: test.info().project.use.baseURL }]);
}

const row = (page: Page, key: string) => page.getByTestId(`fraud-row-${key}`);
const card = (page: Page) => page.getByTestId('fraud-settings');

test('superadmin: ko‘rish → tahrir → xato → darhol saqlash, tarix', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/settings/fraud');
  await expect(page).toHaveURL(/\/admin\/settings\/fraud$/);

  const nav = page.getByTestId('settings-nav');
  await expect(nav.getByRole('link', { name: /Firibgarlik qoidalari/ })).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link', { name: 'Yetkazish ko‘rinishi — alohida sahifa' })).toBeVisible();
  await expect(page.getByTestId('settings-last-change')).toContainText('Akmal S. · boshlang‘ich qiymatlar kiritildi');
  await expect(card(page).getByRole('heading', { name: 'Firibgarlik qoidalari', level: 2 })).toBeVisible();
  await expect(page.getByTestId('fraud-in-effect')).toContainText('dan · Akmal S.');
  await expect(row(page, 'quality_min_valid_percent')).toContainText('60 %');
  await expect(row(page, 'quality_min_valid_percent')).toContainText('sahifa bo‘yicha');
  await expect(row(page, 'quality_min_leads')).toContainText('50 lid');
  await expect(row(page, 'spam_ip_window_minutes')).toContainText('10 daqiqa');
  await expect(row(page, 'sellerPhone')).toContainText('avtomatik');
  // Backend b0e9ab7: 21 kalit — dizayndagi «chegara yo‘q» qatorlari endi server qiymati bilan.
  await expect(row(page, 'same_device_min_leads')).toContainText('Bir qurilma yoki IP dan ko‘p lid');
  await expect(row(page, 'same_device_min_leads')).toContainText('3 ta');
  await expect(row(page, 'same_address_window_days')).toContainText('7 kun');
  await expect(row(page, 'fee_hold_auto_release')).toContainText('admin qaror qiladi');
  await expect(row(page, 'fake_confirm_ratio_percent')).toContainText('150 %');
  await expect(row(page, 'fake_confirm_min_gap_points')).toContainText('10 punkt');
  await expect(card(page)).not.toContainText('chegara belgilanmagan');
  await expect(card(page).getByText('Raqami sozlanmaydigan qoidalar')).toBeVisible();

  await card(page).getByRole('button', { name: 'O‘zgartirish' }).click();
  await expect(card(page).getByText('Tahrirlanmoqda')).toBeVisible();
  const save = page.getByTestId('fraud-save');
  await expect(save).toBeDisabled();
  await expect(card(page).getByText('Hali o‘zgarish yo‘q')).toBeVisible();

  // Tekshiruv: foiz 0–100, bo'sh, butun son.
  const valid = page.getByLabel('Yaroqli lid, kamida');
  await valid.fill('160');
  await expect(valid).toHaveAttribute('aria-invalid', 'true');
  await expect(card(page).getByText('0 dan 100 gacha bo‘lsin')).toBeVisible();
  await expect(page.getByTestId('fraud-foot-text')).toHaveText('1 ta maydonda xato. Tuzatilmaguncha saqlab bo‘lmaydi.');
  await expect(card(page).getByText('Xatoni tuzating')).toBeVisible();
  await expect(save).toBeDisabled();
  await valid.fill('');
  await expect(card(page).getByText('Qiymatni kiriting')).toBeVisible();
  await valid.fill('7.5');
  await expect(card(page).getByText('Butun son kiriting')).toBeVisible();
  await valid.fill('60');
  await expect(valid).not.toHaveAttribute('aria-invalid', 'true');

  await page.getByLabel('Hisob boshlanadi').fill('60');
  await expect(card(page).getByText('o‘zgardi', { exact: true })).toBeVisible();
  await expect(card(page).getByText(/^Oldin: 50 lid · /)).toBeVisible();
  await expect(page.getByTestId('fraud-foot-text')).toHaveText('1 ta qiymat o‘zgardi. «Saqlash» bosilsa, kuchga kirish vaqti va izoh so‘raladi.');
  await expect(save).toBeEnabled();
  await save.click();

  const dialog = page.getByTestId('fraud-save-dialog');
  await expect(dialog.getByRole('heading', { name: 'O‘zgarishni saqlash' })).toBeVisible();
  await expect(dialog.getByText('Firibgarlik qoidalari · 1 ta qiymat')).toBeVisible();
  await expect(dialog.getByTestId('fraud-change-list')).toContainText('Hisob boshlanadi');
  await expect(dialog.getByTestId('fraud-change-list')).toContainText('50 lid');
  await expect(dialog.getByTestId('fraud-change-list')).toContainText('60 lid');
  await expect(dialog.getByRole('radio', { name: 'Darhol' })).toHaveAttribute('aria-checked', 'true');
  await expect(dialog.getByText('Saqlangan zahoti keyingi soatlik tekshiruvdan qo‘llanadi.')).toBeVisible();
  // Izoh majburiy (backend: 3–500 belgi) — yozilmaguncha «Saqlash» yopiq.
  await expect(dialog.getByText('majburiy · audit jurnaliga yoziladi')).toBeVisible();
  const submit = dialog.getByRole('button', { name: 'Saqlash' });
  await expect(submit).toBeDisabled();
  await expect(dialog.getByText('Izoh yozing (kamida 3 belgi): kim so‘radi va nega.')).toBeVisible();
  const comment = dialog.getByLabel('Izoh');
  await comment.fill('ab');
  await expect(comment).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByRole('alert').filter({ hasText: 'Izoh kamida 3 belgi' })).toBeVisible();
  await expect(submit).toBeDisabled();
  await comment.fill('   ');
  await expect(submit).toBeDisabled();
  await comment.fill('Pilot ma’lumoti bo‘yicha');
  await expect(submit).toBeEnabled();
  const put = page.waitForRequest((request) => request.method() === 'PUT' && request.url().endsWith('/api/v1/admin/settings/fraud/quality_min_leads'));
  await submit.click();
  expect((await put).postDataJSON()).toEqual({ value: 60, comment: 'Pilot ma’lumoti bo‘yicha' });

  await expect(page.getByText('Saqlandi', { exact: true })).toBeVisible();
  await expect(page.getByText('Firibgarlik qoidalari · darhol kuchga kirdi')).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(card(page).getByText('Tahrirlanmoqda')).toBeHidden();
  await expect(row(page, 'quality_min_leads')).toContainText('60 lid');
  await expect(page.getByTestId('fraud-in-effect')).toContainText(tashkentDay());
  await expect(page.getByTestId('settings-last-change')).toContainText('Akmal S. · Pilot ma’lumoti bo‘yicha');

  await card(page).getByRole('button', { name: 'Tarix' }).click();
  const history = page.getByTestId('fraud-history');
  await expect(page.getByRole('heading', { name: 'O‘zgarishlar tarixi' })).toBeVisible();
  await expect(history.getByRole('listitem')).toHaveCount(3);
  await expect(history.getByRole('listitem').first()).toContainText('Hisob boshlanadi');
  await expect(history.getByRole('listitem').first()).toContainText('Kiritildi · kuchga kirdi: darhol · izoh: «Pilot ma’lumoti bo‘yicha»');
  await expect(history.getByRole('listitem').nth(1)).toContainText('Boshlang‘ich qiymatlar:');
  // Migratsiya qatorlari (kim yo'q): «Tizim», ichki izohi («[taklif]», «BE-65») ko'rsatilmaydi.
  const system = history.getByRole('listitem').nth(2);
  await expect(system).toContainText('Tizim');
  await expect(system).toContainText('Boshlang‘ich qiymatlar:');
  // BE-65 va BE-53 migratsiya qatorlari (izohi har xil) — bitta «Tizim» yozuvi.
  await expect(system).toContainText('Tekshiriladigan lidlar');
  await expect(system).toContainText('Bir qurilmadan arizalar');
  await expect(system).not.toContainText('taklif');
  await expect(system).not.toContainText('BE-65');
  await expect(system).not.toContainText('BE-53');
  await expect(page.getByText('Har o‘zgarish audit jurnalida: kim, qachon, nima edi, nima bo‘ldi. O‘chirib bo‘lmaydi.')).toBeVisible();
});

test('superadmin: belgilangan vaqtga rejalashtirish → rejalashtirilgan blok → bekor qilish', async ({ page }) => {
  const tomorrow = tashkentDay(Date.parse(`${addDays(tashkentDate(), 1)}T12:00:00+05:00`));
  await signIn(page);
  await page.goto('/admin/settings/fraud');
  await card(page).getByRole('button', { name: 'O‘zgartirish' }).click();
  await page.getByLabel('Rad soni').fill('3');
  await page.getByTestId('fraud-save').click();

  const dialog = page.getByTestId('fraud-save-dialog');
  await dialog.getByRole('radio', { name: 'Belgilangan vaqtda' }).click();
  await expect(dialog.getByRole('radio', { name: 'Belgilangan vaqtda' })).toHaveAttribute('aria-checked', 'true');
  await expect(dialog.getByLabel('Sana')).toHaveValue(tomorrow);
  await expect(dialog.getByText('Toshkent vaqti. Shu paytgacha joriy qiymatlar ishlaydi.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Rejalashtirish' })).toBeDisabled();
  await dialog.getByLabel('Izoh').fill('Rad chegarasi pilotdan keyin');
  await dialog.getByRole('button', { name: 'Rejalashtirish' }).click();

  await expect(page.getByText('Rejalashtirildi', { exact: true })).toBeVisible();
  await expect(page.getByText(`Firibgarlik qoidalari · ${tomorrow}, 00:00 dan kuchga kiradi`)).toBeVisible();
  const block = page.getByTestId('fraud-scheduled');
  await expect(block).toContainText(`Rejalashtirilgan o‘zgarish · ${tomorrow}, 00:00 dan`);
  await expect(block).toContainText('Rad soni:');
  await expect(block).toContainText('2 marta');
  await expect(block).toContainText('3 marta');
  await expect(block).toContainText('Akmal S. · ');
  // Qiymat hali eski — vaqti kelganda kuchga kiradi.
  await expect(row(page, 'blacklist_rejections')).toContainText('2 marta');

  await block.getByRole('button', { name: 'Rejalashtirilganni bekor qilish' }).click();
  const confirm = page.getByTestId('fraud-cancel-dialog');
  await expect(confirm.getByRole('heading', { name: 'Rejalashtirilgan o‘zgarish bekor qilinsinmi?' })).toBeVisible();
  await expect(confirm.getByText(`${tomorrow}, 00:00 da kuchga kirmaydi. Joriy qiymatlar ishlashda davom etadi. Bekor qilish audit jurnaliga yoziladi.`)).toBeVisible();
  // Bekor qilishda ham izoh majburiy (backend `CancelFraudSettingsDto.comment`).
  const undo = confirm.getByRole('button', { name: 'O‘zgarishni bekor qilish' });
  await expect(undo).toBeDisabled();
  await expect(confirm.getByText('majburiy · audit jurnaliga yoziladi')).toBeVisible();
  await confirm.getByLabel('Izoh').fill('Pilot bekor qilindi');
  await expect(undo).toBeEnabled();
  const cancel = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/api/v1/admin/settings/fraud/blacklist_rejections/cancel'));
  await undo.click();
  expect((await cancel).postDataJSON()).toMatchObject({ comment: 'Pilot bekor qilindi' });
  await expect(page.getByText('Rejalashtirilgan o‘zgarish bekor qilindi')).toBeVisible();
  await expect(page.getByText('Firibgarlik qoidalari · joriy qiymatlar ishlashda davom etadi')).toBeVisible();
  await expect(block).toBeHidden();
  await expect(row(page, 'blacklist_rejections')).toContainText('2 marta');
});

test('b0e9ab7: yangi kalitlar — bayroq tanlovi, 100–1000 % oralig‘i, har kalitga PUT (izoh bilan)', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/settings/fraud');
  await card(page).getByRole('button', { name: 'O‘zgartirish' }).click();
  // Rad foizi — backend chegarasi 100–1000 % (0–100 emas).
  const ratio = page.getByLabel('Rad foizi o‘rtachadan yuqori');
  await ratio.fill('90');
  await expect(ratio).toHaveAttribute('aria-invalid', 'true');
  await expect(card(page).getByText('100 dan 1000 gacha bo‘lsin')).toBeVisible();
  await ratio.fill('200');
  await expect(ratio).not.toHaveAttribute('aria-invalid', 'true');
  // Bayroq — ikki holatdan biri.
  const auto = page.getByLabel('Muddat o‘tganda');
  await expect(auto).toHaveValue('0');
  await auto.selectOption('1');
  await expect(page.getByTestId('fraud-foot-text')).toHaveText('2 ta qiymat o‘zgardi. «Saqlash» bosilsa, kuchga kirish vaqti va izoh so‘raladi.');
  await page.getByTestId('fraud-save').click();
  const dialog = page.getByTestId('fraud-save-dialog');
  const list = dialog.getByTestId('fraud-change-list');
  await expect(list).toContainText('Muddat o‘tganda');
  await expect(list).toContainText('admin qaror qiladi');
  await expect(list).toContainText('avtomatik qo‘yib yuboriladi');
  await expect(list).toContainText('150%');
  await expect(list).toContainText('200%');
  await dialog.getByLabel('Izoh').fill('Pilot: soxta tasdiq chegarasi');
  const bodies: Record<string, unknown> = {};
  page.on('request', (request) => {
    const match = /\/api\/v1\/admin\/settings\/fraud\/([a-z_]+)$/.exec(request.url());
    if (request.method() === 'PUT' && match) bodies[match[1]] = request.postDataJSON();
  });
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(page.getByText('Saqlandi', { exact: true })).toBeVisible();
  expect(bodies).toEqual({
    fee_hold_auto_release: { value: 1, comment: 'Pilot: soxta tasdiq chegarasi' },
    fake_confirm_ratio_percent: { value: 200, comment: 'Pilot: soxta tasdiq chegarasi' },
  });
  await expect(row(page, 'fee_hold_auto_release')).toContainText('avtomatik qo‘yib yuboriladi');
  await expect(row(page, 'fake_confirm_ratio_percent')).toContainText('200 %');
});

test('saqlash xatosi: oyna ochiq qoladi, kiritilgani joyida', async ({ page, context }) => {
  await scenario(context, 'saveError');
  await signIn(page);
  await page.goto('/admin/settings/fraud');
  await card(page).getByRole('button', { name: 'O‘zgartirish' }).click();
  await page.getByLabel('Hisob boshlanadi').fill('60');
  await page.getByTestId('fraud-save').click();
  const dialog = page.getByTestId('fraud-save-dialog');
  await dialog.getByLabel('Izoh').fill('Sinov');
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  const error = dialog.getByTestId('fraud-save-error');
  await expect(error).toContainText('Saqlanmadi — tizim javob bermadi');
  await expect(error).toContainText('Qiymatlar o‘zgarmadi; kiritganingiz oynada qoldi. Qayta urinib ko‘ring. Xato raqami: mock-');
  await expect(dialog.getByLabel('Izoh')).toHaveValue('Sinov');
  await dialog.getByRole('button', { name: 'Bekor qilish' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByLabel('Hisob boshlanadi')).toHaveValue('60');
});

test('admin: faqat ko‘radi — «O‘zgartirish» va bekor qilish yo‘q, tarix ochiladi', async ({ page, context }) => {
  await scenario(context, 'scheduled');
  await signIn(page, '900000007');
  await page.goto('/admin/settings/fraud');
  await expect(page.getByTestId('fraud-read-only')).toHaveText('Faqat superadmin o‘zgartiradi');
  await expect(card(page).getByRole('button', { name: 'O‘zgartirish' })).toHaveCount(0);
  const block = page.getByTestId('fraud-scheduled');
  await expect(block).toContainText('Hisob boshlanadi:');
  await expect(block).toContainText('izoh: «Pilot ma’lumoti bo‘yicha»');
  await expect(block.getByRole('button', { name: 'Rejalashtirilganni bekor qilish' })).toHaveCount(0);
  await expect(row(page, 'quality_min_leads')).toContainText('50 lid');
  await card(page).getByRole('button', { name: 'Tarix' }).click();
  await expect(page.getByTestId('fraud-history').getByText('Rejalashtirilgan', { exact: true })).toBeVisible();
});

test('yuklanish, xato va «Qayta urinish»; API yo‘q (404) — kod qiymatlari faqat o‘qish uchun', async ({ page, context }) => {
  await signIn(page);
  await scenario(context, 'slow');
  await page.goto('/admin/settings/fraud');
  await expect(card(page).getByRole('status').filter({ hasText: 'Qoidalar yuklanmoqda…' })).toBeVisible();
  await expect(row(page, 'quality_min_leads')).toContainText('Hisob boshlanadi');
  await expect(card(page).getByRole('button', { name: 'O‘zgartirish' })).toHaveCount(0);

  await scenario(context, 'error');
  await page.goto('/admin/settings/fraud');
  const error = page.getByTestId('fraud-load-error');
  await expect(error).toContainText('Sozlamani yuklab bo‘lmadi', { timeout: 15_000 });
  await expect(error).toContainText('Tizim javob bermadi. Qoidalar o‘zgarmagan — faqat sahifa ochilmadi. Xato raqami: mock-');
  await expect(page.getByTestId('settings-last-change')).toHaveCount(0);
  await context.clearCookies({ name: 'mockFraudSettings' });
  await error.getByRole('button', { name: 'Qayta urinish' }).click();
  await expect(row(page, 'quality_min_leads')).toContainText('50 lid');

  await scenario(context, 'missing');
  await page.goto('/admin/settings/fraud');
  await expect(row(page, 'quality_min_valid_percent')).toContainText('60 %');
  await expect(row(page, 'blacklist_rejections')).toContainText('2 marta');
  // Backend sukuti (BE-65 katalogi): haqni ushlash — 30 kun.
  await expect(row(page, 'fee_hold_max_days')).toContainText('30 kun');
  await expect(card(page).getByRole('button', { name: 'O‘zgartirish' })).toHaveCount(0);
  await expect(card(page).getByRole('button', { name: 'Tarix' })).toHaveCount(0);
  await expect(page.getByTestId('fraud-in-effect')).toHaveCount(0);
});

test('bo‘limlar: boshqa bo‘lim — «Bo‘lim tayyorlanmoqda», noma’lum bo‘lim — sozlamalar boshiga', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/settings/fraud');
  await page.getByTestId('settings-nav').getByRole('link', { name: /Ombor va optovik/ }).click();
  await expect(page).toHaveURL(/\/admin\/settings\/warehouse$/);
  await expect(page.getByTestId('placeholder-page')).toBeVisible();
  await expect(page.getByTestId('settings-nav').getByRole('link', { name: /Ombor va optovik/ })).toHaveAttribute('aria-current', 'page');
  await page.goto('/admin/settings/nomalum');
  await expect(page).toHaveURL(/\/admin\/settings$/);
  // FE-14: sozlamalar boshi — «Narx kalkulyatori».
  await expect(page.getByTestId('price-settings')).toBeVisible();
});

test.describe('planshet 768', () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  test('bo‘lim tanlovi: ro‘yxat ochiladi, boshqa bo‘limga o‘tadi; «Bo‘lim haqida»', async ({ page }) => {
    await signIn(page);
    await page.goto('/admin/settings/fraud');
    await expect(page.getByTestId('settings-nav')).toHaveCount(0);
    const picker = page.getByTestId('settings-picker');
    await expect(picker).toContainText('Bo‘lim · Lidlar va qo‘ng‘iroqlar');
    await expect(picker).toContainText('Firibgarlik qoidalari');
    await expect(picker).toContainText('16 ta bo‘lim');
    await expect(page.getByTestId('settings-about')).toContainText('Bu bo‘limda oxirgi o‘zgarish');
    await expect(card(page).getByRole('button', { name: 'O‘zgartirish' })).toBeVisible();

    await picker.click();
    await expect(picker).toHaveAttribute('aria-expanded', 'true');
    const menu = page.getByRole('navigation', { name: 'Sozlamalar bo‘limlari' });
    await expect(menu.getByRole('link', { name: /Firibgarlik qoidalari/ })).toHaveAttribute('aria-current', 'page');
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await picker.click();
    await menu.getByRole('link', { name: /Telefoniya/ }).click();
    await expect(page).toHaveURL(/\/admin\/settings\/telephony$/);
    await expect(picker).toContainText('Telefoniya');
    await expect(page.getByTestId('tlf-settings')).toBeVisible();
  });
});

test.describe('telefon 390', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('bo‘limlar varag‘i va tahrirda pastki panel', async ({ page }) => {
    await signIn(page);
    await page.goto('/admin/settings/telephony');
    const picker = page.getByTestId('settings-picker');
    await expect(picker).not.toContainText('16 ta bo‘lim');
    await picker.click();
    const sheet = page.getByTestId('settings-sheet');
    await expect(sheet.getByText('16 ta bo‘lim · strelkali bandlar alohida sahifada ochiladi')).toBeVisible();
    await sheet.getByRole('link', { name: /Firibgarlik qoidalari/ }).click();
    await expect(page).toHaveURL(/\/admin\/settings\/fraud$/);
    await expect(sheet).toBeHidden();

    await card(page).getByRole('button', { name: 'O‘zgartirish' }).click();
    await expect(card(page).getByText('Tahrirlanmoqda')).toBeVisible();
    await expect(card(page).getByText(/^TZ 7 xavflari/)).toHaveCount(0);
    const save = page.getByTestId('fraud-save');
    await expect(save).toBeDisabled();
    await expect(page.getByText('Hali o‘zgarish yo‘q')).toBeVisible();
    await page.getByLabel('Oraliq').fill('15');
    await expect(save).toBeEnabled();
    await save.click();
    const dialog = page.getByTestId('fraud-save-dialog');
    await expect(dialog.getByTestId('fraud-change-list')).toContainText('10 daqiqa');
    await expect(dialog.getByTestId('fraud-change-list')).toContainText('15 daqiqa');
    await dialog.getByLabel('Izoh').fill('Spam oralig‘i kengaytirildi');
    await dialog.getByRole('button', { name: 'Saqlash' }).click();
    await expect(page.getByText('Saqlandi', { exact: true })).toBeVisible();
    await expect(row(page, 'spam_ip_window_minutes')).toContainText('15 daqiqa');
  });
});
