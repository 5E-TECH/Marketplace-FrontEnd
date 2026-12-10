import { useState } from 'react';
import { useBalanceMovementsQuery } from '../../../features/sellerFinance/api/sellerFinanceQueries';
import type { BalanceMovementQuery, MovementStateFilter } from '../../../features/sellerFinance/model/sellerFinanceTypes';
import { addDays, tashkentDate } from '../../../shared/lib/tashkentTime';

/** «Balans harakatlari» filtrlari va sahifasi (sotuvchi-balans): holat «Tarix» kartasida, so'rov — taklif §2. */
export const MOVEMENTS_PAGE_SIZE = 10;
export const STATE_FILTERS: readonly MovementStateFilter[] = ['HOLD', 'AVAILABLE', 'REVERSED', 'REVIEW', 'CANCELLED'];
export const PERIODS = ['all', 'today', 'last7', 'last30', 'thisMonth'] as const;
export type Period = (typeof PERIODS)[number];

export interface MovementFilters {
  state: MovementStateFilter | '';
  stream: string;
  period: Period;
}

export const NO_FILTERS: MovementFilters = { state: '', stream: '', period: 'all' };

/** Davr → Toshkent kunlari (`from`…`to`); «Hammasi» — chegarasiz. */
function periodRange(period: Period, today: string): { from?: string; to?: string } {
  switch (period) {
    case 'today': return { from: today, to: today };
    case 'last7': return { from: addDays(today, -6), to: today };
    case 'last30': return { from: addDays(today, -29), to: today };
    case 'thisMonth': return { from: `${today.slice(0, 8)}01`, to: today };
    default: return {};
  }
}

export function movementQuery(filters: MovementFilters, page: number, limit: number, today: string): BalanceMovementQuery {
  return { page, limit, state: filters.state || undefined, streamCode: filters.stream || undefined, ...periodRange(filters.period, today) };
}

export const filterCount = (filters: MovementFilters) => [filters.state, filters.stream, filters.period !== 'all' ? filters.period : ''].filter(Boolean).length;

/** Filtr holati «Tarix» kartasida: pill-lar tablar qatorida, ro'yxat tab ichida (sotuvchi-balans). */
export function useMovementFilters() {
  const [filters, setFilters] = useState<MovementFilters>(NO_FILTERS);
  const [page, setPage] = useState(1);
  const [phoneLimit, setPhoneLimit] = useState(MOVEMENTS_PAGE_SIZE);
  const change = (patch: Partial<MovementFilters>) => {
    setFilters((current) => ({ ...current, ...patch }));
    setPage(1);
    setPhoneLimit(MOVEMENTS_PAGE_SIZE);
  };
  return { filters, change, clear: () => change(NO_FILTERS), page, setPage, phoneLimit, setPhoneLimit };
}

export type MovementFilterState = ReturnType<typeof useMovementFilters>;

export function useMovementsQuery(state: MovementFilterState, phone: boolean) {
  const today = tashkentDate();
  return useBalanceMovementsQuery(phone
    ? movementQuery(state.filters, 1, state.phoneLimit, today)
    : movementQuery(state.filters, state.page, MOVEMENTS_PAGE_SIZE, today));
}

