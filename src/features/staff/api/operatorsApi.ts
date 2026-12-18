import { unwrapApiData } from '../../../shared/api/apiResponse';
import { httpClient } from '../../../shared/api/httpClient';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { asRecord, readItems, readNumber, readText, type UnknownRecord } from '../../../shared/api/responseFields';
import { addDays, tashkentDate } from '../../../shared/lib/tashkentTime';
import {
  SOFTPHONE_STATUSES, WORKSPACES, type ActivityKind, type OperatorLive, type OperatorStatsRow, type Softphone, type SoftphoneStatus,
  type StatsPeriod, type Workspace, type WorkState,
} from '../model/operatorTypes';
import { OPERATOR_PHONE_KINDS, type OperatorPhone, type OperatorPhoneInput } from '../model/operatorPhone';
import type { Team } from '../model/staffTypes';
import { unlessMissing } from './staffApi';

/**
 * «Operatorlar jamoasi» (FE-15). Backend: `GET /operator/queue-summary` (BE-13/BE-25: holat, bronlar, rejalashtirilgan
 * qo'ng'iroqlar, telefoniya bosqichi), operator telefoni `GET|PUT|DELETE /admin/operators/{id}/phone` (BE-15, FE-105).
 * Taklif (§13): holat qachondan, operator ko'rsatkichlari, jamoaga biriktirish, jamoa yaratish va nazoratchini
 * almashtirish — backendda yo'q bo'lsa (404) ekran ishlayveradi.
 */
const STATES: readonly WorkState[] = ['ONLINE', 'BREAK', 'OFFLINE'];
const ACTIVITIES: readonly ActivityKind[] = ['CONNECTING', 'RINGING', 'IN_CALL', 'WRAP_UP', 'IDLE'];
const date = (value: unknown) => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null);
const pick = <T extends string>(values: readonly T[], value: unknown, fallback: T): T => (values.includes(value as T) ? value as T : fallback);
const list = (value: unknown, key: string): unknown[] => readItems(value, key) ?? (Array.isArray(value) ? (value as unknown[]) : []);

/** `queue-summary` operatori (FE-22 «Hozir» bloki ham shu bilan o'qiydi). */
export function parseLive(value: unknown): OperatorLive | null {
  const row = asRecord(value);
  const operatorId = readText(row, 'operatorId');
  if (!operatorId) return null;
  const activity = row.activity ? asRecord(row.activity) : null;
  return {
    operatorId,
    name: readText(row, 'name'),
    state: pick(STATES, row.state, 'OFFLINE'),
    since: date(row.since),
    activeBookings: readNumber(row, ['activeBookings']),
    maxBookings: readNumber(row, ['maxBookings'], 5),
    scheduledCalls: readNumber(row, ['scheduledCalls']),
    activity: activity ? { kind: pick(ACTIVITIES, activity.kind, 'IDLE'), leadId: readText(activity, 'leadId') || null, since: date(activity.since) } : null,
  };
}

/** Jonli holat: `queue-summary` operatorlari (ADMIN va SUPERADMIN ham oladi). Ro'yxatda yo'q operator — oflayn. */
export async function getOperatorsLive(signal?: AbortSignal): Promise<OperatorLive[]> {
  const { data } = await httpClient.get<unknown>('/operator/queue-summary', { signal });
  return list(asRecord(unwrapApiData(data)).operators, 'operators').map(parseLive).filter((item): item is OperatorLive => item !== null);
}

/** Nazoratchi jamoasi taklifidagi (fe-15 §14, `GET /supervisor/team`) operator `softphone` maydoni. */
export function parseSoftphone(value: unknown): Softphone | null {
  const row: UnknownRecord = asRecord(value);
  const operatorId = readText(row, 'operatorId');
  if (!operatorId) return null;
  return {
    operatorId,
    account: readText(row, 'account'),
    status: pick<SoftphoneStatus>(SOFTPHONE_STATUSES, row.status, 'UNREGISTERED'),
    since: date(row.since),
    workspace: pick<Workspace>(WORKSPACES, row.workspace, 'BROWSER'),
    neverConnected: row.neverConnected === true,
    pendingWorkspace: row.pendingWorkspace ? pick<Workspace>(WORKSPACES, row.pendingWorkspace, 'BROWSER') : null,
  };
}

/** Backend `OperatorPhoneDto`; tanilmagan tur yoki bo'sh qiymat — null. */
export function parseOperatorPhone(value: unknown): OperatorPhone | null {
  const row = asRecord(value);
  const operatorId = readText(row, 'operatorId');
  const phone = readText(row, 'value');
  const kind = OPERATOR_PHONE_KINDS.find((item) => item === row.kind);
  if (!operatorId || !phone || !kind) return null;
  return { operatorId, kind, value: phone, updatedBy: readText(row, 'updatedBy'), updatedAt: readText(row, 'updatedAt') };
}

/** BE-15: operator telefoni. Biriktirilmagan — backend 404 («Telefon biriktirilmagan») → `null`. */
export function getOperatorPhone(id: string, signal?: AbortSignal): Promise<OperatorPhone | null> {
  return unlessMissing(async () => {
    const { data } = await httpClient.get<unknown>(`/admin/operators/${encodeURIComponent(id)}/phone`, { signal });
    return parseOperatorPhone(unwrapApiData(data));
  });
}

/**
 * BE-15: telefon biriktirish yoki almashtirish (`{kind, value}`). Backend raqamni tozalaydi va tekshiradi: 400 — raqam
 * qoidasi yoki foydalanuvchi operator emas, 409 — raqam boshqa operatorda. Audit: `operator.phone.set`.
 */
export async function setOperatorPhone({ id, kind, value }: { id: string } & OperatorPhoneInput): Promise<OperatorPhone | null> {
  const { data } = await httpClient.put<unknown>(`/admin/operators/${encodeURIComponent(id)}/phone`, { kind, value }, { timeout: REQUEST_TIMEOUT.action });
  return parseOperatorPhone(unwrapApiData(data));
}

/** BE-15: telefonni olib tashlash — operatorda «Qo‘ng‘iroq» o'chadi. `deleted: false` — telefon allaqachon yo'q edi. */
export async function deleteOperatorPhone({ id }: { id: string }): Promise<boolean> {
  const { data } = await httpClient.delete<unknown>(`/admin/operators/${encodeURIComponent(id)}/phone`, { timeout: REQUEST_TIMEOUT.action });
  return asRecord(unwrapApiData(data)).deleted === true;
}

/** Ko'rsatkichlar davri (Toshkent sanasi): bugun yoki oxirgi 7 kun (bugun bilan). */
export function statsRange(period: StatsPeriod, now = Date.now()): { from: string; to: string } {
  const to = tashkentDate(now);
  return { from: period === 'week' ? addDays(to, -6) : to, to };
}

/** Taklif: har operator ko'rsatkichlari (BE-13 `lead.stats.operator` admin uchun ro'yxat bo'lib). */
export function getOperatorsStats(period: StatsPeriod, signal?: AbortSignal): Promise<OperatorStatsRow[] | null> {
  return unlessMissing(async () => {
    const { data } = await httpClient.get<unknown>('/admin/operators/stats', { params: statsRange(period), signal });
    return list(unwrapApiData(data), 'items').map((value) => {
      const row = asRecord(value);
      const rate = row.approveRate;
      const median = row.firstCallMedianMinutes;
      return {
        operatorId: readText(row, 'operatorId'),
        attempts: readNumber(row, ['attempts']),
        confirmed: readNumber(row, ['confirmed']),
        valid: readNumber(row, ['valid']),
        approveRate: typeof rate === 'number' ? rate : null,
        firstCallMedianMinutes: typeof median === 'number' ? median : null,
        // Taklif (fe-11): sotilish foizi — mijoz olgan / jo'natilgan buyurtmalar.
        sold: typeof row.sold === 'number' ? row.sold : null,
        shipped: typeof row.shipped === 'number' ? row.shipped : null,
        answered: typeof row.answered === 'number' ? row.answered : null,
      };
    }).filter((row) => row.operatorId);
  });
}

/** Taklif: operatorni jamoaga biriktirish yoki jamoadan chiqarish (`teamId: null`). */
export async function assignTeam({ id, teamId }: { id: string; teamId: string | null }): Promise<void> {
  await httpClient.patch(`/admin/users/${encodeURIComponent(id)}/team`, { teamId }, { timeout: REQUEST_TIMEOUT.action });
}

const parseTeam = (value: unknown): Team => {
  const row = asRecord(value);
  const supervisor = asRecord(row.supervisor);
  return {
    id: readText(row, 'id'),
    supervisor: { id: readText(supervisor, 'id'), name: readText(supervisor, 'name') },
    operatorCount: readNumber(row, ['operatorCount']),
    createdAt: readText(row, 'createdAt'),
  };
};

/** Taklif: yangi jamoa — nazoratchi (SUPERVISOR roli, hali jamoasi yo'q). */
export async function createTeam(supervisorId: string): Promise<Team> {
  const { data } = await httpClient.post<unknown>('/admin/teams', { supervisorId }, { timeout: REQUEST_TIMEOUT.action });
  return parseTeam(unwrapApiData(data));
}

/** Taklif: jamoa nazoratchisini almashtirish (operatorlar jamoada qoladi). */
export async function changeTeamSupervisor({ teamId, supervisorId }: { teamId: string; supervisorId: string }): Promise<Team> {
  const { data } = await httpClient.patch<unknown>(`/admin/teams/${encodeURIComponent(teamId)}`, { supervisorId }, { timeout: REQUEST_TIMEOUT.action });
  return parseTeam(unwrapApiData(data));
}
