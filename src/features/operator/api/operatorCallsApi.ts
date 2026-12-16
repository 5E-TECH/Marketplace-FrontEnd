import { httpClient } from '../../../shared/api/httpClient';
import { withOptionalParams } from '../../../shared/api/optionalParams';
import { readDto } from '../../../shared/api/readDto';
import { asRecord, readItems } from '../../../shared/api/responseFields';
import type { OperatorCallProduct, OperatorCallRow, OperatorCallsPage, OperatorCallsQuery } from '../model/operatorCallsTypes';
import type { OperatorAttemptsPage } from '../model/operatorTypes';

/**
 * «Mening qo‘ng‘iroqlarim» API (operator-qongiroqlarim, BE-15). Backendda bor: `from`, `to`, `recording`, `page`,
 * `limit`. Taklif (docs/api-taklif/sahifa-qongiroqlar.md §1): `answered` («Suhbat bo‘lgan» / «Javobsiz» tablari),
 * `result`, `productId`, `search` va javobda `facets.products`. Backend taklif parametrini rad etsa (400): tablar
 * backenddagi bilan ishlaydi («Javobsiz» — `recording=NONE`, «Suhbat bo‘lgan» — davrning oxirgi 100 tasidan), qolgan
 * filtrlarda ro'yxat bo'sh qaytadi va `dropped` da qaysi filtr serverda yo'qligi aytiladi.
 */
const OPTIONAL = ['answered', 'result', 'productId', 'search'] as const;

/** «Suhbat bo‘lgan» taklif parametrisiz: davrning oxirgi shuncha qo'ng'irog'idan ajratiladi (backend `limit` chegarasi). */
export const TALKED_FALLBACK_LIMIT = 100;

interface RawCallsPage {
  items: OperatorCallRow[];
  total: number;
  page?: number;
  limit?: number;
  missingRecordings?: number;
  facets?: { products?: OperatorCallProduct[] | null } | null;
}

type Params = Record<string, string | number | boolean | undefined>;

async function requestCalls(params: Params, signal?: AbortSignal): Promise<RawCallsPage> {
  const { data } = await httpClient.get<unknown>('/operator/calls', { params, signal });
  return readDto<RawCallsPage>(data, ['items', 'total']);
}

function productsOf(raw: RawCallsPage): OperatorCallProduct[] | null {
  const list = readItems(asRecord(raw.facets), 'products');
  if (!list) return null;
  return list
    .map((item) => asRecord(item))
    .filter((item) => typeof item.id === 'string' && typeof item.name === 'string')
    .map((item) => ({ id: String(item.id), name: String(item.name) }));
}

/**
 * Davom etayotgan suhbat ro'yxatga kirmaydi (dizayn: «Davom etayotgan suhbat tugagach shu ro'yxatga qo'shiladi») —
 * operatorda bir vaqtda bitta, u eng yangisi; shu sahifadan olib tashlanadi va jami sondan ayiriladi.
 */
function withoutLive(items: OperatorCallRow[], total: number): { items: OperatorCallRow[]; total: number } {
  const finished = items.filter((item) => item.recording !== 'LIVE');
  return { items: finished, total: Math.max(0, total - (items.length - finished.length)) };
}

export async function getOperatorCalls(query: OperatorCallsQuery, signal?: AbortSignal): Promise<OperatorCallsPage> {
  const params: Params = {
    from: query.from,
    to: query.to,
    answered: query.tab === 'talked' ? 'true' : query.tab === 'missed' ? 'false' : undefined,
    result: query.result,
    productId: query.productId || undefined,
    search: query.search?.trim() || undefined,
    page: query.page,
    limit: query.limit,
  };
  const { data, dropped } = await withOptionalParams((sent) => requestCalls(sent, signal), params, OPTIONAL);
  const products = productsOf(data);
  const page = (raw: RawCallsPage, extra: Partial<OperatorCallsPage> = {}): OperatorCallsPage => ({
    ...withoutLive(raw.items, raw.total),
    page: raw.page ?? query.page,
    limit: raw.limit ?? query.limit,
    missingRecordings: raw.missingRecordings ?? 0,
    products,
    dropped: [],
    truncated: false,
    ...extra,
  });

  if (!dropped.length) return page(data);
  if (dropped.some((name) => name !== 'answered')) {
    // Qidiruv, natija yoki mahsulot serverda yo'q — filtrsiz ro'yxat filtrlangandek ko'rsatilmaydi.
    return { ...page(data), items: [], total: 0, dropped };
  }
  // Faqat tab parametri rad etildi: «Javobsiz» — backenddagi `recording=NONE` (suhbat bo'lmagan, yozuv kutilmaydi).
  if (query.tab === 'missed') {
    return page(await requestCalls({ from: query.from, to: query.to, recording: 'NONE', page: query.page, limit: query.limit }, signal));
  }
  // «Suhbat bo‘lgan»: davrning oxirgi 100 ta qo'ng'irog'idan javob berilganlari ajratiladi.
  const all = await requestCalls({ from: query.from, to: query.to, page: 1, limit: TALKED_FALLBACK_LIMIT }, signal);
  const talked = all.items.filter((item) => item.answeredAt && item.recording !== 'LIVE');
  const start = (query.page - 1) * query.limit;
  return {
    ...page(all),
    items: talked.slice(start, start + query.limit),
    total: talked.length,
    page: query.page,
    limit: query.limit,
    truncated: all.total > all.items.length,
  };
}

/**
 * Tab sonlari: «Hammasi» va «Javobsiz» (taklif `answered=false`, bo'lmasa `recording=NONE`) — bittadan so'rov;
 * «Suhbat bo‘lgan» — ayirmasi. Qidiruv, natija va mahsulot taklif filtrlari ham qo'shiladi (son filtrga mos).
 */
export async function getOperatorCallCounts(query: Omit<OperatorCallsQuery, 'tab' | 'page' | 'limit'>, signal?: AbortSignal): Promise<{ all: number; talked: number; missed: number } | null> {
  const [all, missed] = await Promise.all([
    getOperatorCalls({ ...query, tab: 'all', page: 1, limit: 1 }, signal),
    getOperatorCalls({ ...query, tab: 'missed', page: 1, limit: 1 }, signal),
  ]);
  if (all.dropped.length || missed.dropped.length) return { all: 0, talked: 0, missed: 0 };
  return { all: all.total, talked: Math.max(0, all.total - missed.total), missed: missed.total };
}

/** Qatorlarni to'ldirish uchun: davrdagi urinishlar (BE-25 `GET /operator/attempts`, ko'pi bilan 100 ta — yangisi). */
export async function getOperatorAttemptsOfPeriod(from: string, to: string, signal?: AbortSignal): Promise<OperatorAttemptsPage> {
  const { data } = await httpClient.get<unknown>('/operator/attempts', { params: { from, to, limit: TALKED_FALLBACK_LIMIT }, signal });
  return readDto<OperatorAttemptsPage>(data, ['items', 'total']);
}
