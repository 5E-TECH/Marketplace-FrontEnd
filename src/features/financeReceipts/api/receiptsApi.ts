import axios from 'axios';
import { fileNameFromDisposition, saveBlob, withReadableErrorBody } from '../../../shared/api/download';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto, readDtoPage } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import type { Available, FiscalReceipt, ReceiptFilters, ReceiptPage, ReceiptSummary } from '../model/receiptTypes';

/**
 * Fiskal cheklar (FE-44) — taklif endpointlari (docs/api-taklif/fe-44-moliya-bonus-cheklar.md §4–§6), faqat GET:
 * moliya chekni o'zgartirmaydi (qabul mezoni 4). Backend b0e9ab7 da ham yo'q: 404 → `available: false` — sahifa
 * «server hali bermaydi» holatida, soxta chek chizilmaydi. 403 — ruxsat yo'q (xato holati), «hali bermaydi» emas.
 */

const unavailableStatus = (error: unknown): number | null => {
  if (!axios.isAxiosError(error)) return null;
  return error.response?.status === 404 ? 404 : null;
};

const ITEM_KEYS: readonly (keyof FiscalReceipt)[] = ['id', 'orderId', 'orderNumber', 'status', 'deliveredAt', 'items', 'orderAmount', 'receiptAmount'];

const params = (filters: ReceiptFilters, page: number, limit: number) => ({
  date: filters.date ?? undefined,
  status: filters.status ?? undefined,
  issuer: filters.issuer ?? undefined,
  search: filters.search.trim() || undefined,
  page,
  limit,
});

/** `GET /admin/finance/receipts?date&status&issuer&search&page&limit` — sahifali ro'yxat va tab sonlari (§4). */
export async function getReceipts(filters: ReceiptFilters, page: number, limit: number, signal?: AbortSignal): Promise<Available<ReceiptPage>> {
  try {
    const { data } = await httpClient.get<unknown>('/admin/finance/receipts', { params: params(filters, page, limit), signal });
    return { available: true, data: readDtoPage<ReceiptPage>(data, ['items', 'total', 'page', 'limit', 'counts'], ITEM_KEYS) };
  } catch (error) {
    const status = unavailableStatus(error);
    if (status) return { available: false, status };
    throw error;
  }
}

/** `GET /admin/finance/receipts/summary?date=` — sarlavha soni va diqqat talab qiladigan cheklar (§5). */
export async function getReceiptSummary(date: string | null, signal?: AbortSignal): Promise<Available<ReceiptSummary>> {
  try {
    const { data } = await httpClient.get<unknown>('/admin/finance/receipts/summary', { params: { date: date ?? undefined }, signal });
    return { available: true, data: readDto<ReceiptSummary>(data, ['total', 'issued', 'problems', 'deliveredOrders', 'ordersAmount', 'attention']) };
  } catch (error) {
    const status = unavailableStatus(error);
    if (status) return { available: false, status };
    throw error;
  }
}

/** Eksport uchun shu filtrdagi hamma cheklar (100 tadan, ko'pi bilan 1 000). */
export async function getAllReceipts(filters: ReceiptFilters): Promise<FiscalReceipt[]> {
  const items: FiscalReceipt[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const result = await getReceipts(filters, page, 100);
    if (!result.available) break;
    items.push(...result.data.items);
    if (items.length >= result.data.total || !result.data.items.length) break;
  }
  return items;
}

export type PdfResult = { saved: true; fileName: string } | { saved: false; status: number };

/** «Eksport — PDF» (§6): `GET /admin/finance/receipts/export?date&status&issuer&search&format=pdf`. */
export async function downloadReceiptsPdf(filters: ReceiptFilters): Promise<PdfResult> {
  try {
    const response = await httpClient.get<Blob>('/admin/finance/receipts/export', {
      params: { ...params(filters, 1, 100), page: undefined, limit: undefined, format: 'pdf' },
      responseType: 'blob',
      timeout: REQUEST_TIMEOUT.file,
    });
    if (!(response.data instanceof Blob) || response.data.size === 0) throw new Error('Fayl bo‘sh qaytdi');
    const fileName = fileNameFromDisposition(response.headers['content-disposition'], `cheklar_${filters.date ?? 'hammasi'}.pdf`);
    saveBlob(response.data, fileName);
    return { saved: true, fileName };
  } catch (error) {
    const status = unavailableStatus(error);
    if (status) return { saved: false, status };
    throw await withReadableErrorBody(error);
  }
}
