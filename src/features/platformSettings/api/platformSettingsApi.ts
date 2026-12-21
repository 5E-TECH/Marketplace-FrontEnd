import { getApiErrorStatus } from '../../../shared/api/apiError';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto, readDtoList } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { asRecord, readItems, readText } from '../../../shared/api/responseFields';
import type {
  ElchiTariffInput,
  ElchiTariffRow,
  FinanceSettingKey,
  FinanceSettingSetResult,
  FinanceSettingUpdate,
  LeadSettingCancel,
  LeadSettingState,
  LeadSettingUpdate,
  LeadSettingsSnapshot,
  PolicyPreview,
  PolicyPreviewInput,
  PolicyPreviewItem,
  PolicyScheduled,
  PolicyUpdate,
  PolicyValues,
  PricingPolicy,
  SettingState,
  SettingValue,
  SettingsAuditRecord,
} from '../model/platformSettingsTypes';

/**
 * Sozlamalar ekrani API si (FE-14): BE-09 narx sozlamasi va Elchi tarifi, BE-27 moliya sozlamalari va audit, BE-25
 * narx sozlamasini rejalashtirish (`effectiveFrom`, `scheduled`, `…/policy/scheduled/cancel`), ta'sir hisobi
 * (`…/policy/preview`), kelgusi Elchi tarifini tuzatish va bekor qilish (`…/elchi-tariffs/{id}`, `…/{id}/cancel`),
 * BE-48 lid qoidalari (`/admin/settings/leads`). Yozishda izoh majburiy (BE-27 QA, backend 0f38b17) — faqat kelgusi
 * tarifni bekor qilishda ixtiyoriy. Eski backend (BE-25/BE-48 gacha, 404) uchun zaxira yo'llar qoldirilgan.
 */

const numberOrNull = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const POLICY_NUMBERS = ['kSale70', 'kSale100', 'targetMargin', 'taxRate', 'paymentRate', 'callCenterFee', 'affiliateCoef', 'adCost', 'markupCapPercent', 'visibleCenter', 'visibleAddress'] as const;

const modeOf = (value: unknown): PolicyValues['deliveryMode'] | null => (value === 'SEPARATE' || value === 'PARTIAL' || value === 'FREE' ? value : null);

/** Qisman qiymatlar (rejalashtirilgan yozuv, audit `before/after`): `numeric` ustunlar satr bo'lib kelishi mumkin. */
export function readPolicyValues(value: unknown): Partial<PolicyValues> {
  const raw = asRecord(value);
  const values: Partial<PolicyValues> = {};
  for (const key of POLICY_NUMBERS) {
    const number = numberOrNull(raw[key]);
    if (number !== null) values[key] = number;
  }
  const mode = modeOf(raw.deliveryMode);
  if (mode) values.deliveryMode = mode;
  return values;
}

function readScheduled(value: unknown): PolicyScheduled[] | null {
  if (!Array.isArray(value)) return null;
  return value.map((item) => {
    const raw = asRecord(item);
    const effectiveFrom = readText(raw, 'effectiveFrom');
    if (!effectiveFrom) throw new Error('Rejalashtirilgan sozlama noto‘g‘ri formatda');
    return {
      values: readPolicyValues(raw.values),
      effectiveFrom,
      changedBy: readText(raw, 'changedBy') || null,
      changedByName: readText(raw, 'changedByName') || null,
      comment: readText(raw, 'comment') || null,
      createdAt: readText(raw, 'createdAt') || null,
    };
  });
}

/** `GET /admin/pricing/policy` — global daraja (ADMIN, SUPERADMIN). Global sozlamada bo'sh maydon bo'lmaydi. */
export async function getPricingPolicy(signal?: AbortSignal): Promise<PricingPolicy> {
  const { data } = await httpClient.get<unknown>('/admin/pricing/policy', { signal });
  const raw = readDto<Record<string, unknown>>(data, ['kSale70', 'targetMargin', 'deliveryMode', 'visibleCenter']);
  const values = readPolicyValues(raw);
  const missing = [...POLICY_NUMBERS, 'deliveryMode' as const].filter((key) => values[key] === undefined);
  if (missing.length > 0) throw new Error('Narx sozlamasi to‘liq emas');
  return {
    ...(values as PolicyValues),
    updatedBy: readText(raw, 'updatedBy') || null,
    updatedAt: readText(raw, 'updatedAt') || null,
    scheduled: readScheduled(raw.scheduled),
  };
}

/**
 * `PUT /admin/pricing/policy` — faqat SUPERADMIN; izoh majburiy; `effectiveFrom` (kelajak) — rejalashtiriladi, o'tgan —
 * 400, shu vaqtga bor — 409. Javob — yangi global sozlama.
 */
export async function savePricingPolicy(body: PolicyUpdate): Promise<void> {
  await httpClient.put<unknown>('/admin/pricing/policy', body, { timeout: REQUEST_TIMEOUT.action });
}

/** `POST /admin/pricing/policy/scheduled/cancel` (204) — hali kuchga kirmagan rejalashtirilgan sozlamani bekor qilish. */
export async function cancelPolicySchedule(body: { effectiveFrom: string; comment: string }): Promise<void> {
  await httpClient.post<unknown>('/admin/pricing/policy/scheduled/cancel', body, { timeout: REQUEST_TIMEOUT.action });
}

/**
 * `POST /admin/pricing/policy/preview` — tahrirdagi qiymatlar bilan namunalar hisobi (saqlanmaydi). Hisob faqat
 * serverda (BE-09 kalkulyatori); endpoint yo'q bo'lsa (404, eski backend) — `null`, ekran jadvalni «—» bilan ko'rsatadi.
 */
export async function previewPricingPolicy(input: PolicyPreviewInput, signal?: AbortSignal): Promise<PolicyPreview> {
  try {
    const { data } = await httpClient.post<unknown>('/admin/pricing/policy/preview', input, { signal, timeout: REQUEST_TIMEOUT.action });
    const items = readItems(unwrapApiData(data), 'items');
    if (!items) throw new Error('Ta’sir hisobi noto‘g‘ri formatda');
    return { items: items.map((item) => readDto<PolicyPreviewItem>(item, ['basePrice', 'affiliateFee', 'deliveryMode', 'calculation', 'evaluation', 'modes'])) };
  } catch (error) {
    if (getApiErrorStatus(error) === 404) return null;
    throw error;
  }
}

/** `GET /admin/pricing/elchi-tariffs` — tarix, yangisi birinchi (ADMIN, FINANCE, SUPERADMIN). */
export async function getElchiTariffs(signal?: AbortSignal): Promise<ElchiTariffRow[]> {
  const { data } = await httpClient.get<unknown>('/admin/pricing/elchi-tariffs', { signal });
  const rows = readItems(unwrapApiData(data));
  if (!rows) throw new Error('Elchi tariflari noto‘g‘ri formatda');
  return rows.map(asRecord).filter((row) => row.isDeleted !== true).map((row) => {
    const centerBase = numberOrNull(row.centerBase);
    const baseWeightGrams = numberOrNull(row.baseWeightGrams);
    const perExtraKg = numberOrNull(row.perExtraKg);
    const addressExtra = numberOrNull(row.addressExtra);
    const effectiveFrom = readText(row, 'effectiveFrom');
    if (centerBase === null || baseWeightGrams === null || perExtraKg === null || addressExtra === null || !effectiveFrom) {
      throw new Error('Elchi tarifi noto‘g‘ri formatda');
    }
    return {
      id: readText(row, 'id'),
      centerBase,
      baseWeightGrams,
      perExtraKg,
      addressExtra,
      effectiveFrom,
      createdBy: readText(row, 'createdBy') || null,
      createdAt: readText(row, 'createdAt') || null,
    };
  });
}

/**
 * `POST /admin/pricing/elchi-tariffs` — faqat SUPERADMIN; izoh majburiy; yangi qator qo'shiladi, eskisi o'zgarmaydi
 * (NRX-7); o'tgan vaqt (1 daqiqadan ko'p) — 400.
 */
export async function addElchiTariff(body: ElchiTariffInput): Promise<void> {
  await httpClient.post<unknown>('/admin/pricing/elchi-tariffs', body, { timeout: REQUEST_TIMEOUT.action });
}

/** `PUT /admin/pricing/elchi-tariffs/{id}` (204) — hali kuchga kirmagan tarifni tuzatish; izoh majburiy, kuchga kirgani — 409. */
export async function updateElchiTariff(id: string, body: ElchiTariffInput): Promise<void> {
  await httpClient.put<unknown>(`/admin/pricing/elchi-tariffs/${encodeURIComponent(id)}`, body, { timeout: REQUEST_TIMEOUT.action });
}

/** `POST /admin/pricing/elchi-tariffs/{id}/cancel` (204) — kelgusi tarifni bekor qilish; izoh ixtiyoriy (berilsa 3–500). */
export async function cancelElchiTariff(id: string, body: { comment?: string }): Promise<void> {
  await httpClient.post<unknown>(`/admin/pricing/elchi-tariffs/${encodeURIComponent(id)}/cancel`, body, { timeout: REQUEST_TIMEOUT.action });
}

/** `GET /admin/finance/settings` (BE-27) — FINANCE, ADMIN, SUPERADMIN. */
export async function getFinanceSettings(signal?: AbortSignal): Promise<SettingState[]> {
  const { data } = await httpClient.get<unknown>('/admin/finance/settings', { signal });
  return readDtoList<SettingState>(data, ['key', 'current', 'scheduled', 'history']);
}

/** `PUT /admin/finance/settings/{key}` — faqat SUPERADMIN; izoh majburiy; o'tgan vaqt — 400; shu vaqtga bor — 409. */
export async function saveFinanceSetting(key: FinanceSettingKey, body: FinanceSettingUpdate): Promise<FinanceSettingSetResult> {
  const { data } = await httpClient.put<unknown>(`/admin/finance/settings/${encodeURIComponent(key)}`, body, { timeout: REQUEST_TIMEOUT.action });
  return readDto<FinanceSettingSetResult>(data, ['key', 'after', 'effectiveFrom']);
}

/** `POST /admin/finance/settings/{key}/cancel` — rejalashtirilganni bekor qilish; kuchga kirgan bo'lsa 404. */
export async function cancelFinanceSetting(key: FinanceSettingKey, body: { effectiveFrom: string; comment: string }): Promise<SettingValue> {
  const { data } = await httpClient.post<unknown>(`/admin/finance/settings/${encodeURIComponent(key)}/cancel`, body, { timeout: REQUEST_TIMEOUT.action });
  return readDto<SettingValue>(data, ['value', 'effectiveFrom']);
}

/**
 * `GET /admin/settings/leads` (BE-48) — ADMIN, SUPERADMIN. Amaldagi qiymat `value` da (`current` null bo'lishi mumkin).
 * 404 (BE-48 gacha bo'lgan backend) — qiymatlar backend kodida, faqat o'qish.
 */
export async function getLeadSettings(signal?: AbortSignal): Promise<LeadSettingsSnapshot> {
  try {
    const { data } = await httpClient.get<unknown>('/admin/settings/leads', { signal });
    return { source: 'api', states: readDtoList<LeadSettingState>(data, ['key', 'value', 'min', 'max', 'scheduled', 'history']) };
  } catch (error) {
    if (getApiErrorStatus(error) === 404) return { source: 'code', states: [] };
    throw error;
  }
}

/**
 * `PUT /admin/settings/leads/{key}` — faqat SUPERADMIN; izoh majburiy; chegaradan tashqari — 400 (xabar kalit nomi
 * bilan), o'tgan vaqt — 400, shu vaqtga bor — 409.
 */
export async function saveLeadSetting(key: string, body: LeadSettingUpdate): Promise<void> {
  await httpClient.put<unknown>(`/admin/settings/leads/${encodeURIComponent(key)}`, body, { timeout: REQUEST_TIMEOUT.action });
}

/** `POST /admin/settings/leads/{key}/cancel` — rejalashtirilganni bekor qilish; izoh majburiy; kuchga kirgan bo'lsa 404. */
export async function cancelLeadSetting(key: string, body: LeadSettingCancel): Promise<void> {
  await httpClient.post<unknown>(`/admin/settings/leads/${encodeURIComponent(key)}/cancel`, body, { timeout: REQUEST_TIMEOUT.action });
}

/**
 * `GET /admin/audit?entityType=…&entityId=…` (BE-27): sozlama o'zgarishlari tarixi — yangisi birinchi. 100 tagacha
 * yozuv (bo'lim tarixi uchun yetadi; to'liq jurnal — «Audit jurnali» sahifasida).
 */
export async function getSettingsAudit(entityType: string, entityId?: string, signal?: AbortSignal): Promise<SettingsAuditRecord[]> {
  const { data } = await httpClient.get<unknown>('/admin/audit', {
    params: { entityType, ...(entityId ? { entityId } : {}), page: 1, limit: 100 },
    signal,
  });
  const items = readItems(unwrapApiData(data), 'items');
  if (!items) throw new Error('Audit jurnali noto‘g‘ri formatda');
  return items.map((item) => {
    const row = asRecord(item);
    const id = readText(row, 'id');
    const createdAt = readText(row, 'createdAt');
    const action = readText(row, 'action');
    if (!id || !createdAt || !action) throw new Error('Audit yozuvi noto‘g‘ri formatda');
    return {
      id,
      createdAt,
      actorId: readText(row, 'actorId') || null,
      actorName: readText(row, 'actorName') || null,
      action,
      entityType: readText(row, 'entityType'),
      entityId: readText(row, 'entityId') || null,
      meta: asRecord(row.meta),
    };
  });
}
