import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { db } from '../../../mocks/db';
import { mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { server } from '../../../mocks/node';
import { API } from '../../../mocks/utils';
import { httpClient } from '../../../shared/api/httpClient';
import { tashkentDate } from '../../../shared/lib/tashkentTime';
import { periodRange } from '../lib/profileView';
import { getOperatorPeriodStats, getOperatorProfile, parseOperatorPeriodStats, parseOperatorProfile, requestBonusRevoke } from './operatorProfileApi';

const asSupervisor = () => {
  httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(mockUserByRole('SUPERVISOR'))}`;
};

/** FE-21 operator profili — taklif endpointlar (docs/api-taklif/fe-21-operator-profili.md) mock orqali. */
describe('operator profili API + MSW', () => {
  afterEach(() => {
    delete httpClient.defaults.headers.common.Authorization;
  });

  it('profil: hisob, «Bugun», jamoa; Temur K. — ochiq soxta tasdiq hodisasi', async () => {
    asSupervisor();
    const dilnoza = await getOperatorProfile('U-0003');
    expect(dilnoza).toMatchObject({ operatorId: 'U-0003', code: 'U-0003', softphone: { workspace: 'BROWSER' }, openIncident: null, bonus: { revoked: null, request: null } });
    expect(dilnoza?.today).toMatchObject({ attempts: 38, answered: 25, confirmed: 9, valid: 22, upsellRate: null, bonusAmount: null });
    expect(dilnoza?.team?.valid).toBeGreaterThan(0);
    const temur = await getOperatorProfile('U-1062');
    expect(temur?.openIncident).toMatchObject({ id: 'FI-2041', rule: 'FAKE_CONFIRM', status: 'IN_REVIEW', orderIds: ['L-1258', 'L-1240'] });
    expect((await getOperatorProfile('U-1058'))?.bonus.revoked).toMatchObject({ decidedBy: 'Nodira Karimova', rule: 'FAKE_CONFIRM', orderIds: ['L-1219'] });
  });

  it('404 — null: boshqa jamoa operatori yoki endpoint backendda hali yo‘q', async () => {
    asSupervisor();
    expect(await getOperatorProfile('U-9999')).toBeNull();
    server.use(
      http.get(`${API}/supervisor/operators/:id/profile`, () => HttpResponse.json({ message: 'Not Found' }, { status: 404 })),
      http.get(`${API}/supervisor/operators/:id/stats`, () => HttpResponse.json({ message: 'Not Found' }, { status: 404 })),
    );
    expect(await getOperatorProfile('U-0003')).toBeNull();
    expect(await getOperatorPeriodStats('U-0003', periodRange('last7', tashkentDate()))).toBeNull();
  });

  it('500 — xato (null emas): sahifa «Profil ochilmadi» ni ko‘rsatadi', async () => {
    asSupervisor();
    server.use(http.get(`${API}/supervisor/operators/:id/profile`, () => HttpResponse.json({ message: 'x' }, { status: 500 })));
    await expect(getOperatorProfile('U-0003')).rejects.toMatchObject({ response: { status: 500 } });
  });

  it('davr: 7 kunda 94 tasdiq, yakunlangan 18 / 7 (28%), dam olish kuni; jamoa 72 / 244; 31 kundan ortiq — 400', async () => {
    asSupervisor();
    const range = periodRange('last7', tashkentDate());
    const stats = await getOperatorPeriodStats('U-0003', range);
    expect(stats?.days).toHaveLength(7);
    expect(stats?.days.filter((item) => !item.workday)).toHaveLength(1);
    expect(stats?.total).toMatchObject({ attempts: 391, confirmed: 94, received: 18, refused: 7, open: 69, firstCallMedianMinutes: 5 });
    expect(stats?.team).toEqual({ received: 172, refused: 72 });
    await expect(getOperatorPeriodStats('U-0003', { from: '2026-01-01', to: '2026-03-01' })).rejects.toMatchObject({ response: { status: 400 } });
  });

  it('bonusni qaytarish so‘rovi: sababsiz 400; yuborilgach PENDING va audit; ikkinchisi 409; hodisasiz 409', async () => {
    asSupervisor();
    const input = { operatorId: 'U-1062', incidentId: 'FI-2041', orderIds: ['L-1258'] };
    await expect(requestBonusRevoke({ ...input, reason: '  ' })).rejects.toMatchObject({ response: { status: 400 } });
    const saved = await requestBonusRevoke({ ...input, reason: 'Yozuvlarda mijoz buyurtmani aniq tasdiqlamagan' });
    expect(saved.status).toBe('PENDING');
    expect(db.userAudit[0]).toMatchObject({ action: 'operator.bonus.revoke-request', entityId: 'U-1062', meta: { incidentId: 'FI-2041', orderIds: ['L-1258'] } });
    expect((await getOperatorProfile('U-1062'))?.bonus.request).toMatchObject({ id: saved.id, status: 'PENDING' });
    await expect(requestBonusRevoke({ ...input, reason: 'yana' })).rejects.toMatchObject({ response: { status: 409, data: { errorCode: 'CONFLICT' } } });
    await expect(requestBonusRevoke({ operatorId: 'U-0003', incidentId: 'FI-2041', orderIds: [], reason: 'sabab' }))
      .rejects.toMatchObject({ response: { status: 409, data: { errorCode: 'FRAUD_INCIDENT_CLOSED' } } });
  });

  it('parser: o‘ralgan javob, jami kelmasa kunlardan yig‘iladi; operatorId siz — xato', () => {
    const stats = parseOperatorPeriodStats({ data: { days: [
      { date: '2027-01-14', attempts: 10, confirmed: 4, valid: 8, received: 2, refused: 1 },
      { date: '2027-01-13', workday: false },
      { date: 'xato' },
    ] } }, { from: '2027-01-08', to: '2027-01-14' });
    expect(stats).toMatchObject({ from: '2027-01-08', to: '2027-01-14', team: null });
    expect(stats.days.map((item) => [item.date, item.workday])).toEqual([['2027-01-14', true], ['2027-01-13', false]]);
    expect(stats.total).toEqual({ attempts: 10, confirmed: 4, valid: 8, firstCallMedianMinutes: null, received: 2, refused: 1, open: 1 });
    expect(() => parseOperatorProfile({ data: { name: 'x' } })).toThrow();
    const profile = parseOperatorProfile({ data: { operatorId: 'U-1', softphone: { account: '1', workspace: 'NOMA’LUM' }, openIncident: { id: 'FI-1' }, bonus: { request: { id: 'R', status: 'X' } } } });
    expect(profile).toMatchObject({ softphone: { workspace: 'BROWSER' }, today: null, team: null, openIncident: null, bonus: { revoked: null, request: { status: 'PENDING' } } });
  });
});
