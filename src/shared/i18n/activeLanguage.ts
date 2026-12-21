import type { Language } from '../../features/preferences/model/preferencesSlice';

/**
 * Joriy interfeys tili — React tashqarisidagi matnlar uchun (server xatosining zaxira matni, `shared/api/apiError`).
 * Manbai — `preferences` holati: til almashganda reducer shu yerga yozadi.
 */
let active: Language = 'uz';

export function setActiveLanguage(language: Language): void {
  active = language;
}

export function activeLanguage(): Language {
  return active;
}
