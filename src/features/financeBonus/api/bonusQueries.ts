import { useMutation, useQuery } from '@tanstack/react-query';
import type { MonthKey } from '../model/bonusTypes';
import { downloadBonusStatement, getOperatorBonusLines, getOperatorBonusReport } from './bonusApi';

export const bonusKeys = {
  all: ['finance', 'operator-bonuses'] as const,
  report: (month: MonthKey) => ['finance', 'operator-bonuses', month] as const,
  lines: (operatorId: string, month: MonthKey) => ['finance', 'operator-bonuses', month, 'lines', operatorId] as const,
};

/** Oylik hisobot: 404/403 — `available: false` (qayta urinilmaydi: server hali bermaydi). */
export function useOperatorBonusReportQuery(month: MonthKey) {
  return useQuery({ queryKey: bonusKeys.report(month), queryFn: ({ signal }) => getOperatorBonusReport(month, signal), staleTime: 60_000 });
}

export function useOperatorBonusLinesQuery(operatorId: string | null, month: MonthKey) {
  return useQuery({
    queryKey: bonusKeys.lines(operatorId ?? '', month),
    queryFn: ({ signal }) => getOperatorBonusLines(operatorId ?? '', month, signal),
    enabled: Boolean(operatorId),
    staleTime: 60_000,
  });
}

export function useBonusStatementMutation() {
  return useMutation({ mutationFn: downloadBonusStatement });
}
