/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  /** `true` — dev rejimi backendsiz, MSW mock'lari bilan (`.env.development`). */
  readonly VITE_API_MOCKS?: string;
  readonly VITE_SITE_URL?: string;
  /** `false` — nazoratchi ish joyi o'chiq (ega qarori «yo'q»): menyu bandi ham, `/operator` marshruti ham yo'q. */
  readonly VITE_SUPERVISOR_WORKSPACE?: string;
  /**
   * `false` — SMS kod bilan kirish o'chiq (FE-107, MVP): sotuvchi va optovik telefon va parol bilan kiradi, ro'yxat
   * yopiq. Bo'sh — yoqiq. Server `GET /auth/login-options` bersa — server javobi ustun.
   */
  readonly VITE_SMS_LOGIN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
