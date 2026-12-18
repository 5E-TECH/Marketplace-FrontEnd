import axios from 'axios';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { asRecord, readItems, readText } from '../../../shared/api/responseFields';
import { BUILT_IN_AD_RULES } from '../lib/moderationRules';
import type { AdRule, AdRuleDraft, BannedGoods, BannedGoodsDraft, ListAuditEntry, ListResult } from '../model/moderationRulesTypes';

/**
 * Taqiqlangan tovarlar va reklama qoidalari (FE-45) — taklif endpointlari (docs/api-taklif/fe-45-taqiqlangan.md §1–§2).
 * Backend be908a7 da yo'q: ro'yxat so'rovi 404 bersa `available: false` qaytadi (sahifa qulamaydi, soxta qator yo'q).
 */

const isMissing = (error: unknown) => axios.isAxiosError(error) && error.response?.status === 404;

const BANNED_KEYS = ['id', 'name', 'basis', 'createdAt'] as const;
const RULE_KEYS = ['id', 'title', 'places', 'badOnly'] as const;

function readList<T extends object>(data: unknown, keys: readonly (keyof T & string)[]): T[] {
  const items = readItems(unwrapApiData(data), 'items');
  if (!items) throw new Error('Server javobi kutilgan formatda emas');
  return items.map((item) => readDto<T>(item, keys));
}

export async function getBannedGoods(signal?: AbortSignal): Promise<ListResult<BannedGoods>> {
  try {
    const { data } = await httpClient.get<unknown>('/admin/moderation/banned-goods', { signal });
    return { items: readList<BannedGoods>(data, BANNED_KEYS), available: true };
  } catch (error) {
    if (isMissing(error)) return { items: [], available: false };
    throw error;
  }
}

const bannedBody = (draft: BannedGoodsDraft) => ({
  name: draft.name.trim(),
  scope: draft.scope.trim() || null,
  basis: draft.basis.trim(),
  categoryId: draft.categoryId || null,
  reason: draft.reason.trim(),
});

export async function createBannedGoods(draft: BannedGoodsDraft): Promise<BannedGoods> {
  const { data } = await httpClient.post<unknown>('/admin/moderation/banned-goods', bannedBody(draft), { timeout: REQUEST_TIMEOUT.action });
  return readDto<BannedGoods>(data, BANNED_KEYS);
}

export async function updateBannedGoods({ id, draft }: { id: string; draft: BannedGoodsDraft }): Promise<BannedGoods> {
  const { data } = await httpClient.patch<unknown>(`/admin/moderation/banned-goods/${encodeURIComponent(id)}`, bannedBody(draft), { timeout: REQUEST_TIMEOUT.action });
  return readDto<BannedGoods>(data, BANNED_KEYS);
}

/** O'chirish sababi majburiy — tanada (`DELETE` + `{reason}`), auditga yoziladi. */
export async function deleteBannedGoods({ id, reason }: { id: string; reason: string }): Promise<void> {
  await httpClient.delete(`/admin/moderation/banned-goods/${encodeURIComponent(id)}`, { data: { reason: reason.trim() }, timeout: REQUEST_TIMEOUT.action });
}

export async function getAdRules(signal?: AbortSignal): Promise<ListResult<AdRule>> {
  try {
    const { data } = await httpClient.get<unknown>('/admin/moderation/ad-rules', { signal });
    return { items: readList<AdRule>(data, RULE_KEYS), available: true };
  } catch (error) {
    if (isMissing(error)) return { items: [...BUILT_IN_AD_RULES], available: false };
    throw error;
  }
}

const ruleBody = (draft: AdRuleDraft) => ({
  title: draft.title.trim(),
  description: draft.description.trim() || null,
  places: draft.places,
  badOnly: draft.badOnly,
  reason: draft.reason.trim(),
});

export async function createAdRule(draft: AdRuleDraft): Promise<AdRule> {
  const { data } = await httpClient.post<unknown>('/admin/moderation/ad-rules', ruleBody(draft), { timeout: REQUEST_TIMEOUT.action });
  return readDto<AdRule>(data, RULE_KEYS);
}

export async function updateAdRule({ id, draft }: { id: string; draft: AdRuleDraft }): Promise<AdRule> {
  const { data } = await httpClient.patch<unknown>(`/admin/moderation/ad-rules/${encodeURIComponent(id)}`, ruleBody(draft), { timeout: REQUEST_TIMEOUT.action });
  return readDto<AdRule>(data, RULE_KEYS);
}

export async function deleteAdRule({ id, reason }: { id: string; reason: string }): Promise<void> {
  await httpClient.delete(`/admin/moderation/ad-rules/${encodeURIComponent(id)}`, { data: { reason: reason.trim() }, timeout: REQUEST_TIMEOUT.action });
}

/**
 * «Audit — ro‘yxat o‘zgarishlari»: mavjud BE-27 `GET /admin/audit?entityType=…` (real backendda bor). Server eng
 * yangisini birinchi beradi; jadval taxtadagidek vaqt bo'yicha (eski → yangi).
 */
export async function getListAudit(entityType: 'ModerationList' | 'Blacklist', signal?: AbortSignal): Promise<ListAuditEntry[]> {
  const { data } = await httpClient.get<unknown>('/admin/audit', { params: { entityType, page: 1, limit: 50 }, signal });
  const items = readItems(unwrapApiData(data), 'items');
  if (!items) throw new Error('Audit yozuvlari noto‘g‘ri formatda');
  return items.map((value) => {
    const row = asRecord(value);
    return { id: readText(row, 'id'), at: readText(row, 'createdAt'), actorName: readText(row, 'actorName') || null, action: readText(row, 'action'), meta: asRecord(row.meta) };
  }).sort((a, b) => a.at.localeCompare(b.at));
}
