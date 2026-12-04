import { App } from 'antd';
import { useEffect, useState } from 'react';
import { httpStatus } from '../../../features/wholesalerCabinet/lib/httpStatus';
import type { UploadItem } from '../../../features/wholesalerCabinet/lib/useDocumentUploads';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDate, tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';

export const PHONE_QUERY = '(max-width: 767.98px)';

/** «bugun, 14:35» yoki «13.01.2027, 19:40» (Toshkent vaqti). */
export function useWhen() {
  const { t } = useTranslation();
  const today = tashkentDate();
  return (iso: string | null | undefined): string => {
    if (!iso) return '—';
    const time = Date.parse(iso);
    if (Number.isNaN(time)) return '—';
    return tashkentDate(time) === today ? t('wc.profile.today', { time: tashkentClock(time) }) : tashkentDateTime(time);
  };
}

/** Har soniyada yangilanadigan «hozir» (kod taymeri, havola muddati). */
export function useNow(active = true, stepMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), stepMs);
    return () => window.clearInterval(timer);
  }, [active, stepMs]);
  return now;
}

/**
 * Xabarnomalar: telefonda tepada, kompyuterda pastda o'ngda. Taklif endpointi hali yo'q (404/405/501) — «bu amal hali
 * ishlamaydi», boshqa xato — server matni.
 */
export function useNotify() {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery(PHONE_QUERY);
  const placement = phone ? 'top' : 'bottomRight';
  return {
    success: (title: string, description?: string) => notification.success({ title, description, placement, duration: 5 }),
    failure: (error: unknown, title = t('wc.profile.actionFailed')) => {
      const status = httpStatus(error);
      if (status === 404 || status === 405 || status === 501) {
        notification.warning({ title: t('wc.profile.unavailable'), placement });
        return;
      }
      notification.error({ title, description: getApiErrorMessage(error), placement });
    },
  };
}

/** Yuklangan hujjat ID si (asos hujjat, bank xati) — tugamagan bo'lsa `null`. */
export function uploadedDocumentId(items: readonly UploadItem[]): string | null {
  for (const item of items) if (item.status === 'done') return item.document.id;
  return null;
}
