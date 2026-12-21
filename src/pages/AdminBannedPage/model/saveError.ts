import { getApiErrorMessage, getApiRequestId } from '../../../shared/api/apiError';
import { isRouteMissing } from '../../../features/moderationRules/api/moderationRulesApi';
import type { TranslationKey } from '../../../shared/i18n/translations';

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

/**
 * Saqlash xatosi: yo'l yo'q (eski backend) — server ro'yxatni hali saqlamaydi; aks holda server matni (409 «… ro‘yxatda
 * allaqachon bor», «Tizim bandini o‘chirib bo‘lmaydi …», 400 «Toifa topilmadi», 404 «… topilmadi») va so'rov kodi.
 */
export function saveErrorText(error: unknown, t: Translate): string {
  if (isRouteMissing(error)) return t('bn.error.missing');
  const requestId = getApiRequestId(error);
  return [`${t('bn.error.failed')} ${getApiErrorMessage(error)}`, requestId ? `${t('fr.error.code')} ${requestId}` : null].filter(Boolean).join(' · ');
}
