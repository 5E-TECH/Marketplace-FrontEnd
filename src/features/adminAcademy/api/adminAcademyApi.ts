import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiErrorStatus } from '../../../shared/api/apiError';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto, readDtoList } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { isRouteMissing } from '../../callEvaluation/api/evaluationApi';
import { academyKeys } from '../../sellerAcademy/api/academyApi';
import type { AcademyMaybe } from '../../sellerAcademy/model/academyTypes';
import type {
  AcademyDeleted,
  AcademyVideoUploadBody,
  AcademyVideoUploadPolicy,
  AdminAcademyCourse,
  AdminAcademyCourseSummary,
  AdminAcademyLesson,
  AdminAcademyQuestion,
  CreateAcademyCourseBody,
  CreateAcademyLessonBody,
  CreateAcademyQuestionBody,
  SetAcademyCourseStatusBody,
  UpdateAcademyCourseBody,
  UpdateAcademyLessonBody,
  UpdateAcademyQuestionBody,
} from '../model/adminAcademyTypes';

/**
 * Admin akademiyasi (FE-61) — backend BE-85 `admin-academy.controller.ts` (ADMIN, SUPERADMIN; boshqaga 403).
 * Ro'yxat: yo'l yo'q (eski backend, 404 «Cannot GET») — `{ available: false }`, ekran soxta kurs ko'rsatmaydi.
 * Video (BE-08): `…/lessons/upload` — imzolangan POST policy, fayl XHR bilan to'g'ridan-to'g'ri omborga (foiz,
 * bekor qilish), keyin `…/lessons` — server faylni tekshirib darsni yozadi. Fayl xizmati javob bermasa backend
 * 10 s dan keyin 504 beradi — shu so'rovlar (va videoni o'chiradigan DELETE lar) 15 s kutiladi, aks holda halol
 * server xabari o'rniga «javob bermadi» chiqar edi.
 */

const SUMMARY_KEYS = ['id', 'title', 'description', 'status', 'position', 'lessonCount', 'questionCount', 'badgeCount', 'publishedAt', 'updatedAt'] as const;
const COURSE_KEYS = [...SUMMARY_KEYS, 'lessons', 'questions'] as const;
const LESSON_KEYS = ['id', 'title', 'description', 'videoUrl', 'mimeType', 'size', 'durationSec', 'position'] as const;
const QUESTION_KEYS = ['id', 'text', 'options', 'correctIndex', 'position'] as const;

function readCourse(value: unknown): AdminAcademyCourse {
  const course = readDto<AdminAcademyCourse>(value, [...COURSE_KEYS]);
  readDtoList<AdminAcademyLesson>(course.lessons, [...LESSON_KEYS]);
  readDtoList<AdminAcademyQuestion>(course.questions, [...QUESTION_KEYS]);
  return course;
}

/** `GET /admin/academy/courses` — qoralama va e’lon qilingan kurslar (tartib bo'yicha). */
export async function getAdminAcademyCourses(signal?: AbortSignal): Promise<AcademyMaybe<AdminAcademyCourseSummary[]>> {
  try {
    const { data } = await httpClient.get<unknown>('/admin/academy/courses', { signal });
    return { available: true, data: readDtoList<AdminAcademyCourseSummary>(data, [...SUMMARY_KEYS]) };
  } catch (error) {
    if (isRouteMissing(error)) return { available: false };
    throw error;
  }
}

/** `GET /admin/academy/courses/{id}` — kurs, darslar va savollar (to'g'ri javob bilan). */
export async function getAdminAcademyCourse(courseId: string, signal?: AbortSignal): Promise<AdminAcademyCourse> {
  const { data } = await httpClient.get<unknown>(`/admin/academy/courses/${encodeURIComponent(courseId)}`, { signal });
  return readCourse(data);
}

export async function createAcademyCourse(body: CreateAcademyCourseBody): Promise<AdminAcademyCourse> {
  const { data } = await httpClient.post<unknown>('/admin/academy/courses', body);
  return readCourse(data);
}

export async function updateAcademyCourse(courseId: string, body: UpdateAcademyCourseBody): Promise<AdminAcademyCourse> {
  const { data } = await httpClient.patch<unknown>(`/admin/academy/courses/${encodeURIComponent(courseId)}`, body);
  return readCourse(data);
}

/** E’lon (`PUBLISHED`) yoki qoralama (`DRAFT`); 409 `ACADEMY_COURSE_INCOMPLETE` — dars yoki savol yo'q. */
export async function setAcademyCourseStatus(courseId: string, body: SetAcademyCourseStatusBody): Promise<AdminAcademyCourse> {
  const { data } = await httpClient.put<unknown>(`/admin/academy/courses/${encodeURIComponent(courseId)}/status`, body);
  return readCourse(data);
}

/** Kurs, darslar va savollar yashiriladi, videolar o'chiriladi; belgilar saqlanadi. */
export async function deleteAcademyCourse(courseId: string): Promise<AcademyDeleted> {
  const { data } = await httpClient.delete<unknown>(`/admin/academy/courses/${encodeURIComponent(courseId)}`, { timeout: REQUEST_TIMEOUT.action });
  return readDto<AcademyDeleted>(data, ['id']);
}

/** `POST …/lessons/upload` — imzolangan POST policy (15 daqiqa); tur yoki hajm mos emas — 400 server matni. */
export async function requestAcademyVideoUpload(courseId: string, body: AcademyVideoUploadBody, signal?: AbortSignal): Promise<AcademyVideoUploadPolicy> {
  const { data } = await httpClient.post<unknown>(`/admin/academy/courses/${encodeURIComponent(courseId)}/lessons/upload`, body, { signal, timeout: REQUEST_TIMEOUT.action });
  return readDto<AcademyVideoUploadPolicy>(data, ['url', 'fields', 'objectKey', 'expiresAt', 'maxSize']);
}

/** Ombor (MinIO) faylni qabul qilmadi yoki aloqa uzildi — HTTP holati (bo'lsa) bilan. */
export class AcademyStorageError extends Error {
  readonly status: number | null;
  constructor(status: number | null) {
    super(status ? `storage ${status}` : 'storage connection');
    this.name = 'AcademyStorageError';
    this.status = status;
  }
}

/**
 * Faylni imzolangan POST bilan omborga yuklaydi: avval `fields` (o'zgartirmasdan), oxirida `file` (BE-08).
 * XHR — yuklanish foizi uchun (500 MB gacha video); `signal` — «To'xtatish».
 */
export function uploadAcademyVideoFile(policy: AcademyVideoUploadPolicy, file: File, onProgress: (percent: number) => void, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('aborted', 'AbortError'));
      return;
    }
    const form = new FormData();
    Object.entries(policy.fields).forEach(([key, value]) => form.append(key, value));
    form.append('file', file);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', policy.url);
    // 100% — faqat ombor javob bergach (fayl yuborib bo'lingach ham ombor uni hali saqlayotgan bo'ladi).
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.min(99, Math.round((event.loaded * 100) / event.total)));
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new AcademyStorageError(xhr.status)));
    xhr.onerror = () => reject(new AcademyStorageError(null));
    xhr.onabort = () => reject(new DOMException('aborted', 'AbortError'));
    signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.send(form);
  });
}

/** Yuklangan video bilan dars; takroriy tasdiq o'sha darsni qaytaradi. Video mos kelmasa — 400 (server faylni o'chiradi). */
export async function createAcademyLesson(courseId: string, body: CreateAcademyLessonBody): Promise<AdminAcademyLesson> {
  const { data } = await httpClient.post<unknown>(`/admin/academy/courses/${encodeURIComponent(courseId)}/lessons`, body, { timeout: REQUEST_TIMEOUT.action });
  return readDto<AdminAcademyLesson>(data, [...LESSON_KEYS]);
}

export async function updateAcademyLesson(lessonId: string, body: UpdateAcademyLessonBody): Promise<AdminAcademyLesson> {
  const { data } = await httpClient.patch<unknown>(`/admin/academy/lessons/${encodeURIComponent(lessonId)}`, body);
  return readDto<AdminAcademyLesson>(data, [...LESSON_KEYS]);
}

/** Dars va videosi; e’lon qilingan kursning oxirgi darsi — 409. */
export async function deleteAcademyLesson(lessonId: string): Promise<AcademyDeleted> {
  const { data } = await httpClient.delete<unknown>(`/admin/academy/lessons/${encodeURIComponent(lessonId)}`, { timeout: REQUEST_TIMEOUT.action });
  return readDto<AcademyDeleted>(data, ['id']);
}

export async function createAcademyQuestion(courseId: string, body: CreateAcademyQuestionBody): Promise<AdminAcademyQuestion> {
  const { data } = await httpClient.post<unknown>(`/admin/academy/courses/${encodeURIComponent(courseId)}/questions`, body);
  return readDto<AdminAcademyQuestion>(data, [...QUESTION_KEYS]);
}

export async function updateAcademyQuestion(questionId: string, body: UpdateAcademyQuestionBody): Promise<AdminAcademyQuestion> {
  const { data } = await httpClient.patch<unknown>(`/admin/academy/questions/${encodeURIComponent(questionId)}`, body);
  return readDto<AdminAcademyQuestion>(data, [...QUESTION_KEYS]);
}

/** E’lon qilingan kursning oxirgi savoli — 409. */
export async function deleteAcademyQuestion(questionId: string): Promise<AcademyDeleted> {
  const { data } = await httpClient.delete<unknown>(`/admin/academy/questions/${encodeURIComponent(questionId)}`);
  return readDto<AcademyDeleted>(data, ['id']);
}

export const adminAcademyKeys = {
  all: ['admin', 'academy'] as const,
  courses: ['admin', 'academy', 'courses'] as const,
  course: (courseId: string) => ['admin', 'academy', 'course', courseId] as const,
};

export function useAdminAcademyCoursesQuery() {
  return useQuery({ queryKey: adminAcademyKeys.courses, queryFn: ({ signal }) => getAdminAcademyCourses(signal), staleTime: 15_000, retry: 1 });
}

export function useAdminAcademyCourseQuery(courseId: string) {
  return useQuery({
    queryKey: adminAcademyKeys.course(courseId),
    queryFn: ({ signal }) => getAdminAcademyCourse(courseId, signal),
    staleTime: 15_000,
    // 404 (o'chirilgan), 400 (noto'g'ri ID) va 403 — qayta urinilmaydi.
    retry: (count, error) => count < 1 && ![400, 403, 404].includes(getApiErrorStatus(error) ?? 0),
  });
}

/**
 * O'zgarishdan keyin: javobdagi kurs keshga darhol yoziladi (bo'lsa), ro'yxat va kurs orqada yangilanadi, sotuvchi
 * akademiyasi keshi ham eskiradi (bir brauzerda ikki rol bo'lmaydi, lekin kesh halol qoladi). Invalidatsiyalar kutilmaydi.
 */
function useAfterChange() {
  const client = useQueryClient();
  return (courseId: string, course?: AdminAcademyCourse) => {
    if (course) client.setQueryData(adminAcademyKeys.course(courseId), course);
    else void client.invalidateQueries({ queryKey: adminAcademyKeys.course(courseId) });
    void client.invalidateQueries({ queryKey: adminAcademyKeys.courses });
    void client.invalidateQueries({ queryKey: academyKeys.all });
  };
}

export function useCreateCourseMutation() {
  const after = useAfterChange();
  return useMutation({ mutationFn: createAcademyCourse, onSuccess: (course) => after(course.id, course) });
}

export function useUpdateCourseMutation(courseId: string) {
  const after = useAfterChange();
  return useMutation({ mutationFn: (body: UpdateAcademyCourseBody) => updateAcademyCourse(courseId, body), onSuccess: (course) => after(courseId, course) });
}

export function useSetCourseStatusMutation(courseId: string) {
  const after = useAfterChange();
  return useMutation({
    mutationFn: (body: SetAcademyCourseStatusBody) => setAcademyCourseStatus(courseId, body),
    onSuccess: (course) => after(courseId, course),
    // 409 (dars yoki savol boshqa oynada o'chirilgan) — kurs qayta o'qiladi.
    onError: () => after(courseId),
  });
}

export function useDeleteCourseMutation(courseId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => deleteAcademyCourse(courseId),
    onSuccess: () => {
      client.removeQueries({ queryKey: adminAcademyKeys.course(courseId) });
      void client.invalidateQueries({ queryKey: adminAcademyKeys.courses });
      void client.invalidateQueries({ queryKey: academyKeys.all });
    },
  });
}

export function useCreateLessonMutation(courseId: string) {
  const after = useAfterChange();
  return useMutation({ mutationFn: (body: CreateAcademyLessonBody) => createAcademyLesson(courseId, body), onSuccess: () => after(courseId) });
}

export function useUpdateLessonMutation(courseId: string) {
  const after = useAfterChange();
  return useMutation({ mutationFn: ({ lessonId, body }: { lessonId: string; body: UpdateAcademyLessonBody }) => updateAcademyLesson(lessonId, body), onSuccess: () => after(courseId) });
}

export function useDeleteLessonMutation(courseId: string) {
  const after = useAfterChange();
  return useMutation({ mutationFn: (lessonId: string) => deleteAcademyLesson(lessonId), onSuccess: () => after(courseId), onError: () => after(courseId) });
}

export function useCreateQuestionMutation(courseId: string) {
  const after = useAfterChange();
  return useMutation({ mutationFn: (body: CreateAcademyQuestionBody) => createAcademyQuestion(courseId, body), onSuccess: () => after(courseId) });
}

export function useUpdateQuestionMutation(courseId: string) {
  const after = useAfterChange();
  return useMutation({ mutationFn: ({ questionId, body }: { questionId: string; body: UpdateAcademyQuestionBody }) => updateAcademyQuestion(questionId, body), onSuccess: () => after(courseId) });
}

export function useDeleteQuestionMutation(courseId: string) {
  const after = useAfterChange();
  return useMutation({ mutationFn: (questionId: string) => deleteAcademyQuestion(questionId), onSuccess: () => after(courseId), onError: () => after(courseId) });
}
