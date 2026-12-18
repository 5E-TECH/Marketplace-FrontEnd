import { CALL_RESULTS, CALL_TABS, type CallResult, type CallsQuery, type CallTab } from '../../../features/supervisor/model/supervisorTypes';
import { leadIdFromText } from '../../../shared/lib/leadNumber';
import { addDays } from '../../../shared/lib/tashkentTime';

/**
 * Qo'ng'iroq yozuvlari (nazoratchi-yozuvlar) holati URL da: tab, operator, davr, natija, qidiruv, sahifa va tanlangan
 * qo'ng'iroq — havolani ulashsa yoki sahifa yangilansa o'sha ko'rinish qaytadi.
 */
export const CALL_PERIODS = ['today', 'yesterday', 'week', 'month', 'all'] as const;
export type CallPeriod = (typeof CALL_PERIODS)[number];

/** Dizayn: ro'yxatda 10 ta qo'ng'iroq («1–10 / 41 ta qo‘ng‘iroq»). */
export const CALLS_PAGE_SIZE = 10;

export interface RecordingsParams {
  tab: CallTab;
  operatorId: string | null;
  period: CallPeriod;
  result: CallResult | null;
  search: string;
  page: number;
  callId: string | null;
  /** Yuklab olish havolasi (`download=1`) ochildi — nazoratchiga 403 va urinish auditda (TEL-7). */
  download: boolean;
  /** Telefon: pleyer sahifasi ochiq (`player=1`); yopilsa qo'ng'iroq tanlangan qoladi — pastda mini-pleyer. */
  player: boolean;
}

const pick = <T extends string>(values: readonly T[], value: string | null, fallback: T): T =>
  (values as readonly string[]).includes(value ?? '') ? (value as T) : fallback;

export function parseRecordingsParams(params: URLSearchParams): RecordingsParams {
  const page = Number(params.get('page'));
  return {
    tab: pick(CALL_TABS, params.get('tab'), 'all'),
    operatorId: params.get('operator') || null,
    period: pick(CALL_PERIODS, params.get('period'), 'today'),
    result: (CALL_RESULTS as readonly string[]).includes(params.get('result') ?? '') ? (params.get('result') as CallResult) : null,
    search: params.get('q') ?? '',
    page: Number.isInteger(page) && page > 1 ? page : 1,
    callId: params.get('call') || null,
    download: params.get('download') === '1' && Boolean(params.get('call')),
    player: params.get('player') === '1' && Boolean(params.get('call')),
  };
}

/** Sukut qiymatlari URL ga yozilmaydi: «Hammasi», «Bugun», 1-sahifa. */
export function recordingsSearch(next: RecordingsParams): URLSearchParams {
  const params = new URLSearchParams();
  if (next.tab !== 'all') params.set('tab', next.tab);
  if (next.operatorId) params.set('operator', next.operatorId);
  if (next.period !== 'today') params.set('period', next.period);
  if (next.result) params.set('result', next.result);
  if (next.search.trim()) params.set('q', next.search.trim());
  if (next.page > 1) params.set('page', String(next.page));
  if (next.callId) params.set('call', next.callId);
  if (next.callId && next.download) params.set('download', '1');
  if (next.callId && next.player) params.set('player', '1');
  return params;
}

/** Davr → Toshkent kunlari (YYYY-MM-DD); «Barchasi» — chegarasiz. */
export function periodRange(period: CallPeriod, today: string): { from?: string; to?: string } {
  switch (period) {
    case 'today': return { from: today, to: today };
    case 'yesterday': return { from: addDays(today, -1), to: addDays(today, -1) };
    case 'week': return { from: addDays(today, -6), to: today };
    case 'month': return { from: addDays(today, -29), to: today };
    default: return {};
  }
}

/** Qidiruvdagi lid raqami («L-1276», «1276») — backend `leadId` filtri; boshqa matn (mijoz ismi) — `search` (taklif). */
export function callsQueryOf(params: RecordingsParams, today: string): CallsQuery {
  const leadId = leadIdFromText(params.search);
  return {
    tab: params.tab,
    operatorId: params.operatorId ?? undefined,
    ...periodRange(params.period, today),
    leadId: leadId ?? undefined,
    result: params.result ?? undefined,
    search: leadId ? undefined : params.search.trim() || undefined,
    page: params.page,
    limit: CALLS_PAGE_SIZE,
  };
}
