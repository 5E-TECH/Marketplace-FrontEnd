import { getApiErrorCode, getApiErrorMessage, getApiErrorStatus, isConnectionError, isSessionEnded } from '../../../shared/api/apiError';
import { errorCodeOf } from '../../wholesalerCabinet/lib/httpStatus';

/**
 * Pul yechish so'rovi rad etilganda sabab (BE-23 `withdrawal.service.ts → create`). Backend hamma qoidaga bitta
 * `BUSINESS_RULE_VIOLATION` beradi — sabab matndan ajratiladi; taklif §3: alohida kodlar (`WITHDRAWAL_BELOW_MIN` va h.k.).
 * Kod kelsa — kodga, kelmasa — matnga tayanamiz. Noma'lum sabab — server matni (o'zbekcha) o'zi ko'rsatiladi.
 */
export type WithdrawalRejectReason = 'BELOW_MIN' | 'NOT_SELF_EMPLOYED' | 'DAILY_LIMIT' | 'OVER_AVAILABLE' | 'INVALID_AMOUNT';

const CODE_TO_REASON: Record<string, WithdrawalRejectReason> = {
  WITHDRAWAL_BELOW_MIN: 'BELOW_MIN',
  WITHDRAWAL_NOT_SELF_EMPLOYED: 'NOT_SELF_EMPLOYED',
  WITHDRAWAL_DAILY_LIMIT: 'DAILY_LIMIT',
  WITHDRAWAL_OVER_AVAILABLE: 'OVER_AVAILABLE',
};

/** Backend matnlari (2026-12, be908a7): «Eng kam so‘rov — …», «O‘zini o‘zi band qilganlik maqomi …», «Bugun so‘rov yuborilgan …», «Yechish mumkin bo‘lgan summa …», «amount: butun so‘m …». */
const MESSAGE_TO_REASON: readonly [RegExp, WithdrawalRejectReason][] = [
  [/^Eng kam so/i, 'BELOW_MIN'],
  [/band qilganlik|maqomi tasdiqlanmagan/i, 'NOT_SELF_EMPLOYED'],
  [/^Bugun so.rov/i, 'DAILY_LIMIT'],
  [/^Yechish mumkin/i, 'OVER_AVAILABLE'],
  [/^amount:/i, 'INVALID_AMOUNT'],
];

export function withdrawalRejectReason(error: unknown): WithdrawalRejectReason | null {
  const code = errorCodeOf(error);
  if (code && CODE_TO_REASON[code]) return CODE_TO_REASON[code];
  if (getApiErrorStatus(error) !== 400) return null;
  const message = getApiErrorMessage(error);
  return MESSAGE_TO_REASON.find(([pattern]) => pattern.test(message))?.[1] ?? null;
}

/**
 * Yuborish xatosining turi: `rejected` — server qoidasi (toast «So‘rov qabul qilinmadi» + sabab), `connection` — javob
 * kelmadi yoki 5xx (summa saqlanadi, «Qayta yuborish»), `session` — sessiya oynasi o'zi chiqadi.
 */
export type SubmitFailure = 'rejected' | 'connection' | 'session';

export function submitFailure(error: unknown): SubmitFailure {
  if (isSessionEnded(error)) return 'session';
  if (isConnectionError(error)) return 'connection';
  return 'rejected';
}

/** Karta sessiyasi xatosi (BE-32): 503 — pilot (o'chiq), 502 — provayder bermadi, 429 — ko'p urinish. */
export type CardSessionFailure = 'NOT_CONFIGURED' | 'PROVIDER' | 'RATE_LIMITED' | 'OTHER';

export function cardSessionFailure(error: unknown): CardSessionFailure {
  const code = errorCodeOf(error) ?? getApiErrorCode(error);
  const status = getApiErrorStatus(error);
  if (code === 'PAYOUT_NOT_CONFIGURED' || status === 503) return 'NOT_CONFIGURED';
  if (code === 'PAYOUT_FAILED' || status === 502) return 'PROVIDER';
  if (status === 429) return 'RATE_LIMITED';
  return 'OTHER';
}
