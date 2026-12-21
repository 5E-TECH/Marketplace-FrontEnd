import type { LegalType } from '../model/legalTypes';
import type { LegalDraft } from './legalRules';

/**
 * Qoralama serverda saqlanmaydi (backendda qoralama yo'q — taklif fe-49 §4): «Saqlash» uni shu brauzerda saqlaydi,
 * e'lon qilinmaguncha hech kimga ko'rinmaydi. Kalit — hujjat turi bo'yicha.
 */
const KEY = (type: LegalType) => `elchi.legalDraft.${type}`;

const isDraft = (value: unknown, type: LegalType): value is LegalDraft => {
  if (typeof value !== 'object' || value === null) return false;
  const draft = value as Partial<LegalDraft>;
  return draft.type === type && typeof draft.version === 'string' && Array.isArray(draft.summary) && Array.isArray(draft.sections) && typeof draft.openedAt === 'string';
};

export function loadLegalDraft(type: LegalType): LegalDraft | null {
  try {
    const raw = window.localStorage.getItem(KEY(type));
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    return isDraft(value, type) ? value : null;
  } catch {
    return null;
  }
}

export function saveLegalDraft(draft: LegalDraft): boolean {
  try {
    window.localStorage.setItem(KEY(draft.type), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function removeLegalDraft(type: LegalType): void {
  try {
    window.localStorage.removeItem(KEY(type));
  } catch {
    // saqlab bo'lmasa — o'chiradigan narsa ham yo'q
  }
}
