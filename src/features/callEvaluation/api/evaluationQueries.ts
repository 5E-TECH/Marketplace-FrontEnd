import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CallEvaluation } from '../model/evaluationTypes';
import {
  createCallEvaluation,
  getCallEvaluation,
  getEvaluationQuota,
  getEvaluationTemplate,
  getMyEvaluations,
  saveEvaluationTemplate,
} from './evaluationApi';

export const evaluationKeys = {
  all: ['call-evaluations'] as const,
  template: ['call-evaluations', 'template'] as const,
  quotaAll: ['call-evaluations', 'quota'] as const,
  quota: (week: string) => ['call-evaluations', 'quota', week] as const,
  call: (callId: string) => ['call-evaluations', 'call', callId] as const,
  mine: (page: number) => ['call-evaluations', 'mine', page] as const,
};

/** Varaqa kam o'zgaradi — 5 daqiqa yangi hisoblanadi; taklif yo'li yo'q bo'lsa ham qayta urinilmaydi. */
export const useEvaluationTemplateQuery = (enabled = true) => useQuery({
  queryKey: evaluationKeys.template,
  queryFn: ({ signal }) => getEvaluationTemplate(signal),
  staleTime: 5 * 60_000,
  retry: 1,
  enabled,
});

/** Haftalik kvota: boshqa nazoratchi baholasa ham ko'rinsin — har daqiqada. */
export const useEvaluationQuotaQuery = (week: string, enabled = true) => useQuery({
  queryKey: evaluationKeys.quota(week),
  queryFn: ({ signal }) => getEvaluationQuota(week, signal),
  placeholderData: keepPreviousData,
  refetchInterval: 60_000,
  retry: 1,
  enabled,
});

export const useCallEvaluationQuery = (callId: string | null) => useQuery({
  queryKey: evaluationKeys.call(callId ?? ''),
  queryFn: ({ signal }) => getCallEvaluation(String(callId), signal),
  enabled: Boolean(callId),
  retry: 1,
});

export const useMyEvaluationsQuery = (page: number, enabled = true) => useQuery({
  queryKey: evaluationKeys.mine(page),
  queryFn: ({ signal }) => getMyEvaluations(page, signal),
  placeholderData: keepPreviousData,
  refetchInterval: 60_000,
  retry: 1,
  enabled,
});

/**
 * Bahoni saqlash (TC1): javob darhol qo'ng'iroq keshiga yoziladi (karta natijani ko'rsatadi), kvota qayta so'raladi —
 * kutilmaydi (React Query v5: panel yopilsa ham o'zi yangilanadi).
 */
export function useCreateEvaluationMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: createCallEvaluation,
    onSuccess: (saved: CallEvaluation) => {
      client.setQueryData(evaluationKeys.call(saved.callId), { available: true, data: saved });
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: evaluationKeys.quotaAll });
    },
  });
}

export function useSaveTemplateMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: saveEvaluationTemplate,
    onSuccess: (saved) => {
      client.setQueryData(evaluationKeys.template, { available: true, data: saved });
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: evaluationKeys.template });
    },
  });
}
