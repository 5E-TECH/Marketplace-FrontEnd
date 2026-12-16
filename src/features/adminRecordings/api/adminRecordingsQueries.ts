import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supervisorKeys } from '../../supervisor/api/supervisorQueries';
import { closeCallDispute, downloadCallRecording, getCallAuditTrail } from './adminRecordingsApi';

export const adminRecordingsKeys = {
  all: ['admin-recordings'] as const,
  audit: (callId: string) => ['admin-recordings', 'audit', callId] as const,
};

/** «Yozuv tarixi» — tanlangan qo'ng'iroqning audit yozuvlari; tinglash/yuklab olishdan keyin yangilanadi. */
export const useCallAuditTrailQuery = (callId: string | null) => useQuery({
  queryKey: adminRecordingsKeys.audit(callId ?? ''),
  queryFn: ({ signal }) => getCallAuditTrail(String(callId), signal),
  enabled: Boolean(callId),
  refetchInterval: 60_000,
});

export function useDownloadRecordingMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: downloadCallRecording,
    onSettled: (_data, _error, { callId }) => client.invalidateQueries({ queryKey: adminRecordingsKeys.audit(callId) }),
  });
}

export function useCloseDisputeMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: closeCallDispute,
    onSettled: (_data, _error, { callId }) => Promise.all([
      client.invalidateQueries({ queryKey: [...supervisorKeys.all, 'calls'] }),
      client.invalidateQueries({ queryKey: adminRecordingsKeys.audit(callId) }),
    ]),
  });
}
