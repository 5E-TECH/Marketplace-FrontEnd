import axios from 'axios';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import type { CreateDeliveryTestInput, DeliveryTest, DeliveryTestReport } from '../model/deliveryTestTypes';

/**
 * Yetkazish rejimi A/B sinovi (FE-79, NRX-11) — backend BE-102 `admin/delivery-tests` (ADMIN, SUPERADMIN):
 * ro'yxat (yangisi oldin, ko'pi bilan 200), bitta sinov, hisobot, boshlash va to'xtatish. Yaratish va to'xtatish
 * auditga yoziladi (`delivery-test.create|stop`). Xatolar: 400 — rejimlar bir xil, davr noto'g'ri yoki maydon xato;
 * 404 — «Sinov topilmadi»; 409 — `DELIVERY_TEST_OVERLAP` (davri kesishgan sinov) va `DELIVERY_TEST_CLOSED`.
 */
const TEST_KEYS = ['id', 'productId', 'modeA', 'modeB', 'startsAt', 'endsAt', 'state', 'pagesA', 'pagesB'] as const;
const FORMAT_ERROR = 'Sinov ma’lumoti kutilgan formatda emas';

function readTest(value: unknown): DeliveryTest {
  return readDto<DeliveryTest>(value, TEST_KEYS);
}

/** `GET /admin/delivery-tests` — `{ items }`; `productId` berilsa — shu mahsulotniki. */
export async function getDeliveryTests(productId?: string, signal?: AbortSignal): Promise<DeliveryTest[]> {
  const { data } = await httpClient.get<unknown>('/admin/delivery-tests', { params: productId ? { productId } : undefined, signal });
  const list = readDto<{ items: unknown[] }>(data, ['items']);
  if (!Array.isArray(list.items)) throw new Error(FORMAT_ERROR);
  return list.items.map(readTest);
}

export async function getDeliveryTest(id: string, signal?: AbortSignal): Promise<DeliveryTest> {
  const { data } = await httpClient.get<unknown>(`/admin/delivery-tests/${encodeURIComponent(id)}`, { signal });
  return readTest(data);
}

/** `GET /admin/delivery-tests/{id}/report` — guruhlar, farq va ishonchlilik (server hisoblaydi, ekran faqat ko'rsatadi). */
export async function getDeliveryTestReport(id: string, signal?: AbortSignal): Promise<DeliveryTestReport> {
  const { data } = await httpClient.get<unknown>(`/admin/delivery-tests/${encodeURIComponent(id)}/report`, { signal });
  const report = readDto<DeliveryTestReport>(data, ['test', 'arms', 'comparison', 'balanced', 'generatedAt']);
  if (!Array.isArray(report.arms) || report.arms.length !== 2) throw new Error(FORMAT_ERROR);
  return { ...report, test: readTest(report.test) };
}

/** Faqat `CreateDeliveryTestDto` maydonlari (ortiqcha maydon — 400). O'tgan boshlanish vaqtini server hozirga suradi. */
export async function createDeliveryTest(input: CreateDeliveryTestInput): Promise<DeliveryTest> {
  const body: CreateDeliveryTestInput = {
    productId: input.productId,
    modeA: input.modeA,
    modeB: input.modeB,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
  };
  const { data } = await httpClient.post<unknown>('/admin/delivery-tests', body, { timeout: REQUEST_TIMEOUT.action });
  return readTest(data);
}

/** Muddatidan oldin to'xtatish (200): sahifalar darhol sukut rejimiga qaytadi, yozilgan lidlar hisobotda qoladi. */
export async function stopDeliveryTest(id: string): Promise<DeliveryTest> {
  const { data } = await httpClient.post<unknown>(`/admin/delivery-tests/${encodeURIComponent(id)}/stop`, undefined, { timeout: REQUEST_TIMEOUT.action });
  return readTest(data);
}

/** Server xato kodi (umumiy ro'yxatda yo'q: `DELIVERY_TEST_OVERLAP`, `DELIVERY_TEST_CLOSED`). */
export function deliveryTestErrorCode(error: unknown): string | null {
  if (!axios.isAxiosError(error)) return null;
  const data: unknown = error.response?.data;
  const code = typeof data === 'object' && data !== null ? (data as { errorCode?: unknown }).errorCode : null;
  return typeof code === 'string' ? code : null;
}
