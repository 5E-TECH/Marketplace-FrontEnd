import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLiveQuery } from '../../../shared/api/liveQuery';
import type { ShiftOp } from '../model/shiftTypes';
import { applyShiftPlan, downloadTeamShiftCsv, getOwnShiftReport, getTeamShiftReport, getTeamShifts } from './shiftsApi';

export const shiftsKeys = {
  all: ['shifts'] as const,
  team: (from: string, to: string) => ['shifts', 'team', from, to] as const,
  report: (from: string, to: string) => ['shifts', 'report', from, to] as const,
  own: (from: string, to: string) => ['shifts', 'own', from, to] as const,
};

/** Hisobot jonli (davom etayotgan smenada «Ishda» va tanaffus hozirgacha) — har daqiqa. */
export const SHIFTS_LIVE_MS = 60_000;

/** Nazoratchi jadvali (hafta); hafta almashganda oldingi jadval yangisi kelguncha turadi. */
export function useTeamShiftsQuery(from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: shiftsKeys.team(from, to),
    queryFn: ({ signal }) => getTeamShifts(from, to, signal),
    enabled,
    staleTime: 30_000,
    retry: 1,
    placeholderData: keepPreviousData,
  });
}

export function useTeamShiftReportQuery(from: string, to: string, enabled = true) {
  return useLiveQuery({
    queryKey: shiftsKeys.report(from, to),
    queryFn: ({ signal }) => getTeamShiftReport(from, to, signal),
    intervalMs: SHIFTS_LIVE_MS,
    enabled,
    retry: 1,
    placeholderData: keepPreviousData,
  });
}

export function useOwnShiftReportQuery(from: string, to: string) {
  return useLiveQuery({
    queryKey: shiftsKeys.own(from, to),
    queryFn: ({ signal }) => getOwnShiftReport(from, to, signal),
    intervalMs: SHIFTS_LIVE_MS,
    retry: 1,
    placeholderData: keepPreviousData,
  });
}

/** Saqlangach jadval ham, hisobot ham qayta so'raladi (bugungi smena o'zgarsa kechikish ham o'zgaradi). */
export function useApplyShiftsMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (ops: readonly ShiftOp[]) => applyShiftPlan(ops),
    onSettled: () => client.invalidateQueries({ queryKey: shiftsKeys.all }),
  });
}

export function useShiftCsvMutation() {
  return useMutation({ mutationFn: ({ from, to }: { from: string; to: string }) => downloadTeamShiftCsv(from, to) });
}
