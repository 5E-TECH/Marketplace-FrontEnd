import axios from 'axios';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { db } from '../../../mocks/db';
import { findMockUser, mockTokenFor } from '../../../mocks/fixtures/users';
import { server } from '../../../mocks/node';
import { getApiErrorFields } from '../../../shared/api/apiError';
import { httpClient } from '../../../shared/api/httpClient';
import { resetUserPassword } from '../../staff/api/staffApi';
import { errorCodeOf } from '../../wholesalerCabinet/lib/httpStatus';
import { changePassword, updateAuthProfile } from '../api/authApi';
import { isLoginPhoneLocked, ownPasswordChangeOpen, passwordRetryMinutes, signsInBySms } from './ownPassword';

/**
 * Backend #238 (BE-140, d5366df): parol faqat hozirgi parol bilan — `POST /auth/password/change` hamma rolga (sotuvchi,
 * optovik, YaTT — SMS o'chiq rejimda), `PATCH /auth/profile {password}` hamma rolga 400. Mock — backend bilan bir xil.
 */
const ADMIN = '900000007';
const SELLER = '900000001';
const YATT = '900005701';

const as = (digits: string) => {
  const account = findMockUser(digits);
  if (!account) throw new Error(`Mock hisob yo'q: ${digits}`);
  httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(account)}`;
};
const bearer = (token: string | null | undefined) => {
  httpClient.defaults.headers.common.Authorization = `Bearer ${token ?? ''}`;
};
const failure = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('So‘rov xatosiz tugadi');
};
const statusOf = (error: unknown) => (axios.isAxiosError(error) ? error.response?.status : 'not-axios');

afterEach(() => {
  delete httpClient.defaults.headers.common.Authorization;
});

describe('kim parolini o‘zi almashtiradi (backend `signsInBySms`)', () => {
  it('xodim — ikkala rejimda; sotuvchi, optovik va YaTT operator — faqat SMS o‘chiq rejimda', () => {
    for (const role of ['ADMIN', 'SUPERADMIN', 'FINANCE', 'SUPERVISOR', 'WAREHOUSE', 'OPERATOR_LEAD'] as const) {
      expect(signsInBySms({ role })).toBe(false);
      expect(ownPasswordChangeOpen({ role }, true)).toBe(true);
      expect(ownPasswordChangeOpen({ role }, false)).toBe(true);
    }
    for (const user of [{ role: 'AFFILIATE' }, { role: 'WHOLESALER' }, { role: 'OPERATOR_LEAD', operatorKind: 'INDEPENDENT' }] as const) {
      expect(signsInBySms(user)).toBe(true);
      expect(ownPasswordChangeOpen(user, true)).toBe(false);
      expect(ownPasswordChangeOpen(user, false)).toBe(true);
    }
    expect(signsInBySms({ role: 'OPERATOR_LEAD', operatorKind: 'STAFF' })).toBe(false);
  });
});

describe('PATCH /auth/profile — parol hamma rolga yopiq', () => {
  it('xodim va sotuvchi, ikkala rejimda: `password` → 400 details[password], so‘rovdagi ism ham saqlanmaydi', async () => {
    for (const smsLogin of [true, false]) {
      db.loginMethods.smsLogin = smsLogin;
      for (const digits of [ADMIN, SELLER]) {
        as(digits);
        const before = findMockUser(digits)?.name;
        // Frontend `password` yubormaydi (tipda yo'q) — eski mijoz holati to'g'ridan-to'g'ri so'rov bilan.
        const error = await failure(httpClient.patch('/auth/profile', { name: 'Yangi Ism', password: 'YangiParol2026' }));
        expect(statusOf(error)).toBe(400);
        expect(getApiErrorFields(error)).toEqual(['password']);
        expect(findMockUser(digits)?.name).toBe(before);
      }
    }
  });

  it('bo‘sh parol e’tiborsiz — qolgan maydonlar saqlanadi', async () => {
    as(ADMIN);
    await httpClient.patch('/auth/profile', { name: 'Nodira K.', password: '  ' });
    expect(findMockUser(ADMIN)?.name).toBe('Nodira K.');
  });

  it('kirish raqami: sotuvchi va YaTT operator — o‘chiq rejimda 409 SMS_LOGIN_DISABLED, yoqiqda 403; xodim almashtiradi', async () => {
    for (const digits of [SELLER, YATT]) {
      as(digits);
      db.loginMethods.smsLogin = false;
      const off = await failure(updateAuthProfile({ phone: '+998977001099' }));
      expect([statusOf(off), errorCodeOf(off), isLoginPhoneLocked(off)]).toEqual([409, 'SMS_LOGIN_DISABLED', true]);
      db.loginMethods.smsLogin = true;
      const on = await failure(updateAuthProfile({ phone: '+998977001099' }));
      expect([statusOf(on), isLoginPhoneLocked(on)]).toEqual([403, true]);
      // Hozirgi raqamning o'zi — o'zgarish yo'q, xato ham yo'q.
      await expect(updateAuthProfile({ phone: findMockUser(digits)?.phone ?? '' })).resolves.toMatchObject({ phone: `+998${digits}` });
    }
    expect(findMockUser('977001099')).toBeNull();
    as(ADMIN);
    const taken = await failure(updateAuthProfile({ phone: `+998${SELLER}` }));
    expect([statusOf(taken), isLoginPhoneLocked(taken)]).toEqual([409, false]);
    await expect(updateAuthProfile({ phone: '+998977001098' })).resolves.toMatchObject({ phone: '+998977001098' });
  });
});

describe('POST /auth/password/change', () => {
  it('xodim SMS yoqiq rejimda ham almashtiradi: yangi token, eski token 401, audit', async () => {
    db.loginMethods.smsLogin = true;
    as(ADMIN);
    const old = httpClient.defaults.headers.common.Authorization;
    const result = await changePassword({ currentPassword: 'Secure123', newPassword: 'YangiParol2026' });
    expect(result.accessToken).toBeTruthy();
    expect(findMockUser(ADMIN)?.password).toBe('YangiParol2026');
    expect(db.userAudit[0]).toMatchObject({ action: 'user.password.change', entityId: 'U-0007' });
    httpClient.defaults.headers.common.Authorization = old;
    expect(statusOf(await failure(httpClient.get('/auth/me')))).toBe(401);
    bearer(result.accessToken);
    await expect(httpClient.get('/auth/me')).resolves.toMatchObject({ status: 200 });
    // Hozirgi parol endi yangisi: eski parol — maydon xatosi, yangisini qayta qo'yish — «bir xil».
    expect(getApiErrorFields(await failure(changePassword({ currentPassword: 'Secure123', newPassword: 'BoshqaParol2026' })))).toEqual(['currentPassword']);
    expect(getApiErrorFields(await failure(changePassword({ currentPassword: 'YangiParol2026', newPassword: 'YangiParol2026' })))).toEqual(['newPassword']);
  });

  it('sotuvchi va YaTT operator: SMS yoqiq — 409 SMS_LOGIN_ENABLED, o‘chiq — almashtiradi', async () => {
    for (const digits of [SELLER, YATT]) {
      db.loginMethods.smsLogin = true;
      as(digits);
      expect(errorCodeOf(await failure(changePassword({ currentPassword: 'eski-parol', newPassword: 'YangiParol2026' })))).toBe('SMS_LOGIN_ENABLED');
      db.loginMethods.smsLogin = false;
      await expect(changePassword({ currentPassword: 'eski-parol', newPassword: 'YangiParol2026' })).resolves.toMatchObject({ accessToken: expect.any(String) as string });
    }
  });

  it('qisqa yoki 72 baytdan uzun yangi parol — 400 details[newPassword]', async () => {
    as(ADMIN);
    expect(getApiErrorFields(await failure(changePassword({ currentPassword: 'Secure123', newPassword: 'qisqa' })))).toEqual(['newPassword']);
    expect(getApiErrorFields(await failure(changePassword({ currentPassword: 'Secure123', newPassword: 'ў'.repeat(40) })))).toEqual(['newPassword']);
  });

  it('foydalanuvchi bo‘yicha 10 xato → 429 (15 daqiqa); boshqa foydalanuvchiga ta’sir qilmaydi, admin tiklasa ochiladi', async () => {
    as(ADMIN);
    for (let index = 0; index < 10; index += 1) {
      expect(getApiErrorFields(await failure(changePassword({ currentPassword: 'xato', newPassword: 'YangiParol2026' })))).toEqual(['currentPassword']);
    }
    const blocked = await failure(changePassword({ currentPassword: 'Secure123', newPassword: 'YangiParol2026' }));
    expect([statusOf(blocked), errorCodeOf(blocked)]).toEqual([429, 'RATE_LIMITED']);
    expect(passwordRetryMinutes(blocked)).toBe(15);
    expect(findMockUser(ADMIN)?.password).toBeUndefined();

    as('900000006');
    await expect(changePassword({ currentPassword: 'Secure123', newPassword: 'YangiParol2026' })).resolves.toMatchObject({ accessToken: expect.any(String) as string });

    as('900000008');
    await resetUserPassword({ id: 'U-0007', delivery: 'SHOW' });
    as(ADMIN);
    await expect(changePassword({ currentPassword: 'Secure123', newPassword: 'YangiParol2026' })).resolves.toMatchObject({ accessToken: expect.any(String) as string });
  });
});

describe('429 kutish vaqti', () => {
  it('tanadagi `retryAfterSeconds`, bo‘lmasa `Retry-After`; ikkalasi ham yo‘q — null; 429 emas — null', async () => {
    as(ADMIN);
    server.use(http.post('*/api/v1/auth/password/change', () => HttpResponse.json({ statusCode: 429, errorCode: 'RATE_LIMITED', message: 'x' }, { status: 429, headers: { 'Retry-After': '61' } })));
    expect(passwordRetryMinutes(await failure(changePassword({ currentPassword: 'a', newPassword: 'YangiParol2026' })))).toBe(2);
    server.use(http.post('*/api/v1/auth/password/change', () => HttpResponse.json({ statusCode: 429, errorCode: 'RATE_LIMITED', message: 'x' }, { status: 429 })));
    expect(passwordRetryMinutes(await failure(changePassword({ currentPassword: 'a', newPassword: 'YangiParol2026' })))).toBeNull();
    server.resetHandlers();
    expect(passwordRetryMinutes(await failure(changePassword({ currentPassword: 'xato', newPassword: 'YangiParol2026' })))).toBeNull();
  });
});
