import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { isClientRejection } from '../../../shared/api/apiError';
import { useLiveQuery } from '../../../shared/api/liveQuery';
import type { OperatorPhone } from '../model/operatorPhone';
import type { StatsPeriod } from '../model/operatorTypes';
import type { AccountsPageParams, StaffListFilter, UserAccount } from '../model/staffTypes';
import {
  assignTeam, changeTeamSupervisor, createTeam, deleteOperatorPhone, getOperatorDevices, getOperatorPhone, getOperatorsLive, getOperatorsStats,
  setOperatorPhone, unbindOperatorDevice, type StatsScope,
} from './operatorsApi';
import {
  activateMember, addTeamMember, deactivateMember, getMemberHistory, getSupervisorTeam, requestMemberBlock, requestMemberUnblock, resendMemberSms,
  updateTeamMember,
} from './supervisorTeamApi';
import {
  blockUser,
  changeUserRole,
  createStaff,
  endAllUserSessions,
  endUserSession,
  getAccountsPage,
  getAuditEntries,
  getStaff,
  getTeams,
  getUserAccount,
  getUserLogins,
  getUserSessions,
  resendWelcomeSms,
  resetUserPassword,
  resetUserTwoFactor,
  getOperatorRemoteAccess,
  setOperatorRemoteAccess,
  type OperatorRemoteAccess,
  unblockUser,
} from './staffApi';

export const staffKeys = {
  all: ['staff'] as const,
  list: (filter: StaffListFilter & { includeUnknown?: boolean }) => [...staffKeys.all, 'list', filter] as const,
  accounts: (params: AccountsPageParams) => [...staffKeys.all, 'accounts', params] as const,
  user: (id: string) => [...staffKeys.all, 'user', id] as const,
  sessions: (id: string) => [...staffKeys.all, 'sessions', id] as const,
  logins: (id: string) => [...staffKeys.all, 'logins', id] as const,
  actions: (id: string) => [...staffKeys.all, 'actions', id] as const,
  history: (id: string) => [...staffKeys.all, 'history', id] as const,
  teams: () => [...staffKeys.all, 'teams'] as const,
  live: () => [...staffKeys.all, 'operators-live'] as const,
  phone: (id: string) => [...staffKeys.all, 'operator-phone', id] as const,
  remoteAccess: (id: string) => [...staffKeys.all, 'operator-remote-access', id] as const,
  devices: () => [...staffKeys.all, 'operator-devices'] as const,
  stats: (period: StatsPeriod, scope: StatsScope) => [...staffKeys.all, 'operator-stats', scope, period] as const,
  supervisorTeam: () => [...staffKeys.all, 'supervisor-team'] as const,
  memberHistory: (id: string) => [...staffKeys.all, 'member-history', id] as const,
};

export const useStaffQuery = (filter: StaffListFilter & { includeUnknown?: boolean }) => useQuery({
  queryKey: staffKeys.list(filter),
  queryFn: ({ signal }) => getStaff(filter, signal),
  placeholderData: keepPreviousData,
});

export const useAccountsQuery = (params: AccountsPageParams) => useQuery({
  queryKey: staffKeys.accounts(params),
  queryFn: ({ signal }) => getAccountsPage(params, signal),
  placeholderData: keepPreviousData,
});

/** Xodim kartasi; ro'yxatdagi qator — darhol ko'rsatiladigan dastlabki qiymat (keyin backenddan yangilanadi). */
export const useUserAccountQuery = (id: string | undefined, placeholder?: UserAccount) => useQuery({
  queryKey: staffKeys.user(id ?? ''),
  queryFn: ({ signal }) => getUserAccount(id ?? '', signal),
  enabled: Boolean(id),
  placeholderData: placeholder,
  retry: (count, error) => !(axios.isAxiosError(error) && [404, 409].includes(error.response?.status ?? 0)) && count < 2,
});

export const useUserSessionsQuery = (id: string, enabled = true) => useQuery({
  queryKey: staffKeys.sessions(id),
  queryFn: ({ signal }) => getUserSessions(id, signal),
  enabled,
});

export const useUserLoginsQuery = (id: string, enabled = true) => useQuery({
  queryKey: staffKeys.logins(id),
  queryFn: ({ signal }) => getUserLogins(id, 5, signal),
  enabled,
});

/** Xodim kartasidagi «Oxirgi amallari» — audit jurnalidan, xodim qilgan oxirgi 5 ta. */
export const useUserActionsQuery = (id: string, enabled = true) => useQuery({
  queryKey: staffKeys.actions(id),
  queryFn: ({ signal }) => getAuditEntries({ actorId: id, limit: 5 }, signal),
  enabled,
});

/** Foydalanuvchi ustidagi yozuvlar (rol berilgan, bloklangan): rol panelidagi «Rol … da berilgan — auditda bor». */
export const useUserHistoryQuery = (id: string, enabled = true) => useQuery({
  queryKey: staffKeys.history(id),
  queryFn: ({ signal }) => getAuditEntries({ entityType: 'User', entityId: id, limit: 20 }, signal),
  enabled,
});

export const useTeamsQuery = (enabled = true) => useQuery({
  queryKey: staffKeys.teams(),
  queryFn: ({ signal }) => getTeams(signal),
  staleTime: 60_000,
  enabled,
});

/**
 * Har amal xodimlar ro'yxati, kartasi va audit yozuvlarini yangilaydi. `gcTime` — natija mutatsiya keshida qancha
 * qoladi (vaqtinchalik parol — 0: oynaga berilgach keshda saqlanmaydi).
 */
function useStaffMutation<TVariables, TResult>(mutationFn: (variables: TVariables) => Promise<TResult>, gcTime?: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    ...(gcTime === undefined ? {} : { gcTime }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: staffKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['admin-audit'] }),
        // «Sotuvchilar» bo'limi (FE-35): bloklash va blokdan chiqarish holat va sahifalarni o'zgartiradi.
        queryClient.invalidateQueries({ queryKey: ['admin-sellers'] }),
        // FE-107: optovik hisobi katalogdagi optovikka kabinet egasi bo'lib bog'lanadi.
        queryClient.invalidateQueries({ queryKey: ['wholesalers'] }),
      ]);
    },
  });
}

/** Operatorlar jonli holati (`queue-summary`): har 15 soniyada yangilanadi. */
export const useOperatorsLiveQuery = (enabled = true) => useLiveQuery({
  queryKey: staffKeys.live(),
  queryFn: ({ signal }) => getOperatorsLive(signal),
  enabled,
  intervalMs: 15_000,
});

/** Operator telefoni (BE-15): kartada va «Telefon» oynasida; biriktirilmagan — `null`. */
export const useOperatorPhoneQuery = (id: string, enabled = true) => useQuery({
  queryKey: staffKeys.phone(id),
  queryFn: ({ signal }) => getOperatorPhone(id, signal),
  enabled: enabled && Boolean(id),
  staleTime: 60_000,
});

/**
 * «Operatorlar jamoasi» jadvalidagi telefonlar: backendda ro'yxat endpointi yo'q — har operatorga bitta
 * `GET /admin/operators/{id}/phone` (kesh 5 daqiqa, davriy yangilanmaydi). Javob kelmagan operator xaritada yo'q («—»).
 */
export function useOperatorPhonesQuery(ids: readonly string[], enabled = true): ReadonlyMap<string, OperatorPhone | null> {
  return useQueries({
    queries: ids.map((id) => ({
      queryKey: staffKeys.phone(id),
      queryFn: ({ signal }: { signal: AbortSignal }) => getOperatorPhone(id, signal),
      enabled,
      staleTime: 5 * 60_000,
    })),
    combine: (results) => new Map(ids.flatMap((id, index) => {
      const data = results[index]?.data;
      return data === undefined ? [] : [[id, data] as const];
    })),
  });
}

/**
 * Telefon biriktirish / olib tashlash: shu operatorning keshi javob bilan yangilanadi (jadvaldagi boshqa operatorlar qayta
 * so'ralmaydi), audit jurnali yangilanadi.
 */
function usePhoneMutation<TVariables extends { id: string }, TResult>(
  mutationFn: (variables: TVariables) => Promise<TResult>,
  cached: (result: TResult) => OperatorPhone | null,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (result, variables) => {
      queryClient.setQueryData(staffKeys.phone(variables.id), cached(result));
      void queryClient.invalidateQueries({ queryKey: staffKeys.phone(variables.id) });
      void queryClient.invalidateQueries({ queryKey: ['admin-audit'] });
    },
  });
}

export const useSetOperatorPhoneMutation = () => usePhoneMutation(setOperatorPhone, (phone) => phone);
export const useDeleteOperatorPhoneMutation = () => usePhoneMutation(deleteOperatorPhone, () => null);

/**
 * Qurilmaga bog'langan operatorlar (FE-69, taklif): `null` — server hali bermaydi (404). Har daqiqada yangilanadi
 * («oxirgi faollik»); 4xx qayta so'ralmaydi.
 */
export const useOperatorDevicesQuery = (enabled = true) => useQuery({
  queryKey: staffKeys.devices(),
  queryFn: ({ signal }) => getOperatorDevices(signal),
  enabled,
  staleTime: 30_000,
  // Server bermasa (null) qayta so'ralmaydi — eski serverda har daqiqada 404 bo'lmasin.
  refetchInterval: (query) => (query.state.data === null ? false : 60_000),
  retry: (count, error) => !isClientRejection(error) && count < 2,
});

/** «Qurilmani ajratish»: ro'yxat (qurilmalar ham — `staffKeys.all`) va audit jurnali yangilanadi. */
export const useUnbindOperatorDeviceMutation = () => useStaffMutation(unbindOperatorDevice);

/** Operator ko'rsatkichlari: `scope` — sahifa kimniki (admin — `/admin/metrics`, nazoratchi — `/supervisor/metrics`). */
export const useOperatorsStatsQuery = (period: StatsPeriod, scope: StatsScope, enabled = true) => useQuery({
  queryKey: staffKeys.stats(period, scope),
  queryFn: ({ signal }) => getOperatorsStats(period, scope, signal),
  enabled,
  placeholderData: keepPreviousData,
});

/** Nazoratchi jamoasi (taklif §14): har 30 soniyada yangilanadi (holat «Bloklash so‘ralgan» → «Bloklangan»). */
export const useSupervisorTeamQuery = () => useLiveQuery({ queryKey: staffKeys.supervisorTeam(), queryFn: ({ signal }) => getSupervisorTeam(signal) });

export const useMemberHistoryQuery = (id: string) => useQuery({ queryKey: staffKeys.memberHistory(id), queryFn: ({ signal }) => getMemberHistory(id, signal) });

export const useAddMemberMutation = () => useStaffMutation(addTeamMember);
export const useUpdateMemberMutation = () => useStaffMutation(updateTeamMember);
export const useDeactivateMemberMutation = () => useStaffMutation(deactivateMember);
export const useActivateMemberMutation = () => useStaffMutation(activateMember);
export const useRequestBlockMutation = () => useStaffMutation(requestMemberBlock);
export const useRequestUnblockMutation = () => useStaffMutation(requestMemberUnblock);
export const useResendMemberSmsMutation = () => useStaffMutation(resendMemberSms);

// Javobda vaqtinchalik parol bor (FE-107): mutatsiya keshida qolmaydi.
export const useCreateStaffMutation = () => useStaffMutation(createStaff, 0);
export const useAssignTeamMutation = () => useStaffMutation(assignTeam);
export const useCreateTeamMutation = () => useStaffMutation(createTeam);
export const useChangeSupervisorMutation = () => useStaffMutation(changeTeamSupervisor);
export const useChangeRoleMutation = () => useStaffMutation(changeUserRole);
export const useBlockUserMutation = () => useStaffMutation(blockUser);
export const useUnblockUserMutation = () => useStaffMutation(unblockUser);
export const useResetTwoFactorMutation = () => useStaffMutation(resetUserTwoFactor);
export const useResetPasswordMutation = () => useStaffMutation(resetUserPassword);
export const useResendWelcomeSmsMutation = () => useStaffMutation(resendWelcomeSms);
export const useEndSessionMutation = () => useStaffMutation(endUserSession);
export const useEndAllSessionsMutation = () => useStaffMutation(endAllUserSessions);
/** BE-78: xodim kartasidagi «Masofadan ishlash» — faqat operatorda so'raladi. */
export const useOperatorRemoteAccessQuery = (id: string, enabled = true) => useQuery({
  queryKey: staffKeys.remoteAccess(id),
  queryFn: ({ signal }) => getOperatorRemoteAccess(id, signal),
  enabled,
});

/**
 * BE-78: ruxsat berish yoki o'chirish. Javob kartaga darhol yoziladi; ro'yxat (belgi, filtr), xodim kartasi (sessiyalar —
 * o'chirilsa hammasi tugaydi) va audit jurnali qayta so'raladi.
 */
export function useSetOperatorRemoteAccessMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: setOperatorRemoteAccess,
    onSuccess: async (result: OperatorRemoteAccess, variables) => {
      queryClient.setQueryData(staffKeys.remoteAccess(variables.id), result);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: staffKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['admin-audit'] }),
      ]);
    },
  });
}
