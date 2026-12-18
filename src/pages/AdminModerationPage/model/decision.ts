import type { AdminProductListItem } from '../../../features/adminProducts/model/adminProductTypes';
import { checklistProgress, type ChecklistItem } from '../../../features/moderationRules/lib/moderationRules';

/** Admin belgilagan bandlar va sabab — mahsulot almashganda tozalanadi. */
export interface DecisionState {
  checks: Record<string, boolean>;
  reason: string;
}

export const emptyDecision = (): DecisionState => ({ checks: {}, reason: '' });

/**
 * Qo'llanadigan bandlar va nechtasi belgilangan: tasdiqlash faqat hammasi belgilansa (6.1) va mahsulot toifasi
 * taqiqlangan ro'yxatda bo'lmasa (FE-45). Bandlar — `moderationChecklist` (taqiqlar va reklama qoidalari ro'yxatidan).
 */
export const decisionProgress = (checklist: readonly ChecklistItem[], state: DecisionState) => checklistProgress(checklist, state.checks);

/** Navbat tartibi: optovik yuborgan vaqt bo'yicha, eng eskisi tepada (admin-moderatsiya). */
export const submittedAt = (product: AdminProductListItem) => product.submittedAt ?? product.updatedAt;
