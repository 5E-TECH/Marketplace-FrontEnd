import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAppSelector } from '../../../app/store/hooks';
import { useLiveQuery } from '../../../shared/api/liveQuery';
import type { NotificationsPage } from '../model/notificationTypes';
import { getNotifications, markAllNotificationsRead, markNotificationRead } from './notificationApi';

const notificationKeys = { all: ['notifications'] as const };
const LIST = { page: 1, limit: 20 };
const LIST_KEY = [...notificationKeys.all, LIST] as const;
/** Yangilanish oralig'i (umumiy-bildirishnomalar holatlari: «60 s da o‘zi urinadi»). */
export const NOTIFICATIONS_POLL_MS = 60_000;

/**
 * Oxirgi 20 ta bildirishnoma va o'qilmaganlar soni — faqat joriy foydalanuvchiniki (`GET /notifications`, foydalanuvchi
 * tokendan; ID parametri yo'q). Jonli so'rov (FE-02 `useLiveQuery`): minutiga bir yangilanadi, fon tabda ham.
 * Sessiya tugagan bo'lsa («Sessiya tugadi» oynasi) qayta kirilguncha so'ralmaydi: keyin ochilgan blok (bosh
 * sahifadagi «Bugungi xabarlar») xato holatdagi so'rovni qayta yubormaydi — 401 → refresh aylanishi takrorlanmaydi.
 */
export const useNotificationsQuery = (enabled: boolean) => {
  const sessionExpired = useAppSelector((state) => state.auth.sessionExpired);
  return useLiveQuery({
    queryKey: LIST_KEY,
    queryFn: ({ signal }) => getNotifications(LIST, signal),
    enabled: enabled && !sessionExpired,
    intervalMs: NOTIFICATIONS_POLL_MS,
    refetchOnWindowFocus: true,
  });
};

/** Bitta so'rovda eng ko'p xabar (backend `NotificationsQueryDto.limit` ≤ 100). */
const ANNOUNCEMENTS_LIMIT = 100;

/**
 * Sotuvchi «E’lonlar» tabi: backendda tur bo'yicha filtr yo'q (`GET /notifications` — faqat `page`, `limit`,
 * `unreadOnly`; boshqa parametr — 400), shuning uchun xabarlar 100 tadan olinadi va `broadcast` turi ajratiladi.
 * Eskiroq e’lonlar — keyingi sahifa («Oldingi xabarlar»). Kalit `notifications` ostida: o'qilgan qilinganda
 * (`invalidateQueries(['notifications'])`) bu ro'yxat ham yangilanadi.
 */
export const useAnnouncementsQuery = (enabled: boolean) => {
  const sessionExpired = useAppSelector((state) => state.auth.sessionExpired);
  return useInfiniteQuery({
    queryKey: [...notificationKeys.all, 'announcements'] as const,
    queryFn: ({ pageParam, signal }) => getNotifications({ page: pageParam, limit: ANNOUNCEMENTS_LIMIT }, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.limit < last.total ? last.page + 1 : undefined),
    enabled: enabled && !sessionExpired,
    staleTime: 30_000,
  });
};

/** Keshdagi ro'yxatni o'zgartirish: bosilgan xabar darhol o'qilgan, son kamayadi (TC2); xatoda — avvalgi holat. */
function useOptimisticRead<T>(mutationFn: (value: T) => Promise<void>, apply: (page: NotificationsPage, value: T) => NotificationsPage) {
  const client = useQueryClient();
  return useMutation({
    mutationFn,
    onMutate: async (value: T) => {
      await client.cancelQueries({ queryKey: notificationKeys.all });
      const previous = client.getQueryData<NotificationsPage>(LIST_KEY);
      if (previous) client.setQueryData<NotificationsPage>(LIST_KEY, apply(previous, value));
      return { previous };
    },
    onError: (_error, _value, context) => {
      if (context?.previous) client.setQueryData(LIST_KEY, context.previous);
    },
    // Hook darajasida: panel yopilib, komponent ketsa ham keyingi so'rov serverdagi sonni oladi.
    onSettled: () => client.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

export const useMarkNotificationReadMutation = () => useOptimisticRead(markNotificationRead, (page, id: string) => {
  const target = page.items.find((item) => item.id === id);
  if (!target || target.isRead) return page;
  return {
    ...page,
    unreadCount: Math.max(0, page.unreadCount - 1),
    items: page.items.map((item) => (item.id === id ? { ...item, isRead: true } : item)),
  };
});

export const useMarkAllNotificationsReadMutation = () => useOptimisticRead(markAllNotificationsRead, (page) => ({
  ...page,
  unreadCount: 0,
  items: page.items.map((item) => (item.isRead ? item : { ...item, isRead: true })),
}));
