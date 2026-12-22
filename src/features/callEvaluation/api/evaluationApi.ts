import axios from 'axios';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto, readDtoPage } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { shortOptionalName } from '../../../shared/lib/personName';
import type {
  CallEvaluation,
  CreateEvaluationBody,
  EvaluationQuota,
  EvaluationTemplate,
  Maybe,
  MyEvaluationsPage,
  SaveTemplateBody,
} from '../model/evaluationTypes';

/**
 * Baholash API si (FE-64, TEL-12) — taklif (BE-89, docs/api-taklif/fe-64-baholash.md):
 * `GET|PUT /call-evaluations/template`, `GET /call-evaluations/quota?week=`, `GET|POST /calls/{id}/evaluation`,
 * `GET /operator/evaluations`. Backendda yo'l yo'q bo'lsa (NestJS 404 «Cannot GET …») — `{ available: false }`:
 * sahifa «server hali bermaydi» holatini ko'rsatadi, soxta ma'lumot chizilmaydi.
 */

/** Yo'l backendda yo'q: 404 va NestJS matni «Cannot GET /api/v1/…» (biznes 404 — «Qo‘ng‘iroq topilmadi» — emas). */
export function isRouteMissing(error: unknown): boolean {
  if (!axios.isAxiosError(error) || error.response?.status !== 404) return false;
  const data: unknown = error.response.data;
  const message: unknown = typeof data === 'object' && data !== null && 'message' in data ? data.message : null;
  return typeof message === 'string' && /^Cannot (GET|POST|PUT|PATCH|DELETE)\b/.test(message.trim());
}

async function optional<T>(load: () => Promise<T>): Promise<Maybe<T>> {
  try {
    return { available: true, data: await load() };
  } catch (error) {
    if (isRouteMissing(error)) return { available: false };
    throw error;
  }
}

const EVALUATION_KEYS = ['id', 'callId', 'operatorId', 'total', 'maxTotal', 'scores', 'comment', 'createdAt'] as const;

/** Ismlar qisqa ko'rinishda («Rustam Q.»), foiz — server bermasa ball yig'indisidan. */
function evaluationView(value: CallEvaluation): CallEvaluation {
  return {
    ...value,
    operatorName: shortOptionalName(value.operatorName) ?? '',
    evaluatorName: shortOptionalName(value.evaluatorName) ?? '',
    percent: typeof value.percent === 'number' ? value.percent : value.maxTotal > 0 ? Math.round((value.total * 100) / value.maxTotal) : 0,
  };
}

export function getEvaluationTemplate(signal?: AbortSignal): Promise<Maybe<EvaluationTemplate>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/call-evaluations/template', { signal });
    const template = readDto<EvaluationTemplate>(data, ['version', 'criteria', 'maxTotal']);
    return { ...template, updatedByName: shortOptionalName(template.updatedByName ?? null) };
  });
}

/** Varaqani to'liq saqlash (admin, superadmin): versiya eskirgan bo'lsa — 409 `TEMPLATE_VERSION_CONFLICT`. */
export async function saveEvaluationTemplate(body: SaveTemplateBody): Promise<EvaluationTemplate> {
  const { data } = await httpClient.put<unknown>('/call-evaluations/template', body, { timeout: REQUEST_TIMEOUT.action });
  return readDto<EvaluationTemplate>(data, ['version', 'criteria', 'maxTotal']);
}

export function getEvaluationQuota(week: string, signal?: AbortSignal): Promise<Maybe<EvaluationQuota>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/call-evaluations/quota', { params: { week }, signal });
    const quota = readDto<EvaluationQuota>(data, ['week', 'target', 'operators']);
    return { ...quota, operators: quota.operators.map((row) => ({ ...row, operatorName: shortOptionalName(row.operatorName) || `#${row.operatorId}` })) };
  });
}

/** Qo'ng'iroq bahosi: baholanmagan — `null` (200). */
export function getCallEvaluation(callId: string, signal?: AbortSignal): Promise<Maybe<CallEvaluation | null>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>(`/calls/${encodeURIComponent(callId)}/evaluation`, { signal });
    const value = unwrapApiData(data);
    return value === null || value === undefined ? null : evaluationView(readDto<CallEvaluation>(value, [...EVALUATION_KEYS]));
  });
}

export async function createCallEvaluation({ callId, body }: { callId: string; body: CreateEvaluationBody }): Promise<CallEvaluation> {
  const { data } = await httpClient.post<unknown>(`/calls/${encodeURIComponent(callId)}/evaluation`, body, { timeout: REQUEST_TIMEOUT.action });
  return evaluationView(readDto<CallEvaluation>(data, [...EVALUATION_KEYS]));
}

export const MY_EVALUATIONS_LIMIT = 10;

export function getMyEvaluations(page: number, signal?: AbortSignal): Promise<Maybe<MyEvaluationsPage>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/operator/evaluations', { params: { page, limit: MY_EVALUATIONS_LIMIT }, signal });
    const result = readDtoPage<MyEvaluationsPage>(data, ['items', 'total', 'summary'], [...EVALUATION_KEYS]);
    return { ...result, items: result.items.map(evaluationView) };
  });
}
