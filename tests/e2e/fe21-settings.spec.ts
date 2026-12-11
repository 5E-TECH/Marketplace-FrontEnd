import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { addDays, tashkentDate, tashkentDay } from '../../src/shared/lib/tashkentTime';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-21 «Sozlamalar → Firibgarlik qoidalari» (superadmin-sozlama-firibgarlik): superadmin ko'radi, tahrirlaydi
 * (tekshiruv 0–100 %), darhol yoki belgilangan vaqtda saqlaydi, rejalashtirilganini bekor qiladi; admin faqat
 * ko'radi; yuklanish, xato va API yo'q (404) holatlari; planshet va telefonda bo'lim tanlovi.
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
  await expect(row(page, 'device')).toContainText('[«ko‘p» chegarasi — TZ’da yo‘q]');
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
  await dialog.getByLabel('Izoh').fill('Pilot ma’lumoti bo‘yicha');
  await dialog.getByRole('button', { name: 'Saqlash' }).click();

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
  await expect(history.getByRole('listitem')).toHaveCount(2);
  await expect(history.getByRole('listitem').first()).toContainText('Hisob boshlanadi');
  await expect(history.getByRole('listitem').first()).toContainText('Kiritildi · kuchga kirdi: darhol · izoh: «Pilot ma’lumoti bo‘yicha»');
  await expect(history.getByRole('listitem').nth(1)).toContainText('Boshlang‘ich qiymatlar:');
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
  await confirm.getByRole('button', { name: 'O‘zgarishni bekor qilish' }).click();
  await expect(page.getByText('Rejalashtirilgan o‘zgarish bekor qilindi')).toBeVisible();
  await expect(page.getByText('Firibgarlik qoidalari · joriy qiymatlar ishlashda davom etadi')).toBeVisible();
  await expect(block).toBeHidden();
  await expect(row(page, 'blacklist_rejections')).toContainText('2 marta');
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
  await expect(row(page, 'fee_hold_max_days')).toContainText('—');
  await expect(card(page).getByRole('button', { name: 'O‘zgartirish' })).toHaveCount(0);
  await expect(card(page).getByRole('button', { name: 'Tarix' })).toHaveCount(0);
  await expect(page.getByTestId('fraud-in-effect')).toHaveCount(0);
});

test('bo‘limlar: boshqa bo‘lim — «Bo‘lim tayyorlanmoqda», noma’lum bo‘lim — sozlamalar boshiga', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/settings/fraud');
  await page.getByTestId('settings-nav').getByRole('link', { name: /Telefoniya/ }).click();
  await expect(page).toHaveURL(/\/admin\/settings\/telephony$/);
  await expect(page.getByTestId('placeholder-page')).toBeVisible();
  await expect(page.getByTestId('settings-nav').getByRole('link', { name: /Telefoniya/ })).toHaveAttribute('aria-current', 'page');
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
    await expect(picker).toContainText('15 ta bo‘lim');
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
    await expect(page.getByTestId('placeholder-page')).toBeVisible();
  });
});

test.describe('telefon 390', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('bo‘limlar varag‘i va tahrirda pastki panel', async ({ page }) => {
    await signIn(page);
    await page.goto('/admin/settings/telephony');
    const picker = page.getByTestId('settings-picker');
    await expect(picker).not.toContainText('15 ta bo‘lim');
    await picker.click();
    const sheet = page.getByTestId('settings-sheet');
    await expect(sheet.getByText('15 ta bo‘lim · strelkali bandlar alohida sahifada ochiladi')).toBeVisible();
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
    await dialog.getByRole('button', { name: 'Saqlash' }).click();
    await expect(page.getByText('Saqlandi', { exact: true })).toBeVisible();
    await expect(row(page, 'spam_ip_window_minutes')).toContainText('15 daqiqa');
  });
});
