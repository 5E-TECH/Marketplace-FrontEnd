import { useSearchParams } from 'react-router-dom';
import { periodRange, PERIOD_PRESETS, type PeriodPreset } from '../../../features/wholesalerCabinet/lib/moneyView';
import { ORDER_TABS, type OrderTab } from '../../../features/wholesalerCabinet/model/orderTypes';

/**
 * Filtrlar manzilda (`?tab=REFUSED&product=501&period=week`): telefonda buyurtma sahifasidan «Orqaga» qaytganda va
 * havolani ulashganda saqlanadi. Davr standarti — oxirgi 7 kun (dizayn: «08.01–14.01.2027»); «Barchasi» —
 * `period=all` (pilot boshidan).
 */
export type PeriodKey = PeriodPreset | 'all';
export const PERIOD_KEYS: readonly PeriodKey[] = ['all', ...PERIOD_PRESETS];
export const DEFAULT_PERIOD: PeriodKey = 'week';

export interface OrderFilters {
  tab: OrderTab;
  productId: string;
  regionCode: string;
  period: PeriodKey;
  search: string;
  page: number;
}

const isTab = (value: string | null): value is OrderTab => (ORDER_TABS as readonly (string | null)[]).includes(value);
const isPeriod = (value: string | null): value is PeriodKey => (PERIOD_KEYS as readonly (string | null)[]).includes(value);

export function readFilters(params: URLSearchParams): OrderFilters {
  const tab = params.get('tab');
  const period = params.get('period');
  const page = Number(params.get('page'));
  return {
    tab: isTab(tab) ? tab : 'ALL',
    productId: params.get('product') ?? '',
    regionCode: params.get('region') ?? '',
    period: isPeriod(period) ? period : DEFAULT_PERIOD,
    search: params.get('q') ?? '',
    page: Number.isInteger(page) && page > 1 ? page : 1,
  };
}

export function writeFilters(filters: OrderFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.tab !== 'ALL') params.set('tab', filters.tab);
  if (filters.productId) params.set('product', filters.productId);
  if (filters.regionCode) params.set('region', filters.regionCode);
  if (filters.period !== DEFAULT_PERIOD) params.set('period', filters.period);
  if (filters.search) params.set('q', filters.search);
  if (filters.page > 1) params.set('page', String(filters.page));
  return params;
}

/** Davr → ro'yxat filtri (`from`, `to`); «Barchasi» — chegarasiz. */
export const listRange = (period: PeriodKey, today: string) => (period === 'all' ? { from: '', to: '' } : periodRange(period, today));

export function useOrderFilters() {
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);
  /** Filtr o'zgarsa — birinchi sahifa (sahifaning o'zi o'zgarmasa). */
  const update = (patch: Partial<OrderFilters>) => {
    const next = { ...filters, ...patch, page: patch.page ?? 1 };
    setParams(writeFilters(next), { replace: true });
  };
  return { filters, update };
}
