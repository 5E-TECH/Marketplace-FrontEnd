import axios from 'axios';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto, readDtoList, readDtoPage } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { errorCodeOf } from '../../wholesalerCabinet/lib/httpStatus';
import type {
  CallReview,
  CallReviewPage,
  CreateReviewBody,
  Maybe,
  QualityStats,
  ReviewQuota,
  ReviewTemplate,
  SaveTemplateBody,
} from '../model/evaluationTypes';

/**
 * Baholash API si (FE-64, TEL-12) — backend BE-89:
 * `GET /call-reviews/template`, `GET /admin/call-review-template/versions`, `PUT /admin/call-review-template`,
 * `GET /call-reviews/quota?week`, `GET /call-reviews?operatorId&page&limit`, `POST /calls/{id}/review`,
 * `GET /operator/call-reviews?week&page&limit`, `GET /operator/stats` (`qualityScore`, `qualityReviews`).
 * Server eski bo'lsa (yo'l yo'q — NestJS 404 «Cannot GET …») — `{ available: false }`: «server hali bermaydi» holati.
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

const TEMPLATE_KEYS = ['id', 'version', 'criteria'] as const;
const REVIEW_KEYS = ['id', 'callId', 'operatorId', 'total', 'scores', 'createdAt'] as const;
const PAGE_KEYS = ['items', 'total', 'page'] as const;

/** Hozirgi varaqa. Hali kiritilmagan (404 `CALL_REVIEW_TEMPLATE_MISSING`) — `null`: admin kiritmaguncha baholab bo'lmaydi. */
export function getReviewTemplate(signal?: AbortSignal): Promise<Maybe<ReviewTemplate | null>> {
  return optional(async () => {
    try {
      const { data } = await httpClient.get<unknown>('/call-reviews/template', { signal });
      return readDto<ReviewTemplate>(data, [...TEMPLATE_KEYS]);
    } catch (error) {
      if (errorCodeOf(error) === 'CALL_REVIEW_TEMPLATE_MISSING') return null;
      throw error;
    }
  });
}

/** Varaqa versiyalari (admin, superadmin): yangisi birinchi, birinchisi — hozirgi. Hali kiritilmagan — bo'sh. */
export async function getTemplateVersions(signal?: AbortSignal): Promise<ReviewTemplate[]> {
  const { data } = await httpClient.get<unknown>('/admin/call-review-template/versions', { signal });
  return readDtoList<ReviewTemplate>(data, [...TEMPLATE_KEYS]);
}

/** Varaqani saqlash — har safar yangi versiya (eski baholar o'z versiyasi bilan qoladi). Audit: `call_review.template.update`. */
export async function saveReviewTemplate(body: SaveTemplateBody): Promise<ReviewTemplate> {
  const { data } = await httpClient.put<unknown>('/admin/call-review-template', body, { timeout: REQUEST_TIMEOUT.action });
  return readDto<ReviewTemplate>(data, [...TEMPLATE_KEYS]);
}

/** Haftalik kvota: `week` — haftaning istalgan kuni (server dushanbaga keltiradi). */
export function getReviewQuota(week: string, signal?: AbortSignal): Promise<Maybe<ReviewQuota>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/call-reviews/quota', { params: { week }, signal });
    return readDto<ReviewQuota>(data, ['weekStart', 'weekEnd', 'required', 'closed', 'operators']);
  });
}

/** Qo'ng'iroq bahosini qidirish: bir sahifada eng ko'pi (backend chegarasi). */
export const REVIEW_LOOKUP_LIMIT = 100;
/** Juda ko'p baholangan operatorda qidiruv chegarasi (100 × 20 = 2000 baho). */
const REVIEW_LOOKUP_PAGES = 20;

/**
 * Qo'ng'iroq bahosi: backendda qo'ng'iroq bo'yicha yo'l yo'q — operator baholari (`GET /call-reviews?operatorId`, yangisi
 * birinchi) ichidan `callId` bilan topiladi. Baho qo'ng'iroqdan keyin yoziladi: qo'ng'iroqdan eski baholarga yetganda
 * (yoki ro'yxat tugaganda) qidiruv to'xtaydi — baholanmagan (`null`).
 */
export function findCallReview(call: { id: string; operatorId: string; requestedAt: string }, signal?: AbortSignal): Promise<Maybe<CallReview | null>> {
  return optional(async () => {
    const callAt = Date.parse(call.requestedAt);
    for (let page = 1; page <= REVIEW_LOOKUP_PAGES; page += 1) {
      const { data } = await httpClient.get<unknown>('/call-reviews', { params: { operatorId: call.operatorId, page, limit: REVIEW_LOOKUP_LIMIT }, signal });
      const result = readDtoPage<CallReviewPage>(data, [...PAGE_KEYS], [...REVIEW_KEYS]);
      const found = result.items.find((item) => item.callId === call.id);
      if (found) return found;
      const oldest = result.items.at(-1);
      if (!oldest || result.items.length < REVIEW_LOOKUP_LIMIT || page * REVIEW_LOOKUP_LIMIT >= result.total) return null;
      if (!Number.isNaN(callAt) && Date.parse(oldest.createdAt) < callAt) return null;
    }
    return null;
  });
}

/** Baho (201). Xatolar: 400 ball/varaqa mos emas; 403 o'z qo'ng'irog'i; 404; 409 `CALL_REVIEW_EXISTS`, `CALL_NOT_REVIEWABLE`, `CALL_REVIEW_TEMPLATE_MISSING`, `CALL_REVIEW_TEMPLATE_CHANGED`. */
export async function createCallReview({ callId, body }: { callId: string; body: CreateReviewBody }): Promise<CallReview> {
  const { data } = await httpClient.post<unknown>(`/calls/${encodeURIComponent(callId)}/review`, body, { timeout: REQUEST_TIMEOUT.action });
  return readDto<CallReview>(data, [...REVIEW_KEYS]);
}

export const MY_REVIEWS_LIMIT = 10;

/** Operatorning o'z baholari (ID tokendan), yangisi birinchi. */
export function getMyReviews(page: number, signal?: AbortSignal): Promise<Maybe<CallReviewPage>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/operator/call-reviews', { params: { page, limit: MY_REVIEWS_LIMIT }, signal });
    return readDtoPage<CallReviewPage>(data, [...PAGE_KEYS], [...REVIEW_KEYS]);
  });
}

/** Shu haftada (baho yozilgan Toshkent haftasi) olingan baholar soni — kvota 5 bilan solishtiriladi. */
export function getMyWeekReviewCount(week: string, signal?: AbortSignal): Promise<Maybe<number>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/operator/call-reviews', { params: { week, page: 1, limit: 1 }, signal });
    return readDto<CallReviewPage>(data, [...PAGE_KEYS]).total;
  });
}

const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/** Operator reytingidagi sifat: `GET /operator/stats?from&to` — davrda yozilgan baholar o'rtachasi va soni. */
export async function getMyQuality(from: string, to: string, signal?: AbortSignal): Promise<QualityStats> {
  const { data } = await httpClient.get<unknown>('/operator/stats', { params: { from, to }, signal });
  const stats = unwrapApiData(data);
  const record = typeof stats === 'object' && stats !== null ? (stats as Record<string, unknown>) : {};
  return { qualityScore: num(record.qualityScore), qualityReviews: num(record.qualityReviews) ?? 0 };
}
