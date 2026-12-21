import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiErrorStatus } from '../../../shared/api/apiError';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto, readDtoPage } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import type { ElchiForecast, ForecastSend, ForecastSendsPage, Maybe } from '../model/forecastTypes';

/**
 * Elchi quvvat prognozi (FE-79, ELC-7) — taklif endpointlari (BE-101, docs/api-taklif/fe-79-ab-test-elchi-prognoz.md):
 * `GET /admin/integration/elchi-forecast` (viloyatlar × kunlar), `GET …/sends` (kunlik yuborish jurnali),
 * `POST …/send` (qayta yuborish). ADMIN, SUPERADMIN. 404 — backendda hali yo'q: `{ available: false }`.
 */
async function optional<T>(load: () => Promise<T>): Promise<Maybe<T>> {
  try {
    return { available: true, data: await load() };
  } catch (error) {
    if (getApiErrorStatus(error) === 404) return { available: false };
    throw error;
  }
}

const SEND_KEYS = ['id', 'day', 'status', 'trigger', 'createdAt', 'attempts', 'total', 'regions'] as const;
export const FORECAST_DAYS = 7;
export const SENDS_PAGE = 20;

export function getElchiForecast(signal?: AbortSignal): Promise<Maybe<ElchiForecast>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/admin/integration/elchi-forecast', { params: { days: FORECAST_DAYS }, signal });
    const forecast = readDto<ElchiForecast>(data, ['generatedAt', 'dates', 'regions', 'totals', 'total', 'schedule', 'lastSend']);
    if (!Array.isArray(forecast.dates) || !Array.isArray(forecast.regions) || !Array.isArray(forecast.totals)) throw new Error('Prognoz kutilgan formatda emas');
    return forecast;
  });
}

export function getForecastSends(page: number, signal?: AbortSignal): Promise<Maybe<ForecastSendsPage>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/admin/integration/elchi-forecast/sends', { params: { page, limit: SENDS_PAGE }, signal });
    return readDtoPage<ForecastSendsPage>(data, ['items', 'total', 'page', 'limit'], [...SEND_KEYS]);
  });
}

/** Bugungi prognozni hozir yuborish (xato bo'lgan yoki yuborilmagan kun) — tana bo'sh. */
export async function sendElchiForecast(): Promise<ForecastSend> {
  const { data } = await httpClient.post<unknown>('/admin/integration/elchi-forecast/send', {}, { timeout: REQUEST_TIMEOUT.action });
  return readDto<ForecastSend>(data, [...SEND_KEYS]);
}

export const forecastKeys = {
  all: ['admin', 'elchi-forecast'] as const,
  forecast: ['admin', 'elchi-forecast', 'current'] as const,
  sends: (page: number) => ['admin', 'elchi-forecast', 'sends', page] as const,
};

/** Prognoz kuniga bir hisoblanadi; yuborish holati — daqiqalik yangilanish. */
export function useElchiForecastQuery() {
  return useQuery({ queryKey: forecastKeys.forecast, queryFn: ({ signal }) => getElchiForecast(signal), staleTime: 60_000, refetchInterval: 60_000, retry: 1 });
}

export function useForecastSendsQuery(page: number, enabled: boolean) {
  return useQuery({ queryKey: forecastKeys.sends(page), queryFn: ({ signal }) => getForecastSends(page, signal), enabled, staleTime: 30_000, retry: 1 });
}

export function useSendForecastMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: sendElchiForecast,
    onSettled: () => client.invalidateQueries({ queryKey: forecastKeys.all }),
  });
}
