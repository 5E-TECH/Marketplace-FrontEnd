import { callResultOf } from '../../../features/supervisor/lib/callResult';
import type { CallRecord, CallResult } from '../../../features/supervisor/model/supervisorTypes';
import { leadNumber } from '../../../shared/lib/leadNumber';

const DAY = 24 * 60 * 60_000;
/** TEL-7: yozuv 90 kun saqlanadi (nizoli — 1 yil); backend `keptUntil` bermasa shu hisoblanadi. */
export const KEEP_DAYS = 90;
export const KEEP_DISPUTED_DAYS = 365;

/**
 * Yozuv holati (qator va pleyer): suhbat davom etmoqda, tayyorlanmoqda (suhbat tugadi, yozuv hali kelmadi), tayyor,
 * yozuv yo'q (hisobotda xato), o'chirilgan (saqlash muddati o'tdi) va suhbat bo'lmagan (javob bermadi, band).
 */
export type CallState = 'LIVE' | 'PENDING' | 'READY' | 'MISSING' | 'EXPIRED' | 'NO_TALK';

export interface CallView {
  call: CallRecord;
  id: string;
  lead: string;
  title: string;
  /** Qo'ng'iroq boshlangan vaqt (ms). */
  at: number;
  state: CallState;
  result: CallResult | null;
  /** Suhbat davomiyligi, soniya; jonli suhbatda — hozirgacha o'tgani. */
  seconds: number | null;
  keptUntil: number | null;
  disputed: boolean;
}

const parse = (value: string | null | undefined) => {
  const time = value ? Date.parse(value) : Number.NaN;
  return Number.isNaN(time) ? null : time;
};

export function keptUntilOf(call: CallRecord): number | null {
  const kept = parse(call.keptUntil ?? call.retainUntil);
  if (kept !== null) return kept;
  const at = parse(call.requestedAt);
  return at === null || call.recording === 'NONE' ? null : at + KEEP_DAYS * DAY;
}

/** Nizoli deb belgilansa yozuv qachongacha saqlanadi: qo'ng'iroqdan 1 yil (taklif; javobda `keptUntil` keladi). */
export function disputedKeptUntil(view: CallView): number {
  return view.at + KEEP_DISPUTED_DAYS * DAY;
}

export function callStateOf(call: CallRecord, now: number): CallState {
  if (call.recording === 'LIVE') return 'LIVE';
  if (call.recording === 'PENDING') return 'PENDING';
  if (call.recording === 'MISSING') return 'MISSING';
  if (call.recording === 'READY') {
    const kept = keptUntilOf(call);
    return kept !== null && kept < now && !call.dispute ? 'EXPIRED' : 'READY';
  }
  return 'NO_TALK';
}

export function callViewOf(call: CallRecord, now: number): CallView {
  const at = parse(call.requestedAt) ?? now;
  const state = callStateOf(call, now);
  const answered = parse(call.answeredAt);
  const seconds = state === 'LIVE'
    ? (answered === null ? null : Math.max(0, Math.floor((now - answered) / 1000)))
    : call.durationSeconds ?? null;
  const lead = leadNumber(call.leadId);
  return {
    call,
    id: call.id,
    lead,
    title: call.customerName ? `${lead} · ${call.customerName}` : lead,
    at,
    state,
    result: callResultOf(call.outcome ?? call.suggestedOutcome),
    seconds,
    keptUntil: keptUntilOf(call),
    disputed: Boolean(call.dispute),
  };
}

/** Suhbat bo'lmagan qo'ng'iroq sababi: «javob bermadi», «band», «aloqa yo'q». */
export function missedReasonOf(call: CallRecord): 'NO_ANSWER' | 'BUSY' | 'UNREACHABLE' {
  if (call.endReason === 'BUSY' || call.outcome === 'BUSY') return 'BUSY';
  if (call.endReason === 'UNREACHABLE' || call.outcome === 'PHONE_OFF') return 'UNREACHABLE';
  return 'NO_ANSWER';
}
