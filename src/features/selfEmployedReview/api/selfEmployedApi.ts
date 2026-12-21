import { httpClient } from '../../../shared/api/httpClient';
import { readDto } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import type { RejectReason, SelfEmployedDetail, SelfEmployedPage, SelfEmployedQuery, SellerEntry } from '../model/selfEmployedTypes';

/**
 * JShShIR arizalari (`admin/finance/self-employed`, T01:471): ro'yxat va ariza — ADMIN, FINANCE, SUPERADMIN; to'liq
 * JShShIR, hujjat, tasdiq va rad — FINANCE, SUPERADMIN (ochish va qaror auditga yoziladi).
 */
export async function getSelfEmployedPage(query: SelfEmployedQuery, signal?: AbortSignal): Promise<SelfEmployedPage> {
  const { data } = await httpClient.get<unknown>('/admin/finance/self-employed', { params: { status: query.status, page: query.page, limit: query.limit }, signal });
  return readDto<SelfEmployedPage>(data, ['items', 'total', 'counts']);
}

export async function getSelfEmployed(id: string, signal?: AbortSignal): Promise<SelfEmployedDetail> {
  const { data } = await httpClient.get<unknown>(`/admin/finance/self-employed/${encodeURIComponent(id)}`, { signal });
  return readDto<SelfEmployedDetail>(data, ['id', 'affiliateId', 'status', 'available']);
}

/** To'liq JShShIR — soliq ro'yxatida tekshirish uchun; har ochish audit jurnaliga yoziladi. */
export async function revealPinfl(id: string): Promise<string> {
  const { data } = await httpClient.post<unknown>(`/admin/finance/self-employed/${encodeURIComponent(id)}/reveal`, undefined, { timeout: REQUEST_TIMEOUT.action });
  return readDto<{ pinfl: string }>(data, ['pinfl']).pinfl;
}

/** Ma'lumotnoma fayli (yopiq) — yangi oynada ochish uchun; ochish audit jurnaliga yoziladi. */
export async function getSelfEmployedDocument(id: string): Promise<Blob> {
  const { data } = await httpClient.get<Blob>(`/admin/finance/self-employed/${encodeURIComponent(id)}/document`, { responseType: 'blob', timeout: REQUEST_TIMEOUT.file });
  return data;
}

/** Tasdiq: 409 — ariza tekshiruvda emas, eskirgan yoki `NAME_CHANGED` (ism o'zgargan, ariza yangilandi). */
export async function approveSelfEmployed(id: string): Promise<SelfEmployedDetail> {
  const { data } = await httpClient.post<unknown>(`/admin/finance/self-employed/${encodeURIComponent(id)}/approve`, undefined, { timeout: REQUEST_TIMEOUT.action });
  return readDto<SelfEmployedDetail>(data, ['id', 'status']);
}

/** Rad: sabab majburiy (ro'yxatdan), izoh sotuvchiga ko'rinadi (500 belgigacha). */
export async function rejectSelfEmployed({ id, reason, comment }: { id: string; reason: RejectReason; comment: string }): Promise<SelfEmployedDetail> {
  const body = { reason, comment: comment.trim() || undefined };
  const { data } = await httpClient.post<unknown>(`/admin/finance/self-employed/${encodeURIComponent(id)}/reject`, body, { timeout: REQUEST_TIMEOUT.action });
  return readDto<SelfEmployedDetail>(data, ['id', 'status']);
}

const DIRECTORY_PAGES = 5;

/**
 * Sotuvchi ma'lumotnomasi: har sotuvchining oxirgi arizasi (ism, maqom, JShShIR oxirgi 4 raqami) — pul yechish
 * ro'yxatida ism va JShShIR holati uchun (taklif maydonlari kelmaganda). Ariza yubormagan sotuvchi bu yerda yo'q — u
 * «JShShIR yo'q». `maxPages` — 100 talik sahifalar chegarasi; soliq reestri (FE-43) hammasini o'qiydi (`Infinity`).
 */
export async function getSellerDirectory(signal?: AbortSignal, maxPages = DIRECTORY_PAGES): Promise<Map<string, SellerEntry>> {
  const map = new Map<string, SellerEntry>();
  for (let page = 1; page <= maxPages; page += 1) {
    const result = await getSelfEmployedPage({ page, limit: 100 }, signal);
    for (const item of result.items) {
      if (!map.has(String(item.affiliateId))) {
        map.set(String(item.affiliateId), { applicationId: String(item.id), fullName: item.fullName, status: item.status, pinflLast4: item.pinflLast4, submittedAt: item.submittedAt });
      }
    }
    if (page * 100 >= result.total || !result.items.length) break;
  }
  return map;
}
