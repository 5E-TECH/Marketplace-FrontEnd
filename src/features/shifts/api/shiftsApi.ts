import { getApiErrorMessage, getApiErrorStatus } from '../../../shared/api/apiError';
import { downloadFile, type DownloadedFile } from '../../../shared/api/download';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto, readDtoList } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { translate } from '../../../shared/i18n/useTranslation';
import { activeLanguage } from '../../../shared/i18n/activeLanguage';
import type {
  CreateShiftBody,
  DeletedShift,
  Maybe,
  Shift,
  ShiftOp,
  ShiftPlanResult,
  ShiftReport,
  ShiftSummary,
  UpdateShiftBody,
} from '../model/shiftTypes';

/**
 * Smena jadvali va ish vaqti hisoboti (FE-63, OPR-9) — backend BE-88:
 *  - `GET /supervisor/shifts?from&to` — jadval (nazoratchida o'z jamoasi; ADMIN/SUPERADMIN — hammasi);
 *  - `POST /supervisor/shifts`, `PATCH|DELETE /supervisor/shifts/{id}` — smena qo'shish, o'zgartirish, o'chirish;
 *  - `GET /supervisor/shifts/report?from&to` — kelish, kechikish, kelmagan, tanaffus va «Ishda» (davr ≤ 62 kun);
 *  - `GET /supervisor/shifts/report/csv?from&to` — xuddi shu hisobot CSV da (server tayyorlaydi, auditga yoziladi);
 *  - `GET /operator/shifts/report?from&to` — operatorning o'z hisoboti (operator ID tokendan).
 * O'qishda 404 — eski server (yo'l yo'q): `{ available: false }`, ekran soxta qator ko'rsatmaydi.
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

const SHIFT_KEYS = ['id', 'operatorId', 'date', 'start', 'end', 'startsAt', 'endsAt'] as const satisfies ReadonlyArray<keyof Shift>;
const DAY_KEYS: readonly string[] = [...SHIFT_KEYS, 'status', 'arrivedAt', 'lateThresholdMinutes', 'lateMinutes', 'late', 'absent', 'breakCount', 'breakMinutes', 'onlineMinutes'];
const SUMMARY_KEYS = ['operatorId', 'operatorName', 'shifts', 'lateCount', 'lateMinutes', 'absentCount', 'breakCount', 'breakMinutes', 'onlineMinutes', 'items'] as const satisfies ReadonlyArray<keyof ShiftSummary>;

const hasKeys = (value: unknown, keys: readonly string[]) => typeof value === 'object' && value !== null && keys.every((key) => key in value);

function readReport(data: unknown): ShiftReport {
  const report = readDto<ShiftReport>(data, ['from', 'to', 'lateThresholdMinutes', 'operators']);
  if (!Array.isArray(report.operators)) throw formatError();
  for (const summary of report.operators) {
    if (!hasKeys(summary, SUMMARY_KEYS) || !Array.isArray(summary.items) || !summary.items.every((item) => hasKeys(item, DAY_KEYS))) throw formatError();
  }
  return report;
}

const readShift = (data: unknown) => readDto<Shift>(data, [...SHIFT_KEYS]);

/** Jadval (davr ≤ 62 kun): sana, keyin boshlanish bo'yicha. */
export async function getTeamShifts(from: string, to: string, signal?: AbortSignal): Promise<Maybe<Shift[]>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/supervisor/shifts', { params: { from, to }, signal });
    return readDtoList<Shift>(data, [...SHIFT_KEYS]);
  });
}

/** Smena qo'shish: bir operatorga bir kunda bitta; vaqti boshqa smenasi bilan kesishsa — 409. */
export async function createShift(body: CreateShiftBody): Promise<Shift> {
  const { data } = await httpClient.post<unknown>('/supervisor/shifts', body, { timeout: REQUEST_TIMEOUT.action });
  return readShift(data);
}

export async function updateShift(id: string, body: UpdateShiftBody): Promise<Shift> {
  const { data } = await httpClient.patch<unknown>(`/supervisor/shifts/${encodeURIComponent(id)}`, body, { timeout: REQUEST_TIMEOUT.action });
  return readShift(data);
}

export async function deleteShift(id: string): Promise<DeletedShift> {
  const { data } = await httpClient.delete<unknown>(`/supervisor/shifts/${encodeURIComponent(id)}`, { timeout: REQUEST_TIMEOUT.action });
  return readDto<DeletedShift>(data, ['id', 'deleted']);
}

/**
 * Jadval tahriri: so'rovlar ketma-ket (backendda ommaviy saqlash yo'q). Bittasi rad etilsa (409 «shu kunga bor», vaqt
 * kesishadi, 403 …) qolganlari davom etadi — natijada nechtasi saqlangani va qaysi kun nima sababdan saqlanmagani.
 */
export async function applyShiftPlan(ops: readonly ShiftOp[]): Promise<ShiftPlanResult> {
  const result: ShiftPlanResult = { created: 0, updated: 0, removed: 0, failed: [] };
  for (const op of ops) {
    try {
      if (op.kind === 'create') {
        await createShift(op.body);
        result.created += 1;
      } else if (op.kind === 'update') {
        await updateShift(op.id, op.body);
        result.updated += 1;
      } else {
        await deleteShift(op.id);
        result.removed += 1;
      }
    } catch (error) {
      result.failed.push({ date: op.kind === 'create' ? op.body.date : op.date, message: getApiErrorMessage(error) });
    }
  }
  return result;
}

/** Nazoratchi hisoboti: smenasi bor operatorlar (nazoratchida — o'z jamoasi), har biri jami va smenalari bilan. */
export async function getTeamShiftReport(from: string, to: string, signal?: AbortSignal): Promise<Maybe<ShiftReport>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/supervisor/shifts/report', { params: { from, to }, signal });
    return readReport(data);
  });
}

/** Hisobot CSV (UTF-8 BOM, «;»; har smena bir qator, har operator oxirida «Jami») — nom serverdan. */
export function downloadTeamShiftCsv(from: string, to: string): Promise<DownloadedFile> {
  // Zaxira nom backend bilan bir xil (`operator-shifts_<from>_<to>.csv`); server sarlavhasi bo'lsa — o'sha.
  const fallback = `${['operator-shifts', from, to].join('_')}.csv`;
  return downloadFile('/supervisor/shifts/report/csv', fallback, { params: { from, to } });
}

/** Operatorning o'z hisoboti (smenalari va jami). Smenasi yo'q davrda `operators` bo'sh. */
export async function getOwnShiftReport(from: string, to: string, signal?: AbortSignal): Promise<Maybe<ShiftReport>> {
  return optional(async () => {
    const { data } = await httpClient.get<unknown>('/operator/shifts/report', { params: { from, to }, signal });
    return readReport(data);
  });
}

/** Jadval katagi kaliti: «22|2026-12-17». */
export const shiftSlot = (operatorId: string, date: string) => `${operatorId}|${date}`;

export function shiftMap<T extends Pick<Shift, 'operatorId' | 'date'>>(items: readonly T[]): Map<string, T> {
  return new Map(items.map((item) => [shiftSlot(item.operatorId, item.date), item]));
}
