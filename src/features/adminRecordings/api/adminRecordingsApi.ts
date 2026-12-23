import { downloadFile, apiPath } from '../../../shared/api/download';
import { httpClient } from '../../../shared/api/httpClient';
import { withOptionalBody } from '../../../shared/api/optionalParams';
import { readDto } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { asRecord, readItems, readText } from '../../../shared/api/responseFields';
import type { CallRetention, RecordingRetentionSetting } from '../../supervisor/model/supervisorTypes';

/**
 * Admin «Qo‘ng‘iroq yozuvlari» (admin-yozuvlar): yozuvni yuklab olish (TEL-7 — faqat admin, audit), nizo belgisini
 * qo'yish va olish, saqlash muddati sozlamasi (BE-52, TEL-6) va yozuv tarixi (`/admin/audit`, `entityType=Call`).
 * Ro'yxat va tinglash — FE-11 API si.
 */

/** Yozuv tarixidagi bitta yozuv (audit jurnalidan). */
export interface CallAuditEntry {
  id: string;
  at: string;
  /** `call.recording.listen|play|download|denied`, BE-52: `dispute.set|dispute.clear` (admin), `dispute|expired` (tizim). */
  action: string;
  actorId: string | null;
  /** Tizim amalida — null. */
  actorName: string | null;
  /** `meta.role` — backend tinglash/yuklab olish auditiga yozadi (calls.controller). */
  role: string | null;
  /**
   * `meta.reason`: yuklab olish sababi (taklif) yoki tizim nizosining manbai (`RETURN_REQUESTED`, `FRAUD` …,
   * `call.recording.dispute`).
   */
  reason: string | null;
  /** Nizo izohi (`call.recording.dispute.set` → `meta.note`). */
  note: string | null;
  /** `call.recording.play` da — havola turi (`LISTEN` / `DOWNLOAD`): yuklab olingan fayl ham `play` bilan yoziladi. */
  mode: string | null;
}

function entryOf(value: unknown): CallAuditEntry | null {
  const row = asRecord(value);
  const id = readText(row, 'id');
  const action = readText(row, 'action');
  const at = readText(row, 'createdAt');
  if (!id || !action || !at || Number.isNaN(Date.parse(at))) return null;
  const meta = asRecord(row.meta);
  return {
    id,
    at,
    action,
    actorId: readText(row, 'actorId') || null,
    actorName: readText(row, 'actorName') || null,
    role: readText(meta, 'role') || null,
    reason: readText(meta, 'reason') || null,
    note: readText(meta, 'note') || null,
    mode: readText(meta, 'mode') || null,
  };
}

/** Bitta qo'ng'iroqning audit yozuvlari (`GET /admin/audit?entityType=Call&entityId=`), yangisi tepada. */
export async function getCallAuditTrail(callId: string, signal?: AbortSignal): Promise<CallAuditEntry[]> {
  const { data } = await httpClient.get<unknown>('/admin/audit', { params: { entityType: 'Call', entityId: callId, page: 1, limit: 50 }, signal });
  const items = readItems(unwrapApiData(data), 'items');
  if (!items) throw new Error('Audit jurnali ro‘yxati noto‘g‘ri formatda');
  return items.map(entryOf).filter((entry): entry is CallAuditEntry => entry !== null);
}

/**
 * Yuklab olish (BE-15 `POST /calls/{id}/recording-link`, `mode: DOWNLOAD` — faqat admin/superadmin, audit
 * `call.recording.download`) → imzolangan havola → fayl. Sabab — taklif maydon (`reason`, auditga); backend hali
 * bilmasa 400 «property reason should not exist» → sababsiz qayta yuboriladi, fayl baribir yuklanadi.
 */
export async function downloadCallRecording({ callId, reason }: { callId: string; reason: string }): Promise<{ fileName: string; reasonSaved: boolean }> {
  const { data, dropped } = await withOptionalBody(
    async (body) => (await httpClient.post<unknown>(`/calls/${encodeURIComponent(callId)}/recording-link`, body, { timeout: REQUEST_TIMEOUT.action })).data,
    { mode: 'DOWNLOAD', reason },
    ['reason'],
  );
  const { url } = readDto<{ url: string }>(data, ['url']);
  const { fileName } = await downloadFile(apiPath(url), `qongiroq-${callId}.wav`);
  return { fileName, reasonSaved: !dropped.length };
}

/**
 * BE-52 `PUT /calls/{id}/dispute {note}` — qo'ng'iroqni nizoli deb belgilash (ADMIN, SUPERADMIN): yozuv belgilangan
 * paytdan 1 yil saqlanadi, o'z shifrlangan nusxasi olinadi; audit `call.recording.dispute.set`. Javob — yangi
 * `retention`. Allaqachon nizoli bo'lsa muddat faqat uzayadi, manba va izoh birinchisi qoladi. Xatolar: 400 (`note`
 * 3–300 belgi), 403 (boshqa rol), 404 (qo'ng'iroq yo'q).
 */
export async function setCallDispute({ callId, note }: { callId: string; note: string }): Promise<CallRetention> {
  const { data } = await httpClient.put<unknown>(`/calls/${encodeURIComponent(callId)}/dispute`, { note }, { timeout: REQUEST_TIMEOUT.action });
  return readDto<CallRetention>(data, ['keepUntil', 'dispute']);
}

/**
 * BE-52 `DELETE /calls/{id}/dispute` — nizo belgisini olish (ADMIN, SUPERADMIN): muddat yana oddiy (yozuv kelgan
 * kundan); audit `call.recording.dispute.clear`. Nizoli emas — 409 `CALL_DISPUTE_MISSING`.
 */
export async function clearCallDispute(callId: string): Promise<CallRetention> {
  const { data } = await httpClient.delete<unknown>(`/calls/${encodeURIComponent(callId)}/dispute`, { timeout: REQUEST_TIMEOUT.action });
  return readDto<CallRetention>(data, ['keepUntil', 'dispute']);
}

/** BE-52 `GET /calls/recording-retention` (ADMIN, SUPERADMIN): oddiy yozuv muddati (sukut 90 kun) va nizoli (365 kun). */
export async function getRecordingRetention(signal?: AbortSignal): Promise<RecordingRetentionSetting> {
  const { data } = await httpClient.get<unknown>('/calls/recording-retention', { signal });
  return readDto<RecordingRetentionSetting>(data, ['retentionDays', 'disputeKeepDays']);
}

/**
 * BE-52 `PUT /calls/recording-retention {retentionDays}` — faqat SUPERADMIN (ADMIN — 403): 1–3650 kun, yangi yozuvlarga
 * qo'llanadi, mavjudlarining muddati o'zgarmaydi; audit `call.recording.retention.update` (`entityType=Call`,
 * `entityId=retention`, meta `{before, after}`). Telefoniya sozlamalari (FE-68) shu yerdan o'zgartiradi.
 */
export async function updateRecordingRetention(retentionDays: number): Promise<RecordingRetentionSetting> {
  const { data } = await httpClient.put<unknown>('/calls/recording-retention', { retentionDays }, { timeout: REQUEST_TIMEOUT.action });
  return readDto<RecordingRetentionSetting>(data, ['retentionDays', 'disputeKeepDays']);
}
