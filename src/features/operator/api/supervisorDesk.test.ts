import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetMockDb } from '../../../mocks/db';
import { mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { getApiErrorCode } from '../../../shared/api/apiError';
import { httpClient } from '../../../shared/api/httpClient';
import { tashkentDate } from '../../../shared/lib/tashkentTime';
import { getOperatorLeads, getOperatorState, getOperatorStats, getQueueSummary, submitLeadResult, takeNextLead, updateOperatorState } from './operatorApi';

/**
 * FE-32: nazoratchi operator ish joyida — mock backend bilan bir xil (operator-leads controller SUPERVISOR ga ochiq,
 * `takeNext` rolga qaramaydi, urinish so'rov egasiga yoziladi). Nazoratchi — Rustam Q. (U-0004).
 */
const as = (role: 'SUPERVISOR' | 'OPERATOR_LEAD' | 'AFFILIATE') => {
  httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(mockUserByRole(role))}`;
};

async function rejected(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('So‘rov rad etilishi kerak edi');
}

describe('FE-32 nazoratchi ish joyi + MSW', () => {
  beforeEach(() => resetMockDb());
  afterEach(() => {
    delete httpClient.defaults.headers.common.Authorization;
  });

  it('holat qatori yo‘q — «Oflayn», lid berilmaydi (409 OPERATOR_OFFLINE)', async () => {
    as('SUPERVISOR');
    expect((await getOperatorState()).state).toBe('OFFLINE');
    expect(getApiErrorCode(await rejected(takeNextLead()))).toBe('OPERATOR_OFFLINE');
  });

  it('onlayn — navbat boshidagi lid nazoratchiga bron; operator bronlari o‘zgarmaydi; tarixda nazoratchi', async () => {
    as('OPERATOR_LEAD');
    const operatorBefore = (await getOperatorLeads()).map((lead) => lead.id);
    as('SUPERVISOR');
    await updateOperatorState('ONLINE');
    const lead = await takeNextLead();
    expect(lead.id).toBe('L-1275');
    expect(lead.history.at(-1)).toMatchObject({ toStatus: 'BOOKED', actor: 'Rustam Q.' });
    expect((await getOperatorLeads()).map((item) => item.id)).toEqual(['L-1275']);
    as('OPERATOR_LEAD');
    expect((await getOperatorLeads()).map((item) => item.id)).toEqual(operatorBefore);
  });

  it('tanaffus va bron chegarasi nazoratchiga ham', async () => {
    as('SUPERVISOR');
    await updateOperatorState('BREAK');
    expect(getApiErrorCode(await rejected(takeNextLead()))).toBe('OPERATOR_ON_BREAK');
    await updateOperatorState('ONLINE');
    for (let index = 0; index < 5; index += 1) await takeNextLead();
    expect(getApiErrorCode(await rejected(takeNextLead()))).toBe('BOOKING_LIMIT_REACHED');
  });

  it('natija — nazoratchining o‘z statistikasiga; operator statistikasi o‘zgarmaydi; queue-summary da nazoratchi qatori', async () => {
    const today = tashkentDate();
    as('OPERATOR_LEAD');
    const operatorBefore = await getOperatorStats(today, today);
    as('SUPERVISOR');
    await updateOperatorState('ONLINE');
    const lead = await takeNextLead();
    const callbackAt = new Date(Date.now() + 2 * 60 * 60_000).toISOString();
    expect(await submitLeadResult(lead.id, { outcome: 'CALL_LATER', callbackAt })).toMatchObject({ leadId: lead.id, status: 'CALLBACK' });
    expect(await getOperatorStats(today, today)).toMatchObject({ attempts: 1, confirmed: 0, approveRate: 0 });
    const summary = await getQueueSummary();
    expect(summary.operators.find((item) => item.operatorId === 'U-0004')).toMatchObject({ name: 'Rustam Qodirov', state: 'ONLINE', scheduledCalls: 1 });
    as('OPERATOR_LEAD');
    expect(await getOperatorStats(today, today)).toEqual(operatorBefore);
  });

  it('sotuvchi — 403 (backend `@Roles`)', async () => {
    as('AFFILIATE');
    expect(getApiErrorCode(await rejected(getOperatorState()))).toBe('FORBIDDEN');
  });
});
