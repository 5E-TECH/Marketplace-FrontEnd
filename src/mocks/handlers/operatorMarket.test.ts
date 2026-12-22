import { describe, expect, it } from 'vitest';
import { MOCK_OTP_CODE } from './sellerAuth';

/**
 * FE-57 mocki taklif (docs/api-taklif/fe-57-yatt-operator.md) bo'yicha backend uslubida javob berishi (QOIDALAR: mock =
 * backend): rollar, `forbidNonWhitelisted`, maydon xatolari, holat o'tishlari, ish joyi darvozasi va pul yechish qoidalari.
 */
const API = 'http://localhost/api/v1';
const ADMIN = 'mock.900000007';
const STAFF_OPERATOR = 'mock.900000003';
const FINANCE = 'mock.900000006';
const SARDOR = 'mock.900005701';
const MALIKA = 'mock.900005702';
const BEKZOD = 'mock.900005703';
const JAVOHIR = 'mock.900005705';

type Json = { data?: Record<string, unknown>; message?: string | string[]; errorCode?: string; reason?: string; details?: Array<{ field: string }> };

async function call(path: string, token: string | null, init: { method?: string; body?: unknown } = {}) {
  const response = await globalThis.fetch(`${API}${path}`, {
    method: init.method ?? 'GET',
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  return { status: response.status, json: (await response.json()) as Json };
}

const DETAILS = {
  lastName: 'Rahimov', firstName: 'Aziz', pinfl: '31507996540011', tin: '567890123', certificateNumber: '9012346', certificateDate: '2026-05-10',
  bankName: 'Kapitalbank', bankMfo: '01158', bankAccount: '20218000900987654321',
};

async function registrationToken(phone: string): Promise<string> {
  await call('/auth/otp/send', null, { method: 'POST', body: { phone, purpose: 'REGISTER' } });
  const verified = await call('/auth/otp/verify', null, { method: 'POST', body: { phone, code: MOCK_OTP_CODE, purpose: 'REGISTER' } });
  return String(verified.json.data?.registrationToken);
}

describe('operatorMarket mock = taklif backend', () => {
  it('ro‘yxat: maydon xatosi va ortiqcha maydon — 400, eski versiya — OFFER_NOT_ACCEPTED, to‘g‘ri — 201 va PENDING ariza', async () => {
    const token = await registrationToken('+998901112233');
    const contract = await call('/legal/documents/operator-contract', null);
    const consent = await call('/legal/documents/personal-data-consent', null);
    const versions = { contractVersion: String(contract.json.data?.version), consentVersion: String(consent.json.data?.version) };

    const invalid = await call('/auth/register/operator', null, { method: 'POST', body: { ...DETAILS, pinfl: '123', registrationToken: token, ...versions, role: 'ADMIN' } });
    expect(invalid).toMatchObject({ status: 400, json: { errorCode: 'VALIDATION_ERROR' } });
    expect(invalid.json.details?.map((item) => item.field)).toEqual(['pinfl', 'role']);
    expect((await call('/auth/register/operator', null, { method: 'POST', body: { ...DETAILS, registrationToken: token, ...versions, contractVersion: '0.9' } })).json.errorCode).toBe('OFFER_NOT_ACCEPTED');
    expect((await call('/auth/register/operator', null, { method: 'POST', body: { ...DETAILS, registrationToken: 'eskirgan', ...versions } })).status).toBe(410);
    expect((await call('/auth/register/operator', null, { method: 'POST', body: { ...DETAILS, pinfl: '31203956780014', registrationToken: token, ...versions } })).json.errorCode).toBe('PINFL_TAKEN');

    const created = await call('/auth/register/operator', null, { method: 'POST', body: { ...DETAILS, registrationToken: token, ...versions } });
    expect(created.status).toBe(201);
    const session = String(created.json.data?.accessToken);
    expect((await call('/auth/me', session)).json.data).toMatchObject({ role: 'OPERATOR_LEAD', operatorKind: 'INDEPENDENT', name: 'Rahimov Aziz' });
    expect((await call('/operator/independent/me', session)).json.data).toMatchObject({ status: 'PENDING', contractCurrent: true, details: DETAILS });
    // Tasdiqsiz — ish joyi yopiq (mezon 1).
    expect((await call('/operator/queue-summary', session)).json.errorCode).toBe('OPERATOR_NOT_APPROVED');
    // Token bir martalik.
    expect((await call('/auth/register/operator', null, { method: 'POST', body: { ...DETAILS, registrationToken: token, ...versions } })).status).toBe(410);
  });

  it('shtatdagi operator — operatorKind STAFF, YaTT yo‘llari 403, ish joyi o‘zgarmaydi', async () => {
    expect((await call('/auth/me', STAFF_OPERATOR)).json.data).toMatchObject({ operatorKind: 'STAFF' });
    expect((await call('/operator/independent/me', STAFF_OPERATOR)).json.errorCode).toBe('NOT_INDEPENDENT_OPERATOR');
    expect((await call('/operator/earnings', STAFF_OPERATOR)).json.errorCode).toBe('NOT_INDEPENDENT_OPERATOR');
    expect((await call('/operator/independent/me', FINANCE)).status).toBe(403);
    expect((await call('/auth/me', FINANCE)).json.data).not.toHaveProperty('operatorKind');
  });

  it('SMS bilan kirish YaTT operatorga ochiq, shtatdagi operatorga — yo‘q', async () => {
    expect((await call('/auth/otp/send', null, { method: 'POST', body: { phone: '+998900005702', purpose: 'LOGIN' } })).status).toBe(200);
    expect((await call('/auth/otp/send', null, { method: 'POST', body: { phone: '+998900000003', purpose: 'LOGIN' } })).status).toBe(404);
  });

  it('admin navbati: rollar, filtr, limit; tasdiq — ish joyi ochiladi, qayta qaror — 409 (TC2)', async () => {
    expect((await call('/admin/operator-applications?status=PENDING', STAFF_OPERATOR)).status).toBe(403);
    expect((await call('/admin/operator-applications?status=NEW', ADMIN)).status).toBe(400);
    expect((await call('/admin/operator-applications?limit=101', ADMIN)).status).toBe(400);
    expect((await call('/admin/operator-applications?sort=asc', ADMIN)).json.message).toEqual(['property sort should not exist']);
    const queue = await call('/admin/operator-applications?status=PENDING&page=1&limit=100', ADMIN);
    expect(queue.json.data).toMatchObject({ total: 2, counts: { PENDING: 2, APPROVED: 2, REJECTED: 1 } });
    // Navbat — eng eskisi birinchi.
    expect((queue.json.data?.items as Array<{ id: string }>).map((item) => item.id)).toEqual(['OA-5704', 'OA-5702']);

    expect((await call('/operator/queue-summary', MALIKA)).status).toBe(403);
    expect((await call('/admin/operator-applications/OA-5702/approve', ADMIN, { method: 'POST', body: { note: 'x' } })).status).toBe(400);
    const approved = await call('/admin/operator-applications/OA-5702/approve', ADMIN, { method: 'POST', body: {} });
    expect(approved.json.data).toMatchObject({ status: 'APPROVED', decidedBy: 'Nodira Karimova' });
    expect((await call('/operator/independent/me', MALIKA)).json.data).toMatchObject({ status: 'APPROVED' });
    expect((await call('/operator/queue-summary', MALIKA)).status).toBe(200);
    expect((await call('/admin/operator-applications/OA-5702/reject', ADMIN, { method: 'POST', body: { reason: 'OTHER', comment: 'x' } })).json.errorCode).toBe('APPLICATION_NOT_PENDING');
    expect((await call('/admin/operator-applications/OA-9999', ADMIN)).status).toBe(404);
  });

  it('rad etish: sabab va izoh majburiy, izoh ≤ 500; rad etilgan ariza tuzatib qayta yuboriladi', async () => {
    const reject = (body: unknown) => call('/admin/operator-applications/OA-5704/reject', ADMIN, { method: 'POST', body });
    expect((await reject({ reason: 'WRONG', comment: 'x' })).json.details?.map((item) => item.field)).toEqual(['reason']);
    expect((await reject({ reason: 'OTHER', comment: '  ' })).json.details?.map((item) => item.field)).toEqual(['comment']);
    expect((await reject({ reason: 'OTHER', comment: 'a'.repeat(501) })).status).toBe(400);
    expect((await reject({ reason: 'PINFL_MISMATCH', comment: ' JShShIR mos emas ' })).json.data).toMatchObject({ status: 'REJECTED', rejectReason: 'PINFL_MISMATCH', rejectComment: 'JShShIR mos emas' });

    expect((await call('/operator/independent/application', MALIKA, { method: 'PUT', body: DETAILS })).json.errorCode).toBe('APPLICATION_NOT_EDITABLE');
    const resubmitted = await call('/operator/independent/application', BEKZOD, { method: 'PUT', body: { ...DETAILS, lastName: 'Tursunov', firstName: 'Bekzod' } });
    expect(resubmitted.json.data).toMatchObject({ status: 'PENDING', rejectReason: null, rejectComment: null });
    const row = await call('/admin/operator-applications/OA-5703', ADMIN);
    expect(row.json.data).toMatchObject({ status: 'PENDING', resubmissions: 1 });
  });

  it('shartnomaning yangi versiyasi: qabul qilguncha ish joyi yopiq, eski versiya — 400', async () => {
    expect((await call('/operator/independent/me', JAVOHIR)).json.data).toMatchObject({ status: 'APPROVED', contractCurrent: false });
    expect((await call('/operator/queue-summary', JAVOHIR)).json.errorCode).toBe('OPERATOR_CONTRACT_OUTDATED');
    expect((await call('/operator/independent/contract', JAVOHIR, { method: 'POST', body: { contractVersion: '0.9' } })).json.errorCode).toBe('OFFER_NOT_ACCEPTED');
    expect((await call('/operator/independent/contract', JAVOHIR, { method: 'POST', body: { contractVersion: '1.0' } })).json.data).toMatchObject({ contractCurrent: true });
    expect((await call('/operator/queue-summary', JAVOHIR)).status).toBe(200);
  });

  it('balans tengligi va pul yechish qoidalari: kam summa, kunlik, mavjuddan ko‘p (TC3, mezon 2)', async () => {
    const earnings = (await call('/operator/earnings', SARDOR)).json.data as Record<string, number>;
    expect(earnings).toMatchObject({ hold: 27_000, available: 66_000, paid: 60_000, accrued: 153_000, withdrawable: 66_000, minAmount: 50_000, taxPercent: 0, soldOrders: 17, blockReason: null });
    expect(earnings.accrued).toBe(earnings.available + earnings.hold + earnings.paid);

    const movements = (await call('/operator/earnings/movements?page=1&limit=100', SARDOR)).json.data as { items: Array<{ amount: number }> };
    expect(movements.items.reduce((total, item) => total + item.amount, 0)).toBe(earnings.available + earnings.hold);

    const withdraw = (amount: unknown) => call('/operator/withdrawals', SARDOR, { method: 'POST', body: { amount } });
    expect(await withdraw(40_000)).toMatchObject({ status: 400, json: { errorCode: 'BUSINESS_RULE_VIOLATION', reason: 'WITHDRAWAL_BELOW_MIN' } });
    expect((await withdraw(70_000)).json.reason).toBe('WITHDRAWAL_OVER_AVAILABLE');
    expect((await withdraw(50_000.5)).json.errorCode).toBe('VALIDATION_ERROR');
    const created = await withdraw(50_000);
    expect(created).toMatchObject({ status: 201, json: { data: { amount: 50_000, taxAmount: 0, netAmount: 50_000, status: 'REQUESTED', accountLast4: '6701' } } });
    expect((await withdraw(50_000)).json.reason).toBe('WITHDRAWAL_DAILY_LIMIT');
    expect((await call('/operator/earnings', SARDOR)).json.data).toMatchObject({ reserved: 50_000, withdrawable: 16_000, blockReason: 'DAILY_LIMIT' });
    expect((await call('/operator/withdrawals?limit=0', SARDOR)).status).toBe(400);
  });
});
