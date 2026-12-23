import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { AccountLock } from '../lib/accountLock';
import type { SessionReplaced } from '../lib/boundDevice';
import { authStorage } from '../lib/authStorage';
import type { AuthUser, LoginResponse, UserRole } from './authTypes';

interface AuthState {
  sessionVersion: number;
  accessToken: string | null;
  /** Token tanada kelmagan, sessiya HttpOnly cookie'da. */
  cookieSession: boolean;
  user: AuthUser | null;
  /**
   * Foydalanuvchi o'zi «Chiqish» bosdi: login sahifasi oldingi sahifani eslab
   * qolmaydi — keyingi kirgan (boshqa) odam o'z bosh sahifasiga tushadi.
   * Sessiya muddati tugaganda `false`: o'sha foydalanuvchi o'z sahifasiga qaytadi.
   */
  manualLogout: boolean;
  /**
   * Sessiya tugadi (refresh ham 401), lekin foydalanuvchi ma'lum: sahifa yopilmaydi,
   * ustida qayta kirish oynasi chiqadi — kiritilgan ish yo'qolmaydi (umumiy-sessiya §1–2).
   */
  sessionExpired: boolean;
  /**
   * Hisob yopildi (FE-15, umumiy-sessiya 6–8): admin blokladi yoki nazoratchi nofaol qildi. Tokenlar o'chgan;
   * sahifa ochiq bo'lsa ustida «Hisobingiz bloklandi» oynasi, aks holda karkassiz sahifa.
   */
  accountLock: AccountLock | null;
  /** Shu odamning roli o'zgardi (umumiy-sessiya 9): «Rolingiz o‘zgardi» sahifasi, «Ish joyini ochish» gacha. */
  roleChange: { before: UserRole | null; after: UserRole } | null;
  /**
   * Hisobga boshqa qurilmadan kirildi (FE-69, umumiy-sessiya 11; taklif BE-94 `SESSION_REPLACED`): tokenlar o'chgan,
   * foydalanuvchi joyida — sahifa o'rniga karkassiz «Hisobingizga boshqa qurilmadan kirildi».
   */
  sessionReplaced: SessionReplaced | null;
  /** Qayta kirish oynasi nima uchun ochildi: `DEVICE` — «Shu qurilmada davom etish» (boshqa qurilma chiqadi). */
  reloginReason: 'DEVICE' | null;
  /**
   * Bu tabda oxirgi ko'rilgan hisob (`role: null` — noma'lum rol): qayta kirgach roli boshqa bo'lsa — rol o'zgargan.
   * Sessiya tugaganda saqlanadi (backend rol o'zgarganda sessiyalarni bekor qiladi), qo'lda chiqishda o'chadi.
   */
  knownAccount: { id: string; role: UserRole | null } | null;
}

// «Nomidan kirish» olib tashlandi (EQ-40): eski versiyadan qolgan yozuv o'qilmaydi va ishga tushishda o'chiriladi —
// tab adminning o'z sessiyasi bilan ochiladi.
authStorage.dropLegacyImpersonation();
const persistedAccessToken = authStorage.getAccessToken();
const persistedCookieSession = !persistedAccessToken && authStorage.hasCookieSession();

const initialState: AuthState = {
  sessionVersion: 0,
  accessToken: persistedAccessToken,
  cookieSession: persistedCookieSession,
  user: null,
  manualLogout: false,
  sessionExpired: false,
  accountLock: null,
  roleChange: null,
  sessionReplaced: null,
  reloginReason: null,
  knownAccount: null,
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    authenticated(state, action: PayloadAction<LoginResponse>) {
      state.sessionVersion += 1;
      state.accessToken = action.payload.accessToken;
      state.cookieSession = action.payload.accessToken === null;
      state.user = null;
      state.manualLogout = false;
      state.sessionExpired = false;
      state.accountLock = null;
      state.sessionReplaced = null;
      state.reloginReason = null;
    },
    /**
     * Token yangilandi (refresh cookie orqali). Bu login emas — yuklangan
     * foydalanuvchi ma'lumoti saqlanib qoladi, aks holda kabinet har
     * yangilanishda "profil olinmadi" holatiga tushardi.
     */
    accessTokenRefreshed(state, action: PayloadAction<LoginResponse>) {
      // Cookie rejimida refresh token qaytarmaydi — cookie'ni server yangilaydi.
      // Backend shu rejimga o'tgan bo'lsa, eski (muddati o'tgan) token ham
      // tashlanadi, aks holda qayta yuborilgan so'rovga yana qo'shilib 401 berardi.
      state.accessToken = action.payload.accessToken;
      state.cookieSession = action.payload.accessToken === null;
    },
    currentUserLoaded(state, action: PayloadAction<AuthUser>) {
      const { id, role } = action.payload;
      const known = state.knownAccount;
      if (known?.id === id && known.role !== role) state.roleChange = { before: known.role, after: role };
      state.knownAccount = { id, role };
      state.user = action.payload;
    },
    /** Backend frontend bilmagan rol qaytardi (UnknownRoleShell): keyin rol berilsa — «Oldin: Noma’lum rol». */
    unknownRoleSeen(state, action: PayloadAction<string | null>) {
      if (action.payload) state.knownAccount = { id: action.payload, role: null };
    },
    roleChangeSeen(state) {
      state.roleChange = null;
    },
    /** `remote` — boshqa tabda chiqildi; bu tab xabarni qayta tarqatmaydi. */
    loggedOut(state, action: PayloadAction<{ manual?: boolean; remote?: boolean } | undefined>) {
      state.manualLogout = action.payload?.manual === true;
      state.sessionExpired = false;
      state.accountLock = null;
      state.roleChange = null;
      state.sessionReplaced = null;
      state.reloginReason = null;
      if (state.manualLogout) state.knownAccount = null;
      state.sessionVersion += 1;
      state.accessToken = null;
      state.cookieSession = false;
      state.user = null;
    },
    /** Refresh ham rad etildi: tokenlar o'chadi, foydalanuvchi va sahifa joyida qoladi. */
    sessionExpired(state) {
      if (!state.user) return;
      state.sessionVersion += 1;
      state.accessToken = null;
      state.cookieSession = false;
      state.sessionExpired = true;
    },
    /**
     * Hisob yopildi: tokenlar o'chadi, foydalanuvchi joyida — sahifa ustida oyna (u bo'lmasa — karkassiz sahifa).
     * Ochiq «Sessiya tugadi» oynasi o'rniga chiqadi.
     */
    accountLocked(state, action: PayloadAction<AccountLock>) {
      state.sessionVersion += 1;
      state.accessToken = null;
      state.cookieSession = false;
      state.sessionExpired = false;
      state.sessionReplaced = null;
      state.reloginReason = null;
      state.accountLock = action.payload;
    },
    /**
     * Boshqa qurilmadan kirildi (FE-69): tokenlar o'chadi, foydalanuvchi joyida — karkassiz sahifa. Ochiq «Sessiya tugadi»
     * oynasi o'rniga chiqadi.
     */
    sessionReplacedOnDevice(state, action: PayloadAction<SessionReplaced>) {
      state.sessionVersion += 1;
      state.accessToken = null;
      state.cookieSession = false;
      state.sessionExpired = false;
      state.reloginReason = null;
      state.sessionReplaced = action.payload;
    },
    /**
     * «Shu qurilmada davom etish»: sahifa qaytadi, ustida qayta kirish oynasi — kirilgach server shu qurilmani bog'laydi,
     * boshqasi chiqadi. Foydalanuvchi noma'lum bo'lsa — kirish sahifasi (`ProtectedRoute`).
     */
    continuedOnThisDevice(state) {
      state.sessionReplaced = null;
      state.sessionExpired = Boolean(state.user);
      state.reloginReason = state.user ? 'DEVICE' : null;
    },
    /** Oynada o'sha foydalanuvchi qayta kirdi — sahifa qayta yuklanmaydi. */
    sessionRestored(state, action: PayloadAction<LoginResponse>) {
      state.sessionVersion += 1;
      state.accessToken = action.payload.accessToken;
      state.cookieSession = action.payload.accessToken === null;
      state.sessionExpired = false;
      state.manualLogout = false;
      state.sessionReplaced = null;
      state.reloginReason = null;
    },
  },
  selectors: {
    selectIsAuthenticated: (state) => Boolean(state.accessToken) || state.cookieSession,
    selectAuthUser: (state) => state.user,
    selectManualLogout: (state) => state.manualLogout,
    selectSessionExpired: (state) => state.sessionExpired,
    selectAccountLock: (state) => state.accountLock,
    selectRoleChange: (state) => state.roleChange,
    selectSessionReplaced: (state) => state.sessionReplaced,
    selectReloginReason: (state) => state.reloginReason,
  },
});

export const {
  accessTokenRefreshed,
  accountLocked,
  authenticated,
  continuedOnThisDevice,
  currentUserLoaded,
  loggedOut,
  roleChangeSeen,
  sessionExpired,
  sessionReplacedOnDevice,
  sessionRestored,
  unknownRoleSeen,
} = authSlice.actions;
export const {
  selectAccountLock,
  selectAuthUser,
  selectIsAuthenticated,
  selectManualLogout,
  selectReloginReason,
  selectRoleChange,
  selectSessionExpired,
  selectSessionReplaced,
} = authSlice.selectors;
export const authReducer = authSlice.reducer;
