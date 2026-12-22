import { getApiErrorStatus } from '../../../shared/api/apiError';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { translate } from '../../../shared/i18n/useTranslation';
import { activeLanguage } from '../../../shared/i18n/activeLanguage';
import type { AttendanceDay, Maybe, OwnShifts, Shift, ShiftInput, ShiftSaveResult, ShiftSchedule, TeamAttendance } from '../model/shiftTypes';

/**
 * Smena jadvali va davomat (FE-63, OPR-9) — taklif endpointlari (BE-88, docs/api-taklif/fe-63-smena-davomat.md):
 * `GET|PUT /supervisor/shifts` (nazoratchi jamoasi jadvali), `GET /supervisor/attendance` (davomat va hisobot),
 * `GET /operator/shifts` (operatorning o'z smenalari). 404 — backendda hali yo'q: `{ available: false }`, ekran soxta
 * qator ko'rsatmaydi.
 */
async function optional<T>(load: () => Promise<T>): Promise<Maybe<T>> {
  try {
    return { available: true, data: await load() };
  } catch (error) {
    if (getApiErrorStatus(error) === 404) return { available: false };
    throw error;
  }
}

const formatError = () => new Error(translate(activeLanguage(), 'apiError.format'));
const DAY_KEYS = ['operatorId', 'date', 'shift', 'status', 'checkInAt', 'checkOutAt', 'lateMinutes', 'breakMinutes', 'breakCount', 'breakOverMinutes', 'earlyLeaveMinutes', 'workedMinutes', 'breaks'] as const;
const SHIFT_KEYS = ['operatorId', 'date', 'start', 'end', 'breakMinutes'] as const;

const hasKeys = (value: unknown, keys: readonly string[]) => typeof value === 'object' && value !== null && keys.every((key) => key in value);
function checkList(items: unknown, keys: readonly string[]): void {
  if (!Array.isArray(items) || !items.every((item) => hasKeys(item, keys))) throw formatError();
}

export async function getTeamShifts(from: string, to: string, signal?: AbortSignal): Promise<Maybe<ShiftSchedule>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/supervisor/shifts', { params: { from, to }, signal });
    const schedule = readDto<ShiftSchedule>(data, ['team', 'from', 'to', 'graceMinutes', 'items']);
    checkList(schedule.items, SHIFT_KEYS);
    return schedule;
  });
}

/** Jadval kataklari (smena yoki dam olish) — bitta so'rovda, hammasi yoki hech biri. */
export async function saveTeamShifts(items: readonly ShiftInput[]): Promise<ShiftSaveResult> {
  const { data } = await httpClient.put<unknown>('/supervisor/shifts', { items }, { timeout: REQUEST_TIMEOUT.action });
  const result = readDto<ShiftSaveResult>(data, ['saved', 'removed', 'items']);
  checkList(result.items, SHIFT_KEYS);
  return result;
}

export async function getTeamAttendance(from: string, to: string, signal?: AbortSignal): Promise<Maybe<TeamAttendance>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/supervisor/attendance', { params: { from, to }, signal });
    const value = readDto<TeamAttendance>(data, ['team', 'from', 'to', 'graceMinutes', 'generatedAt', 'items', 'operators', 'totals']);
    checkList(value.items, DAY_KEYS);
    checkList(value.operators, ['operatorId', 'name', 'shifts', 'late', 'lateMinutes']);
    return value;
  });
}

export async function getOwnShifts(from: string, to: string, signal?: AbortSignal): Promise<Maybe<OwnShifts>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/operator/shifts', { params: { from, to }, signal });
    const value = readDto<OwnShifts>(data, ['from', 'to', 'graceMinutes', 'generatedAt', 'items', 'totals']);
    checkList(value.items, DAY_KEYS);
    return value;
  });
}

/** Jadval katagi kaliti: «U-0003|2026-12-17». */
export const shiftSlot = (operatorId: string, date: string) => `${operatorId}|${date}`;

export function shiftMap(items: readonly Shift[]): Map<string, Shift> {
  return new Map(items.map((item) => [shiftSlot(item.operatorId, item.date), item]));
}

export function dayMap(items: readonly AttendanceDay[]): Map<string, AttendanceDay> {
  return new Map(items.map((item) => [item.date, item]));
}
