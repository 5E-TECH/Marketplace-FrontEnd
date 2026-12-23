import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto, readDtoList } from '../../../shared/api/readDto';
import { isRouteMissing } from '../../callEvaluation/api/evaluationApi';
import { withProgress } from '../lib/academyRules';
import type {
  AcademyAttemptResult,
  AcademyBadge,
  AcademyCourse,
  AcademyCourseSummary,
  AcademyLessonViewed,
  AcademyMaybe,
  AcademyProgress,
  SubmitAcademyTestBody,
} from '../model/academyTypes';

/**
 * Sotuvchi akademiyasi (FE-60) — backend BE-85 (`affiliate-academy.controller.ts`), faqat AFFILIATE: sotuvchi tokendan.
 * Ro'yxat va belgilar: yo'l yo'q (eski backend, 404 «Cannot GET») — `{ available: false }`, ekran soxta kurs
 * ko'rsatmaydi. Kurs: 404 «Kurs topilmadi» — kurs yopilgan yoki o'chirilgan.
 */
async function optional<T>(load: () => Promise<T>): Promise<AcademyMaybe<T>> {
  try {
    return { available: true, data: await load() };
  } catch (error) {
    if (isRouteMissing(error)) return { available: false };
    throw error;
  }
}

const PROGRESS_KEYS = ['lessonsTotal', 'lessonsViewed', 'bestScorePercent', 'testPassed', 'passPercent', 'attemptsLeftToday', 'badge'] as const;

function readProgress(value: unknown): AcademyProgress {
  return readDto<AcademyProgress>(value, [...PROGRESS_KEYS]);
}

/** `GET /affiliate/academy/courses` — e’lon qilingan kurslar, har biri o'z progressi bilan. */
export function getAcademyCourses(signal?: AbortSignal): Promise<AcademyMaybe<AcademyCourseSummary[]>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/affiliate/academy/courses', { signal });
    const courses = readDtoList<AcademyCourseSummary>(data, ['id', 'title', 'description', 'questionCount', 'progress']);
    courses.forEach((course) => readProgress(course.progress));
    return courses;
  });
}

/** `GET /affiliate/academy/courses/{id}` — darslar (video, ko'rilganmi) va test savollari (to'g'ri javobsiz). */
export async function getAcademyCourse(courseId: string, signal?: AbortSignal): Promise<AcademyCourse> {
  const { data } = await httpClient.get<unknown>(`/affiliate/academy/courses/${encodeURIComponent(courseId)}`, { signal });
  const course = readDto<AcademyCourse>(data, ['id', 'title', 'description', 'questionCount', 'progress', 'lessons', 'questions']);
  readProgress(course.progress);
  readDtoList(course.lessons, ['id', 'title', 'videoUrl', 'viewed']);
  readDtoList(course.questions, ['id', 'text', 'options']);
  return course;
}

/** `GET /affiliate/academy/badges` — belgilarim (kurs yopilgan bo'lsa ham saqlanadi), yangisi birinchi. */
export function getAcademyBadges(signal?: AbortSignal): Promise<AcademyMaybe<AcademyBadge[]>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/affiliate/academy/badges', { signal });
    return readDtoList<AcademyBadge>(data, ['courseId', 'courseTitle', 'scorePercent', 'awardedAt']);
  });
}

/** `POST /affiliate/academy/lessons/{lessonId}/viewed` — video oxirigacha ko'rildi; takrorlansa ham xavfsiz. */
export async function markLessonViewed(lessonId: string): Promise<AcademyLessonViewed> {
  const { data } = await httpClient.post<unknown>(`/affiliate/academy/lessons/${encodeURIComponent(lessonId)}/viewed`);
  const result = readDto<AcademyLessonViewed>(data, ['lessonId', 'badgeAwarded', 'progress']);
  readProgress(result.progress);
  return result;
}

/** `POST /affiliate/academy/courses/{id}/attempts` — javoblar serverda tekshiriladi; 429 — bugungi urinishlar tugadi. */
export async function submitAcademyTest(courseId: string, body: SubmitAcademyTestBody): Promise<AcademyAttemptResult> {
  const { data } = await httpClient.post<unknown>(`/affiliate/academy/courses/${encodeURIComponent(courseId)}/attempts`, body);
  const result = readDto<AcademyAttemptResult>(data, ['attemptId', 'correct', 'total', 'scorePercent', 'passPercent', 'passed', 'badgeAwarded', 'progress']);
  readProgress(result.progress);
  return result;
}

export const academyKeys = {
  all: ['affiliate', 'academy'] as const,
  courses: ['affiliate', 'academy', 'courses'] as const,
  course: (courseId: string) => ['affiliate', 'academy', 'course', courseId] as const,
  badges: ['affiliate', 'academy', 'badges'] as const,
};

export function useAcademyCoursesQuery() {
  return useQuery({ queryKey: academyKeys.courses, queryFn: ({ signal }) => getAcademyCourses(signal), staleTime: 30_000, retry: 1 });
}

export function useAcademyCourseQuery(courseId: string) {
  return useQuery({ queryKey: academyKeys.course(courseId), queryFn: ({ signal }) => getAcademyCourse(courseId, signal), staleTime: 30_000, retry: 1 });
}

/** Profil va akademiya: belgilar ro'yxati. */
export function useAcademyBadgesQuery() {
  return useQuery({ queryKey: academyKeys.badges, queryFn: ({ signal }) => getAcademyBadges(signal), staleTime: 60_000, retry: 1 });
}

/**
 * Javobdagi `progress` keshdagi kursga darhol yoziladi (ro'yxat va belgilar orqada yangilanadi): sahifa almashmaydi,
 * natija ekrani yo'qolmaydi. Invalidatsiyalar kutilmaydi.
 */
function useAfterProgress(courseId: string) {
  const client = useQueryClient();
  return (progress: AcademyProgress, badgeAwarded: boolean, viewedLessonId?: string) => {
    client.setQueryData<AcademyCourse>(academyKeys.course(courseId), (course) => (course ? withProgress(course, progress, viewedLessonId) : course));
    void client.invalidateQueries({ queryKey: academyKeys.courses });
    if (badgeAwarded || progress.badge) void client.invalidateQueries({ queryKey: academyKeys.badges });
  };
}

export function useLessonViewedMutation(courseId: string) {
  const after = useAfterProgress(courseId);
  return useMutation({
    mutationFn: (lessonId: string) => markLessonViewed(lessonId),
    onSuccess: (result) => after(result.progress, result.badgeAwarded, result.lessonId),
  });
}

export function useSubmitTestMutation(courseId: string) {
  const after = useAfterProgress(courseId);
  return useMutation({
    mutationFn: (body: SubmitAcademyTestBody) => submitAcademyTest(courseId, body),
    onSuccess: (result) => after(result.progress, result.badgeAwarded),
  });
}
