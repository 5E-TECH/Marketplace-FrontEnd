import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLiveQuery } from '../../../shared/api/liveQuery';
import type { ShiftInput } from '../model/shiftTypes';
import { getOwnShifts, getTeamAttendance, getTeamShifts, saveTeamShifts } from './shiftsApi';

export const shiftsKeys = {
  all: ['shifts'] as const,
  team: (from: string, to: string) => ['shifts', 'team', from, to] as const,
  attendance: (from: string, to: string) => ['shifts', 'attendance', from, to] as const,
  own: (from: string, to: string) => ['shifts', 'own', from, to] as const,
};

/** Davomat jonli («Kechikmoqda» daqiqasi o'sadi) — har daqiqa. */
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

export function useTeamAttendanceQuery(from: string, to: string, enabled = true) {
  return useLiveQuery({
    queryKey: shiftsKeys.attendance(from, to),
    queryFn: ({ signal }) => getTeamAttendance(from, to, signal),
    intervalMs: SHIFTS_LIVE_MS,
    enabled,
    retry: 1,
    placeholderData: keepPreviousData,
  });
}

export function useOwnShiftsQuery(from: string, to: string) {
  return useLiveQuery({
    queryKey: shiftsKeys.own(from, to),
    queryFn: ({ signal }) => getOwnShifts(from, to, signal),
    intervalMs: SHIFTS_LIVE_MS,
    retry: 1,
    placeholderData: keepPreviousData,
  });
}

/** Saqlangach jadval ham, davomat ham qayta so'raladi (bugungi smena o'zgarsa kechikish ham o'zgaradi). */
export function useSaveShiftsMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (items: readonly ShiftInput[]) => saveTeamShifts(items),
    onSettled: () => client.invalidateQueries({ queryKey: shiftsKeys.all }),
  });
}
