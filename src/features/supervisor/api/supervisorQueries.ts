import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLiveQuery } from '../../../shared/api/liveQuery';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { adminLeadKeys } from '../../adminLeads/api/adminLeadsQueries';
import { staffKeys } from '../../staff/api/staffQueries';
import { SUPERVISOR_LIVE_MS, type CallsQuery } from '../model/supervisorTypes';
import { disputeCall, getCalls, getQueueLeads, getQueueOperators, getRedList, requestCallDownload, setOperatorState } from './supervisorApi';

export const supervisorKeys = {
  all: ['supervisor'] as const,
  operators: ['supervisor', 'operators'] as const,
  redList: ['supervisor', 'red-list'] as const,
  queue: ['supervisor', 'queue'] as const,
  calls: (query: CallsQuery) => ['supervisor', 'calls', query] as const,
};

/**
 * Jonli ma'lumot har 5 soniyada (FE-11 TC1/TC2: yangi lid va operator holati 5 s ichida). Uzilsa karkas «Ma’lumot
 * yangilanmayapti» bannerini ko'rsatadi (umumiy-aloqa-uzildi); sahifa oxirgi ma'lumot bilan qoladi.
 */
export const useQueueOperatorsQuery = (enabled = true) => useLiveQuery({
  queryKey: supervisorKeys.operators,
  queryFn: ({ signal }) => getQueueOperators(signal),
  intervalMs: SUPERVISOR_LIVE_MS,
  enabled,
});

/** Qizil ro'yxat — navbat hajmi: menyudagi «Navbat 14» va yuqori qatordagi «Navbatda: 14 ta lid». */
export const useRedListQuery = (enabled = true) => useLiveQuery({
  queryKey: supervisorKeys.redList,
  queryFn: ({ signal }) => getRedList(signal),
  intervalMs: SUPERVISOR_LIVE_MS,
  enabled,
});

/** Navbat hajmi (qizil ro'yxat `queueSize`, har 5 s): kelmagan yoki xato — null. */
export function useQueueSize(): number | null {
  const { data } = useRedListQuery();
  return typeof data?.queueSize === 'number' ? data.queueSize : null;
}

/** Menyudagi «Navbat 14»: navbat bo'sh yoki son hali kelmagan — son ko'rsatilmaydi (nazoratchi-navbat «Bo'sh navbat»). */
export function useQueueNavCount(): { count: number; label: string } | null {
  const { t } = useTranslation();
  const size = useQueueSize();
  return size ? { count: size, label: t('nz.navLabel', { count: size }) } : null;
}

export const useQueueLeadsQuery = (enabled = true) => useLiveQuery({
  queryKey: supervisorKeys.queue,
  queryFn: ({ signal }) => getQueueLeads(signal),
  intervalMs: SUPERVISOR_LIVE_MS,
  enabled,
});

/** Qo'ng'iroqlar ro'yxati: jonli suhbat tugagach yozuv paydo bo'lsin — har 30 s. */
export const useCallsQuery = (query: CallsQuery, enabled = true) => useLiveQuery({
  queryKey: supervisorKeys.calls(query),
  queryFn: ({ signal }) => getCalls(query, signal),
  placeholderData: keepPreviousData,
  enabled,
});

/** Nazoratchi yuklab olish havolasini ochdi (TEL-7): bir marta so'raladi — backend 403 qaytaradi va auditga yozadi. */
export const useCallDownloadAttemptQuery = (callId: string | null) => useQuery({
  queryKey: ['supervisor', 'download-attempt', callId],
  queryFn: ({ signal }) => requestCallDownload(String(callId), signal),
  enabled: Boolean(callId),
  staleTime: Infinity,
  gcTime: 0,
  retry: false,
});

export function useDisputeCallMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: disputeCall,
    onSettled: () => client.invalidateQueries({ queryKey: [...supervisorKeys.all, 'calls'] }),
  });
}

export function useSetOperatorStateMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: setOperatorState,
    onSettled: () => Promise.all([
      client.invalidateQueries({ queryKey: supervisorKeys.all }),
      client.invalidateQueries({ queryKey: staffKeys.all }),
      client.invalidateQueries({ queryKey: adminLeadKeys.operators }),
    ]),
  });
}
