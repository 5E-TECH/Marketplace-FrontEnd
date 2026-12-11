import { AxiosError, AxiosHeaders } from 'axios';
import { describe, expect, it } from 'vitest';
import { cardSessionFailure, submitFailure, withdrawalRejectReason } from './withdrawalErrors';

const apiError = (status: number, message: string, errorCode?: string) => {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError(message, 'ERR_BAD_REQUEST', config, null, { status, statusText: '', headers: {}, config, data: { statusCode: status, message, errorCode } });
};

describe('withdrawalErrors', () => {
  it('BE-23 400 matnidan sabab (backendda alohida kod yo‘q)', () => {
    expect(withdrawalRejectReason(apiError(400, 'Eng kam so‘rov — 50 000 so‘m', 'BUSINESS_RULE_VIOLATION'))).toBe('BELOW_MIN');
    expect(withdrawalRejectReason(apiError(400, 'O‘zini o‘zi band qilganlik maqomi tasdiqlanmagan — JShShIR kiriting', 'BUSINESS_RULE_VIOLATION'))).toBe('NOT_SELF_EMPLOYED');
    expect(withdrawalRejectReason(apiError(400, 'Bugun so‘rov yuborilgan — ertaga qayta urinib ko‘ring', 'BUSINESS_RULE_VIOLATION'))).toBe('DAILY_LIMIT');
    expect(withdrawalRejectReason(apiError(400, 'Yechish mumkin bo‘lgan summa — 692 500 so‘m', 'BUSINESS_RULE_VIOLATION'))).toBe('OVER_AVAILABLE');
    expect(withdrawalRejectReason(apiError(400, 'amount: butun so‘m bo‘lishi kerak', 'VALIDATION_ERROR'))).toBe('INVALID_AMOUNT');
    expect(withdrawalRejectReason(apiError(400, 'Boshqa sabab', 'BUSINESS_RULE_VIOLATION'))).toBeNull();
  });

  it('taklif §3 kodlari matndan ustun', () => {
    expect(withdrawalRejectReason(apiError(400, 'Boshqa matn', 'WITHDRAWAL_DAILY_LIMIT'))).toBe('DAILY_LIMIT');
    expect(withdrawalRejectReason(apiError(409, 'Boshqa matn', 'WITHDRAWAL_NOT_SELF_EMPLOYED'))).toBe('NOT_SELF_EMPLOYED');
    expect(withdrawalRejectReason(apiError(409, 'Eng kam so‘rov — 50 000 so‘m'))).toBeNull();
  });

  it('yuborish xatosi turi: sessiya, aloqa (5xx, tarmoq) yoki rad', () => {
    expect(submitFailure(apiError(401, 'Sessiya tugadi'))).toBe('session');
    expect(submitFailure(apiError(502, 'Bad gateway'))).toBe('connection');
    expect(submitFailure(new AxiosError('Network Error', 'ERR_NETWORK'))).toBe('connection');
    expect(submitFailure(apiError(400, 'Eng kam so‘rov — 50 000 so‘m'))).toBe('rejected');
  });

  it('karta sessiyasi: 503 pilot, 502 provayder, 429 ko‘p urinish', () => {
    expect(cardSessionFailure(apiError(503, 'Kartaga to‘lov hali yoqilmagan'))).toBe('NOT_CONFIGURED');
    expect(cardSessionFailure(apiError(400, 'x', 'PAYOUT_NOT_CONFIGURED'))).toBe('NOT_CONFIGURED');
    expect(cardSessionFailure(apiError(502, 'Provayder javob bermadi'))).toBe('PROVIDER');
    expect(cardSessionFailure(apiError(429, 'Ko‘p urinish'))).toBe('RATE_LIMITED');
    expect(cardSessionFailure(apiError(500, 'x'))).toBe('OTHER');
  });
});
