/**
 * Admin akademiyasi (FE-61, SOT-11; admin-akademiya №187) — backend BE-85 (`admin-academy.controller.ts`, dev 22a9115)
 * DTO lari bilan bir xil (contractAssertions: `AcademyCourseAdminDto`, `AcademyLessonAdminDto`,
 * `AcademyQuestionAdminDto`, so'rov tanalari). Alohida faylda: mock (`src/mocks`) ham ishlatadi, u esa `httpClient` ni
 * import qilmasligi kerak. Admin to'g'ri javobni (`correctIndex`) ko'radi; sotuvchiga u hech qachon yuborilmaydi.
 */

/** Kurs holati: qoralama — sotuvchiga ko'rinmaydi; e’lon qilingan — Akademiyada chiqadi. */
export type AcademyCourseStatus = 'DRAFT' | 'PUBLISHED';

export const ACADEMY_COURSE_STATUSES: readonly AcademyCourseStatus[] = ['PUBLISHED', 'DRAFT'];

/** `GET /admin/academy/courses` qatori: qoralama ham, sonlar bilan. */
export interface AdminAcademyCourseSummary {
  id: string;
  title: string;
  description: string;
  status: AcademyCourseStatus;
  /** Ro'yxatdagi tartib (kichigi oldin). */
  position: number;
  lessonCount: number;
  questionCount: number;
  /** Belgi olgan (kursni tugatgan) sotuvchilar. */
  badgeCount: number;
  publishedAt: string | null;
  updatedAt: string;
}

export interface AdminAcademyLesson {
  id: string;
  title: string;
  description: string;
  /** Ochiq havola (kreativlar kabi). */
  videoUrl: string;
  mimeType: string;
  /** Bayt. */
  size: number;
  /** Soniya; kiritilmagan bo'lsa null. */
  durationSec: number | null;
  position: number;
}

export interface AdminAcademyQuestion {
  id: string;
  text: string;
  /** 2–6 variant. */
  options: string[];
  /** To'g'ri variant (0 dan) — faqat adminga. */
  correctIndex: number;
  position: number;
}

/** `GET /admin/academy/courses/{id}`: kurs, darslar va savollar (to'g'ri javob bilan). */
export interface AdminAcademyCourse extends AdminAcademyCourseSummary {
  lessons: AdminAcademyLesson[];
  questions: AdminAcademyQuestion[];
}

export interface CreateAcademyCourseBody {
  title: string;
  description?: string;
  position?: number;
}

export interface UpdateAcademyCourseBody {
  title?: string;
  description?: string;
  position?: number;
}

export interface SetAcademyCourseStatusBody {
  status: AcademyCourseStatus;
}

/** `POST …/lessons/upload`: faqat video/mp4 yoki video/webm; hajm — bayt. */
export interface AcademyVideoUploadBody {
  contentType: string;
  size: number;
}

/** Imzolangan POST policy (BE-08 `CreativeUploadPolicyDto`, 15 daqiqa). */
export interface AcademyVideoUploadPolicy {
  url: string;
  fields: Record<string, string>;
  /** `academy-uploads/<kurs>/<uuid>.<mp4|webm>` — dars yozishda yuboriladi. */
  objectKey: string;
  expiresAt: string;
  maxSize: number;
}

export interface CreateAcademyLessonBody {
  title: string;
  description?: string;
  objectKey: string;
  durationSec?: number;
  position?: number;
}

/** Videoni almashtirib bo'lmaydi — darsni o'chirib, yangisi qo'shiladi. */
export interface UpdateAcademyLessonBody {
  title?: string;
  description?: string;
  durationSec?: number;
  position?: number;
}

export interface CreateAcademyQuestionBody {
  text: string;
  options: string[];
  correctIndex: number;
  position?: number;
}

export interface UpdateAcademyQuestionBody {
  text?: string;
  options?: string[];
  correctIndex?: number;
  position?: number;
}

export interface AcademyDeleted {
  id: string;
}

/** E’lon uchun kamida 1 dars va 1 savol kerak; e’lon qilingan kursning oxirgi darsi yoki savoli o'chirilmaydi — 409. */
export const ACADEMY_COURSE_INCOMPLETE = 'ACADEMY_COURSE_INCOMPLETE';

/** Backend chegaralari (`academy.dto.ts`, `ACADEMY_VIDEO_MAX_MB` sukut 500, `CREATIVE_VIDEO_TYPES`). */
export const ACADEMY_LIMITS = {
  courseTitle: 200,
  description: 5000,
  lessonTitle: 200,
  questionText: 1000,
  option: 300,
  minOptions: 2,
  maxOptions: 6,
  maxLessons: 50,
  maxQuestions: 50,
  position: 10000,
  durationSec: 24 * 3600,
  videoMaxMb: 500,
  videoTypes: ['video/mp4', 'video/webm'] as readonly string[],
} as const;
