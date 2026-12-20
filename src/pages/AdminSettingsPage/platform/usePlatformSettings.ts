import { useMemo } from 'react';
import { useCurrentUserQuery } from '../../../features/auth/api/useCurrentUserQuery';
import {
  useFinanceSettingsQuery,
  useLeadSettingsQuery,
  usePricingPolicyQuery,
  useSettingsAuditQuery,
} from '../../../features/platformSettings/api/platformSettingsQueries';
import { MODE_CODE, type SettingSpec } from '../../../features/platformSettings/lib/settingsCatalog';
import { historyFromAudit, inEffectEntry, scheduledGroups, type ScheduledGroup, type SettingHistoryEntry } from '../../../features/platformSettings/lib/settingsHistory';
import type { LeadSettingState, PolicyValues, SettingState } from '../../../features/platformSettings/model/platformSettingsTypes';

/**
 * Sozlamalar ekranining umumiy ma'lumoti (FE-14): narx sozlamasi (BE-09, BE-25), moliya sozlamalari (BE-27), lid
 * qoidalari (BE-48) va ularning auditi. Har qiymat — o'z manbasidan; manba yo'q bo'lsa (kalit backendda yo'q yoki eski
 * backend 404) — backend kodidagi qiymat faqat o'qish uchun.
 */
export interface PlatformSettings {
  superadmin: boolean;
  /** Rol aniqlangan va superadmin emas — «Faqat superadmin o‘zgartiradi». */
  readOnly: boolean;
  policyQuery: ReturnType<typeof usePricingPolicyQuery>;
  financeQuery: ReturnType<typeof useFinanceSettingsQuery>;
  leadsQuery: ReturnType<typeof useLeadSettingsQuery>;
  /** Lid qoidalari API si (BE-48) javob berdi. */
  leadsFromApi: boolean;
  /**
   * Lid qoidalari va qo'ng'iroq vaqti manbasi: `api` — sozlama API dan (tahrir bor); `code` — API yo'q (404, eski
   * backend), qiymatlar tizimda belgilangan, paneldan o'zgartirilmaydi; `loading` — birinchi javob kutilmoqda; `error` — xato.
   */
  leadsState: LeadsState;
  /** Amaldagi qiymat: lid qoidasida — `value` (BE-48; `current` null bo'lishi mumkin), qolganida — `current.value`. */
  valueOf: (spec: SettingSpec) => number | null;
  /** Tahrir chegarasi: lid qoidasida API dagi `min`/`max`, qolganida — katalogdagi. */
  limitsOf: (spec: SettingSpec) => SettingSpec;
  /** Qiymat API dan keladi (kalit backendda bor va 404 emas). */
  fromApi: (spec: SettingSpec) => boolean;
  editable: (spec: SettingSpec) => boolean;
  /** Kelajak vaqtga saqlash mumkin: narx sozlamasi — `scheduled` (taklif) bo'lsa; moliya va lid — ha. */
  canSchedule: (spec: SettingSpec) => boolean;
  /** Audit yuklandi (tarix va «Amalda» shundan). */
  auditReady: boolean;
  /** Audit so'rovi xato berdi — «Yuklanmoqda…» o'rniga xato holati va «Qayta urinish». */
  auditError: unknown;
  auditRetrying: boolean;
  retryAudit: () => void;
  history: (specs: readonly SettingSpec[]) => SettingHistoryEntry[];
  scheduled: (specs: readonly SettingSpec[], history: readonly SettingHistoryEntry[]) => ScheduledGroup[];
  inEffect: (history: readonly SettingHistoryEntry[]) => SettingHistoryEntry | null;
}

export type LeadsState = 'loading' | 'error' | 'code' | 'api';

const stateOf = <T extends SettingState>(states: readonly T[] | undefined, key: string): T | undefined => states?.find((state) => state.key === key);

export function usePlatformSettings(): PlatformSettings {
  const role = useCurrentUserQuery().data?.role;
  const policyQuery = usePricingPolicyQuery();
  const financeQuery = useFinanceSettingsQuery();
  const leadsQuery = useLeadSettingsQuery();
  const policyAudit = useSettingsAuditQuery('PricePolicy', 'GLOBAL');
  const financeAudit = useSettingsAuditQuery('FinanceSetting');
  const leadsFromApi = leadsQuery.data?.source === 'api';
  const leadAudit = useSettingsAuditQuery('LeadSetting', undefined, leadsFromApi);
  const policy = policyQuery.data;
  const finance = financeQuery.data;
  const leads = leadsQuery.data;
  const superadmin = role === 'SUPERADMIN';
  // Oldingi javob bo'lsa (qayta so'rov xato bergan) — shu javob bo'yicha; yo'q bo'lsa — yuklanmoqda yoki xato.
  const leadsState: LeadsState = leads ? leads.source : leadsQuery.isError ? 'error' : 'loading';

  const records = useMemo(
    () => [...(policyAudit.data ?? []), ...(financeAudit.data ?? []), ...(leadsFromApi ? (leadAudit.data ?? []) : [])],
    [policyAudit.data, financeAudit.data, leadAudit.data, leadsFromApi],
  );

  return useMemo<PlatformSettings>(() => {
    const fromApi = (spec: SettingSpec) => {
      if (spec.source === 'policy') return Boolean(policy);
      if (spec.source === 'finance') return Boolean(stateOf(finance, spec.key));
      return leadsFromApi && Boolean(stateOf(leads?.states, spec.key));
    };
    const leadState = (spec: SettingSpec): LeadSettingState | undefined => (spec.source === 'lead' && leadsFromApi ? stateOf(leads?.states, spec.key) : undefined);
    const valueOf = (spec: SettingSpec): number | null => {
      if (spec.source === 'policy') {
        if (!policy) return null;
        const key = spec.key as keyof PolicyValues;
        return key === 'deliveryMode' ? MODE_CODE[policy.deliveryMode] : policy[key];
      }
      if (spec.source === 'lead') {
        // BE-48: o'zgartirilmagan kalitda `current` null — amaldagi qiymat `value` da.
        const state = leadState(spec);
        return state ? (state.value ?? state.current?.value ?? null) : spec.codeDefault;
      }
      const state = stateOf(finance, spec.key);
      return state ? (state.current?.value ?? null) : spec.codeDefault;
    };
    const limitsOf = (spec: SettingSpec): SettingSpec => {
      const state = leadState(spec);
      return state && Number.isFinite(state.min) && Number.isFinite(state.max) ? { ...spec, min: state.min, max: state.max } : spec;
    };
    return {
      superadmin,
      readOnly: role !== undefined && !superadmin,
      policyQuery,
      financeQuery,
      leadsQuery,
      leadsFromApi,
      leadsState,
      valueOf,
      limitsOf,
      fromApi,
      editable: (spec) => superadmin && fromApi(spec),
      // Narx sozlamasi — `scheduled` (BE-25) kelganda; moliya va lid — har doim.
      canSchedule: (spec) => (spec.source === 'policy' ? Array.isArray(policy?.scheduled) : true),
      auditReady: policyAudit.isSuccess && financeAudit.isSuccess,
      auditError: (policyAudit.isError ? policyAudit.error : null) ?? (financeAudit.isError ? financeAudit.error : null),
      auditRetrying: policyAudit.isFetching || financeAudit.isFetching,
      retryAudit: () => {
        void policyAudit.refetch();
        void financeAudit.refetch();
      },
      history: (specs) => historyFromAudit(records, specs),
      scheduled: (specs, history) => scheduledGroups({
        specs,
        current: valueOf,
        states: [...(finance ?? []), ...(leadsFromApi ? (leads?.states ?? []) : [])],
        policy: policy?.scheduled ?? null,
        history,
      }),
      inEffect: (history) => inEffectEntry(history),
    };
  }, [role, superadmin, policy, finance, leads, leadsFromApi, leadsState, records, policyQuery, financeQuery, leadsQuery, policyAudit, financeAudit]);
}
