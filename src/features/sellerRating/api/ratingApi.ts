import { useQuery } from '@tanstack/react-query';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto } from '../../../shared/api/readDto';
import { isRouteMissing } from '../../adminSellers/api/sellersApi';
import type { AdminRatingRow, AdminRatingsPage, AdminRatingsQuery, Maybe, RatingDay, SellerRating } from '../model/ratingTypes';

/**
 * Sifat reytingi API si (FE-58) — taklif (BE-83, docs/api-taklif/fe-58-sifat-reytingi.md). Backendda yo'l yo'q bo'lsa
 * (NestJS 404 «Cannot GET …») — `{ available: false }`: sahifa «server hali bermaydi» holatini ko'rsatadi, soxta
 * reyting chizilmaydi. Boshqa xato (403, 500, tarmoq) — React Query xatosi.
 */
async function optional<T>(load: () => Promise<T>): Promise<Maybe<T>> {
  try {
    return { available: true, data: await load() };
  } catch (error) {
    if (isRouteMissing(error)) return { available: false };
    throw error;
  }
}

/** Sotuvchi sahifasidagi tarix: oxirgi 30 kun (grafik 14 yoki 30 kun). Backend taklifi: `days` 7–90. */
export const RATING_HISTORY_DAYS = 30;

const DAY_KEYS = ['date', 'level', 'leads', 'validRate', 'confirmRate', 'saleRate', 'lowReasons'] as const satisfies readonly (keyof RatingDay & keyof AdminRatingRow)[];

function readRating(data: unknown): SellerRating {
  const rating = readDto<SellerRating>(data, ['rules', 'latest', 'days', 'nextCalcAt']);
  if (!Array.isArray(rating.days)) throw new Error('Server javobi kutilgan formatda emas');
  for (const day of [...rating.days, ...(rating.latest ? [rating.latest] : [])]) readDto<RatingDay>(day, DAY_KEYS);
  return rating;
}

/** `GET /affiliate/quality/rating?days=30` — faqat AFFILIATE, sotuvchi tokendan. */
export function getSellerRating(signal?: AbortSignal): Promise<Maybe<SellerRating>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/affiliate/quality/rating', { params: { days: RATING_HISTORY_DAYS }, signal });
    return readRating(data);
  });
}

/** So'rov parametrlari: bo'sh qiymat va sukut (`sort=level`) yuborilmaydi. */
export function ratingsParams(query: AdminRatingsQuery): Record<string, string | number> {
  const params: Record<string, string | number> = { page: query.page, limit: query.limit };
  if (query.date) params.date = query.date;
  if (query.level) params.level = query.level;
  if (query.sanction) params.sanction = query.sanction;
  if (query.search?.trim()) params.search = query.search.trim();
  if (query.sort !== 'level') params.sort = query.sort;
  return params;
}

/** `GET /admin/seller-ratings` — ADMIN, SUPERADMIN: tanlangan kun (sukut — oxirgi hisoblangani) reytinglari. */
export function getAdminRatings(query: AdminRatingsQuery, signal?: AbortSignal): Promise<Maybe<AdminRatingsPage>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/admin/seller-ratings', { params: ratingsParams(query), signal });
    const page = readDto<AdminRatingsPage>(data, ['date', 'latest', 'counts', 'items', 'total', 'rules', 'nextCalcAt']);
    if (!Array.isArray(page.items)) throw new Error('Server javobi kutilgan formatda emas');
    for (const row of page.items) readDto<AdminRatingRow>(row, ['affiliateId', 'name', ...DAY_KEYS]);
    return page;
  });
}

export const ratingKeys = {
  all: ['quality', 'rating'] as const,
  seller: ['quality', 'rating', 'seller'] as const,
  admin: (query: AdminRatingsQuery) => ['quality', 'rating', 'admin', query] as const,
};

/** Reyting kuniga bir marta o'zgaradi — sahifaga qaytganda yangilanadi, 404 qayta so'ralmaydi. */
export function useSellerRatingQuery() {
  return useQuery({ queryKey: ratingKeys.seller, queryFn: ({ signal }) => getSellerRating(signal), staleTime: 5 * 60_000, retry: 1 });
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
