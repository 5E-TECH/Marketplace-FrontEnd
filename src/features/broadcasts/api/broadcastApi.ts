import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto, readDtoPage } from '../../../shared/api/readDto';
import { isInProgress } from '../lib/broadcastRules';
import type { Broadcast, BroadcastInput, BroadcastPreview, BroadcastSendInput, BroadcastsPage } from '../model/broadcastTypes';

/**
 * Ommaviy xabar (BE-87, `AdminNotificationsController`): ko'rib chiqish va yuborish — faqat SUPERADMIN, tarix — ADMIN va
 * SUPERADMIN. Yuborish fonda: javobda xabar `QUEUED`, holati tarixda (`GET /admin/broadcasts`).
 */
const ITEM_KEYS = ['id', 'audience', 'segment', 'offer', 'channels', 'title', 'body', 'recipientsCount', 'sentCount', 'status', 'createdAt', 'finishedAt', 'lastError'] as const;

export async function previewBroadcast(input: BroadcastInput): Promise<BroadcastPreview> {
  const { data } = await httpClient.post<unknown>('/admin/broadcast/preview', input);
  return readDto<BroadcastPreview>(data, ['segment', 'offer', 'channels', 'title', 'body', 'recipientsCount', 'previewToken', 'smsDeferredUntil', 'smsAvailable']);
}

export async function sendBroadcast(input: BroadcastSendInput): Promise<Broadcast> {
  const { data } = await httpClient.post<unknown>('/admin/broadcast', input);
  return readDto<Broadcast>(data, ITEM_KEYS);
}

export async function getBroadcasts(params: { page: number; limit: number }, signal?: AbortSignal): Promise<BroadcastsPage> {
  const { data } = await httpClient.get<unknown>('/admin/broadcasts', { params, signal });
  return readDtoPage<BroadcastsPage>(data, ['items', 'total', 'page', 'limit', 'totalPages'], ITEM_KEYS);
}

const broadcastKeys = {
  all: ['admin', 'broadcasts'] as const,
  page: (page: number, limit: number) => ['admin', 'broadcasts', page, limit] as const,
};

/** Sukut: 60 s; yuborilayotgan xabar bo'lsa — har 5 s (yuborildi soni va holat jonli o'zgaradi). */
const IDLE_MS = 60_000;
const SENDING_MS = 5_000;

export function useBroadcastsQuery(page: number, limit: number) {
  return useQuery({
    queryKey: broadcastKeys.page(page, limit),
    queryFn: ({ signal }) => getBroadcasts({ page, limit }, signal),
    placeholderData: keepPreviousData,
    refetchInterval: (query) => (query.state.data?.items.some((item) => isInProgress(item.status)) ? SENDING_MS : IDLE_MS),
    retry: 1,
  });
}

export const usePreviewBroadcastMutation = () => useMutation({ mutationFn: previewBroadcast });

/** Yuborildi — tarix qayta so'raladi (yangi xabar tepada, `QUEUED`). */
export function useSendBroadcastMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: sendBroadcast,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: broadcastKeys.all });
    },
  });
}
