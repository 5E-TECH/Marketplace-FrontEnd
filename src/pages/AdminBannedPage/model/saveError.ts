import axios from 'axios';
import { getApiErrorMessage, getApiRequestId } from '../../../shared/api/apiError';
import type { TranslationKey } from '../../../shared/i18n/translations';

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

/** Saqlash xatosi: 404 — server ro'yxatni hali saqlamaydi, 409 — takror, 400 — server matni. */
export function saveErrorText(error: unknown, t: Translate): string {
  const status = axios.isAxiosError(error) ? error.response?.status : undefined;
  if (status === 404) return t('bn.error.missing');
  if (status === 409) return t('bn.error.duplicate');
  const requestId = getApiRequestId(error);
  return [`${t('bn.error.failed')} ${getApiErrorMessage(error)}`, requestId ? `${t('fr.error.code')} ${requestId}` : null].filter(Boolean).join(' · ');
}
