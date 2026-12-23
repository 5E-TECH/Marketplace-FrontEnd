import { http, HttpResponse } from 'msw';
import { digitsOf, findMockUser, mockTokenFor, registerMockAffiliate, type MockAccount } from '../fixtures/users';
import { isUzMobileNumber } from '../../shared/lib/phone';
import { API, fail, ok } from '../utils';
import { accountLockResponse, sessionCookie } from './auth';
import { recordMockRegistration } from './sellerProfile';
import { saveSelfWholesaler, validateRequisites } from './wholesalerCabinet';
import { currentLegalRow, mockNowOf } from '../legalStore';
import { db } from '../db';
import { isRemoteRequest, remoteDenied, remoteGated } from '../remoteWork';

/**
 * Sotuvchi SMS kodi (FE-04; backend BE-06 hali yo'q — taklif: docs/api-taklif/fe-04-sotuvchi.md).
 * Qoidalar SOT-1 dagidek: kod 5 daqiqa, 3 xato → 15 daqiqa blok, qayta yuborilsa eski kod bekor.
 *
 * Mock'da kod doim `123456`. Maxsus raqam: 900000066 — SMS kechikmoqda (provayder javob bermadi).
 */
export const MOCK_OTP_CODE = '123456';
export const MOCK_DELAYED_SMS_PHONE = '900000066';

const CODE_TTL_MS = 5 * 60_000;
const BLOCK_MS = 15 * 60_000;
const MAX_ATTEMPTS = 3;

interface OtpState {
  purpose: 'REGISTER' | 'LOGIN';
  expiresAt: number;
  attempts: number;
  blockedUntil: number;
}

const otp = new Map<string, OtpState>();
const registrationTokens = new Map<string, string>();

export function resetMockOtp(): void {
  otp.clear();
  registrationTokens.clear();
}

/** Kabinetga SMS bilan faqat sotuvchi va optovik kiradi; xodimlar — parol bilan. */
/** SMS bilan kirish: sotuvchi, optovik va (taklif fe-57 §2) YaTT operator; xodimlar — parol bilan. */
const canUseSms = (account: MockAccount) => account.role === 'AFFILIATE' || account.role === 'WHOLESALER' || account.operatorKind === 'INDEPENDENT';

/** Ro'yxat tokeni egasining telefoni (9 raqam) — YaTT operator ro'yxati (FE-57) ham shu SMS tokenidan foydalanadi. */
export const registrationDigitsOf = (token: unknown): string | null => (typeof token === 'string' ? registrationTokens.get(token) ?? null : null);

export function consumeRegistrationToken(token: string): void {
  registrationTokens.delete(token);
}

const blocked = (state: OtpState | undefined) => (state && state.blockedUntil > Date.now() ? state : null);

const retryAfter = (state: OtpState) => Math.max(1, Math.ceil((state.blockedUntil - Date.now()) / 1000));

const blockedResponse = (state: OtpState) =>
  fail(423, 'OTP_BLOCKED', 'Kod 3 marta noto‘g‘ri kiritildi', { 'Retry-After': String(retryAfter(state)) }, { retryAfterSeconds: retryAfter(state) });

/**
 * SMS kod bilan kirish o'chiq (FE-107 taklifi §4, BE-140 `SMS_LOGIN`): SMS kod va SMS ro'yxat yo'llari yopiq — 403
 * `SMS_LOGIN_DISABLED`; sotuvchi va optovik hisobini superadmin ochadi, kirish — `POST /auth/login`.
 */
const smsClosed = () => (db.loginOptions.smsLogin ? null : fail(403, 'SMS_LOGIN_DISABLED', 'SMS kod bilan kirish o‘chirilgan — telefon va parol bilan kiring'));

export const sellerAuthHandlers = [
  http.post(`${API}/auth/otp/send`, async ({ request }) => {
    const closed = smsClosed();
    if (closed) return closed;
    const body = (await request.json().catch(() => ({}))) as { phone?: unknown; purpose?: unknown };
    const digits = typeof body.phone === 'string' ? digitsOf(body.phone) : '';
    const purpose = body.purpose === 'LOGIN' ? 'LOGIN' : 'REGISTER';
    if (!isUzMobileNumber(digits)) return fail(400, 'PHONE_OPERATOR_INVALID', 'Bu raqam O‘zbekiston mobil operatoriga tegishli emas');

    const account = findMockUser(digits);
    if (purpose === 'REGISTER' && account) return fail(409, 'PHONE_ALREADY_REGISTERED', 'Bu raqam bilan hisob bor');
    if (purpose === 'LOGIN' && (!account || !canUseSms(account))) return fail(404, 'ACCOUNT_NOT_FOUND', 'Bu raqam bilan hisob topilmadi');

    const previous = blocked(otp.get(digits));
    if (previous) return blockedResponse(previous);

    // Yangi kod — eskisi bekor, urinishlar hisobi saqlanadi (sotuvchi-royxat holat 12).
    const state: OtpState = { purpose, expiresAt: Date.now() + CODE_TTL_MS, attempts: otp.get(digits)?.attempts ?? 0, blockedUntil: 0 };
    otp.set(digits, state);
    console.info(`[mock] SMS kod +998${digits}: ${MOCK_OTP_CODE}`);
    return ok({ expiresIn: Math.round(CODE_TTL_MS / 1000), delivery: digits === MOCK_DELAYED_SMS_PHONE ? 'DELAYED' : 'SENT' });
  }),

  http.post(`${API}/auth/otp/verify`, async ({ request }) => {
    const closed = smsClosed();
    if (closed) return closed;
    const body = (await request.json().catch(() => ({}))) as { phone?: unknown; code?: unknown; purpose?: unknown };
    const digits = typeof body.phone === 'string' ? digitsOf(body.phone) : '';
    const state = otp.get(digits);
    if (!state) return fail(410, 'OTP_EXPIRED', 'Kod muddati o‘tdi');
    if (blocked(state)) return blockedResponse(state);
    if (state.expiresAt <= Date.now()) return fail(410, 'OTP_EXPIRED', 'Kod muddati o‘tdi');

    if (body.code !== MOCK_OTP_CODE) {
      state.attempts += 1;
      if (state.attempts >= MAX_ATTEMPTS) {
        state.blockedUntil = Date.now() + BLOCK_MS;
        state.attempts = 0;
        return blockedResponse(state);
      }
      return fail(400, 'OTP_INVALID', 'Kod noto‘g‘ri', undefined, { attemptsLeft: MAX_ATTEMPTS - state.attempts });
    }

    otp.delete(digits);
    if (state.purpose === 'REGISTER') {
      const registrationToken = `reg.${digits}.${Date.now().toString(36)}`;
      registrationTokens.set(registrationToken, digits);
      return ok({ registrationToken });
    }
    const account = findMockUser(digits);
    if (!account) return fail(404, 'ACCOUNT_NOT_FOUND', 'Bu raqam bilan hisob topilmadi');
    // Backend: bloklangan yoki nofaol — kod yuborilmaydi (404, hisob borligi oshkor qilinmaydi). Taklif (fe-15 §15): kod
    // yuboriladi, to'g'ri kod raqam egasi ekanini isbotlagach — `ACCOUNT_BLOCKED` va sabab (karkassiz sahifa).
    const locked = accountLockResponse(account);
    if (locked) return locked;
    // BE-78: SMS kod bilan kirish ham — ruxsatsiz operatorga telefon yoki planshetda sessiya ochilmaydi.
    if (isRemoteRequest(request) && remoteGated(account)) return remoteDenied();
    return ok({ accessToken: mockTokenFor(account) }, 200, { 'Set-Cookie': sessionCookie(account) });
  }),

  http.post(`${API}/auth/register/affiliate`, async ({ request, cookies }) => {
    const closed = smsClosed();
    if (closed) return closed;
    const body = (await request.json().catch(() => ({}))) as { registrationToken?: unknown; offerVersion?: unknown; consentVersion?: unknown };
    const digits = typeof body.registrationToken === 'string' ? registrationTokens.get(body.registrationToken) : undefined;
    if (!digits) return fail(410, 'REGISTRATION_EXPIRED', 'Ro‘yxat muddati o‘tdi — SMS kodni qaytadan oling');
    // «Oferta qabul qilinmasa ro‘yxat tugamaydi» — server ham versiyasiz qabul qilmaydi.
    if (typeof body.offerVersion !== 'string' || !body.offerVersion || typeof body.consentVersion !== 'string' || !body.consentVersion) {
      return fail(400, 'OFFER_NOT_ACCEPTED', 'Oferta va rozilik qabul qilinmagan');
    }
    // Backend `registerWithDocuments`: matnsiz hujjat — 409, joriy bo'lmagan versiya — 400.
    const now = mockNowOf(cookies);
    const offer = currentLegalRow('affiliate-offer', now);
    const consent = currentLegalRow('personal-data-consent', now);
    if (!offer?.sections.length || !consent?.sections.length) return fail(409, 'OFFER_NOT_ACCEPTED', 'Sotuvchi ofertasi yoki rozilik matni hali e’lon qilinmagan — ro‘yxat ochilmagan');
    if (body.offerVersion !== offer.version || body.consentVersion !== consent.version) {
      return fail(400, 'OFFER_NOT_ACCEPTED', 'Sotuvchi ofertasi va rozilikning joriy versiyasini qabul qiling');
    }
    registrationTokens.delete(body.registrationToken as string);
    const account = findMockUser(digits) ?? registerMockAffiliate(digits);
    recordMockRegistration(account, body.offerVersion, body.consentVersion, now);
    return ok({ accessToken: mockTokenFor(account) }, 201, { 'Set-Cookie': sessionCookie(account) });
  }),

  /**
   * Optovik ro'yxati (BE-30, OPT-1): SMS token, joriy shartnoma va rozilik → WHOLESALER foydalanuvchisi va sessiya; optovik
   * yozuvi (PENDING) shu so'rovda ochiladi. Yozuv ochilmasa (STIR band) — sessiya baribir, `profileCompleted: false`.
   */
  http.post(`${API}/auth/register/wholesaler`, async ({ request, cookies }) => {
    const closed = smsClosed();
    if (closed) return closed;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    // `directorName` — taklif fe-23 §1 (real backend hozir 400 «should not exist» beradi, front usiz qayta yuboradi).
    const allowed = ['name', 'legalType', 'tin', 'directorName', 'bankName', 'bankAccount', 'bankMfo', 'address', 'description', 'registrationToken', 'contractVersion', 'consentVersion'];
    const extra = Object.keys(body).filter((key) => !allowed.includes(key));
    const problems = [...validateRequisites(body), ...extra.map((field) => ({ field, message: `property ${field} should not exist` }))];
    if (problems.length) return fail(400, 'VALIDATION_ERROR', problems[0].message, undefined, { details: problems });
    const digits = typeof body.registrationToken === 'string' ? registrationTokens.get(body.registrationToken) : undefined;
    if (!digits) return fail(410, 'REGISTRATION_EXPIRED', 'Ro‘yxat muddati o‘tdi — SMS kodni qaytadan oling');
    const now = mockNowOf(cookies);
    const contract = currentLegalRow('wholesaler-contract', now);
    const consent = currentLegalRow('personal-data-consent', now);
    if (!contract?.sections.length || !consent?.sections.length) return fail(409, 'OFFER_NOT_ACCEPTED', 'Komissiya shartnomasi yoki rozilik matni hali e’lon qilinmagan — optovik ro‘yxati ochilmagan');
    if (body.contractVersion !== contract.version || body.consentVersion !== consent.version) {
      return fail(400, 'OFFER_NOT_ACCEPTED', 'Komissiya shartnomasi va rozilikning joriy versiyasini qabul qiling');
    }
    if (findMockUser(digits)) return fail(409, 'PHONE_ALREADY_REGISTERED', 'Bu raqam bilan hisob bor');
    registrationTokens.delete(body.registrationToken as string);
    const account = registerMockAffiliate(digits, 'WHOLESALER', String(body.name).trim());
    const tinTaken = db.inbound.wholesalers.some((item) => item.tin === String(body.tin).trim() && item.status !== 'REJECTED');
    if (!tinTaken) saveSelfWholesaler(account, body);
    return HttpResponse.json(
      { accessToken: mockTokenFor(account), profileCompleted: !tinTaken, profileError: tinTaken ? 'Bu STIR bilan optovik allaqachon bor' : null },
      { status: 201, headers: { 'Set-Cookie': sessionCookie(account) } },
    );
  }),

  // Huquqiy hujjatlar (`/legal/documents/*`) — handlers/legalDocuments.ts (FE-49: versiyalar e'lon qilinadi).
];
