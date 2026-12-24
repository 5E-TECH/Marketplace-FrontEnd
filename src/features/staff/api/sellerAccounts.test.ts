import axios from 'axios';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { db } from '../../../mocks/db';
import { findMockUser, mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { server } from '../../../mocks/node';
import { authenticate, changePassword } from '../../auth/api/authApi';
import { getLoginMethods } from '../../auth/api/loginMethods';
import { httpClient } from '../../../shared/api/httpClient';
import { getApiErrorCode, getApiErrorFields } from '../../../shared/api/apiError';
import { errorCodeOf } from '../../wholesalerCabinet/lib/httpStatus';
import { createStaff, isAccountRouteMissing } from './staffApi';

/** FE-107 (BE-140): SMS kod o'chiq rejim — superadmin sotuvchi va optovik hisobini ochadi, kirish parol bilan. */
const as = (role: string) => {
  httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(mockUserByRole(role as never))}`;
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
const statusOf = async (promise: Promise<unknown>) => {
  const error = await failure(promise);
  return axios.isAxiosError(error) ? error.response?.status : 'not-axios';
};
/** Xom `errorCode` (`getApiErrorCode` faqat tarjimasi bor kodlarni qaytaradi). */
const codeOf = async (promise: Promise<unknown>) => errorCodeOf(await failure(promise));

afterEach(() => {
  delete httpClient.defaults.headers.common.Authorization;
});

describe('kirish usullari (GET /auth/login-methods)', () => {
  it('server javobi — `smsLogin`; endpoint yo‘q (404) yoki shakli noto‘g‘ri — null (build bayrog‘i amal qiladi)', async () => {
    expect(await getLoginMethods()).toEqual({ smsLogin: true });
    db.loginMethods.smsLogin = false;
    expect(await getLoginMethods()).toEqual({ smsLogin: false });
    server.use(http.get('*/api/v1/auth/login-methods', () => HttpResponse.json({ statusCode: 404, message: 'Cannot GET /api/v1/auth/login-methods' }, { status: 404 })));
    expect(await getLoginMethods()).toBeNull();
    server.use(http.get('*/api/v1/auth/login-methods', () => HttpResponse.json({ data: { smsLogin: 'off' } })));
    expect(await getLoginMethods()).toBeNull();
  });
});

describe('sotuvchi va optovik hisobi (POST /admin/users)', () => {
  it('sotuvchi: parol faqat javobda; avval parol almashtiriladi (403 PASSWORD_CHANGE_REQUIRED), keyin oferta (403 OFFER_NOT_ACCEPTED)', async () => {
    db.loginMethods.smsLogin = false;
    as('SUPERADMIN');
    const result = await createStaff({ firstName: 'Dilshod', lastName: 'Rahimov', phone: '+998977001071', role: 'AFFILIATE' });
    expect(result).toMatchObject({ smsSent: false, user: { role: 'AFFILIATE', name: 'Dilshod Rahimov' } });
    expect(result.temporaryPassword).toMatch(/^\S{12,}$/);
    expect(db.userAudit[0]).toMatchObject({ action: 'user.account.open', entityId: result.user.id, actorId: 'U-0008', meta: { role: 'AFFILIATE', phoneLast4: '1071' } });

    delete httpClient.defaults.headers.common.Authorization;
    expect(await statusOf(authenticate({ phone: '+998977001071', password: 'boshqa-parol' }))).toBe(401);
    const temporary = result.temporaryPassword ?? '';
    const session = await authenticate({ phone: '+998977001071', password: temporary });
    expect(session.user).toMatchObject({ role: 'AFFILIATE', mustChangePassword: true });
    bearer(session.accessToken);
    expect(await codeOf(httpClient.get('/affiliate/profile'))).toBe('PASSWORD_CHANGE_REQUIRED');
    expect(await codeOf(httpClient.get('/affiliate/streams'))).toBe('PASSWORD_CHANGE_REQUIRED');

    const wrong = await failure(changePassword({ currentPassword: 'notogri-parol', newPassword: 'YangiParol2026' }));
    expect(getApiErrorFields(wrong)).toEqual(['currentPassword']);
    const same = await failure(changePassword({ currentPassword: temporary, newPassword: temporary }));
    expect(getApiErrorFields(same)).toEqual(['newPassword']);
    const changed = await changePassword({ currentPassword: temporary, newPassword: 'YangiParol2026' });
    expect(changed.accessToken).toBeTruthy();
    expect(db.userAudit[0]).toMatchObject({ action: 'user.password.change', entityId: result.user.id });
    bearer(changed.accessToken);

    // parol almashdi — endi oferta: profil ochiq, qolgani 403
    const profile = await httpClient.get<{ data: { pendingAgreements: Array<{ type: string }> } }>('/affiliate/profile');
    expect(profile.data.data.pendingAgreements.map((item) => item.type)).toEqual(['affiliate-offer', 'personal-data-consent']);
    expect(await codeOf(httpClient.get('/affiliate/streams'))).toBe('OFFER_NOT_ACCEPTED');

    delete httpClient.defaults.headers.common.Authorization;
    expect(await statusOf(authenticate({ phone: '+998977001071', password: temporary }))).toBe(401);
    const again = await authenticate({ phone: '+998977001071', password: 'YangiParol2026' });
    expect(again.user).toMatchObject({ role: 'AFFILIATE' });
    expect(again.user?.mustChangePassword).toBeUndefined();
  });

  it('optovik: katalogdagi optovikka kabinet egasi bo‘lib bog‘lanadi; optoviksiz — 400, egasi bor — 409, yo‘q — 404', async () => {
    db.loginMethods.smsLogin = false;
    as('SUPERADMIN');
    const missing = await failure(createStaff({ firstName: 'Gulnora', lastName: 'Rahimova', phone: '+998977001072', role: 'WHOLESALER' }));
    expect(getApiErrorFields(missing)).toEqual(['wholesalerId']);
    expect(await statusOf(createStaff({ firstName: 'Gulnora', lastName: 'Rahimova', phone: '+998977001072', role: 'WHOLESALER', wholesalerId: '7' }))).toBe(409);
    expect(await statusOf(createStaff({ firstName: 'Gulnora', lastName: 'Rahimova', phone: '+998977001072', role: 'WHOLESALER', wholesalerId: '999' }))).toBe(404);
    const result = await createStaff({ firstName: 'Gulnora', lastName: 'Rahimova', phone: '+998977001072', role: 'WHOLESALER', wholesalerId: '8' });
    expect(result.user.role).toBe('WHOLESALER');
    expect(db.inbound.wholesalers.find((item) => item.id === '8')?.ownerUserId).toBe(result.user.id);
    expect(findMockUser('977001072')?.mustChangePassword).toBe(true);
    expect(db.userAudit.map((entry) => entry.action).slice(0, 2)).toEqual(['user.account.open', 'wholesaler.owner.link']);
  });

  it('faqat superadmin va faqat SMS o‘chiq rejimda; band raqam — 409 PHONE_ALREADY_REGISTERED', async () => {
    db.loginMethods.smsLogin = false;
    as('ADMIN');
    expect(await statusOf(createStaff({ firstName: 'Ali', lastName: 'Valiyev', phone: '+998977001073', role: 'AFFILIATE' }))).toBe(403);
    as('SUPERADMIN');
    expect(await codeOf(createStaff({ firstName: 'Ali', lastName: 'Valiyev', phone: '+998900000001', role: 'AFFILIATE' }))).toBe('PHONE_ALREADY_REGISTERED');
    db.loginMethods.smsLogin = true;
    expect(await codeOf(createStaff({ firstName: 'Ali', lastName: 'Valiyev', phone: '+998977001073', role: 'AFFILIATE' }))).toBe('SMS_LOGIN_ENABLED');
    expect(findMockUser('977001073')).toBeNull();
  });

  it('BE-140 gacha bo‘lgan backend: `POST /admin/users` yo‘q (404 «Cannot POST») — hisob ochilmagan deb taniladi', async () => {
    as('SUPERADMIN');
    server.use(http.post('*/api/v1/admin/users', () => HttpResponse.json({ statusCode: 404, message: 'Cannot POST /api/v1/admin/users' }, { status: 404 })));
    expect(isAccountRouteMissing(await failure(createStaff({ firstName: 'Dilshod', lastName: 'Rahimov', phone: '+998977001071', role: 'AFFILIATE' })))).toBe(true);
    server.resetHandlers();
    db.loginMethods.smsLogin = false;
    expect(isAccountRouteMissing(await failure(createStaff({ firstName: 'Gulnora', lastName: 'Rahimova', phone: '+998977001072', role: 'WHOLESALER', wholesalerId: '999' })))).toBe(false);
  });
});

describe('SMS yo‘llari yopiq (409 SMS_LOGIN_DISABLED)', () => {
  it('SMS o‘chiq — kod yuborish, tasdiqlash va ro‘yxat 409; yoqiq — kod yuboriladi, parol almashtirish 409 SMS_LOGIN_ENABLED', async () => {
    db.loginMethods.smsLogin = false;
    const closed = [
      await failure(httpClient.post('/auth/otp/send', { phone: '+998977001071', purpose: 'LOGIN' })),
      await failure(httpClient.post('/auth/otp/verify', { phone: '+998977001071', code: '123456', purpose: 'LOGIN' })),
      await failure(httpClient.post('/auth/register/affiliate', { registrationToken: 'x', offerVersion: '1.0', consentVersion: '1.0' })),
      await failure(httpClient.post('/auth/register/wholesaler', { registrationToken: 'x' })),
    ];
    expect(closed.map(getApiErrorCode)).toEqual(['SMS_LOGIN_DISABLED', 'SMS_LOGIN_DISABLED', 'SMS_LOGIN_DISABLED', 'SMS_LOGIN_DISABLED']);
    expect(closed.map((error) => (axios.isAxiosError(error) ? error.response?.status : null))).toEqual([409, 409, 409, 409]);
    db.loginMethods.smsLogin = true;
    const sent = await httpClient.post<{ data: { expiresIn: number } }>('/auth/otp/send', { phone: '+998977001071', purpose: 'REGISTER' });
    expect(sent.data.data.expiresIn).toBe(300);
    as('AFFILIATE');
    expect(await codeOf(changePassword({ currentPassword: 'eski-parol', newPassword: 'YangiParol2026' }))).toBe('SMS_LOGIN_ENABLED');
  });
});
