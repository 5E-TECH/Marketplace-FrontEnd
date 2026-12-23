import axios from 'axios';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { db } from '../../../mocks/db';
import { findMockUser, mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { server } from '../../../mocks/node';
import { authenticate } from '../../auth/api/authApi';
import { getLoginOptions } from '../../auth/api/loginOptions';
import { httpClient } from '../../../shared/api/httpClient';
import { getApiErrorCode, getApiErrorFields } from '../../../shared/api/apiError';
import { createStaff } from './staffApi';

/** FE-107 (taklif fe-107 §1–§4): SMS o'chiq rejim — superadmin sotuvchi va optovik hisobini ochadi, kirish parol bilan. */
const as = (role: string) => {
  httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(mockUserByRole(role as never))}`;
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

afterEach(() => {
  delete httpClient.defaults.headers.common.Authorization;
});

describe('kirish sozlamalari (GET /auth/login-options)', () => {
  it('server javobi — `smsLogin`; endpoint yo‘q (404) yoki shakli noto‘g‘ri — null (build bayrog‘i amal qiladi)', async () => {
    expect(await getLoginOptions()).toEqual({ smsLogin: true });
    db.loginOptions.smsLogin = false;
    expect(await getLoginOptions()).toEqual({ smsLogin: false });
    server.use(http.get('*/api/v1/auth/login-options', () => HttpResponse.json({ statusCode: 404, message: 'Cannot GET /api/v1/auth/login-options' }, { status: 404 })));
    expect(await getLoginOptions()).toBeNull();
    server.use(http.get('*/api/v1/auth/login-options', () => HttpResponse.json({ data: { smsLogin: 'off' } })));
    expect(await getLoginOptions()).toBeNull();
  });
});

describe('sotuvchi va optovik hisobi (POST /admin/team)', () => {
  it('sotuvchi: parol faqat javobda, SMS yo‘q; shu parol bilan kiradi, oferta va yangi parol kutiladi', async () => {
    db.loginOptions.smsLogin = false;
    as('SUPERADMIN');
    const result = await createStaff({ firstName: 'Dilshod', lastName: 'Rahimov', phone: '+998977001071', role: 'AFFILIATE' });
    expect(result).toMatchObject({ smsSent: false, user: { role: 'AFFILIATE', name: 'Dilshod Rahimov' } });
    expect(result.temporaryPassword).toMatch(/^\S{12,}$/);
    expect(db.userAudit[0]).toMatchObject({ action: 'admin.team.create', entityId: result.user.id, actorId: 'U-0008' });

    delete httpClient.defaults.headers.common.Authorization;
    expect(await statusOf(authenticate({ phone: '+998977001071', password: 'boshqa-parol' }))).toBe(401);
    const session = await authenticate({ phone: '+998977001071', password: result.temporaryPassword ?? '' });
    expect(session.user).toMatchObject({ role: 'AFFILIATE', mustChangePassword: true });
    httpClient.defaults.headers.common.Authorization = `Bearer ${session.accessToken ?? ''}`;
    const profile = await httpClient.get<{ data: { pendingAgreements: Array<{ type: string }> } }>('/affiliate/profile');
    expect(profile.data.data.pendingAgreements.map((item) => item.type)).toEqual(['affiliate-offer', 'personal-data-consent']);
  });

  it('optovik: katalogdagi optovikka kabinet egasi bo‘lib bog‘lanadi; optoviksiz — 400, egasi bor — 409', async () => {
    db.loginOptions.smsLogin = false;
    as('SUPERADMIN');
    const missing = await failure(createStaff({ firstName: 'Gulnora', lastName: 'Rahimova', phone: '+998977001072', role: 'WHOLESALER' }));
    expect(getApiErrorFields(missing)).toEqual(['wholesalerId']);
    expect(await statusOf(createStaff({ firstName: 'Gulnora', lastName: 'Rahimova', phone: '+998977001072', role: 'WHOLESALER', wholesalerId: '7' }))).toBe(409);
    expect(await statusOf(createStaff({ firstName: 'Gulnora', lastName: 'Rahimova', phone: '+998977001072', role: 'WHOLESALER', wholesalerId: '999' }))).toBe(404);
    const result = await createStaff({ firstName: 'Gulnora', lastName: 'Rahimova', phone: '+998977001072', role: 'WHOLESALER', wholesalerId: '8' });
    expect(result.user.role).toBe('WHOLESALER');
    expect(db.inbound.wholesalers.find((item) => item.id === '8')?.ownerUserId).toBe(result.user.id);
    expect(findMockUser('977001072')?.mustChangePassword).toBe(true);
  });

  it('faqat superadmin va faqat SMS o‘chiq rejimda; band raqam — 409', async () => {
    db.loginOptions.smsLogin = false;
    as('ADMIN');
    expect(await statusOf(createStaff({ firstName: 'Ali', lastName: 'Valiyev', phone: '+998977001073', role: 'AFFILIATE' }))).toBe(403);
    as('SUPERADMIN');
    expect(await statusOf(createStaff({ firstName: 'Ali', lastName: 'Valiyev', phone: '+998900000001', role: 'AFFILIATE' }))).toBe(409);
    db.loginOptions.smsLogin = true;
    expect(await statusOf(createStaff({ firstName: 'Ali', lastName: 'Valiyev', phone: '+998977001073', role: 'AFFILIATE' }))).toBe(409);
    expect(findMockUser('977001073')).toBeNull();
  });

  it('bugungi backend (BE-140 gacha) rolni tanimaydi — 400 `role`, ism maydonlarisiz qayta yuborilmaydi', async () => {
    as('SUPERADMIN');
    const bodies: Record<string, unknown>[] = [];
    server.use(http.post('*/api/v1/admin/team', async ({ request }) => {
      bodies.push((await request.json()) as Record<string, unknown>);
      return HttpResponse.json({
        statusCode: 400, errorCode: 'VALIDATION_ERROR',
        message: ['property firstName should not exist', 'property lastName should not exist', 'role must be one of the following values: OPERATOR_LEAD, SUPERVISOR, WAREHOUSE, FINANCE, ADMIN, SUPERADMIN'],
        details: [
          { field: 'firstName', error: 'property firstName should not exist' },
          { field: 'lastName', error: 'property lastName should not exist' },
          { field: 'role', error: 'role must be one of the following values: OPERATOR_LEAD, SUPERVISOR, WAREHOUSE, FINANCE, ADMIN, SUPERADMIN' },
        ],
      }, { status: 400 });
    }));
    const error = await failure(createStaff({ firstName: 'Dilshod', lastName: 'Rahimov', phone: '+998977001071', role: 'AFFILIATE' }));
    expect(getApiErrorFields(error)).toContain('role');
    expect(bodies).toHaveLength(1);
  });
});

describe('SMS yo‘llari yopiq (SMS_LOGIN_DISABLED)', () => {
  it('SMS o‘chiq — kod yuborish, tasdiqlash va ro‘yxat 403; yoqiq — kod yuboriladi', async () => {
    db.loginOptions.smsLogin = false;
    const closed = [
      await failure(httpClient.post('/auth/otp/send', { phone: '+998977001071', purpose: 'LOGIN' })),
      await failure(httpClient.post('/auth/otp/verify', { phone: '+998977001071', code: '123456', purpose: 'LOGIN' })),
      await failure(httpClient.post('/auth/register/affiliate', { registrationToken: 'x', offerVersion: '1.0', consentVersion: '1.0' })),
      await failure(httpClient.post('/auth/register/wholesaler', { registrationToken: 'x' })),
    ];
    expect(closed.map(getApiErrorCode)).toEqual(['SMS_LOGIN_DISABLED', 'SMS_LOGIN_DISABLED', 'SMS_LOGIN_DISABLED', 'SMS_LOGIN_DISABLED']);
    db.loginOptions.smsLogin = true;
    const sent = await httpClient.post<{ data: { expiresIn: number } }>('/auth/otp/send', { phone: '+998977001071', purpose: 'REGISTER' });
    expect(sent.data.data.expiresIn).toBe(300);
  });
});
