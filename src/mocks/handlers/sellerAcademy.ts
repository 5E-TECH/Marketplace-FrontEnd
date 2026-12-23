import { delay, http, type HttpHandler } from 'msw';
import type {
  AcademyAttemptResult,
  AcademyBadge,
  AcademyCourse,
  AcademyCourseSummary,
  AcademyLessonViewed,
  AcademyProgress,
} from '../../features/sellerAcademy/model/academyTypes';
import type { MockAccount } from '../fixtures/users';
import { mockNow } from '../mockClock';
import { API, fail, ok, tashkentDate } from '../utils';
import { currentMockUser } from './auth';

/**
 * Sotuvchi akademiyasi (FE-60) — backend BE-85 nusxasi (`affiliate-academy.controller.ts`,
 * `identity-service/academy/academy.service.ts`, dev 5b740fc). Faqat AFFILIATE (boshqa rol — 403, tokensiz — 401);
 * sotuvchi tokendan. Tartib backenddagidek: rol → yo'l ID si (`id musbat son bo‘lishi kerak`) → tana validatsiyasi
 * (whitelist + forbidNonWhitelisted, class-validator xabarlari) → kurs (faqat e’lon qilingan, aks holda 404) →
 * kunlik urinish (429 `ACADEMY_ATTEMPTS_EXHAUSTED`) → savollar → javoblar. Ball = to'g'ri / hamma × 100 (2 xona,
 * pastga); belgi — hamma dars ko'rilgan va biror urinish chegaradan o'tgan bo'lsa, eng yuqori balli urinish bilan.
 * Kunlik urinishlar — Toshkent kuni (`mockNow`).
 *
 * Namuna: Jasur (U-0001) — 1-kurs tugatilgan (belgi), 2-kurs jarayonda (1/2 dars, test 50%), 3-kurs boshlanmagan;
 * boshqa sotuvchilar — hech narsa boshlanmagan. 4-kurs — qoralama (sotuvchiga ko'rinmaydi). Admin akademiyasi (FE-61,
 * `adminAcademy.ts`) shu holatni o'zgartiradi — kurs e’lon qilinsa yoki qoralamaga qaytsa, sotuvchi darhol ko'radi.
 * Cookie `mockAcademy`: `missing` — hamma yo'l 404 «Cannot GET» (eski backend), `empty` — e’lon qilingan kurs yo'q,
 * `slow` — javob kelmaydi, `error` — 500.
 */
const BASE = `${API}/affiliate/academy`;
const ID = /^[1-9]\d{0,18}$/;
const MAX_ANSWERS = 50;
const MAX_OPTION = 5;
const DEFAULT_PASS = 80;
const DEFAULT_DAILY = 5;

type Cookies = Record<string, string>;

export interface MockCourse {
  id: string;
  title: string;
  description: string;
  status: 'PUBLISHED' | 'DRAFT';
  position: number;
  deleted: boolean;
  /** Admin akademiyasi (FE-61): oxirgi e’lon va o'zgarish vaqti. */
  publishedAt: string | null;
  updatedAt: string;
}

export interface MockLesson {
  id: string;
  courseId: string;
  title: string;
  description: string;
  durationSec: number | null;
  position: number;
  deleted: boolean;
  /** Ochiq `academy/<kurs>/<uuid>.mp4` kaliti va havolasi (admin yuklagan video — o'zi). */
  videoKey: string;
  videoUrl: string;
  mimeType: string;
  size: number;
}

export interface MockQuestion {
  id: string;
  courseId: string;
  text: string;
  options: string[];
  correctIndex: number;
  deleted: boolean;
  position: number;
}

interface MockAttempt {
  id: string;
  userId: string;
  courseId: string;
  correct: number;
  total: number;
  scorePercent: number;
  passPercent: number;
  passed: boolean;
  createdAt: string;
}

interface MockBadge {
  userId: string;
  courseId: string;
  attemptId: string;
  scorePercent: number;
  awardedAt: string;
}

export interface AcademyState {
  courses: MockCourse[];
  lessons: MockLesson[];
  questions: MockQuestion[];
  /** `userId:lessonId`. */
  views: Set<string>;
  attempts: MockAttempt[];
  badges: MockBadge[];
  passPercent: number;
  dailyAttempts: number;
  nextAttemptId: number;
  /** Admin yaratgan kurs, dars va savollar ID si (FE-61). */
  nextId: number;
}

/** Ochiq havola (kreativlar kabi): `<MINIO_PUBLIC_URL>/<bucket>/academy/<kurs>/<uuid>.mp4`. */
export const mockAcademyVideoUrl = (courseId: string, lessonId: string) =>
  `https://media.elchi.test/marketplace-media/academy/${courseId}/0b5f6c1e-6a2d-4f7e-9d1a-${lessonId.padStart(12, '0')}.mp4`;

const lesson = (id: string, courseId: string, position: number, title: string, description: string, durationSec: number | null): MockLesson => {
  const videoUrl = mockAcademyVideoUrl(courseId, id);
  return {
    id, courseId, title, description, durationSec, position, deleted: false,
    videoKey: videoUrl.slice(videoUrl.indexOf('academy/')), videoUrl, mimeType: 'video/mp4', size: (durationSec ?? 240) * 112_000,
  };
};

const question = (id: string, courseId: string, text: string, options: string[], correctIndex: number): MockQuestion => ({
  id, courseId, text, options, correctIndex, deleted: false, position: Number(id) % 100,
});

function seed(): AcademyState {
  return {
    courses: [
      { id: '1', title: 'Elchi’da birinchi savdo', description: 'Offer tanlash, sahifa ochish, lid holatlari va balans — sotuvni boshlash uchun asosiy narsalar.', status: 'PUBLISHED', position: 0, deleted: false, publishedAt: '2026-12-01T06:00:00.000Z', updatedAt: '2026-12-01T06:00:00.000Z' },
      { id: '2', title: 'Reklama qoidalari va kreativlar', description: 'Reklamada nima mumkin va nima taqiqlangan, tayyor kreativlardan qanday foydalanish.', status: 'PUBLISHED', position: 1, deleted: false, publishedAt: '2026-12-02T07:30:00.000Z', updatedAt: '2026-12-02T07:30:00.000Z' },
      { id: '3', title: 'Pul yechish va soliq', description: 'O‘zini o‘zi band qilganlar uchun: JShShIR tekshiruvi, kunlik pul yechish va 1% soliq.', status: 'PUBLISHED', position: 2, deleted: false, publishedAt: '2026-12-05T09:00:00.000Z', updatedAt: '2026-12-08T11:20:00.000Z' },
      { id: '4', title: 'Telegram bot bilan ishlash', description: 'Tayyorlanmoqda.', status: 'DRAFT', position: 3, deleted: false, publishedAt: null, updatedAt: '2026-12-12T10:45:00.000Z' },
    ],
    lessons: [
      lesson('11', '1', 0, '1-dars. Offer tanlash va sahifa ochish', 'Offerlar ro‘yxatidan mahsulot tanlang, narxni belgilang va sahifa havolasini oling.', 440),
      lesson('12', '1', 1, '2-dars. Lid holatlari', 'Yangi, tasdiqlangan, yetkazildi va qaytdi — har holatda nima bo‘ladi.', 365),
      lesson('13', '1', 2, '3-dars. Balans va pul yechish', 'Haq qachon tushadi va qanday yechiladi.', 340),
      lesson('21', '2', 0, '1-dars. Taqiqlangan va’dalar', 'Davolash va’dasi, soxta sharh va «mijozlar fikri» — nega mumkin emas.', 490),
      lesson('22', '2', 1, '2-dars. Tayyor kreativlardan foydalanish', 'Offer sahifasidagi kreativlarni yuklab olish va joylash.', 270),
      lesson('31', '3', 0, '1-dars. JShShIR tekshiruvi', 'Pul yechishdan oldin JShShIR ni qanday yuborish va tekshiruv qancha davom etadi.', 315),
      lesson('32', '3', 1, '2-dars. Kunlik pul yechish va 1% soliq', 'Kuniga bir marta, eng kami 50 000 so‘m; har yechishdan 1% soliq ushlanadi.', null),
      lesson('41', '4', 0, '1-dars. Botni ulash', '', 200),
    ],
    questions: [
      question('101', '1', 'Sotuvchi haqi qachon balansga tushadi?', ['Lid kelishi bilan', 'Buyurtma mijozga yetkazilgandan keyin', 'Operator qo‘ng‘iroq qilganda'], 1),
      question('102', '1', 'Sahifadagi narx nimaga teng bo‘lishi kerak?', ['Reklamadagi narxga', 'Bozordagi eng arzon narxga', 'Istalgan narxga'], 0),
      question('103', '1', '«Tasdiqlandi» holati nimani bildiradi?', ['Mijoz buyurtmani telefonda tasdiqladi', 'Mijoz pulni to‘ladi', 'Tovar omborga qaytdi'], 0),
      question('104', '1', 'Pul yechish uchun nima kerak?', ['Faqat telefon raqami', 'Tasdiqlangan JShShIR va bank kartasi', 'Admin ruxsati'], 1),
      question('201', '2', 'Biologik faol qo‘shimcha reklamasida nima mumkin emas?', ['Tarkibini yozish', 'Kasallikni davolashni va’da qilish', 'Narxni ko‘rsatish'], 1),
      question('202', '2', 'Sharh va «mijozlar fikri» ni reklamaga qo‘shish mumkinmi?', ['Ha, istalgancha', 'Yo‘q, bu taqiqlangan', 'Faqat yulduzchalar bilan'], 1),
      question('203', '2', 'Tayyor kreativlarni qayerdan olasiz?', ['Offer sahifasidagi «Kreativlar» bo‘limidan', 'Raqobatchilar sahifasidan', 'Internetdagi istalgan rasmdan'], 0),
      question('204', '2', 'Qoida buzilsa nima bo‘ladi?', ['Hech narsa', 'Ogohlantirish, keyin haq ushlanishi yoki bloklash', 'Darhol jarima'], 1),
      question('301', '3', 'Pul yechish kuniga necha marta mumkin?', ['Bir marta', 'Cheksiz', 'Haftada bir marta'], 0),
      question('302', '3', 'Eng kam yechish summasi qancha?', ['10 000 so‘m', '50 000 so‘m', '1 000 000 so‘m'], 1),
      question('303', '3', 'Har yechishdan qancha soliq ushlanadi?', ['1%', '12%', 'Soliq yo‘q'], 0),
      question('401', '4', 'Bot qayerda ulanadi?', ['Profilda', 'Balansda'], 0),
    ],
    views: new Set(['U-0001:11', 'U-0001:12', 'U-0001:13', 'U-0001:21']),
    attempts: [
      { id: '501', userId: 'U-0001', courseId: '1', correct: 3, total: 4, scorePercent: 75, passPercent: 80, passed: false, createdAt: '2026-12-09T11:40:00.000Z' },
      { id: '502', userId: 'U-0001', courseId: '1', correct: 4, total: 4, scorePercent: 100, passPercent: 80, passed: true, createdAt: '2026-12-10T10:15:00.000Z' },
      { id: '503', userId: 'U-0001', courseId: '2', correct: 2, total: 4, scorePercent: 50, passPercent: 80, passed: false, createdAt: '2026-12-12T07:05:00.000Z' },
    ],
    badges: [{ userId: 'U-0001', courseId: '1', attemptId: '502', scorePercent: 100, awardedAt: '2026-12-10T10:15:00.000Z' }],
    passPercent: DEFAULT_PASS,
    dailyAttempts: DEFAULT_DAILY,
    nextAttemptId: 504,
    nextId: 600,
  };
}

let state = seed();

export function resetMockAcademy(): void {
  state = seed();
}

/** Admin akademiyasi (FE-61) shu bitta holat bilan ishlaydi: admin o'zgartirgani sotuvchida darhol ko'rinadi. */
export function mockAcademyState(): AcademyState {
  return state;
}

/** Platforma sozlamasi (`PUT /admin/settings`: `academyPassPercent` 1–100, `academyDailyAttempts` 0–100, 0 — cheksiz). */
export function setMockAcademySettings(settings: { passPercent?: number; dailyAttempts?: number }): void {
  if (settings.passPercent !== undefined) state.passPercent = settings.passPercent;
  if (settings.dailyAttempts !== undefined) state.dailyAttempts = settings.dailyAttempts;
}

/** Test uchun: kursni e’lon qilish / qoralamaga o'tkazish (admin sahifasi orqali — `adminAcademy.ts`). */
export function setMockAcademyCourseStatus(courseId: string, status: MockCourse['status']): void {
  const course = state.courses.find((item) => item.id === courseId);
  if (!course) return;
  if (status === 'PUBLISHED' && course.status !== 'PUBLISHED') course.publishedAt = new Date(mockNow()).toISOString();
  course.status = status;
}

/** Test uchun: sotuvchining urinishlari (eng yangisi oxirida) va belgilari. */
export function mockAcademySnapshot(userId: string): { attempts: MockAttempt[]; badges: MockBadge[]; viewed: string[] } {
  return {
    attempts: state.attempts.filter((attempt) => attempt.userId === userId),
    badges: state.badges.filter((badge) => badge.userId === userId),
    viewed: [...state.views].filter((key) => key.startsWith(`${userId}:`)).map((key) => key.slice(userId.length + 1)),
  };
}

function guard(request: Request, cookies: Cookies): { denied: Response; user: null } | { denied: null; user: MockAccount } {
  const user = currentMockUser(request, cookies);
  if (!user) return { denied: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan'), user: null };
  if (user.role !== 'AFFILIATE') return { denied: fail(403, 'FORBIDDEN', 'Bu amal uchun ruxsat yetarli emas'), user: null };
  return { denied: null, user };
}

async function scenario(cookies: Cookies, path: string, method = 'GET'): Promise<Response | null> {
  const value = cookies.mockAcademy;
  if (value === 'slow') await delay('infinite');
  if (value === 'missing') return fail(404, 'NOT_FOUND', `Cannot ${method} /api/v1/affiliate/academy/${path}`);
  if (value === 'error') return fail(500, 'INTERNAL_ERROR', 'Ichki xato');
  return null;
}

/** `ParseLeadIdPipe`. */
const badId = (value: string) => (ID.test(value) ? null : fail(400, 'VALIDATION_ERROR', 'id musbat son bo‘lishi kerak'));

/** AllExceptionsFilter `validationField`: «property X …» → X; boshidagi nom; ichki yo'l («answers.0.…») — ''. */
const fieldOf = (message: string) => message.match(/^property\s+(\S+)\s+/)?.[1] ?? message.match(/^([A-Za-z_$][\w$]*)\s+/)?.[1] ?? '';

const invalid = (messages: string[]) => fail(400, 'VALIDATION_ERROR', messages, undefined, {
  details: messages.map((message) => ({ field: fieldOf(message), error: message })),
});

/** `SubmitAcademyTestDto` (+ `AcademyAnswerDto`): class-validator xabarlari backend tartibida. */
export function academyBodyErrors(body: unknown): string[] {
  const record = typeof body === 'object' && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const errors: string[] = Object.keys(record).filter((key) => key !== 'answers').map((key) => `property ${key} should not exist`);
  const answers = record.answers;
  if (!Array.isArray(answers)) return [...errors, `answers must contain no more than ${MAX_ANSWERS} elements`, 'answers must be an array'];
  if (answers.length > MAX_ANSWERS) errors.push(`answers must contain no more than ${MAX_ANSWERS} elements`);
  answers.forEach((answer, index) => {
    const path = `answers.${index}`;
    if (typeof answer !== 'object' || answer === null || Array.isArray(answer)) {
      errors.push(`${path}.nested property answers must be either object or array`);
      return;
    }
    const item = answer as Record<string, unknown>;
    Object.keys(item).filter((key) => key !== 'questionId' && key !== 'optionIndex').forEach((key) => errors.push(`${path}.property ${key} should not exist`));
    if (typeof item.questionId !== 'string') errors.push(`${path}.questionId must match /^[1-9]\\d{0,18}$/ regular expression`, `${path}.questionId must be a string`);
    else if (!ID.test(item.questionId)) errors.push(`${path}.questionId must match /^[1-9]\\d{0,18}$/ regular expression`);
    const option = item.optionIndex;
    const number = typeof option === 'number' ? option : Number.NaN;
    if (!(number <= MAX_OPTION)) errors.push(`${path}.optionIndex must not be greater than ${MAX_OPTION}`);
    if (!(number >= 0)) errors.push(`${path}.optionIndex must not be less than 0`);
    if (!Number.isInteger(number)) errors.push(`${path}.optionIndex must be an integer number`);
  });
  return errors;
}

const published = (courseId: string) => state.courses.find((course) => course.id === courseId && !course.deleted && course.status === 'PUBLISHED') ?? null;
const lessonsOf = (courseId: string) => state.lessons.filter((item) => item.courseId === courseId && !item.deleted).sort((a, b) => a.position - b.position || Number(a.id) - Number(b.id));
const questionsOf = (courseId: string) => state.questions.filter((item) => item.courseId === courseId && !item.deleted).sort((a, b) => a.position - b.position || Number(a.id) - Number(b.id));

/** Toshkent kunining boshi (UTC ms). */
const dayStart = (now: number) => Date.parse(`${tashkentDate(now)}T00:00:00+05:00`);

function attemptsToday(userId: string, courseId: string): number {
  const start = dayStart(mockNow());
  return state.attempts.filter((attempt) => attempt.userId === userId && attempt.courseId === courseId && Date.parse(attempt.createdAt) >= start).length;
}

function badgeView(badge: MockBadge): AcademyBadge {
  const course = state.courses.find((item) => item.id === badge.courseId);
  return { courseId: badge.courseId, courseTitle: course?.title ?? '', scorePercent: badge.scorePercent, awardedAt: badge.awardedAt };
}

function progressOf(userId: string, courseId: string): AcademyProgress {
  const lessons = lessonsOf(courseId);
  const attempts = state.attempts.filter((attempt) => attempt.userId === userId && attempt.courseId === courseId);
  const badge = state.badges.find((item) => item.userId === userId && item.courseId === courseId);
  return {
    lessonsTotal: lessons.length,
    lessonsViewed: lessons.filter((item) => state.views.has(`${userId}:${item.id}`)).length,
    bestScorePercent: attempts.length ? Math.max(...attempts.map((attempt) => attempt.scorePercent)) : null,
    testPassed: attempts.some((attempt) => attempt.passed),
    passPercent: state.passPercent,
    attemptsLeftToday: state.dailyAttempts > 0 ? Math.max(0, state.dailyAttempts - attemptsToday(userId, courseId)) : null,
    badge: badge ? badgeView(badge) : null,
  };
}

/** Belgi: hamma dars ko'rilgan va o'tgan urinish bor; eng yuqori balli (teng bo'lsa — eskisi). */
function maybeAward(userId: string, courseId: string): boolean {
  if (state.badges.some((badge) => badge.userId === userId && badge.courseId === courseId)) return false;
  const lessons = lessonsOf(courseId);
  if (!lessons.length || lessons.some((item) => !state.views.has(`${userId}:${item.id}`))) return false;
  const best = state.attempts
    .filter((attempt) => attempt.userId === userId && attempt.courseId === courseId && attempt.passed)
    .sort((a, b) => b.scorePercent - a.scorePercent || Number(a.id) - Number(b.id))[0];
  if (!best) return false;
  state.badges.push({ userId, courseId, attemptId: best.id, scorePercent: best.scorePercent, awardedAt: new Date(mockNow()).toISOString() });
  return true;
}

function summaryOf(userId: string, course: MockCourse): AcademyCourseSummary {
  return { id: course.id, title: course.title, description: course.description, questionCount: questionsOf(course.id).length, progress: progressOf(userId, course.id) };
}

export const sellerAcademyHandlers: HttpHandler[] = [
  http.get(`${BASE}/courses`, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const failure = await scenario(cookies, 'courses');
    if (failure) return failure;
    if (cookies.mockAcademy === 'empty') return ok([]);
    const courses = state.courses.filter((course) => !course.deleted && course.status === 'PUBLISHED')
      .sort((a, b) => a.position - b.position || Number(a.id) - Number(b.id));
    return ok(courses.map((course) => summaryOf(user.id, course)));
  }),

  http.get(`${BASE}/courses/:id`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const id = String(params.id);
    const failure = await scenario(cookies, `courses/${id}`);
    if (failure) return failure;
    const wrong = badId(id);
    if (wrong) return wrong;
    const course = cookies.mockAcademy === 'empty' ? null : published(id);
    if (!course) return fail(404, 'NOT_FOUND', 'Kurs topilmadi');
    const body: AcademyCourse = {
      ...summaryOf(user.id, course),
      lessons: lessonsOf(id).map((item) => ({
        id: item.id, title: item.title, description: item.description, videoUrl: item.videoUrl, mimeType: item.mimeType,
        durationSec: item.durationSec, position: item.position, viewed: state.views.has(`${user.id}:${item.id}`),
      })),
      // to'g'ri javob sotuvchiga yuborilmaydi
      questions: questionsOf(id).map((item) => ({ id: item.id, text: item.text, options: item.options })),
    };
    return ok(body);
  }),

  http.post(`${BASE}/lessons/:lessonId/viewed`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const lessonId = String(params.lessonId);
    const failure = await scenario(cookies, `lessons/${lessonId}/viewed`, 'POST');
    if (failure) return failure;
    const wrong = badId(lessonId);
    if (wrong) return wrong;
    const target = state.lessons.find((item) => item.id === lessonId && !item.deleted);
    if (!target || !published(target.courseId)) return fail(404, 'NOT_FOUND', 'Dars topilmadi');
    state.views.add(`${user.id}:${lessonId}`);
    const badgeAwarded = maybeAward(user.id, target.courseId);
    const body: AcademyLessonViewed = { lessonId, badgeAwarded, progress: progressOf(user.id, target.courseId) };
    return ok(body);
  }),

  http.post(`${BASE}/courses/:id/attempts`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const id = String(params.id);
    const failure = await scenario(cookies, `courses/${id}/attempts`, 'POST');
    if (failure) return failure;
    const wrong = badId(id);
    if (wrong) return wrong;
    const body: unknown = await request.json().catch(() => ({}));
    const errors = academyBodyErrors(body);
    if (errors.length) return invalid(errors);
    if (!published(id)) return fail(404, 'NOT_FOUND', 'Kurs topilmadi');
    if (state.dailyAttempts > 0 && attemptsToday(user.id, id) >= state.dailyAttempts) {
      return fail(429, 'ACADEMY_ATTEMPTS_EXHAUSTED', `Bugungi urinishlar tugadi (kuniga ${state.dailyAttempts} ta). Ertaga qayta urinib ko‘ring`);
    }
    const questions = questionsOf(id);
    if (!questions.length) return fail(409, 'CONFLICT', 'Kursda test savollari yo‘q');
    const chosen = new Map<string, number>();
    for (const answer of (body as { answers: Array<{ questionId: string; optionIndex: number }> }).answers) {
      const target = questions.find((item) => item.id === answer.questionId);
      if (!target) return fail(400, 'VALIDATION_ERROR', `Savol bu kursga tegishli emas: ${answer.questionId || '—'}`);
      if (chosen.has(answer.questionId)) return fail(400, 'VALIDATION_ERROR', `Bir savolga bitta javob: ${answer.questionId}`);
      if (answer.optionIndex >= target.options.length) return fail(400, 'VALIDATION_ERROR', `Variant noto‘g‘ri (savol ${answer.questionId})`);
      chosen.set(answer.questionId, answer.optionIndex);
    }
    const total = questions.length;
    const correct = questions.filter((item) => chosen.get(item.id) === item.correctIndex).length;
    const scorePercent = Math.floor((correct * 10000) / total) / 100;
    const passed = scorePercent >= state.passPercent;
    const attempt: MockAttempt = {
      id: String(state.nextAttemptId), userId: user.id, courseId: id, correct, total, scorePercent, passPercent: state.passPercent, passed,
      createdAt: new Date(mockNow()).toISOString(),
    };
    state.nextAttemptId += 1;
    state.attempts.push(attempt);
    const badgeAwarded = passed ? maybeAward(user.id, id) : false;
    const result: AcademyAttemptResult = {
      attemptId: attempt.id, correct, total, scorePercent, passPercent: state.passPercent, passed, badgeAwarded, progress: progressOf(user.id, id),
    };
    return ok(result);
  }),

  http.get(`${BASE}/badges`, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const failure = await scenario(cookies, 'badges');
    if (failure) return failure;
    const badges = state.badges.filter((badge) => badge.userId === user.id)
      .sort((a, b) => b.awardedAt.localeCompare(a.awardedAt) || Number(a.courseId) - Number(b.courseId));
    return ok(badges.map(badgeView));
  }),
];
