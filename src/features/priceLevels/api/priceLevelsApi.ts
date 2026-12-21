import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiErrorStatus } from '../../../shared/api/apiError';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { httpClient } from '../../../shared/api/httpClient';
import { asRecord, readItems, readText } from '../../../shared/api/responseFields';
import { getCategoryPolicy, policyKey, readLayer, readPolicyPart, type PolicyLayer, type PolicyValues } from '../../categories/api/categoryPolicyApi';
import type { LevelKind } from '../lib/levelRules';

/**
 * Narx siyosati darajalari (FE-48). Kategoriya qatlami — `categoryPolicyApi` (BE-09). Mahsulot qatlamini o'qish
 * (`GET /admin/pricing/policy/products/{id}`) va rejalashtirish (`effectiveFrom`) — taklif
 * (docs/api-taklif/fe-48-narx-darajalari.md); endpoint yo'q bo'lsa (404) mahsulot qiymatlari audit jurnalidan tiklanadi.
 */

export const levelKeys = {
  all: ['admin', 'pricing', 'levels'] as const,
  product: (id: string) => ['admin', 'pricing', 'levels', 'product', id] as const,
  audit: (entityType?: string, entityId?: string) => ['admin', 'pricing', 'levels', 'audit', entityType ?? null, entityId ?? null] as const,
};

/** `pricing.policy.update` yozuvi: daraja, oldin/keyin, izoh, kuchga kirish (taklif — rejalashtirilgan). */
export interface LevelAuditEntry {
  id: string;
  createdAt: string;
  actorId: string | null;
  actorName: string | null;
  kind: LevelKind;
  /** Kategoriya yoki mahsulot id si; global — `GLOBAL`. */
  entityId: string;
  before: Partial<PolicyValues> | null;
  after: Partial<PolicyValues> | null;
  comment: string | null;
  effectiveFrom: string | null;
}

const kindOf = (scope: unknown): LevelKind => (scope === 'CATEGORY' ? 'CATEGORY' : scope === 'PRODUCT' ? 'PRODUCT' : 'GLOBAL');
const partOrNull = (value: unknown) => (typeof value === 'object' && value !== null ? readPolicyPart(value as Record<string, unknown>) : null);

/**
 * `GET /admin/audit?action=pricing.policy.update` (BE-27): eng yangisi birinchi, 100 tagacha. Mahsulot yozuvi —
 * `entityType=Product` (gateway `setPolicy`), kategoriya va global — `PricePolicy`.
 */
export async function getLevelAudit(filter: { entityType?: string; entityId?: string } = {}, signal?: AbortSignal): Promise<LevelAuditEntry[]> {
  const { data } = await httpClient.get<unknown>('/admin/audit', {
    params: { action: 'pricing.policy.update', ...filter, page: 1, limit: 100 },
    signal,
  });
  const items = readItems(unwrapApiData(data), 'items');
  if (!items) throw new Error('Audit jurnali noto‘g‘ri formatda');
  return items.map(asRecord).flatMap((row) => {
    const meta = asRecord(row.meta);
    const id = readText(row, 'id');
    const createdAt = readText(row, 'createdAt');
    if (!id || !createdAt) return [];
    return [{
      id,
      createdAt,
      actorId: readText(row, 'actorId') || null,
      actorName: readText(row, 'actorName') || null,
      kind: kindOf(meta.scope),
      entityId: readText(row, 'entityId') || 'GLOBAL',
      before: partOrNull(meta.before),
      after: partOrNull(meta.after),
      comment: readText(meta, 'comment') || null,
      effectiveFrom: readText(meta, 'effectiveFrom') || null,
    }];
  });
}

/** Taklif: mahsulot qatlami. Endpoint yo'q (404) — `null`: qiymatlar audit jurnalidan olinadi. */
export async function getProductLayer(id: string, signal?: AbortSignal): Promise<PolicyLayer | null> {
  try {
    const { data } = await httpClient.get<unknown>(`/admin/pricing/policy/products/${encodeURIComponent(id)}`, { signal });
    return readLayer(data);
  } catch (error) {
    if (getApiErrorStatus(error) === 404) return null;
    throw error;
  }
}

/**
 * Daraja o'zgarishi: o'zgargan kalitlar (`null` — merosga), izoh — majburiy (3–500, faqat auditga; izohsiz backend 400),
 * `effectiveFrom` — taklif (backendda faqat global darajada; kategoriya va mahsulotda yuborilsa — 400).
 */
export type LevelUpdate = Partial<PolicyValues> & { comment: string; effectiveFrom?: string };

export async function saveLevel({ kind, id, body }: { kind: Exclude<LevelKind, 'GLOBAL'>; id: string; body: LevelUpdate }): Promise<void> {
  const path = kind === 'CATEGORY' ? `/admin/pricing/policy/categories/${encodeURIComponent(id)}` : `/admin/products/${encodeURIComponent(id)}/price-policy`;
  await httpClient.put(path, body);
}

export const useLevelAuditQuery = (filter: { entityType?: string; entityId?: string } = {}, enabled = true) => useQuery({
  queryKey: levelKeys.audit(filter.entityType, filter.entityId),
  queryFn: ({ signal }) => getLevelAudit(filter, signal),
  enabled,
  retry: 1,
  staleTime: 30_000,
});

/**
 * Kategoriya qatlamlari (backendda ro'yxat endpointi yo'q — har biri alohida; kalit `categoryPolicyApi` bilan bir xil,
 * kategoriyalar sahifasi bilan kesh umumiy). Biror so'rov yiqilsa — `error` (cheksiz «yuklanmoqda» emas).
 */
export function useCategoryLayersQuery(ids: readonly string[]) {
  return useQueries({
    queries: ids.map((id) => ({ queryKey: [...policyKey, 'category', id], queryFn: ({ signal }: { signal: AbortSignal }) => getCategoryPolicy(id, signal), staleTime: 5 * 60_000 })),
    combine: (results) => ({
      layers: new Map(ids.map((id, index) => [id, results[index]?.data] as const)),
      pending: results.some((result) => result.isPending),
      error: results.find((result) => result.isError)?.error ?? null,
      fetching: results.some((result) => result.isFetching),
      refetch: () => results.forEach((result) => { if (result.isError) void result.refetch(); }),
    }),
  });
}

/**
 * Mahsulot qatlamlari. Avval bitta so'rov (birinchi mahsulot): endpoint yo'q (404 → `null`) bo'lsa qolganlari
 * so'ralmaydi — qiymatlar audit jurnalidan; bor bo'lsa — har mahsulot alohida.
 */
export function useProductLayersQuery(ids: readonly string[]) {
  const probe = useProductLayerQuery(ids[0] ?? '', ids.length > 0);
  const available = probe.data !== null && probe.data !== undefined;
  const rest = available ? ids.slice(1) : [];
  return useQueries({
    queries: rest.map((id) => ({ queryKey: levelKeys.product(id), queryFn: ({ signal }: { signal: AbortSignal }) => getProductLayer(id, signal), staleTime: 60_000, retry: 1 })),
    combine: (results) => ({
      layers: new Map<string, PolicyLayer | null | undefined>([[ids[0] ?? '', probe.data], ...rest.map((id, index) => [id, results[index]?.data] as const)]),
      /** Server mahsulot qatlamini beradimi (`false` — taklif endpointi yo'q). */
      available,
      pending: (ids.length > 0 && probe.isPending) || results.some((result) => result.isPending),
    }),
  });
}

export const useProductLayerQuery = (id: string, enabled = true) => useQuery({
  queryKey: levelKeys.product(id),
  queryFn: ({ signal }) => getProductLayer(id, signal),
  enabled,
  staleTime: 60_000,
  retry: 1,
});

/**
 * Saqlashdan keyin: daraja qatlamlari, audit, mahsulot narx hisoblari va ro'yxatlari qayta so'raladi. Invalidatsiya
 * kutilmaydi — oyna yopilishi va toast so'rovlarga bog'liq bo'lmasin.
 */
export function useSaveLevelMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: saveLevel,
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ['admin', 'pricing'] });
      void client.invalidateQueries({ queryKey: ['admin', 'products'] });
      void client.invalidateQueries({ queryKey: ['admin-audit'] });
    },
  });
}

/**
 * Mahsulotning o'z qiymatlari: server qatlami (taklif) yoki — u yo'q bo'lsa — shu mahsulotning so'nggi kuchga kirgan
 * audit yozuvidagi `after` (backend `policyView`). Ikkalasi ham yo'q — hamma qiymat yuqori darajadan.
 */
export function productOwnValues(id: string, layer: PolicyLayer | null | undefined, audit: readonly LevelAuditEntry[] | undefined, now = Date.now()): { values: Partial<PolicyValues> | null; origin: 'server' | 'audit' | 'none' } {
  if (layer) return { values: layer, origin: 'server' };
  const entry = audit?.find((item) => item.kind === 'PRODUCT' && item.entityId === id && !(item.effectiveFrom && Date.parse(item.effectiveFrom) > now));
  if (entry?.after) return { values: { ...entry.after, markupCapPercent: null }, origin: 'audit' };
  return { values: null, origin: 'none' };
}
