import axios from 'axios';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto, readDtoList } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import type {
  DistributionOperator,
  OperatorGroup,
  OperatorGroupInput,
  StreamDistribution,
  StreamDistributionInput,
  SupervisorDistribution,
  SupervisorDistributionOperator,
} from '../model/distributionTypes';

/**
 * Lid taqsimoti (FE-56). Sotuvchi qismi — backend BE-82 (haqiqiy API). Nazoratchi qismi — taklif
 * (docs/api-taklif/fe-56-lid-taqsimoti.md §6–§7; `contract/pending-endpoints.json`). O'qish so'rovi yo'li serverda
 * bo'lmasa (NestJS 404 «Cannot GET …», masalan BE-82 gacha bo'lgan backend) — `null`: ekran o'sha blokda «server hali
 * bermaydi» holatini ko'rsatadi, sahifaning qolgani (sahifa sozlamalari, navbat) ishlaydi. Biznes 404 (masalan,
 * «Sahifa topilmadi») — oddiy xato.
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

const STREAM_KEYS = ['streamId', 'mode', 'operators', 'fallbackMinutes', 'ownModeEnabled'] as const;

// ── Sotuvchi (BE-82) ──

/** `GET /affiliate/streams/{id}/distribution` — rejim, SELECTED operatorlari, umumiy navbat muddati, OWN yoqilganmi. */
export function getStreamDistribution(streamId: string, signal?: AbortSignal): Promise<StreamDistribution | null> {
  return orMissing(async () => {
    const { data } = await httpClient.get<unknown>(`/affiliate/streams/${encodeURIComponent(streamId)}/distribution`, { signal });
    return readDto<StreamDistribution>(data, [...STREAM_KEYS]);
  });
}

/**
 * `PUT /affiliate/streams/{id}/distribution` (TC1): SELECTED — 1–20 faol operator; ALL va OWN da `operatorIds` berilmaydi
 * (backend 400). Faol bo'lmagan, boshqa sotuvchining operatori, OWN yoqilmagan yoki o'z operatori yo'q — 400
 * (`details[].field`: `operatorIds` yoki `mode`).
 */
export async function saveStreamDistribution(streamId: string, input: StreamDistributionInput): Promise<StreamDistribution> {
  const { data } = await httpClient.put<unknown>(`/affiliate/streams/${encodeURIComponent(streamId)}/distribution`, input, { timeout: REQUEST_TIMEOUT.action });
  return readDto<StreamDistribution>(data, [...STREAM_KEYS]);
}

/**
 * `GET /affiliate/distribution-operators` — tanlash mumkin bo'lgan faol operatorlar (platforma operatorlari va
 * sotuvchining o'z operatorlari, `own: true`). Faqat ID va ism — telefon qaytmaydi. Ro'yxatda yo'q operator — faol emas.
 */
export function getDistributionOperators(signal?: AbortSignal): Promise<DistributionOperator[] | null> {
  return orMissing(async () => {
    const { data } = await httpClient.get<unknown>('/affiliate/distribution-operators', { signal });
    return readDtoList<DistributionOperator>(data, ['id', 'name', 'own']);
  });
}

// ── Nazoratchi (taklif §6–§7) ──

const listOf = <T extends object>(value: unknown, keys: readonly (keyof T & string)[]): T[] => {
  const data = readDto<{ items: unknown }>(value, ['items']);
  if (!Array.isArray(data.items)) throw new Error('items');
  return data.items.map((item) => readDto<T>(item, keys));
};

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

/** `GET /supervisor/distribution/operators` — guruhga qo'shsa bo'ladigan faol operatorlar. */
export function getGroupCandidates(signal?: AbortSignal): Promise<SupervisorDistributionOperator[] | null> {
  return orMissing(async () => {
    const { data } = await httpClient.get<unknown>('/supervisor/distribution/operators', { signal });
    return listOf<SupervisorDistributionOperator>(data, ['id', 'name', 'availability']);
  });
}

export async function createOperatorGroup(input: OperatorGroupInput): Promise<OperatorGroup> {
  const { data } = await httpClient.post<unknown>('/supervisor/operator-groups', input, { timeout: REQUEST_TIMEOUT.action });
  return readDto<OperatorGroup>(data, ['id', 'name', 'operators']);
}

export async function deleteOperatorGroup(groupId: string): Promise<void> {
  await httpClient.delete(`/supervisor/operator-groups/${encodeURIComponent(groupId)}`, { timeout: REQUEST_TIMEOUT.action });
}
