import { getApiErrorStatus } from '../../../shared/api/apiError';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto, readDtoList } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import type {
  FraudSettingSetResult,
  FraudSettingState,
  FraudSettingValue,
  FraudSettingsCancel,
  FraudSettingsSave,
  FraudSettingsSnapshot,
} from '../model/fraudSettingsTypes';

/**
 * Firibgarlik qoidalari (FE-21) — taklif endpointlari (docs/api-taklif/fe-21-sozlamalar.md), BE-27 moliya
 * sozlamalari naqshida. Backendda hozir chegaralar kodda: `GET` 404 bo'lsa ekran kod standartlarini faqat
 * o'qish uchun ko'rsatadi (`source: 'code'`).
 */

/** `GET /admin/settings/fraud` — ADMIN, SUPERADMIN. 404 — endpoint hali yo'q. */
export async function getFraudSettings(signal?: AbortSignal): Promise<FraudSettingsSnapshot> {
  try {
    const { data } = await httpClient.get<unknown>('/admin/settings/fraud', { signal });
    return { source: 'api', states: readDtoList<FraudSettingState>(data, ['key', 'current', 'scheduled', 'history']) };
  } catch (error) {
    if (getApiErrorStatus(error) === 404) return { source: 'code', states: [] };
    throw error;
  }
}

/** `PUT /admin/settings/fraud/{key}` — faqat SUPERADMIN; `effectiveFrom` yo'q — darhol. */
async function putFraudSetting(key: string, body: { value: number; effectiveFrom?: string; comment?: string }): Promise<FraudSettingSetResult> {
  const { data } = await httpClient.put<unknown>(`/admin/settings/fraud/${encodeURIComponent(key)}`, body, { timeout: REQUEST_TIMEOUT.action });
  return readDto<FraudSettingSetResult>(data, ['key', 'after', 'effectiveFrom']);
}

/**
 * Bir nechta qiymat — har kalitga ketma-ket `PUT` (bir xil vaqt va izoh). Biri yiqilsa to'xtaydi: oldingilari
 * saqlangan, ekran ro'yxatni qayta so'raydi [savol: bitta atomar `PUT /admin/settings/fraud` qulayroq].
 */
export async function saveFraudSettings({ changes, effectiveFrom, comment }: FraudSettingsSave): Promise<FraudSettingSetResult[]> {
  const note = comment?.trim();
  const results: FraudSettingSetResult[] = [];
  for (const change of changes) {
    results.push(await putFraudSetting(change.key, { value: change.value, ...(effectiveFrom ? { effectiveFrom } : {}), ...(note ? { comment: note } : {}) }));
  }
  return results;
}

/** `POST /admin/settings/fraud/{key}/cancel` — faqat SUPERADMIN; kuchga kirgan yoki topilmasa 404. */
export async function cancelFraudSettings({ keys, effectiveFrom, comment }: FraudSettingsCancel): Promise<FraudSettingValue[]> {
  const note = comment?.trim();
  const results: FraudSettingValue[] = [];
  for (const key of keys) {
    const { data } = await httpClient.post<unknown>(`/admin/settings/fraud/${encodeURIComponent(key)}/cancel`, { effectiveFrom, ...(note ? { comment: note } : {}) }, { timeout: REQUEST_TIMEOUT.action });
    results.push(readDto<FraudSettingValue>(data, ['value', 'effectiveFrom']));
  }
  return results;
}
