import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { TELEGRAM_LINK_POLL_MS, withTopic } from '../lib/telegramRules';
import type { TelegramConnection } from '../model/telegramTypes';
import { createTelegramLink, disconnectTelegram, getTelegramConnection, setTelegramTopic } from './telegramApi';

/**
 * Kalit `notifications` ostida emas: xabarni o'qilgan qilish (`invalidateQueries(['notifications'])`) Telegram holatini
 * qayta so'ramasin. Profil kartasi va «Bildirishnoma sozlamalari» sahifasi bitta keshdan o'qiydi.
 */
export const telegramKeys = {
  connection: ['telegram', 'connection'] as const,
  topicMutation: ['telegram', 'topic'] as const,
};

/**
 * Ulanish holati. `pollWhile` — har javobdan keyin so'raladi: true bo'lsa holat 3 soniyada qayta o'qiladi (havola oynasi
 * ochiq, botda «Start» kutilmoqda; fon tabda ham — foydalanuvchi Telegram’da). Aks holda faqat oynaga qaytganda
 * (Telegram’dan qaytdi yoki botda `/stop` yubordi) yangilanadi.
 */
export function useTelegramConnectionQuery(pollWhile?: (data: TelegramConnection | undefined) => boolean) {
  return useQuery({
    queryKey: telegramKeys.connection,
    queryFn: ({ signal }) => getTelegramConnection(signal),
    refetchInterval: (query) => (pollWhile?.(query.state.data) ? TELEGRAM_LINK_POLL_MS : false),
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: 'always',
  });
}

export function useTelegramLinkMutation() {
  return useMutation({ mutationFn: createTelegramLink });
}

export function useTelegramDisconnectMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: disconnectTelegram,
    onSuccess: (connection) => client.setQueryData(telegramKeys.connection, connection),
  });
}

/**
 * Tur belgisi: darhol almashadi (optimistik), xatoda faqat o'sha tur avvalgi holatiga qaytadi. Javob — butun holat
 * (server yozganidan keyingi).
 */
export function useTelegramTopicMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationKey: telegramKeys.topicMutation,
    mutationFn: ({ key, enabled }: { key: string; enabled: boolean }) => setTelegramTopic(key, enabled),
    onMutate: async ({ key, enabled }) => {
      await client.cancelQueries({ queryKey: telegramKeys.connection });
      const previous = client.getQueryData<TelegramConnection>(telegramKeys.connection);
      if (previous) client.setQueryData(telegramKeys.connection, withTopic(previous, key, enabled));
      return { previous, key };
    },
    onError: (_error, { key }, context) => {
      const current = client.getQueryData<TelegramConnection>(telegramKeys.connection);
      const before = context?.previous?.topics.find((topic) => topic.key === key);
      if (current && before) client.setQueryData(telegramKeys.connection, withTopic(current, key, before.enabled));
    },
    // Hali javobi kelmagan boshqa belgi bo'lsa — uning javobi (keyinroq, ikkala o'zgarish bilan) yoziladi.
    onSuccess: (connection) => {
      if (client.isMutating({ mutationKey: telegramKeys.topicMutation }) <= 1) client.setQueryData(telegramKeys.connection, connection);
    },
  });
}
