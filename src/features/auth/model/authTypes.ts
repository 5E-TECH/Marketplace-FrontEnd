export interface LoginCredentials {
  phone: string;
  password: string;
}

export interface LoginResponse {
  /**
   * `null` — backend tokenni tanada bermadi (`AUTH_TOKENS_IN_BODY=false`):
   * sessiya faqat HttpOnly cookie'da, JS token ko'rmaydi va saqlamaydi.
   */
  accessToken: string | null;
}

/**
 * Lid-sotuv modelidagi 8 rol (BE-05). Eski SELLER, OPERATOR va BUYER yo'q:
 * mijoz tizim foydalanuvchisi emas, do'kon xodimi o'rnini lid operatori oldi.
 * Rollar OpenAPI'ga chiqmaydi, shuning uchun ro'yxat shu yerda yagona.
 */
export const USER_ROLES = [
  'AFFILIATE',
  'WHOLESALER',
  'OPERATOR_LEAD',
  'SUPERVISOR',
  'WAREHOUSE',
  'FINANCE',
  'ADMIN',
  'SUPERADMIN',
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export function isUserRole(value: unknown): value is UserRole {
  return typeof value === 'string' && (USER_ROLES as readonly string[]).includes(value);
}

/** BE-26 (`two-factor.gate`): parol va ilovadagi kod bilan kiradigan rollar (`ADMIN_2FA=on` bo'lganda). */
export const TWO_FACTOR_ROLES: readonly UserRole[] = ['ADMIN', 'SUPERADMIN', 'FINANCE'];

export interface AuthUser {
  id: string;
  role: UserRole;
  name: string;
  phone: string;
  email: string | null;
  avatarUrl: string | null;
  isActive: boolean;
  isDeleted: boolean;
  isBlocked: boolean;
  /** Taklif (fe-15 §15): oxirgi rol o'zgarishi — «Rolingiz o‘zgardi» sahifasidagi «O‘zgartirdi» qatori. */
  roleChange?: RoleChangeInfo | null;
  /** Taklif (fe-15 §15): operator jamoasi — «Jamoa: nazoratchi Rustam Q.». */
  team?: { supervisorName: string } | null;
  /**
   * BE-90 (OPR-10): profil tili — interfeys shu tilda ochiladi, operator lid kartasidagi skript ham shu tilda.
   * Yo'q — backend maydonni bermadi (eski versiya): til faqat brauzerda saqlanadi va serverga yuborilmaydi.
   */
  language?: UserLanguage;
  /**
   * Taklif (fe-57 §1): operator turi — `INDEPENDENT` — YaTT operator (ariza va shartnoma bilan, «Kabinetim»);
   * maydon yo'q yoki `STAFF` — shtatdagi operator (ish joyi darhol ochiq).
   */
  operatorKind?: 'STAFF' | 'INDEPENDENT';
}

/** BE-90: profil tillari (`identity.users.language`, sukut `uz`). Interfeysdagi `en` — faqat brauzerda. */
export const USER_LANGUAGES = ['uz', 'ru'] as const;

export type UserLanguage = (typeof USER_LANGUAGES)[number];

export function isUserLanguage(value: unknown): value is UserLanguage {
  return value === 'uz' || value === 'ru';
}

/** Rol o'zgarishi: `before` — `null`, agar oldin frontend bilmagan rol bo'lgan («Noma’lum rol»). */
export interface RoleChangeInfo {
  before: UserRole | null;
  after: UserRole;
  at: string | null;
  by: { name: string; role: UserRole | null } | null;
}

/** `PATCH /auth/profile` — barcha maydon ixtiyoriy (UpdateProfileDto). */
export interface UpdateAuthProfilePayload {
  name?: string;
  phone?: string;
  avatarUrl?: string;
  password?: string;
  /** BE-90: `uz` | `ru`; boshqa qiymat — 400. */
  language?: UserLanguage;
}

export interface AuthSession extends LoginResponse {
  /** `null` — rol noma'lum: sessiya bor, profilni `/auth/me` qayta tekshiradi. */
  user: AuthUser | null;
}

/**
 * BE-26 (FE-27): admin, superadmin va moliya — paroldan keyin sessiya o'rniga 2FA bosqichi. `token` — 5 daqiqalik
 * `challengeToken` (sessiya emas); keyingi qadamlar shu bilan.
 */
export interface TwoFactorChallenge {
  token: string;
  /** 2FA hali ulanmagan (birinchi kirish yoki superadmin tiklagan) — avval QR bilan ulash (umumiy-2fa-ulash). */
  setupRequired: boolean;
  /** Parol kiritilgan raqam — karta va zaxira kodlar faylida. */
  phone: string;
  /** Taklif (fe-27 §2): kim kirayapti — «Nodira K. · Admin»; kelmasa karta telefonni ko'rsatadi. */
  user: { name: string; role: UserRole } | null;
  /** Taklif (fe-27 §2): superadmin tiklagan — «2FA tiklandi» xabari. */
  reset: { by: string; at: string } | null;
}

/** Parol bosqichi natijasi: sessiya ochildi yoki 2FA kerak. */
export type LoginResult = { kind: 'session'; session: AuthSession } | { kind: 'challenge'; challenge: TwoFactorChallenge };

/** `POST /auth/2fa/setup`: QR shu `otpauthUrl` dan chiziladi, `secret` — qo'lda kiritish uchun kalit. */
export interface TwoFactorSetup {
  secret: string;
  otpauthUrl: string;
}
/**
 * Kirish sessiyasi (`GET /auth/sessions`). Backend hozir faqat `id, createdAt, expiresAt, active` beradi va `current` doim
 * `false` (taklif: docs/api-taklif/tuzatish-audit-sessiyalar.md — joriy sessiya, qurilma va IP). Taklif maydoni kelmasa — `null`.
 */
export interface AuthDeviceSession {
  id: string;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  current: boolean;
}

/** `POST /admin/users/:id/impersonate` natijasi (15 daqiqalik, refresh qilinmaydigan token). */
export interface ImpersonationGrant {
  token: string;
  expiresAt: string;
  user: { id: string; name: string; role: UserRole };
}

/** Faol "nomidan kirish": tugaganda admin sessiyasi va sahifasi tiklanadi. */
export interface ImpersonationSession extends ImpersonationGrant {
  returnTo: string;
  admin: { accessToken: string | null; cookieSession: boolean };
}

export type ImpersonationEndReason = 'exited' | 'expired';
