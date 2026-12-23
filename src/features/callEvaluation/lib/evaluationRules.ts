import { addDays, tashkentDate } from '../../../shared/lib/tashkentTime';
import {
  COMMENT_MAX,
  TEMPLATE_LIMITS,
  type CreateReviewBody,
  type QuotaRow,
  type ReviewCriterion,
  type ReviewTemplate,
  type SaveTemplateBody,
  type TemplateDraftCriterion,
} from '../model/evaluationTypes';

/**
 * Baholash qoidalari (FE-64, TEL-12) — backend BE-89 bilan bir xil: kvota haftasi (dushanba–yakshanba, Toshkent),
 * umumiy ball formulasi (`call-review-score.ts`), kvota holati, baho formasi va varaqa tekshiruvi. Mock (src/mocks) ham
 * shu funksiyalarni ishlatadi.
 */

/** Sana (YYYY-MM-DD) haftasining dushanbasi. */
export function weekStart(isoDate: string): string {
  const day = new Date(`${isoDate}T00:00:00Z`).getUTCDay();
  return addDays(isoDate, -((day + 6) % 7));
}

/** Toshkent vaqti bo'yicha joriy kvota haftasi (dushanba). */
export const currentWeek = (now: number = Date.now()) => weekStart(tashkentDate(now));

export const weekEndOf = (week: string) => addDays(week, 6);

/** Ball ko'rinishi: backend 2 xonagacha beradi — «86.5», «81», «66.67». */
export const scoreText = (value: number) => String(Math.round(value * 100) / 100);

/**
 * Umumiy ball (0–100), backend `scoreReview` bilan bir xil: Σ(ball / maxScore × og'irlik) / Σ og'irlik × 100, 2 xonagacha.
 * Masalan og'irliklar 20, 50, 30, eng yuqori ball 5, 10, 5 va ballar 4, 7, 5 → 16 + 35 + 30 = 81.
 */
export function reviewTotal(criteria: readonly ReviewCriterion[], values: ScoreInput): number {
  let weighted = 0;
  let weights = 0;
  for (const criterion of criteria) {
    const value = values[criterion.key];
    const score = typeof value === 'number' && Number.isFinite(value) ? value : 0;
    weighted += (score / criterion.maxScore) * criterion.weight;
    weights += criterion.weight;
  }
  return weights > 0 ? Math.round((weighted / weights) * 100 * 100) / 100 : 0;
}

/** Mezonning umumiy balldagi ulushi, % (og'irlik / jami og'irlik), bir xonagacha. */
export const weightShare = (weight: number, totalWeight: number) => (totalWeight > 0 ? Math.round((weight * 1000) / totalWeight) / 10 : 0);

export const totalWeightOf = (criteria: ReadonlyArray<{ weight: number | null }>) => criteria.reduce((sum, item) => sum + (item.weight ?? 0), 0);

export type ScoreTone = 'success' | 'warning' | 'danger';

/** Baho rangi (umumiy ball 0–100): 85 va yuqori — yaxshi, 60–84 — o'rtacha, 60 dan past — past. */
export function scoreTone(total: number): ScoreTone {
  if (total >= 85) return 'success';
  if (total >= 60) return 'warning';
  return 'danger';
}

/**
 * Kvota holati (backend qatori): `met` — bajarildi (`done`); `missed` — hafta tugagan, bajarilmagan (`warning`);
 * `behind` — joriy hafta, hali yetmaydi. TC4: bajarilmagan operator belgilanadi.
 */
export type QuotaState = 'met' | 'behind' | 'missed';

export const quotaStateOf = (row: Pick<QuotaRow, 'done' | 'warning'>): QuotaState => (row.done ? 'met' : row.warning ? 'missed' : 'behind');

/** Operator kvotada yo'q (shu haftada suhbat ham, baho ham yo'q) — 0 ta baho. */
export const emptyQuotaRow = (operatorId: string, required: number, closed: boolean): QuotaRow => ({
  operatorId, reviews: 0, required, done: false, missing: required, averageScore: null, answeredCalls: 0, warning: closed,
});

/** Yetmaganlar tepada (kam baholangan oldin), keyin bajarganlar; teng bo'lsa — ism bo'yicha. */
export function sortQuotaRows(rows: readonly QuotaRow[], nameOf: (operatorId: string) => string): QuotaRow[] {
  return [...rows].sort((a, b) => Number(a.done) - Number(b.done) || a.reviews - b.reviews || nameOf(a.operatorId).localeCompare(nameOf(b.operatorId), 'uz'));
}

/** Backend kvota ro'yxatiga faqat suhbat yoki baho bo'lgan operatorni qo'yadi: ID → ism (ro'yxatda yo'q — «#ID»). */
export const operatorLabel = (names: ReadonlyMap<string, string>, operatorId: string) => names.get(operatorId) ?? `#${operatorId}`;

// ── Baho formasi ────────────────────────────────────────────────────────────────

/** Mezon kaliti → kiritilgan ball (bo'sh — null). */
export type ScoreInput = Record<string, number | null>;

/** Har mezon uchun xato: ball kiritilmagan yoki 0–maxScore dan tashqarida (butun son). */
export function scoreErrors(criteria: readonly ReviewCriterion[], values: ScoreInput): Record<string, 'required' | 'range'> {
  const errors: Record<string, 'required' | 'range'> = {};
  for (const criterion of criteria) {
    const value = values[criterion.key];
    if (value === null || value === undefined || Number.isNaN(value)) errors[criterion.key] = 'required';
    else if (!Number.isInteger(value) || value < 0 || value > criterion.maxScore) errors[criterion.key] = 'range';
  }
  return errors;
}

export const commentValid = (comment: string) => comment.trim().length <= COMMENT_MAX;

/** `POST /calls/{id}/review` tanasi: varaqa `id` si, har mezonga ball (varaqa tartibida), izoh — bo'sh bo'lsa yuborilmaydi. */
export function reviewBody(template: Pick<ReviewTemplate, 'id' | 'criteria'>, values: ScoreInput, comment: string): CreateReviewBody {
  const text = comment.trim();
  return {
    templateId: template.id,
    scores: template.criteria.map((criterion) => ({ key: criterion.key, score: values[criterion.key] ?? 0 })),
    ...(text ? { comment: text } : {}),
  };
}

// ── Varaqa muharriri ─────────────────────────────────────────────────────────────

let draftSeq = 0;
export const newDraftUid = () => `new-${(draftSeq += 1).toString()}`;

export function draftFromTemplate(template: Pick<ReviewTemplate, 'criteria'>): TemplateDraftCriterion[] {
  return template.criteria.map((criterion) => ({ uid: criterion.key, key: criterion.key, title: criterion.title, weight: criterion.weight, maxScore: criterion.maxScore }));
}

export type CriterionError = 'titleRequired' | 'titleLength' | 'titleDuplicate' | 'weightRange' | 'maxScoreRange';

const inRange = (value: number | null, min: number, max: number) => value !== null && Number.isInteger(value) && value >= min && value <= max;

/** Mezon maydonlari xatosi (birinchisi). Takror nom — katta-kichik harfsiz (kalit nomdan yasaladi). */
export function criterionError(draft: readonly TemplateDraftCriterion[], index: number): CriterionError | null {
  const item = draft[index];
  const title = item.title.trim();
  if (!title) return 'titleRequired';
  if (title.length < TEMPLATE_LIMITS.titleMin || title.length > TEMPLATE_LIMITS.titleMax) return 'titleLength';
  const same = title.toLocaleLowerCase('uz');
  if (draft.some((other, at) => at < index && other.title.trim().toLocaleLowerCase('uz') === same)) return 'titleDuplicate';
  if (!inRange(item.weight, TEMPLATE_LIMITS.weightMin, TEMPLATE_LIMITS.weightMax)) return 'weightRange';
  if (!inRange(item.maxScore, TEMPLATE_LIMITS.maxScoreMin, TEMPLATE_LIMITS.maxScoreMax)) return 'maxScoreRange';
  return null;
}

export type TemplateError = 'count' | 'criteria';

/** Varaqa xatosi: mezonlar soni (1–20) va maydonlar. Og'irliklar yig'indisi istalgan — ulush og'irlik / jami. */
export function templateError(draft: readonly TemplateDraftCriterion[]): TemplateError | null {
  if (draft.length < TEMPLATE_LIMITS.minCriteria || draft.length > TEMPLATE_LIMITS.maxCriteria) return 'count';
  if (draft.some((_, index) => criterionError(draft, index) !== null)) return 'criteria';
  return null;
}

/** Kirill → lotin (kalit uchun): rus va o'zbek kirill harflari. */
const LATIN: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n',
  о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '',
  э: 'e', ю: 'yu', я: 'ya', ў: 'o', қ: 'q', ғ: 'g', ҳ: 'h',
};

/**
 * Yangi mezon kaliti (backend: `^[a-z][a-z0-9_]{0,39}$`, varaqada takrorlanmaydi): nomdan — «Manzilni tekshirish» →
 * `manzilni_tekshirish`; band bo'lsa `_2`, `_3`; nomdan harf chiqmasa — `mezon`.
 */
export function criterionKey(title: string, taken: ReadonlySet<string>): string {
  const latin = [...title.toLowerCase()].map((char) => LATIN[char] ?? char).join('').normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  let base = latin.replace(/[‘’ʻʼ'`]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (!/^[a-z]/.test(base)) base = base ? `m_${base}` : 'mezon';
  base = base.slice(0, TEMPLATE_LIMITS.keyMax).replace(/_+$/, '');
  let key = base;
  for (let n = 2; taken.has(key); n += 1) {
    const suffix = `_${n.toString()}`;
    key = `${base.slice(0, TEMPLATE_LIMITS.keyMax - suffix.length).replace(/_+$/, '')}${suffix}`;
  }
  return key;
}

/** `PUT /admin/call-review-template` tanasi: mavjud mezon kaliti saqlanadi, yangisiga nomdan kalit yasaladi. */
export function templateBody(draft: readonly TemplateDraftCriterion[]): SaveTemplateBody {
  const taken = new Set(draft.flatMap((item) => (item.key ? [item.key] : [])));
  return {
    criteria: draft.map((item) => {
      const title = item.title.trim();
      let key = item.key;
      if (!key) {
        key = criterionKey(title, taken);
        taken.add(key);
      }
      return { key, title, weight: item.weight ?? 0, maxScore: item.maxScore ?? 0 };
    }),
  };
}
