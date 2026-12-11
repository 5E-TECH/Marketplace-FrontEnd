import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PolicyPreviewInput } from '../model/platformSettingsTypes';
import {
  addElchiTariff,
  cancelElchiTariff,
  cancelFinanceSetting,
  cancelLeadSetting,
  cancelPolicySchedule,
  getElchiTariffs,
  getFinanceSettings,
  getLeadSettings,
  getPricingPolicy,
  getSettingsAudit,
  previewPricingPolicy,
  saveFinanceSetting,
  saveLeadSetting,
  savePricingPolicy,
  updateElchiTariff,
} from './platformSettingsApi';

/**
 * Kalitlar `['admin', 'pricing', …]` ostida: saqlashdan keyin kategoriyalar sahifasining narx qatlamlari
 * (`categoryPolicyApi`, boshqa shakl — alohida kalit) ham yangilanadi; mahsulot narxi hisoblari ham qayta so'raladi.
 */
export const platformSettingsKeys = {
  policy: ['admin', 'pricing', 'settings-policy'] as const,
  tariffs: ['admin', 'pricing', 'elchi-tariffs'] as const,
  preview: (input: PolicyPreviewInput) => ['admin', 'pricing', 'policy-preview', input] as const,
  finance: ['admin', 'finance', 'settings'] as const,
  leads: ['admin', 'settings', 'leads'] as const,
  audit: (entityType: string, entityId?: string) => ['admin-audit', 'settings', entityType, entityId ?? null] as const,
};

export const usePricingPolicyQuery = () => useQuery({ queryKey: platformSettingsKeys.policy, queryFn: ({ signal }) => getPricingPolicy(signal), retry: 1, staleTime: 30_000 });

export const useElchiTariffsQuery = () => useQuery({ queryKey: platformSettingsKeys.tariffs, queryFn: ({ signal }) => getElchiTariffs(signal), retry: 1, staleTime: 30_000 });

export const useFinanceSettingsQuery = () => useQuery({ queryKey: platformSettingsKeys.finance, queryFn: ({ signal }) => getFinanceSettings(signal), retry: 1, staleTime: 30_000 });

/** 404 (`code`) — qayta so'ralmaydi: qiymatlar backend kodida. */
export const useLeadSettingsQuery = () => useQuery({ queryKey: platformSettingsKeys.leads, queryFn: ({ signal }) => getLeadSettings(signal), retry: 1, staleTime: 30_000 });

export const useSettingsAuditQuery = (entityType: string, entityId?: string, enabled = true) => useQuery({
  queryKey: platformSettingsKeys.audit(entityType, entityId),
  queryFn: ({ signal }) => getSettingsAudit(entityType, entityId, signal),
  enabled,
  retry: 1,
  staleTime: 30_000,
});

/** Ta'sir hisobi: maydon o'zgarganda yangi so'rov; oldingi natija ko'rinib turadi (jadval sakramaydi). */
export const usePolicyPreviewQuery = (input: PolicyPreviewInput | null) => useQuery({
  queryKey: platformSettingsKeys.preview(input ?? { samples: [] }),
  queryFn: ({ signal }) => previewPricingPolicy(input as PolicyPreviewInput, signal),
  enabled: input !== null,
  placeholderData: keepPreviousData,
  retry: false,
  staleTime: 60_000,
});

/**
 * Saqlash yoki bekor qilishdan keyin: qiymatlar, audit (tarix) va narx hisoblari yangilanadi. Invalidatsiya
 * kutilmaydi — oyna yopilishi va toast so'rovlarga bog'liq bo'lmasin (FE-21 dagi saboq).
 */
function useSettingsInvalidation() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: ['admin', 'pricing'] });
    void client.invalidateQueries({ queryKey: platformSettingsKeys.finance });
    void client.invalidateQueries({ queryKey: platformSettingsKeys.leads });
    void client.invalidateQueries({ queryKey: ['admin-audit'] });
    void client.invalidateQueries({ queryKey: ['admin', 'products'] });
  };
}

/** Bir nechta manbaga ketma-ket yozish (bitta saqlash) — biri yiqilsa qolgani yuborilmaydi; ro'yxat qayta so'raladi. */
export function useSettingsMutation<T>(mutationFn: (input: T) => Promise<unknown>) {
  const invalidate = useSettingsInvalidation();
  return useMutation({ mutationFn, onSettled: invalidate });
}

export const settingsWriters = {
  savePricingPolicy,
  cancelPolicySchedule,
  saveFinanceSetting,
  cancelFinanceSetting,
  saveLeadSetting,
  cancelLeadSetting,
  addElchiTariff,
  updateElchiTariff,
  cancelElchiTariff,
};
