const ACCESS_TOKEN_KEY = 'elchi_access_token';
const AUTH_NOTICE_KEY = 'elchi_auth_notice';
/** Cookie sessiya belgisi: sahifa yangilanganda sessiyani `/auth/me` bilan tiklash uchun. Token emas. */
const COOKIE_SESSION_KEY = 'elchi_cookie_session';
const MAX_TOKEN_LENGTH = 16_384;
/**
 * Eski «Nomidan kirish» yozuvi (EQ-40, 2026-12-22: imkoniyat olib tashlandi, backend BE-138 bunday tokenni 401 qiladi).
 * Endi o'qilmaydi — faqat yangi versiya ochilganda tabda qolib ketgan bo'lsa o'chiriladi.
 */
const LEGACY_IMPERSONATION_KEY = 'elchi_impersonation';

function isValidStoredToken(value: string | null): value is string {
  return Boolean(value && value.length <= MAX_TOKEN_LENGTH && !/\s/.test(value));
}

export const authStorage = {
  getAccessToken(): string | null {
    try {
      const accessToken = sessionStorage.getItem(ACCESS_TOKEN_KEY);

      if (isValidStoredToken(accessToken)) {
        return accessToken;
      }

      sessionStorage.removeItem(ACCESS_TOKEN_KEY);
      localStorage.removeItem(ACCESS_TOKEN_KEY);
      return null;
    } catch {
      return null;
    }
  },

  setAccessToken(accessToken: string): void {
    if (!isValidStoredToken(accessToken)) {
      throw new Error('Access token formati noto‘g‘ri');
    }

    try {
      sessionStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
      sessionStorage.removeItem(COOKIE_SESSION_KEY);
      localStorage.removeItem(ACCESS_TOKEN_KEY);
    } catch {
      throw new Error('Sessiyani brauzerda saqlab bo‘lmadi');
    }
  },

  hasCookieSession(): boolean {
    try {
      return sessionStorage.getItem(COOKIE_SESSION_KEY) === '1';
    } catch {
      return false;
    }
  },

  setCookieSession(): void {
    try {
      sessionStorage.setItem(COOKIE_SESSION_KEY, '1');
      sessionStorage.removeItem(ACCESS_TOKEN_KEY);
      localStorage.removeItem(ACCESS_TOKEN_KEY);
    } catch {
      throw new Error('Sessiyani brauzerda saqlab bo‘lmadi');
    }
  },

  /**
   * Bir martalik tozalash (EQ-40): eski versiyada «Nomidan kirish» ochiq qolgan tabda yozuv qolgan bo'lishi mumkin.
   * U o'qilmaydi va o'chiriladi — tab adminning o'z sessiyasi (`elchi_access_token` yoki cookie belgisi) bilan ochiladi.
   */
  dropLegacyImpersonation(): void {
    try {
      sessionStorage.removeItem(LEGACY_IMPERSONATION_KEY);
    } catch {
      // Storage bloklangan bo‘lsa o'qilmaydigan yozuv zarar qilmaydi.
    }
  },

  clear(): void {
    try {
      sessionStorage.removeItem(COOKIE_SESSION_KEY);
      sessionStorage.removeItem(ACCESS_TOKEN_KEY);
      localStorage.removeItem(ACCESS_TOKEN_KEY);
    } catch {
      // Storage bloklangan bo‘lsa Redux sessiyasi baribir tozalanadi.
    }
  },

  setNotice(notice: string): void {
    try {
      sessionStorage.setItem(AUTH_NOTICE_KEY, notice);
    } catch {
      // Xabar saqlanmasa auth jarayoniga ta’sir qilmaydi.
    }
  },

  consumeNotice(): string | null {
    try {
      const notice = sessionStorage.getItem(AUTH_NOTICE_KEY);
      sessionStorage.removeItem(AUTH_NOTICE_KEY);
      return notice;
    } catch {
      return null;
    }
  },
};
