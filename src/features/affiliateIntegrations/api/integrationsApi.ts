import { unwrapApiData } from '../../../shared/api/apiResponse';
import { httpClient } from '../../../shared/api/httpClient';
import { withOptionalParams } from '../../../shared/api/optionalParams';
import { asRecord, readItems, type UnknownRecord } from '../../../shared/api/responseFields';
import { periodRange } from '../lib/integrations';
import type {
  ApiKey,
  CreatedApiKey,
  DeliveryAttempt,
  DeliveryDetail,
  JournalEvent,
  JournalKind,
  JournalPage,
  JournalQuery,
  JournalRow,
  JournalSummary,
  PostbackTestResult,
} from '../model/integrationTypes';

const POSTBACKS = '/affiliate/postbacks';
const CAPI_DELIVERIES = '/affiliate/capi-deliveries';
const API_KEYS = '/affiliate/api-keys';

const FORMAT_ERROR = 'Server javobi kutilgan formatda emas';
const EVENTS: readonly JournalEvent[] = ['lead', 'confirmed', 'rejected', 'delivered', 'test', 'LEAD', 'PURCHASE'];
const STATUSES: readonly JournalRow['status'][] = ['PENDING', 'SENT', 'FAILED'];

const text = (value: unknown): string | null => (typeof value === 'string' || typeof value === 'number' ? String(value) : null);
const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/** Jurnal qatori (postback — `AffiliatePostbackDto`, CAPI — `AffiliateCapiDeliveryDto`); majburiy maydon bo'lmasa — xato. */
export function parseJournalRow(kind: JournalKind, value: unknown): JournalRow {
  const record = asRecord(value);
  const id = text(record.id);
  const event = record.event as JournalEvent;
  const status = record.status as JournalRow['status'];
  const createdAt = text(record.createdAt);
  if (!id || !createdAt || !EVENTS.includes(event) || !STATUSES.includes(status)) throw new Error(FORMAT_ERROR);
  return {
    kind,
    id,
    leadId: text(record.leadId),
    streamCode: text(record.streamCode) ?? '',
    event,
    status,
    attempts: num(record.attempts) ?? 0,
    responseCode: num(record.responseCode),
    deliveredAt: text(record.deliveredAt),
    nextAttemptAt: text(record.nextAttemptAt),
    createdAt,
    lastError: text(record.lastError),
    value: num(record.value),
  };
}

function parseSummary(value: unknown): JournalSummary | null {
  const record = asRecord(value);
  const sent = num(record.SENT);
  const failed = num(record.FAILED);
  const pending = num(record.PENDING);
  return sent === null || failed === null || pending === null ? null : { SENT: sent, FAILED: failed, PENDING: pending };
}

function parseJournalPage(kind: JournalKind, value: unknown, query: Pick<JournalQuery, 'page' | 'limit'>): Omit<JournalPage, 'dropped'> {
  const data = unwrapApiData(value);
  const items = readItems(data, 'items');
  if (!items) throw new Error(FORMAT_ERROR);
  const record = asRecord(data);
  const total = num(record.total) ?? items.length;
  const limit = num(record.limit) ?? query.limit;
  return {
    items: items.map((item) => parseJournalRow(kind, item)),
    total,
    page: num(record.page) ?? query.page,
    limit,
    totalPages: num(record.totalPages) ?? Math.max(1, Math.ceil(total / limit)),
    summary: parseSummary(record.summary),
  };
}

/** Backend biladigan parametrlar: `page`, `limit`, `streamId`. Qolgani — taklif (§5), backend rad etsa tashlanadi. */
const JOURNAL_OPTIONAL = ['event', 'status', 'from', 'to', 'leadId'] as const;

/**
 * Yuborilganlar jurnali (BE-14 `GET /affiliate/postbacks`, BE-31 `GET /affiliate/capi-deliveries`). Sotuvchi ID si
 * so'rovda yo'q — backend uni tokendan oladi va faqat o'z sahifalarining qatorlarini beradi (TC6).
 */
export async function getJournal(query: JournalQuery, signal?: AbortSignal): Promise<JournalPage> {
  const params = {
    page: query.page,
    limit: query.limit,
    streamId: query.streamId,
    event: query.event,
    status: query.status,
    ...periodRange(query.period),
    leadId: query.leadId,
  };
  const { data, dropped } = await withOptionalParams(
    async (sent) => {
      const response = query.kind === 'capi'
        ? await httpClient.get<unknown>(CAPI_DELIVERIES, { params: sent, signal })
        : await httpClient.get<unknown>(POSTBACKS, { params: sent, signal });
      return parseJournalPage(query.kind, response.data, query);
    },
    params,
    JOURNAL_OPTIONAL,
  );
  return { ...data, dropped };
}

function parseAttempt(value: unknown, index: number): DeliveryAttempt {
  const record = asRecord(value);
  const at = text(record.at);
  if (!at) throw new Error(FORMAT_ERROR);
  return { number: num(record.number) ?? index + 1, at, responseCode: num(record.responseCode), error: text(record.error) };
}

function parseHeaders(value: unknown): Record<string, string> {
  return Object.fromEntries(Object.entries(asRecord(value)).flatMap(([key, item]) => (typeof item === 'string' ? [[key, item]] : [])));
}

export function parseDeliveryDetail(value: unknown): DeliveryDetail {
  const record = asRecord(unwrapApiData(value));
  const attempts = readItems(record, 'attempts') ?? [];
  const request = record.request ? asRecord(record.request) : null;
  const response = record.response ? asRecord(record.response) : null;
  return {
    attempts: attempts.map(parseAttempt),
    request: request && text(request.url)
      ? { method: text(request.method) ?? 'GET', url: text(request.url) ?? '', headers: parseHeaders(request.headers), body: text(request.body) }
      : null,
    response: response ? { status: num(response.status), body: text(response.body) } : null,
  };
}

/** DIQQAT: taklif (§2) — `GET /affiliate/postbacks/{id}` va `/affiliate/capi-deliveries/{id}`; 404 — tafsilotsiz. */
export async function getDeliveryDetail(kind: JournalKind, id: string, signal?: AbortSignal): Promise<DeliveryDetail> {
  const response = kind === 'capi'
    ? await httpClient.get<unknown>(`/affiliate/capi-deliveries/${encodeURIComponent(id)}`, { signal })
    : await httpClient.get<unknown>(`/affiliate/postbacks/${encodeURIComponent(id)}`, { signal });
  return parseDeliveryDetail(response.data);
}

/** DIQQAT: taklif (§3) — «Qayta yuborish»: Xato qatori yangi 5 urinish bilan navbatga qaytadi. */
export async function retryPostback(id: string): Promise<JournalRow> {
  const { data } = await httpClient.post<unknown>(`/affiliate/postbacks/${encodeURIComponent(id)}/retry`);
  return parseJournalRow('postback', unwrapApiData(data));
}

/** DIQQAT: taklif (§1) — «Sinov postback»: «test» hodisasi lidsiz yuboriladi va jurnalga yoziladi. */
export async function testPostback(streamId: string): Promise<PostbackTestResult> {
  const { data } = await httpClient.post<unknown>(`/affiliate/streams/${encodeURIComponent(streamId)}/postback-test`);
  const record = asRecord(unwrapApiData(data));
  return { ...parseJournalRow('postback', record), url: text(record.url), responseBody: text(record.responseBody) };
}

function parseApiKey(value: unknown): ApiKey {
  const record: UnknownRecord = asRecord(value);
  const id = text(record.id);
  const prefix = text(record.prefix);
  const createdAt = text(record.createdAt);
  if (!id || prefix === null || !createdAt) throw new Error(FORMAT_ERROR);
  return {
    id,
    prefix,
    rateLimitPerMinute: num(record.rateLimitPerMinute) ?? 60,
    createdAt,
    lastUsedAt: text(record.lastUsedAt),
    revokedAt: text(record.revokedAt),
    name: text(record.name),
    last4: text(record.last4),
    throttledToday: num(record.throttledToday) ?? 0,
    lastThrottledAt: text(record.lastThrottledAt),
  };
}

/** Lid API kalitlari (BE-43 `GET /affiliate/api-keys`): yangisi tepada. */
export async function getApiKeys(signal?: AbortSignal): Promise<ApiKey[]> {
  const { data } = await httpClient.get<unknown>(API_KEYS, { signal });
  const items = readItems(unwrapApiData(data), 'items');
  if (!items) throw new Error(FORMAT_ERROR);
  return items.map(parseApiKey);
}

/**
 * Yangi kalit (BE-43 `POST /affiliate/api-keys`): to'liq kalit faqat shu javobda. Nom — taklif (§6): backendda so'rov
 * tanasi yo'q (DTO siz), shuning uchun `name` hozircha e'tiborsiz qoladi, kalit baribir yaratiladi.
 */
export async function createApiKey(name: string): Promise<CreatedApiKey> {
  const { data } = await httpClient.post<unknown>(API_KEYS, { name });
  const record = asRecord(unwrapApiData(data));
  const key = text(record.key);
  if (!key) throw new Error(FORMAT_ERROR);
  const parsed = parseApiKey(record);
  return { ...parsed, name: parsed.name ?? name, key };
}

/** Kalitni bekor qilish (BE-43 `DELETE /affiliate/api-keys/{id}`): darhol ishlamaydi, qatori «Bekor qilingan» bo'lib qoladi. */
export async function revokeApiKey(id: string): Promise<ApiKey> {
  const { data } = await httpClient.delete<unknown>(`/affiliate/api-keys/${encodeURIComponent(id)}`);
  return parseApiKey(unwrapApiData(data));
}
