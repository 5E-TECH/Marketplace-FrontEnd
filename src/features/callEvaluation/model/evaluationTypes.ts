import type { components } from '../../../generated/api-types';

type Schemas = components['schemas'];

/**
 * Qo'ng'iroq sifatini baholash (FE-64, TEL-12) — backend BE-89 (`docs/BE-89-BAHOLASH-VARAQASI.md`): varaqa shabloni
 * (mezon kaliti, nomi, og'irligi va eng yuqori bali; har saqlash — yangi versiya), qo'ng'iroq bahosi, haftalik kvota
 * (Toshkent haftasi, har operatorga kamida 5 baho) va operatorning o'z baholari. Tiplar — backend DTO lari (generatsiya).
 */

/** TEL-12: har operatorga haftasiga kamida shuncha baho (backend `CALL_REVIEW_WEEKLY_QUOTA`; kvota javobida `required`). */
export const WEEKLY_QUOTA = 5;

/** Varaqa cheklovlari — backend `SetCallReviewTemplateDto` va `normalizeCriteria` bilan bir xil. */
export const TEMPLATE_LIMITS = {
  minCriteria: 1,
  maxCriteria: 20,
  keyMax: 40,
  titleMin: 2,
  titleMax: 120,
  weightMin: 1,
  weightMax: 100,
  maxScoreMin: 1,
  maxScoreMax: 10,
} as const;

/** Izoh ixtiyoriy, ko'pi bilan 1000 belgi (`CreateCallReviewDto.comment`); operator ko'radi. */
export const COMMENT_MAX = 1000;

/** Varaqa mezoni: kalit (versiyalar orasida bir xil), nom, og'irlik (1–100) va eng yuqori ball (1–10). */
export type ReviewCriterion = Schemas['CallReviewCriterionDto'];
/** `GET /call-reviews/template`, `PUT /admin/call-review-template`, `GET /admin/call-review-template/versions`. */
export type ReviewTemplate = Schemas['CallReviewTemplateDto'];
export type SaveTemplateBody = Schemas['SetCallReviewTemplateDto'];
/** Bahodagi mezon: baho yozilgan versiyaning nomi, og'irligi va eng yuqori bali nusxasi + qo'yilgan ball. */
export type ReviewScore = Schemas['CallReviewScoreDto'];
/** `POST /calls/{id}/review`, `GET /call-reviews`, `GET /operator/call-reviews`. */
export type CallReview = Schemas['CallReviewDto'];
export type CallReviewPage = Schemas['CallReviewPageDto'];
export type CreateReviewBody = Schemas['CreateCallReviewDto'];
/** `GET /call-reviews/quota`: hafta va operatorlar (shu haftada suhbat bo'lgan qo'ng'irog'i yoki bahosi borlar). */
export type ReviewQuota = Schemas['CallReviewQuotaDto'];
export type QuotaRow = Schemas['CallReviewQuotaRowDto'];

/**
 * Operator reytingidagi sifat qismi: `GET /operator/stats` → davrda yozilgan baholar o'rtachasi (0–100, baho yo'q — null)
 * va soni. DTO da ixtiyoriy (eski server bermaydi) — API qatlami yo'qni null / 0 qiladi.
 */
export type QualityStats = Required<Pick<Schemas['OperatorStatsDto'], 'qualityScore' | 'qualityReviews'>>;

/** Varaqa muharriri qatori. `key` — saqlangan mezon kaliti; yangi mezonda null (saqlashda nomdan yasaladi). */
export interface TemplateDraftCriterion {
  /** React kaliti (mahalliy). */
  uid: string;
  key: string | null;
  title: string;
  weight: number | null;
  maxScore: number | null;
}

/** Yo'l backendda yo'q (eski server: 404 «Cannot …») — sahifa «server hali bermaydi» holatini ko'rsatadi. */
export type Maybe<T> = { available: true; data: T } | { available: false };
