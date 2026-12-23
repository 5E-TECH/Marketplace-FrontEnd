import type {
  AcademyCourse,
  AcademyCourseSummary,
  AcademyProgress,
  AcademyQuestion,
  SubmitAcademyTestBody,
} from '../model/academyTypes';

/**
 * Akademiya qoidalari (FE-60, sotuvchi-akademiya №89, sotuvchi-dars №90) — hammasi server `progress` idan:
 * kurs holati, dars/test qadami, test javoblari tanasi va belgi uchun nima qolgani. Ball va belgi faqat serverda.
 */

/** Kurs holati (№89): boshlanmagan; jarayonda; tugatilgan (belgi). */
export type CourseState = 'notStarted' | 'inProgress' | 'done';

/** Belgi bor — tugatilgan; hech dars ko'rilmagan va test topshirilmagan — boshlanmagan; qolgani — jarayonda. */
export function courseState(progress: AcademyProgress): CourseState {
  if (progress.badge) return 'done';
  if (progress.lessonsViewed === 0 && progress.bestScorePercent === null) return 'notStarted';
  return 'inProgress';
}

/** Ko'rilgan darslar ulushi (0–100, pastga yaxlitlangan); darssiz kursda 0. */
export function lessonsPercent(progress: AcademyProgress): number {
  if (progress.lessonsTotal <= 0) return 0;
  return Math.min(100, Math.floor((progress.lessonsViewed * 100) / progress.lessonsTotal));
}

/** Belgi uchun nima qolgan: ko'rilmagan darslar soni va test (chegaradan o'tilmagan). */
export function badgeMissing(progress: AcademyProgress): { lessonsLeft: number; testNeeded: boolean } {
  return { lessonsLeft: Math.max(0, progress.lessonsTotal - progress.lessonsViewed), testNeeded: !progress.testPassed };
}

/** Bugun yana topshirish mumkin: urinish qolgan yoki cheksiz (`null`). */
export function canAttempt(progress: AcademyProgress): boolean {
  return progress.attemptsLeftToday === null || progress.attemptsLeftToday > 0;
}

export function academySummary(courses: readonly AcademyCourseSummary[]): Record<CourseState, number> & { total: number } {
  const summary = { total: courses.length, notStarted: 0, inProgress: 0, done: 0 };
  for (const course of courses) summary[courseState(course.progress)] += 1;
  return summary;
}

/** Dars sahifasidagi qadam: video dars yoki test. */
export type AcademyStep = { kind: 'lesson'; lessonId: string } | { kind: 'test' };

/**
 * Ochilganda: birinchi ko'rilmagan dars; hammasi ko'rilgan va test o'tilmagan — test; aks holda birinchi dars
 * (darssiz kursda — test). Na dars, na savol — null.
 */
export function defaultStep(course: Pick<AcademyCourse, 'lessons' | 'questions' | 'progress'>): AcademyStep | null {
  const next = course.lessons.find((lesson) => !lesson.viewed);
  if (next) return { kind: 'lesson', lessonId: next.id };
  if (!course.progress.testPassed && course.questions.length) return { kind: 'test' };
  if (course.lessons.length) return { kind: 'lesson', lessonId: course.lessons[0].id };
  return course.questions.length ? { kind: 'test' } : null;
}

/** URL dagi qadam (`?lesson=<id>` yoki `?step=test`); kursda yo'q bo'lsa — `defaultStep`. */
export function stepOf(course: Pick<AcademyCourse, 'lessons' | 'questions' | 'progress'>, lessonId: string | null, step: string | null): AcademyStep | null {
  if (step === 'test' && course.questions.length) return { kind: 'test' };
  if (lessonId && course.lessons.some((lesson) => lesson.id === lessonId)) return { kind: 'lesson', lessonId };
  return defaultStep(course);
}

/** Darsdan keyingi qadam: navbatdagi dars, oxirgisidan keyin — test (savol bo'lsa). */
export function nextStep(course: Pick<AcademyCourse, 'lessons' | 'questions'>, lessonId: string): AcademyStep | null {
  const index = course.lessons.findIndex((lesson) => lesson.id === lessonId);
  const next = index >= 0 ? course.lessons[index + 1] : undefined;
  if (next) return { kind: 'lesson', lessonId: next.id };
  return course.questions.length ? { kind: 'test' } : null;
}

/** Tanlangan javoblar: savol ID → variant indeksi. */
export type ChosenAnswers = Readonly<Record<string, number>>;

/** Server tanasi: faqat javob berilgan savollar, savollar tartibida (javobsiz savolni server noto'g'ri hisoblaydi). */
export function answersBody(questions: readonly AcademyQuestion[], chosen: ChosenAnswers): SubmitAcademyTestBody {
  return {
    answers: questions
      .filter((question) => Number.isInteger(chosen[question.id]) && chosen[question.id] >= 0 && chosen[question.id] < question.options.length)
      .map((question) => ({ questionId: question.id, optionIndex: chosen[question.id] })),
  };
}

export function unansweredCount(questions: readonly AcademyQuestion[], chosen: ChosenAnswers): number {
  return questions.length - answersBody(questions, chosen).answers.length;
}

/** Ball matni: server 2 xonagacha beradi (66.66); butun son — kasrsiz. */
export function percentText(value: number): string {
  return String(Math.round(value * 100) / 100);
}

/** Video davomiyligi «07:20» (soatdan oshsa «1:02:05»); berilmagan — null. */
export function durationText(seconds: number | null): string | null {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return null;
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${String(minutes).padStart(2, '0')}:${rest}`;
}

/** Keshdagi kursga server javobi: yangi `progress` va (berilsa) ko'rilgan dars belgisi. */
export function withProgress(course: AcademyCourse, progress: AcademyProgress, viewedLessonId?: string): AcademyCourse {
  return {
    ...course,
    progress,
    lessons: viewedLessonId ? course.lessons.map((lesson) => (lesson.id === viewedLessonId ? { ...lesson, viewed: true } : lesson)) : course.lessons,
  };
}
