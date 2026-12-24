import { db } from './db';
import { digitsOf, type MockAccount } from './fixtures/users';
import { mockOfferNeverAccepted } from './legalStore';
import { fail } from './utils';

/**
 * BE-140 (FE-107) `SMS_LOGIN`: o'chiq — sotuvchi va optovik telefon va parol bilan kiradi, hisobni superadmin ochadi;
 * SMS kod, ro'yxat va tiklash yo'llari 409 `SMS_LOGIN_DISABLED`. Mock sozlamasi — `db.loginMethods.smsLogin` (sukut yoqiq).
 * Backend: `apps/identity-service/src/password-login/*`, gateway `CurrentRoleGuard` (`AllowAccountGate`).
 */
export const SMS_LOGIN_ROLES: readonly string[] = ['AFFILIATE', 'WHOLESALER'];

export const smsLoginOn = () => db.loginMethods.smsLogin;

export const SMS_LOGIN_DISABLED_MESSAGE = 'SMS kod vaqtincha o‘chiq — telefon va parol bilan kiring. Hisob va parolni administrator beradi';

/** SMS o'chiq — SMS yo'li yopiq (hamma raqamga bir xil); yoqiq — `null`. */
export const smsClosed = (message = SMS_LOGIN_DISABLED_MESSAGE) => (smsLoginOn() ? null : fail(409, 'SMS_LOGIN_DISABLED', message));

/** Parol yo'llari (hisob ochish, parolni almashtirish) faqat SMS o'chiq rejimda. */
export const smsOpen = () => (smsLoginOn() ? fail(409, 'SMS_LOGIN_ENABLED', 'Sotuvchi va optovik SMS kod bilan kiradi — parol ishlatilmaydi') : null);

/** SMS yoqiq rejimda SMS o'chiq paytda berilgan parol ishlamaydi (401). */
export const passwordClosed = (account: MockAccount) => smsLoginOn() && SMS_LOGIN_ROLES.includes(account.role) && account.password !== undefined;

/** Vaqtinchalik parol almashtirilishi shartmi (faqat SMS o'chiq rejimda; `/auth/me` `mustChangePassword`). */
export const passwordChangeRequired = (account: MockAccount) => !smsLoginOn() && SMS_LOGIN_ROLES.includes(account.role) && account.mustChangePassword === true;

export type MockAccountGate = 'PASSWORD_CHANGE_REQUIRED' | 'OFFER_NOT_ACCEPTED';

/** Hisob to'liq ochilmaguncha qolgan qadam: avval parol, keyin (sotuvchi) oferta — SMS o'chiq yoki superadmin ochgan. */
export function mockAccountGate(account: MockAccount): MockAccountGate | null {
  if (passwordChangeRequired(account)) return 'PASSWORD_CHANGE_REQUIRED';
  if (account.role !== 'AFFILIATE' || (smsLoginOn() && !account.accountOpenedAt)) return null;
  return mockOfferNeverAccepted(account) ? 'OFFER_NOT_ACCEPTED' : null;
}

/** Gateway `GATE_ERRORS`. */
export const gateDenied = (gate: MockAccountGate) =>
  gate === 'PASSWORD_CHANGE_REQUIRED'
    ? fail(403, 'PASSWORD_CHANGE_REQUIRED', 'Avval vaqtinchalik parolni almashtiring')
    : fail(403, 'OFFER_NOT_ACCEPTED', 'Avval sotuvchi ofertasi va rozilikni qabul qiling');

/** `@AllowAccountGate` yo'llari (gateway): `METHOD /path` → qaysi qadamlarda ochiq. */
const GATE_OPEN: Record<string, readonly MockAccountGate[]> = {
  'GET /auth/me': ['PASSWORD_CHANGE_REQUIRED', 'OFFER_NOT_ACCEPTED'],
  'POST /auth/password/change': ['PASSWORD_CHANGE_REQUIRED', 'OFFER_NOT_ACCEPTED'],
  'POST /auth/logout': ['PASSWORD_CHANGE_REQUIRED', 'OFFER_NOT_ACCEPTED'],
  'GET /affiliate/profile': ['OFFER_NOT_ACCEPTED'],
  'POST /affiliate/agreements': ['OFFER_NOT_ACCEPTED'],
};

export const gateAllows = (method: string, path: string, gate: MockAccountGate) => GATE_OPEN[`${method} ${path}`]?.includes(gate) ?? false;

/**
 * BE-140 urinishlar chegarasi (SMS o'chiq rejimda): raqam bo'yicha ketma-ket 10 xato → 15 daqiqa 429 `RATE_LIMITED`
 * (`retryAfterSeconds`, `Retry-After`). Ro'yxatda yo'q raqam ham shunday. Kirish va parolni almashtirish — alohida hisob.
 */
const MAX_FAILED = 10;
const BLOCK_SECONDS = 900;
type Purpose = 'LOGIN' | 'CHANGE';
const keyOf = (phone: string, purpose: Purpose) => `${purpose}:${digitsOf(phone)}`;

/** Urinish band qilinadi: 0 — tekshirish mumkin, aks holda blok tugashigacha soniya. */
export function reserveMockPasswordAttempt(phone: string, purpose: Purpose, now = Date.now()): number {
  const attempts = db.passwordAttempts;
  const key = keyOf(phone, purpose);
  const state = attempts.get(key) ?? { failed: 0, blockedUntil: null };
  if (state.blockedUntil !== null && state.blockedUntil > now) return Math.max(1, Math.ceil((state.blockedUntil - now) / 1000));
  if (state.blockedUntil !== null) Object.assign(state, { failed: 0, blockedUntil: null });
  state.failed += 1;
  if (state.failed >= MAX_FAILED) state.blockedUntil = now + BLOCK_SECONDS * 1000;
  attempts.set(key, state);
  return 0;
}

export function clearMockPasswordAttempts(phone: string, purposes: readonly Purpose[] = ['LOGIN', 'CHANGE']): void {
  for (const purpose of purposes) db.passwordAttempts.delete(keyOf(phone, purpose));
}

export const passwordAttemptsBlocked = (seconds: number) =>
  fail(429, 'RATE_LIMITED', 'Ko‘p marta noto‘g‘ri parol kiritildi — birozdan keyin qayta urining', { 'Retry-After': String(seconds) }, { retryAfterSeconds: seconds });
