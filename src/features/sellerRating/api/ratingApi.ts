import { useQuery } from '@tanstack/react-query';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto } from '../../../shared/api/readDto';
import { isRouteMissing } from '../../adminSellers/api/sellersApi';
import {
  RATING_INCIDENT_SOURCE,
  type AdminRatingRow,
  type AdminRatingsPage,
  type AdminRatingsQuery,
  type Maybe,
  type RatingDay,
  type RatingIncident,
  type RatingLowReason,
  type SellerQuality,
  type SellerRating,
} from '../model/ratingTypes';

/**
 * Sifat reytingi API si (FE-58). Real: sotuvchi — `GET /affiliate/quality` (BE-65 + BE-83 `rating`, `ratingHistory`),
 * admin — past reyting hodisalari `GET /admin/fraud/incidents?rule=QUALITY` (BE-35). Taklif: barcha sotuvchilar
 * ro'yxati `GET /admin/seller-ratings` (backendda yo'q, docs/api-taklif/fe-58-sifat-reytingi.md). Yo'l yo'q bo'lsa
 * (NestJS 404 «Cannot GET …») — `{ available: false }`: sahifa «server hali bermaydi» holatini ko'rsatadi, soxta
 * raqam chizilmaydi. Boshqa xato (403, 500, tarmoq) — React Query xatosi.
 */
async function optional<T>(load: () => Promise<T>): Promise<Maybe<T>> {
  try {
    return { available: true, data: await load() };
  } catch (error) {
    if (isRouteMissing(error)) return { available: false };
    throw error;
  }
}

const DAY_KEYS = ['day', 'quality', 'leads', 'validRate', 'confirmRate', 'saleRate', 'lowReasons'] as const satisfies readonly (keyof RatingDay & keyof AdminRatingRow)[];

/**
 * `GET /affiliate/quality` javobi. Kunlik reyting maydonlari (`rating`, `ratingHistory`) bo'lmasa — eski backend:
 * reyting «server hali bermaydi», jonli ko'rsatkich baribir ko'rinadi. `rules.salePercent` kelmasa — `null`.
 */
export function readSellerRating(value: unknown): SellerRating {
  const data = readDto<SellerQuality>(value, ['from', 'to', 'rules', 'leads', 'validRate', 'confirmRate', 'quality']);
  const ratingSupported = 'rating' in data && Array.isArray(data.ratingHistory);
  const rules = { ...data.rules, salePercent: data.rules.salePercent ?? null };
  if (!ratingSupported) return { quality: { ...data, rules, rating: null, ratingHistory: [] }, ratingSupported };
  const days = data.ratingHistory.map((day) => readDto<RatingDay>(day, DAY_KEYS));
  const rating = data.rating ? readDto<RatingDay>(data.rating, DAY_KEYS) : null;
  return { quality: { ...data, rules, rating, ratingHistory: days }, ratingSupported };
}

/** `GET /affiliate/quality` — faqat AFFILIATE, sotuvchi tokendan (so'rovda ID yo'q). */
export function getSellerRating(signal?: AbortSignal): Promise<Maybe<SellerRating>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/affiliate/quality', { signal });
    return readSellerRating(data);
  });
}

/** Taklif so'rov parametrlari: bo'sh qiymat va sukut (`sort=quality`) yuborilmaydi. */
export function ratingsParams(query: AdminRatingsQuery): Record<string, string | number> {
  const params: Record<string, string | number> = { page: query.page, limit: query.limit };
  if (query.day) params.day = query.day;
  if (query.quality) params.quality = query.quality;
  if (query.sanction) params.sanction = query.sanction;
  if (query.search?.trim()) params.search = query.search.trim();
  if (query.sort !== 'quality') params.sort = query.sort;
  return params;
}

/** Taklif `GET /admin/seller-ratings` — ADMIN, SUPERADMIN: tanlangan kun (sukut — oxirgi hisoblangani) reytinglari. */
export function getAdminRatings(query: AdminRatingsQuery, signal?: AbortSignal): Promise<Maybe<AdminRatingsPage>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/admin/seller-ratings', { params: ratingsParams(query), signal });
    const page = readDto<AdminRatingsPage>(data, ['day', 'latest', 'counts', 'items', 'total', 'rules']);
    if (!Array.isArray(page.items)) throw new Error('Server javobi kutilgan formatda emas');
    for (const row of page.items) readDto<AdminRatingRow>(row, ['affiliateId', 'name', ...DAY_KEYS]);
    return page;
  });
}

/** Hodisalar ro'yxati bir so'rovda — backend `limit` ≤ 100. */
export const RATING_INCIDENTS_LIMIT = 100;

const LOW_REASONS: readonly RatingLowReason[] = ['VALID', 'CONFIRM', 'SALE'];
const STATUSES: readonly RatingIncident['status'][] = ['OPEN', 'RESOLVED', 'DISMISSED'];
const numberOr = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const textOr = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);

/** `FraudIncidentDto` dan kerakli maydonlar (mock taklifi — `affiliateName`). */
export interface IncidentRow {
  id: string;
  status: string;
  affiliateId: string | null;
  evidence: Record<string, unknown> | null;
  proposedAction: string | null;
  detectedAt: string;
  closedAt: string | null;
  affiliateName?: string | null;
}

/**
 * Kunlik reyting hodisasi (`evidence.source = AFFILIATE_DAILY_RATING`, sahifasiz): dalildagi kun va ko'rsatkichlar.
 * Boshqa QUALITY hodisalari (sahifa sifati tekshiruvi) — `null`.
 */
export function ratingIncidentOf(row: IncidentRow): RatingIncident | null {
  const evidence = row.evidence ?? {};
  if (evidence.source !== RATING_INCIDENT_SOURCE) return null;
  const reasons = Array.isArray(evidence.lowReasons) ? evidence.lowReasons.filter((item): item is RatingLowReason => LOW_REASONS.includes(item as RatingLowReason)) : [];
  return {
    id: String(row.id),
    affiliateId: row.affiliateId === null ? null : String(row.affiliateId),
    affiliateName: row.affiliateName ?? null,
    status: STATUSES.includes(row.status as RatingIncident['status']) ? (row.status as RatingIncident['status']) : 'OPEN',
    proposedAction: row.proposedAction,
    detectedAt: row.detectedAt,
    closedAt: row.closedAt,
    day: textOr(evidence.day),
    leads: numberOr(evidence.leads),
    validRate: numberOr(evidence.validRate),
    confirmRate: numberOr(evidence.confirmRate),
    saleRate: numberOr(evidence.saleRate),
    lowReasons: reasons,
  };
}

/**
 * Past reyting hodisalari (BE-35, ADMIN va SUPERADMIN): `GET /admin/fraud/incidents?rule=QUALITY` — 100 tagacha,
 * yangisi birinchi; faqat kunlik reyting hodisalari, ochiqlari tepada.
 */
export async function getRatingIncidents(signal?: AbortSignal): Promise<RatingIncident[]> {
  const { data } = await httpClient.get<unknown>('/admin/fraud/incidents', { params: { page: 1, limit: RATING_INCIDENTS_LIMIT, rule: 'QUALITY' }, signal });
  const page = readDto<{ items: IncidentRow[] }>(data, ['items']);
  if (!Array.isArray(page.items)) throw new Error('Server javobi kutilgan formatda emas');
  return page.items
    .map(ratingIncidentOf)
    .filter((item): item is RatingIncident => item !== null)
    .sort((a, b) => Number(b.status === 'OPEN') - Number(a.status === 'OPEN') || b.detectedAt.localeCompare(a.detectedAt));
}

export const ratingKeys = {
  all: ['quality', 'rating'] as const,
  seller: ['quality', 'rating', 'seller'] as const,
  admin: (query: AdminRatingsQuery) => ['quality', 'rating', 'admin', query] as const,
  incidents: ['quality', 'rating', 'incidents'] as const,
};

/** Reyting kuniga bir marta o'zgaradi — sahifaga qaytganda yangilanadi, 404 qayta so'ralmaydi. */
export function useSellerRatingQuery() {
  return useQuery({ queryKey: ratingKeys.seller, queryFn: ({ signal }) => getSellerRating(signal), staleTime: 60_000, retry: 1 });
}

export function useAdminRatingsQuery(query: AdminRatingsQuery) {
  return useQuery({
    queryKey: ratingKeys.admin(query),
    queryFn: ({ signal }) => getAdminRatings(query, signal),
    staleTime: 60_000,
    retry: 1,
    placeholderData: (previous) => previous,
  });
}

export function useRatingIncidentsQuery() {
  return useQuery({ queryKey: ratingKeys.incidents, queryFn: ({ signal }) => getRatingIncidents(signal), staleTime: 60_000, retry: 1 });
}
