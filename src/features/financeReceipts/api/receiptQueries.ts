import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import type { ReceiptFilters } from '../model/receiptTypes';
import { downloadReceiptsPdf, getReceiptSummary, getReceipts } from './receiptsApi';

/** «Real vaqtda yangilanadi»: chek Elchi'dan kelgach ro'yxat bir daqiqada yangilanadi. */
const REFRESH_MS = 60_000;

export const receiptKeys = {
  all: ['finance', 'receipts'] as const,
  list: (filters: ReceiptFilters, page: number, limit: number) => ['finance', 'receipts', 'list', filters, page, limit] as const,
  summary: (date: string | null) => ['finance', 'receipts', 'summary', date] as const,
};

export function useReceiptsQuery(filters: ReceiptFilters, page: number, limit: number) {
  return useQuery({
    queryKey: receiptKeys.list(filters, page, limit),
    queryFn: ({ signal }) => getReceipts(filters, page, limit, signal),
    placeholderData: keepPreviousData,
    refetchInterval: (query) => (query.state.data?.available === false ? false : REFRESH_MS),
  });
}

export function useReceiptSummaryQuery(date: string | null) {
  return useQuery({
    queryKey: receiptKeys.summary(date),
    queryFn: ({ signal }) => getReceiptSummary(date, signal),
    refetchInterval: (query) => (query.state.data?.available === false ? false : REFRESH_MS),
  });
}

export function useReceiptsPdfMutation() {
  return useMutation({ mutationFn: downloadReceiptsPdf });
}
