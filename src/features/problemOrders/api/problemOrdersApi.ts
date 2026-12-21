import { httpClient } from '../../../shared/api/httpClient';
import { readDto, readDtoPage } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import type { ProblemOrderHistory, ProblemOrdersPage, ProblemOrdersQuery, ProblemResolution, ResolveProblemInput } from '../model/problemOrderTypes';

/**
 * Muammoli buyurtmalar API si (FE-74; backend BE-96, `supervisor-problem-orders.controller.ts`): SUPERVISOR, ADMIN,
 * SUPERADMIN — boshqa rol 403. So'rovda faqat `reason`, `page`, `limit` (ortiqcha parametr — 400), `limit` ≤ 100.
 */
const ITEM_KEYS = ['orderId', 'orderNumber', 'reason', 'status', 'problemSince', 'signal', 'customer'] as const;

/** Ro'yxat: eng eski muammo tepada; `counts` — tablar soni (tabga bog'liq emas). */
export async function getProblemOrders(query: ProblemOrdersQuery, signal?: AbortSignal): Promise<ProblemOrdersPage> {
  const params = Object.fromEntries(Object.entries(query).filter(([, value]) => value !== undefined && value !== ''));
  const { data } = await httpClient.get<unknown>('/supervisor/problem-orders', { params, signal });
  return readDtoPage<ProblemOrdersPage>(data, ['items', 'total', 'counts'], ITEM_KEYS);
}

/** Buyurtmaning muammo tarixi: «Hal qilindi» (kim, qachon, izoh, holat) va signallar — yangisi tepada. */
export async function getProblemOrderHistory(orderId: string, signal?: AbortSignal): Promise<ProblemOrderHistory> {
  const { data } = await httpClient.get<unknown>(`/supervisor/problem-orders/${encodeURIComponent(orderId)}/history`, { signal });
  return readDto<ProblemOrderHistory>(data, ['orderId', 'resolutions', 'signals']);
}

/**
 * «Hal qilindi»: izoh majburiy (3–1000 belgi, aks holda 400). Buyurtma bu sabab bo'yicha ro'yxatda bo'lmasa
 * (allaqachon hal qilingan) — 409 `INVALID_STATE`. Javobda kim va qachon — tarixdagi yozuv.
 */
export async function resolveProblemOrder({ orderId, reason, note }: ResolveProblemInput): Promise<ProblemResolution> {
  const { data } = await httpClient.post<unknown>(`/supervisor/problem-orders/${encodeURIComponent(orderId)}/resolve`, { reason, note }, { timeout: REQUEST_TIMEOUT.action });
  return readDto<ProblemResolution>(data, ['id', 'orderId', 'reason', 'resolvedAt']);
}
