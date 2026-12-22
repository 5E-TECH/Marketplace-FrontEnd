import type { components } from '../generated/api-types';

/**
 * BE-52 (TEL-6): qo'ng'iroq javobidagi `retention` — yozuv saqlash muddati, nizo belgisi va o'z nusxasi
 * (`LeadCallDto.retention`). Backenddagidek: yozuv bor (`READY`, `PENDING`) — tugagan vaqtdan 90 kun, nizoli bo'lsa
 * nizo muddati (qaysi kechroq); yozuv yo'q — `keepUntil: null`. O'z nusxasi faqat nizoli yozuvda.
 */
export type MockCallRetention = components['schemas']['CallRecordingRetentionDto'];
type Dispute = components['schemas']['CallRecordingDisputeDto'];

/** Sukut saqlash muddati, kun (`GET /calls/recording-retention` → `retentionDays`). */
export const MOCK_RECORDING_KEEP_DAYS = 90;
const DAY = 24 * 60 * 60 * 1000;

export function mockCallRetention(recording: string, endedAt: string | null, dispute: Dispute | null = null): MockCallRetention {
  const stored = recording === 'READY' || recording === 'PENDING';
  const normal = stored && endedAt ? new Date(Date.parse(endedAt) + MOCK_RECORDING_KEEP_DAYS * DAY).toISOString() : null;
  const keepUntil = dispute && normal ? (Date.parse(dispute.until) > Date.parse(normal) ? dispute.until : normal) : normal;
  return { keepUntil, dispute: stored ? dispute : null, copy: stored && dispute ? 'STORED' : null };
}
