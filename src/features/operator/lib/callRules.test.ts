import { describe, expect, it } from 'vitest';
import type { LeadCall } from '../model/operatorTypes';
import { callClock, callPhase, callSeconds, detectedOutcome, isCallLive, noticeProgress } from './callRules';

const T0 = Date.parse('2027-01-14T09:36:00Z');
const at = (seconds: number) => new Date(T0 + seconds * 1000).toISOString();

const call = (patch: Partial<LeadCall> = {}): LeadCall => ({
  id: '90001', leadId: 'L-1284', operatorId: '3', operatorName: 'Dilnoza R.', customerName: 'Aziza', channel: 'OFFICE',
  status: 'REQUESTED', requestedAt: at(0), answeredAt: null, endedAt: null, durationSeconds: null, endReason: null,
  suggestedOutcome: null, recording: 'NONE', attemptId: null, retention: { keepUntil: null, dispute: null, copy: null }, ...patch,
});

describe('qo‘ng‘iroq holatlari (BE-15, operator-softfon 1–18)', () => {
  it('bosqichlar: ulanmoqda → jiringlamoqda → suhbat → tugadi', () => {
    const browser = { device: 'BROWSER' as const };
    expect(callPhase(null, browser)).toBe('idle');
    expect(callPhase(null, { ...browser, starting: true })).toBe('connecting');
    expect(callPhase(call(), browser)).toBe('connecting');
    expect(callPhase(call({ status: 'RINGING_OPERATOR' }), browser)).toBe('connecting');
    expect(callPhase(call({ status: 'RINGING_CUSTOMER' }), browser)).toBe('ringing');
    expect(callPhase(call({ status: 'CONNECTED', answeredAt: at(3) }), browser)).toBe('talk');
    const ended = call({ status: 'ENDED', answeredAt: at(3), endedAt: at(111), endReason: 'ANSWERED', durationSeconds: 108 });
    expect(callPhase(ended, browser)).toBe('ended');
    expect(isCallLive(ended)).toBe(false);
    expect(isCallLive(call({ status: 'CONNECTED', answeredAt: at(3) }))).toBe(true);
  });

  it('TEL-4: javob bermadi, band, o‘chiq — tizim aniqlaydi (suggestedOutcome yoki tugash sababi)', () => {
    const device = { device: 'BROWSER' as const };
    const noAnswer = call({ status: 'ENDED', endedAt: at(9), endReason: 'NO_ANSWER', suggestedOutcome: 'NO_ANSWER' });
    expect(callPhase(noAnswer, device)).toBe('detected');
    expect(detectedOutcome(noAnswer)).toBe('NO_ANSWER');
    expect(detectedOutcome(call({ status: 'ENDED', endedAt: at(2), endReason: 'BUSY' }))).toBe('BUSY');
    expect(detectedOutcome(call({ status: 'ENDED', endedAt: at(2), endReason: 'UNREACHABLE' }))).toBe('PHONE_OFF');
    // Suhbat bo'lgan, operator to'xtatgan, provayder xatosi — taklif yo'q.
    expect(detectedOutcome(call({ status: 'ENDED', endReason: 'ANSWERED', answeredAt: at(3), endedAt: at(9) }))).toBeNull();
    expect(detectedOutcome(call({ status: 'ENDED', endReason: 'CANCELLED', endedAt: at(2) }))).toBeNull();
    expect(callPhase(call({ status: 'ENDED', endReason: 'CANCELLED', endedAt: at(2) }), device)).toBe('cancelled');
    expect(callPhase(call({ status: 'FAILED', endReason: 'FAILED', endedAt: at(3) }), device)).toBe('failed');
  });

  it('stol telefoni: jiringlayapti (12) va olinmadi (14); softfonda olinmasa — «ulanmadi»', () => {
    expect(callPhase(call({ status: 'RINGING_OPERATOR' }), { device: 'DESK' })).toBe('deskRinging');
    const missed = call({ status: 'ENDED', endedAt: at(6), endReason: 'OPERATOR_NO_ANSWER' });
    expect(callPhase(missed, { device: 'DESK' })).toBe('deskMissed');
    expect(callPhase(missed, { device: 'BROWSER' })).toBe('failed');
    // Mobil ko'prik (masofaviy operator) — stol telefoni emas.
    expect(callPhase(call({ status: 'RINGING_OPERATOR', channel: 'APP_BRIDGE' }), { device: 'DESK' })).toBe('connecting');
  });

  it('soat: jiringlash — so‘rovdan, suhbat — javobdan, tugagan — davomiylik', () => {
    const now = T0 + 8_000;
    expect(callSeconds(call({ status: 'RINGING_CUSTOMER' }), 'ringing', now)).toBe(8);
    expect(callSeconds(call({ status: 'CONNECTED', answeredAt: at(6) }), 'talk', now)).toBe(2);
    expect(callSeconds(call({ status: 'ENDED', answeredAt: at(3), endedAt: at(111), durationSeconds: 108 }), 'ended', now)).toBe(108);
    expect(callSeconds(call({ status: 'ENDED', endReason: 'NO_ANSWER', endedAt: at(9) }), 'detected', now)).toBe(0);
    expect(callSeconds(call(), 'connecting', now)).toBeNull();
    expect(callClock(108)).toBe('01:48');
    expect(callClock(3725)).toBe('1:02:05');
  });

  it('ogohlantirish chizig‘i (taklif `notice`): eshittirilayotganda 0…1, aks holda null', () => {
    const talking = call({ status: 'CONNECTED', answeredAt: at(0), notice: { state: 'PLAYING', seconds: 6 } });
    expect(noticeProgress(talking, T0 + 3_000)).toBeCloseTo(0.5);
    expect(noticeProgress(talking, T0 + 9_000)).toBe(1);
    expect(noticeProgress(call({ status: 'CONNECTED', answeredAt: at(0) }), T0)).toBeNull();
    expect(noticeProgress({ ...talking, notice: { state: 'SKIPPED', seconds: 6 } }, T0)).toBeNull();
  });
});
