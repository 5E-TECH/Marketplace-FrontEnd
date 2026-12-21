import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SettlementListParams, SettlementStatus } from '../model/financeSettlementTypes';
import {
  answerFinanceDispute,
  downloadBankFile,
  getFinanceAct,
  getFinanceDisputes,
  getFinanceSettlements,
  getSettlementSettings,
  markSettlementPaid,
  runSettlements,
  SETTLEMENT_PAGE_MAX,
  updateSettlementSettings,
} from './financeSettlementsApi';

/** Ro'yxat har 60 soniyada yangilanadi (moliya sahifalari bilan bir xil). */
const REFRESH_MS = 60_000;

export const financeSettlementKeys = {
  all: ['finance-settlements'] as const,
  list: (params: SettlementListParams) => ['finance-settlements', 'list', params] as const,
  act: (id: string) => ['finance-settlements', 'act', id] as const,
  disputes: ['finance-settlements', 'disputes'] as const,
  settings: ['finance-settlements', 'settings'] as const,
};

const live = { refetchInterval: REFRESH_MS, placeholderData: keepPreviousData, retry: 1 } as const;

export function useFinanceSettlementsQuery(params: SettlementListParams, enabled = true) {
  return useQuery({ queryKey: financeSettlementKeys.list(params), queryFn: ({ signal }) => getFinanceSettlements(params, signal), enabled, ...live });
}

/** Holat bo'yicha eng yangi 100 ta (son, summa, davrlar). */
export function useSettlementStatusQuery(status?: SettlementStatus) {
  return useFinanceSettlementsQuery({ status, page: 1, limit: SETTLEMENT_PAGE_MAX });
}

export function useFinanceActQuery(id: string | null | undefined) {
  return useQuery({ queryKey: financeSettlementKeys.act(id ?? ''), queryFn: ({ signal }) => getFinanceAct(String(id), signal), enabled: Boolean(id), refetchInterval: REFRESH_MS, retry: 1 });
}

/** Ro'yxatdagi aktlarning optovik javobi (qabul, e'tiroz) — har akt alohida, optovik kabinetidagi kabi. */
export function useFinanceActsQueries(ids: readonly string[]) {
  return useQueries({
    queries: ids.map((id) => ({
      queryKey: financeSettlementKeys.act(id),
      queryFn: ({ signal }: { signal: AbortSignal }) => getFinanceAct(id, signal),
      staleTime: 30_000,
      retry: 1,
    })),
  });
}

/** Hamma e'tirozlar (eng ko'pi 100 ta — ochiqlari birinchi). */
export function useFinanceDisputesQuery() {
  return useQuery({ queryKey: financeSettlementKeys.disputes, queryFn: ({ signal }) => getFinanceDisputes({}, signal), ...live });
}

export function useSettlementSettingsQuery() {
  return useQuery({ queryKey: financeSettlementKeys.settings, queryFn: ({ signal }) => getSettlementSettings(signal), staleTime: 5 * 60_000, retry: 1 });
}

/**
 * Amaldan keyin ro'yxatlar qayta so'raladi, lekin kutilmaydi (oyna yopilib toast chiqishi uchun). Admin kartasidagi
 * «Pul va aktlar» (superadmin ikkala sahifani ochadi) ham yangilanadi.
 */
function useInvalidate() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: financeSettlementKeys.all });
    void client.invalidateQueries({ queryKey: ['wholesalers', 'settlements'] });
    void client.invalidateQueries({ queryKey: ['wholesalers', 'settlement-disputes'] });
  };
}

export function useAnswerDisputeMutation() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: answerFinanceDispute, onSettled: invalidate });
}

export function useMarkSettlementPaidMutation() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: markSettlementPaid, onSettled: invalidate });
}

export function useRunSettlementsMutation() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: runSettlements, onSettled: invalidate });
}

export function useBankFileMutation() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: downloadBankFile, onSettled: invalidate });
}

export function useUpdateSettlementSettingsMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: updateSettlementSettings,
    onSuccess: (settings) => client.setQueryData(financeSettlementKeys.settings, settings),
    onSettled: () => void client.invalidateQueries({ queryKey: financeSettlementKeys.all }),
  });
}
