import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiKey, JournalKind, JournalPeriod, JournalQuery } from '../model/integrationTypes';
import { createApiKey, getApiKeys, getDeliveryDetail, getJournal, retryPostback, revokeApiKey, testPostback } from './integrationsApi';

export const integrationKeys = {
  all: ['affiliate', 'integrations'] as const,
  journal: (query: JournalQuery) => ['affiliate', 'integrations', 'journal', query] as const,
  journals: ['affiliate', 'integrations', 'journal'] as const,
  detail: (kind: JournalKind, id: string) => ['affiliate', 'integrations', 'detail', kind, id] as const,
  keys: ['affiliate', 'integrations', 'api-keys'] as const,
};

/** Jurnal sahifasi: filtr almashganda eski ro'yxat turadi (sakramaydi). */
export function useJournalQuery(query: JournalQuery, enabled = true) {
  return useQuery({
    queryKey: integrationKeys.journal(query),
    queryFn: ({ signal }) => getJournal(query, signal),
    placeholderData: keepPreviousData,
    enabled,
    staleTime: 15_000,
  });
}

/** Tab sanog'i («Postback · 73»): faqat sahifa va davr bo'yicha, bitta qator so'raladi. */
export function useJournalCount(kind: JournalKind, streamId: string | undefined, period: JournalPeriod, enabled = true) {
  const query: JournalQuery = { kind, page: 1, limit: 1, streamId, period };
  return useQuery({
    queryKey: integrationKeys.journal(query),
    queryFn: ({ signal }) => getJournal(query, signal),
    enabled,
    staleTime: 15_000,
    select: (page) => page.total,
  });
}

/** Qator tafsiloti — taklif (§2): 404 da qayta urinmaydi, oyna tafsilotsiz qoladi. */
export function useDeliveryDetailQuery(kind: JournalKind, id: string | null) {
  return useQuery({
    queryKey: integrationKeys.detail(kind, id ?? ''),
    queryFn: ({ signal }) => getDeliveryDetail(kind, String(id), signal),
    enabled: Boolean(id),
    retry: false,
    staleTime: 15_000,
  });
}

export function useRetryPostbackMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: retryPostback,
    onSuccess: () => client.invalidateQueries({ queryKey: integrationKeys.journals }),
  });
}

/** «Sinov postback»: natija jurnalga yoziladi — jurnal va «So‘nggi yuborishlar» yangilanadi. */
export function useTestPostbackMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: testPostback,
    onSuccess: () => client.invalidateQueries({ queryKey: integrationKeys.journals }),
  });
}

/**
 * Shu sessiyada yaratilgan kalitlar nomi: backend nomni hali saqlamaydi (taklif §6) — ro'yxat qayta kelganda ham sotuvchi
 * hozirgina yozgan nom ko'rinib tursin. Sahifa yangilansa yo'qoladi; backend `name` bersa — o'sha ustun.
 */
const sessionKeyNames = new Map<string, string>();

export function useApiKeysQuery() {
  return useQuery({
    queryKey: integrationKeys.keys,
    queryFn: ({ signal }) => getApiKeys(signal),
    staleTime: 30_000,
    select: (list) => list.map((item) => (item.name ? item : { ...item, name: sessionKeyNames.get(item.id) ?? null })),
  });
}

/**
 * Yangi kalit: ro'yxat boshiga darhol qo'shiladi (to'liq kalitsiz — u faqat oynada), keyin serverdan yangilanadi.
 * Kesh hook darajasida yangilanadi: oyna yopilib komponent ketsa ham ro'yxat to'g'ri qoladi.
 */
export function useCreateApiKeyMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: createApiKey,
    onSuccess: (created) => {
      // To'liq kalit keshga yozilmaydi — ro'yxatda faqat niqoblangan qismi.
      const listed: ApiKey = { ...created };
      delete (listed as Partial<typeof created>).key;
      if (listed.name) sessionKeyNames.set(listed.id, listed.name);
      client.setQueryData(integrationKeys.keys, (list: Awaited<ReturnType<typeof getApiKeys>> | undefined) => (list ? [listed, ...list.filter((item) => item.id !== listed.id)] : list));
      void client.invalidateQueries({ queryKey: integrationKeys.keys });
    },
  });
}

export function useRevokeApiKeyMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: revokeApiKey,
    onSuccess: (revoked) => {
      client.setQueryData(integrationKeys.keys, (list: Awaited<ReturnType<typeof getApiKeys>> | undefined) =>
        list?.map((item) => (item.id === revoked.id ? { ...item, ...revoked, name: revoked.name ?? item.name, last4: revoked.last4 ?? item.last4 } : item)));
      void client.invalidateQueries({ queryKey: integrationKeys.keys });
    },
  });
}
