import type { CallEndReason, LeadCall, LeadOutcome } from '../model/operatorTypes';

/**
 * Pastki paneldagi qo'ng'iroq holati (operator-softfon, holatlar 1–18). Server bosqichi (BE-15 `LeadCall.status`)
 * va qurilma (brauzer softfoni yoki stol telefoni) dan olinadi:
 * - `idle` — qo'ng'iroq qilinmagan (1);
 * - `connecting` — tizim operator telefonini, keyin mijozni chaqirmoqda (2);
 * - `deskRinging` — stol telefoni jiringlayapti, go'shak ko'tarilishi kerak (12);
 * - `ringing` — mijoz telefoni jiringlamoqda (3);
 * - `talk` — suhbat, yozilmoqda (4–6, 11, 13, 21–23);
 * - `ended` — suhbat tugadi, natija tanlanadi (7);
 * - `detected` — tizim aniqladi: javob bermadi, band, o'chiq (8–10, TEL-4);
 * - `deskMissed` — stol telefoni olinmadi, mijozga qo'ng'iroq ketmadi (14);
 * - `cancelled` — operator suhbatgacha to'xtatdi;
 * - `failed` — qo'ng'iroq ulanmadi (18).
 */
export type CallPhase = 'idle' | 'connecting' | 'deskRinging' | 'ringing' | 'talk' | 'ended' | 'detected' | 'deskMissed' | 'cancelled' | 'failed';

/** Operator qo'ng'irog'ini qabul qiladigan qurilma — «Ovoz sozlamasi», shu kompyuterda saqlanadi. */
export type CallDevice = 'BROWSER' | 'DESK';

/** Server aniqlaydigan natijalar (TEL-4): telefoniya ulangan operator ularni qo'lda tanlamaydi. */
export const SERVER_OUTCOMES: readonly LeadOutcome[] = ['NO_ANSWER', 'BUSY', 'PHONE_OFF'];

/** Tugash sababi → natija (backend `CALL_OUTCOME`); `suggestedOutcome` kelmasa shu bilan. */
const CALL_OUTCOME: Partial<Record<CallEndReason, LeadOutcome>> = { NO_ANSWER: 'NO_ANSWER', BUSY: 'BUSY', UNREACHABLE: 'PHONE_OFF' };

/** Qo'ng'iroq hali tugamagan — bosqich tez-tez so'raladi, yangi qo'ng'iroq boshlanmaydi. */
export const isCallLive = (call: Pick<LeadCall, 'status' | 'endedAt'> | null | undefined): boolean =>
  Boolean(call) && call?.status !== 'ENDED' && call?.status !== 'FAILED' && !call?.endedAt;

/** Server aniqlagan natija: javob bermadi, band yoki o'chiq — boshqa holatda null. */
export function detectedOutcome(call: Pick<LeadCall, 'suggestedOutcome' | 'endReason'> | null | undefined): LeadOutcome | null {
  if (!call) return null;
  const suggested = call.suggestedOutcome ?? (call.endReason ? CALL_OUTCOME[call.endReason] ?? null : null);
  return suggested && SERVER_OUTCOMES.includes(suggested) ? suggested : null;
}

export function callPhase(call: LeadCall | null | undefined, options: { starting?: boolean; startFailed?: boolean; device: CallDevice }): CallPhase {
  if (options.starting) return 'connecting';
  if (!call) return options.startFailed ? 'failed' : 'idle';
  switch (call.status) {
    case 'REQUESTED':
      return 'connecting';
    case 'RINGING_OPERATOR':
      return options.device === 'DESK' && call.channel === 'OFFICE' ? 'deskRinging' : 'connecting';
    case 'RINGING_CUSTOMER':
      return 'ringing';
    case 'CONNECTED':
      return call.endedAt ? 'ended' : 'talk';
    case 'FAILED':
      return 'failed';
    case 'ENDED':
    default:
      break;
  }
  if (call.answeredAt || call.endReason === 'ANSWERED') return 'ended';
  if (detectedOutcome(call)) return 'detected';
  if (call.endReason === 'OPERATOR_NO_ANSWER') return options.device === 'DESK' && call.channel === 'OFFICE' ? 'deskMissed' : 'failed';
  if (call.endReason === 'CANCELLED') return 'cancelled';
  return 'failed';
}

/**
 * Paneldagi soat: jiringlash — so'rovdan beri, suhbat — mijoz olgandan beri, tugagan — davomiylik (soniya).
 * Ulanish va xato holatida soat yo'q.
 */
export function callSeconds(call: LeadCall | null | undefined, phase: CallPhase, now: number): number | null {
  if (!call) return null;
  const since = (value: string | null | undefined) => (value ? Math.max(0, Math.floor((now - Date.parse(value)) / 1000)) : 0);
  switch (phase) {
    case 'ringing':
    case 'deskRinging':
      return since(call.requestedAt);
    case 'talk':
      return since(call.answeredAt);
    case 'ended':
      return call.durationSeconds ?? (call.answeredAt && call.endedAt ? Math.max(0, Math.round((Date.parse(call.endedAt) - Date.parse(call.answeredAt)) / 1000)) : 0);
    case 'detected':
      return call.durationSeconds ?? 0;
    default:
      return null;
  }
}

/** «01:48» — soniyadan; soatdan oshsa «1:02:05». */
export function callClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const rest = safe % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(rest).padStart(2, '0');
  return hours ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

/**
 * Yozuv ogohlantirishi (TEL-5) qancha eshittirildi, 0…1 — suhbat boshidagi qizil chiziq. Taklif maydoni `notice`
 * kelmasa yoki eshittirilmagan bo'lsa null.
 */
export function noticeProgress(call: LeadCall | null | undefined, now: number): number | null {
  if (!call?.notice || call.notice.state !== 'PLAYING' || !call.answeredAt || call.notice.seconds <= 0) return null;
  return Math.min(1, Math.max(0, (now - Date.parse(call.answeredAt)) / (call.notice.seconds * 1000)));
}
