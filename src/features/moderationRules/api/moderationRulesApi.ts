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
  ListDeleteBody,
  ListDeleted,
  ListResult,
  SellerAdRules,
} from '../model/moderationRulesTypes';

/**
 * Taqiqlangan tovarlar va reklama qoidalari — backend BE-25 (`admin-moderation-lists.controller.ts`: `banned-goods`,
 * `ad-rules`, har o'zgarishda `reason`), sotuvchi qoidalari — BE-64 (`affiliate-ad-rules.controller.ts`). Eski backendda
 * yo'l yo'q (404 «Cannot GET …») — `available: false`: sahifa qulamaydi, soxta qator yo'q.
 */

/** Yo'l backendda yo'q (NestJS «Cannot GET /api/v1/…»); «Taqiqlangan ro‘yxat yozuvi topilmadi» kabi 404 emas. */
export function isRouteMissing(error: unknown): boolean {
  if (!axios.isAxiosError(error) || error.response?.status !== 404) return false;
  const message: unknown = asRecord(error.response.data).message;
  return typeof message === 'string' && /^Cannot (GET|POST|PUT|PATCH|DELETE)\b/.test(message);
}

const BANNED_KEYS = ['id', 'name', 'basis', 'categoryId', 'createdAt'] as const;
const CHECK_KEYS = ['id', 'code', 'title', 'places', 'badOnly', 'position'] as const;

function readList<T extends object>(data: unknown, keys: readonly (keyof T & string)[]): T[] {
  const items = readItems(unwrapApiData(data), 'items');
  if (!items) throw new Error('Server javobi kutilgan formatda emas');
  return items.map((item) => readDto<T>(item, keys));
}

/** Faol yozuvlar, qo'shilgan vaqti bo'yicha (`BannedGoodsListDto`). */
export async function getBannedItems(signal?: AbortSignal): Promise<ListResult<BannedItem>> {
  try {
    const { data } = await httpClient.get<unknown>('/admin/moderation/banned-goods', { signal });
    return { items: readList<BannedItem>(data, BANNED_KEYS), available: true };
  } catch (error) {
    if (isRouteMissing(error)) return { items: [], available: false };
    throw error;
  }
}

/** 409 — shu nom yoki toifa bilan faol yozuv bor; 404 — toifa topilmadi; 400 — bo'sh maydon yoki sabab. */
export async function createBannedItem(body: BannedCreateBody): Promise<BannedItem> {
  const { data } = await httpClient.post<unknown>('/admin/moderation/banned-goods', body satisfies BannedCreateBody, { timeout: REQUEST_TIMEOUT.action });
  return readDto<BannedItem>(data, BANNED_KEYS);
}

/** O'zgargan maydonlar + sabab (faqat auditga); 409 — o'chirilgan yozuv yoki takror nom/toifa. */
export async function updateBannedItem({ id, body }: { id: string; body: BannedUpdateBody }): Promise<BannedItem> {
  const { data } = await httpClient.patch<unknown>(`/admin/moderation/banned-goods/${encodeURIComponent(id)}`, body satisfies BannedUpdateBody, { timeout: REQUEST_TIMEOUT.action });
  return readDto<BannedItem>(data, BANNED_KEYS);
}

/** Yumshoq o'chirish, tanada sabab (auditga `moderation.banned.delete`); 409 — allaqachon o'chirilgan. */
export async function deleteBannedItem({ id, reason }: { id: string; reason: string }): Promise<ListDeleted> {
  const body: ListDeleteBody = { reason };
  const { data } = await httpClient.delete<unknown>(`/admin/moderation/banned-goods/${encodeURIComponent(id)}`, { data: body, timeout: REQUEST_TIMEOUT.action });
  return readDto<ListDeleted>(data, ['deleted']);
}

/** Faol qoidalar, `position` bo'yicha (`AdRuleListDto`). */
export async function getCheckItems(signal?: AbortSignal): Promise<ListResult<CheckItem>> {
  try {
    const { data } = await httpClient.get<unknown>('/admin/moderation/ad-rules', { signal });
    return { items: readList<CheckItem>(data, CHECK_KEYS), available: true };
  } catch (error) {
    if (isRouteMissing(error)) return { items: [], available: false };
    throw error;
  }
}

export async function createCheckItem(body: CheckCreateBody): Promise<CheckItem> {
  const { data } = await httpClient.post<unknown>('/admin/moderation/ad-rules', body satisfies CheckCreateBody, { timeout: REQUEST_TIMEOUT.action });
  return readDto<CheckItem>(data, CHECK_KEYS);
}

/** 409 — tizim qoidasining `badOnly` i yoki `places` idan `PRODUCT` ni olish; o'chirilgan qoida. */
export async function updateCheckItem({ id, body }: { id: string; body: CheckUpdateBody }): Promise<CheckItem> {
  const { data } = await httpClient.patch<unknown>(`/admin/moderation/ad-rules/${encodeURIComponent(id)}`, body satisfies CheckUpdateBody, { timeout: REQUEST_TIMEOUT.action });
  return readDto<CheckItem>(data, CHECK_KEYS);
}

/** 409 — tizim qoidasi («Dori vositasi emas») o'chirilmaydi. */
export async function deleteCheckItem({ id, reason }: { id: string; reason: string }): Promise<ListDeleted> {
  const body: ListDeleteBody = { reason };
  const { data } = await httpClient.delete<unknown>(`/admin/moderation/ad-rules/${encodeURIComponent(id)}`, { data: body, timeout: REQUEST_TIMEOUT.action });
  return readDto<ListDeleted>(data, ['deleted']);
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

/** BE-25 yo'llari yozadigan `entityType` va oldingi BE-64 yo'llarining yozuvlari (tarix o'chmaydi). */
const LIST_AUDIT_TYPES = ['ModerationList', 'BannedItem', 'ModerationCheckItem'] as const;

/**
 * «Audit — ro‘yxat o‘zgarishlari» (BE-27 `GET /admin/audit`): taqiqlar va qoidalar — `entityType` lar bo'yicha
 * (`LIST_AUDIT_TYPES`); qora ro'yxat — `action=lead.blacklist.release`. Jadval taxtadagidek eski → yangi.
 */
export async function getListAudit(source: ListAuditSource, signal?: AbortSignal): Promise<ListAuditEntry[]> {
  const pages = source === 'lists'
    ? await Promise.all(LIST_AUDIT_TYPES.map((entityType) => auditPage({ entityType }, signal)))
    : [await auditPage({ action: 'lead.blacklist.release' }, signal)];
  return pages.flat().sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id, undefined, { numeric: true }));
}
