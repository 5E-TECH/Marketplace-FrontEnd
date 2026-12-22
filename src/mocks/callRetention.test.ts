import { describe, expect, it } from 'vitest';
import { mockClearDispute, mockDisputeUntil, mockMarkDispute, mockRetainUntil, mockRetentionView, type MockRetentionState } from './callRetention';

/** BE-52 mock = backend: `GREATEST(retain_until, dispute_until)`, `markCalls`, `clearDispute`, `EXPIRED`. */
describe('yozuv saqlash muddati (mock)', () => {
  const ended = '2027-01-14T08:54:36.000Z';
  const state = (): MockRetentionState => ({ retainUntil: mockRetainUntil(ended), dispute: null, copy: null });

  it('oddiy muddat — 90 kun; o‘tgach READY → EXPIRED; yozuv kelmagan — keepUntil yo‘q', () => {
    expect(mockRetentionView('READY', state(), Date.parse('2027-02-01T00:00:00Z'))).toEqual({
      recording: 'READY', retention: { keepUntil: '2027-04-14T08:54:36.000Z', dispute: null, copy: null },
    });
    expect(mockRetentionView('READY', state(), Date.parse('2027-04-14T08:54:36.000Z')).recording).toBe('EXPIRED');
    expect(mockRetentionView('MISSING', { retainUntil: null, dispute: null, copy: null }).retention.keepUntil).toBeNull();
  });

  it('nizo: 1 yil (UTC yil +1), qayta belgilansa faqat uzayadi, birinchi sabab va izoh qoladi; olinsa — PENDING nusxa o‘chadi', () => {
    const keep = state();
    const at = Date.parse('2027-01-15T10:00:00Z');
    expect(mockMarkDispute(keep, 'ADMIN', 'Mijoz e’tirozi — narx', at)).toBe(true);
    expect(keep.dispute).toEqual({ reason: 'ADMIN', note: 'Mijoz e’tirozi — narx', at: '2027-01-15T10:00:00.000Z', until: '2028-01-15T10:00:00.000Z' });
    expect(keep.copy).toBe('PENDING');
    expect(mockRetentionView('READY', keep, Date.parse('2027-06-01T00:00:00Z'))).toMatchObject({ recording: 'READY', retention: { keepUntil: '2028-01-15T10:00:00.000Z' } });
    expect(mockMarkDispute(keep, 'FRAUD', null, at - 1)).toBe(false);
    expect(mockMarkDispute(keep, 'FRAUD', null, at + 60_000)).toBe(true);
    expect(keep.dispute).toMatchObject({ reason: 'ADMIN', note: 'Mijoz e’tirozi — narx', at: '2027-01-15T10:00:00.000Z', until: mockDisputeUntil(at + 60_000) });
    mockClearDispute(keep);
    expect(keep).toMatchObject({ dispute: null, copy: null });
    expect(mockRetentionView('READY', keep, Date.parse('2027-06-01T00:00:00Z')).recording).toBe('EXPIRED');
  });
});
