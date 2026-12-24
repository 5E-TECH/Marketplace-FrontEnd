/**
 * SMS kod bilan kirish rejimi (FE-107). Yoqiq — sotuvchi va optovik telefon va SMS kod bilan kiradi va o'zi ro'yxatdan
 * o'tadi; o'chiq (MVP) — hisobni superadmin ochadi, kirish telefon va parol bilan, SMS kod shakli va ro'yxat havolasi
 * ko'rinmaydi.
 *
 * Qaysi rejim: dev almashtirgichi (faqat dev/e2e) → server javobi (BE-140 `GET /auth/login-methods`) → build bayrog'i
 * `VITE_SMS_LOGIN`. Server hali javob bermagan yoki endpoint yo'q (BE-140 gacha bo'lgan backend, 404) — build bayrog'i.
 */

/** Server javobi (`LoginMethodsDto`): `{ smsLogin: boolean }`. */
export interface LoginMethods {
  smsLogin: boolean;
}

/** Javob shakli noto'g'ri bo'lsa `null` — build bayrog'i amal qiladi (taxmin qilmaymiz). */
export function parseLoginMethods(value: unknown): LoginMethods | null {
  if (typeof value !== 'object' || value === null) return null;
  const { smsLogin } = value as Record<string, unknown>;
  return typeof smsLogin === 'boolean' ? { smsLogin } : null;
}

export interface SmsLoginSources {
  /** Dev almashtirgichi (`localStorage`); production build'da doim `null`. */
  override: boolean | null;
  /** Server javobi; hali kelmagan, endpoint yo'q yoki shakli noto'g'ri — `null`/`undefined`. */
  server: LoginMethods | null | undefined;
  /** Build bayrog'i `VITE_SMS_LOGIN` (bo'sh — yoqiq). */
  env: boolean;
}

export function resolveSmsLogin({ override, server, env }: SmsLoginSources): boolean {
  if (override !== null) return override;
  if (server) return server.smsLogin;
  return env;
}
