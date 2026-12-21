import { AxiosError, AxiosHeaders } from 'axios';
import { afterEach, describe, expect, it } from 'vitest';
import { setActiveLanguage } from '../i18n/activeLanguage';
import { getApiErrorCode, getApiErrorMessage, getApiRequestId, getRetryAfterSeconds, isClientRejection, isSessionEnded, isTimeoutError } from './apiError';

function httpError(status: number, data: unknown, headers: Record<string, string> = {}) {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError('xato', 'ERR_BAD_RESPONSE', config, null, {
    status, statusText: '', data, headers, config,
  });
}

describe('apiError', () => {
  it('lid-sotuv xato kodlari tanilib, o‘zbekcha matn beriladi', () => {
    const error = httpError(409, { statusCode: 409, errorCode: 'BOOKING_LIMIT_REACHED' });
    expect(getApiErrorCode(error)).toBe('BOOKING_LIMIT_REACHED');
    expect(getApiErrorMessage(error)).toBe('Bronlaringiz to‘la. Avval bron qilingan lidlarga natija kiriting.');
    expect(getApiErrorCode(httpError(404, { errorCode: 'LEAD_QUEUE_EMPTY' }))).toBe('LEAD_QUEUE_EMPTY');
    expect(getApiErrorCode(httpError(400, { errorCode: 'NOMALUM' }))).toBeNull();
  });

  it('server matni koddan ustun', () => {
    expect(getApiErrorMessage(httpError(400, { message: 'Manzil to‘liq emas', errorCode: 'ADDRESS_NOT_CONFIRMED' }))).toBe('Manzil to‘liq emas');
  });

  it('backendda yo‘q yo‘l (NestJS «Cannot POST …») — inglizcha texnik matn o‘rniga tushunarli xabar', () => {
    expect(getApiErrorMessage(httpError(404, { statusCode: 404, message: 'Cannot POST /api/v1/admin/teams', error: 'Not Found' }))).toBe('Bu amal serverda hali yoqilmagan. Keyinroq qayta urinib ko‘ring.');
    expect(getApiErrorMessage(httpError(404, { message: 'Lid topilmadi' }))).toBe('Lid topilmadi');
  });

  it('server rad etdi (4xx) — qayta urinish emas, sabab; 401, 408, 429 va 5xx — yo‘q', () => {
    expect(isClientRejection(httpError(400, { message: 'Narx hisoblash uchun bazaviy narx va og‘irlik kerak (BE-07)' }))).toBe(true);
    expect(isClientRejection(httpError(404, {}))).toBe(true);
    for (const status of [401, 408, 429, 500, 503]) expect(isClientRejection(httpError(status, {})), String(status)).toBe(false);
    expect(isClientRejection(new Error('tarmoq'))).toBe(false);
  });

  it('sessiya tugadi (401) — amalning alohida xato xabari kerak emas', () => {
    expect(isSessionEnded(httpError(401, { message: 'Sessiya bekor qilingan' }))).toBe(true);
    expect(isSessionEnded(httpError(403, { message: 'Ruxsat yo‘q' }))).toBe(false);
    expect(isSessionEnded(new Error('tarmoq'))).toBe(false);
  });

  it('«Xato raqami» — requestId; xavfli qiymat qabul qilinmaydi', () => {
    expect(getApiRequestId(httpError(500, { requestId: 'req-7f3a.12' }))).toBe('req-7f3a.12');
    expect(getApiRequestId(httpError(500, { requestId: '<script>' }))).toBeNull();
  });

  it('429 Retry-After soniyalari', () => {
    expect(getRetryAfterSeconds(httpError(429, {}, { 'retry-after': '42' }))).toBe(42);
    expect(getRetryAfterSeconds(httpError(429, {}, {}))).toBeNull();
    expect(getRetryAfterSeconds(httpError(500, {}, { 'retry-after': '42' }))).toBeNull();
  });

  it('timeout — «Tizim javob bermadi»', () => {
    const timeout = new AxiosError('timeout of 10000ms exceeded', 'ECONNABORTED');
    expect(isTimeoutError(timeout)).toBe(true);
    expect(getApiErrorMessage(timeout)).toMatch(/^Tizim javob bermadi/);
  });

  describe('FE-65: interfeys rus tilida', () => {
    afterEach(() => setActiveLanguage('uz'));

    it('ma’nosi kodda turgan xato — o‘zbekcha server matni o‘rniga ruscha', () => {
      setActiveLanguage('ru');
      expect(getApiErrorMessage(httpError(409, { message: 'Bronlar to‘la', errorCode: 'BOOKING_LIMIT_REACHED' }))).toBe('Лимит броней исчерпан. Сначала внесите результат по забронированным лидам.');
      expect(getApiErrorMessage(httpError(404, { message: 'Navbat bo‘sh', errorCode: 'LEAD_QUEUE_EMPTY' }))).toMatch(/^В очереди нет лидов/);
      expect(getApiErrorMessage(httpError(500, {}))).toBe('Временная ошибка на сервере. Попробуйте ещё раз чуть позже.');
      expect(getApiErrorMessage(new AxiosError('timeout of 10000ms exceeded', 'ECONNABORTED'))).toMatch(/^Система не ответила/);
    });

    it('umumiy kodda sabab server matnida — u qoladi; o‘zbekchada server matni ustun', () => {
      setActiveLanguage('ru');
      const opr10 = httpError(400, { message: 'Faol offerda o‘zbek va rus suhbat skripti majburiy (OPR-10): rus skripti kiritilmagan', errorCode: 'VALIDATION_ERROR' });
      expect(getApiErrorMessage(opr10)).toMatch(/OPR-10/);
      expect(getApiErrorMessage(httpError(404, { statusCode: 404, message: 'Cannot POST /api/v1/x' }))).toBe('Это действие на сервере ещё не включено. Попробуйте позже.');
      setActiveLanguage('uz');
      expect(getApiErrorMessage(httpError(409, { message: 'Bronlar to‘la', errorCode: 'BOOKING_LIMIT_REACHED' }))).toBe('Bronlar to‘la');
    });
  });
});
