import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useLiveQuery } from '../../../shared/api/liveQuery';
import { shortPersonName } from '../../../shared/lib/personName';
import { getAdminProducts } from '../../adminProducts/api/adminProductsApi';
import { getAccountsPage, getStaff } from '../../staff/api/staffApi';
import { getSupervisorTeam } from '../../staff/api/supervisorTeamApi';
import type { MetricsQuery } from '../model/metricsTypes';
import { getLiveSummary } from './liveApi';
import {
  getAffiliateBalances,
  getAffiliateMetrics,
  getOfferRefusals,
  getOfferRegions,
  getPlatformMetrics,
  getStreamMetrics,
  getSupervisorMetrics,
  getVariantReport,
} from './metricsApi';

export const metricsKeys = {
  all: ['admin-metrics'] as const,
  platform: (query: MetricsQuery) => ['admin-metrics', 'platform', query] as const,
  affiliates: (query: object) => ['admin-metrics', 'affiliates', query] as const,
  supervisor: (query: MetricsQuery) => ['admin-metrics', 'supervisor', query] as const,
  streams: (query: object) => ['admin-metrics', 'streams', query] as const,
  refusals: (query: object) => ['admin-metrics', 'refusals', query] as const,
  regions: (query: object) => ['admin-metrics', 'regions', query] as const,
  balances: ['admin-metrics', 'balances'] as const,
  variant: (query: object) => ['admin-metrics', 's1-s3', query] as const,
  live: ['admin-metrics', 'live'] as const,
  names: (kind: string) => ['admin-metrics', 'names', kind] as const,
};

/**
 * Ko'rsatkichlar «real vaqtda» (ADM-5): har daqiqada qayta so'raladi; aloqa uzilsa karkas banneri va sahifadagi
 * «Oxirgi yangilanish · 14:31». Davr almashsa eski sonlar yangisi kelguncha qoladi (sakramasin).
 */
export const METRICS_LIVE_MS = 60_000;
/** «Hozir» — navbat va operatorlar har 15 soniyada. */
export const NOW_LIVE_MS = 15_000;

export const usePlatformMetricsQuery = (query: MetricsQuery, enabled = true) => useLiveQuery({
  queryKey: metricsKeys.platform(query),
  queryFn: ({ signal }) => getPlatformMetrics(query, signal),
  intervalMs: METRICS_LIVE_MS,
  placeholderData: keepPreviousData,
  enabled,
});

export const useAffiliateMetricsQuery = (query: Omit<MetricsQuery, 'groupBy'> & { productId?: string; affiliateStatus?: string }) => useLiveQuery({
  queryKey: metricsKeys.affiliates(query),
  queryFn: ({ signal }) => getAffiliateMetrics(query, signal),
  intervalMs: METRICS_LIVE_MS,
  placeholderData: keepPreviousData,
});

export const useSupervisorMetricsQuery = (query: MetricsQuery, enabled = true) => useLiveQuery({
  queryKey: metricsKeys.supervisor(query),
  queryFn: ({ signal }) => getSupervisorMetrics(query, signal),
  intervalMs: METRICS_LIVE_MS,
  placeholderData: keepPreviousData,
  enabled,
});

export const useLiveSummaryQuery = () => useLiveQuery({
  queryKey: metricsKeys.live,
  queryFn: ({ signal }) => getLiveSummary(signal),
  intervalMs: NOW_LIVE_MS,
});

export const useStreamMetricsQuery = (query: { from: string; to: string; affiliateId: string } | null) => useQuery({
  queryKey: metricsKeys.streams(query ?? {}),
  queryFn: ({ signal }) => getStreamMetrics(query!, signal),
  enabled: Boolean(query),
});

export const useOfferRefusalsQuery = (query: { from: string; to: string; productId: string } | null) => useQuery({
  queryKey: metricsKeys.refusals(query ?? {}),
  queryFn: ({ signal }) => getOfferRefusals(query!, signal),
  enabled: Boolean(query),
});

export const useOfferRegionsQuery = (query: { from: string; to: string; productId: string } | null) => useQuery({
  queryKey: metricsKeys.regions(query ?? {}),
  queryFn: ({ signal }) => getOfferRegions(query!, signal),
  enabled: Boolean(query),
});

export const useAffiliateBalancesQuery = () => useLiveQuery({
  queryKey: metricsKeys.balances,
  queryFn: ({ signal }) => getAffiliateBalances(signal),
  intervalMs: METRICS_LIVE_MS,
});

export const useVariantReportQuery = (query: { from: string; to: string; productId?: string } | null) => useQuery({
  queryKey: metricsKeys.variant(query ?? {}),
  queryFn: ({ signal }) => getVariantReport(query!, signal),
  enabled: Boolean(query),
  placeholderData: keepPreviousData,
});

// ── Nomlar: BE-46 qatorida faqat ID (taklif `name`); kelmasa — ro'yxatlardan ──

export type NameMap = ReadonlyMap<string, string>;

/** Sotuvchilar: `GET /admin/users?role=AFFILIATE` (birinchi 100 tasi) — «Kamola N.», chora (taklif `sanction`) va jami soni («41 tadan»). */
export const useAffiliateNamesQuery = (enabled: boolean) => useQuery({
  queryKey: metricsKeys.names('AFFILIATE'),
  queryFn: async ({ signal }) => {
    const page = await getAccountsPage({ role: 'AFFILIATE', page: 1, limit: 100 }, signal);
    const sanctions = new Map(page.items.flatMap((item) => (item.sanction ? [[item.id, item.sanction.kind] as const] : [])));
    const names: NameMap = new Map(page.items.map((item) => [item.id, shortPersonName(item.name || item.code)]));
    return { names, sanctions, total: page.total };
  },
  enabled,
  staleTime: 5 * 60_000,
});

/** Offerlar: `GET /admin/products?status=ACTIVE` (birinchi 100 tasi) — nom va sotuv narxi; statistikasiz offer ham ko'rinsin. */
export const useProductNamesQuery = (enabled: boolean) => useQuery({
  queryKey: metricsKeys.names('OFFER'),
  queryFn: async ({ signal }) => {
    const page = await getAdminProducts({ tab: 'ACTIVE', search: '', page: 1, limit: 100 }, signal);
    return new Map(page.items.map((item) => [item.id, { name: item.name, price: item.price }]));
  },
  enabled,
  staleTime: 5 * 60_000,
});

/** Operatorlar jamoasi: ism, faol ro'yxat (bugun ishlamaganlar «—» bilan) va bloklanganlar («bloklangan Kamron D. kirmaydi»). */
export interface OperatorRoster {
  names: NameMap;
  active: string[];
  blocked: string[];
  /** FE-32: nazoratchilar (admin ko'rinishi) — ish joyida lid olib natija kiritgan bo'lsa, hisobotda alohida guruh. */
  supervisors: ReadonlySet<string>;
}

/** Operatorlar: admin — xodimlar ro'yxati (bloklangan ham), nazoratchi — o'z jamoasi (`/supervisor/team`). */
export const useOperatorNamesQuery = (enabled: boolean, admin: boolean) => useQuery({
  queryKey: metricsKeys.names(admin ? 'OPERATOR' : 'SUPERVISOR_TEAM'),
  queryFn: async ({ signal }): Promise<OperatorRoster> => {
    if (admin) {
      // Nazoratchilar ham (FE-32): backend `groupBy=OPERATOR` urinish egasi bo'yicha — nazoratchi qatorini ajratish uchun.
      const staff = await getStaff({ roles: ['OPERATOR_LEAD', 'SUPERVISOR'] }, signal);
      const operators = staff.filter((item) => item.role !== 'SUPERVISOR');
      return {
        names: new Map(staff.map((item) => [item.id, shortPersonName(item.name || item.code)])),
        active: operators.filter((item) => !item.isBlocked).map((item) => item.id),
        blocked: operators.filter((item) => item.isBlocked).map((item) => shortPersonName(item.name || item.code)),
        supervisors: new Set(staff.filter((item) => item.role === 'SUPERVISOR').map((item) => item.id)),
      };
    }
    // FE-54: nazoratchi — faqat o'z jamoasi (BE-55 `GET /supervisor/team`; `queue-summary` hamma operatorni beradi).
    // Bloklangan va nofaol operator «bugun kirmagan» qatoriga qo'shilmaydi, bloklangan — sarlavhada (admin kabi).
    const { members } = await getSupervisorTeam(signal);
    const people = members.map(({ user }) => ({ id: user.id, name: shortPersonName(user.name || user.code), isBlocked: user.isBlocked, isActive: user.isActive }));
    return {
      names: new Map(people.map((item) => [item.id, item.name])),
      active: people.filter((item) => !item.isBlocked && item.isActive).map((item) => item.id),
      blocked: people.filter((item) => item.isBlocked).map((item) => item.name),
      supervisors: new Set(),
    };
  },
  enabled,
  staleTime: 5 * 60_000,
});
