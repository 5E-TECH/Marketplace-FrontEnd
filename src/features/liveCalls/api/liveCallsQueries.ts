import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLiveQuery } from '../../../shared/api/liveQuery';
import { SUPERVISOR_LIVE_MS } from '../../supervisor/model/supervisorTypes';
import { CONNECTING_POLL_MS, type LiveCallsView, type MonitorMode, type MonitorSession } from '../model/liveCallTypes';
import { changeMonitor, getLiveCalls, startMonitor, stopMonitor } from './liveCallsApi';

export const liveCallsKeys = {
  all: ['supervisor', 'live-calls'] as const,
};

/**
 * Faol qo'ng'iroqlar — har 5 soniyada (SSE yo'q, «Operatorlar — Hozir» bilan bir xil). Nazoratchi telefoni jiringlayotganda
 * (`fast`) — har 2 soniyada: go'shak olingani tez ko'rinsin.
 */
export const useLiveCallsQuery = (fast = false) => useLiveQuery({
  queryKey: liveCallsKeys.all,
  queryFn: ({ signal }) => getLiveCalls(signal),
  intervalMs: fast ? CONNECTING_POLL_MS : SUPERVISOR_LIVE_MS,
});

export type MonitorAction =
  | { kind: 'start'; callId: string; mode: MonitorMode }
  | { kind: 'change'; callId: string; mode: MonitorMode }
  | { kind: 'stop'; callId: string };

function runAction(action: MonitorAction): Promise<MonitorSession> {
  if (action.kind === 'start') return startMonitor(action);
  if (action.kind === 'change') return changeMonitor(action);
  return stopMonitor(action);
}

/**
 * Tinglash amallari. Server javobidagi seans darhol keshga yoziladi (tugmalar qayta so'rovni kutmaydi), ro'yxat esa
 * fonda qayta so'raladi — natija kutilmaydi: to'xtatilganda seans paneli yopiladi (React Query v5).
 */
export function useMonitorMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: runAction,
    onSuccess: (session) => {
      client.setQueryData<LiveCallsView>(liveCallsKeys.all, (view) => (view ? { ...view, session } : view));
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: liveCallsKeys.all });
    },
  });
}
