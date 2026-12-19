import axios from 'axios';
import type { BlacklistEntry } from '../../../features/adminFraud/model/blacklistTypes';
import { getApiErrorMessage, getApiRequestId } from '../../../shared/api/apiError';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { leadNumber } from '../../../shared/lib/leadNumber';

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

/** Server xatosi: 404 — endpoint yo'q, 409 — shu qiymat allaqachon faol, 400 — server matni. */
export function blacklistErrorText(error: unknown, t: Translate): string {
  const status = axios.isAxiosError(error) ? error.response?.status : undefined;
  if (status === 404) return t('bl.error.missing');
  if (status === 409) return t('bl.error.duplicate');
  const requestId = getApiRequestId(error);
  return [`${t('bl.error.failed')} ${getApiErrorMessage(error)}`, requestId ? `${t('fr.error.code')} ${requestId}` : null].filter(Boolean).join(' · ');
}

/**
 * Sabab: avtomatik yozuvda — «2 marta rad etgan» (dalildan; server matnidagi ichki izohlar ko'rsatilmaydi), qo'lda —
 * admin yozgan sabab.
 */
export function reasonText(entry: BlacklistEntry, t: Translate): string {
  if (entry.source === 'AUTO' && entry.type === 'PHONE') return t('bl.reason.auto', { count: entry.evidence.rejections ?? 2 });
  return entry.reason;
}

export const leadsText = (entry: BlacklistEntry) => (entry.evidence.leadIds ?? []).map(leadNumber).join(', ');
