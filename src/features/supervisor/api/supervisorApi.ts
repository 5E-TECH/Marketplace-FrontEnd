import axios from 'axios';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { httpClient } from '../../../shared/api/httpClient';
import { withOptionalParams } from '../../../shared/api/optionalParams';
import { readDto, readDtoList } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { readItems } from '../../../shared/api/responseFields';
import { shortOptionalName } from '../../../shared/lib/personName';
import { getAdminLeads } from '../../adminLeads/api/adminLeadsApi';
import type { AdminLeadListItem } from '../../adminLeads/model/adminLeadTypes';
import { getOperatorsLive } from '../../staff/api/operatorsApi';
import type {
  CallRecord,
  CallsPage,
  CallsQuery,
  DisputeKind,
  LeadTransfer,
  QueueLead,
  QueueLeadsResult,
  QueueOperator,
  RedList,
  WorkState,
} from '../model/supervisorTypes';

/**
 * Nazoratchi paneli API si (FE-11). Backend: `queue-summary`, `red-list`, `admin/leads`, `calls`, `recording-link`.
 * Taklif endpoint va maydonlar — docs/api-taklif/fe-11-nazoratchi.md; backendda yo'q bo'lsa (404, 400) ekran
 * backend biladigan ma'lumot bilan ishlayveradi.
 */

/** Operatorlar jonli holati (`queue-summary`): nomi qisqa ko'rinishda («Dilnoza R.»). */
export async function getQueueOperators(signal?: AbortSignal): Promise<QueueOperator[]> {
  const live = await getOperatorsLive(signal);
  return live.map((item) => ({ ...item, name: shortOptionalName(item.name) || `#${item.operatorId}` }));
}

/** Qizil ro'yxat (BE-35): navbat hajmi (`queueSize` — menyu va yuqori qator soni) va kechikkan lidlar. */
export async function getRedList(signal?: AbortSignal): Promise<RedList> {
  const { data } = await httpClient.get<unknown>('/supervisor/red-list', { signal });
  const value = readDto<RedList>(data, ['queueSize', 'items']);
  return { ...value, items: value.items.map((item) => ({ ...item, operatorName: shortOptionalName(item.operatorName) })) };
}

/**
 * Bugun (Toshkent) boshqa operatorga o'tkazilgan lidlar (BE-35 `GET /supervisor/transfers?date=`), yangisi tepada.
 * Ismlar — taklif maydonlari (`fromOperatorName`, `toOperatorName`, `actorName`), qisqa ko'rinishda («Lola A.»).
 */
export async function getTransfers(date: string, signal?: AbortSignal): Promise<LeadTransfer[]> {
  const { data } = await httpClient.get<unknown>('/supervisor/transfers', { params: { date }, signal });
  const value = unwrapApiData(data);
  return readDtoList<LeadTransfer>(readItems(value, 'items') ?? value, ['leadId', 'at']).map((item) => ({
    ...item,
    fromOperatorName: shortOptionalName(item.fromOperatorName),
    toOperatorName: shortOptionalName(item.toOperatorName),
    actorName: shortOptionalName(item.actorName),
  }));
}

// ── Navbat ro'yxati ─────────────────────────────────────────────────────────────

/** `/admin/leads` bir sahifada ko'pi bilan 100 ta; zaxira yo'lida shuncha sahifagacha o'qiladi. */
const FALLBACK_PAGES = 5;
/** Taklif endpointi yo'q (404) — shuncha vaqt qayta so'ralmaydi (backend qo'shsa keyin o'zi ulanadi). */
const MISSING_RECHECK_MS = 10 * 60_000;
let queueMissingAt = 0;

/** Testlar uchun: taklif endpointi haqidagi xotirani tozalaydi. */
export function resetSupervisorApiMemory(): void {
  queueMissingAt = 0;
}

function queueLeadFrom(row: AdminLeadListItem): QueueLead {
  return {
    id: row.id,
    createdAt: row.createdAt,
    status: row.status,
    customerName: row.customerName,
    regionName: row.regionName ?? null,
    productId: row.productId ?? null,
    productName: row.productName,
    attemptsCount: row.attemptsCount ?? 0,
    operatorId: row.operatorId ?? null,
    operatorName: row.operatorName,
    callbackAt: row.callbackAt ?? null,
    queuePosition: row.queuePosition ?? null,
    statusAt: row.statusAt ?? null,
  };
}

/** Zaxira: «Ishda» lidlari (Yangi, Bronda, Qayta qo'ng'iroq) `GET /admin/leads?tab=ACTIVE` dan. */
async function queueLeadsFromAdminList(signal?: AbortSignal): Promise<QueueLead[]> {
  const items: QueueLead[] = [];
  for (let page = 1; page <= FALLBACK_PAGES; page += 1) {
    const result = await getAdminLeads({ tab: 'ACTIVE', page, limit: 100 }, signal);
    items.push(...result.items.filter((row) => !row.inReview).map(queueLeadFrom));
    if (page >= result.totalPages) break;
  }
  return items;
}

/**
 * Navbat, bronlar va rejalashtirilgan qo'ng'iroqlar. Taklif `GET /supervisor/queue` — bitta so'rovda oxirgi urinish va
 * bron muddati bilan; yo'q bo'lsa (404) — `/admin/leads` dan yig'iladi.
 */
export async function getQueueLeads(signal?: AbortSignal): Promise<QueueLeadsResult> {
  if (!queueMissingAt || Date.now() - queueMissingAt > MISSING_RECHECK_MS) {
    try {
      const { data } = await httpClient.get<unknown>('/supervisor/queue', { signal });
      const items = (readItems(unwrapApiData(data), 'items') ?? []) as QueueLead[];
      queueMissingAt = 0;
      return { items: items.map((item) => ({ ...item, operatorName: shortOptionalName(item.operatorName) })), fallback: false };
    } catch (error) {
      if (!axios.isAxiosError(error) || error.response?.status !== 404) throw error;
      queueMissingAt = Date.now();
    }
  }
  return { items: await queueLeadsFromAdminList(signal), fallback: true };
}

// ── Qo'ng'iroq yozuvlari ───────────────────────────────────────────────────────

/** Taklif so'rov parametrlari: nizoli, natija, qidiruv. */
const CALL_OPTIONAL = ['disputed', 'result', 'search'] as const;

/**
 * Qo'ng'iroqlar (BE-41 `GET /calls`, yangisi tepada). Backend filtrlari: operator, davr, lid (`leadId`) va «Yozuvsiz»
 * (`recording=MISSING`). «Nizoli», natija va ism bo'yicha qidiruv — taklif: backend parametrni rad etsa (400), ro'yxat
 * bo'sh qaytadi va `dropped` da qaysi filtr serverda yo'qligi aytiladi — filtrsiz ro'yxatni filtrlangandek ko'rsatib
 * bo'lmaydi (real backend be908a7: uchalasi ham 400 «property … should not exist»).
 */
export async function getCalls(query: CallsQuery, signal?: AbortSignal): Promise<CallsPage> {
  const params = {
    from: query.from,
    to: query.to,
    operatorId: query.operatorId,
    leadId: query.leadId,
    recording: query.tab === 'missing' ? 'MISSING' : undefined,
    disputed: query.tab === 'disputed' ? 'true' : undefined,
    result: query.result,
    search: query.search?.trim() || undefined,
    page: query.page,
    limit: query.limit,
  };
  const { data, dropped } = await withOptionalParams(
    async (sent) => readDto<CallsPage & { disputedCount?: number | null }>(
      (await httpClient.get<unknown>('/calls', { params: sent, signal })).data,
      ['items', 'total'],
    ),
    params,
    CALL_OPTIONAL,
  );
  const filterOff = dropped.length > 0;
  const items = filterOff ? [] : data.items.map((item) => ({ ...item, operatorName: shortOptionalName(item.operatorName) }));
  return {
    items,
    total: filterOff ? 0 : data.total,
    page: data.page ?? query.page,
    limit: data.limit ?? query.limit,
    missingRecordings: data.missingRecordings ?? 0,
    disputed: typeof data.disputedCount === 'number' ? data.disputedCount : null,
    dropped,
  };
}

/** Taklif: yozuvni «Nizoli» deb belgilash — tur va izoh majburiy, yozuv 1 yil saqlanadi; audit `call.recording.dispute`. */
export async function disputeCall({ callId, kind, reason }: { callId: string; kind: DisputeKind; reason: string }): Promise<CallRecord> {
  const { data } = await httpClient.post<unknown>(`/calls/${encodeURIComponent(callId)}/dispute`, { kind, reason }, { timeout: REQUEST_TIMEOUT.action });
  return readDto<CallRecord>(data, ['id']);
}

/**
 * TEL-7: yuklab olish havolasi (`mode: DOWNLOAD`) — faqat admin; nazoratchiga 403 va urinish auditda
 * (`call.recording.denied`). Nazoratchi yuklab olish havolasini ochsa shu so'rov yuboriladi — fayl yuklanmaydi.
 */
export async function requestCallDownload(callId: string, signal?: AbortSignal): Promise<{ at: number; status: number }> {
  try {
    await httpClient.post<unknown>(`/calls/${encodeURIComponent(callId)}/recording-link`, { mode: 'DOWNLOAD' }, { signal, timeout: REQUEST_TIMEOUT.action });
    return { at: Date.now(), status: 200 };
  } catch (error) {
    if (axios.isAxiosError(error) && error.response) return { at: Date.now(), status: error.response.status };
    throw error;
  }
}

/**
 * Taklif ([savol] 62): nazoratchi operatorni tanaffus yoki oflayn qiladi (sabab majburiy). Onlayn qilish — faqat
 * operatorning o'zi. Suhbatdagi operatorga — 409 `OPERATOR_IN_CALL`.
 */
export async function setOperatorState({ operatorId, state, reason }: { operatorId: string; state: Exclude<WorkState, 'ONLINE'>; reason: string }): Promise<void> {
  await httpClient.post(`/supervisor/operators/${encodeURIComponent(operatorId)}/state`, { state, reason }, { timeout: REQUEST_TIMEOUT.action });
}
