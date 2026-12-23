import { expect, test, type BrowserContext, type Page, type Route } from '@playwright/test';
import { mockAcademySnapshot, setMockAcademyCourseStatus, setMockAcademySettings } from '../../src/mocks/handlers/sellerAcademy';
import { setMockNow } from '../../src/mocks/mockClock';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { openStaffLogin } from './support/auth';
import { findClippedBlocks } from './support/layout';
import { installMockApi } from './support/mockApi';
import { mainNav, pageTitle } from './support/shell';

/**
 * FE-60 «Akademiya» (sotuvchi-akademiya №89, sotuvchi-dars №90; SOT-11). Mock = backend BE-85
 * (`/affiliate/academy/*`). Namuna vaqti — 14.12.2026, 14:00 (Toshkent).
 * Jasur (900000001): 1-kurs tugatilgan (belgi 100%, 10.12.2026), 2-kurs jarayonda (1/2 dars, test 50%),
 * 3-kurs boshlanmagan (0/2 dars, 3 savol). Sevara (900000010) — hech narsa boshlamagan.
 * Video fayl (`media.elchi.test`) javobsiz qoladi — «oxirigacha ko'rildi» `ended` hodisasi bilan beriladi.
 */
const NOW = Date.parse('2026-12-14T09:00:00Z');
const VIDEO = 'https://media.elchi.test/**';

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context, page }) => {
  test.setTimeout(90_000);
  await installMockApi(context);
  setMockNow(NOW);
  // Video yuklanib turadi (javob kelmaydi) — pleyer xato bermaydi.
  await context.route(VIDEO, () => undefined);
  await page.clock.setFixedTime(NOW);
});

async function loginSeller(page: Page, phone = '900000001') {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/affiliate$/);
}

async function loginStaff(page: Page, phone: string) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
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

/** Mock holati: `missing` (eski backend, 404) | `empty` | `error` (500). */
async function scenario(context: BrowserContext, value: string) {
  await context.addCookies([{ name: 'mockAcademy', value, url: test.info().project.use.baseURL }]);
}

/** Video oxirigacha ko'rildi. Avval o'sha dars chizilganini kutadi (yangi qadam o'tish bilan chiziladi). */
async function watchToEnd(page: Page, lessonId: string) {
  await expect(page.getByTestId('acad-lesson')).toHaveAttribute('data-lesson', lessonId);
  await page.getByTestId('acad-lesson').getByTestId('acad-player').locator('video').dispatchEvent('ended');
}

/** Savollarga javob: `{ questionId: optionIndex }`. */
async function answer(page: Page, answers: Record<string, number>) {
  for (const [questionId, optionIndex] of Object.entries(answers)) {
    await page.getByTestId(`acad-question-${questionId}`).getByRole('radio').nth(optionIndex).check();
  }
}

interface ProgressDto { lessonsTotal: number; lessonsViewed: number; bestScorePercent: number | null; testPassed: boolean; passPercent: number; attemptsLeftToday: number | null; badge: { courseId: string; scorePercent: number; awardedAt: string } | null }
interface CourseDto { id: string; title: string; questionCount: number; progress: ProgressDto }

const course = (page: Page, id: string) => page.getByTestId(`acad-course-${id}`);
const stat = (page: Page, name: string) => page.getByTestId('acad-stats').locator(`[data-stat="${name}"] dd`);
const outlineProgress = (page: Page) => page.getByTestId('acad-outline-progress');

async function openAcademy(page: Page) {
  await mainNav(page).getByRole('link', { name: 'Akademiya' }).click();
  await expect(page).toHaveURL(/\/affiliate\/academy$/);
  await expect(pageTitle(page)).toHaveText('Akademiya');
  await expect(page.getByTestId('acad-page')).toBeVisible();
}

test.describe('FE-60 test holatlari', () => {
  test('TC1 kurs boshlandi → progress (ro‘yxat, dars sahifasi va server bir xil)', async ({ page }) => {
    const viewedPosts: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().includes('/affiliate/academy/lessons/')) viewedPosts.push(request.url());
    });
    await loginSeller(page);
    await openAcademy(page);

    // sotuvchi-akademiya: boshlanmagan / jarayonda / tugatilgan (belgi).
    await expect(stat(page, 'total')).toHaveText('3');
    await expect(stat(page, 'done')).toHaveText('1');
    await expect(stat(page, 'inProgress')).toHaveText('1');
    await expect(stat(page, 'notStarted')).toHaveText('1');
    await expect(page.getByTestId('acad-banner')).toContainText('testdan kamida 80% oling');
    await expect(course(page, '1')).toHaveAttribute('data-state', 'done');
    await expect(course(page, '1').getByTestId('acad-course-state')).toHaveText('Tugatilgan · belgi');
    await expect(course(page, '1').getByTestId('acad-course-test')).toHaveText('Test: 100% · belgi 10.12.2026');
    await expect(course(page, '2')).toHaveAttribute('data-state', 'inProgress');
    await expect(course(page, '2').getByTestId('acad-course-progress')).toContainText('1 / 2 dars ko‘rildi');
    await expect(course(page, '2').getByTestId('acad-course-test')).toHaveText('Test: eng yaxshi natija 50%, kerak 80%');
    await expect(course(page, '3')).toHaveAttribute('data-state', 'notStarted');
    await expect(course(page, '3').getByTestId('acad-course-state')).toHaveText('Boshlanmagan');
    await expect(course(page, '3').getByTestId('acad-course-progress')).toContainText('0 / 2 dars ko‘rildi');
    await expect(course(page, '3').getByTestId('acad-course-test')).toHaveText('Test: 3 ta savol, o‘tish uchun 80%');
    // Qoralama kurs sotuvchiga ko'rinmaydi.
    await expect(course(page, '4')).toHaveCount(0);

    await course(page, '3').getByRole('link', { name: 'Boshlash: Pul yechish va soliq' }).click();
    // Birinchi ko'rilmagan dars — URL ga yoziladi; sarlavha — kurs nomi, orqaga «Akademiya».
    await expect(page).toHaveURL(/\/affiliate\/academy\/3\?lesson=31$/);
    await expect(pageTitle(page)).toHaveText('Pul yechish va soliq');
    await expect(page.getByRole('link', { name: 'Orqaga: Akademiya' })).toBeVisible();
    await expect(page.getByTestId('acad-lesson')).toHaveAttribute('data-lesson', '31');
    await expect(page.getByTestId('acad-lesson')).toContainText('1 / 2 dars · 05:15');
    await expect(page.getByTestId('acad-player').locator('video')).toHaveAttribute('src', /\/academy\/3\/.+\.mp4$/);
    await expect(page.getByTestId('acad-lesson-status')).toHaveText('Video oxirigacha ko‘rilganda dars ko‘rilgan deb belgilanadi.');
    await expect(outlineProgress(page)).toContainText('0 / 2 dars ko‘rildi');
    await expect(page.getByTestId('acad-outline')).toHaveAttribute('data-state', 'notStarted');
    // Kompyuterda kurs tarkibi pleyer yonida (o'ngda).
    const lessonBox = await page.getByTestId('acad-lesson').boundingBox();
    const outlineBox = await page.getByTestId('acad-outline').boundingBox();
    expect(lessonBox && outlineBox && outlineBox.x >= lessonBox.x + lessonBox.width).toBe(true);
    expect(viewedPosts).toEqual([]);

    await watchToEnd(page, '31');
    await expect(page.getByTestId('acad-lesson-status')).toHaveText('Dars ko‘rildi');
    await expect(outlineProgress(page)).toContainText('1 / 2 dars ko‘rildi');
    await expect(page.getByTestId('acad-outline')).toHaveAttribute('data-state', 'inProgress');
    await expect(page.getByTestId('acad-outline-lesson-31')).toHaveAttribute('data-done', 'true');
    await expect(page.getByTestId('acad-outline-need')).toContainText('yana 1 ta darsni oxirigacha ko‘ring');
    // Dars ko'rilgach sahifa o'zi keyingisiga sakramaydi; ikkinchi `ended` qayta yuborilmaydi.
    await expect(page).toHaveURL(/\?lesson=31$/);
    await watchToEnd(page, '31');
    expect(viewedPosts).toHaveLength(1);
    expect(viewedPosts[0]).toMatch(/\/affiliate\/academy\/lessons\/31\/viewed$/);
    expect(mockAcademySnapshot('U-0001').viewed).toContain('31');

    // Ro'yxat ham, server ham — 1 / 2.
    await page.getByRole('link', { name: 'Orqaga: Akademiya' }).click();
    await expect(course(page, '3')).toHaveAttribute('data-state', 'inProgress');
    await expect(course(page, '3').getByTestId('acad-course-progress')).toContainText('1 / 2 dars ko‘rildi');
    await expect(course(page, '3').getByRole('progressbar')).toHaveAttribute('value', '50');
    await expect(course(page, '3').getByRole('link', { name: 'Davom etish: Pul yechish va soliq' })).toBeVisible();
    await expect(stat(page, 'inProgress')).toHaveText('2');
    await expect(stat(page, 'notStarted')).toHaveText('0');
    const list = await api<CourseDto[]>(page, '/affiliate/academy/courses');
    expect(list.status).toBe(200);
    expect(list.body.find((item) => item.id === '3')?.progress).toMatchObject({ lessonsTotal: 2, lessonsViewed: 1, bestScorePercent: null, badge: null });

    // «Davom etish» — keyingi ko'rilmagan dars.
    await course(page, '3').getByTestId('acad-course-open').click();
    await expect(page).toHaveURL(/\?lesson=32$/);
    await expect(page.getByTestId('acad-lesson')).toContainText('2 / 2 dars');
  });

  test('TC2 test topshirildi → natija (ball, to‘g‘ri javoblar, chegara) va belgi', async ({ page }) => {
    await loginSeller(page);
    await page.goto('/affiliate/academy/3');
    await expect(page).toHaveURL(/\?lesson=31$/);
    await watchToEnd(page, '31');
    await expect(page.getByTestId('acad-lesson-status')).toHaveText('Dars ko‘rildi');
    await page.getByTestId('acad-lesson-next').click();
    await expect(page).toHaveURL(/\?lesson=32$/);
    await watchToEnd(page, '32');
    await expect(outlineProgress(page)).toContainText('2 / 2 dars ko‘rildi');
    await page.getByRole('button', { name: 'Testga o‘tish' }).click();
    await expect(page).toHaveURL(/\?step=test$/);

    // sotuvchi-dars «test»: savollar, kunlik urinishlar; to'g'ri javob brauzerga kelmaydi.
    const testCard = page.getByTestId('acad-test');
    await expect(testCard).toContainText('3 ta savol · o‘tish chegarasi 80%');
    await expect(page.getByTestId('acad-test-attempts')).toHaveText('Bugun yana 5 ta urinish');
    await expect(page.getByTestId('acad-question-302')).toContainText('2.Eng kam yechish summasi qancha?');
    const detail = await api<{ questions: Record<string, unknown>[] }>(page, '/affiliate/academy/courses/3');
    expect(detail.body.questions.every((item) => !('correctIndex' in item))).toBe(true);

    await answer(page, { 301: 0, 302: 1, 303: 0 });
    const submitted = page.waitForResponse((response) => response.url().endsWith('/affiliate/academy/courses/3/attempts'));
    await page.getByTestId('acad-test-submit').click();
    const response = await submitted;
    expect(response.request().postDataJSON()).toEqual({ answers: [{ questionId: '301', optionIndex: 0 }, { questionId: '302', optionIndex: 1 }, { questionId: '303', optionIndex: 0 }] });

    // «o‘tdi» + «belgi»: natija serverdagi urinish bilan bir xil.
    const result = page.getByTestId('acad-result');
    await expect(result).toHaveAttribute('data-passed', 'true');
    await expect(result.getByRole('heading', { level: 2 })).toHaveText('Test o‘tdi');
    await expect(page.getByTestId('acad-result-score')).toHaveText('100%3 / 3 to‘g‘ri javob · chegara 80%');
    await expect(page.getByTestId('acad-result-badge')).toContainText('Belgi berildi«Pul yechish va soliq» kursi tugatildi — belgi profilingizda ko‘rinadi.');
    const attempt = mockAcademySnapshot('U-0001').attempts.at(-1);
    expect(attempt).toMatchObject({ courseId: '3', correct: 3, total: 3, scorePercent: 100, passPercent: 80, passed: true });
    await expect(page.getByTestId('acad-outline-badge')).toContainText('100% · 14.12.2026');

    // Belgi — ro'yxatda, «Belgilarim» da va profilda.
    await page.getByRole('link', { name: 'Orqaga: Akademiya' }).click();
    await expect(course(page, '3')).toHaveAttribute('data-state', 'done');
    await expect(course(page, '3').getByTestId('acad-course-test')).toHaveText('Test: 100% · belgi 14.12.2026');
    await expect(stat(page, 'done')).toHaveText('2');
    await expect(page.getByTestId('acad-badges').getByRole('heading', { level: 2 })).toHaveText('Belgilarim — 2 ta');
    await expect(page.getByTestId('acad-badge-3')).toContainText('Pul yechish va soliq100% · 14.12.2026');
    const badges = await api<{ courseId: string; scorePercent: number }[]>(page, '/affiliate/academy/badges');
    expect(badges.body.map((badge) => badge.courseId)).toEqual(['3', '1']);

    await page.getByTestId('acad-badges').getByRole('link', { name: 'Profilda' }).click();
    await expect(page).toHaveURL(/\/profile$/);
    const profile = page.getByTestId('profile-badges');
    await expect(profile.getByRole('heading', { name: 'Akademiya belgilari' })).toBeVisible();
    await expect(profile).toContainText('2 ta');
    await expect(page.getByTestId('profile-badge-3')).toContainText('Pul yechish va soliq100% · 14.12.2026');
    await expect(page.getByTestId('profile-badge-1')).toContainText('Elchi’da birinchi savdo100% · 10.12.2026');
  });

  test('TC3 test o‘tdi → belgi: oldin test, keyin oxirgi dars — belgi dars ko‘rilganda beriladi', async ({ page }) => {
    await loginSeller(page);
    await page.goto('/affiliate/academy');
    await course(page, '2').getByTestId('acad-course-open').click();
    // 2-kurs: 1-dars ko'rilgan — birinchi ko'rilmagani 2-dars.
    await expect(page).toHaveURL(/\/affiliate\/academy\/2\?lesson=22$/);
    await page.getByTestId('acad-outline-test').click();
    await expect(page).toHaveURL(/\?step=test$/);
    await answer(page, { 201: 1, 202: 1, 203: 0, 204: 1 });
    await page.getByTestId('acad-test-submit').click();

    // O'tdi, lekin dars qolgan — belgi hali yo'q.
    await expect(page.getByTestId('acad-result')).toHaveAttribute('data-passed', 'true');
    await expect(page.getByTestId('acad-result-score')).toHaveText('100%4 / 4 to‘g‘ri javob · chegara 80%');
    await expect(page.getByTestId('acad-result-badge')).toHaveCount(0);
    await expect(page.getByTestId('acad-result-need')).toContainText('Belgi uchun darslar qoldiyana 1 ta darsni oxirigacha ko‘ring');
    expect(mockAcademySnapshot('U-0001').badges.map((badge) => badge.courseId)).toEqual(['1']);
    await expect(page.getByTestId('acad-outline-need')).toContainText('yana 1 ta darsni oxirigacha ko‘ring');

    await page.getByTestId('acad-result-to-lesson').click();
    await expect(page).toHaveURL(/\?lesson=22$/);
    await watchToEnd(page, '22');
    // Oxirgi dars ko'rildi → server belgini o'sha o'tgan urinish bilan beradi.
    await expect(page.getByTestId('acad-awarded')).toContainText('Belgi berildi«Reklama qoidalari va kreativlar» kursi tugatildi');
    await expect(page.getByTestId('acad-outline-badge')).toContainText('Kurs tugatildi — belgi olingan100% · 14.12.2026');
    const snapshot = mockAcademySnapshot('U-0001');
    const passed = snapshot.attempts.find((attempt) => attempt.courseId === '2' && attempt.passed);
    expect(snapshot.badges.find((badge) => badge.courseId === '2')).toMatchObject({ attemptId: passed?.id, scorePercent: 100 });

    // Belgi doimiy: testni yana ochsa — «o'tgansiz», natijada «avval olingan».
    await page.getByTestId('acad-outline-test').click();
    await expect(page.getByTestId('acad-test-passed-before')).toHaveText('Siz bu testdan o‘tgansiz: eng yaxshi natija 100%. Yana topshirish ixtiyoriy.');
    await page.getByRole('link', { name: 'Profilda ko‘rish' }).click();
    await expect(page.getByTestId('profile-badge-2')).toContainText('Reklama qoidalari va kreativlar100% · 14.12.2026');
  });

  test('TC4 test o‘tmadi → qayta topshirish; javobsiz savol so‘raladi; kunlik urinish tugasa — server matni', async ({ page }) => {
    await loginSeller(page);
    await page.goto('/affiliate/academy/2?step=test');
    await expect(page.getByTestId('acad-test-attempts')).toHaveText('Bugun yana 5 ta urinish');

    // Javobsiz savollar — yuborishdan oldin so'raladi; «Javob berish» hech narsa yubormaydi.
    let posts = 0;
    page.on('request', (request) => { if (request.method() === 'POST' && request.url().endsWith('/attempts')) posts += 1; });
    await answer(page, { 201: 1 });
    await page.getByTestId('acad-test-submit').click();
    const confirm = page.getByTestId('acad-test-confirm');
    await expect(confirm).toBeVisible();
    await expect(confirm.getByRole('heading')).toHaveText('3 ta savolga javob berilmagan');
    await confirm.getByRole('button', { name: 'Javob berish' }).click();
    await expect(confirm).toBeHidden();
    expect(posts).toBe(0);

    // 2/4 to'g'ri — 50%: «o'tmadi», qaysi savol xato — aytilmaydi.
    await answer(page, { 202: 0, 203: 2, 204: 1 });
    await page.getByTestId('acad-test-submit').click();
    const result = page.getByTestId('acad-result');
    await expect(result).toHaveAttribute('data-passed', 'false');
    await expect(result.getByRole('heading', { level: 2 })).toHaveText('Test o‘tmadi');
    await expect(page.getByTestId('acad-result-score')).toHaveText('50%2 / 4 to‘g‘ri javob · chegara 80%');
    await expect(result).toContainText('Qaysi savolda xato qilganingiz ko‘rsatilmaydi');
    await expect(page.getByTestId('acad-result-attempts')).toHaveText('Bugun yana 4 ta urinish');
    expect(mockAcademySnapshot('U-0001').attempts.at(-1)).toMatchObject({ courseId: '2', correct: 2, total: 4, scorePercent: 50, passed: false });
    await expect(page.getByTestId('acad-outline-test')).toContainText('4 ta savol · eng yaxshi 50%');

    // Qayta topshirish — bo'sh forma; faqat 1 javob bilan «Baribir yuborish» — 25%.
    await page.getByTestId('acad-result-retake').click();
    await expect(page.getByTestId('acad-test-form').getByRole('radio', { checked: true })).toHaveCount(0);
    await answer(page, { 201: 1 });
    await page.getByTestId('acad-test-submit').click();
    await confirm.getByRole('button', { name: 'Baribir yuborish' }).click();
    await expect(page.getByTestId('acad-result-score')).toHaveText('25%1 / 4 to‘g‘ri javob · chegara 80%');
    await expect(page.getByTestId('acad-result-attempts')).toHaveText('Bugun yana 3 ta urinish');

    // Boshqa oynada urinishlar tugadi (admin kunlik chegarani 1 qildi) — server 429 matni, forma yopiladi.
    setMockAcademySettings({ dailyAttempts: 1 });
    await page.getByTestId('acad-result-retake').click();
    await answer(page, { 201: 1, 202: 1, 203: 0, 204: 1 });
    const exhausted = page.waitForResponse((response) => response.url().endsWith('/attempts'));
    await page.getByTestId('acad-test-submit').click();
    expect((await exhausted).status()).toBe(429);
    await expect(page.getByTestId('acad-test-exhausted')).toContainText('Bugungi urinishlar tugadiBugungi urinishlar tugadi (kuniga 1 ta). Ertaga qayta urinib ko‘ring');
    await expect(page.getByTestId('acad-test-form')).toHaveCount(0);
    await expect(page.getByTestId('acad-test-attempts')).toHaveText('Bugungi urinishlar tugadi');
    expect(mockAcademySnapshot('U-0001').attempts.filter((attempt) => attempt.courseId === '2')).toHaveLength(3);

    // Yangilangan sahifada ham — forma o'rniga ogohlantirish va darslarga havola.
    await page.reload();
    await expect(page.getByTestId('acad-test-exhausted')).toContainText('Testni ertaga qayta topshirishingiz mumkin.');
    await page.getByTestId('acad-test-exhausted').getByRole('button', { name: 'Darslarni ko‘rish' }).click();
    await expect(page).toHaveURL(/\?lesson=21$/);

    // Ertasi kuni (Toshkent) — urinishlar qayta ochiladi.
    setMockNow(NOW + 24 * 3600_000);
    await page.goto('/affiliate/academy/2?step=test');
    await expect(page.getByTestId('acad-test-attempts')).toHaveText('Bugun yana 1 ta urinish');
  });
});

test.describe('FE-60 holatlar', () => {
  test('bo‘sh akademiya, belgisiz sotuvchi va eski backend', async ({ page, context }) => {
    await loginSeller(page, '900000010');
    await page.goto('/affiliate/academy');
    // Belgisiz sotuvchi — hamma kurs boshlanmagan.
    await expect(stat(page, 'notStarted')).toHaveText('3');
    await expect(page.getByTestId('acad-badges-empty')).toHaveText('Hali belgi yo‘q. Kursni tugatsangiz, belgi shu yerda va profilingizda chiqadi.');
    await page.goto('/profile');
    await expect(page.getByTestId('profile-badges-empty')).toHaveText('Hali belgi yo‘q — Akademiyada kursni tugatsangiz, shu yerda chiqadi.');

    // E’lon qilingan kurs yo'q — «Hozircha kurs yo‘q».
    await scenario(context, 'empty');
    await page.goto('/affiliate/academy');
    await expect(page.getByTestId('acad-empty')).toContainText('Hozircha kurs yo‘qYangi kurslar e’lon qilinganda shu yerda chiqadi.');
    await expect(stat(page, 'total')).toHaveText('0');

    // Qoralama e’lon qilindi — ro'yxatda chiqadi.
    await context.clearCookies({ name: 'mockAcademy' });
    setMockAcademyCourseStatus('4', 'PUBLISHED');
    await page.reload();
    await expect(course(page, '4')).toContainText('Telegram bot bilan ishlash');
    await expect(stat(page, 'total')).toHaveText('4');

    // Server akademiyani bermaydi (404 «Cannot GET») — ochiq matn; profilda blok chiqmaydi.
    await scenario(context, 'missing');
    await page.reload();
    await expect(page.getByTestId('acad-courses-missing')).toHaveText('Akademiya serverda hali yoqilmagan — kurslar ishga tushganda shu yerda chiqadi.');
    await page.goto('/profile');
    await expect(page.locator('#profile-agreements')).toBeVisible();
    await expect(page.getByTestId('profile-badges')).toHaveCount(0);

    // Server xatosi — qayta urinish.
    await scenario(context, 'error');
    await page.goto('/affiliate/academy');
    await expect(page.getByTestId('acad-courses-error')).toContainText('Ma’lumot kelmadi');
  });

  test('kurs topilmadi: qoralama, o‘chirilgan va noto‘g‘ri ID', async ({ page }) => {
    await loginSeller(page);
    for (const id of ['4', '999', 'abc']) {
      await page.goto(`/affiliate/academy/${id}`);
      await expect(page.getByTestId('acad-course-not-found')).toContainText('Kurs topilmadi');
    }
    await page.getByRole('link', { name: 'Akademiyaga qaytish' }).click();
    await expect(page).toHaveURL(/\/affiliate\/academy$/);
  });

  test('video ochilmadi — ochiq matn, dars belgilanmaydi; «Qayta yuklash»', async ({ page, context }) => {
    let posts = 0;
    page.on('request', (request) => { if (request.method() === 'POST' && request.url().endsWith('/viewed')) posts += 1; });
    const abort = (route: Route) => route.abort('failed');
    await context.route(VIDEO, abort);
    await loginSeller(page);
    await page.goto('/affiliate/academy/3?lesson=31');
    await expect(page.getByTestId('acad-player')).toHaveAttribute('data-state', 'failed');
    await expect(page.getByTestId('acad-player')).toContainText('Videoni ochib bo‘lmadi');
    await expect(page.getByTestId('acad-video-failed')).toContainText('Video ochilmadiInternet aloqasini tekshirib, videoni qayta yuklang.');
    // Izoh ogohlantirishda — «oxirigacha ko'rilganda» qatori takrorlanmaydi; dars belgilanmagan.
    await expect(page.getByTestId('acad-lesson-status')).toHaveCount(0);
    await expect(page.getByTestId('acad-outline-lesson-31')).not.toHaveAttribute('data-done', 'true');
    expect(posts).toBe(0);

    await context.unroute(VIDEO, abort);
    await page.getByRole('button', { name: 'Qayta yuklash' }).click();
    await expect(page.getByTestId('acad-video-failed')).toHaveCount(0);
    await expect(page.getByTestId('acad-player')).toHaveAttribute('data-state', 'paused');
    await watchToEnd(page, '31');
    await expect(page.getByTestId('acad-lesson-status')).toHaveText('Dars ko‘rildi');
    expect(posts).toBe(1);
  });

  test('rollar: operator, nazoratchi va admin — 403 sahifa va 403 API; sotuvchi menyusida «Akademiya»', async ({ page }) => {
    for (const phone of ['900000003', '900000004', '900000007']) {
      await loginStaff(page, phone);
      await expect(mainNav(page).getByRole('link', { name: 'Akademiya' })).toHaveCount(0);
      await page.goto('/affiliate/academy');
      await expect(page.getByTestId('forbidden-page')).toBeVisible();
      await page.goto('/affiliate/academy/1');
      await expect(page.getByTestId('forbidden-page')).toBeVisible();
      const denied = await api<{ message: string }>(page, '/affiliate/academy/courses');
      expect(denied.status).toBe(403);
      await page.context().clearCookies();
      await page.evaluate(() => { sessionStorage.clear(); localStorage.clear(); });
    }
    await loginSeller(page);
    await expect(mainNav(page).getByRole('link', { name: 'Akademiya' })).toBeVisible();
    expect((await api(page, '/affiliate/academy/courses')).status).toBe(200);
  });

  test('360 px: ikkala sahifa sig‘adi, tarkib darsdan keyin', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await loginSeller(page);
    await page.goto('/affiliate/academy');
    await expect(course(page, '1')).toBeVisible();
    expect(await findClippedBlocks(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

    await page.goto('/affiliate/academy/2?lesson=22');
    await expect(page.getByTestId('acad-lesson')).toBeVisible();
    expect(await findClippedBlocks(page)).toEqual([]);
    const lessonBox = await page.getByTestId('acad-lesson').boundingBox();
    const outlineBox = await page.getByTestId('acad-outline').boundingBox();
    expect(outlineBox && lessonBox && outlineBox.y > lessonBox.y).toBe(true);

    await page.getByTestId('acad-outline-test').click();
    await expect(page.getByTestId('acad-test-form')).toBeVisible();
    expect(await findClippedBlocks(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
});
