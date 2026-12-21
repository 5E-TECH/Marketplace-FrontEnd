import { getApiErrorStatus } from '../../../shared/api/apiError';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto, readDtoList } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import type {
  FraudSettingCancelResult,
  FraudSettingSetResult,
  FraudSettingState,
  FraudSettingUpdate,
  FraudSettingsCancel,
  FraudSettingsSave,
  FraudSettingsSnapshot,
} from '../model/fraudSettingsTypes';

/**
 * Firibgarlik qoidalari (FE-21) — backend BE-65 (`/admin/settings/fraud`), BE-27 moliya sozlamalari naqshida.
 * Eski backendda (endpoint yo'q) `GET` 404 — ekran kod sukutini faqat o'qish uchun ko'rsatadi (`source: 'code'`).
 * Saqlash va bekor qilishda izoh majburiy (trim, 3–500; izohsiz — 400 VALIDATION_ERROR) — audit yozuviga tushadi.
 */

/** `GET /admin/settings/fraud` — ADMIN, SUPERADMIN. 404 — endpoint yo'q (eski backend). */
export async function getFraudSettings(signal?: AbortSignal): Promise<FraudSettingsSnapshot> {
  try {
    const { data } = await httpClient.get<unknown>('/admin/settings/fraud', { signal });
    return { source: 'api', states: readDtoList<FraudSettingState>(data, ['key', 'value', 'min', 'max', 'current', 'scheduled', 'history']) };
  } catch (error) {
    if (getApiErrorStatus(error) === 404) return { source: 'code', states: [] };
    throw error;
  }
}

/** `PUT /admin/settings/fraud/{key}` — faqat SUPERADMIN; `effectiveFrom` yo'q — darhol. */
async function putFraudSetting(key: string, body: FraudSettingUpdate): Promise<FraudSettingSetResult> {
  const { data } = await httpClient.put<unknown>(`/admin/settings/fraud/${encodeURIComponent(key)}`, body, { timeout: REQUEST_TIMEOUT.action });
  return readDto<FraudSettingSetResult>(data, ['key', 'after', 'effectiveFrom']);
}

/**
 * Bir nechta qiymat — har kalitga ketma-ket `PUT` (bir xil vaqt va izoh). Biri yiqilsa to'xtaydi: oldingilari
 * saqlangan, ekran ro'yxatni qayta so'raydi [savol: bitta atomar `PUT /admin/settings/fraud` qulayroq].
 */
export async function saveFraudSettings({ changes, effectiveFrom, comment }: FraudSettingsSave): Promise<FraudSettingSetResult[]> {
  const note = comment.trim();
  const results: FraudSettingSetResult[] = [];
  for (const change of changes) {
    results.push(await putFraudSetting(change.key, { value: change.value, ...(effectiveFrom ? { effectiveFrom } : {}), comment: note }));
  }
  return results;
}

/** `POST /admin/settings/fraud/{key}/cancel` — faqat SUPERADMIN; kuchga kirgan yoki topilmasa 404; izoh majburiy. */
export async function cancelFraudSettings({ keys, effectiveFrom, comment }: FraudSettingsCancel): Promise<FraudSettingCancelResult[]> {
  const note = comment.trim();
  const results: FraudSettingCancelResult[] = [];
  for (const key of keys) {
    const { data } = await httpClient.post<unknown>(`/admin/settings/fraud/${encodeURIComponent(key)}/cancel`, { effectiveFrom, comment: note }, { timeout: REQUEST_TIMEOUT.action });
    results.push(readDto<FraudSettingCancelResult>(data, ['key', 'value', 'effectiveFrom', 'restoredValue']));
  }
  return results;
}
