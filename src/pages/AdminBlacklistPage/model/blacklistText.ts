import { getApiErrorMessage, getApiRequestId } from '../../../shared/api/apiError';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { leadNumber } from '../../../shared/lib/leadNumber';

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

/** Server xatosi — server matni («Raqam qora ro‘yxatda emas …», «Lid topilmadi», «reason kamida 3 belgi») va so'rov kodi. */
export function blacklistErrorText(error: unknown, t: Translate): string {
  const requestId = getApiRequestId(error);
  return [`${t('bl.error.failed')} ${getApiErrorMessage(error)}`, requestId ? `${t('fr.error.code')} ${requestId}` : null].filter(Boolean).join(' · ');
}

/** Rad etilgan lidlar: «#640, #812». */
export const leadsText = (ids: readonly string[]) => ids.map(leadNumber).join(', ');
