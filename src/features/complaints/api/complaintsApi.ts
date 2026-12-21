import { httpClient } from '../../../shared/api/httpClient';
import { readDto } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import type { CloseComplaintBody, Complaint, ComplaintPage, ComplaintQuery, CreateComplaintBody } from '../model/complaintTypes';

/**
 * Mijoz shikoyatlari (BE-67, `AdminComplaintsController`): yozish — operator, nazoratchi, admin; ro'yxat, ko'rish,
 * «Ko'rilmoqda» va yopish — faqat admin va superadmin.
 */

const COMPLAINT_KEYS = ['id', 'status', 'source', 'text', 'leadId', 'customerPhone', 'affiliateId', 'measures', 'createdAt'] as const satisfies readonly (keyof Complaint)[];

/** Yozish: 201; 409 COMPLAINT_NO_AFFILIATE (sotuvchisiz lid), 404 (lid/buyurtma yo'q), 400 (matn, kreativ). */
export async function createComplaint(body: CreateComplaintBody): Promise<Complaint> {
  const { data } = await httpClient.post<unknown>('/admin/complaints', body, { timeout: REQUEST_TIMEOUT.action });
  return readDto<Complaint>(data, COMPLAINT_KEYS);
}

/** Ro'yxat: yangi birinchi; `status`, `affiliateId`, `from`/`to` (Toshkent kuni), `limit` ≤ 100. */
export async function getComplaints(query: ComplaintQuery, signal?: AbortSignal): Promise<ComplaintPage> {
  const params = { page: query.page ?? 1, limit: query.limit ?? 20, status: query.status, affiliateId: query.affiliateId, from: query.from, to: query.to };
  const { data } = await httpClient.get<unknown>('/admin/complaints', { params, signal });
  return readDto<ComplaintPage>(data, ['items', 'total', 'page', 'limit', 'totalPages']);
}

export async function getComplaint(id: string, signal?: AbortSignal): Promise<Complaint> {
  const { data } = await httpClient.get<unknown>(`/admin/complaints/${encodeURIComponent(id)}`, { signal });
  return readDto<Complaint>(data, COMPLAINT_KEYS);
}

/** «Ko'rilmoqda»: faqat yangi shikoyat; boshqa admin olgan yoki yopilgan — 409 COMPLAINT_STATUS_CONFLICT. */
export async function reviewComplaint(id: string): Promise<Complaint> {
  const { data } = await httpClient.post<unknown>(`/admin/complaints/${encodeURIComponent(id)}/review`, undefined, { timeout: REQUEST_TIMEOUT.action });
  return readDto<Complaint>(data, COMPLAINT_KEYS);
}

/**
 * Yopish: izoh majburiy (400, hech narsa o'zgarmaydi), choralar; 409 — allaqachon yopilgan; 400
 * COMPLAINT_MEASURE_NOT_APPLICABLE — kreativsiz shikoyatda «Kreativni o'chirish»; 502 — kreativ o'chmadi (shikoyat
 * ochiq) yoki shikoyat yopildi, lekin akkaunt bloklanmadi.
 */
export async function closeComplaint({ id, body }: { id: string; body: CloseComplaintBody }): Promise<Complaint> {
  const { data } = await httpClient.post<unknown>(`/admin/complaints/${encodeURIComponent(id)}/close`, body, { timeout: REQUEST_TIMEOUT.action });
  return readDto<Complaint>(data, COMPLAINT_KEYS);
}

/** Lid / buyurtma kartasi: sotuvchi bo'yicha ko'pi bilan shuncha sahifa (100 tadan) ko'riladi. */
export const RELATED_PAGES = 5;

export interface ComplaintScan {
  items: Complaint[];
  /** Hammasi ko'rilmadi (sotuvchida 500 dan ko'p shikoyat) — kartada «ro'yxatda qarang» izohi. */
  partial: boolean;
}

/**
 * Lid yoki buyurtma shikoyatlari: backend `leadId`/`orderId` filtrini bermaydi (taklif) — sotuvchining shikoyatlari
 * (sotuvchi noma'lum bo'lsa — eng yangilari) sahifalab olinadi va chaqiruvchi o'zi ajratadi.
 */
export async function scanComplaints(affiliateId: string | null, signal?: AbortSignal): Promise<ComplaintScan> {
  const items: Complaint[] = [];
  for (let page = 1; page <= RELATED_PAGES; page += 1) {
    const result = await getComplaints({ affiliateId: affiliateId ?? undefined, page, limit: 100 }, signal);
    items.push(...result.items);
    if (page >= result.totalPages) return { items, partial: false };
  }
  return { items, partial: true };
}
