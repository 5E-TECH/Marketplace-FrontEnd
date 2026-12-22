import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { getApiErrorStatus } from '../../../shared/api/apiError';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto, readDtoPage } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import type { ElchiForecast, ForecastDispatch, ForecastDispatchPage, Maybe } from '../model/forecastTypes';

/**
 * Elchi quvvat prognozi (FE-79, ELC-7) — backend BE-101 (ADMIN, SUPERADMIN):
 * `GET /admin/elchi-forecast` (hozirgi prognoz: ertadan bir necha kun × viloyatlar; saqlanmaydi, yuborilmaydi),
 * `GET /admin/elchi-forecast/dispatches?page&limit` (kunlik yuborish tarixi, kunga bitta qator, yangisi tepada).
 * Qo'lda qayta yuborish — taklif `POST /admin/elchi-forecast/dispatches/{date}/retry` (backendda yo'q).
 * 404 — server hali bermaydi (eski backend): `{ available: false }`, soxta raqam yo'q.
 */
async function optional<T>(load: () => Promise<T>): Promise<Maybe<T>> {
  try {
    return { available: true, data: await load() };
  } catch (error) {
    if (getApiErrorStatus(error) === 404) return { available: false };
    throw error;
  }
}

/**
 * Server bu yo'lni bilmaydi (taklif endpoint hali yo'q): NestJS 404 «Cannot POST /api/v1/…». Backend bergan 404
 * («Bu kun uchun yuborish yo‘q») — boshqa holat, xabari o'zgarishsiz ko'rsatiladi.
 */
export function isRouteMissing(error: unknown): boolean {
  if (!axios.isAxiosError(error) || error.response?.status !== 404) return false;
  const data: unknown = error.response.data;
  const message = data && typeof data === 'object' && 'message' in data ? data.message : null;
  return typeof message === 'string' && /^Cannot (GET|POST|PATCH|PUT|DELETE)\b/.test(message);
}

const FORECAST_KEYS = ['key', 'asOfDate', 'generatedAt', 'weeks', 'days'] as const;
const DISPATCH_KEYS = ['date', 'status', 'channel', 'attempts', 'nextDayTotal', 'createdAt'] as const;
/** Tarix sahifasi (backend sukuti 20, eng ko'pi 100). */
export const DISPATCHES_PAGE = 20;

function readForecast(value: unknown): ElchiForecast {
  const forecast = readDto<ElchiForecast>(value, [...FORECAST_KEYS]);
  if (!Array.isArray(forecast.days) || !forecast.days.every((day) => Array.isArray(day.regions))) throw new Error('Prognoz kutilgan formatda emas');
  return forecast;
}

export function getElchiForecast(signal?: AbortSignal): Promise<Maybe<ElchiForecast>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/admin/elchi-forecast', { signal });
    return readForecast(data);
  });
}

export function getForecastDispatches(page: number, signal?: AbortSignal): Promise<Maybe<ForecastDispatchPage>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/admin/elchi-forecast/dispatches', { params: { page, limit: DISPATCHES_PAGE }, signal });
    return readDtoPage<ForecastDispatchPage>(data, ['items', 'total', 'page', 'limit', 'totalPages'], [...DISPATCH_KEYS]);
  });
}

/** Taklif: yuborilmagan (`FAILED`) kunni qo'lda qayta yuborish — tana yo'q; javob — yangilangan qator. */
export async function retryForecastDispatch(date: string): Promise<ForecastDispatch> {
  const { data } = await httpClient.post<unknown>(`/admin/elchi-forecast/dispatches/${encodeURIComponent(date)}/retry`, undefined, { timeout: REQUEST_TIMEOUT.action });
  return readDto<ForecastDispatch>(data, [...DISPATCH_KEYS]);
}

export const forecastKeys = {
  all: ['admin', 'elchi-forecast'] as const,
  forecast: ['admin', 'elchi-forecast', 'current'] as const,
  dispatches: (page: number) => ['admin', 'elchi-forecast', 'dispatches', page] as const,
};

/** Prognoz joriy holatdan hisoblanadi (tasdiqlangan buyurtmalar o'zgaradi) — daqiqalik yangilanish. */
export function useElchiForecastQuery() {
  return useQuery({ queryKey: forecastKeys.forecast, queryFn: ({ signal }) => getElchiForecast(signal), staleTime: 60_000, refetchInterval: 60_000, retry: 1 });
}

/** Yuborish tarixi: 1-sahifa sahifadagi holat (oxirgi kun) uchun ham ishlatiladi. */
export function useForecastDispatchesQuery(page: number) {
  return useQuery({ queryKey: forecastKeys.dispatches(page), queryFn: ({ signal }) => getForecastDispatches(page, signal), staleTime: 30_000, refetchInterval: page === 1 ? 60_000 : false, retry: 1 });
}

export function useRetryDispatchMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: retryForecastDispatch,
    onSettled: () => client.invalidateQueries({ queryKey: forecastKeys.all }),
  });
}
