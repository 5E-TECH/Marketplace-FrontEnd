import { httpClient } from '../../../shared/api/httpClient';
import { readDto } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { asRecord, readItems, readText } from '../../../shared/api/responseFields';
import type {
  AddPhoneNumberInput,
  CallReport,
  CallReportQuery,
  CallReportRow,
  CallStats,
  PhoneNumber,
  PhoneNumberList,
  PhoneNumberSetting,
  PhoneNumberSettingInput,
  TelephonyAuditEntry,
  UpdatePhoneNumberInput,
} from '../model/telephonyTypes';

/**
 * Telefoniya (FE-68; backend BE-93 `docs/BE-93-RAQAMLAR-TOPLAMI.md`):
 * - `GET /calls/report` — hisobot (SUPERVISOR, ADMIN, SUPERADMIN): davr (Toshkent kunlari, sukut 7 kun, ko'pi bilan 366),
 *   kesim `NUMBER` | `DAY` | `OPERATOR` | `CHANNEL`. `totals.calls` = shu davrdagi `GET /calls` `total`.
 * - `/admin/phone-numbers` — to'plam (ADMIN, SUPERADMIN): qo'shish, holat va spam belgisi, o'chirish; har amal auditda
 *   (`entityType=PhoneNumber`).
 * - `/admin/settings/phone-numbers` — kunlik tekshiruv chegarasi (o'qish ADMIN, SUPERADMIN; o'zgartirish SUPERADMIN).
 * Yozuv saqlash muddati (BE-52) — `features/adminRecordings/api/adminRecordingsApi.ts`.
 */

const STATS_KEYS = ['calls', 'reached', 'answered', 'answerRate', 'averageDurationSeconds'] as const;

/** `GET /calls/report` — bo'sh parametrlar yuborilmaydi (backend `from`/`to` siz — oxirgi 7 kun). */
export async function getCallReport(query: CallReportQuery, signal?: AbortSignal): Promise<CallReport> {
  const params = Object.fromEntries(Object.entries(query).filter(([, value]) => value !== undefined && value !== ''));
  const { data } = await httpClient.get<unknown>('/calls/report', { params, signal });
  const report = readDto<CallReport>(data, ['from', 'to', 'groupBy', 'totals', 'rows']);
  readDto<CallStats>(report.totals, [...STATS_KEYS]);
  if (!Array.isArray(report.rows)) throw new Error('rows');
  report.rows.forEach((row) => readDto<CallReportRow>(row, ['key', 'label', ...STATS_KEYS]));
  return report;
}

/** `GET /admin/phone-numbers?replaced=` — `true` bo'lsa almashtirilgan (REPLACED) raqamlar ham. */
export async function getPhoneNumbers(replaced: boolean, signal?: AbortSignal): Promise<PhoneNumberList> {
  const { data } = await httpClient.get<unknown>('/admin/phone-numbers', { params: replaced ? { replaced: 'true' } : {}, signal });
  const list = readDto<PhoneNumberList>(data, ['items', 'usable', 'replacementEnabled']);
  if (!Array.isArray(list.items)) throw new Error('items');
  list.items.forEach((item) => readDto<PhoneNumber>(item, ['id', 'number', 'status', 'usable', 'spam', 'stats', 'lastCheck']));
  return list;
}

/** `POST /admin/phone-numbers {number, provider?}` — 400 (raqam +998XXXXXXXXX emas), 409 `PHONE_NUMBER_EXISTS`. */
export async function addPhoneNumber(input: AddPhoneNumberInput): Promise<PhoneNumber> {
  const { data } = await httpClient.post<unknown>('/admin/phone-numbers', input, { timeout: REQUEST_TIMEOUT.action });
  return readDto<PhoneNumber>(data, ['id', 'number', 'status']);
}

/**
 * `PATCH /admin/phone-numbers/{id} {status?, spam?, reason?}` — kamida bittasi (`status` yoki `spam`); `spam: false` —
 * belgi olinadi, javob foizi shu paytdan qaytadan. 404 — raqam yo'q, 409 `PHONE_NUMBER_REPLACED` / `PHONE_NUMBER_REPLACING`.
 */
export async function updatePhoneNumber({ id, ...input }: UpdatePhoneNumberInput & { id: string }): Promise<PhoneNumber> {
  const { data } = await httpClient.patch<unknown>(`/admin/phone-numbers/${encodeURIComponent(id)}`, input, { timeout: REQUEST_TIMEOUT.action });
  return readDto<PhoneNumber>(data, ['id', 'number', 'status']);
}

/** `DELETE /admin/phone-numbers/{id}` — to'plamdan olib tashlash (qo'ng'iroqlari hisobotda qoladi). */
export async function deletePhoneNumber(id: string): Promise<void> {
  await httpClient.delete<unknown>(`/admin/phone-numbers/${encodeURIComponent(id)}`, { timeout: REQUEST_TIMEOUT.action });
}

const SETTING_KEYS = ['minAnswerPercent', 'windowDays', 'minCalls', 'updatedBy', 'updatedAt'] as const;

/** `GET /admin/settings/phone-numbers` — javob foizi chegarasi, davr va eng kam qo'ng'iroq. */
export async function getPhoneNumberSetting(signal?: AbortSignal): Promise<PhoneNumberSetting> {
  const { data } = await httpClient.get<unknown>('/admin/settings/phone-numbers', { signal });
  return readDto<PhoneNumberSetting>(data, [...SETTING_KEYS]);
}

/** `PUT /admin/settings/phone-numbers` (faqat SUPERADMIN) — uchala qiymat butun son; keyingi kunlik tekshiruvdan. */
export async function updatePhoneNumberSetting(input: PhoneNumberSettingInput): Promise<PhoneNumberSetting> {
  const { data } = await httpClient.put<unknown>('/admin/settings/phone-numbers', input, { timeout: REQUEST_TIMEOUT.action });
  return readDto<PhoneNumberSetting>(data, [...SETTING_KEYS]);
}

function auditEntryOf(value: unknown): TelephonyAuditEntry | null {
  const row = asRecord(value);
  const id = readText(row, 'id');
  const action = readText(row, 'action');
  const at = readText(row, 'createdAt');
  if (!id || !action || !at || Number.isNaN(Date.parse(at))) return null;
  return {
    id,
    at,
    action,
    actorId: readText(row, 'actorId') || null,
    actorName: readText(row, 'actorName') || null,
    entityId: readText(row, 'entityId') || null,
    meta: asRecord(row.meta),
  };
}

async function auditPage(params: Record<string, string | number>, signal?: AbortSignal): Promise<TelephonyAuditEntry[]> {
  const { data } = await httpClient.get<unknown>('/admin/audit', { params: { ...params, page: 1, limit: 50 }, signal });
  const items = readItems(unwrapApiData(data), 'items');
  if (!items) throw new Error('items');
  return items.map(auditEntryOf).filter((entry): entry is TelephonyAuditEntry => entry !== null);
}

/**
 * Bo'lim tarixi: raqamlar va tekshiruv sozlamasi (`entityType=PhoneNumber` — admin amallari va kunlik tekshiruv) va yozuv
 * saqlash muddati (`entityType=Call&entityId=retention`, `call.recording.retention.update`). Yangisi tepada.
 */
export async function getTelephonyAudit(signal?: AbortSignal): Promise<TelephonyAuditEntry[]> {
  const [numbers, retention] = await Promise.all([
    auditPage({ entityType: 'PhoneNumber' }, signal),
    auditPage({ entityType: 'Call', entityId: 'retention' }, signal),
  ]);
  return [...numbers, ...retention].sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.id.localeCompare(a.id));
}
