import axios from 'axios';
import { afterEach, describe, expect, it } from 'vitest';
import { db } from '../../../mocks/db';
import { findMockUserById, mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { getApiErrorFields, getApiErrorMessage } from '../../../shared/api/apiError';
import { httpClient } from '../../../shared/api/httpClient';
import {
  assignTeam, changeTeamSupervisor, createTeam, deleteOperatorPhone, getOperatorPhone, getOperatorsLive, getOperatorsStats, parseOperatorMetricsRow, setOperatorPhone, statsRange,
} from './operatorsApi';
import { createStaff } from './staffApi';

/** FE-15 «Operatorlar jamoasi»: queue-summary (BE-13/BE-25) va taklif endpointlari (§13) — mock orqali. */
const as = (role: string) => {
  httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(mockUserByRole(role as never))}`;
};
const statusOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    return axios.isAxiosError(error) ? error.response?.status : 'not-axios';
  }
  return 'ok';
};

afterEach(() => {
  delete httpClient.defaults.headers.common.Authorization;
});

describe('operatorlar jamoasi', () => {
  it('jonli holat: xodim ID si bilan, holat qachondan (taklif) va telefoniya bosqichi', async () => {
    as('ADMIN');
    const live = await getOperatorsLive();
    const shohruh = live.find((item) => item.operatorId === 'U-1059');
    expect(shohruh).toMatchObject({ state: 'ONLINE', activeBookings: 2, maxBookings: 5, scheduledCalls: 4, activity: { kind: 'IN_CALL', leadId: 'L-1249' } });
    expect(shohruh?.since).toEqual(expect.any(String));
    expect(live.find((item) => item.operatorId === 'U-1066')?.state).toBe('BREAK');
  });

  it('telefon (FE-105): GET — biriktirilgan raqam, biriktirilmagan — null (backend 404)', async () => {
    as('ADMIN');
    expect(await getOperatorPhone('U-1059')).toMatchObject({ operatorId: 'U-1059', kind: 'EXTENSION', value: '1059' });
    expect(await getOperatorPhone('U-1062')).toMatchObject({ kind: 'MOBILE', value: '+998901231062' });
    expect(await getOperatorPhone('U-1055')).toBeNull();
  });

  it('telefon: PUT — raqam tozalanadi, audit operator.phone.set; band raqam — 409; noto‘g‘ri format — backend xabari', async () => {
    as('ADMIN');
    expect(await setOperatorPhone({ id: 'U-1055', kind: 'MOBILE', value: '+998 (90) 555-10-55' })).toMatchObject({ operatorId: 'U-1055', kind: 'MOBILE', value: '+998905551055' });
    expect(db.userAudit[0]).toMatchObject({ action: 'operator.phone.set', entityType: 'Operator', entityId: 'U-1055', meta: { before: null, after: { kind: 'MOBILE', value: '+998905551055' } } });
    expect(await statusOf(setOperatorPhone({ id: 'U-1055', kind: 'EXTENSION', value: '1059' }))).toBe(409);
    const invalid = await setOperatorPhone({ id: 'U-1055', kind: 'EXTENSION', value: '1' }).catch((error: unknown) => error);
    expect(getApiErrorMessage(invalid)).toBe('Ichki raqam 2–10 ta raqam bo‘lishi kerak');
    const long = await setOperatorPhone({ id: 'U-1055', kind: 'EXTENSION', value: '1'.repeat(21) }).catch((error: unknown) => error);
    expect(getApiErrorFields(long)).toEqual(['value']);
    // Telefon faqat operator / nazoratchi / superadminga — moliya xodimiga 400.
    expect(await statusOf(setOperatorPhone({ id: 'U-0006', kind: 'EXTENSION', value: '6006' }))).toBe(400);
  });

  it('telefon: DELETE — o‘chirildi true, keyin false; faqat ADMIN va SUPERADMIN', async () => {
    as('SUPERADMIN');
    expect(await deleteOperatorPhone({ id: 'U-1059' })).toBe(true);
    expect(db.userAudit[0]).toMatchObject({ action: 'operator.phone.delete', entityId: 'U-1059', meta: { before: { kind: 'EXTENSION', value: '1059' } } });
    expect(await deleteOperatorPhone({ id: 'U-1059' })).toBe(false);
    as('SUPERVISOR');
    expect(await statusOf(getOperatorPhone('U-1057'))).toBe(403);
    expect(await statusOf(setOperatorPhone({ id: 'U-1057', kind: 'EXTENSION', value: '1057' }))).toBe(403);
  });

  it('ko‘rsatkichlar (QA 12-21, b0e9ab7): admin — /admin/metrics, nazoratchi — /supervisor/metrics, groupBy=OPERATOR', async () => {
    expect(statsRange('week', Date.parse('2026-11-27T10:00:00Z'))).toEqual({ from: '2026-11-21', to: '2026-11-27' });
    const urls: string[] = [];
    const spy = httpClient.interceptors.request.use((config) => {
      urls.push(`${config.url ?? ''}?${new URLSearchParams(config.params as Record<string, string>).toString()}`);
      return config;
    });
    try {
      as('ADMIN');
      const today = await getOperatorsStats('today', 'admin');
      // valid ← worked, sold ← delivered, shipped ← delivered + refused; suhbatlar soni backendda yo'q — null.
      expect(today?.find((row) => row.operatorId === 'U-0003')).toEqual({ operatorId: 'U-0003', attempts: 38, confirmed: 9, valid: 22, approveRate: 41, firstCallMedianMinutes: 4, sold: 0, shipped: 0, answered: null });
      const week = await getOperatorsStats('week', 'admin');
      expect(week?.find((row) => row.operatorId === 'U-0003')).toMatchObject({ attempts: 391, confirmed: 94, valid: 216, approveRate: 44, sold: 18, shipped: 25 });
      expect(week?.some((row) => row.operatorId === 'TOTAL')).toBe(false);
      as('SUPERVISOR');
      const team = await getOperatorsStats('today', 'supervisor');
      expect(team?.find((row) => row.operatorId === 'U-1059')).toMatchObject({ attempts: 41, confirmed: 11, valid: 24, approveRate: 46 });
      expect(urls.map((url) => url.replace(/from=[\d-]+&to=[\d-]+/, 'from&to'))).toEqual([
        '/admin/metrics?from&to&groupBy=OPERATOR', '/admin/metrics?from&to&groupBy=OPERATOR', '/supervisor/metrics?from&to&groupBy=OPERATOR',
      ]);
      // Backend rollari: nazoratchiga /admin/metrics, adminga /supervisor/metrics — 403.
      expect(await statusOf(getOperatorsStats('today', 'admin'))).toBe(403);
      as('ADMIN');
      expect(await statusOf(getOperatorsStats('today', 'supervisor'))).toBe(403);
    } finally {
      httpClient.interceptors.request.eject(spy);
    }
  });

  it('ko‘rsatkichlar qatori: backend `PlatformLeadMetricsRowDto` (operator kesimi) → jadval qatori', () => {
    const row = { key: '22', clicks: null, leads: null, invalid: null, duplicates: null, validLeads: null, noContact: null, attempts: 12, worked: 7, confirmed: 3, delivered: 2, refused: 1, validLeadRate: null, approveRate: 43, saleRate: 67, lostLeadRate: null, firstCallMedianMinutes: null, averageCheck: null, affiliateIncome: null, epc: null };
    expect(parseOperatorMetricsRow(row)).toEqual({ operatorId: '22', attempts: 12, confirmed: 3, valid: 7, approveRate: 43, firstCallMedianMinutes: null, sold: 2, shipped: 3, answered: null });
    // Davrda tasdiqlangan buyurtmalar hali yakunlanmagan: sotilish 0 / 0 — foiz chiqmaydi («—»).
    expect(parseOperatorMetricsRow({ ...row, delivered: 0, refused: 0, approveRate: null })).toMatchObject({ sold: 0, shipped: 0, approveRate: null });
  });

  it('jamoa: yangi operator, jamoaga biriktirish; band nazoratchi — 409; nazoratchi bo‘lmagan — 400', async () => {
    as('ADMIN');
    const created = await createStaff({ firstName: 'Bahrom', lastName: 'Olimov', phone: '+998912457013', role: 'OPERATOR_LEAD', teamId: null });
    expect(findMockUserById(created.user.id)?.staff).toMatchObject({ teamId: null });
    await assignTeam({ id: created.user.id, teamId: 'T-1' });
    expect(findMockUserById(created.user.id)?.staff?.teamId).toBe('T-1');
    expect(db.userAudit[0]).toMatchObject({ action: 'user.team.update', meta: { before: { teamId: null }, after: { teamId: 'T-1' } } });
    expect(await statusOf(createTeam('U-0004'))).toBe(409);
    expect(await statusOf(changeTeamSupervisor({ teamId: 'T-1', supervisorId: 'U-1053' }))).toBe(400);
  });
});
