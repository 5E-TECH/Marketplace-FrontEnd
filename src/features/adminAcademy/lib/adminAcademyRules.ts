import {
  ACADEMY_LIMITS,
  type AcademyCourseStatus,
  type AdminAcademyCourse,
  type AdminAcademyCourseSummary,
  type AdminAcademyLesson,
  type AdminAcademyQuestion,
  type CreateAcademyCourseBody,
  type CreateAcademyQuestionBody,
  type UpdateAcademyCourseBody,
  type UpdateAcademyLessonBody,
  type UpdateAcademyQuestionBody,
} from '../model/adminAcademyTypes';

/**
 * Admin akademiyasi qoidalari (FE-61, admin-akademiya №187): forma tekshiruvi backend chegaralari bilan bir xil
 * (`academy.dto.ts` + `academy.service.ts`), davomiylik «m:ss», tartib raqami, video fayl turi va hajmi, e’lon
 * tayyorligi. Oxirgi so'z — serverda: u rad etsa, uning matni ko'rsatiladi.
 */

const DURATION = /^(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)$/;

/** «7:20», «1:02:03» → soniya; bo'sh — null; noto'g'ri yoki 1–86400 dan tashqari — `'invalid'`. */
export function parseDuration(text: string): number | null | 'invalid' {
  const value = text.trim();
  if (!value) return null;
  const match = DURATION.exec(value);
  if (!match) return 'invalid';
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  if (match[1] !== undefined && minutes > 59) return 'invalid';
  const total = hours * 3600 + minutes * 60 + seconds;
  return total >= 1 && total <= ACADEMY_LIMITS.durationSec ? total : 'invalid';
}

/** Soniya → «7:20» yoki «1:02:03». */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

/** Bayt → «48.2 MB» (kreativ yuklash oynasi bilan bir xil); 1 MB dan kichigi — «256 KB». */
export function formatSize(bytes: number): string {
  const value = Math.max(0, bytes);
  if (value < 1024 * 1024) return `${value ? Math.max(1, Math.round(value / 1024)) : 0} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

/** Tartib raqami: bo'sh — berilmaydi (server o'zi qo'yadi); 0–10000 butun son, aks holda `'invalid'`. */
export function parsePosition(text: string): number | undefined | 'invalid' {
  const value = text.trim();
  if (!value) return undefined;
  if (!/^\d{1,5}$/.test(value)) return 'invalid';
  const number = Number(value);
  return number <= ACADEMY_LIMITS.position ? number : 'invalid';
}

/** Video fayl: faqat mp4 yoki webm, 500 MB gacha (backend `ACADEMY_VIDEO_MAX_MB` sukuti). */
export function videoFileProblem(file: { type: string; size: number }, maxMb: number = ACADEMY_LIMITS.videoMaxMb): 'type' | 'size' | 'empty' | null {
  if (!ACADEMY_LIMITS.videoTypes.includes(file.type.toLowerCase())) return 'type';
  if (file.size < 1) return 'empty';
  if (file.size > maxMb * 1024 * 1024) return 'size';
  return null;
}

/** E’lon tayyorligi: kamida bitta dars va bitta test savoli (backend 409 `ACADEMY_COURSE_INCOMPLETE`). */
export function publishReadiness(course: Pick<AdminAcademyCourseSummary, 'lessonCount' | 'questionCount'>): { lessons: boolean; questions: boolean; ready: boolean } {
  const lessons = course.lessonCount > 0;
  const questions = course.questionCount > 0;
  return { lessons, questions, ready: lessons && questions };
}

/** E’lon qilingan kursning oxirgi darsi yoki savoli o'chirilmaydi — avval qoralamaga. */
export function isLastProtected(course: Pick<AdminAcademyCourse, 'status'>, count: number): boolean {
  return course.status === 'PUBLISHED' && count <= 1;
}

export type StatusFilter = 'ALL' | AcademyCourseStatus;

/** Holat kartalari: hammasi, e’lon qilingan, qoralama; «Tugatganlar» — belgi olgan sotuvchilar jami. */
export function courseCounts(courses: readonly AdminAcademyCourseSummary[]): Record<StatusFilter, number> & { badges: number } {
  const counts = { ALL: courses.length, PUBLISHED: 0, DRAFT: 0, badges: 0 };
  for (const course of courses) {
    counts[course.status] += 1;
    counts.badges += course.badgeCount;
  }
  return counts;
}

// ───────────── formalar ─────────────

export type FieldError = 'required' | 'tooLong' | 'invalid';

export interface CourseForm {
  title: string;
  description: string;
  position: string;
}

export function courseFormOf(course?: Pick<AdminAcademyCourseSummary, 'title' | 'description' | 'position'>): CourseForm {
  return { title: course?.title ?? '', description: course?.description ?? '', position: course ? String(course.position) : '' };
}

export function courseFormErrors(form: CourseForm): Partial<Record<keyof CourseForm, FieldError>> {
  const errors: Partial<Record<keyof CourseForm, FieldError>> = {};
  const title = form.title.trim();
  if (!title) errors.title = 'required';
  else if (title.length > ACADEMY_LIMITS.courseTitle) errors.title = 'tooLong';
  if (form.description.trim().length > ACADEMY_LIMITS.description) errors.description = 'tooLong';
  if (parsePosition(form.position) === 'invalid') errors.position = 'invalid';
  return errors;
}

/** Yangi kurs tanasi: bo'sh tavsif va tartib yuborilmaydi. */
export function createCourseBody(form: CourseForm): CreateAcademyCourseBody {
  const position = parsePosition(form.position);
  const description = form.description.trim();
  return {
    title: form.title.trim(),
    ...(description ? { description } : {}),
    ...(typeof position === 'number' ? { position } : {}),
  };
}

/** Tahrir: faqat o'zgargan maydonlar (bo'sh tavsif — tavsifni o'chiradi; bo'sh tartib — o'zgarmaydi). */
export function updateCourseBody(course: Pick<AdminAcademyCourseSummary, 'title' | 'description' | 'position'>, form: CourseForm): UpdateAcademyCourseBody {
  const body: UpdateAcademyCourseBody = {};
  const title = form.title.trim();
  const description = form.description.trim();
  const position = parsePosition(form.position);
  if (title !== course.title) body.title = title;
  if (description !== course.description) body.description = description;
  if (typeof position === 'number' && position !== course.position) body.position = position;
  return body;
}

export interface LessonForm {
  title: string;
  description: string;
  duration: string;
  position: string;
}

export function lessonFormOf(lesson?: AdminAcademyLesson): LessonForm {
  return {
    title: lesson?.title ?? '',
    description: lesson?.description ?? '',
    duration: lesson?.durationSec ? formatDuration(lesson.durationSec) : '',
    position: lesson ? String(lesson.position) : '',
  };
}

/**
 * Dars formasi. Tahrirda davomiylik bo'shatilsa — xato: server bo'sh qiymatni e'tiborsiz qoldiradi (eski qiymat qoladi),
 * shuning uchun «o'chdi» deb ko'rsatib bo'lmaydi.
 */
export function lessonFormErrors(form: LessonForm, original?: AdminAcademyLesson): Partial<Record<keyof LessonForm, FieldError>> {
  const errors: Partial<Record<keyof LessonForm, FieldError>> = {};
  const title = form.title.trim();
  if (!title) errors.title = 'required';
  else if (title.length > ACADEMY_LIMITS.lessonTitle) errors.title = 'tooLong';
  if (form.description.trim().length > ACADEMY_LIMITS.description) errors.description = 'tooLong';
  const duration = parseDuration(form.duration);
  if (duration === 'invalid') errors.duration = 'invalid';
  else if (duration === null && original?.durationSec) errors.duration = 'required';
  const position = parsePosition(form.position);
  if (position === 'invalid' || (position === undefined && original)) errors.position = position === 'invalid' ? 'invalid' : 'required';
  return errors;
}

/** Yangi dars (yuklangan video kaliti bilan). */
export function createLessonFields(form: LessonForm): { title: string; description?: string; durationSec?: number; position?: number } {
  const duration = parseDuration(form.duration);
  const position = parsePosition(form.position);
  const description = form.description.trim();
  return {
    title: form.title.trim(),
    ...(description ? { description } : {}),
    ...(typeof duration === 'number' ? { durationSec: duration } : {}),
    ...(typeof position === 'number' ? { position } : {}),
  };
}

export function updateLessonBody(lesson: AdminAcademyLesson, form: LessonForm): UpdateAcademyLessonBody {
  const body: UpdateAcademyLessonBody = {};
  const title = form.title.trim();
  const description = form.description.trim();
  const duration = parseDuration(form.duration);
  const position = parsePosition(form.position);
  if (title !== lesson.title) body.title = title;
  if (description !== lesson.description) body.description = description;
  if (typeof duration === 'number' && duration !== lesson.durationSec) body.durationSec = duration;
  if (typeof position === 'number' && position !== lesson.position) body.position = position;
  return body;
}

export interface QuestionForm {
  text: string;
  options: string[];
  /** Tanlanmagan — null. */
  correctIndex: number | null;
  position: string;
}

export function questionFormOf(question?: AdminAcademyQuestion): QuestionForm {
  return question
    ? { text: question.text, options: [...question.options], correctIndex: question.correctIndex, position: String(question.position) }
    : { text: '', options: ['', ''], correctIndex: null, position: '' };
}

export interface QuestionFormErrors {
  text?: FieldError;
  /** Variant indeksi → xato. */
  options: Record<number, FieldError>;
  correct?: 'required';
  position?: FieldError;
}

export function questionFormErrors(form: QuestionForm, editing = false): QuestionFormErrors {
  const errors: QuestionFormErrors = { options: {} };
  const text = form.text.trim();
  if (!text) errors.text = 'required';
  else if (text.length > ACADEMY_LIMITS.questionText) errors.text = 'tooLong';
  form.options.forEach((option, index) => {
    const value = option.trim();
    if (!value) errors.options[index] = 'required';
    else if (value.length > ACADEMY_LIMITS.option) errors.options[index] = 'tooLong';
  });
  if (form.correctIndex === null || form.correctIndex < 0 || form.correctIndex >= form.options.length) errors.correct = 'required';
  const position = parsePosition(form.position);
  if (position === 'invalid') errors.position = 'invalid';
  else if (position === undefined && editing) errors.position = 'required';
  return errors;
}

export function hasQuestionErrors(errors: QuestionFormErrors): boolean {
  return Boolean(errors.text || errors.correct || errors.position || Object.keys(errors.options).length);
}

export function createQuestionBody(form: QuestionForm): CreateAcademyQuestionBody {
  const position = parsePosition(form.position);
  return {
    text: form.text.trim(),
    options: form.options.map((option) => option.trim()),
    correctIndex: form.correctIndex ?? 0,
    ...(typeof position === 'number' ? { position } : {}),
  };
}

export function updateQuestionBody(question: AdminAcademyQuestion, form: QuestionForm): UpdateAcademyQuestionBody {
  const body: UpdateAcademyQuestionBody = {};
  const text = form.text.trim();
  const options = form.options.map((option) => option.trim());
  const position = parsePosition(form.position);
  if (text !== question.text) body.text = text;
  if (options.length !== question.options.length || options.some((option, index) => option !== question.options[index])) body.options = options;
  if (form.correctIndex !== null && form.correctIndex !== question.correctIndex) body.correctIndex = form.correctIndex;
  if (typeof position === 'number' && position !== question.position) body.position = position;
  return body;
}

/** Variantni olib tashlash: to'g'ri javob indeksi siljiydi; o'chirilgani to'g'ri bo'lsa — tanlov bekor bo'ladi. */
export function removeOption(form: QuestionForm, index: number): QuestionForm {
  if (form.options.length <= ACADEMY_LIMITS.minOptions) return form;
  const options = form.options.filter((_, position) => position !== index);
  let correctIndex = form.correctIndex;
  if (correctIndex === index) correctIndex = null;
  else if (correctIndex !== null && correctIndex > index) correctIndex -= 1;
  return { ...form, options, correctIndex };
}

export function addOption(form: QuestionForm): QuestionForm {
  if (form.options.length >= ACADEMY_LIMITS.maxOptions) return form;
  return { ...form, options: [...form.options, ''] };
}
