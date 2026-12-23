import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useUpdateRecordingRetentionMutation } from '../../adminRecordings/api/adminRecordingsQueries';
import type { CallReportQuery } from '../model/telephonyTypes';
import {
  addPhoneNumber,
  deletePhoneNumber,
  getCallReport,
  getPhoneNumbers,
  getPhoneNumberSetting,
  getTelephonyAudit,
  updatePhoneNumber,
  updatePhoneNumberSetting,
} from './telephonyApi';

export const telephonyKeys = {
  all: ['telephony'] as const,
  report: (query: CallReportQuery) => ['telephony', 'report', query] as const,
  numbers: (replaced: boolean) => ['telephony', 'numbers', replaced] as const,
  numbersAll: ['telephony', 'numbers'] as const,
  setting: ['telephony', 'setting'] as const,
  audit: ['telephony', 'audit'] as const,
};

/** Hisobot: davr yoki kesim o'zgarganda eski sonlar yangisi kelguncha qoladi (jadval sakramaydi). */
export const useCallReportQuery = (query: CallReportQuery) => useQuery({
  queryKey: telephonyKeys.report(query),
  queryFn: ({ signal }) => getCallReport(query, signal),
  placeholderData: keepPreviousData,
  staleTime: 30_000,
  refetchInterval: 60_000,
});

export const usePhoneNumbersQuery = (replaced: boolean) => useQuery({
  queryKey: telephonyKeys.numbers(replaced),
  queryFn: ({ signal }) => getPhoneNumbers(replaced, signal),
  placeholderData: keepPreviousData,
  refetchInterval: 60_000,
});

export const usePhoneNumberSettingQuery = () => useQuery({
  queryKey: telephonyKeys.setting,
  queryFn: ({ signal }) => getPhoneNumberSetting(signal),
  staleTime: 5 * 60_000,
});

export const useTelephonyAuditQuery = () => useQuery({
  queryKey: telephonyKeys.audit,
  queryFn: ({ signal }) => getTelephonyAudit(signal),
  refetchInterval: 60_000,
});

/** Raqam o'zgardi: ro'yxat va tarix qayta so'raladi (kutilmaydi — oyna darhol yopiladi). */
function useRefreshNumbers() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: telephonyKeys.numbersAll });
    void client.invalidateQueries({ queryKey: telephonyKeys.audit });
  };
}

export function useAddPhoneNumberMutation() {
  const refresh = useRefreshNumbers();
  return useMutation({ mutationFn: addPhoneNumber, onSuccess: refresh });
}

export function useUpdatePhoneNumberMutation() {
  const refresh = useRefreshNumbers();
  return useMutation({ mutationFn: updatePhoneNumber, onSettled: refresh });
}

export function useDeletePhoneNumberMutation() {
  const refresh = useRefreshNumbers();
  return useMutation({ mutationFn: deletePhoneNumber, onSettled: refresh });
}

export function useUpdatePhoneNumberSettingMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: updatePhoneNumberSetting,
    onSuccess: (saved) => {
      client.setQueryData(telephonyKeys.setting, saved);
      void client.invalidateQueries({ queryKey: telephonyKeys.audit });
      // Joriy ko'rsatkichlar sozlamadagi davr bo'yicha — ro'yxat ham yangilanadi.
      void client.invalidateQueries({ queryKey: telephonyKeys.numbersAll });
    },
  });
}

/** Saqlash muddati (BE-52): javob umumiy keshga, bo'lim tarixi yangilanadi. */
export function useSaveRetentionMutation() {
  const client = useQueryClient();
  return useUpdateRecordingRetentionMutation(() => void client.invalidateQueries({ queryKey: telephonyKeys.audit }));
}
