import axios from 'axios';
import { getApiErrorCode, getApiErrorStatus, getRetryAfterSeconds } from '../../../shared/api/apiError';
import { isIndependentOperator } from '../../operatorMarket/lib/marketRules';
import type { AuthUser } from '../model/authTypes';

/**
 * O'z parolini almashtirish (BE-140, backend #238, 2026-12-24): yagona yo'l — `POST /auth/password/change` (hozirgi parol
 * bilan, hamma rol); `PATCH /auth/profile {password}` endi hamma rolga 400 `details[password]`.
 */

type LoginUser = Pick<AuthUser, 'role' | 'operatorKind'>;

/**
 * SMS kod bilan kiradimi (backend `signsInBySms`): sotuvchi, optovik va YaTT operator (BE-80). Xodim — doim telefon va
 * parol. YaTT operator — `/auth/me` `operatorKind: 'INDEPENDENT'` (taklif fe-57 §1, `isIndependentOperator`).
 */
export function signsInBySms(user: LoginUser): boolean {
  return user.role === 'AFFILIATE' || user.role === 'WHOLESALER' || isIndependentOperator(user);
}

/**
 * «Parolni almashtirish» ko'rinadimi: xodim — ikkala rejimda; SMS kod bilan kiradiganlar — faqat SMS o'chiq rejimda (yoqiq
 * rejimda server 409 `SMS_LOGIN_ENABLED`: ular SMS kod bilan kiradi, parol ishlatilmaydi).
 */
export function ownPasswordChangeOpen(user: LoginUser, smsLogin: boolean): boolean {
  return !smsLogin || !signsInBySms(user);
}

/**
 * 429 (foydalanuvchi bo'yicha 10 xato → 15 daqiqa, yoki daqiqada 5 so'rov): kutish daqiqada, yuqoriga yaxlitlangan. Avval
 * tanadagi `retryAfterSeconds`, bo'lmasa `Retry-After` sarlavhasi; ikkalasi ham yo'q — `null` («birozdan keyin»).
 */
export function passwordRetryMinutes(error: unknown): number | null {
  if (!axios.isAxiosError(error) || error.response?.status !== 429) return null;
  const data: unknown = error.response.data;
  const body = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
  const seconds = typeof body.retryAfterSeconds === 'number' && body.retryAfterSeconds > 0 ? body.retryAfterSeconds : getRetryAfterSeconds(error);
  return seconds ? Math.max(1, Math.ceil(seconds / 60)) : null;
}

/**
 * Kirish raqami profilda almashtirilmadi (`PATCH /auth/profile {phone}`, backend #237): sotuvchi va YaTT operator — SMS
 * o'chiq rejimda 409 `SMS_LOGIN_DISABLED`, yoqiq rejimda 403; optovik — 403. Band raqam (409 `CONFLICT`) — bu emas.
 */
export function isLoginPhoneLocked(error: unknown): boolean {
  const code = getApiErrorCode(error);
  return code === 'SMS_LOGIN_DISABLED' || (getApiErrorStatus(error) === 403 && code === 'FORBIDDEN');
}
