import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ListAuditSource } from '../model/moderationRulesTypes';
import {
  createBannedItem,
  createCheckItem,
  deleteBannedItem,
  deleteCheckItem,
  getBannedItems,
  getCheckItems,
  getListAudit,
  getSellerAdRules,
  updateBannedItem,
  updateCheckItem,
} from './moderationRulesApi';

export const moderationRulesKeys = {
  all: ['moderation-lists'] as const,
  banned: ['moderation-lists', 'banned'] as const,
  checklist: ['moderation-lists', 'checklist'] as const,
  audit: (source: ListAuditSource) => ['moderation-lists', 'audit', source] as const,
  sellerRules: ['affiliate', 'ad-rules'] as const,
};

/** Taqiqlangan tovarlar ro'yxati (faol yozuvlar). */
export function useBannedItemsQuery() {
  return useQuery({ queryKey: moderationRulesKeys.banned, queryFn: ({ signal }) => getBannedItems(signal), staleTime: 60_000, retry: 1 });
}

/** Reklama qoidalari (`/admin/moderation/ad-rules`) — sahifadagi ro'yxat va moderatsiyadagi «Tekshiruv» bir xil keshdan. */
export function useCheckItemsQuery() {
  return useQuery({ queryKey: moderationRulesKeys.checklist, queryFn: ({ signal }) => getCheckItems(signal), staleTime: 60_000, retry: 1 });
}

export function useListAuditQuery(source: ListAuditSource) {
  return useQuery({ queryKey: moderationRulesKeys.audit(source), queryFn: ({ signal }) => getListAudit(source, signal), retry: 1 });
}

export function useSellerAdRulesQuery() {
  return useQuery({ queryKey: moderationRulesKeys.sellerRules, queryFn: ({ signal }) => getSellerAdRules(signal), staleTime: 5 * 60_000, retry: 1 });
}

/**
 * Javobdan keyin ro'yxatlar, audit va mahsulotlar (moderatsiyadagi `banned` belgisi server hisoblaydi) qayta so'raladi;
 * kutilmaydi (oyna yopilishi va toast to'xtamasin).
 */
function useInvalidateLists() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: moderationRulesKeys.all });
    void client.invalidateQueries({ queryKey: ['admin', 'products'] });
  };
}

export function useCreateBannedMutation() {
  const invalidate = useInvalidateLists();
  return useMutation({ mutationFn: createBannedItem, onSettled: invalidate });
}

export function useUpdateBannedMutation() {
  const invalidate = useInvalidateLists();
  return useMutation({ mutationFn: updateBannedItem, onSettled: invalidate });
}

export function useDeleteBannedMutation() {
  const invalidate = useInvalidateLists();
  return useMutation({ mutationFn: deleteBannedItem, onSettled: invalidate });
}

export function useCreateCheckMutation() {
  const invalidate = useInvalidateLists();
  return useMutation({ mutationFn: createCheckItem, onSettled: invalidate });
}

export function useUpdateCheckMutation() {
  const invalidate = useInvalidateLists();
  return useMutation({ mutationFn: updateCheckItem, onSettled: invalidate });
}

export function useDeleteCheckMutation() {
  const invalidate = useInvalidateLists();
  return useMutation({ mutationFn: deleteCheckItem, onSettled: invalidate });
}
