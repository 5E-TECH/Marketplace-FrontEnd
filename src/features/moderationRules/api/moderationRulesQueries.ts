import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createAdRule,
  createBannedGoods,
  deleteAdRule,
  deleteBannedGoods,
  getAdRules,
  getBannedGoods,
  getListAudit,
  updateAdRule,
  updateBannedGoods,
} from './moderationRulesApi';

export const moderationRulesKeys = {
  all: ['moderation-lists'] as const,
  banned: ['moderation-lists', 'banned'] as const,
  adRules: ['moderation-lists', 'ad-rules'] as const,
  audit: (entityType: string) => ['moderation-lists', 'audit', entityType] as const,
};

/** Taqiqlangan tovarlar — sahifa va moderatsiya (TC4 ogohlantirishi) bir xil keshdan. */
export function useBannedGoodsQuery() {
  return useQuery({ queryKey: moderationRulesKeys.banned, queryFn: ({ signal }) => getBannedGoods(signal), staleTime: 60_000, retry: 1 });
}

export function useAdRulesQuery() {
  return useQuery({ queryKey: moderationRulesKeys.adRules, queryFn: ({ signal }) => getAdRules(signal), staleTime: 60_000, retry: 1 });
}

export function useListAuditQuery(entityType: 'ModerationList' | 'Blacklist') {
  return useQuery({ queryKey: moderationRulesKeys.audit(entityType), queryFn: ({ signal }) => getListAudit(entityType, signal), retry: 1 });
}

/** Javobdan keyin ro'yxatlar va audit qayta so'raladi; kutilmaydi (oyna yopilishi va toast to'xtamasin). */
function useInvalidateLists() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: moderationRulesKeys.all });
  };
}

export function useCreateBannedMutation() {
  const invalidate = useInvalidateLists();
  return useMutation({ mutationFn: createBannedGoods, onSettled: invalidate });
}

export function useUpdateBannedMutation() {
  const invalidate = useInvalidateLists();
  return useMutation({ mutationFn: updateBannedGoods, onSettled: invalidate });
}

export function useDeleteBannedMutation() {
  const invalidate = useInvalidateLists();
  return useMutation({ mutationFn: deleteBannedGoods, onSettled: invalidate });
}

export function useCreateAdRuleMutation() {
  const invalidate = useInvalidateLists();
  return useMutation({ mutationFn: createAdRule, onSettled: invalidate });
}

export function useUpdateAdRuleMutation() {
  const invalidate = useInvalidateLists();
  return useMutation({ mutationFn: updateAdRule, onSettled: invalidate });
}

export function useDeleteAdRuleMutation() {
  const invalidate = useInvalidateLists();
  return useMutation({ mutationFn: deleteAdRule, onSettled: invalidate });
}
