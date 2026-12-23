/**
 * Sotuvchi akademiyasi (FE-60, SOT-11) — backend BE-85 (`affiliate/academy/*`, dev 5b740fc) DTO lari bilan bir xil
 * (contractAssertions: `AcademyProgressDto`, `AcademyCourseDto`, `AcademyAttemptResultDto` …). Alohida faylda: mock
 * (`src/mocks`) ham ishlatadi, u esa `httpClient` ni import qilmasligi kerak. To'g'ri javob (`correctIndex`) sotuvchiga
 * hech qachon kelmaydi — natijada faqat ball.
 */

/** Kurs belgisi: hamma dars ko'rilgan va test chegaradan o'tgan. Kurs keyin yopilsa ham saqlanadi. */
export interface AcademyBadge {
  courseId: string;
  courseTitle: string;
  /** Belgi bergan (eng yuqori balli o'tgan) urinish bali, %. */
  scorePercent: number;
  awardedAt: string;
}

export interface AcademyProgress {
  /** O'chirilmagan darslar. */
  lessonsTotal: number;
  lessonsViewed: number;
  /** Eng yaxshi test bali, %; urinish yo'q — null. */
  bestScorePercent: number | null;
  /** Biror urinish chegaradan o'tgan. */
  testPassed: boolean;
  /** Joriy chegara (`academyPassPercent`, sukut 80). */
  passPercent: number;
  /** Bugun (Toshkent kuni) qolgan urinishlar; null — cheksiz. */
  attemptsLeftToday: number | null;
  badge: AcademyBadge | null;
}

export interface AcademyCourseSummary {
  id: string;
  title: string;
  description: string;
  questionCount: number;
  progress: AcademyProgress;
}

export interface AcademyLesson {
  id: string;
  title: string;
  description: string;
  /** Ochiq havola (kreativlar kabi). */
  videoUrl: string;
  mimeType: string;
  durationSec: number | null;
  position: number;
  viewed: boolean;
}

/** Test savoli — to'g'ri javobsiz. */
export interface AcademyQuestion {
  id: string;
  text: string;
  options: string[];
}

export interface AcademyCourse extends AcademyCourseSummary {
  lessons: AcademyLesson[];
  questions: AcademyQuestion[];
}

export interface AcademyAnswer {
  questionId: string;
  /** Tanlangan variant (0 dan). */
  optionIndex: number;
}

/** `POST /affiliate/academy/courses/{id}/attempts`: javobsiz savol — noto'g'ri hisoblanadi. */
export interface SubmitAcademyTestBody {
  answers: AcademyAnswer[];
}

export interface AcademyAttemptResult {
  attemptId: string;
  correct: number;
  total: number;
  /** to'g'ri / hamma × 100, 2 xonagacha pastga yaxlitlangan. */
  scorePercent: number;
  passPercent: number;
  passed: boolean;
  /** Shu urinish bilan belgi berildi. */
  badgeAwarded: boolean;
  progress: AcademyProgress;
}

export interface AcademyLessonViewed {
  lessonId: string;
  /** Shu «ko'rildi» bilan belgi berildi (test avval o'tilgan bo'lsa). */
  badgeAwarded: boolean;
  progress: AcademyProgress;
}

/** Bugungi urinishlar tugadi — 429. */
export const ACADEMY_ATTEMPTS_EXHAUSTED = 'ACADEMY_ATTEMPTS_EXHAUSTED';

/** Server akademiya yo'lini bermaydi (eski backend, 404 «Cannot GET») — soxta kurs ko'rsatilmaydi. */
export type AcademyMaybe<T> = { available: true; data: T } | { available: false };
