import axios from 'axios';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import type { LoginResponse } from '../../auth/model/authTypes';
import type { LegalDocument } from '../../sellerAuth/model/legalDocument';
import { errorCodeOf, httpStatus } from '../../wholesalerCabinet/lib/httpStatus';
import {
  OPERATOR_CONTRACT_TYPE,
  type IndependentOperator,
  type OperatorApplication,
  type OperatorApplicationDetails,
  type OperatorApplicationPage,
  type OperatorApplicationQuery,
  type OperatorEarnings,
  type OperatorMovementPage,
  type OperatorRegistrationInput,
  type OperatorRejectReason,
  type OperatorWithdrawal,
  type OperatorWithdrawalPage,
} from '../model/operatorMarketTypes';

/**
 * YaTT operator bozori (FE-57). Backendda hali yo'q — taklif: docs/api-taklif/fe-57-yatt-operator.md; endpointlar
 * `contract/pending-endpoints.json` da. O'qish so'rovlari 404 qaytarsa `null`: ekran o'sha blokda «server hali
 * bermaydi» holatini ko'rsatadi, sahifaning qolgani ishlayveradi.
 */

async function orNull<T>(request: () => Promise<T>): Promise<T | null> {
  try {
    return await request();
  } catch (error) {
    if (httpStatus(error) === 404) return null;
    throw error;
  }
}

const clean = (params: Record<string, string | number | undefined>) =>
  Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== ''));

function readPage<T extends { items: unknown[]; total: number; page: number; limit: number; totalPages: number }>(data: unknown): T {
  const page = readDto<T>(data, ['items', 'total']);
  return { ...page, page: page.page ?? 1, limit: page.limit ?? page.items.length, totalPages: page.totalPages ?? 1 };
}

function readSessionToken(value: unknown): string | null {
  const data = readDto<{ accessToken?: unknown }>(value, []);
  const token = data.accessToken;
  if (token === undefined || token === null) return null;
  if (typeof token !== 'string' || !token || /\s/.test(token)) throw new Error('Serverdan kutilmagan javob olindi');
  return token;
}

// ── Ro'yxat va ariza (taklif §2–§5) ──

/** Shartnoma matni: hujjat turi `operator-contract` (taklif §2) — boshqa huquqiy hujjatlar bilan bir yo'lda. */
export type OperatorContractDocument = Omit<LegalDocument, 'type'> & { type: string };

export async function getOperatorContract(signal?: AbortSignal): Promise<OperatorContractDocument> {
  const { data } = await httpClient.get<unknown>(`/legal/documents/${encodeURIComponent(OPERATOR_CONTRACT_TYPE)}`, { signal });
  return readDto<OperatorContractDocument>(data, ['type', 'version', 'summary', 'sections']);
}

/** `POST /auth/register/operator` — foydalanuvchi va PENDING ariza ochiladi, sessiya boshlanadi (taklif §2). */
export async function registerOperator(input: OperatorRegistrationInput): Promise<LoginResponse> {
  const { data } = await httpClient.post<unknown>('/auth/register/operator', input, { timeout: REQUEST_TIMEOUT.action });
  return { accessToken: readSessionToken(data) };
}

/** `GET /operator/independent/me` — o'z arizasi va shartnoma holati (taklif §3). */
export async function getIndependentOperator(signal?: AbortSignal): Promise<IndependentOperator> {
  const { data } = await httpClient.get<unknown>('/operator/independent/me', { signal });
  return readDto<IndependentOperator>(data, ['id', 'status', 'details', 'submittedAt', 'contractCurrent']);
}

/** `PUT /operator/independent/application` — rad etilgan arizani tuzatib qayta yuborish (taklif §4). */
export async function resubmitApplication(details: OperatorApplicationDetails): Promise<IndependentOperator> {
  const { data } = await httpClient.put<unknown>('/operator/independent/application', details, { timeout: REQUEST_TIMEOUT.action });
  return readDto<IndependentOperator>(data, ['id', 'status', 'details', 'submittedAt', 'contractCurrent']);
}

/** `POST /operator/independent/contract {contractVersion}` — shartnomaning yangi versiyasini qabul qilish (taklif §5). */
export async function acceptOperatorContract(contractVersion: string): Promise<IndependentOperator> {
  const { data } = await httpClient.post<unknown>('/operator/independent/contract', { contractVersion }, { timeout: REQUEST_TIMEOUT.action });
  return readDto<IndependentOperator>(data, ['id', 'status', 'details', 'submittedAt', 'contractCurrent']);
}

// ── Admin: «Operator bozori» (taklif §6) ──

/** `GET /admin/operator-applications?status&page&limit` — 404 bo'lsa `null` (server hali bermaydi). */
export function getOperatorApplications(query: OperatorApplicationQuery, signal?: AbortSignal): Promise<OperatorApplicationPage | null> {
  return orNull(async () => {
    const { data } = await httpClient.get<unknown>('/admin/operator-applications', { params: clean({ ...query }), signal });
    const page = readPage<OperatorApplicationPage>(data);
    const counts: Partial<OperatorApplicationPage['counts']> = page.counts ?? {};
    return { ...page, counts: { PENDING: counts.PENDING ?? 0, APPROVED: counts.APPROVED ?? 0, REJECTED: counts.REJECTED ?? 0 } };
  });
}

export async function getOperatorApplication(id: string, signal?: AbortSignal): Promise<OperatorApplication> {
  const { data } = await httpClient.get<unknown>(`/admin/operator-applications/${encodeURIComponent(id)}`, { signal });
  return readDto<OperatorApplication>(data, ['id', 'status', 'details', 'submittedAt']);
}

export async function approveOperatorApplication(id: string): Promise<OperatorApplication> {
  const { data } = await httpClient.post<unknown>(`/admin/operator-applications/${encodeURIComponent(id)}/approve`, {}, { timeout: REQUEST_TIMEOUT.action });
  return readDto<OperatorApplication>(data, ['id', 'status']);
}

export async function rejectOperatorApplication(id: string, reason: OperatorRejectReason, comment: string): Promise<OperatorApplication> {
  const { data } = await httpClient.post<unknown>(`/admin/operator-applications/${encodeURIComponent(id)}/reject`, { reason, comment }, { timeout: REQUEST_TIMEOUT.action });
  return readDto<OperatorApplication>(data, ['id', 'status']);
}

// ── Operator haqi va pul yechish (taklif §7–§9) ──

/** `GET /operator/earnings` — 404 bo'lsa `null`. */
export function getOperatorEarnings(signal?: AbortSignal): Promise<OperatorEarnings | null> {
  return orNull(async () => {
    const { data } = await httpClient.get<unknown>('/operator/earnings', { signal });
    return readDto<OperatorEarnings>(data, ['hold', 'available', 'withdrawable', 'minAmount', 'taxPercent', 'blockReason', 'accrued', 'paid']);
  });
}

/** `GET /operator/earnings/movements?page&limit` — yangisi birinchi; 404 bo'lsa `null`. */
export function getOperatorMovements(query: { page: number; limit: number }, signal?: AbortSignal): Promise<OperatorMovementPage | null> {
  return orNull(async () => {
    const { data } = await httpClient.get<unknown>('/operator/earnings/movements', { params: clean({ ...query }), signal });
    return readPage<OperatorMovementPage>(data);
  });
}

/** `GET /operator/withdrawals?page&limit` — o'z so'rovlari, yangisi birinchi; 404 bo'lsa `null`. */
export function getOperatorWithdrawals(query: { page: number; limit: number }, signal?: AbortSignal): Promise<OperatorWithdrawalPage | null> {
  return orNull(async () => {
    const { data } = await httpClient.get<unknown>('/operator/withdrawals', { params: clean({ ...query }), signal });
    return readPage<OperatorWithdrawalPage>(data);
  });
}

/** `POST /operator/withdrawals {amount}` — 400 `BUSINESS_RULE_VIOLATION`, sabab kodi `WITHDRAWAL_*` (taklif §9). */
export async function createOperatorWithdrawal(amount: number): Promise<OperatorWithdrawal> {
  const { data } = await httpClient.post<unknown>('/operator/withdrawals', { amount }, { timeout: REQUEST_TIMEOUT.action });
  return readDto<OperatorWithdrawal>(data, ['id', 'amount', 'status', 'createdAt']);
}

/**
 * Rad etish sababi: `BUSINESS_RULE_VIOLATION` javobidagi `reason` (`WITHDRAWAL_BELOW_MIN`, `WITHDRAWAL_DAILY_LIMIT`,
 * `WITHDRAWAL_OVER_AVAILABLE`), bo'lmasa xato kodi (`OPERATOR_NOT_APPROVED` …). Noma'lum — `null` (server matni ko'rsatiladi).
 */
export function withdrawalRejectCode(error: unknown): string | null {
  const data: unknown = axios.isAxiosError(error) ? error.response?.data : null;
  const reason = typeof data === 'object' && data !== null ? (data as { reason?: unknown }).reason : null;
  return typeof reason === 'string' && reason ? reason : errorCodeOf(error);
}
