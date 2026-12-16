import axios from 'axios';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto } from '../../../shared/api/readDto';
import { asRecord, readItems } from '../../../shared/api/responseFields';
import { addDays } from '../../../shared/lib/tashkentTime';
import type { OperatorAttemptsPage } from '../model/operatorTypes';
import type { OperatorStatsDay, OperatorStatsDays, OperatorStatsView } from '../model/operatorStatsTypes';

/** Kunlar jadvali: ko'pi bilan 31 kun (FE-21 taklifidagi chegara). */
export const DAYS_MAX = 31;
/** Bugungi natijalar taqsimoti: `GET /operator/attempts` chegarasi. */
export const ATTEMPTS_LIMIT = 100;

const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/** BE-25/BE-45 `GET /operator/stats?from&to` (+ taklif maydonlari, kelsa). */
export async function getOperatorStatsView(from: string, to: string, signal?: AbortSignal): Promise<OperatorStatsView> {
  const { data } = await httpClient.get<unknown>('/operator/stats', { params: { from, to }, signal });
  return readDto<OperatorStatsView>(data, ['attempts', 'confirmed']);
}

/** Bugungi urinishlar (natija taqsimoti, lidlar): BE-25 `GET /operator/attempts`, eng ko'pi 100 ta. */
export async function getOperatorAttemptsForStats(from: string, to: string, signal?: AbortSignal): Promise<OperatorAttemptsPage> {
  const { data } = await httpClient.get<unknown>('/operator/attempts', { params: { from, to, limit: ATTEMPTS_LIMIT }, signal });
  return readDto<OperatorAttemptsPage>(data, ['items', 'total']);
}

function dayOf(raw: unknown): OperatorStatsDay | null {
  const item = asRecord(raw);
  if (typeof item.date !== 'string') return null;
  const attempts = num(item.attempts) ?? 0;
  const confirmed = num(item.confirmed) ?? 0;
  const valid = num(item.valid);
  const received = num(item.received);
  const refused = num(item.refused);
  const finished = (received ?? 0) + (refused ?? 0);
  return {
    date: item.date,
    workday: typeof item.workday === 'boolean' ? item.workday : null,
    attempts,
    confirmed,
    valid,
    approveRate: num(item.approveRate) ?? (valid ? Math.round((confirmed / valid) * 100) : null),
    firstCallMedianMinutes: num(item.firstCallMedianMinutes),
    received,
    refused,
    open: num(item.open) ?? (received === null || refused === null ? null : Math.max(0, confirmed - finished)),
    saleRate: num(item.saleRate) ?? (received !== null && refused !== null && finished > 0 ? Math.round((received / finished) * 100) : null),
  };
}

const daysBetween = (from: string, to: string) => {
  const list: string[] = [];
  for (let day = to; day >= from && list.length <= DAYS_MAX; day = addDays(day, -1)) list.push(day);
  return list;
};

/**
 * Kunlar jadvali (yangisi tepada). Taklif `GET /operator/stats/days?from&to`; endpoint yo'q (404/405) bo'lsa — har kun
 * uchun backenddagi `GET /operator/stats?from=kun&to=kun` (urinish, tasdiq, foizlar, median; sanoqlar «—»).
 */
export async function getOperatorStatsDays(from: string, to: string, signal?: AbortSignal): Promise<OperatorStatsDays> {
  const dates = daysBetween(from, to);
  if (dates.length > DAYS_MAX) return { days: [], fallback: false, tooLong: true };
  try {
    const { data } = await httpClient.get<unknown>('/operator/stats/days', { params: { from, to }, signal });
    const days = (readItems(unwrapApiData(data), 'days', 'items') ?? []).map(dayOf).filter((day): day is OperatorStatsDay => day !== null);
    return { days: [...days].sort((a, b) => b.date.localeCompare(a.date)), fallback: false, tooLong: false };
  } catch (error) {
    const status = axios.isAxiosError(error) ? error.response?.status : undefined;
    if (status !== 404 && status !== 405) throw error;
  }
  const rows = await Promise.all(dates.map(async (date) => {
    const stats = await getOperatorStatsView(date, date, signal);
    const valid = num(stats.validLeads);
    const received = num(stats.delivered);
    const refused = num(stats.refused);
    return dayOf({ date, attempts: stats.attempts, confirmed: stats.confirmed, valid, approveRate: stats.approveRate, firstCallMedianMinutes: stats.firstCallMedianMinutes, received, refused, saleRate: stats.saleRate });
  }));
  return { days: rows.filter((day): day is OperatorStatsDay => day !== null), fallback: true, tooLong: false };
}
