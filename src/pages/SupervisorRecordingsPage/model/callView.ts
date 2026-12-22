import { callResultOf } from '../../../features/supervisor/lib/callResult';
import type { CallRecord, CallResult } from '../../../features/supervisor/model/supervisorTypes';
import { leadNumber } from '../../../shared/lib/leadNumber';

const DAY = 24 * 60 * 60_000;
/** TEL-6: oddiy yozuv sukut bo'yicha 90 kun saqlanadi (sozlama `recording_retention_days`), nizoli — 1 yil. */
export const KEEP_DAYS = 90;

/**
 * Yozuv holati (qator va pleyer): suhbat davom etmoqda, tayyorlanmoqda (suhbat tugadi, yozuv hali kelmadi), tayyor,
 * yozuv yo'q (hisobotda xato), saqlash muddati tugagan (backend `EXPIRED`) va suhbat bo'lmagan (javob bermadi, band).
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
  /** BE-52 `retention.keepUntil` — amaldagi saqlash muddati; yozuv yo'q — null. */
  keptUntil: number | null;
  /** Nizo belgisi bor (`retention.dispute`) — qaysi manbadan bo'lsa ham. */
  disputed: boolean;
  /** Muddatni nizo belgilaydi (`dispute.until` ≥ `keepUntil`): «1 yil, nizoli». */
  keptByDispute: boolean;
  /** Oddiy muddat, kun («90 kun») — `keepUntil` va suhbat tugagan vaqtdan; nizoli yoki noma'lum — null. */
  keepDays: number | null;
}

const parse = (value: string | null | undefined) => {
  const time = value ? Date.parse(value) : Number.NaN;
  return Number.isNaN(time) ? null : time;
};

/** Nizoli deb belgilansa yozuv qachongacha saqlanadi: belgilangan paytdan 1 yil (backend `setUTCFullYear(+1)`), oddiy muddat kechroq bo'lsa — u. */
export function disputedKeptUntil(view: CallView, now: number): number {
  const until = new Date(now);
  until.setUTCFullYear(until.getUTCFullYear() + 1);
  return Math.max(until.getTime(), view.keptUntil ?? 0);
}

/** Server holati: `EXPIRED` — saqlash muddati tugagan (yozuv o'chirilgan yoki o'chiriladi), tinglab bo'lmaydi. */
export function callStateOf(call: CallRecord): CallState {
  switch (call.recording) {
    case 'LIVE':
    case 'PENDING':
    case 'READY':
    case 'MISSING':
    case 'EXPIRED': return call.recording;
    default: return 'NO_TALK';
  }
}

export function callViewOf(call: CallRecord, now: number): CallView {
  const at = parse(call.requestedAt) ?? now;
  const state = callStateOf(call);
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
    ...retentionOf(call),
  };
}

/** `retention` (BE-52) → muddat, nizo va oddiy muddat kunlari. Eski backend `retention` bermasa — muddat ko'rsatilmaydi. */
function retentionOf(call: CallRecord): Pick<CallView, 'keptUntil' | 'disputed' | 'keptByDispute' | 'keepDays'> {
  const retention = (call as Partial<Pick<CallRecord, 'retention'>>).retention ?? null;
  const keptUntil = parse(retention?.keepUntil);
  const dispute = retention?.dispute ?? null;
  const until = parse(dispute?.until);
  const keptByDispute = keptUntil !== null && until !== null && until >= keptUntil;
  const ended = parse(call.endedAt);
  const keepDays = keptUntil !== null && !keptByDispute && ended !== null ? Math.max(1, Math.round((keptUntil - ended) / DAY)) : null;
  return { keptUntil, disputed: Boolean(dispute), keptByDispute, keepDays };
}

/** Suhbat bo'lmagan qo'ng'iroq sababi: «javob bermadi», «band», «aloqa yo'q». */
export function missedReasonOf(call: CallRecord): 'NO_ANSWER' | 'BUSY' | 'UNREACHABLE' {
  if (call.endReason === 'BUSY' || call.outcome === 'BUSY') return 'BUSY';
  if (call.endReason === 'UNREACHABLE' || call.outcome === 'PHONE_OFF') return 'UNREACHABLE';
  return 'NO_ANSWER';
}
