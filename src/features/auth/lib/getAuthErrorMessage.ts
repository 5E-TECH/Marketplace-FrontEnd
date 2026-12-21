import axios from 'axios';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { activeLanguage } from '../../../shared/i18n/activeLanguage';
import { translate } from '../../../shared/i18n/useTranslation';

/**
 * FAQAT login/registratsiya formalari uchun — ma'lumot sahifalarida
 * `getApiErrorMessage` ishlating (aks holda har qanday 403 "kabinetga kirish
 * mumkin emas" bo'lib chiqadi va serverning aniq sababi yo'qoladi).
 *
 * Login/registratsiya formalari uchun xabar. 401 va 403 da serverning matni
 * emas, aniq va bir xil xabar ko'rsatiladi (foydalanuvchi mavjudligini
 * oshkor qilmaslik uchun). Qolgan holatlarda umumiy xato ishlovchisi —
 * u `errorCode` ni hisobga oladi.
 */
export function getAuthErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;

    // Interfeys tilida (FE-65).
    if (status === 401) return translate(activeLanguage(), 'login.invalidCredentials');
    if (status === 403) return translate(activeLanguage(), 'apiError.roleDenied');
  }

  return getApiErrorMessage(error);
}

export function getApiFieldErrors(error: unknown): Array<{ name: string; errors: string[] }> {
  if (!axios.isAxiosError(error)) return [];
  const data: unknown = error.response?.data as unknown;
  if (typeof data !== 'object' || data === null || !('details' in data) || !Array.isArray(data.details)) return [];

  const details: unknown[] = data.details;
  return details.flatMap((detail: unknown) => {
    if (typeof detail !== 'object' || detail === null) return [];
    const record = detail as Record<string, unknown>;
    const field = typeof record.field === 'string' ? record.field.trim() : '';
    const message = typeof record.error === 'string' ? record.error.trim() : '';
    return field && message ? [{ name: field, errors: [message] }] : [];
  });
}
