import { http } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db, resetMockDb } from '../../../mocks/db';
import { mockSupervisorCalls } from '../../../mocks/handlers/supervisor';
import { server } from '../../../mocks/node';
import { API, fail } from '../../../mocks/utils';
import { mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { getApiErrorMessage, getApiErrorStatus } from '../../../shared/api/apiError';
import { httpClient } from '../../../shared/api/httpClient';
import { addDays } from '../../../shared/lib/tashkentTime';
import { errorCodeOf } from '../../wholesalerCabinet/lib/httpStatus';
import { currentWeek } from '../lib/evaluationRules';
import type { CreateEvaluationBody, EvaluationTemplate, SaveTemplateBody } from '../model/evaluationTypes';
import {
  createCallEvaluation,
  getCallEvaluation,
  getEvaluationQuota,
  getEvaluationTemplate,
  getMyEvaluations,
  isRouteMissing,
  saveEvaluationTemplate,
} from './evaluationApi';

/**
 * FE-64 (TEL-12): baholash taklif API (BE-89) mocki — strict NestJS kabi: rollar (403), class-validator (400),
 * biznes qoidalari (409), yo'l yo'q (404 «Cannot GET») — `available: false`. TC1, TC2, TC3 — API darajasida.
 */
const as = (role: Parameters<typeof mockUserByRole>[0]) => {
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

async function template(): Promise<EvaluationTemplate> {
  const result = await getEvaluationTemplate();
  if (!result.available) throw new Error('varaqa kutilgan');
  return result.data;
}

/** Varaqa bo'yicha to'liq ball (oxirgi mezonda −`minus`). */
function fullBody(source: EvaluationTemplate, comment = 'Manzilni yaxshi tekshirdingiz', minus = 0): CreateEvaluationBody {
  return {
    templateVersion: source.version,
    scores: source.criteria.map((criterion, index) => ({ criterionId: criterion.id, score: criterion.maxScore - (index === source.criteria.length - 1 ? minus : 0) })),
    comment,
  };
}

/** Dilnoza R. (U-0003) ning hali baholanmagan tayyor yozuvi. */
async function unevaluatedCallOf(operatorId: string) {
  for (const call of mockSupervisorCalls().filter((item) => item.operatorId === operatorId && item.recording === 'READY')) {
    const result = await getCallEvaluation(call.id);
    if (result.available && result.data === null) return call;
  }
  throw new Error('baholanmagan yozuv kutilgan');
}

async function quotaOf(operatorId: string, week = currentWeek()) {
  const result = await getEvaluationQuota(week);
  if (!result.available) throw new Error('kvota kutilgan');
  return result.data.operators.find((row) => row.operatorId === operatorId);
}

describe('FE-64: baholash API + MSW', () => {
  beforeEach(() => {
    resetMockDb();
    as('SUPERVISOR');
  });
  afterEach(() => {
    delete httpClient.defaults.headers.common.Authorization;
    server.resetHandlers();
  });

  it('varaqa: 6 mezon, yig‘indi 100, kvota 5; kvota — hamma operator, joriy hafta', async () => {
    const current = await template();
    expect(current.version).toBe(3);
    expect(current.criteria).toHaveLength(6);
    expect(current.criteria.reduce((sum, item) => sum + item.maxScore, 0)).toBe(100);
    expect(current).toMatchObject({ maxTotal: 100, weeklyQuota: 5, updatedByName: 'Nodira K.' });
    const quota = await getEvaluationQuota(currentWeek());
    if (!quota.available) throw new Error('kvota kutilgan');
    expect(quota.data).toMatchObject({ week: currentWeek(), weekEnd: addDays(currentWeek(), 6), target: 5 });
    expect(quota.data.operators).toHaveLength(12);
    expect(quota.data.operators.find((row) => row.operatorId === 'U-1059')?.evaluated).toBe(5);
  });

  it('TC1 + TC3: baho saqlandi → kvota soni oshdi, operator baholarida birinchi (izoh bilan)', async () => {
    const current = await template();
    const before = await quotaOf('U-0003');
    expect(before?.evaluated).toBe(2);
    const call = await unevaluatedCallOf('U-0003');
    const saved = await createCallEvaluation({ callId: call.id, body: fullBody(current, 'Yaxshi suhbat, manzil aniq', 5) });
    expect(saved).toMatchObject({ callId: call.id, operatorId: 'U-0003', total: 95, maxTotal: 100, percent: 95, evaluatorName: 'Rustam Q.', comment: 'Yaxshi suhbat, manzil aniq' });
    expect((await quotaOf('U-0003'))?.evaluated).toBe(3);
    const fetched = await getCallEvaluation(call.id);
    expect(fetched.available && fetched.data?.id).toBe(saved.id);
    expect(db.userAudit[0]).toMatchObject({ action: 'call.evaluation.create', entityId: call.id });

    // Ikkinchi baho — 409 (bitta qo'ng'iroqqa bitta baho).
    const again = await rejected(createCallEvaluation({ callId: call.id, body: fullBody(current) }));
    expect(errorCodeOf(again)).toBe('CALL_ALREADY_EVALUATED');

    as('OPERATOR_LEAD');
    const mine = await getMyEvaluations(1);
    if (!mine.available) throw new Error('baholar kutilgan');
    expect(mine.data.items[0]).toMatchObject({ id: saved.id, total: 95, comment: 'Yaxshi suhbat, manzil aniq' });
    expect(mine.data.items.every((item) => item.operatorId === 'U-0003')).toBe(true);
    expect(mine.data.summary).toMatchObject({ weekEvaluated: 3, target: 5 });
    expect(mine.data.total).toBe(17);
    expect(mine.data.items).toHaveLength(10);
  });

  it('baho validatsiyasi: ball > max, mezon yetishmaydi, izoh qisqa, ortiqcha maydon — 400; eski varaqa — 409', async () => {
    const current = await template();
    const call = await unevaluatedCallOf('U-0003');
    const over = fullBody(current);
    over.scores[0].score += 1;
    expect(getApiErrorMessage(await rejected(createCallEvaluation({ callId: call.id, body: over })))).toContain('uchun ball 0 dan');
    const short = { ...fullBody(current), scores: fullBody(current).scores.slice(1) };
    expect(getApiErrorMessage(await rejected(createCallEvaluation({ callId: call.id, body: short })))).toContain('Har mezonga bitta ball');
    expect(getApiErrorStatus(await rejected(createCallEvaluation({ callId: call.id, body: fullBody(current, 'ok') })))).toBe(400);
    const extra = await rejected(httpClient.post(`/calls/${call.id}/evaluation`, { ...fullBody(current), total: 100 }));
    expect(getApiErrorMessage(extra)).toContain('property total should not exist');
    const stale = await rejected(createCallEvaluation({ callId: call.id, body: { ...fullBody(current), templateVersion: 2 } }));
    expect(errorCodeOf(stale)).toBe('TEMPLATE_VERSION_CONFLICT');
    const missingCall = await rejected(getCallEvaluation('999999'));
    expect(getApiErrorStatus(missingCall)).toBe(404);
    expect(isRouteMissing(missingCall)).toBe(false);
  });

  it('rollar: admin va operator baholay olmaydi, nazoratchi varaqani o‘zgartira olmaydi, operator faqat o‘zinikini — 403', async () => {
    const current = await template();
    const call = await unevaluatedCallOf('U-0003');
    expect(getApiErrorStatus(await rejected(saveEvaluationTemplate({ version: 3, criteria: current.criteria.map(({ id, title, maxScore }) => ({ id, title, maxScore })) })))).toBe(403);
    expect(getApiErrorStatus(await rejected(getMyEvaluations(1)))).toBe(403);
    as('ADMIN');
    expect(getApiErrorStatus(await rejected(createCallEvaluation({ callId: call.id, body: fullBody(current) })))).toBe(403);
    as('OPERATOR_LEAD');
    expect(getApiErrorStatus(await rejected(getEvaluationTemplate()))).toBe(403);
    expect(getApiErrorStatus(await rejected(getEvaluationQuota(currentWeek())))).toBe(403);
    expect(getApiErrorStatus(await rejected(httpClient.get('/operator/evaluations', { params: { operatorId: 'U-1059' } })))).toBe(400);
  });

  it('varaqa: admin saqlaydi (versiya +1, audit); yig‘indi ≠ 100, takror nom — 400; eski versiya — 409', async () => {
    as('ADMIN');
    const current = await template();
    const first = current.criteria[0];
    const criteria: SaveTemplateBody['criteria'] = [
      ...current.criteria.map(({ id, title, maxScore }, index) => ({ id, title, maxScore: index === 0 ? maxScore - 5 : maxScore })),
      { title: 'Mijozni ism bilan chaqirish', maxScore: 5 },
    ];
    const bad = await rejected(saveEvaluationTemplate({ version: 3, criteria: criteria.slice(0, -1) }));
    expect(getApiErrorMessage(bad)).toContain('Ballar yig‘indisi 100 bo‘lishi kerak (hozir 95)');
    const duplicate = await rejected(saveEvaluationTemplate({ version: 3, criteria: [...criteria.slice(0, -1), { title: first.title.toUpperCase(), maxScore: 5 }] }));
    expect(getApiErrorMessage(duplicate)).toContain('takrorlanmasin');
    const saved = await saveEvaluationTemplate({ version: 3, criteria });
    expect(saved.version).toBe(4);
    expect(saved.criteria).toHaveLength(7);
    expect(saved.criteria[6]).toMatchObject({ id: 'c7', title: 'Mijozni ism bilan chaqirish', maxScore: 5 });
    expect(db.userAudit[0]).toMatchObject({ action: 'call-evaluation.template.update', entityId: '4' });
    const conflict = await rejected(saveEvaluationTemplate({ version: 3, criteria }));
    expect(errorCodeOf(conflict)).toBe('TEMPLATE_VERSION_CONFLICT');
  });

  it('kvota: week faqat dushanba, kelgusi hafta — 400; o‘tgan hafta bor', async () => {
    expect(getApiErrorStatus(await rejected(getEvaluationQuota(addDays(currentWeek(), 1))))).toBe(400);
    expect(getApiErrorStatus(await rejected(getEvaluationQuota(addDays(currentWeek(), 7))))).toBe(400);
    expect((await quotaOf('U-1058', addDays(currentWeek(), -7)))?.evaluated).toBe(2);
  });

  it('backendda yo‘q (404 «Cannot GET …») — `available: false`; saqlash xatosi tanib olinadi', async () => {
    server.use(
      http.get(`${API}/call-evaluations/template`, () => fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/call-evaluations/template')),
      http.get(`${API}/call-evaluations/quota`, () => fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/call-evaluations/quota')),
      http.get(`${API}/calls/:id/evaluation`, () => fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/calls/1/evaluation')),
      http.post(`${API}/calls/:id/evaluation`, () => fail(404, 'NOT_FOUND', 'Cannot POST /api/v1/calls/1/evaluation')),
      http.get(`${API}/operator/evaluations`, () => fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/operator/evaluations')),
    );
    expect(await getEvaluationTemplate()).toEqual({ available: false });
    expect(await getEvaluationQuota(currentWeek())).toEqual({ available: false });
    expect(await getCallEvaluation('1')).toEqual({ available: false });
    const post = await rejected(createCallEvaluation({ callId: '1', body: { templateVersion: 3, scores: [], comment: 'abc' } }));
    expect(isRouteMissing(post)).toBe(true);
    as('OPERATOR_LEAD');
    expect(await getMyEvaluations(1)).toEqual({ available: false });
  });
});
