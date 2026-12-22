import axios from 'axios';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import type {
  MarketOperatorPage,
  MarketOperatorSort,
  OperatorGroup,
  OperatorGroupInput,
  OwnOperator,
  StreamDistribution,
  StreamDistributionInput,
  SupervisorDistribution,
  SupervisorDistributionOperator,
} from '../model/distributionTypes';

/**
 * Lid taqsimoti (FE-56). Backendda hali yo'q — taklif: docs/api-taklif/fe-56-lid-taqsimoti.md; endpointlar
 * `contract/pending-endpoints.json` da. O'qish so'rovi yo'li serverda bo'lmasa (NestJS 404 «Cannot GET …») — `null`:
 * ekran o'sha blokda «server hali bermaydi» holatini ko'rsatadi, sahifaning qolgani (sahifa sozlamalari, navbat) ishlaydi.
 * Biznes 404 (masalan, sahifa bu sotuvchiniki emas) — oddiy xato.
 */

/** Yo'l serverda yo'q: 404 va NestJS matni «Cannot GET /api/v1/…» (biznes 404 dan farqi — xabar matni). */
export function isRouteMissing(error: unknown): boolean {
  if (!axios.isAxiosError(error) || error.response?.status !== 404) return false;
  const message = (error.response.data as { message?: unknown } | undefined)?.message;
  return typeof message === 'string' && /^Cannot (GET|POST|PUT|PATCH|DELETE) \//.test(message.trim());
}

async function orMissing<T>(request: () => Promise<T>): Promise<T | null> {
  try {
    return await request();
  } catch (error) {
    if (isRouteMissing(error)) return null;
    throw error;
  }
}

const listOf = <T extends object>(value: unknown, keys: readonly (keyof T & string)[]): T[] => {
  const data = readDto<{ items: unknown }>(value, ['items']);
  if (!Array.isArray(data.items)) throw new Error('items');
  return data.items.map((item) => readDto<T>(item, keys));
};

// ── Sotuvchi (taklif §1–§5) ──

export interface MarketOperatorQuery {
  search: string;
  sort: MarketOperatorSort;
  page: number;
  limit: number;
}

/** `GET /affiliate/operators` — operatorlar katalogi: faqat bozordagi faol operatorlar, reyting va tasdiq %. */
export function getMarketOperators(query: MarketOperatorQuery, signal?: AbortSignal): Promise<MarketOperatorPage | null> {
  return orMissing(async () => {
    const params = { sort: query.sort, page: query.page, limit: query.limit, ...(query.search.trim() ? { search: query.search.trim() } : {}) };
    const { data } = await httpClient.get<unknown>('/affiliate/operators', { params, signal });
    const page = readDto<MarketOperatorPage>(data, ['items', 'total']);
    return { ...page, page: page.page ?? 1, limit: page.limit ?? page.items.length, totalPages: page.totalPages ?? 1 };
  });
}

/** `GET /affiliate/streams/{id}/distribution` — sahifa rejimi va operatorlari (holati bilan). */
export function getStreamDistribution(streamId: string, signal?: AbortSignal): Promise<StreamDistribution | null> {
  return orMissing(async () => {
    const { data } = await httpClient.get<unknown>(`/affiliate/streams/${encodeURIComponent(streamId)}/distribution`, { signal });
    return readDto<StreamDistribution>(data, ['streamId', 'mode', 'operators']);
  });
}

/** `PUT /affiliate/streams/{id}/distribution {mode, operatorIds}` — tanlov saqlanadi (TC1). */
export async function saveStreamDistribution(streamId: string, input: StreamDistributionInput): Promise<StreamDistribution> {
  const { data } = await httpClient.put<unknown>(`/affiliate/streams/${encodeURIComponent(streamId)}/distribution`, input, { timeout: REQUEST_TIMEOUT.action });
  return readDto<StreamDistribution>(data, ['streamId', 'mode', 'operators']);
}

/** `GET /affiliate/own-operators` — sotuvchining o'z operatorlari. */
export function getOwnOperators(signal?: AbortSignal): Promise<OwnOperator[] | null> {
  return orMissing(async () => {
    const { data } = await httpClient.get<unknown>('/affiliate/own-operators', { signal });
    return listOf<OwnOperator>(data, ['id', 'name', 'availability']);
  });
}

/** `POST /affiliate/own-operators {phone}` — ro'yxatdan o'tgan operatorni telefon raqami bilan qo'shish. */
export async function addOwnOperator(phone: string): Promise<OwnOperator> {
  const { data } = await httpClient.post<unknown>('/affiliate/own-operators', { phone }, { timeout: REQUEST_TIMEOUT.action });
  return readDto<OwnOperator>(data, ['id', 'name', 'availability']);
}

/** `DELETE /affiliate/own-operators/{id}` — shu operatorga biriktirilgan sahifalar umumiy navbatga qaytadi. */
export async function removeOwnOperator(operatorId: string): Promise<{ streamsReset: number }> {
  const { data } = await httpClient.delete<unknown>(`/affiliate/own-operators/${encodeURIComponent(operatorId)}`, { timeout: REQUEST_TIMEOUT.action });
  return readDto<{ streamsReset: number }>(data, ['streamsReset']);
}

// ── Nazoratchi (taklif §6–§7) ──

export interface SupervisorDistributionQuery {
  mode: 'SELECTED' | 'OWN' | null;
  page: number;
  limit: number;
}

/** `GET /supervisor/distribution` — uch rejim sonlari va cheklangan sahifalar. */
export function getSupervisorDistribution(query: SupervisorDistributionQuery, signal?: AbortSignal): Promise<SupervisorDistribution | null> {
  return orMissing(async () => {
    const params = { page: query.page, limit: query.limit, ...(query.mode ? { mode: query.mode } : {}) };
    const { data } = await httpClient.get<unknown>('/supervisor/distribution', { params, signal });
    const value = readDto<SupervisorDistribution>(data, ['modes', 'items', 'total']);
    return { ...value, page: value.page ?? 1, limit: value.limit ?? value.items.length, totalPages: value.totalPages ?? 1 };
  });
}

/** `GET /supervisor/operator-groups`. */
export function getOperatorGroups(signal?: AbortSignal): Promise<OperatorGroup[] | null> {
  return orMissing(async () => {
    const { data } = await httpClient.get<unknown>('/supervisor/operator-groups', { signal });
    return listOf<OperatorGroup>(data, ['id', 'name', 'operators']);
  });
}

/** `GET /supervisor/distribution/operators` — guruhga qo'shsa bo'ladigan operatorlar (shtatdagi va bozor operatorlari). */
export function getGroupCandidates(signal?: AbortSignal): Promise<SupervisorDistributionOperator[] | null> {
  return orMissing(async () => {
    const { data } = await httpClient.get<unknown>('/supervisor/distribution/operators', { signal });
    return listOf<SupervisorDistributionOperator>(data, ['id', 'name', 'kind', 'availability']);
  });
}

export async function createOperatorGroup(input: OperatorGroupInput): Promise<OperatorGroup> {
  const { data } = await httpClient.post<unknown>('/supervisor/operator-groups', input, { timeout: REQUEST_TIMEOUT.action });
  return readDto<OperatorGroup>(data, ['id', 'name', 'operators']);
}

export async function deleteOperatorGroup(groupId: string): Promise<void> {
  await httpClient.delete(`/supervisor/operator-groups/${encodeURIComponent(groupId)}`, { timeout: REQUEST_TIMEOUT.action });
}
