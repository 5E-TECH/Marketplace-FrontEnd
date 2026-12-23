import { httpClient } from '../../../shared/api/httpClient';
import { readDto } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { shortOptionalName } from '../../../shared/lib/personName';
import { isRouteMissing } from '../../leadDistribution/api/distributionApi';
import { lastFourMasked } from '../../operator/lib/remoteWork';
import type { CallRecord } from '../../supervisor/model/supervisorTypes';
import type { LiveCall, LiveCallsResponse, LiveCallsView, MonitorMode, MonitorSession } from '../model/liveCallTypes';

/**
 * Jonli qo'ng'iroqlar API si (FE-67). Taklif — docs/api-taklif/fe-67-jonli-qongiroqlar.md, `contract/pending-endpoints.json`.
 * `GET /supervisor/live-calls` serverda bo'lmasa (NestJS 404 «Cannot GET …») — ro'yxat haqiqiy qo'ng'iroqlar hisobotidan
 * (`GET /calls?recording=LIVE`: javob berilgan va tugamagan qo'ng'iroqlar, BE-15) olinadi, tinglash amallari o'chiq.
 * Biznes 404 (masalan, «Qo‘ng‘iroq topilmadi») — oddiy xato.
 */

/** Taklif endpointi yo'q (404) — shuncha vaqt qayta so'ralmaydi (backend qo'shsa keyin o'zi ulanadi). */
const MISSING_RECHECK_MS = 10 * 60_000;
/** Zaxira ro'yxat: bir so'rovda ko'pi bilan (backend `limit` chegarasi). */
const CALLS_LIMIT = 100;
let missingAt = 0;

/** Testlar uchun: taklif endpointi haqidagi xotirani tozalaydi. */
export function resetLiveCallsApiMemory(): void {
  missingAt = 0;
}

const SESSION_KEYS = ['id', 'callId', 'mode', 'state'] as const;

/** Ismlar qisqa («Shohruh M.»); mijoz raqami server qanday bersa ham faqat oxirgi 4 raqam bilan. */
function liveCallOf(item: LiveCall): LiveCall {
  return {
    ...item,
    operatorName: shortOptionalName(item.operatorName) || `#${item.operatorId}`,
    customerPhoneMasked: item.customerPhoneMasked ? lastFourMasked(item.customerPhoneMasked) : null,
    productName: item.productName ?? null,
    monitor: item.monitor ? { ...item.monitor, supervisorName: shortOptionalName(item.monitor.supervisorName) } : null,
  };
}

/** Qo'ng'iroqlar hisobotining qatori (BE-15 `LeadCallDto`) — jonli ro'yxat qatori: kuzatuv va raqamsiz. */
function liveCallFromReport(call: CallRecord): LiveCall {
  return {
    id: call.id,
    leadId: call.leadId,
    operatorId: call.operatorId,
    operatorName: shortOptionalName(call.operatorName) || `#${call.operatorId}`,
    customerName: call.customerName,
    customerPhoneMasked: null,
    productName: call.productName ?? null,
    channel: call.channel,
    status: 'CONNECTED',
    requestedAt: call.requestedAt,
    answeredAt: call.answeredAt,
    monitor: null,
  };
}

async function liveFromReport(signal?: AbortSignal): Promise<LiveCallsView> {
  const { data } = await httpClient.get<unknown>('/calls', { params: { recording: 'LIVE', limit: CALLS_LIMIT }, signal });
  const page = readDto<{ items: CallRecord[]; total: number }>(data, ['items', 'total']);
  // `recording=LIVE` — javob berilgan, tugamagan, tugatish so'ralmagan (bir kundan yangi) qo'ng'iroq.
  const items = page.items.filter((call) => call.status === 'CONNECTED' && call.recording === 'LIVE').map(liveCallFromReport);
  return { source: 'calls', items, monitor: null, session: null };
}

/** Faol qo'ng'iroqlar, kuzatuv holati, nazoratchining telefoni va o'z seansi. */
export async function getLiveCalls(signal?: AbortSignal): Promise<LiveCallsView> {
  if (!missingAt || Date.now() - missingAt > MISSING_RECHECK_MS) {
    try {
      const { data } = await httpClient.get<unknown>('/supervisor/live-calls', { signal });
      const value = readDto<LiveCallsResponse>(data, ['items', 'monitor', 'session']);
      missingAt = 0;
      return { source: 'server', items: value.items.map(liveCallOf), monitor: value.monitor, session: value.session };
    } catch (error) {
      if (!isRouteMissing(error)) throw error;
      missingAt = Date.now();
    }
  }
  return liveFromReport(signal);
}

/** Tinglashni boshlash: tizim nazoratchi telefoniga qo'ng'iroq qiladi (seans `CONNECTING`), go'shak olingach — `ACTIVE`. */
export async function startMonitor({ callId, mode }: { callId: string; mode: MonitorMode }): Promise<MonitorSession> {
  const { data } = await httpClient.post<unknown>(`/supervisor/live-calls/${encodeURIComponent(callId)}/monitor`, { mode }, { timeout: REQUEST_TIMEOUT.action });
  return readDto<MonitorSession>(data, [...SESSION_KEYS]);
}

/** Rejimni almashtirish (tinglash ↔ shivirlash ↔ qo'shilish) — ulanish uzilmaydi. */
export async function changeMonitor({ callId, mode }: { callId: string; mode: MonitorMode }): Promise<MonitorSession> {
  const { data } = await httpClient.patch<unknown>(`/supervisor/live-calls/${encodeURIComponent(callId)}/monitor`, { mode }, { timeout: REQUEST_TIMEOUT.action });
  return readDto<MonitorSession>(data, [...SESSION_KEYS]);
}

/** To'xtatish: nazoratchi suhbatdan chiqadi, operator va mijoz suhbati davom etadi. */
export async function stopMonitor({ callId }: { callId: string }): Promise<MonitorSession> {
  const { data } = await httpClient.delete<unknown>(`/supervisor/live-calls/${encodeURIComponent(callId)}/monitor`, { timeout: REQUEST_TIMEOUT.action });
  return readDto<MonitorSession>(data, [...SESSION_KEYS]);
}
