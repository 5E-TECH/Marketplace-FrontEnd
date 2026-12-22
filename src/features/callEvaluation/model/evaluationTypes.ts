/**
 * Qo'ng'iroq sifatini baholash (FE-64, TEL-12): baholash varaqasi (mezon va ball), qo'ng'iroq bahosi, haftalik kvota
 * va operatorning o'z baholari. Backendda hali yo'q (BE-89) — taklif: docs/api-taklif/fe-64-baholash.md.
 * Mezon va ballarni admin kiritadi (ega qarori 2026-12-22), baholaydi — nazoratchi, kvota — haftasiga kamida 5 ta.
 */

/** TEL-12: har operatordan haftasiga kamida shuncha qo'ng'iroq baholanadi (server `weeklyQuota`/`target` bermasa). */
export const WEEKLY_QUOTA = 5;

/** Varaqa cheklovlari (taklif DTO bilan bir xil — mock va forma shu qiymatlarni tekshiradi). */
export const TEMPLATE_LIMITS = {
  minCriteria: 1,
  maxCriteria: 15,
  titleMin: 2,
  titleMax: 80,
  descriptionMax: 300,
  scoreMin: 1,
  scoreMax: 100,
  /** Mezon ballari yig'indisi — baho 100 ballik shkalada (foiz bilan bir xil). */
  total: 100,
} as const;

/** Izoh (operator ko'radi) — majburiy. */
export const COMMENT_LIMITS = { min: 3, max: 1000 } as const;

export interface EvaluationCriterion {
  id: string;
  title: string;
  description: string | null;
  /** Mezonning eng katta bali — og'irligi (hamma mezon yig'indisi 100). */
  maxScore: number;
}

/** `GET /call-evaluations/template` — joriy varaqa. */
export interface EvaluationTemplate {
  /** Har saqlashda +1; baho shu versiya bilan yuboriladi (eskirgan bo'lsa — 409). */
  version: number;
  criteria: EvaluationCriterion[];
  maxTotal: number;
  weeklyQuota: number;
  updatedAt: string | null;
  updatedByName: string | null;
}

/** `PUT /call-evaluations/template` tanasi: varaqa to'liq yuboriladi (yangi mezonda `id` yo'q). */
export interface TemplateDraftCriterion {
  /** Mahalliy kalit (React); yangi mezonda serverga yuborilmaydi. */
  key: string;
  id: string | null;
  title: string;
  description: string;
  maxScore: number | null;
}

export interface SaveTemplateBody {
  version: number;
  criteria: Array<{ id?: string; title: string; description?: string; maxScore: number }>;
}

/** Bahodagi bitta mezon (baho paytidagi varaqa nusxasi — varaqa keyin o'zgarsa ham saqlanadi). */
export interface EvaluationScore {
  criterionId: string;
  title: string;
  maxScore: number;
  score: number;
}

/** `CallEvaluationDto`: `POST/GET /calls/{id}/evaluation`, `GET /operator/evaluations`. */
export interface CallEvaluation {
  id: string;
  callId: string;
  leadId: string;
  operatorId: string;
  operatorName: string;
  evaluatorId: string;
  evaluatorName: string;
  createdAt: string;
  /** Qo'ng'iroq vaqti (`LeadCallDto.requestedAt`) va davomiyligi. */
  callAt: string;
  durationSeconds: number | null;
  productName: string | null;
  templateVersion: number;
  total: number;
  maxTotal: number;
  /** 0–100, butun. */
  percent: number;
  scores: EvaluationScore[];
  comment: string;
  /** Kvota haftasi — dushanba (Toshkent), YYYY-MM-DD. */
  week: string;
}

export interface CreateEvaluationBody {
  templateVersion: number;
  scores: Array<{ criterionId: string; score: number }>;
  comment: string;
}

/** Kvota qatori: operator, shu haftada baholangan qo'ng'iroqlari va o'rtacha foiz. */
export interface QuotaRow {
  operatorId: string;
  operatorName: string;
  evaluated: number;
  averagePercent: number | null;
  lastEvaluatedAt: string | null;
}

/** `GET /call-evaluations/quota?week=` — hafta (dushanba–yakshanba) va operatorlar. */
export interface EvaluationQuota {
  week: string;
  weekEnd: string;
  target: number;
  operators: QuotaRow[];
}

/** `GET /operator/evaluations` — operatorning o'z baholari (yangisi oldin) va qisqa xulosa. */
export interface MyEvaluationsSummary {
  week: string;
  weekEvaluated: number;
  target: number;
  /** Oxirgi 30 kun o'rtachasi; baho yo'q — null. */
  averagePercent: number | null;
  count30: number;
}

export interface MyEvaluationsPage {
  items: CallEvaluation[];
  total: number;
  page: number;
  limit: number;
  summary: MyEvaluationsSummary;
}

/** Taklif endpointi backendda yo'q (404 «Cannot …») — sahifa «server hali bermaydi» holatini ko'rsatadi. */
export type Maybe<T> = { available: true; data: T } | { available: false };
