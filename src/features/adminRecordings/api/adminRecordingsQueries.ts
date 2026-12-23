import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { shortPersonName } from '../../../shared/lib/personName';
import { supervisorKeys } from '../../supervisor/api/supervisorQueries';
import { clearCallDispute, downloadCallRecording, getCallAuditTrail, getRecordingRetention, setCallDispute, updateRecordingRetention } from './adminRecordingsApi';

export const adminRecordingsKeys = {
  all: ['admin-recordings'] as const,
  audit: (callId: string) => ['admin-recordings', 'audit', callId] as const,
  retention: ['admin-recordings', 'retention'] as const,
};

/** «Yozuv tarixi» — tanlangan qo'ng'iroqning audit yozuvlari; tinglash/yuklab olishdan keyin yangilanadi. */
export const useCallAuditTrailQuery = (callId: string | null) => useQuery({
  queryKey: adminRecordingsKeys.audit(callId ?? ''),
  queryFn: ({ signal }) => getCallAuditTrail(String(callId), signal),
  enabled: Boolean(callId),
  refetchInterval: 60_000,
});

/**
 * Nizoni qo'lda belgilagan admin (backend `dispute` da kim yo'q): audit jurnalidagi oxirgi
 * `call.recording.dispute.set` dan, qisqa ko'rinishda («Nodira K.»). Audit ochilmasa yoki yozuv yo'q — null.
 */
export function useDisputeSetterName(callId: string | null): string | null {
  const { data } = useCallAuditTrailQuery(callId);
  const entry = data
    ?.filter((item) => item.action === 'call.recording.dispute.set')
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
  return entry?.actorName ? shortPersonName(entry.actorName) || entry.actorName : null;
}

/** BE-52: saqlash muddati sozlamasi («Saqlash va ruxsat»). Kamdan-kam o'zgaradi — 10 daqiqa yangi hisoblanadi. */
export const useRecordingRetentionQuery = () => useQuery({
  queryKey: adminRecordingsKeys.retention,
  queryFn: ({ signal }) => getRecordingRetention(signal),
  staleTime: 10 * 60_000,
  retry: false,
});

/**
 * FE-68: saqlash muddatini o'zgartirish (superadmin) — javob keshga yoziladi («Saqlash va ruxsat» kartasi ham yangilanadi),
 * bo'lim tarixi (audit) qayta so'raladi.
 */
export function useUpdateRecordingRetentionMutation(onSaved?: () => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: updateRecordingRetention,
    onSuccess: (saved) => {
      client.setQueryData(adminRecordingsKeys.retention, saved);
      onSaved?.();
    },
  });
}

export function useDownloadRecordingMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: downloadCallRecording,
    onSettled: (_data, _error, { callId }) => client.invalidateQueries({ queryKey: adminRecordingsKeys.audit(callId) }),
  });
}

/** Nizo belgisi qo'yildi yoki olindi: ro'yxat (muddat, belgi) va «Yozuv tarixi» qayta so'raladi — kutilmaydi, oyna darhol yopiladi. */
function useRefreshAfterDispute() {
  const client = useQueryClient();
  return (callId: string) => {
    void client.invalidateQueries({ queryKey: [...supervisorKeys.all, 'calls'] });
    void client.invalidateQueries({ queryKey: adminRecordingsKeys.audit(callId) });
  };
}

export function useSetDisputeMutation() {
  const refresh = useRefreshAfterDispute();
  return useMutation({
    mutationFn: setCallDispute,
    onSettled: (_data, _error, { callId }) => refresh(callId),
  });
}

export function useClearDisputeMutation() {
  const refresh = useRefreshAfterDispute();
  return useMutation({
    mutationFn: clearCallDispute,
    onSettled: (_data, _error, callId) => refresh(callId),
  });
}
