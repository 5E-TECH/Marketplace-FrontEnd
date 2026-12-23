import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { mockAdminAcademyCourse, removeMockAcademyItem } from '../../src/mocks/handlers/adminAcademy';
import { setMockNow } from '../../src/mocks/mockClock';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { openStaffLogin } from './support/auth';
import { findClippedBlocks } from './support/layout';
import { installMockApi } from './support/mockApi';
import { mainNav, pageTitle } from './support/shell';

/**
 * FE-61 «Akademiya boshqaruvi» (admin-akademiya №187; taxta chizilmagan — «Sahifalar» tabi va sotuvchi kartasi
 * naqshidan). Mock = backend BE-85 (`/admin/academy/*`) va sotuvchi tomoni (`/affiliate/academy/*`) — bitta holat.
 * Namuna: 1–3 kurslar e’lon qilingan, 4 — qoralama (1 dars, 1 savol). Video ombori — `/api/v1/__mock-storage/academy`.
 * Cookie `mockAcademyUpload`: `down` (fayl xizmati 504), `storage` (ombor 403), `hang` (ombor javobsiz), `verify`
 * (tekshiruv 400), `unavailable` (tasdiq 503).
 */
const NOW = Date.parse('2026-12-14T09:00:00Z');
const VIDEO = 'https://media.elchi.test/**';
const ADMIN = '900000007';
const SUPERADMIN = '900000008';
const SELLER = '900000001';
const MP4 = { name: 'birinchi-dars.mp4', mimeType: 'video/mp4', buffer: Buffer.from('ftypmp42-mock-video-bytes') };
const INTERNAL = /\b(?:BE|FE|SOT|EQ|QA)-\d+|\bTZ\b|\[taklif\]/;

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context, page }) => {
  test.setTimeout(120_000);
  await installMockApi(context);
  setMockNow(NOW);
  await context.route(VIDEO, () => undefined);
  await page.clock.setFixedTime(NOW);
});

async function loginStaff(page: Page, phone: string) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function loginSeller(page: Page, phone = SELLER) {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/affiliate$/);
}

/** Sotuvchi — ikkinchi brauzerda (o'sha mock baza). */
async function sellerPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await installMockApi(context, { reset: false });
  await context.route(VIDEO, () => undefined);
  const page = await context.newPage();
  await loginSeller(page);
  return page;
}

/** Server javobi — sahifa o'zi ishlatadigan sessiya bilan. */
async function api<T>(page: Page, path: string): Promise<{ status: number; body: T }> {
  return page.evaluate(async (url) => {
    const token = sessionStorage.getItem('elchi_access_token');
    const response = await fetch(url, { credentials: 'include', headers: token ? { authorization: `Bearer ${token}` } : {} });
    const json = (await response.json().catch(() => null)) as { data?: unknown } | null;
    return { status: response.status, body: (json && typeof json === 'object' && 'data' in json ? json.data : json) as T };
  }, `/api/v1${path}`);
}

async function cookie(context: BrowserContext, name: 'mockAcademy' | 'mockAcademyUpload', value: string) {
  await context.addCookies([{ name, value, url: test.info().project.use.baseURL }]);
}

interface SellerCourseDto { id: string; title: string }

const lessonDialog = (page: Page) => page.getByTestId('aac-lesson-dialog');
const questionDialog = (page: Page) => page.getByTestId('aac-question-dialog');
const uploadFile = (page: Page) => page.getByTestId('aac-upload-file');
const notice = (page: Page) => page.locator('.ant-notification-notice');

async function openAcademyTab(page: Page) {
  await page.goto('/admin/sellers');
  await page.getByTestId('sellers-tab-academy').click();
  await expect(page).toHaveURL(/\/admin\/sellers\/academy$/);
  await expect(page.getByTestId('sellers-tab-academy')).toHaveAttribute('aria-selected', 'true');
  await expect(pageTitle(page)).toHaveText('Akademiya');
  await expect(page.getByTestId('aac-table')).toBeVisible();
}

/** Yangi kurs (UI) → kurs sahifasi; ID — URL dan. */
async function createCourse(page: Page, title: string, description = ''): Promise<string> {
  await page.getByTestId('aac-add-course').click();
  const dialog = page.getByTestId('aac-course-dialog');
  await expect(dialog).toContainText('Yangi kurs');
  await dialog.getByTestId('aac-course-title').fill(title);
  if (description) await dialog.getByTestId('aac-course-description').fill(description);
  await dialog.getByRole('button', { name: 'Kursni yaratish' }).click();
  await expect(page).toHaveURL(/\/admin\/sellers\/academy\/\d+$/);
  await expect(notice(page).filter({ hasText: 'Kurs yaratildi — qoralama' })).toBeVisible();
  await expect(pageTitle(page)).toHaveText(title);
  return page.url().split('/').at(-1)!;
}

/** Dars: video (mock ombor) → nomi, davomiyligi → «Dars qo'shish». */
async function addLesson(page: Page, title: string, duration = '7:20') {
  await page.getByTestId('aac-add-lesson').click();
  await expect(lessonDialog(page)).toBeVisible();
  await lessonDialog(page).getByTestId('aac-upload-input').setInputFiles(MP4);
  await expect(uploadFile(page)).toHaveAttribute('data-state', 'uploaded');
  await expect(uploadFile(page)).toContainText('Video yuklandi va tekshiruvga tayyor');
  await lessonDialog(page).getByTestId('aac-lesson-title').fill(title);
  await lessonDialog(page).getByTestId('aac-lesson-duration').fill(duration);
  await lessonDialog(page).getByRole('button', { name: 'Dars qo‘shish' }).click();
  await expect(lessonDialog(page)).toHaveCount(0);
  await expect(notice(page).filter({ hasText: 'Dars qo‘shildi' }).first()).toBeVisible();
}

/** Savol: matn, variantlar, to'g'ri javob (0 dan). */
async function addQuestion(page: Page, text: string, options: string[], correct: number) {
  await page.getByTestId('aac-add-question').click();
  const dialog = questionDialog(page);
  await dialog.getByTestId('aac-question-text').fill(text);
  for (let index = 2; index < options.length; index += 1) await dialog.getByTestId('aac-add-option').click();
  for (const [index, option] of options.entries()) await dialog.getByRole('textbox', { name: `${index + 1}-variant`, exact: true }).fill(option);
  await dialog.getByRole('radio', { name: `${correct + 1}-variant — to‘g‘ri javob` }).check();
  await dialog.getByRole('button', { name: 'Savol qo‘shish' }).click();
  await expect(dialog).toHaveCount(0);
}

async function setStatus(page: Page, publish: boolean) {
  await page.getByTestId(publish ? 'aac-publish' : 'aac-to-draft').click();
  const dialog = page.getByTestId('aac-status-dialog');
  await dialog.getByRole('button', { name: publish ? 'E’lon qilish' : 'Qoralamaga qaytarish' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('aac-course-page')).toHaveAttribute('data-status', publish ? 'PUBLISHED' : 'DRAFT');
}

test.describe('FE-61 test holatlari', () => {
  test('TC1 kurs yaratildi va e’lon qilindi → sotuvchida ko‘rindi (UI = API)', async ({ page, browser }) => {
    await loginStaff(page, ADMIN);
    await openAcademyTab(page);
    await expect(page.getByTestId('aac-count-ALL')).toContainText('4');
    const id = await createCourse(page, 'Mijoz bilan muloqot', 'Qo‘ng‘iroqdan oldin va keyin sotuvchi nima qiladi.');

    // Yangi kurs — qoralama, darssiz va savolsiz; e’lon qilib bo'lmaydi.
    await expect(page.getByTestId('aac-status')).toHaveText('Qoralama');
    await expect(page.getByTestId('aac-banner-draft')).toContainText('Qoralama — sotuvchilar bu kursni ko‘rmaydi');
    await expect(page.getByTestId('aac-readiness')).toHaveText('Darslar: 0Test savollari: 0');
    await expect(page.getByTestId('aac-about-text')).toHaveText('Qo‘ng‘iroqdan oldin va keyin sotuvchi nima qiladi.');
    await expect(page.getByTestId('aac-lessons-empty')).toContainText('Hali dars yo‘q');
    await expect(page.getByTestId('aac-questions-empty')).toContainText('Hali savol yo‘q');
    await page.getByTestId('aac-publish').click();
    await expect(page.getByTestId('aac-publish-blocked')).toHaveText('E’lon qilish uchun kamida bitta dars va bitta test savoli qo‘shing.');
    await expect(page.getByTestId('aac-status-dialog').getByRole('button', { name: 'E’lon qilish' })).toBeDisabled();
    await page.getByTestId('aac-status-dialog').getByRole('button', { name: 'Bekor qilish' }).click();

    // Dars (video yuklash) va savol — UI orqali.
    await addLesson(page, '1-dars. Salomlashish');
    const lesson = mockAdminAcademyCourse(id).lessons[0];
    expect(lesson).toMatchObject({ title: '1-dars. Salomlashish', durationSec: 440, mimeType: 'video/mp4', size: MP4.buffer.length, position: 0 });
    expect(lesson.videoKey).toMatch(new RegExp(`^academy/${id}/[0-9a-f-]{36}\\.mp4$`));
    await expect(page.getByTestId(`aac-lesson-${lesson.id}`)).toContainText('1-dars. Salomlashish');
    await expect(page.getByTestId(`aac-lesson-${lesson.id}`)).toContainText('7:20');
    await addQuestion(page, 'Mijoz javob bermasa nima qilasiz?', ['Qayta qo‘ng‘iroq rejalashtiraman', 'Lidni o‘chiraman'], 0);
    const question = mockAdminAcademyCourse(id).questions[0];
    expect(question).toMatchObject({ options: ['Qayta qo‘ng‘iroq rejalashtiraman', 'Lidni o‘chiraman'], correctIndex: 0 });
    await expect(page.getByTestId(`aac-question-${question.id}`).locator('[data-correct]')).toHaveText('Qayta qo‘ng‘iroq rejalashtiraman — to‘g‘ri javob');
    await expect(page.getByTestId('aac-banner-draft')).toContainText('Kurs e’longa tayyor.');

    // Hali qoralama — sotuvchida yo'q.
    const seller = await sellerPage(browser);
    expect((await api<SellerCourseDto[]>(seller, '/affiliate/academy/courses')).body.map((item) => item.id)).not.toContain(id);

    // E’lon.
    await page.getByTestId('aac-publish').click();
    await expect(page.getByTestId('aac-status-dialog')).toContainText('Sotuvchilar kursni Akademiyada ko‘radi: 1 dars va 1 ta test savoli.');
    await page.getByTestId('aac-status-dialog').getByRole('button', { name: 'E’lon qilish' }).click();
    await expect(notice(page).filter({ hasText: 'Kurs e’lon qilindi' })).toBeVisible();
    await expect(page.getByTestId('aac-status')).toHaveText('E’lon qilingan');
    await expect(page.getByTestId('aac-banner-published')).toContainText('E’lon qilingan — sotuvchilar Akademiyada ko‘radi');
    await expect(page.getByTestId('aac-course-facts')).toHaveText('1 dars · 1 savol · 0 sotuvchi tugatgan · e’lon qilingan 14.12.2026, 14:00');
    expect(mockAdminAcademyCourse(id).course).toMatchObject({ status: 'PUBLISHED', publishedAt: expect.stringMatching(/^2026-12-14T09:0\d:/) });
    const admin = await api<{ status: string; lessonCount: number; questionCount: number }>(page, `/admin/academy/courses/${id}`);
    expect(admin.body).toMatchObject({ status: 'PUBLISHED', lessonCount: 1, questionCount: 1 });

    // Sotuvchida: ro'yxat, kurs sahifasi va API bir xil.
    await seller.goto('/affiliate/academy');
    await expect(seller.getByTestId(`acad-course-${id}`)).toContainText('Mijoz bilan muloqot');
    expect((await api<SellerCourseDto[]>(seller, '/affiliate/academy/courses')).body.find((item) => item.id === id)?.title).toBe('Mijoz bilan muloqot');
    await seller.goto(`/affiliate/academy/${id}`);
    await expect(pageTitle(seller)).toHaveText('Mijoz bilan muloqot');
    await expect(seller.getByTestId(`acad-outline-lesson-${lesson.id}`)).toContainText('1-dars. Salomlashish');

    // Admin ro'yxatida — e’lon qilingan, sonlar bilan.
    await page.getByRole('link', { name: 'Orqaga: Akademiya' }).click();
    await expect(page).toHaveURL(/\/admin\/sellers\/academy$/);
    await expect(page.getByTestId(`aac-row-${id}`)).toHaveAttribute('data-status', 'PUBLISHED');
    await expect(page.getByTestId(`aac-row-${id}`)).toContainText('Mijoz bilan muloqot');
    await expect(page.getByTestId('aac-count-PUBLISHED')).toContainText('4');
    await seller.context().close();
  });

  test('TC2 qoralama kurs sotuvchida yo‘q (ro‘yxat, to‘g‘ridan havola, API)', async ({ page, browser }) => {
    await loginStaff(page, ADMIN);
    await openAcademyTab(page);
    const id = await createCourse(page, 'Qoralama kurs');
    await addLesson(page, '1-dars. Kirish', '3:05');
    await addQuestion(page, 'Bu qoralama kursmi?', ['Ha', 'Yo‘q'], 0);
    await expect(page.getByTestId('aac-status')).toHaveText('Qoralama');

    const seller = await sellerPage(browser);
    await seller.goto('/affiliate/academy');
    await expect(seller.getByTestId('acad-course-1')).toBeVisible();
    await expect(seller.getByTestId(`acad-course-${id}`)).toHaveCount(0);
    await expect(seller.getByText('Qoralama kurs')).toHaveCount(0);
    expect((await api<SellerCourseDto[]>(seller, '/affiliate/academy/courses')).body.map((item) => item.id)).not.toContain(id);
    expect((await api(seller, `/affiliate/academy/courses/${id}`)).status).toBe(404);
    await seller.goto(`/affiliate/academy/${id}`);
    await expect(seller.getByTestId('acad-course-not-found')).toContainText('Kurs topilmadi');

    // E’lon → ko'rinadi; qoralamaga qaytarildi → yana yo'q (ro'yxat ham, havola ham).
    await setStatus(page, true);
    await seller.goto('/affiliate/academy');
    await expect(seller.getByTestId(`acad-course-${id}`)).toContainText('Qoralama kurs');
    await setStatus(page, false);
    await expect(notice(page).filter({ hasText: 'Kurs qoralamaga qaytarildi' })).toBeVisible();
    await expect(page.getByTestId('aac-banner-draft')).toBeVisible();
    await seller.reload();
    await expect(seller.getByTestId('acad-course-1')).toBeVisible();
    await expect(seller.getByTestId(`acad-course-${id}`)).toHaveCount(0);
    await seller.goto(`/affiliate/academy/${id}`);
    await expect(seller.getByTestId('acad-course-not-found')).toContainText('Kurs topilmadi');
    expect((await api(seller, `/affiliate/academy/courses/${id}`)).status).toBe(404);
    await seller.context().close();
  });

  test('Qabul mezoni: e’lon qilinmagan kurs sotuvchiga ko‘rinmaydi — namuna qoralama va qaytarilgan kurs', async ({ page, browser }) => {
    await loginStaff(page, ADMIN);
    await openAcademyTab(page);
    // Admin qoralamani ko'radi.
    await expect(page.getByTestId('aac-row-4')).toHaveAttribute('data-status', 'DRAFT');
    await expect(page.getByTestId('aac-row-4')).toContainText('Telegram bot bilan ishlash');
    const seller = await sellerPage(browser);
    await seller.goto('/affiliate/academy');
    await expect(seller.getByTestId('acad-course-3')).toBeVisible();
    await expect(seller.getByTestId('acad-course-4')).toHaveCount(0);

    // E’lon qilingan 3-kurs qoralamaga qaytarildi — sotuvchidan yo'qoladi, belgilar va urinishlar saqlanadi.
    await page.getByTestId('aac-row-3').click();
    await expect(pageTitle(page)).toHaveText('Pul yechish va soliq');
    await page.getByTestId('aac-to-draft').click();
    await expect(page.getByTestId('aac-status-dialog')).toContainText('Sotuvchilar bu kursni ko‘rmay qoladi. Berilgan belgilar (0) sotuvchilarda saqlanadi.');
    await page.getByTestId('aac-status-dialog').getByRole('button', { name: 'Qoralamaga qaytarish' }).click();
    await expect(page.getByTestId('aac-status')).toHaveText('Qoralama');
    await seller.reload();
    await expect(seller.getByTestId('acad-course-1')).toBeVisible();
    await expect(seller.getByTestId('acad-course-3')).toHaveCount(0);
    await seller.goto('/affiliate/academy/3');
    await expect(seller.getByTestId('acad-course-not-found')).toContainText('Kurs topilmadi');
    await seller.context().close();
  });
});

test.describe('FE-61 ro‘yxat va kurs', () => {
  test('ro‘yxat: holat kartalari, filtr, kurs sahifasiga o‘tish; bo‘sh, eski backend va xato', async ({ page, context }) => {
    await loginStaff(page, ADMIN);
    await openAcademyTab(page);
    await expect(mainNav(page).getByRole('link', { name: 'Sotuvchilar' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('aac-count-ALL')).toContainText('Hamma kurslar4');
    await expect(page.getByTestId('aac-count-PUBLISHED')).toContainText('E’lon qilingan3');
    await expect(page.getByTestId('aac-count-DRAFT')).toContainText('Qoralama1');
    await expect(page.getByTestId('aac-count-badges')).toContainText('Tugatganlar1');
    await expect(page.getByTestId('aac-table').locator('tbody tr')).toHaveCount(4);
    await expect(page.locator('#aac-list-title')).toHaveText('Kurslar — 4');
    await expect(page.getByTestId('aac-row-1')).toContainText('Elchi’da birinchi savdo');
    await expect(page.getByTestId('aac-row-1')).toContainText('E’lon qilingan');

    await page.getByTestId('aac-count-DRAFT').click();
    await expect(page).toHaveURL(/\?holat=DRAFT$/);
    await expect(page.getByTestId('aac-count-DRAFT')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('aac-table').locator('tbody tr')).toHaveCount(1);
    await expect(page.locator('#aac-list-title')).toHaveText('Qoralama — 1');
    await page.getByTestId('aac-count-PUBLISHED').click();
    await expect(page.getByTestId('aac-table').locator('tbody tr')).toHaveCount(3);
    await page.getByTestId('aac-count-PUBLISHED').click();
    await expect(page).toHaveURL(/\/admin\/sellers\/academy$/);
    await expect(page.getByTestId('aac-table').locator('tbody tr')).toHaveCount(4);

    await page.getByTestId('aac-row-1').getByRole('link', { name: 'Elchi’da birinchi savdo' }).click();
    await expect(page).toHaveURL(/\/admin\/sellers\/academy\/1$/);
    await expect(page.getByTestId('aac-course-facts')).toContainText('3 dars · 4 savol · 1 sotuvchi tugatgan · e’lon qilingan 01.12.2026, 11:00');
    await expect(page.getByTestId('aac-lessons').locator('ol > li')).toHaveCount(3);
    await expect(page.getByTestId('aac-questions').locator('ol > li')).toHaveCount(4);
    await expect(mainNav(page).getByRole('link', { name: 'Sotuvchilar' })).toHaveAttribute('aria-current', 'page');
    expect(await page.locator('main').innerText()).not.toMatch(INTERNAL);

    // Kurslar yo'q.
    await cookie(context, 'mockAcademy', 'empty');
    await page.goto('/admin/sellers/academy');
    await expect(page.getByTestId('aac-empty')).toContainText('Hozircha kurs yo‘q');
    await page.getByTestId('aac-empty').getByRole('button', { name: 'Kurs qo‘shish' }).click();
    await expect(page.getByTestId('aac-course-dialog')).toBeVisible();
    await page.getByTestId('aac-course-dialog').getByRole('button', { name: 'Bekor qilish' }).click();

    // Server akademiyani bermaydi (eski backend 404 «Cannot GET»).
    await cookie(context, 'mockAcademy', 'missing');
    await page.reload();
    await expect(page.getByTestId('aac-missing')).toContainText('Akademiyani server hali bermaydi');
    await page.goto('/admin/sellers/academy/1');
    await expect(page.getByTestId('aac-course-missing')).toContainText('Akademiyani server hali bermaydi');

    // Server xatosi — qayta urinish.
    await cookie(context, 'mockAcademy', 'error');
    await page.goto('/admin/sellers/academy');
    await expect(page.getByTestId('aac-error')).toContainText('Kurslar yuklanmadi');
    await context.clearCookies({ name: 'mockAcademy' });
    await page.getByTestId('aac-error').getByRole('button', { name: /Qayta urinish/ }).click();
    await expect(page.getByTestId('aac-table')).toBeVisible();

    // Topilmadi: o'chirilgan / yo'q / noto'g'ri ID.
    for (const id of ['999', 'abc']) {
      await page.goto(`/admin/sellers/academy/${id}`);
      await expect(page.getByTestId('aac-course-not-found')).toContainText('Kurs topilmadi');
    }
    await page.getByRole('link', { name: 'Kurslar ro‘yxatiga' }).click();
    await expect(page).toHaveURL(/\/admin\/sellers\/academy$/);
  });

  test('kursni tahrirlash va o‘chirish; forma tekshiruvi', async ({ page, browser }) => {
    await loginStaff(page, SUPERADMIN);
    await page.goto('/admin/sellers/academy/4');
    await expect(pageTitle(page)).toHaveText('Telegram bot bilan ishlash');

    await page.getByTestId('aac-course-edit').click();
    const dialog = page.getByTestId('aac-course-dialog');
    await expect(dialog.getByTestId('aac-course-title')).toHaveValue('Telegram bot bilan ishlash');
    await dialog.getByTestId('aac-course-title').fill('   ');
    await dialog.getByTestId('aac-course-position').fill('abc');
    await dialog.getByRole('button', { name: 'Saqlash' }).click();
    await expect(dialog).toContainText('To‘ldiring');
    await expect(dialog).toContainText('0 dan 10 000 gacha butun son kiriting');
    await dialog.getByTestId('aac-course-title').fill('Telegram bot: ulash va sozlash');
    await dialog.getByTestId('aac-course-description').fill('Botni ulash, buyruqlar va xabarnomalar.');
    await dialog.getByTestId('aac-course-position').fill('5');
    await dialog.getByRole('button', { name: 'Saqlash' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(notice(page).filter({ hasText: 'Kurs saqlandi' })).toBeVisible();
    await expect(pageTitle(page)).toHaveText('Telegram bot: ulash va sozlash');
    await expect(page.getByTestId('aac-about-text')).toHaveText('Botni ulash, buyruqlar va xabarnomalar.');
    expect(mockAdminAcademyCourse('4').course).toMatchObject({ title: 'Telegram bot: ulash va sozlash', position: 5, status: 'DRAFT' });

    // O'chirish: tasdiq oynasi, ro'yxatga qaytadi; sotuvchida ham yo'q.
    await page.getByTestId('aac-course-delete').click();
    const remove = page.getByTestId('aac-delete-course-dialog');
    await expect(remove).toContainText('Kurs, 1 dars (videolari bilan) va 1 ta test savoli o‘chiriladi. Buni qaytarib bo‘lmaydi.');
    await remove.getByRole('button', { name: 'Kursni o‘chirish' }).click();
    await expect(page).toHaveURL(/\/admin\/sellers\/academy$/);
    await expect(notice(page).filter({ hasText: 'Kurs o‘chirildi' })).toBeVisible();
    await expect(page.getByTestId('aac-table').locator('tbody tr')).toHaveCount(3);
    await expect(page.getByTestId('aac-row-4')).toHaveCount(0);
    expect(mockAdminAcademyCourse('4').course).toMatchObject({ deleted: true, status: 'DRAFT' });
    expect(mockAdminAcademyCourse('4').lessons.every((item) => item.deleted)).toBe(true);
    await page.goto('/admin/sellers/academy/4');
    await expect(page.getByTestId('aac-course-not-found')).toBeVisible();

    // E’lon qilingan kurs o'chirildi — sotuvchidan ham yo'qoladi, belgisi esa qoladi.
    await page.goto('/admin/sellers/academy/1');
    await page.getByTestId('aac-course-delete').click();
    await expect(page.getByTestId('aac-delete-course-dialog')).toContainText('Kurs sotuvchilardan ham yashiriladi. Berilgan belgilar (1) saqlanadi.');
    await page.getByTestId('aac-delete-course-dialog').getByRole('button', { name: 'Kursni o‘chirish' }).click();
    await expect(page).toHaveURL(/\/admin\/sellers\/academy$/);
    const seller = await sellerPage(browser);
    expect((await api<SellerCourseDto[]>(seller, '/affiliate/academy/courses')).body.map((item) => item.id)).toEqual(['2', '3']);
    await seller.context().close();
  });
});

test.describe('FE-61 dars va video yuklash', () => {
  test('yuklash muvaffaqiyatli: foiz, fayl, davomiyligi; tur va bo‘sh fayl tekshiruvi', async ({ page }) => {
    const uploads: string[] = [];
    page.on('request', (request) => { if (request.url().includes('/lessons/upload') || request.url().includes('__mock-storage')) uploads.push(request.url()); });
    await loginStaff(page, ADMIN);
    await page.goto('/admin/sellers/academy/4');
    await page.getByTestId('aac-add-lesson').click();
    const dialog = lessonDialog(page);
    await expect(dialog).toContainText('MP4 yoki WebM, 500 MB gacha');
    await expect(dialog.getByRole('button', { name: 'Dars qo‘shish' })).toBeDisabled();

    // Mos emas — so'rov ketmaydi.
    await dialog.getByTestId('aac-upload-input').setInputFiles({ name: 'reklama.mov', mimeType: 'video/quicktime', buffer: Buffer.from('mov') });
    await expect(uploadFile(page)).toHaveAttribute('data-state', 'invalid');
    await expect(uploadFile(page)).toContainText('Faqat MP4 yoki WebM video yuklanadi');
    await dialog.getByTestId('aac-upload-input').setInputFiles({ name: 'bosh.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(0) });
    await expect(uploadFile(page)).toContainText('Fayl bo‘sh');
    expect(uploads).toEqual([]);

    // Ombor sekin javob beradi — foiz ko'rinadi, «Dars qo'shish» yopiq.
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/__mock-storage/academy', async (route) => { await held; await route.fallback(); });
    await dialog.getByTestId('aac-upload-input').setInputFiles({ name: 'dars.webm', mimeType: 'video/webm', buffer: Buffer.alloc(256 * 1024, 1) });
    await expect(uploadFile(page)).toHaveAttribute('data-state', 'uploading');
    await expect(page.getByTestId('aac-upload-progress')).toBeVisible();
    await expect(page.getByRole('progressbar', { name: '«dars.webm» yuklanmoqda' })).toBeVisible();
    await expect(dialog).toContainText('Video yuklanmoqda…');
    await expect(dialog.getByRole('button', { name: 'Dars qo‘shish' })).toBeDisabled();
    release();
    await expect(uploadFile(page)).toHaveAttribute('data-state', 'uploaded');
    await expect(uploadFile(page)).toContainText('dars.webm256 KB');

    // Nomi majburiy; davomiyligi «m:ss».
    await dialog.getByRole('button', { name: 'Dars qo‘shish' }).click();
    await expect(dialog).toContainText('To‘ldiring');
    await dialog.getByTestId('aac-lesson-title').fill('2-dars. Buyruqlar');
    await dialog.getByTestId('aac-lesson-duration').fill('7');
    await dialog.getByRole('button', { name: 'Dars qo‘shish' }).click();
    await expect(dialog).toContainText('daqiqa:soniya ko‘rinishida kiriting (24 soatgacha)');
    await dialog.getByTestId('aac-lesson-duration').fill('12:05');
    await dialog.getByTestId('aac-lesson-description').fill('Asosiy buyruqlar ro‘yxati.');
    await dialog.getByRole('button', { name: 'Dars qo‘shish' }).click();
    await expect(dialog).toHaveCount(0);
    const added = mockAdminAcademyCourse('4').lessons.find((item) => item.title === '2-dars. Buyruqlar')!;
    expect(added).toMatchObject({ durationSec: 725, mimeType: 'video/webm', size: 256 * 1024, position: 1, description: 'Asosiy buyruqlar ro‘yxati.' });
    await expect(page.getByTestId(`aac-lesson-${added.id}`)).toContainText('12:05');
    await expect(page.getByTestId(`aac-lesson-${added.id}`)).toContainText('256 KB · WEBM');
    await expect(page.locator('#aac-lessons')).toHaveText('Darslar — 2');
    expect(uploads.filter((url) => url.includes('/lessons/upload'))).toHaveLength(1);
  });

  test('yuklash xatolari halol: xizmat 504, ombor 403, to‘xtatish, tekshiruv 400, tasdiq 503', async ({ page, context }) => {
    await loginStaff(page, ADMIN);
    await page.goto('/admin/sellers/academy/4');
    const before = mockAdminAcademyCourse('4').lessons.length;
    await page.getByTestId('aac-add-lesson').click();
    const dialog = lessonDialog(page);
    const input = dialog.getByTestId('aac-upload-input');

    // Fayl xizmati javob bermadi (lokal backend: MinIO / file-service yo'q) — server matni, dars qo'shilmaydi.
    await cookie(context, 'mockAcademyUpload', 'down');
    await input.setInputFiles(MP4);
    await expect(uploadFile(page)).toHaveAttribute('data-state', 'failed');
    await expect(uploadFile(page)).toHaveAttribute('data-reason', 'service');
    await expect(page.getByTestId('aac-upload-error')).toHaveText('Video yuklash xizmati javob bermadi');
    await expect(page.getByTestId('aac-upload-detail')).toHaveText('Mikroservis belgilangan vaqtda javob bermadi');
    await expect(uploadFile(page)).toContainText('Dars qo‘shilmadi.');
    await expect(dialog.getByRole('button', { name: 'Dars qo‘shish' })).toBeDisabled();
    await expect(uploadFile(page)).not.toContainText('Video yuklandi');

    // Ombor faylni qabul qilmadi (403).
    await cookie(context, 'mockAcademyUpload', 'storage');
    await page.getByTestId('aac-upload-retry').click();
    await expect(uploadFile(page)).toHaveAttribute('data-reason', 'storage');
    await expect(page.getByTestId('aac-upload-error')).toHaveText('Fayl omborga yuklanmadi');
    await expect(page.getByTestId('aac-upload-detail')).toHaveText('Ombor javobi: 403. Havola muddati o‘tgan bo‘lishi mumkin — qayta urinib ko‘ring.');

    // Ombor javob bermaydi — «To'xtatish».
    await cookie(context, 'mockAcademyUpload', 'hang');
    await page.getByTestId('aac-upload-retry').click();
    await expect(uploadFile(page)).toHaveAttribute('data-state', 'uploading');
    await page.getByRole('button', { name: '«birinchi-dars.mp4» yuklashni to‘xtatish' }).click();
    await expect(uploadFile(page)).toHaveCount(0);
    await expect(page.getByTestId('aac-upload-cancelled')).toHaveText('Yuklash to‘xtatildi. Boshqa faylni tanlashingiz mumkin.');
    await expect(page.getByTestId('aac-upload-drop')).toBeVisible();

    // Yuklandi, lekin server tekshiruvi rad etdi (400) — qayta yuklash kerak.
    await cookie(context, 'mockAcademyUpload', 'verify');
    await input.setInputFiles(MP4);
    await expect(uploadFile(page)).toHaveAttribute('data-state', 'uploaded');
    await dialog.getByTestId('aac-lesson-title').fill('2-dars. Xato video');
    await dialog.getByRole('button', { name: 'Dars qo‘shish' }).click();
    await expect(uploadFile(page)).toHaveAttribute('data-reason', 'rejected');
    await expect(page.getByTestId('aac-upload-error')).toHaveText('Server videoni qabul qilmadi');
    await expect(page.getByTestId('aac-upload-detail')).toHaveText('Video qabul qilinmadi: fayl tarkibi ko‘rsatilgan turga mos emas');
    expect(mockAdminAcademyCourse('4').lessons).toHaveLength(before);

    // Tasdiqda ombor ishlamadi (503) — dars yozilgani noma'lum: server matni + qayta bosish; takroriy tasdiq bitta dars.
    await cookie(context, 'mockAcademyUpload', 'unavailable');
    await page.getByTestId('aac-upload-retry').click();
    await expect(uploadFile(page)).toHaveAttribute('data-state', 'uploaded');
    await dialog.getByRole('button', { name: 'Dars qo‘shish' }).click();
    await expect(page.getByTestId('aac-lesson-error')).toContainText('Fayl ombori vaqtincha ishlamayapti — birozdan so‘ng qayta urinib ko‘ring');
    await expect(page.getByTestId('aac-lesson-error')).toContainText('Dars yozilgani noma’lum — «Dars qo‘shish» ni qayta bosing');
    await expect(dialog).toBeVisible();
    expect(mockAdminAcademyCourse('4').lessons).toHaveLength(before);
    await context.clearCookies({ name: 'mockAcademyUpload' });
    await dialog.getByRole('button', { name: 'Dars qo‘shish' }).click();
    await expect(dialog).toHaveCount(0);
    await dialog.waitFor({ state: 'detached' });
    expect(mockAdminAcademyCourse('4').lessons.filter((item) => !item.deleted)).toHaveLength(before + 1);
    await expect(page.locator('#aac-lessons')).toHaveText('Darslar — 2');
    await expect(page.locator('.ant-notification-notice-error')).toHaveCount(0);
  });

  test('darsni tahrirlash, ko‘rish va o‘chirish; e’lon qilingan kursning oxirgi darsi himoyalangan', async ({ page }) => {
    await loginStaff(page, ADMIN);
    await page.goto('/admin/sellers/academy/3');
    await expect(page.getByTestId('aac-lesson-32')).toContainText('davomiyligi kiritilmagan');

    // Tahrir: video almashmaydi; davomiyligini bo'shatib bo'lmaydi.
    await page.getByRole('button', { name: '«1-dars. JShShIR tekshiruvi» darsini tahrirlash' }).click();
    const dialog = lessonDialog(page);
    await expect(dialog).toContainText('Videoni almashtirish uchun darsni o‘chirib, yangisini qo‘shing.');
    await expect(dialog.getByTestId('aac-upload-input')).toHaveCount(0);
    await expect(dialog.getByTestId('aac-lesson-duration')).toHaveValue('5:15');
    await dialog.getByTestId('aac-lesson-duration').fill('');
    await dialog.getByRole('button', { name: 'Saqlash' }).click();
    await expect(dialog).toContainText('To‘ldiring');
    await dialog.getByTestId('aac-lesson-duration').fill('6:00');
    await dialog.getByTestId('aac-lesson-title').fill('1-dars. JShShIR yuborish');
    await dialog.getByRole('button', { name: 'Saqlash' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(notice(page).filter({ hasText: 'Dars saqlandi' })).toBeVisible();
    await expect(page.getByTestId('aac-lesson-31')).toContainText('1-dars. JShShIR yuborish');
    await expect(page.getByTestId('aac-lesson-31')).toContainText('6:00');
    expect(mockAdminAcademyCourse('3').lessons.find((item) => item.id === '31')).toMatchObject({ title: '1-dars. JShShIR yuborish', durationSec: 360 });

    // Ko'rish — sotuvchi ko'radigan video.
    await page.getByRole('button', { name: '«1-dars. JShShIR yuborish» videosini ko‘rish' }).click();
    await expect(page.getByTestId('aac-preview-dialog')).toContainText('Sotuvchi ko‘radigan video');
    await expect(page.getByTestId('aac-preview-player').locator('video')).toHaveAttribute('src', /^https:\/\/media\.elchi\.test\/.+\.mp4$/);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('aac-preview-dialog')).toHaveCount(0);

    // O'chirish: 2 tadan biri — bo'ladi; oxirgisi — e’lon qilingan kursda himoyalangan.
    await page.getByRole('button', { name: '«2-dars. Kunlik pul yechish va 1% soliq» darsini o‘chirish' }).click();
    const remove = page.getByTestId('aac-delete-item-dialog');
    await expect(remove).toContainText('Dars va uning videosi o‘chiriladi.');
    await remove.getByRole('button', { name: 'O‘chirish' }).click();
    await expect(remove).toHaveCount(0);
    await expect(page.getByTestId('aac-lesson-32')).toHaveCount(0);
    await expect(page.getByTestId('aac-course-facts')).toContainText('1 dars · 3 savol');
    await page.getByRole('button', { name: '«1-dars. JShShIR yuborish» darsini o‘chirish' }).click();
    await expect(page.getByTestId('aac-delete-last')).toHaveText('E’lon qilingan kursning oxirgi darsi o‘chirilmaydi — avval kursni qoralamaga qaytaring.');
    await expect(remove.getByRole('button', { name: 'O‘chirish' })).toBeDisabled();
    await remove.getByRole('button', { name: 'Bekor qilish' }).click();

    // Boshqa oynada ikkinchi dars o'chirilgan — server 409 matni oyna ichida.
    await page.goto('/admin/sellers/academy/2');
    await expect(page.getByTestId('aac-lesson-22')).toBeVisible();
    await page.getByRole('button', { name: '«1-dars. Taqiqlangan va’dalar» darsini o‘chirish' }).click();
    removeMockAcademyItem('lesson', '22');
    await remove.getByRole('button', { name: 'O‘chirish' }).click();
    await expect(page.getByTestId('aac-delete-error')).toContainText('E’lon qilingan kursning oxirgi darsi o‘chirilmaydi — avval kursni qoralamaga o‘tkazing');
    expect(mockAdminAcademyCourse('2').lessons.find((item) => item.id === '21')?.deleted).toBe(false);
  });
});

test.describe('FE-61 test savollari va e’lon', () => {
  test('savol: qo‘shish, tekshiruv, variantlar, tahrir va o‘chirish', async ({ page }) => {
    await loginStaff(page, ADMIN);
    await page.goto('/admin/sellers/academy/4');
    await page.getByTestId('aac-add-question').click();
    const dialog = questionDialog(page);
    await dialog.getByRole('button', { name: 'Savol qo‘shish' }).click();
    await expect(dialog).toContainText('To‘ldiring');
    await expect(dialog).toContainText('Bo‘sh variantni to‘ldiring yoki olib tashlang');
    await expect(page.getByTestId('aac-question-correct-error')).toHaveText('To‘g‘ri javobni belgilang');
    // 2 tadan kam bo'lmaydi; 6 tagacha.
    await expect(dialog.getByRole('button', { name: '1-variantni olib tashlash' })).toBeDisabled();
    for (let index = 0; index < 4; index += 1) await page.getByTestId('aac-add-option').click();
    await expect(dialog.getByRole('textbox', { name: /-variant$/ })).toHaveCount(6);
    await expect(page.getByTestId('aac-add-option')).toBeDisabled();
    await dialog.getByRole('button', { name: '6-variantni olib tashlash' }).click();
    await dialog.getByRole('button', { name: '5-variantni olib tashlash' }).click();
    await dialog.getByRole('button', { name: '4-variantni olib tashlash' }).click();
    await expect(dialog.getByRole('textbox', { name: /-variant$/ })).toHaveCount(3);

    await dialog.getByTestId('aac-question-text').fill('Bot xabarnomasi qachon keladi?');
    await dialog.getByRole('textbox', { name: '1-variant', exact: true }).fill('Lid kelganda');
    await dialog.getByRole('textbox', { name: '2-variant', exact: true }).fill('Har soatda');
    await dialog.getByRole('textbox', { name: '3-variant', exact: true }).fill('Hech qachon');
    await dialog.getByRole('radio', { name: '3-variant — to‘g‘ri javob' }).check();
    // To'g'ri javob o'chirilsa — tanlov bekor bo'ladi.
    await dialog.getByRole('button', { name: '3-variantni olib tashlash' }).click();
    await expect(dialog.getByRole('radio', { checked: true })).toHaveCount(0);
    await dialog.getByRole('radio', { name: '1-variant — to‘g‘ri javob' }).check();
    await dialog.getByRole('button', { name: 'Savol qo‘shish' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(notice(page).filter({ hasText: 'Savol qo‘shildi' })).toBeVisible();
    const created = mockAdminAcademyCourse('4').questions.find((item) => item.text === 'Bot xabarnomasi qachon keladi?')!;
    expect(created).toMatchObject({ options: ['Lid kelganda', 'Har soatda'], correctIndex: 0 });
    const row = page.getByTestId(`aac-question-${created.id}`);
    await expect(row.locator('[data-correct]')).toHaveText('Lid kelganda — to‘g‘ri javob');
    await expect(page.locator('#aac-questions')).toHaveText('Test savollari — 2');

    // Tahrir: to'g'ri javob va matn.
    await page.getByRole('button', { name: '2-savolni tahrirlash' }).click();
    await expect(dialog.getByTestId('aac-question-text')).toHaveValue('Bot xabarnomasi qachon keladi?');
    await expect(dialog.getByRole('radio', { name: '1-variant — to‘g‘ri javob' })).toBeChecked();
    await dialog.getByRole('radio', { name: '2-variant — to‘g‘ri javob' }).check();
    await dialog.getByTestId('aac-question-position').fill('');
    await dialog.getByRole('button', { name: 'Saqlash' }).click();
    await expect(dialog).toContainText('To‘ldiring');
    await dialog.getByTestId('aac-question-position').fill('0');
    await dialog.getByRole('button', { name: 'Saqlash' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(row.locator('[data-correct]')).toHaveText('Har soatda — to‘g‘ri javob');
    expect(mockAdminAcademyCourse('4').questions.find((item) => item.id === created.id)).toMatchObject({ correctIndex: 1, position: 0 });
    // Tartib 0 — birinchi o'ringa chiqdi.
    await expect(page.getByTestId('aac-questions').locator('ol > li').first()).toHaveAttribute('data-testid', `aac-question-${created.id}`);

    // O'chirish (qoralama — oxirgisi ham o'chadi).
    await page.getByRole('button', { name: '1-savolni o‘chirish' }).click();
    await page.getByTestId('aac-delete-item-dialog').getByRole('button', { name: 'O‘chirish' }).click();
    await expect(page.getByTestId(`aac-question-${created.id}`)).toHaveCount(0);
    await page.getByRole('button', { name: '1-savolni o‘chirish' }).click();
    await expect(page.getByTestId('aac-delete-last')).toHaveCount(0);
    await page.getByTestId('aac-delete-item-dialog').getByRole('button', { name: 'O‘chirish' }).click();
    await expect(page.getByTestId('aac-questions-empty')).toBeVisible();
    await expect(page.getByTestId('aac-banner-draft')).toContainText('Test savollari: 0');
  });

  test('e’lon: tayyor bo‘lmasa yopiq; server 409 matni (boshqa oynada savol o‘chirilgan)', async ({ page }) => {
    await loginStaff(page, ADMIN);
    await page.goto('/admin/sellers/academy/4');
    await expect(page.getByTestId('aac-banner-draft')).toContainText('Kurs e’longa tayyor.');
    await page.getByTestId('aac-publish').click();
    const dialog = page.getByTestId('aac-status-dialog');
    await expect(dialog).toContainText('Sotuvchilar kursni Akademiyada ko‘radi: 1 dars va 1 ta test savoli.');
    removeMockAcademyItem('question', '401');
    await dialog.getByRole('button', { name: 'E’lon qilish' }).click();
    await expect(page.getByTestId('aac-status-error')).toContainText('E’lon qilish uchun kursda kamida bitta dars va bitta test savoli bo‘lishi kerak');
    // Kurs qayta o'qildi — tayyorlik ro'yxati yangilandi, tugma yopildi.
    await expect(page.getByTestId('aac-publish-blocked')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'E’lon qilish' })).toBeDisabled();
    expect(mockAdminAcademyCourse('4').course?.status).toBe('DRAFT');
    await dialog.getByRole('button', { name: 'Bekor qilish' }).click();
    await expect(page.getByTestId('aac-questions-empty')).toBeVisible();
    await expect(page.getByTestId('aac-status')).toHaveText('Qoralama');
  });
});

test.describe('FE-61 rollar va kichik ekran', () => {
  test('rollar: admin va superadmin — tab; operator, nazoratchi, moliya, sotuvchi — 403 sahifa va 403 API', async ({ page }) => {
    for (const phone of ['900000003', '900000004', '900000006']) {
      await loginStaff(page, phone);
      await page.goto('/admin/sellers/academy');
      await expect(page.getByTestId('forbidden-page')).toBeVisible();
      await expect(page.getByText('Xato 403')).toBeVisible();
      await page.goto('/admin/sellers/academy/1');
      await expect(page.getByTestId('forbidden-page')).toBeVisible();
      expect((await api(page, '/admin/academy/courses')).status).toBe(403);
      await page.context().clearCookies();
      await page.evaluate(() => { sessionStorage.clear(); localStorage.clear(); });
    }
    await loginSeller(page);
    await page.goto('/admin/sellers/academy');
    await expect(page.getByTestId('forbidden-page')).toBeVisible();
    const denied = await api<{ message: string }>(page, '/admin/academy/courses');
    expect(denied.status).toBe(403);
    await page.context().clearCookies();
    await page.evaluate(() => { sessionStorage.clear(); localStorage.clear(); });

    for (const phone of [ADMIN, SUPERADMIN]) {
      await loginStaff(page, phone);
      await openAcademyTab(page);
      expect((await api(page, '/admin/academy/courses')).status).toBe(200);
      await page.context().clearCookies();
      await page.evaluate(() => { sessionStorage.clear(); localStorage.clear(); });
    }
  });

  test('360 px: ro‘yxat kartalari, kurs sahifasi, ⋯ amallar va oynalar sig‘adi', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await loginStaff(page, ADMIN);
    await page.goto('/admin/sellers/academy');
    await expect(page.getByTestId('aac-cards')).toBeVisible();
    await expect(page.getByTestId('aac-table')).toHaveCount(0);
    await expect(page.getByTestId('aac-card-4')).toContainText('Qoralama');
    expect(await findClippedBlocks(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

    await page.getByTestId('aac-card-3').getByRole('link').first().click();
    await expect(page).toHaveURL(/\/admin\/sellers\/academy\/3$/);
    await expect(page.getByTestId('aac-course-head')).toBeVisible();
    await expect(page.getByTestId('aac-course-edit')).toHaveCount(0);
    expect(await findClippedBlocks(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // Telefonda: «Kurs haqida» darslardan oldin.
    const about = await page.getByTestId('aac-about').boundingBox();
    const lessons = await page.getByTestId('aac-lessons').boundingBox();
    expect(about && lessons && about.y < lessons.y).toBe(true);

    await page.getByTestId('aac-course-more').click();
    await expect(page.getByTestId('aac-course-sheet')).toContainText('Kursni o‘chirish');
    await page.getByTestId('aac-course-sheet').getByRole('button', { name: 'Tahrirlash', exact: true }).click();
    await expect(page.getByTestId('aac-course-dialog')).toBeVisible();
    expect(await findClippedBlocks(page)).toEqual([]);
    await page.getByTestId('aac-course-dialog').getByRole('button', { name: 'Bekor qilish' }).click();

    await page.getByTestId('aac-add-lesson').click();
    await lessonDialog(page).getByTestId('aac-upload-input').setInputFiles({ name: 'juda-uzun-nomli-video-fayl-2026-dekabr-oyi-uchun-dars.mp4', mimeType: 'video/mp4', buffer: Buffer.from('ftypmp42') });
    await expect(uploadFile(page)).toHaveAttribute('data-state', 'uploaded');
    expect(await findClippedBlocks(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await lessonDialog(page).getByRole('button', { name: 'Bekor qilish' }).click();

    await page.getByTestId('aac-add-question').click();
    await expect(questionDialog(page)).toBeVisible();
    expect(await findClippedBlocks(page)).toEqual([]);
    await questionDialog(page).getByRole('button', { name: 'Bekor qilish' }).click();
    expect(await page.locator('main').innerText()).not.toMatch(INTERNAL);
  });
});
