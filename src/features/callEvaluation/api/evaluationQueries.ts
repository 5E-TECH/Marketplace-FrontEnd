import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CallReview, ReviewTemplate } from '../model/evaluationTypes';
import {
  createCallReview,
  findCallReview,
  getMyQuality,
  getMyReviews,
  getMyWeekReviewCount,
  getReviewQuota,
  getReviewTemplate,
  getTemplateVersions,
  saveReviewTemplate,
} from './evaluationApi';

export const evaluationKeys = {
  all: ['call-reviews'] as const,
  template: ['call-reviews', 'template'] as const,
  versions: ['call-reviews', 'template-versions'] as const,
  quotaAll: ['call-reviews', 'quota'] as const,
  quota: (week: string) => ['call-reviews', 'quota', week] as const,
  call: (callId: string) => ['call-reviews', 'call', callId] as const,
  mineAll: ['call-reviews', 'mine'] as const,
  mine: (page: number) => ['call-reviews', 'mine', page] as const,
  mineWeek: (week: string) => ['call-reviews', 'mine', 'week', week] as const,
  quality: (from: string, to: string) => ['call-reviews', 'quality', from, to] as const,
};

/** Varaqa kam o'zgaradi — 5 daqiqa yangi hisoblanadi. */
export const useReviewTemplateQuery = (enabled = true) => useQuery({
  queryKey: evaluationKeys.template,
  queryFn: ({ signal }) => getReviewTemplate(signal),
  staleTime: 5 * 60_000,
  retry: 1,
  enabled,
});

export const useTemplateVersionsQuery = (enabled = true) => useQuery({
  queryKey: evaluationKeys.versions,
  queryFn: ({ signal }) => getTemplateVersions(signal),
  retry: 1,
  enabled,
});

/** Haftalik kvota: boshqa nazoratchi baholasa ham ko'rinsin — har daqiqada. */
export const useReviewQuotaQuery = (week: string, enabled = true) => useQuery({
  queryKey: evaluationKeys.quota(week),
  queryFn: ({ signal }) => getReviewQuota(week, signal),
  placeholderData: keepPreviousData,
  refetchInterval: 60_000,
  retry: 1,
  enabled,
});

export const useCallReviewQuery = (call: { id: string; operatorId: string; requestedAt: string } | null) => useQuery({
  queryKey: evaluationKeys.call(call?.id ?? ''),
  queryFn: ({ signal }) => findCallReview(call ?? { id: '', operatorId: '', requestedAt: '' }, signal),
  enabled: Boolean(call?.id && call.operatorId),
  retry: 1,
});

export const useMyReviewsQuery = (page: number, enabled = true) => useQuery({
  queryKey: evaluationKeys.mine(page),
  queryFn: ({ signal }) => getMyReviews(page, signal),
  placeholderData: keepPreviousData,
  refetchInterval: 60_000,
  retry: 1,
  enabled,
});

export const useMyWeekReviewsQuery = (week: string, enabled = true) => useQuery({
  queryKey: evaluationKeys.mineWeek(week),
  queryFn: ({ signal }) => getMyWeekReviewCount(week, signal),
  refetchInterval: 60_000,
  retry: 1,
  enabled,
});

export const useMyQualityQuery = (from: string, to: string, enabled = true) => useQuery({
  queryKey: evaluationKeys.quality(from, to),
  queryFn: ({ signal }) => getMyQuality(from, to, signal),
  refetchInterval: 60_000,
  retry: 1,
  enabled,
});

/**
 * Bahoni saqlash (TC1): javob darhol qo'ng'iroq keshiga yoziladi (karta natijani ko'rsatadi), kvota qayta so'raladi —
 * kutilmaydi (React Query v5: panel yopilsa ham o'zi yangilanadi).
 */
export function useCreateReviewMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: createCallReview,
    onSuccess: (saved: CallReview) => {
      client.setQueryData(evaluationKeys.call(saved.callId), { available: true, data: saved });
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: evaluationKeys.quotaAll });
    },
  });
}

/** Varaqani saqlash: yangi versiya darhol hozirgi bo'ladi; versiyalar ro'yxati qayta so'raladi. */
export function useSaveTemplateMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: saveReviewTemplate,
    onSuccess: (saved: ReviewTemplate) => {
      client.setQueryData(evaluationKeys.template, { available: true, data: saved });
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: evaluationKeys.template });
      void client.invalidateQueries({ queryKey: evaluationKeys.versions });
    },
  });
}
