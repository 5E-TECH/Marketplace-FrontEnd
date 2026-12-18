import { downloadFile, apiPath } from '../../../shared/api/download';
import { httpClient } from '../../../shared/api/httpClient';
import { withOptionalBody } from '../../../shared/api/optionalParams';
import { readDto } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { asRecord, readItems, readText } from '../../../shared/api/responseFields';
import type { CallRecord } from '../../supervisor/model/supervisorTypes';

/**
 * Admin «Qo‘ng‘iroq yozuvlari» (admin-yozuvlar): yozuvni yuklab olish (TEL-7 — faqat admin, audit), nizoni yopish
 * [taklif] va yozuv tarixi (`/admin/audit`, `entityType=Call`). Ro'yxat, tinglash va nizo belgisi — FE-11 API si.
 */

/** Yozuv tarixidagi bitta yozuv (audit jurnalidan). */
export interface CallAuditEntry {
  id: string;
  at: string;
  /** `call.recording.listen|play|download|denied|dispute|dispute.close` va boshqalar. */
  action: string;
  actorId: string | null;
  /** Tizim amalida — null. */
  actorName: string | null;
  /** `meta.role` — backend tinglash/yuklab olish auditiga yozadi (calls.controller). */
  role: string | null;
  /** Yuklab olish sababi (taklif — `meta.reason`). */
  reason: string | null;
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
 * Taklif: nizoni yopish (`POST /calls/{id}/dispute/close` {resolution}) — belgi olib tashlanadi, saqlash muddati
 * odatdagi 90 kunga qaytadi; audit `call.recording.dispute.close`. Faqat admin.
 */
export async function closeCallDispute({ callId, resolution }: { callId: string; resolution: string }): Promise<CallRecord> {
  const { data } = await httpClient.post<unknown>(`/calls/${encodeURIComponent(callId)}/dispute/close`, { resolution }, { timeout: REQUEST_TIMEOUT.action });
  return readDto<CallRecord>(data, ['id']);
}
