import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { getApiErrorCode, getApiErrorStatus, isConnectionError } from '../../../shared/api/apiError';
import { getLeadCall, hangupLeadCall, startLeadCall } from '../api/operatorApi';
import { operatorKeys } from '../api/operatorQueries';
import { callPhase, detectedOutcome, isCallLive, type CallDevice, type CallPhase } from '../lib/callRules';
import type { LeadCall, LeadOutcome } from './operatorTypes';

/** Bosqich shu oraliqda so'raladi (SSE yo'q): TEL-2 — tugmadan 3 soniyada ulanish ko'rinadi. */
const LIVE_POLL_MS = 1_000;
/** Tugagan suhbat yozuvi tayyor bo'lguncha (kutilmoqda → tayyor). */
const RECORDING_POLL_MS = 5_000;
/**
 * Tizim shu vaqt ichida operator telefonini ham chaqirmasa (`REQUESTED` dan siljimasa) — «Qo'ng'iroq ulanmadi» (18-kadr).
 * Backend provayder 5xx yoki timeout berganda qo'ng'iroqni «natija noma'lum» deb qoldiradi va hodisa kelmaydi; odatda
 * birinchi bosqich 1–2 soniyada keladi (TEL-2: 3 s).
 */
export const CALL_STALL_MS = 15_000;

/** Ochiq lidning qo'ng'irog'i: sahifadan chiqib qaytganda (yoki yangilanganda) suhbat yo'qolmaydi. */
const CALL_KEY = 'elchi.operator.call';

function readStoredCall(leadId: string): string | null {
  try {
    const raw = window.sessionStorage.getItem(CALL_KEY);
    const stored = raw ? (JSON.parse(raw) as { leadId?: string; callId?: string }) : null;
    return stored?.leadId === leadId && stored.callId ? stored.callId : null;
  } catch {
    return null;
  }
}

function storeCall(leadId: string, callId: string | null): void {
  try {
    if (callId) window.sessionStorage.setItem(CALL_KEY, JSON.stringify({ leadId, callId }));
    else window.sessionStorage.removeItem(CALL_KEY);
  } catch { /* xususiy oyna — faqat xotirada */ }
}

/**
 * «Qo'ng'iroq ulanmadi» (18-kadr): provayder boshlamadi (502) yoki server/aloqa xatosi. Qolgan rad javoblari
 * (telefon biriktirilmagan, so'rov eskirdi, tugamagan qo'ng'iroq) — panel o'zgarmaydi, xabar ko'rsatiladi.
 */
export function isLineFailure(error: unknown): boolean {
  const code = getApiErrorCode(error);
  if (code === 'TELEPHONY_FAILED') return true;
  if (code) return false;
  const status = getApiErrorStatus(error);
  return status === null ? isConnectionError(error) : status >= 500;
}

/** Natija saqlangach (lid yopildi) — saqlangan qo'ng'iroq unutiladi. */
export const forgetLeadCall = () => storeCall('', null);

export interface LeadCallModel {
  call: LeadCall | null;
  phase: CallPhase;
  /** Server aniqlagan natija (TEL-4): javob bermadi, band, o'chiq. */
  detected: LeadOutcome | null;
  /** So'nggi «Qo'ng'iroq qilish» xatosi (502 TELEPHONY_FAILED, 409 …) — paneldagi va toast matni uchun. */
  startError: unknown;
  starting: boolean;
  hangingUp: boolean;
  start: () => void;
  hangup: () => void;
}

/**
 * Lid kartasidan server qo'ng'irog'i (BE-15, OPR-6): «Qo'ng'iroq qilish» → tizim avval operator telefonini, keyin
 * mijozni chaqiradi; bosqich `GET /operator/calls/{id}` dan har soniyada. «Tugatish» dan keyin server hodisasi
 * kelguncha suhbat tugagan deb ko'rinadi (backend `hangup_requested_at`). `enabled` — `callEnabled` (BE-15).
 */
export function useLeadCall(leadId: string, { enabled, device, onStartError }: { enabled: boolean; device: CallDevice; onStartError?: (error: unknown) => void }): LeadCallModel {
  const queryClient = useQueryClient();
  const [callId, setCallId] = useState<string | null>(() => (enabled ? readStoredCall(leadId) : null));
  const [hungUp, setHungUp] = useState<string | null>(null);
  const [stalledId, setStalledId] = useState<string | null>(null);

  const query = useQuery({
    queryKey: operatorKeys.call(callId ?? ''),
    queryFn: ({ signal }) => getLeadCall(callId ?? '', signal),
    enabled: enabled && Boolean(callId),
    retry: 2,
    refetchInterval: (current) => {
      const data = current.state.data;
      if (isCallLive(data)) return LIVE_POLL_MS;
      return data?.recording === 'LIVE' || data?.recording === 'PENDING' ? RECORDING_POLL_MS : false;
    },
  });

  const startMutation = useMutation({
    mutationFn: () => startLeadCall(leadId),
    onSuccess: (call) => {
      queryClient.setQueryData(operatorKeys.call(call.id), call);
      setCallId(call.id);
      setHungUp(null);
      storeCall(leadId, call.id);
    },
    onError: (error) => onStartError?.(error),
  });

  const hangupMutation = useMutation({
    mutationFn: (id: string) => hangupLeadCall(id),
    onMutate: (id) => setHungUp(id),
    onSuccess: (call) => queryClient.setQueryData(operatorKeys.call(call.id), call),
  });

  const call = callId && query.data?.id === callId ? query.data : null;
  const live = isCallLive(call);
  // «Tugatish» bosildi, server hali `ended` demadi: suhbat bo'lgan bo'lsa — tugadi, bo'lmasa — to'xtatildi.
  const stopped = live && call && hungUp === call.id;
  const { mutate: startCall, isPending: starting } = startMutation;
  const { mutate: hangupCall, isPending: hangingUp } = hangupMutation;

  // Tizim operator telefonini ham chaqirmadi — liniya javob bermadi. So'rov serverda darhol tugatiladi: aks holda
  // backend uni 1 kun «faol» deb hisoblaydi va operatorning keyingi qo'ng'iroqlari 409 CALL_ACTIVE oladi.
  const waiting = live && call && !stopped && call.status === 'REQUESTED' ? call : null;
  const waitingId = waiting?.id ?? null;
  const waitingAt = waiting?.requestedAt ?? null;
  useEffect(() => {
    if (!waitingId || !waitingAt) return undefined;
    const timer = window.setTimeout(() => {
      setStalledId(waitingId);
      hangupCall(waitingId);
    }, Math.max(0, Date.parse(waitingAt) + CALL_STALL_MS - Date.now()));
    return () => window.clearTimeout(timer);
  }, [hangupCall, waitingAt, waitingId]);
  // O'zimiz tugatgan osilgan so'rov keyin CANCELLED bilan yopilsa ham — «ulanmadi» (to'xtatildi emas).
  const stalled = Boolean(call && stalledId === call.id && !call.answeredAt && !detectedOutcome(call));

  let phase = callPhase(call, { starting: startMutation.isPending, device });
  if (stalled) phase = 'failed';
  else if (stopped) phase = call.answeredAt ? 'ended' : 'cancelled';
  // Yangi qo'ng'iroq xatosi oldingi tugagan qo'ng'iroq ustidan ko'rinadi (18-kadr: «Qo'ng'iroq ulanmadi»).
  const lineFailed = startMutation.isError && isLineFailure(startMutation.error);
  if (lineFailed && !live) phase = 'failed';

  const start = useCallback(() => {
    if (!enabled || starting || hangingUp || (live && !stopped)) return;
    startCall();
  }, [enabled, hangingUp, live, startCall, starting, stopped]);
  const hangup = useCallback(() => {
    if (call && live && !stopped && !hangingUp) hangupCall(call.id);
  }, [call, hangingUp, hangupCall, live, stopped]);

  return {
    call,
    phase,
    detected: phase === 'detected' ? detectedOutcome(call) : null,
    startError: startMutation.isError && !live ? startMutation.error : null,
    starting,
    hangingUp,
    start,
    hangup,
  };
}
