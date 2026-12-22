import { addDays, tashkentDate } from '../../../shared/lib/tashkentTime';
import {
  COMMENT_LIMITS,
  TEMPLATE_LIMITS,
  type EvaluationCriterion,
  type EvaluationTemplate,
  type QuotaRow,
  type SaveTemplateBody,
  type TemplateDraftCriterion,
} from '../model/evaluationTypes';

/**
 * Baholash qoidalari (FE-64, TEL-12): kvota haftasi (dushanba–yakshanba, Toshkent), ball yig'indisi va foiz, kvota
 * holati, varaqa va baho formasining tekshiruvi. Mock (src/mocks) ham shu qoidalarni ishlatadi — server taklifi bilan
 * bir xil bo'lsin.
 */

/** Sana (YYYY-MM-DD) haftasining dushanbasi. */
export function weekStart(isoDate: string): string {
  const day = new Date(`${isoDate}T00:00:00Z`).getUTCDay();
  return addDays(isoDate, -((day + 6) % 7));
}

/** Toshkent vaqti bo'yicha joriy kvota haftasi (dushanba). */
export const currentWeek = (now: number = Date.now()) => weekStart(tashkentDate(now));

export const weekEndOf = (week: string) => addDays(week, 6);

/** YYYY-MM-DD dushanbami. */
export const isMonday = (isoDate: string) => /^\d{4}-\d{2}-\d{2}$/.test(isoDate) && new Date(`${isoDate}T00:00:00Z`).getUTCDay() === 1;

export const sumScores = (scores: ReadonlyArray<{ score: number }>) => scores.reduce((sum, item) => sum + item.score, 0);

export const maxTotalOf = (criteria: ReadonlyArray<Pick<EvaluationCriterion, 'maxScore'>>) => criteria.reduce((sum, item) => sum + item.maxScore, 0);

/** Butun foiz (0–100); maksimum 0 — 0. */
export function percentOf(total: number, max: number): number {
  return max > 0 ? Math.round((total * 100) / max) : 0;
}

export type ScoreTone = 'success' | 'warning' | 'danger';

/** Baho rangi: 85 % va yuqori — yaxshi, 60–84 — o'rtacha, 60 dan past — past. */
export function scoreTone(percent: number): ScoreTone {
  if (percent >= 85) return 'success';
  if (percent >= 60) return 'warning';
  return 'danger';
}

/**
 * Kvota holati: `met` — bajarildi; `behind` — joriy hafta, hali yetmaydi; `missed` — o'tgan hafta, bajarilmadi.
 * TC4: bajarilmagan operator belgilanadi.
 */
export type QuotaState = 'met' | 'behind' | 'missed';

export function quotaState(evaluated: number, target: number, week: string, now: number = Date.now()): QuotaState {
  if (evaluated >= target) return 'met';
  return week < currentWeek(now) ? 'missed' : 'behind';
}

/** Yetmaganlar oldin (kam baholangan — tepada), keyin bajarganlar; teng bo'lsa — ism bo'yicha. */
export function sortQuotaRows(rows: readonly QuotaRow[], target: number): QuotaRow[] {
  return [...rows].sort((a, b) => {
    const aMet = a.evaluated >= target ? 1 : 0;
    const bMet = b.evaluated >= target ? 1 : 0;
    return aMet - bMet || a.evaluated - b.evaluated || a.operatorName.localeCompare(b.operatorName, 'uz');
  });
}

// ── Baho formasi ────────────────────────────────────────────────────────────────

export type ScoreInput = Record<string, number | null>;

/** Har mezon uchun xato: ball kiritilmagan yoki 0–max dan tashqarida (butun son). */
export function scoreErrors(criteria: readonly EvaluationCriterion[], values: ScoreInput): Record<string, 'required' | 'range'> {
  const errors: Record<string, 'required' | 'range'> = {};
  for (const criterion of criteria) {
    const value = values[criterion.id];
    if (value === null || value === undefined || Number.isNaN(value)) errors[criterion.id] = 'required';
    else if (!Number.isInteger(value) || value < 0 || value > criterion.maxScore) errors[criterion.id] = 'range';
  }
  return errors;
}

export const commentValid = (comment: string) => {
  const length = comment.trim().length;
  return length >= COMMENT_LIMITS.min && length <= COMMENT_LIMITS.max;
};

/** Forma yig'indisi (kiritilgan ballar). */
export function formTotal(criteria: readonly EvaluationCriterion[], values: ScoreInput): number {
  return criteria.reduce((sum, criterion) => {
    const value = values[criterion.id];
    return sum + (typeof value === 'number' && Number.isFinite(value) ? value : 0);
  }, 0);
}

// ── Varaqa muharriri ─────────────────────────────────────────────────────────────

let draftSeq = 0;
export const newDraftKey = () => `new-${(draftSeq += 1).toString()}`;

export function draftFromTemplate(template: EvaluationTemplate): TemplateDraftCriterion[] {
  return template.criteria.map((criterion) => ({
    key: criterion.id,
    id: criterion.id,
    title: criterion.title,
    description: criterion.description ?? '',
    maxScore: criterion.maxScore,
  }));
}

export type CriterionError = 'titleRequired' | 'titleLength' | 'titleDuplicate' | 'descriptionLength' | 'scoreRange';

/** Mezon maydonlari xatosi (birinchisi). Takror nom — katta-kichik harfsiz. */
export function criterionError(draft: readonly TemplateDraftCriterion[], index: number): CriterionError | null {
  const item = draft[index];
  const title = item.title.trim();
  if (!title) return 'titleRequired';
  if (title.length < TEMPLATE_LIMITS.titleMin || title.length > TEMPLATE_LIMITS.titleMax) return 'titleLength';
  const key = title.toLocaleLowerCase('uz');
  if (draft.some((other, at) => at < index && other.title.trim().toLocaleLowerCase('uz') === key)) return 'titleDuplicate';
  if (item.description.trim().length > TEMPLATE_LIMITS.descriptionMax) return 'descriptionLength';
  const score = item.maxScore;
  if (score === null || !Number.isInteger(score) || score < TEMPLATE_LIMITS.scoreMin || score > TEMPLATE_LIMITS.scoreMax) return 'scoreRange';
  return null;
}

export const draftTotal = (draft: readonly TemplateDraftCriterion[]) => draft.reduce((sum, item) => sum + (item.maxScore ?? 0), 0);

export type TemplateError = 'count' | 'total' | 'criteria';

/** Varaqa xatosi: mezonlar soni (1–15), maydonlar va ballar yig'indisi (100). */
export function templateError(draft: readonly TemplateDraftCriterion[]): TemplateError | null {
  if (draft.length < TEMPLATE_LIMITS.minCriteria || draft.length > TEMPLATE_LIMITS.maxCriteria) return 'count';
  if (draft.some((_, index) => criterionError(draft, index) !== null)) return 'criteria';
  if (draftTotal(draft) !== TEMPLATE_LIMITS.total) return 'total';
  return null;
}

/** `PUT` tanasi: bo'sh izoh yuborilmaydi, yangi mezonda `id` yo'q. */
export function templateBody(version: number, draft: readonly TemplateDraftCriterion[]): SaveTemplateBody {
  return {
    version,
    criteria: draft.map((item) => {
      const description = item.description.trim();
      return {
        ...(item.id ? { id: item.id } : {}),
        title: item.title.trim(),
        ...(description ? { description } : {}),
        maxScore: item.maxScore ?? 0,
      };
    }),
  };
}

/** Qoralama saqlangan varaqadan farq qiladimi (tartib ham hisobga olinadi). */
export function draftChanged(template: EvaluationTemplate, draft: readonly TemplateDraftCriterion[]): boolean {
  const saved = templateBody(template.version, draftFromTemplate(template));
  return JSON.stringify(saved) !== JSON.stringify(templateBody(template.version, draft));
}
