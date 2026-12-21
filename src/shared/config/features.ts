/**
 * Ega qarori bilan yoqiladigan imkoniyatlar — build vaqtidagi `.env` bayrog'i (backendda bunday sozlama yo'q).
 *
 * Nazoratchi ish joyi (14-qaror): TZ 3-bo'lim jadvali nazoratchiga lid bron qilish va natija kiritishga ruxsat beradi,
 * backend ham operator yo'llarini nazoratchiga ochgan — shuning uchun sukut bo'yicha YOQILGAN. Qaror «yo'q» bo'lsa
 * `VITE_SUPERVISOR_WORKSPACE=false`: nazoratchi menyusida «Ish joyi» bandi ham, `/operator` marshruti ham bo'lmaydi
 * (nazoratchi u yerda 403 sahifani ko'radi).
 */

const OFF_VALUES = ['false', '0', 'off', 'no'];

/** Bayroq qiymati: bo'sh yoki noma'lum — yoqilgan; faqat aniq «o'chirish» qiymatlari o'chiradi. */
export function isFlagOn(value: string | null | undefined): boolean {
  return !OFF_VALUES.includes((value ?? '').trim().toLowerCase());
}

/**
 * Dev va e2e: «yo'q» qarorini brauzerda tekshirish uchun `localStorage` dagi qiymat (`on` / `off`). Production build'da
 * (`import.meta.env.DEV` — false) o'qilmaydi: u yerda faqat `.env` bayrog'i amal qiladi.
 */
export const SUPERVISOR_WORKSPACE_DEV_KEY = 'elchi.dev.supervisorWorkspace';

function devOverride(): string | null {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(SUPERVISOR_WORKSPACE_DEV_KEY);
  } catch {
    return null;
  }
}

export function resolveSupervisorWorkspace(envValue: string | undefined, override: string | null): boolean {
  if (override === 'on' || override === 'off') return override === 'on';
  return isFlagOn(envValue);
}

/** Nazoratchi operator ish joyidan foydalanadimi (menyu bandi va `/operator` marshruti). */
export const SUPERVISOR_WORKSPACE = resolveSupervisorWorkspace(import.meta.env.VITE_SUPERVISOR_WORKSPACE, devOverride());
