import { downloadFile, type DownloadedFile } from '../../../shared/api/download';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import type {
  LotReturnRequest,
  LotReturnRequestResult,
  StockDefects,
  StockInProgress,
  StockMovementPage,
  StockMovementType,
} from '../model/stockTypes';

/**
 * Qoldiq sahifasi (optovik-qoldiq) — taklif §9 endpointlari; backendda hali yo'q. 404 — blok yashiriladi yoki
 * kartochka «—» bilan qoladi (sahifa yiqilmaydi). Parametrlar va javob shakli — docs/api-taklif/fe-23-optovik-kabineti.md.
 */

export interface MovementParams {
  /** `YYYY-MM-DD` (Toshkent), ikkalasi ham kiradi. */
  from: string;
  to: string;
  type?: StockMovementType;
  productId?: string;
}

/** `GET /wholesaler/stock/movements` — davr harakatlari, yangisi tepada. */
export async function getStockMovements(params: MovementParams, signal?: AbortSignal): Promise<StockMovementPage> {
  const { data } = await httpClient.get<unknown>('/wholesaler/stock/movements', { params, signal });
  const page = readDto<StockMovementPage>(data, ['items']);
  return { items: page.items, handover: page.handover ?? null };
}

/** `GET /wholesaler/stock/defects` — hali qaytarilmagan brak va topshirish akti. */
export async function getStockDefects(signal?: AbortSignal): Promise<StockDefects> {
  const { data } = await httpClient.get<unknown>('/wholesaler/stock/defects', { signal });
  const result = readDto<StockDefects>(data, ['items']);
  return { items: result.items, returnAct: result.returnAct ?? null };
}

/** `GET /wholesaler/stock/in-progress` — qaytayotgan posilkalar, sanalayotgan postavkalar, bandni ushlagan buyurtmalar. */
export async function getStockInProgress(signal?: AbortSignal): Promise<StockInProgress> {
  const { data } = await httpClient.get<unknown>('/wholesaler/stock/in-progress', { signal });
  const result = readDto<StockInProgress>(data, ['returning', 'receiving']);
  return { returning: result.returning, receiving: result.receiving, reservedOrders: result.reservedOrders ?? [] };
}

/** `POST /wholesaler/stock/lots/{id}/return-request` — muddati sabab sotuvdan chiqqan partiyani qaytarib olish so'rovi. */
export async function requestLotReturn({ lotId, quantity, comment }: LotReturnRequest): Promise<LotReturnRequestResult> {
  const { data } = await httpClient.post<unknown>(
    `/wholesaler/stock/lots/${encodeURIComponent(lotId)}/return-request`,
    { quantity, comment: comment.trim() || undefined },
    { timeout: REQUEST_TIMEOUT.action },
  );
  return readDto<LotReturnRequestResult>(data, ['id', 'status']);
}

/** `GET /wholesaler/stock/acts/{id}.pdf` — brak akti (BA-…), brakni topshirish akti (OT-…) yoki kuryerga topshirish akti (T-…). */
export function downloadStockAct(id: string, fallbackName: string): Promise<DownloadedFile> {
  return downloadFile(`/wholesaler/stock/acts/${encodeURIComponent(id)}.pdf`, fallbackName);
}
