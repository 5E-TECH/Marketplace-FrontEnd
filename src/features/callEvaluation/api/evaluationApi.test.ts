import { http } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db, resetMockDb } from '../../../mocks/db';
import { clearMockReviewTemplates } from '../../../mocks/handlers/callEvaluations';
import { mockSupervisorCalls } from '../../../mocks/handlers/supervisor';
import { server } from '../../../mocks/node';
import { API, fail, ok } from '../../../mocks/utils';
import { mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { getApiErrorStatus } from '../../../shared/api/apiError';
import { httpClient } from '../../../shared/api/httpClient';
import { addDays, tashkentDate } from '../../../shared/lib/tashkentTime';
import { errorCodeOf } from '../../wholesalerCabinet/lib/httpStatus';
import { currentWeek } from '../lib/evaluationRules';
import type { CreateReviewBody, ReviewTemplate } from '../model/evaluationTypes';
import {
  createCallReview,
  findCallReview,
  getMyQuality,
  getMyReviews,
  getMyWeekReviewCount,
  getReviewQuota,
  getReviewTemplate,
  getTemplateVersions,
  isRouteMissing,
  saveReviewTemplate,
} from './evaluationApi';

/**
 * FE-64 (TEL-12): BE-89 baholash API si va MSW mocki — backend kabi: rollar (403), ParseLeadIdPipe va class-validator
 * (400 — real backenddan olingan xabarlar, tartib bilan), xizmat qoidalari (satr 400, 404, 409), yo'l yo'q (404 «Cannot
 * GET») — `available: false`. TC1, TC2, TC3, TC4 — API darajasida.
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

/** Xato javobi tanasi (`message`, `details`). */
interface ErrorBody {
  message?: unknown;
  details?: unknown;
  errorCode?: unknown;
}

function bodyOf(error: unknown): ErrorBody {
  return (error as { response?: { data?: ErrorBody } }).response?.data ?? {};
}

/** Noto'g'ri ID lar (yo'l parametri) — kontrakt tekshiruvi uchun o'zgaruvchida. */
const BAD_ID = 'abc';
const MISSING_ID = '999999';

async function template(): Promise<ReviewTemplate> {
  const result = await getReviewTemplate();
  if (!result.available || !result.data) throw new Error('varaqa kutilgan');
  return result.data;
}

/** Varaqa bo'yicha to'liq ball (oxirgi mezonda −`minus`). */
function fullBody(source: ReviewTemplate, comment?: string, minus = 0): CreateReviewBody {
  return {
    templateId: source.id,
    scores: source.criteria.map((criterion, index) => ({ key: criterion.key, score: criterion.maxScore - (index === source.criteria.length - 1 ? minus : 0) })),
    ...(comment === undefined ? {} : { comment }),
  };
}

/** Operatorning hali baholanmagan, suhbat bo'lgan va yozuvi tayyor qo'ng'irog'i (ro'yxatdagi). */
async function unreviewedCallOf(operatorId: string) {
  for (const call of mockSupervisorCalls().filter((item) => item.operatorId === operatorId && item.recording === 'READY' && item.endReason === 'ANSWERED')) {
    const result = await findCallReview({ id: call.id, operatorId, requestedAt: call.requestedAt });
    if (result.available && result.data === null) return call;
  }
  throw new Error('baholanmagan yozuv kutilgan');
}

async function quotaOf(operatorId: string, week = currentWeek()) {
  const result = await getReviewQuota(week);
  if (!result.available) throw new Error('kvota kutilgan');
  return result.data.operators.find((row) => row.operatorId === operatorId);
}

describe('FE-64: baholash API (BE-89) + MSW', () => {
  beforeEach(() => {
    resetMockDb();
    as('SUPERVISOR');
  });
  afterEach(() => {
    delete httpClient.defaults.headers.common.Authorization;
    server.resetHandlers();
  });

  it('varaqa: 3-versiya hozirgi, 6 mezon (kalit, og‘irlik, eng yuqori ball); versiyalar — yangisi birinchi (admin)', async () => {
    const current = await template();
    expect(current).toMatchObject({ id: '3', version: 3, totalWeight: 100, current: true, createdBy: 'U-0007' });
    expect(current.criteria.map((item) => item.key)).toEqual(['greeting', 'recording_notice', 'order_confirm', 'address_check', 'upsell', 'no_false_promises']);
    expect(current.criteria.every((item) => item.maxScore >= 1 && item.maxScore <= 10)).toBe(true);
    // Varaqa so'rovi parametrlarni e'tiborsiz qoldiradi (backendda DTO yo'q).
    expect((await httpClient.get('/call-reviews/template', { params: { x: 1 } })).status).toBe(200);
    as('ADMIN');
    const versions = await getTemplateVersions();
    expect(versions.map((item) => [item.version, item.current])).toEqual([[3, true], [2, false], [1, false]]);
  });

  it('TC1 + TC2 + TC3: baho saqlandi → kvota 2 → 3, operator ro‘yxatida birinchi (ball, izoh, mezonlar), reytingda', async () => {
    const current = await template();
    expect((await quotaOf('U-0003'))?.reviews).toBe(2);
    const call = await unreviewedCallOf('U-0003');
    const saved = await createCallReview({ callId: call.id, body: fullBody(current, '  Yaxshi suhbat, manzil aniq  ', 1) });
    // 5 mezon to'liq, oxirgisi 4/5 × 20 = 16 → 96.
    expect(saved).toMatchObject({
      callId: call.id, leadId: call.leadId, operatorId: 'U-0003', reviewerId: 'U-0004', templateId: '3', templateVersion: 3, total: 96,
      comment: 'Yaxshi suhbat, manzil aniq', weekStart: currentWeek(), callAt: call.requestedAt,
    });
    expect(saved.scores.at(-1)).toEqual({ key: 'no_false_promises', title: 'Taqiqlangan va’da berilmadi', weight: 20, maxScore: 5, score: 4 });
    expect(await quotaOf('U-0003')).toMatchObject({ reviews: 3, missing: 2, done: false, warning: false });
    expect(await findCallReview({ id: call.id, operatorId: 'U-0003', requestedAt: call.requestedAt })).toEqual({ available: true, data: saved });
    expect(db.userAudit[0]).toMatchObject({
      action: 'call.review.create', entityType: 'Call', entityId: call.id, actorId: 'U-0004',
      meta: { reviewId: saved.id, operatorId: 'U-0003', templateVersion: 3, total: 96 },
    });

    // Ikkinchi baho — 409 (bitta qo'ng'iroqqa bitta baho).
    expect(errorCodeOf(await rejected(createCallReview({ callId: call.id, body: fullBody(current) })))).toBe('CALL_REVIEW_EXISTS');

    as('OPERATOR_LEAD');
    const mine = await getMyReviews(1);
    if (!mine.available) throw new Error('baholar kutilgan');
    expect(mine.data.items[0]).toEqual(saved);
    expect(mine.data.items.every((item) => item.operatorId === 'U-0003')).toBe(true);
    expect(mine.data).toMatchObject({ total: 17, page: 1, limit: 10, totalPages: 2 });
    expect(mine.data.items).toHaveLength(10);
    expect(await getMyWeekReviewCount(currentWeek())).toEqual({ available: true, data: 3 });
    // O'z bahosi — ko'radi (boshqaniki va yo'q — 403, «rollar» testida).
    expect((await httpClient.get(`/call-reviews/${saved.id}`)).status).toBe(200);
    const today = tashkentDate();
    const quality = await getMyQuality(addDays(today, -29), today);
    expect(quality.qualityReviews).toBe(17);
    expect(quality.qualityScore).toBeGreaterThan(0);
    expect(quality.qualityScore).toBeLessThanOrEqual(100);
  });

  it('baho tanasi: class-validator xabarlari backend tartibida (ruxsatsiz maydon birinchi, ichki — prefiks bilan)', async () => {
    const call = await unreviewedCallOf('U-0003');
    const empty = bodyOf(await rejected(httpClient.post(`/calls/${call.id}/review`, {})));
    expect(empty.message).toEqual(['templateId musbat son bo‘lishi kerak', 'scores must contain no more than 20 elements', 'scores must contain at least 1 elements', 'scores must be an array']);
    const bad = bodyOf(await rejected(httpClient.post(`/calls/${call.id}/review`, { templateId: 'x', scores: [{ key: 'A', score: 11, x: 1 }], comment: 5, extra: 1 })));
    expect(bad.message).toEqual([
      'property extra should not exist', 'templateId musbat son bo‘lishi kerak', 'scores.0.property x should not exist',
      'scores.0.key must match /^[a-z][a-z0-9_]{0,39}$/ regular expression', 'scores.0.score must not be greater than 10',
      'comment must be shorter than or equal to 1000 characters', 'comment must be a string',
    ]);
    expect(bad.details).toEqual([
      { field: 'extra', error: 'property extra should not exist' }, { field: 'templateId', error: 'templateId musbat son bo‘lishi kerak' },
      { field: '', error: 'scores.0.property x should not exist' }, { field: '', error: 'scores.0.key must match /^[a-z][a-z0-9_]{0,39}$/ regular expression' },
      { field: '', error: 'scores.0.score must not be greater than 10' }, { field: 'comment', error: 'comment must be shorter than or equal to 1000 characters' },
      { field: 'comment', error: 'comment must be a string' },
    ]);
    const scalar = bodyOf(await rejected(httpClient.post(`/calls/${call.id}/review`, { templateId: '3', scores: 'a' })));
    expect(scalar.message).toEqual(['scores must contain no more than 20 elements', 'scores must contain at least 1 elements', 'scores must be an array', 'each value in nested property scores must be either object or array']);
    // `:id` — ParseLeadIdPipe (DTO dan oldin, satr).
    expect(bodyOf(await rejected(httpClient.post(`/calls/${BAD_ID}/review`, {}))).message).toBe('id musbat son bo‘lishi kerak');
  });

  it('baho qoidalari: 404 qo‘ng‘iroq, 409 suhbatsiz/yozuvsiz, 409 varaqa o‘zgargan, ballar — satr 400', async () => {
    const current = await template();
    const call = await unreviewedCallOf('U-0003');
    expect(bodyOf(await rejected(createCallReview({ callId: MISSING_ID, body: fullBody(current) })))).toMatchObject({ message: 'Qo‘ng‘iroq topilmadi', errorCode: 'NOT_FOUND' });
    const silent = mockSupervisorCalls().find((item) => item.endReason !== 'ANSWERED' || item.recording !== 'READY');
    if (!silent) throw new Error('baholab bo‘lmaydigan qo‘ng‘iroq kutilgan');
    expect(errorCodeOf(await rejected(createCallReview({ callId: silent.id, body: fullBody(current) })))).toBe('CALL_NOT_REVIEWABLE');
    expect(errorCodeOf(await rejected(createCallReview({ callId: call.id, body: { ...fullBody(current), templateId: '2' } })))).toBe('CALL_REVIEW_TEMPLATE_CHANGED');
    const message = async (body: CreateReviewBody) => bodyOf(await rejected(createCallReview({ callId: call.id, body }))).message;
    const scores = fullBody(current).scores;
    expect(await message({ templateId: '3', scores: [...scores, scores[0]] })).toBe('Ball takrorlangan: greeting');
    expect(await message({ templateId: '3', scores: [...scores, { key: 'foo', score: 1 }] })).toBe('Varaqada bunday mezon yo‘q: foo');
    expect(await message({ templateId: '3', scores: scores.slice(1) })).toBe('«Salomlashish va tanishtirish» mezoniga ball qo‘yilmagan');
    expect(await message({ templateId: '3', scores: [{ key: 'greeting', score: 6 }, ...scores.slice(1)] })).toBe('«Salomlashish va tanishtirish» balli 0–5 butun son');
    // Izohsiz baho — izoh null.
    expect((await createCallReview({ callId: call.id, body: fullBody(current) })).comment).toBeNull();
  });

  it('rollar: admin baholaydi, nazoratchi varaqani o‘zgartirmaydi, operator faqat o‘zinikini — 403', async () => {
    const current = await template();
    const call = await unreviewedCallOf('U-0003');
    expect(getApiErrorStatus(await rejected(saveReviewTemplate({ criteria: current.criteria })))).toBe(403);
    expect(getApiErrorStatus(await rejected(getTemplateVersions()))).toBe(403);
    // Nazoratchi ham qo'ng'iroq qiladi — o'z baholari yo'li ochiq (bo'sh).
    expect(await getMyReviews(1)).toMatchObject({ available: true, data: { items: [], total: 0 } });
    as('ADMIN');
    expect(await createCallReview({ callId: call.id, body: fullBody(current) })).toMatchObject({ reviewerId: 'U-0007', operatorId: 'U-0003' });
    expect(getApiErrorStatus(await rejected(getMyReviews(1)))).toBe(403);
    as('OPERATOR_LEAD');
    expect(getApiErrorStatus(await rejected(getReviewTemplate()))).toBe(403);
    expect(getApiErrorStatus(await rejected(getReviewQuota(currentWeek())))).toBe(403);
    expect(getApiErrorStatus(await rejected(httpClient.get('/call-reviews', { params: { operatorId: 'U-0003' } })))).toBe(403);
    expect(getApiErrorStatus(await rejected(createCallReview({ callId: call.id, body: fullBody(current) })))).toBe(403);
    const foreign = bodyOf(await rejected(httpClient.get(`/call-reviews/${MISSING_ID}`)));
    expect(foreign).toMatchObject({ message: 'Faqat o‘z baholaringizni ko‘ra olasiz', errorCode: 'FORBIDDEN' });
    expect(bodyOf(await rejected(httpClient.get('/operator/call-reviews', { params: { operatorId: '1', limit: 0 } }))).message)
      .toEqual(['property operatorId should not exist', 'limit must not be less than 1']);
    as('SUPERVISOR');
    expect(bodyOf(await rejected(httpClient.get(`/call-reviews/${MISSING_ID}`)))).toMatchObject({ message: 'Baho topilmadi', errorCode: 'NOT_FOUND' });
  });

  it('varaqa: admin saqlaydi — yangi versiya (audit), eski varaqa bilan baho — 409; DTO va xizmat xatolari', async () => {
    as('ADMIN');
    const current = await template();
    const criteria = [...current.criteria, { key: 'name_use', title: '  Mijozni ism bilan chaqirish ', weight: 5, maxScore: 3 }];
    const saved = await saveReviewTemplate({ criteria });
    expect(saved).toMatchObject({ id: '4', version: 4, current: true, totalWeight: 105, createdBy: 'U-0007' });
    expect(saved.criteria.at(-1)).toEqual({ key: 'name_use', title: 'Mijozni ism bilan chaqirish', weight: 5, maxScore: 3 });
    expect(db.userAudit[0]).toMatchObject({ action: 'call_review.template.update', entityType: 'CallReviewTemplate', entityId: '4', meta: { version: 4 } });
    expect((await getTemplateVersions()).map((item) => [item.version, item.current])).toEqual([[4, true], [3, false], [2, false], [1, false]]);
    // Bir xil tana — yana yangi versiya (versiya to'qnashuvi yo'q, oxirgi saqlagan yutadi).
    expect((await saveReviewTemplate({ criteria })).version).toBe(5);

    as('SUPERVISOR');
    const call = await unreviewedCallOf('U-0003');
    expect(errorCodeOf(await rejected(createCallReview({ callId: call.id, body: fullBody(current) })))).toBe('CALL_REVIEW_TEMPLATE_CHANGED');

    as('ADMIN');
    const put = async (body: unknown) => bodyOf(await rejected(httpClient.put('/admin/call-review-template', body)));
    expect((await put({})).message).toEqual(['criteria must contain no more than 20 elements', 'criteria must contain at least 1 elements', 'criteria must be an array']);
    expect((await put({ criteria: [], version: 1 })).message).toEqual(['property version should not exist', 'criteria must contain at least 1 elements']);
    expect((await put({ criteria: [{ key: '1a', title: 'x', weight: 0, maxScore: 11, description: 'd' }] })).message).toEqual([
      'criteria.0.property description should not exist', 'criteria.0.Kalit: lotin kichik harf bilan boshlanadi, 1–40 belgi (a-z0-9_)',
      'criteria.0.title must be longer than or equal to 2 characters', 'criteria.0.weight must not be less than 1', 'criteria.0.maxScore must not be greater than 10',
    ]);
    expect((await put({ criteria: [{ key: 5, title: 7, weight: 'a', maxScore: 2.5 }] })).message).toEqual([
      'criteria.0.Kalit: lotin kichik harf bilan boshlanadi, 1–40 belgi (a-z0-9_)', 'criteria.0.key must be a string',
      'criteria.0.title must be shorter than or equal to 120 characters', 'criteria.0.title must be longer than or equal to 2 characters', 'criteria.0.title must be a string',
      'criteria.0.weight must not be greater than 100', 'criteria.0.weight must not be less than 1', 'criteria.0.weight must be an integer number',
      'criteria.0.maxScore must be an integer number',
    ]);
    expect((await put({ criteria: [1] })).message).toEqual(['criteria.each value in nested property criteria must be either object or array']);
    const duplicate = await put({ criteria: [{ key: 'a', title: 'ab', weight: 1, maxScore: 1 }, { key: 'a', title: 'cd', weight: 1, maxScore: 1 }] });
    expect(duplicate).toMatchObject({ message: 'Mezon kaliti takrorlangan: a', errorCode: 'VALIDATION_ERROR' });
    expect(duplicate.details).toBeUndefined();
    expect((await put({ criteria: [{ key: 'a', title: '  a ', weight: 1, maxScore: 1 }] })).message).toBe('«a» nomi 2–120 belgi');
  });

  it('TC4 kvota: istalgan kun — o‘sha hafta; o‘tgan hafta yopiq, bajarmaganlar `warning`; kelgusi hafta bo‘sh; xatolar', async () => {
    const week = currentWeek();
    const quota = await getReviewQuota(addDays(week, 2));
    if (!quota.available) throw new Error('kvota kutilgan');
    expect(quota.data).toMatchObject({ weekStart: week, weekEnd: addDays(week, 6), required: 5, closed: false, operatorsTotal: 12, operatorsDone: 2 });
    // Backend tartibi: avval bajarilmaganlar, keyin operator raqami.
    expect(quota.data.operators.map((row) => row.done)).toEqual([...Array<boolean>(10).fill(false), true, true]);
    expect(quota.data.operators.find((row) => row.operatorId === 'U-1059')).toMatchObject({ reviews: 5, done: true, missing: 0, warning: false });

    const last = await getReviewQuota(addDays(week, -7));
    if (!last.available) throw new Error('kvota kutilgan');
    expect(last.data).toMatchObject({ closed: true, operatorsTotal: 12, operatorsDone: 5 });
    expect(last.data.operators.find((row) => row.operatorId === 'U-1058')).toMatchObject({ reviews: 2, missing: 3, warning: true });
    expect(last.data.operators.find((row) => row.operatorId === 'U-0003')).toMatchObject({ reviews: 5, done: true, warning: false });
    expect(last.data.operators.find((row) => row.operatorId === 'U-0003')?.averageScore).toBeGreaterThan(0);

    const future = await getReviewQuota(addDays(week, 14));
    expect(future).toMatchObject({ available: true, data: { closed: false, operators: [], operatorsTotal: 0 } });
    expect(bodyOf(await rejected(getReviewQuota('2026-13-01'))).message).toBe('week — YYYY-MM-DD sana');
    expect(bodyOf(await rejected(httpClient.get('/call-reviews/quota', { params: { week: 'abc', operatorId: 'x' } }))).message)
      .toEqual(['week — YYYY-MM-DD', 'operatorId musbat son bo‘lishi kerak']);
    expect(bodyOf(await rejected(httpClient.get('/call-reviews', { params: { operatorId: 'U-1', page: 0, limit: 101 } }))).message)
      .toEqual(['operatorId musbat son bo‘lishi kerak', 'page must not be less than 1', 'limit must not be greater than 100']);
  });

  it('varaqa kiritilmagan: shablon — null, versiyalar bo‘sh, baho — 409 CALL_REVIEW_TEMPLATE_MISSING', async () => {
    const call = await unreviewedCallOf('U-0003');
    clearMockReviewTemplates();
    expect(await getReviewTemplate()).toEqual({ available: true, data: null });
    expect(errorCodeOf(await rejected(createCallReview({ callId: call.id, body: { templateId: '3', scores: [{ key: 'greeting', score: 5 }] } })))).toBe('CALL_REVIEW_TEMPLATE_MISSING');
    as('ADMIN');
    expect(await getTemplateVersions()).toEqual([]);
  });

  it('backendda yo‘q (404 «Cannot GET …») — `available: false`; saqlash xatosi tanib olinadi; reytingda sifat yo‘q — null', async () => {
    server.use(
      http.get(`${API}/call-reviews/template`, () => fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/call-reviews/template')),
      http.get(`${API}/call-reviews/quota`, () => fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/call-reviews/quota')),
      http.get(`${API}/call-reviews`, () => fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/call-reviews')),
      http.post(`${API}/calls/:id/review`, () => fail(404, 'NOT_FOUND', 'Cannot POST /api/v1/calls/1/review')),
      http.get(`${API}/operator/call-reviews`, () => fail(404, 'NOT_FOUND', 'Cannot GET /api/v1/operator/call-reviews')),
      http.get(`${API}/operator/stats`, () => ok({ attempts: 3, confirmed: 1 })),
    );
    expect(await getReviewTemplate()).toEqual({ available: false });
    expect(await getReviewQuota(currentWeek())).toEqual({ available: false });
    expect(await findCallReview({ id: '1', operatorId: '22', requestedAt: '2026-12-16T07:00:00.000Z' })).toEqual({ available: false });
    const post = await rejected(createCallReview({ callId: '1', body: { templateId: '3', scores: [{ key: 'greeting', score: 5 }] } }));
    expect(isRouteMissing(post)).toBe(true);
    // Biznes 404 (qo'ng'iroq yo'q) — yo'l bor.
    expect(isRouteMissing({ isAxiosError: true, response: { status: 404, data: { message: 'Qo‘ng‘iroq topilmadi' } } })).toBe(false);
    as('OPERATOR_LEAD');
    expect(await getMyReviews(1)).toEqual({ available: false });
    expect(await getMyWeekReviewCount(currentWeek())).toEqual({ available: false });
    expect(await getMyQuality('2026-11-17', '2026-12-16')).toEqual({ qualityScore: null, qualityReviews: 0 });
  });
});
