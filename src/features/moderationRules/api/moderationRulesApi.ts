import axios from 'axios';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { asRecord, readItems, readText } from '../../../shared/api/responseFields';
import type {
  BannedCreateBody,
  BannedItem,
  BannedUpdateBody,
  CheckCreateBody,
  CheckItem,
  CheckUpdateBody,
  ListAuditEntry,
  ListAuditSource,
  ListResult,
  SellerAdRules,
} from '../model/moderationRulesTypes';

/**
 * Taqiqlangan tovarlar, tekshiruv bandlari va sotuvchi qoidalari — backend BE-64 (`admin-moderation-rules.controller.ts`,
 * `affiliate-ad-rules.controller.ts`). Eski backendda yo'l yo'q (404 «Cannot GET …») — `available: false`: sahifa
 * qulamaydi, soxta qator yo'q.
 */

/** Yo'l backendda yo'q (NestJS «Cannot GET /api/v1/…»); «Taqiqlangan ro‘yxat yozuvi topilmadi» kabi 404 emas. */
export function isRouteMissing(error: unknown): boolean {
  if (!axios.isAxiosError(error) || error.response?.status !== 404) return false;
  const message: unknown = asRecord(error.response.data).message;
  return typeof message === 'string' && /^Cannot (GET|POST|PUT|PATCH|DELETE)\b/.test(message);
}

const BANNED_KEYS = ['id', 'name', 'reason', 'sourceDocument', 'categoryId'] as const;
const CHECK_KEYS = ['id', 'code', 'title', 'scope', 'sortOrder'] as const;

function readList<T extends object>(data: unknown, keys: readonly (keyof T & string)[]): T[] {
  const items = readItems(unwrapApiData(data), 'items');
  if (!items) throw new Error('Server javobi kutilgan formatda emas');
  return items.map((item) => readDto<T>(item, keys));
}

/** `GET /admin/moderation/banned` (`BannedItemsQueryDto`: faqat `includeDeleted`). */
export interface BannedQuery {
  includeDeleted?: boolean;
}

export async function getBannedItems(query: BannedQuery = {}, signal?: AbortSignal): Promise<ListResult<BannedItem>> {
  try {
    const params: BannedQuery = query.includeDeleted ? { includeDeleted: true } : {};
    const { data } = await httpClient.get<unknown>('/admin/moderation/banned', { params, signal });
    return { items: readList<BannedItem>(data, BANNED_KEYS), available: true };
  } catch (error) {
    if (isRouteMissing(error)) return { items: [], available: false };
    throw error;
  }
}

/** 409 — shu nom yoki toifa bilan faol yozuv bor; 400 — bo'sh maydon yoki toifa topilmadi. */
export async function createBannedItem(body: BannedCreateBody): Promise<BannedItem> {
  const { data } = await httpClient.post<unknown>('/admin/moderation/banned', body satisfies BannedCreateBody, { timeout: REQUEST_TIMEOUT.action });
  return readDto<BannedItem>(data, BANNED_KEYS);
}

/** Faqat o'zgargan maydonlar; 409 — o'chirilgan yozuv yoki takror nom/toifa. */
export async function updateBannedItem({ id, body }: { id: string; body: BannedUpdateBody }): Promise<BannedItem> {
  const { data } = await httpClient.patch<unknown>(`/admin/moderation/banned/${encodeURIComponent(id)}`, body satisfies BannedUpdateBody, { timeout: REQUEST_TIMEOUT.action });
  return readDto<BannedItem>(data, BANNED_KEYS);
}

/** Yumshoq o'chirish (tanasiz — backend tana qabul qilmaydi); yozuv tarixda qoladi, auditda `moderation.banned.delete`. */
export async function deleteBannedItem(id: string): Promise<BannedItem> {
  const { data } = await httpClient.delete<unknown>(`/admin/moderation/banned/${encodeURIComponent(id)}`, { timeout: REQUEST_TIMEOUT.action });
  return readDto<BannedItem>(data, BANNED_KEYS);
}

export async function getCheckItems(signal?: AbortSignal): Promise<ListResult<CheckItem>> {
  try {
    const { data } = await httpClient.get<unknown>('/admin/moderation/checklist', { signal });
    return { items: readList<CheckItem>(data, CHECK_KEYS), available: true };
  } catch (error) {
    if (isRouteMissing(error)) return { items: [], available: false };
    throw error;
  }
}

export async function createCheckItem(body: CheckCreateBody): Promise<CheckItem> {
  const { data } = await httpClient.post<unknown>('/admin/moderation/checklist', body satisfies CheckCreateBody, { timeout: REQUEST_TIMEOUT.action });
  return readDto<CheckItem>(data, CHECK_KEYS);
}

/** 409 — tizim bandining doirasini o'zgartirish yoki o'chirilgan band. */
export async function updateCheckItem({ id, body }: { id: string; body: CheckUpdateBody }): Promise<CheckItem> {
  const { data } = await httpClient.patch<unknown>(`/admin/moderation/checklist/${encodeURIComponent(id)}`, body satisfies CheckUpdateBody, { timeout: REQUEST_TIMEOUT.action });
  return readDto<CheckItem>(data, CHECK_KEYS);
}

/** 409 — tizim bandi («Dori vositasi emas») o'chirilmaydi. */
export async function deleteCheckItem(id: string): Promise<CheckItem> {
  const { data } = await httpClient.delete<unknown>(`/admin/moderation/checklist/${encodeURIComponent(id)}`, { timeout: REQUEST_TIMEOUT.action });
  return readDto<CheckItem>(data, CHECK_KEYS);
}

/** Sotuvchi «Reklama qoidalari» sahifasi: `GET /affiliate/ad-rules`; eski backendda — `null` (sahifa statik matn bilan). */
export async function getSellerAdRules(signal?: AbortSignal): Promise<SellerAdRules | null> {
  try {
    const { data } = await httpClient.get<unknown>('/affiliate/ad-rules', { signal });
    return readDto<SellerAdRules>(data, ['checklist', 'banned']);
  } catch (error) {
    if (isRouteMissing(error)) return null;
    throw error;
  }
}

const AUDIT_LIMIT = 50;

async function auditPage(params: { entityType?: string; action?: string }, signal?: AbortSignal): Promise<ListAuditEntry[]> {
  const { data } = await httpClient.get<unknown>('/admin/audit', { params: { ...params, page: 1, limit: AUDIT_LIMIT }, signal });
  const items = readItems(unwrapApiData(data), 'items');
  if (!items) throw new Error('Audit yozuvlari noto‘g‘ri formatda');
  return items.map((value) => {
    const row = asRecord(value);
    return {
      id: readText(row, 'id'),
      at: readText(row, 'createdAt'),
      actorName: readText(row, 'actorName') || null,
      action: readText(row, 'action'),
      entityType: readText(row, 'entityType'),
      entityId: readText(row, 'entityId'),
      meta: asRecord(row.meta),
    };
  });
}

/**
 * «Audit — ro‘yxat o‘zgarishlari» (BE-27 `GET /admin/audit`): taqiqlar va tekshiruv bandlari — ikki `entityType`
 * (`BannedItem`, `ModerationCheckItem`); qora ro'yxat — `action=lead.blacklist.release`. Jadval taxtadagidek eski → yangi.
 */
export async function getListAudit(source: ListAuditSource, signal?: AbortSignal): Promise<ListAuditEntry[]> {
  const pages = source === 'lists'
    ? await Promise.all([auditPage({ entityType: 'BannedItem' }, signal), auditPage({ entityType: 'ModerationCheckItem' }, signal)])
    : [await auditPage({ action: 'lead.blacklist.release' }, signal)];
  return pages.flat().sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id, undefined, { numeric: true }));
}
