import type { components } from '../generated/api-types';

/**
 * BE-52 (TEL-6): qo'ng'iroq javobidagi `retention` — yozuv saqlash muddati, nizo belgisi va o'z nusxasi
 * (`LeadCallDto.retention`) va `recording: EXPIRED`. Backend (lead-service `call.service` RECORDING_STATE,
 * `call-recording-retention.sql` RETENTION_COLUMNS) aynan:
 * - oddiy muddat (`retain_until`) — yozuv kelgan vaqt + `recording_retention_days` (sukut 90); mockda yozuv kelgan
 *   vaqt — suhbat tugagan vaqt;
 * - amaldagi muddat `keepUntil` = `GREATEST(retain_until, dispute_until)`; yozuv kelmagan (NONE, LIVE, PENDING,
 *   MISSING) — `null`;
 * - nizo (`dispute`) — yozuv holatidan qat'i nazar (lidning hamma qo'ng'irog'i belgilanadi);
 * - yozuv bor, lekin amaldagi muddat o'tgan — `recording: EXPIRED` (tinglash 404 `RECORDING_EXPIRED`);
 * - o'z nusxasi (`copy`) — nizo belgilanganda yozuvi bor qo'ng'iroqqa navbatga qo'yiladi (`PENDING` → `STORED`).
 */
export type MockCallRetention = components['schemas']['CallRecordingRetentionDto'];
export type MockCallDispute = components['schemas']['CallRecordingDisputeDto'];
export type MockRecordingCopy = MockCallRetention['copy'];
type Recording = components['schemas']['LeadCallDto']['recording'];

/** Sukut saqlash muddati, kun (`GET /calls/recording-retention` → `retentionDays`). */
export const MOCK_RECORDING_KEEP_DAYS = 90;
/** Nizoli yozuv — 1 yil (`disputeKeepDays`, backend `365 * RECORDING_DISPUTE_KEEP_YEARS`). */
export const MOCK_DISPUTE_KEEP_DAYS = 365;
const DAY = 24 * 60 * 60 * 1000;

/** Oddiy muddat: yozuv kelgan vaqtdan `days` kun (backend `recording_ready_at + make_interval(days => …)`). */
export const mockRetainUntil = (readyAt: string, days = MOCK_RECORDING_KEEP_DAYS): string =>
  new Date(Date.parse(readyAt) + days * DAY).toISOString();

/** Nizo muddati: belgilangan paytdan 1 yil — backend `markCalls` dagidek (`setUTCFullYear(+1)`). */
export function mockDisputeUntil(at: number): string {
  const until = new Date(at);
  until.setUTCFullYear(until.getUTCFullYear() + 1);
  return until.toISOString();
}

export interface MockRetentionView<R extends Recording> {
  recording: R | 'EXPIRED';
  retention: MockCallRetention;
}

/** Qo'ng'iroqning saqlash ustunlari (`lead.call` + `lead.call_recording`) — mock «bazasi». */
export interface MockRetentionState {
  /** Oddiy muddat (`retain_until`): yozuv kelgan bo'lsa — kelgan vaqt + sozlama kunlari, aks holda `null`. */
  retainUntil: string | null;
  dispute: MockCallDispute | null;
  /** O'z nusxasi (`lead.call_recording.status`); yo'q — `null`. */
  copy: MockRecordingCopy;
  /** Yozuv kunlik jarayonda o'chirilgan (`recording_expired_at`). */
  expiredAt?: string | null;
}

/**
 * Ro'yxat qatoridagi `recording` va `retention` (backend `CALL_SELECT` + `RECORDING_STATE`): `keepUntil` — yozuv
 * kelgan bo'lsa `GREATEST(retain_until, dispute_until)`; yozuv o'chirilgan yoki amaldagi muddat o'tgan — `EXPIRED`.
 */
export function mockRetentionView<R extends Recording>(recording: R, state: MockRetentionState, now = Date.now()): MockRetentionView<R> {
  const { retainUntil, dispute } = state;
  const keepUntil = retainUntil === null ? null
    : dispute && Date.parse(dispute.until) > Date.parse(retainUntil) ? dispute.until : retainUntil;
  const expired = Boolean(state.expiredAt) || (recording === 'READY' && keepUntil !== null && Date.parse(keepUntil) <= now);
  return {
    recording: expired ? 'EXPIRED' : recording,
    retention: { keepUntil, dispute, copy: state.copy },
  };
}

/**
 * Nizo belgisi — backend `markCalls` aynan: `dispute_until = at + 1 yil`; allaqachon nizoli bo'lsa muddat faqat
 * uzayadi (birinchi sabab, izoh va vaqt qoladi); yozuvi bor (o'chirilmagan) qo'ng'iroqqa o'z nusxasi navbatga
 * qo'yiladi (`PENDING`, bor bo'lsa — o'zgarmaydi). Qaytaradi: belgilandimi (yoki muddati uzaydimi).
 */
export function mockMarkDispute(state: MockRetentionState, reason: MockCallDispute['reason'], note: string | null, at = Date.now()): boolean {
  const until = mockDisputeUntil(at);
  if (state.dispute && Date.parse(state.dispute.until) >= Date.parse(until)) return false;
  state.dispute = state.dispute ? { ...state.dispute, until } : { reason, note, at: new Date(at).toISOString(), until };
  if (state.retainUntil !== null && !state.expiredAt && state.copy === null) state.copy = 'PENDING';
  return true;
}

/** Nizo belgisini olish (backend `clearDispute`): hamma nizo maydonlari bo'shaydi, hali yuklanmagan nusxa o'chadi. */
export function mockClearDispute(state: MockRetentionState): void {
  state.dispute = null;
  if (state.copy === 'PENDING') state.copy = null;
}

/** Qisqa yo'l: yozuv tayyor (`READY`, `EXPIRED`) bo'lsa oddiy muddat suhbat tugagan vaqtdan, aks holda `keepUntil: null`. */
export function mockCallRetention(recording: string, endedAt: string | null, dispute: MockCallDispute | null = null): MockCallRetention {
  const ready = (recording === 'READY' || recording === 'EXPIRED') && endedAt !== null;
  return mockRetentionView('READY', { retainUntil: ready ? mockRetainUntil(endedAt) : null, dispute, copy: dispute && ready ? 'STORED' : null }).retention;
}
