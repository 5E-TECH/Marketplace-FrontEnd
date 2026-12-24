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

/**
 * SMS kod bilan kirish (FE-107, ega qarori 2026-12-23): MVP da SMS o'chiq — sotuvchi va optovik ham telefon va parol
 * bilan kiradi, hisobni superadmin ochadi. Backend sozlamasi `SMS_LOGIN` (sukut — yoqiq). Frontendga uni server aytadi
 * (BE-140 `GET /auth/login-methods`); server bermasa (BE-140 gacha bo'lgan backend) — build bayrog'i `VITE_SMS_LOGIN` (bo'sh — yoqiq, `false` —
 * o'chiq). Dev va e2e: `localStorage` dagi `on` / `off` hammasidan ustun (production build'da o'qilmaydi).
 */
export const SMS_LOGIN_DEV_KEY = 'elchi.dev.smsLogin';

function smsLoginOverride(): string | null {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(SMS_LOGIN_DEV_KEY);
  } catch {
    return null;
  }
}

/** Dev almashtirgichi (`on`/`off`) — `true`/`false`; boshqa qiymat yoki yo'q — `null` (server yoki build hal qiladi). */
export function readSmsLoginOverride(override: string | null): boolean | null {
  return override === 'on' || override === 'off' ? override === 'on' : null;
}

/** Build bayrog'i: server javob bermaganda (`login-methods` yo'q yoki tarmoq xatosi) shu qiymat. */
export const SMS_LOGIN_ENV = isFlagOn(import.meta.env.VITE_SMS_LOGIN);

/** Dev almashtirgichi (faqat dev/e2e). */
export const SMS_LOGIN_OVERRIDE = readSmsLoginOverride(smsLoginOverride());
