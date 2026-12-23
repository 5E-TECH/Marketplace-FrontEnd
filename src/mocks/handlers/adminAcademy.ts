import { delay, http, HttpResponse, type HttpHandler } from 'msw';
import type {
  AcademyVideoUploadPolicy,
  AdminAcademyCourse,
  AdminAcademyCourseSummary,
  AdminAcademyLesson,
  AdminAcademyQuestion,
} from '../../features/adminAcademy/model/adminAcademyTypes';
import type { MockAccount } from '../fixtures/users';
import { mockNow } from '../mockClock';
import { API, fail, ok } from '../utils';
import { currentMockUser } from './auth';
import { mockAcademyState, type MockCourse, type MockLesson, type MockQuestion } from './sellerAcademy';

/**
 * Admin akademiyasi (FE-61) — backend BE-85 nusxasi (`admin-academy.controller.ts`, `academy.dto.ts`,
 * `identity-service/academy/academy.service.ts`, `file-service/creative-file.service.ts`, dev 22a9115). Holat —
 * sotuvchi akademiyasi bilan bitta (`sellerAcademy.ts`): admin e’lon qilgan kurs sotuvchida darhol chiqadi.
 * Tartib backenddagidek: rol (ADMIN, SUPERADMIN; boshqaga 403, tokensiz 401) → yo'l ID si (`ParseLeadIdPipe`) →
 * tana (ValidationPipe: whitelist + forbidNonWhitelisted, class-validator xabarlari — dekoratorlar teskari tartibda)
 * → servis qoidalari (404, 409 `ACADEMY_COURSE_INCOMPLETE`, 50 tadan chegaralar, to'g'ri javob indeksi).
 *
 * Video (BE-08): `…/lessons/upload` — avval kurs (404), keyin tur (mp4, webm) va hajm (500 MB) — 400 server matni;
 * javob — imzolangan POST policy (`/api/v1/__mock-storage/academy` — ombor o'rnida). `…/lessons` — fayl yuklanganmi,
 * shu kursnikimi, keyin dars (takroriy tasdiq — o'sha dars).
 * Cookie `mockAcademy` (`missing` | `error` | `slow` | `empty`) sotuvchi tomoni bilan bir xil. Cookie `mockAcademyUpload`:
 * `down` — fayl xizmati javob bermaydi (lokal backend kabi 504 «Mikroservis belgilangan vaqtda javob bermadi»),
 * `storage` — ombor faylni qabul qilmaydi (403), `hang` — ombor javob bermaydi (yuklash «osilib» turadi),
 * `verify` — tekshiruv rad etadi (400 «Video qabul qilinmadi …»), `unavailable` — ombor ishlamaydi (503).
 */
const BASE = `${API}/admin/academy`;
const STORAGE = '/api/v1/__mock-storage/academy';
const ID = /^[1-9]\d{0,18}$/;
const ADMIN_ROLES = ['ADMIN', 'SUPERADMIN'];
const UPLOAD_KEY = /^academy-uploads\/(\d{1,19})\/([0-9a-f-]{36}\.(?:mp4|webm))$/;
const VIDEO_TYPES = ['video/mp4', 'video/webm'];
const VIDEO_MAX_MB = 500;
const MB = 1024 * 1024;
const MAX_LESSONS = 50;
const MAX_QUESTIONS = 50;
const TIMEOUT_MESSAGE = 'Mikroservis belgilangan vaqtda javob bermadi';
const MEDIA = 'https://media.elchi.test/marketplace-media';

type Cookies = Record<string, string>;
type Body = Record<string, unknown>;

interface MockUpload {
  courseId: string;
  contentType: string;
  size: number;
  uploaded: boolean;
  /** Tekshirilib `academy/` ga ko'chirilgan — takroriy tasdiq o'sha faylni beradi. */
  promoted: boolean;
}

const uploads = new Map<string, MockUpload>();

export function resetMockAdminAcademy(): void {
  uploads.clear();
}

/** Test uchun: mock holatdagi kurs (o'chirilgan ham), darslar va savollar. */
export function mockAdminAcademyCourse(courseId: string): { course: MockCourse | null; lessons: MockLesson[]; questions: MockQuestion[] } {
  const state = mockAcademyState();
  return {
    course: state.courses.find((item) => item.id === courseId) ?? null,
    lessons: state.lessons.filter((item) => item.courseId === courseId),
    questions: state.questions.filter((item) => item.courseId === courseId),
  };
}

/** Test uchun: boshqa oynadagi admin darsni yoki savolni o'chirdi (yumshoq). */
export function removeMockAcademyItem(kind: 'lesson' | 'question', id: string): void {
  const state = mockAcademyState();
  const list: Array<MockLesson | MockQuestion> = kind === 'lesson' ? state.lessons : state.questions;
  const item = list.find((entry) => entry.id === id);
  if (item) item.deleted = true;
}

function guard(request: Request, cookies: Cookies): { denied: Response; user: null } | { denied: null; user: MockAccount } {
  const user = currentMockUser(request, cookies);
  if (!user) return { denied: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan'), user: null };
  if (!ADMIN_ROLES.includes(user.role)) return { denied: fail(403, 'FORBIDDEN', 'Bu amal uchun ruxsat yetarli emas'), user: null };
  return { denied: null, user };
}

async function scenario(cookies: Cookies, method: string, path: string): Promise<Response | null> {
  const value = cookies.mockAcademy;
  if (value === 'slow') await delay('infinite');
  if (value === 'missing') return fail(404, 'NOT_FOUND', `Cannot ${method} /api/v1/admin/academy/${path}`);
  if (value === 'error') return fail(500, 'INTERNAL_ERROR', 'Ichki xato');
  return null;
}

/** `ParseLeadIdPipe`. */
const badId = (value: string) => (ID.test(value) ? null : fail(400, 'VALIDATION_ERROR', 'id musbat son bo‘lishi kerak'));

/** AllExceptionsFilter `validationField`: «property X …» → X; boshidagi nom («each value in …» → each). */
const fieldOf = (message: string) => message.match(/^property\s+(\S+)\s+/)?.[1] ?? message.match(/^([A-Za-z_$][\w$]*)\s+/)?.[1] ?? '';

const invalid = (messages: string[]) => fail(400, 'VALIDATION_ERROR', messages, undefined, {
  details: messages.map((message) => ({ field: fieldOf(message), error: message })),
});

const trimmed = (value: unknown) => (typeof value === 'string' ? value.trim() : value);
const isInt = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value);

// ───────────── class-validator qoidalari (dekorator teskari tartibda) ─────────────

type Rule = (name: string, value: unknown) => string[];

/** `@IsString() @IsNotEmpty() @MaxLength(n)` (+ `@Transform(trim)`). */
const requiredText = (max: number): Rule => (name, value) => [
  ...(typeof value === 'string' && value.length <= max ? [] : [`${name} must be shorter than or equal to ${max} characters`]),
  ...(value === '' || value === null || value === undefined ? [`${name} should not be empty`] : []),
  ...(typeof value === 'string' ? [] : [`${name} must be a string`]),
];

/** `@IsString() @MaxLength(n)`. */
const text = (max: number): Rule => (name, value) => [
  ...(typeof value === 'string' && value.length <= max ? [] : [`${name} must be shorter than or equal to ${max} characters`]),
  ...(typeof value === 'string' ? [] : [`${name} must be a string`]),
];

/** `@IsInt() @Min(min) @Max(max)`. */
const int = (min: number, max: number): Rule => (name, value) => [
  ...(typeof value === 'number' && value <= max ? [] : [`${name} must not be greater than ${max}`]),
  ...(typeof value === 'number' && value >= min ? [] : [`${name} must not be less than ${min}`]),
  ...(isInt(value) ? [] : [`${name} must be an integer number`]),
];

/** `@IsOptional()` — null va undefined tekshirilmaydi. */
const optional = (rule: Rule): Rule => (name, value) => (value === null || value === undefined ? [] : rule(name, value));

/** `@IsArray() @ArrayMinSize(2) @ArrayMaxSize(6) @IsString({each}) @IsNotEmpty({each}) @MaxLength(300, {each})`. */
const options: Rule = (name, value) => {
  const items = Array.isArray(value) ? value : [value];
  const each = (check: (item: unknown) => boolean) => items.every(check);
  return [
    ...(each((item) => typeof item === 'string' && item.length <= 300) ? [] : [`each value in ${name} must be shorter than or equal to 300 characters`]),
    ...(each((item) => item !== '' && item !== null && item !== undefined) ? [] : [`each value in ${name} should not be empty`]),
    ...(each((item) => typeof item === 'string') ? [] : [`each value in ${name} must be a string`]),
    ...(Array.isArray(value) && value.length <= 6 ? [] : [`${name} must contain no more than 6 elements`]),
    ...(Array.isArray(value) && value.length >= 2 ? [] : [`${name} must contain at least 2 elements`]),
    ...(Array.isArray(value) ? [] : [`${name} must be an array`]),
  ];
};

const status: Rule = (name, value) => (value === 'DRAFT' || value === 'PUBLISHED' ? [] : [`${name} must be one of the following values: DRAFT, PUBLISHED`]);
const objectKey: Rule = (name, value) => [
  ...(typeof value === 'string' && UPLOAD_KEY.test(value) ? [] : ['objectKey noto‘g‘ri']),
  ...(typeof value === 'string' ? [] : [`${name} must be a string`]),
];

/** DTO: maydon → qoida; `trim` — `@Transform(trim)` bor maydonlar. Ortiqcha maydon — «property X should not exist». */
function validate(body: unknown, schema: Record<string, Rule>, trim: readonly string[]): { body: Body; errors: string[] } {
  const record: Body = typeof body === 'object' && body !== null && !Array.isArray(body) ? { ...(body as Body) } : {};
  for (const key of trim) if (key in record) record[key] = trimmed(record[key]);
  if (Array.isArray(record.options)) record.options = record.options.map(trimmed);
  const errors = Object.keys(record).filter((key) => !(key in schema)).map((key) => `property ${key} should not exist`);
  for (const [key, rule] of Object.entries(schema)) errors.push(...rule(key, record[key]));
  return { body: record, errors };
}

const COURSE_CREATE = { title: requiredText(200), description: optional(text(5000)), position: optional(int(0, 10000)) };
const COURSE_UPDATE = { title: optional(requiredText(200)), description: optional(text(5000)), position: optional(int(0, 10000)) };
const UPLOAD = { contentType: text(100), size: int(1, 4 * 1024 * 1024 * 1024) };
const LESSON_CREATE = { title: requiredText(200), description: optional(text(5000)), objectKey, durationSec: optional(int(1, 86400)), position: optional(int(0, 10000)) };
const LESSON_UPDATE = { title: optional(requiredText(200)), description: optional(text(5000)), durationSec: optional(int(1, 86400)), position: optional(int(0, 10000)) };
const QUESTION_CREATE = { text: requiredText(1000), options, correctIndex: int(0, 5), position: optional(int(0, 10000)) };
const QUESTION_UPDATE = { text: optional(requiredText(1000)), options: optional(options), correctIndex: optional(int(0, 5)), position: optional(int(0, 10000)) };

async function readBody(request: Request): Promise<unknown> {
  return request.json().catch(() => ({}));
}

// ───────────── holat ─────────────

const now = () => new Date(mockNow()).toISOString();
const nextId = () => {
  const state = mockAcademyState();
  state.nextId += 1;
  return String(state.nextId);
};
const liveCourse = (id: string) => mockAcademyState().courses.find((item) => item.id === id && !item.deleted) ?? null;
const lessonsOf = (courseId: string) => mockAcademyState().lessons.filter((item) => item.courseId === courseId && !item.deleted)
  .sort((a, b) => a.position - b.position || Number(a.id) - Number(b.id));
const questionsOf = (courseId: string) => mockAcademyState().questions.filter((item) => item.courseId === courseId && !item.deleted)
  .sort((a, b) => a.position - b.position || Number(a.id) - Number(b.id));
const touch = (course: MockCourse) => { course.updatedAt = now(); };

function summaryOf(course: MockCourse): AdminAcademyCourseSummary {
  return {
    id: course.id, title: course.title, description: course.description, status: course.status, position: course.position,
    lessonCount: lessonsOf(course.id).length, questionCount: questionsOf(course.id).length,
    badgeCount: mockAcademyState().badges.filter((badge) => badge.courseId === course.id).length,
    publishedAt: course.publishedAt, updatedAt: course.updatedAt,
  };
}

const lessonView = (item: MockLesson): AdminAcademyLesson => ({
  id: item.id, title: item.title, description: item.description, videoUrl: item.videoUrl, mimeType: item.mimeType, size: item.size,
  durationSec: item.durationSec, position: item.position,
});

const questionView = (item: MockQuestion): AdminAcademyQuestion => ({
  id: item.id, text: item.text, options: [...item.options], correctIndex: item.correctIndex, position: item.position,
});

function courseView(course: MockCourse): AdminAcademyCourse {
  return { ...summaryOf(course), lessons: lessonsOf(course.id).map(lessonView), questions: questionsOf(course.id).map(questionView) };
}

/** E’lon qilingan kursning oxirgi darsi yoki savoli o'chirilmaydi. */
function lastProtected(course: MockCourse, count: number, noun: 'dars' | 'savol'): Response | null {
  if (course.status !== 'PUBLISHED' || count > 1) return null;
  return fail(409, 'ACADEMY_COURSE_INCOMPLETE', `E’lon qilingan kursning oxirgi ${noun}i o‘chirilmaydi — avval kursni qoralamaga o‘tkazing`);
}

const notFound = (what: 'Kurs' | 'Dars' | 'Savol') => fail(404, 'NOT_FOUND', `${what} topilmadi`);

export const adminAcademyHandlers: HttpHandler[] = [
  http.get(`${BASE}/courses`, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const failure = await scenario(cookies, 'GET', 'courses');
    if (failure) return failure;
    if (cookies.mockAcademy === 'empty') return ok([]);
    const courses = mockAcademyState().courses.filter((course) => !course.deleted)
      .sort((a, b) => a.position - b.position || Number(a.id) - Number(b.id));
    return ok(courses.map(summaryOf));
  }),

  http.post(`${BASE}/courses`, async ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const failure = await scenario(cookies, 'POST', 'courses');
    if (failure) return failure;
    const { body, errors } = validate(await readBody(request), COURSE_CREATE, ['title', 'description']);
    if (errors.length) return invalid(errors);
    const course: MockCourse = {
      id: nextId(), title: String(body.title), description: typeof body.description === 'string' ? body.description : '', status: 'DRAFT',
      position: isInt(body.position) ? body.position : 0, deleted: false, publishedAt: null, updatedAt: now(),
    };
    mockAcademyState().courses.push(course);
    return ok(courseView(course), 201);
  }),

  http.get(`${BASE}/courses/:id`, async ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const id = String(params.id);
    const failure = await scenario(cookies, 'GET', `courses/${id}`);
    if (failure) return failure;
    const wrong = badId(id);
    if (wrong) return wrong;
    const course = liveCourse(id);
    return course ? ok(courseView(course)) : notFound('Kurs');
  }),

  http.patch(`${BASE}/courses/:id`, async ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const id = String(params.id);
    const wrong = badId(id);
    if (wrong) return wrong;
    const { body, errors } = validate(await readBody(request), COURSE_UPDATE, ['title', 'description']);
    if (errors.length) return invalid(errors);
    if (body.title === null) return fail(400, 'VALIDATION_ERROR', 'Kurs nomi 1–200 belgi bo‘lishi kerak');
    const course = liveCourse(id);
    if (!course) return notFound('Kurs');
    // COALESCE: berilmagan (yoki null) maydon o'zgarmaydi
    if (typeof body.title === 'string') course.title = body.title;
    if (typeof body.description === 'string') course.description = body.description;
    if (isInt(body.position)) course.position = body.position;
    touch(course);
    return ok(courseView(course));
  }),

  http.put(`${BASE}/courses/:id/status`, async ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const id = String(params.id);
    const wrong = badId(id);
    if (wrong) return wrong;
    const { body, errors } = validate(await readBody(request), { status }, []);
    if (errors.length) return invalid(errors);
    const course = liveCourse(id);
    if (!course) return notFound('Kurs');
    const next = body.status as MockCourse['status'];
    if (course.status !== next) {
      if (next === 'PUBLISHED' && (!lessonsOf(id).length || !questionsOf(id).length)) {
        return fail(409, 'ACADEMY_COURSE_INCOMPLETE', 'E’lon qilish uchun kursda kamida bitta dars va bitta test savoli bo‘lishi kerak');
      }
      course.status = next;
      if (next === 'PUBLISHED') course.publishedAt = now();
      touch(course);
    }
    return ok(courseView(course));
  }),

  http.delete(`${BASE}/courses/:id`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const id = String(params.id);
    const wrong = badId(id);
    if (wrong) return wrong;
    const course = liveCourse(id);
    if (!course) return notFound('Kurs');
    // Yumshoq: darslar, savollar va kurs yashiriladi (videolar o'chadi); ko'rishlar, urinishlar va belgilar qoladi.
    lessonsOf(id).forEach((item) => { item.deleted = true; });
    questionsOf(id).forEach((item) => { item.deleted = true; });
    course.deleted = true;
    course.status = 'DRAFT';
    touch(course);
    return ok({ id });
  }),

  http.post(`${BASE}/courses/:id/lessons/upload`, async ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const id = String(params.id);
    const wrong = badId(id);
    if (wrong) return wrong;
    const { body, errors } = validate(await readBody(request), UPLOAD, []);
    if (errors.length) return invalid(errors);
    // kurs bor-yo'qligi — fayl yuklanishidan oldin
    if (!liveCourse(id)) return notFound('Kurs');
    if (cookies.mockAcademyUpload === 'down') return fail(504, 'INTERNAL_ERROR', TIMEOUT_MESSAGE);
    const contentType = String(body.contentType).trim().toLowerCase();
    if (!VIDEO_TYPES.includes(contentType)) {
      return fail(400, 'VALIDATION_ERROR', `Bu fayl turi ruxsat etilmagan: ${contentType || '—'}. Ruxsat: ${VIDEO_TYPES.join(', ')}`);
    }
    const size = Number(body.size);
    if (size > VIDEO_MAX_MB * MB) return fail(400, 'VALIDATION_ERROR', `Fayl hajmi ${VIDEO_MAX_MB} MB dan oshmasligi kerak`);
    const key = `academy-uploads/${id}/${crypto.randomUUID()}.${contentType === 'video/webm' ? 'webm' : 'mp4'}`;
    uploads.set(key, { courseId: id, contentType, size, uploaded: false, promoted: false });
    const policy: AcademyVideoUploadPolicy = {
      url: `${new URL(request.url).origin}${STORAGE}`,
      fields: { key, 'Content-Type': contentType, policy: 'mock-policy', 'x-amz-signature': 'mock' },
      objectKey: key,
      expiresAt: new Date(mockNow() + 15 * 60_000).toISOString(),
      maxSize: VIDEO_MAX_MB * MB,
    };
    return ok(policy);
  }),

  // Ombor (MinIO) o'rnida: `multipart/form-data`, avval `key` va boshqa maydonlar, oxirida `file`.
  http.post(`${API}/__mock-storage/academy`, async ({ request, cookies }) => {
    if (cookies.mockAcademyUpload === 'hang') await delay('infinite');
    const form = await request.formData().catch(() => null);
    const key = form?.get('key');
    const upload = typeof key === 'string' ? uploads.get(key) : undefined;
    if (cookies.mockAcademyUpload === 'storage' || !upload || !(form?.get('file') instanceof File)) {
      return new HttpResponse('<Error><Code>AccessDenied</Code><Message>Invalid according to Policy</Message></Error>', { status: 403, headers: { 'content-type': 'application/xml' } });
    }
    upload.uploaded = true;
    return new HttpResponse(null, { status: 204 });
  }),

  http.post(`${BASE}/courses/:id/lessons`, async ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const id = String(params.id);
    const wrong = badId(id);
    if (wrong) return wrong;
    const { body, errors } = validate(await readBody(request), LESSON_CREATE, ['title', 'description']);
    if (errors.length) return invalid(errors);
    if (cookies.mockAcademyUpload === 'down') return fail(504, 'INTERNAL_ERROR', TIMEOUT_MESSAGE);
    if (cookies.mockAcademyUpload === 'unavailable') return fail(503, 'INTERNAL_ERROR', 'Fayl ombori vaqtincha ishlamayapti — birozdan so‘ng qayta urinib ko‘ring');
    // file-service: kalit shu kursnikimi, fayl yuklanganmi, turi va baytlari
    const key = String(body.objectKey);
    const upload = uploads.get(key);
    if (UPLOAD_KEY.exec(key)?.[1] !== id) return fail(400, 'VALIDATION_ERROR', 'Fayl kaliti bu kursga tegishli emas');
    if (!upload || !upload.uploaded) return fail(400, 'VALIDATION_ERROR', 'Fayl topilmadi — avval yuklang');
    if (cookies.mockAcademyUpload === 'verify') {
      uploads.delete(key);
      return fail(400, 'VALIDATION_ERROR', 'Video qabul qilinmadi: fayl tarkibi ko‘rsatilgan turga mos emas');
    }
    const videoKey = key.replace(/^academy-uploads\//, 'academy/');
    const course = liveCourse(id);
    if (!course) {
      uploads.delete(key);
      return notFound('Kurs');
    }
    const state = mockAcademyState();
    const existing = state.lessons.find((item) => item.videoKey === videoKey && !item.deleted);
    if (existing) return ok(lessonView(existing), 201);
    const lessons = lessonsOf(id);
    if (lessons.length >= MAX_LESSONS) {
      uploads.delete(key);
      return fail(409, 'CONFLICT', `Bir kursga ${MAX_LESSONS} tadan ortiq dars bo‘lmaydi`);
    }
    upload.promoted = true;
    const lesson: MockLesson = {
      id: nextId(), courseId: id, title: String(body.title), description: typeof body.description === 'string' ? body.description : '',
      durationSec: isInt(body.durationSec) ? body.durationSec : null,
      position: isInt(body.position) ? body.position : lessons.reduce((max, item) => Math.max(max, item.position), -1) + 1,
      deleted: false, videoKey, videoUrl: `${MEDIA}/${videoKey}`, mimeType: upload.contentType, size: upload.size,
    };
    state.lessons.push(lesson);
    touch(course);
    return ok(lessonView(lesson), 201);
  }),

  http.patch(`${BASE}/lessons/:lessonId`, async ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const lessonId = String(params.lessonId);
    const wrong = badId(lessonId);
    if (wrong) return wrong;
    const { body, errors } = validate(await readBody(request), LESSON_UPDATE, ['title', 'description']);
    if (errors.length) return invalid(errors);
    if (body.title === null) return fail(400, 'VALIDATION_ERROR', 'Dars nomi 1–200 belgi bo‘lishi kerak');
    const lesson = mockAcademyState().lessons.find((item) => item.id === lessonId && !item.deleted);
    const course = lesson ? liveCourse(lesson.courseId) : null;
    if (!lesson || !course) return notFound('Dars');
    if (typeof body.title === 'string') lesson.title = body.title;
    if (typeof body.description === 'string') lesson.description = body.description;
    if (isInt(body.durationSec)) lesson.durationSec = body.durationSec;
    if (isInt(body.position)) lesson.position = body.position;
    touch(course);
    return ok(lessonView(lesson));
  }),

  http.delete(`${BASE}/lessons/:lessonId`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const lessonId = String(params.lessonId);
    const wrong = badId(lessonId);
    if (wrong) return wrong;
    const lesson = mockAcademyState().lessons.find((item) => item.id === lessonId && !item.deleted);
    const course = lesson ? liveCourse(lesson.courseId) : null;
    if (!lesson || !course) return notFound('Dars');
    const protectedLast = lastProtected(course, lessonsOf(course.id).length, 'dars');
    if (protectedLast) return protectedLast;
    lesson.deleted = true;
    touch(course);
    return ok({ id: lessonId });
  }),

  http.post(`${BASE}/courses/:id/questions`, async ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const id = String(params.id);
    const wrong = badId(id);
    if (wrong) return wrong;
    const { body, errors } = validate(await readBody(request), QUESTION_CREATE, ['text']);
    if (errors.length) return invalid(errors);
    const items = body.options as string[];
    if (Number(body.correctIndex) >= items.length) return fail(400, 'VALIDATION_ERROR', 'To‘g‘ri javob indeksi variantlar orasida bo‘lishi kerak');
    const course = liveCourse(id);
    if (!course) return notFound('Kurs');
    const questions = questionsOf(id);
    if (questions.length >= MAX_QUESTIONS) return fail(409, 'CONFLICT', `Bir kursga ${MAX_QUESTIONS} tadan ortiq savol bo‘lmaydi`);
    const question: MockQuestion = {
      id: nextId(), courseId: id, text: String(body.text), options: items, correctIndex: Number(body.correctIndex), deleted: false,
      position: isInt(body.position) ? body.position : questions.reduce((max, item) => Math.max(max, item.position), -1) + 1,
    };
    mockAcademyState().questions.push(question);
    touch(course);
    return ok(questionView(question), 201);
  }),

  http.patch(`${BASE}/questions/:questionId`, async ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const questionId = String(params.questionId);
    const wrong = badId(questionId);
    if (wrong) return wrong;
    const { body, errors } = validate(await readBody(request), QUESTION_UPDATE, ['text']);
    if (errors.length) return invalid(errors);
    if (body.text === null) return fail(400, 'VALIDATION_ERROR', 'Savol matni 1–1000 belgi bo‘lishi kerak');
    const question = mockAcademyState().questions.find((item) => item.id === questionId && !item.deleted);
    const course = question ? liveCourse(question.courseId) : null;
    if (!question || !course) return notFound('Savol');
    const items = Array.isArray(body.options) ? (body.options as string[]) : question.options;
    const correctIndex = isInt(body.correctIndex) ? body.correctIndex : question.correctIndex;
    if (correctIndex >= items.length) return fail(400, 'VALIDATION_ERROR', 'To‘g‘ri javob indeksi variantlar orasida bo‘lishi kerak');
    if (typeof body.text === 'string') question.text = body.text;
    question.options = [...items];
    question.correctIndex = correctIndex;
    if (isInt(body.position)) question.position = body.position;
    touch(course);
    return ok(questionView(question));
  }),

  http.delete(`${BASE}/questions/:questionId`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const questionId = String(params.questionId);
    const wrong = badId(questionId);
    if (wrong) return wrong;
    const question = mockAcademyState().questions.find((item) => item.id === questionId && !item.deleted);
    const course = question ? liveCourse(question.courseId) : null;
    if (!question || !course) return notFound('Savol');
    const protectedLast = lastProtected(course, questionsOf(course.id).length, 'savol');
    if (protectedLast) return protectedLast;
    question.deleted = true;
    touch(course);
    return ok({ id: questionId });
  }),
];
