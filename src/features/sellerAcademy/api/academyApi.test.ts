import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetMockDb } from '../../../mocks/db';
import { mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { setMockAcademySettings } from '../../../mocks/handlers/sellerAcademy';
import { getApiErrorCode, getApiErrorStatus } from '../../../shared/api/apiError';
import { httpClient } from '../../../shared/api/httpClient';
import { getAcademyBadges, getAcademyCourse, getAcademyCourses, markLessonViewed, submitAcademyTest } from './academyApi';

/**
 * FE-60 (SOT-11): akademiya — BE-85 mocki (mock = backend): faqat e’lon qilingan kurslar, to'g'ri javobsiz savollar,
 * «dars ko'rildi», test (ball serverda, 2 xona pastga), belgi (hamma dars + o'tgan test), kunlik urinish (429),
 * class-validator xabarlari, rollar va 404 «Cannot GET» (eski backend).
 */
const as = (role: Parameters<typeof mockUserByRole>[0] | null) => {
  if (role) httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(mockUserByRole(role))}`;
  else delete httpClient.defaults.headers.common.Authorization;
};

async function rejected(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('So‘rov rad etilishi kerak edi');
}

const body = (error: unknown) => (error as { response?: { data?: { message?: unknown; errorCode?: string; details?: unknown } } }).response?.data;

/** Kontrakt tekshiruvi yo'lni sxemadagi `{id}` bilan solishtirsin. */
const COURSE_3 = '3';
/** 3-kurs (2 dars, 3 savol): to'g'ri javoblar — 0, 1, 0. */
const ALL_RIGHT = { answers: [{ questionId: '301', optionIndex: 0 }, { questionId: '302', optionIndex: 1 }, { questionId: '303', optionIndex: 0 }] };

describe('FE-60: akademiya + MSW (BE-85)', () => {
  beforeEach(() => {
    resetMockDb();
    as('AFFILIATE');
  });
  afterEach(() => {
    as(null);
    document.cookie = 'mockAcademy=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  });

  it('ro‘yxat: faqat e’lon qilingan kurslar tartibda; namunada tugatilgan, jarayonda va boshlanmagan', async () => {
    const result = await getAcademyCourses();
    if (!result.available) throw new Error('kurslar kutilgan');
    expect(result.data.map((course) => course.id)).toEqual(['1', '2', '3']);
    const [done, progress, fresh] = result.data;
    expect(done.progress).toMatchObject({ lessonsTotal: 3, lessonsViewed: 3, bestScorePercent: 100, testPassed: true, passPercent: 80, attemptsLeftToday: 5 });
    expect(done.progress.badge).toMatchObject({ courseId: '1', scorePercent: 100 });
    expect(progress.progress).toMatchObject({ lessonsTotal: 2, lessonsViewed: 1, bestScorePercent: 50, testPassed: false, badge: null });
    expect(fresh.progress).toMatchObject({ lessonsTotal: 2, lessonsViewed: 0, bestScorePercent: null, testPassed: false, badge: null });
  });

  it('kurs: darslar videoUrl va viewed bilan; savollarda to‘g‘ri javob yo‘q; qoralama va yo‘q kurs — 404, noto‘g‘ri ID — 400', async () => {
    const course = await getAcademyCourse('2');
    expect(course.lessons.map((lesson) => [lesson.id, lesson.viewed])).toEqual([['21', true], ['22', false]]);
    expect(course.lessons[0].videoUrl).toMatch(/^https:\/\/.+\/academy\/2\/.+\.mp4$/);
    expect(course.questions).toHaveLength(4);
    course.questions.forEach((question) => expect(Object.keys(question).sort()).toEqual(['id', 'options', 'text']));
    for (const id of ['4', '999']) {
      const error = await rejected(getAcademyCourse(id));
      expect([getApiErrorStatus(error), body(error)?.message]).toEqual([404, 'Kurs topilmadi']);
    }
    const wrong = await rejected(getAcademyCourse('abc'));
    expect([getApiErrorStatus(wrong), body(wrong)?.message]).toEqual([400, 'id musbat son bo‘lishi kerak']);
  });

  it('TC1: kurs boshlandi — dars ko‘rildi → progress 1/2; takror — xavfsiz; qoralama kurs darsi — 404', async () => {
    const first = await markLessonViewed('31');
    expect(first).toMatchObject({ lessonId: '31', badgeAwarded: false, progress: { lessonsTotal: 2, lessonsViewed: 1, testPassed: false, badge: null } });
    const again = await markLessonViewed('31');
    expect(again.progress.lessonsViewed).toBe(1);
    expect((await getAcademyCourse('3')).lessons.map((lesson) => lesson.viewed)).toEqual([true, false]);
    const draft = await rejected(markLessonViewed('41'));
    expect([getApiErrorStatus(draft), body(draft)?.message]).toEqual([404, 'Dars topilmadi']);
  });

  it('TC2/TC3: hamma dars ko‘rilgan, test 3/3 → o‘tdi, belgi berildi; belgilar ro‘yxatida birinchi', async () => {
    await markLessonViewed('31');
    await markLessonViewed('32');
    const result = await submitAcademyTest('3', ALL_RIGHT);
    expect(result).toMatchObject({ correct: 3, total: 3, scorePercent: 100, passPercent: 80, passed: true, badgeAwarded: true });
    expect(result.progress.badge).toMatchObject({ courseId: '3', courseTitle: 'Pul yechish va soliq', scorePercent: 100 });
    const badges = await getAcademyBadges();
    if (!badges.available) throw new Error('belgilar kutilgan');
    expect(badges.data.map((badge) => badge.courseId)).toEqual(['3', '1']);
  });

  it('TC4: test o‘tmadi (2/3 = 66.66%) → belgi yo‘q, urinish kamaydi, qayta topshirish mumkin', async () => {
    const failed = await submitAcademyTest('3', { answers: [{ questionId: '301', optionIndex: 0 }, { questionId: '302', optionIndex: 1 }, { questionId: '303', optionIndex: 2 }] });
    expect(failed).toMatchObject({ correct: 2, total: 3, scorePercent: 66.66, passed: false, badgeAwarded: false });
    expect(failed.progress).toMatchObject({ bestScorePercent: 66.66, testPassed: false, attemptsLeftToday: 4, badge: null });
    // Javobsiz savol — noto'g'ri: bitta javob 1/3 = 33.33.
    const partial = await submitAcademyTest('3', { answers: [{ questionId: '302', optionIndex: 1 }] });
    expect(partial).toMatchObject({ correct: 1, total: 3, scorePercent: 33.33, passed: false });
    expect(partial.progress.attemptsLeftToday).toBe(3);
  });

  it('test avval o‘tildi, oxirgi dars keyin — belgi «ko‘rildi» bilan beriladi', async () => {
    const passed = await submitAcademyTest('2', { answers: [{ questionId: '201', optionIndex: 1 }, { questionId: '202', optionIndex: 1 }, { questionId: '203', optionIndex: 0 }, { questionId: '204', optionIndex: 1 }] });
    expect(passed).toMatchObject({ scorePercent: 100, passed: true, badgeAwarded: false, progress: { lessonsViewed: 1, testPassed: true, badge: null } });
    const viewed = await markLessonViewed('22');
    expect(viewed).toMatchObject({ badgeAwarded: true, progress: { lessonsViewed: 2, badge: { courseId: '2', scorePercent: 100 } } });
  });

  it('kunlik chegara: tugasa 429 ACADEMY_ATTEMPTS_EXHAUSTED (server matni); 0 — cheksiz (`attemptsLeftToday: null`)', async () => {
    setMockAcademySettings({ dailyAttempts: 1 });
    const first = await submitAcademyTest('3', { answers: [] });
    expect(first.progress.attemptsLeftToday).toBe(0);
    const error = await rejected(submitAcademyTest('3', ALL_RIGHT));
    expect([getApiErrorStatus(error), getApiErrorCode(error), body(error)?.message])
      .toEqual([429, 'ACADEMY_ATTEMPTS_EXHAUSTED', 'Bugungi urinishlar tugadi (kuniga 1 ta). Ertaga qayta urinib ko‘ring']);
    setMockAcademySettings({ dailyAttempts: 0 });
    expect((await submitAcademyTest('3', ALL_RIGHT)).progress.attemptsLeftToday).toBeNull();
  });

  it('chegara sozlamasi: 60% da 2/3 (66.66%) o‘tadi va javobda o‘sha chegara', async () => {
    setMockAcademySettings({ passPercent: 60 });
    const result = await submitAcademyTest('3', { answers: [{ questionId: '301', optionIndex: 0 }, { questionId: '302', optionIndex: 1 }] });
    expect(result).toMatchObject({ scorePercent: 66.66, passPercent: 60, passed: true, badgeAwarded: false });
  });

  it('validatsiya backenddagidek: class-validator xabarlari, ortiqcha maydon, begona/takror savol, variant', async () => {
    const noBody = body(await rejected(httpClient.post(`/affiliate/academy/courses/${COURSE_3}/attempts`, {})));
    expect(noBody?.message).toEqual(['answers must contain no more than 50 elements', 'answers must be an array']);
    expect(noBody?.details).toEqual([{ field: 'answers', error: 'answers must contain no more than 50 elements' }, { field: 'answers', error: 'answers must be an array' }]);
    const nested = body(await rejected(httpClient.post(`/affiliate/academy/courses/${COURSE_3}/attempts`, { answers: [{ questionId: 'x', optionIndex: 9 }] })));
    expect(nested?.message).toEqual(['answers.0.questionId must match /^[1-9]\\d{0,18}$/ regular expression', 'answers.0.optionIndex must not be greater than 5']);
    expect(nested?.details).toEqual([
      { field: '', error: 'answers.0.questionId must match /^[1-9]\\d{0,18}$/ regular expression' },
      { field: '', error: 'answers.0.optionIndex must not be greater than 5' },
    ]);
    expect(body(await rejected(httpClient.post(`/affiliate/academy/courses/${COURSE_3}/attempts`, { answers: [], foo: 1 })))?.details).toEqual([{ field: 'foo', error: 'property foo should not exist' }]);
    const foreign = await rejected(submitAcademyTest('3', { answers: [{ questionId: '101', optionIndex: 0 }] }));
    expect([getApiErrorStatus(foreign), body(foreign)?.message]).toEqual([400, 'Savol bu kursga tegishli emas: 101']);
    const twice = await rejected(submitAcademyTest('3', { answers: [{ questionId: '301', optionIndex: 0 }, { questionId: '301', optionIndex: 1 }] }));
    expect(body(twice)?.message).toBe('Bir savolga bitta javob: 301');
    const option = await rejected(submitAcademyTest('3', { answers: [{ questionId: '301', optionIndex: 4 }] }));
    expect(body(option)?.message).toBe('Variant noto‘g‘ri (savol 301)');
    // Validatsiya xatosi urinishni sarflamaydi.
    expect((await getAcademyCourse('3')).progress.attemptsLeftToday).toBe(5);
    const draft = await rejected(submitAcademyTest('4', { answers: [] }));
    expect([getApiErrorStatus(draft), body(draft)?.message]).toEqual([404, 'Kurs topilmadi']);
  });

  it('rollar: operator, nazoratchi, admin — 403; tokensiz — 401', async () => {
    for (const role of ['OPERATOR_LEAD', 'SUPERVISOR', 'ADMIN'] as const) {
      as(role);
      const error = await rejected(getAcademyCourses());
      expect([getApiErrorStatus(error), body(error)?.message]).toEqual([403, 'Bu amal uchun ruxsat yetarli emas']);
      expect(getApiErrorStatus(await rejected(markLessonViewed('31')))).toBe(403);
    }
    as(null);
    expect(getApiErrorStatus(await rejected(getAcademyBadges()))).toBe(401);
  });

  it('eski backend (404 «Cannot GET»): ro‘yxat va belgilar `available: false`; kurs 404 — xato', async () => {
    document.cookie = 'mockAcademy=missing; path=/';
    expect(await getAcademyCourses()).toEqual({ available: false });
    expect(await getAcademyBadges()).toEqual({ available: false });
    expect(getApiErrorStatus(await rejected(getAcademyCourse('1')))).toBe(404);
  });
});
