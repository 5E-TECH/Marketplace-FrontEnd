import axios from 'axios';
import { saveBlob, withReadableErrorBody, fileNameFromDisposition } from '../../../shared/api/download';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { asRecord, readItems } from '../../../shared/api/responseFields';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import type { LegalDocument } from '../../sellerAuth/api/sellerAuthApi';
import { parseLegalEntityId } from '../lib/legalRules';
import {
  LEGAL_TYPES,
  type AcceptanceSource,
  type AcceptanceStatus,
  type LegalAcceptance,
  type LegalAcceptancePage,
  type LegalAcceptanceQuery,
  type LegalPublishEntry,
  type LegalType,
  type LegalVersionInfo,
  type PublishLegalInput,
} from '../model/legalTypes';

/**
 * Superadmin yangi versiyani e'lon qiladi — `PUT /admin/legal/documents/{type}` (faqat SUPERADMIN; ADMIN — 403).
 * Javob — joriy versiya: belgilangan vaqtli e'londa hali eskisi (yangisi shu vaqtda kuchga kiradi).
 */
export async function publishLegalDocument(type: LegalType, input: PublishLegalInput): Promise<LegalDocument> {
  const { data } = await httpClient.put<unknown>(`/admin/legal/documents/${encodeURIComponent(type)}`, input, { timeout: REQUEST_TIMEOUT.action });
  return readDto<LegalDocument>(data, ['type', 'version', 'summary', 'sections']);
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');
const textOrNull = (value: unknown) => (typeof value === 'string' && value ? value : null);
const isLegalType = (value: string): value is LegalType => (LEGAL_TYPES as readonly string[]).includes(value);

function parsePublishEntry(value: unknown): LegalPublishEntry | null {
  const row = asRecord(value);
  const target = parseLegalEntityId(text(row.entityId));
  if (!target || !isLegalType(target.type) || !text(row.createdAt)) return null;
  const meta = asRecord(row.meta);
  return {
    id: text(row.id),
    type: target.type,
    version: target.version,
    publishedAt: text(row.createdAt),
    actorId: textOrNull(row.actorId),
    actorName: textOrNull(row.actorName),
    effectiveAt: textOrNull(meta.effectiveAt),
    fromVersion: textOrNull(meta.fromVersion),
  };
}

/**
 * E'lonlar tarixi — audit jurnali (`GET /admin/audit`, ADMIN va SUPERADMIN; BE-27): `action=legal.document.publish`,
 * `entityType=LegalDocument`, eng yangisi birinchi, 100 tagacha (e'lon kamdan-kam).
 */
export async function getLegalPublishEntries(signal?: AbortSignal): Promise<LegalPublishEntry[]> {
  const { data } = await httpClient.get<unknown>('/admin/audit', {
    params: { action: 'legal.document.publish', entityType: 'LegalDocument', page: 1, limit: 100 },
    signal,
  });
  const items = readItems(unwrapApiData(data), 'items');
  if (!items) throw new Error('Audit jurnali ro‘yxati noto‘g‘ri formatda');
  return items.map(parsePublishEntry).filter((entry): entry is LegalPublishEntry => entry !== null);
}

/** Taklif endpointi yo'q (404, «Cannot GET») — ekran halol holatga o'tadi; boshqa xato — xato. */
const missing = (error: unknown) => axios.isAxiosError(error) && error.response?.status === 404;

/**
 * Taklif (fe-49 §1): `GET /admin/legal/documents/{type}/versions` — hamma versiyalar matni, kim e'lon qilgani va
 * qabul qilganlar soni bilan. 404 — `null` (versiyalar audit va joriy hujjatdan yig'iladi).
 */
export async function getLegalVersions(type: LegalType, signal?: AbortSignal): Promise<LegalVersionInfo[] | null> {
  try {
    const { data } = await httpClient.get<unknown>(`/admin/legal/documents/${encodeURIComponent(type)}/versions`, { signal });
    const items = readItems(unwrapApiData(data), 'items');
    if (!items) throw new Error('Versiyalar ro‘yxati noto‘g‘ri formatda');
    return items.map((value) => {
      const row = asRecord(value);
      const creator = asRecord(row.createdBy);
      return {
        version: text(row.version),
        effectiveAt: textOrNull(row.effectiveAt),
        createdAt: text(row.createdAt),
        createdBy: text(creator.id) ? { id: text(creator.id), name: text(creator.name) } : null,
        acceptedCount: typeof row.acceptedCount === 'number' ? row.acceptedCount : 0,
        summary: Array.isArray(row.summary) ? (row.summary as LegalVersionInfo['summary']) : [],
        sections: Array.isArray(row.sections) ? (row.sections as LegalVersionInfo['sections']) : [],
      };
    }).filter((row) => row.version);
  } catch (error) {
    if (missing(error)) return null;
    throw error;
  }
}

const STATUSES: readonly AcceptanceStatus[] = ['CURRENT', 'REACCEPT', 'BLOCKED'];

function parseAcceptance(value: unknown): LegalAcceptance {
  const row = asRecord(value);
  const previous = asRecord(row.previous);
  const status = text(row.status);
  return {
    userId: text(row.userId),
    name: text(row.name),
    role: row.role === 'WHOLESALER' ? 'WHOLESALER' : 'AFFILIATE',
    version: text(row.version),
    acceptedAt: text(row.acceptedAt),
    source: (row.source === 'REGISTRATION' ? 'REGISTRATION' : 'CABINET') satisfies AcceptanceSource,
    status: (STATUSES as readonly string[]).includes(status) ? (status as AcceptanceStatus) : 'CURRENT',
    previous: text(previous.version) ? { version: text(previous.version), acceptedAt: text(previous.acceptedAt) } : null,
  };
}

/**
 * Taklif (fe-49 §2): qabul jurnali — har foydalanuvchining shu turdagi so'nggi qabuli, holati (joriy / qayta qabul
 * kerak / bloklangan) va sonlar. 404 — `null` (jurnal bo'limi «hozircha ko‘rinmaydi»).
 */
export async function getLegalAcceptances(type: LegalType, query: LegalAcceptanceQuery, signal?: AbortSignal): Promise<LegalAcceptancePage | null> {
  try {
    const { data } = await httpClient.get<unknown>(`/admin/legal/documents/${encodeURIComponent(type)}/acceptances`, {
      params: { page: query.page, limit: query.limit, ...(query.status ? { status: query.status } : {}), ...(query.q ? { q: query.q } : {}) },
      signal,
    });
    const record = asRecord(unwrapApiData(data));
    const items = readItems(record, 'items');
    if (!items) throw new Error('Qabul jurnali noto‘g‘ri formatda');
    const counts = asRecord(record.counts);
    const last = asRecord(record.last);
    const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
    return {
      items: items.map(parseAcceptance),
      total: number(record.total),
      page: number(record.page) || query.page,
      limit: number(record.limit) || query.limit,
      totalPages: number(record.totalPages),
      counts: { all: number(counts.all), current: number(counts.current), reaccept: number(counts.reaccept), blocked: number(counts.blocked) },
      last: text(last.name) ? { name: text(last.name), acceptedAt: text(last.acceptedAt) } : null,
    };
  } catch (error) {
    if (missing(error)) return null;
    throw error;
  }
}

/** Taklif (fe-49 §2): jurnal CSV — server yig'adi (filtr bilan). */
export async function downloadLegalAcceptancesCsv(type: LegalType, status?: AcceptanceStatus): Promise<void> {
  try {
    const response = await httpClient.get<Blob>(`/admin/legal/documents/${encodeURIComponent(type)}/acceptances/export`, {
      params: status ? { status } : undefined,
      responseType: 'blob',
      timeout: REQUEST_TIMEOUT.file,
    });
    saveBlob(response.data, fileNameFromDisposition(response.headers['content-disposition'], `qabul-jurnali-${type}.csv`));
  } catch (error) {
    throw await withReadableErrorBody(error);
  }
}
