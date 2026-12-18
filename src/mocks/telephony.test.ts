import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  advanceMockCall,
  checkMockCallResult,
  configureMockTelephony,
  deleteMockOperatorPhone,
  getMockCall,
  hangupMockCall,
  mockCallEnabled,
  mockOperatorPhone,
  resetMockTelephony,
  setMockOperatorPhone,
  startMockCall,
} from './telephony';

const lead = { leadId: 'L-1284', operatorId: 'U-0003', operatorName: 'Dilnoza R.', customerName: 'Aziza' };

describe('mock telefoniya (BE-15 call.service bilan bir xil qoidalar)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: Date.parse('2027-01-14T09:36:00Z') });
    resetMockTelephony();
    configureMockTelephony({ configured: true });
  });
  afterEach(() => vi.useRealTimers());

  it('provayder ulanmagan — 503, callEnabled false', () => {
    configureMockTelephony({ configured: false });
    expect(mockCallEnabled('U-0003')).toBe(false);
    expect(startMockCall(lead)).toMatchObject({ status: 503, errorCode: 'TELEPHONY_NOT_CONFIGURED' });
  });

  it('TEL-2: 3 soniyada mijoz bilan ulanadi; bitta operatorda bitta tugamagan qo‘ng‘iroq', () => {
    const started = startMockCall(lead);
    if ('errorCode' in started) throw new Error(started.message);
    expect(started.status).toBe('REQUESTED');
    expect(startMockCall(lead)).toMatchObject({ status: 409, errorCode: 'CALL_ACTIVE' });
    vi.advanceTimersByTime(1_300);
    expect(getMockCall('U-0003', started.id)?.status).toBe('RINGING_CUSTOMER');
    vi.advanceTimersByTime(1_500);
    const talking = getMockCall('U-0003', started.id);
    expect(talking).toMatchObject({ status: 'CONNECTED', recording: 'LIVE', notice: { state: 'PLAYING', seconds: 6 } });
    // Boshqa operator bu qo'ng'iroqni ko'rmaydi.
    expect(getMockCall('U-0099', started.id)).toBeNull();
    vi.advanceTimersByTime(60_000);
    const ended = hangupMockCall('U-0003', started.id);
    expect(ended).toMatchObject({ status: 'ENDED', endReason: 'ANSWERED', durationSeconds: 60, recording: 'PENDING', suggestedOutcome: null });
    vi.advanceTimersByTime(3_000);
    expect(getMockCall('U-0003', started.id)?.recording).toBe('READY');
  });

  it('TEL-4: javob bermadi — server taklif qiladi; boshqa natija yoki qo‘ng‘iroqsiz — 409', () => {
    expect(checkMockCallResult('L-1284', 'U-0003', 'NO_ANSWER').error?.errorCode).toBe('CALL_REQUIRED');
    configureMockTelephony({ scenario: 'NO_ANSWER' });
    const started = startMockCall(lead);
    if ('errorCode' in started) throw new Error(started.message);
    expect(checkMockCallResult('L-1284', 'U-0003', 'NO_ANSWER').error?.errorCode).toBe('CALL_ACTIVE');
    vi.advanceTimersByTime(10_000);
    expect(getMockCall('U-0003', started.id)).toMatchObject({ status: 'ENDED', endReason: 'NO_ANSWER', suggestedOutcome: 'NO_ANSWER', recording: 'NONE' });
    expect(checkMockCallResult('L-1284', 'U-0003', 'BUSY').error?.errorCode).toBe('CALL_OUTCOME_MISMATCH');
    const accepted = checkMockCallResult('L-1284', 'U-0003', 'NO_ANSWER');
    expect(accepted.error).toBeNull();
    expect(accepted.link('L-1284-1')).toMatchObject({ id: started.id, answered: false, recording: 'NONE' });
    // Urinishga bog'langan qo'ng'iroq keyingi natijada hisobga olinmaydi.
    expect(checkMockCallResult('L-1284', 'U-0003', 'NO_ANSWER').error?.errorCode).toBe('CALL_REQUIRED');
  });

  it('qo‘lda bosqich (test): stol telefoni olinmadi; to‘xtatilgan qo‘ng‘iroq — CANCELLED', () => {
    configureMockTelephony({ auto: false });
    const started = startMockCall(lead);
    if ('errorCode' in started) throw new Error(started.message);
    advanceMockCall('RINGING_OPERATOR');
    expect(getMockCall('U-0003', started.id)?.status).toBe('RINGING_OPERATOR');
    expect(hangupMockCall('U-0003', started.id)).toMatchObject({ status: 'ENDED', endReason: 'CANCELLED' });
    const next = startMockCall(lead);
    if ('errorCode' in next) throw new Error(next.message);
    expect(advanceMockCall('ENDED', 'OPERATOR_NO_ANSWER')).toMatchObject({ endReason: 'OPERATOR_NO_ANSWER', suggestedOutcome: null });
  });

  it('provayder boshlamadi — 502; telefon biriktirilmagan — 409', () => {
    configureMockTelephony({ scenario: 'START_FAILED' });
    expect(startMockCall(lead)).toMatchObject({ status: 502, errorCode: 'TELEPHONY_FAILED' });
    configureMockTelephony({ scenario: 'ANSWERED' });
    expect(deleteMockOperatorPhone('U-0003')).toBe(true);
    expect(mockCallEnabled('U-0003')).toBe(false);
    expect(startMockCall(lead)).toMatchObject({ status: 409, errorCode: 'OPERATOR_PHONE_MISSING' });
  });

  it('FE-105: telefon har operatorniki — biriktirilsa callEnabled, mobil — ko‘prik kanali; bitta raqam — bitta operator', () => {
    expect(mockOperatorPhone('U-1055')).toBeNull();
    expect(mockCallEnabled('U-1055')).toBe(false);
    expect(setMockOperatorPhone('U-1055', 'EXTENSION', '1003', 'U-0001')).toBeNull();
    expect(setMockOperatorPhone('U-1055', 'MOBILE', '+998901112233', 'U-0001')).toMatchObject({ operatorId: 'U-1055', kind: 'MOBILE', updatedBy: 'U-0001' });
    expect(mockCallEnabled('U-1055')).toBe(true);
    const started = startMockCall({ ...lead, leadId: 'L-1290', operatorId: 'U-1055' });
    if ('errorCode' in started) throw new Error(started.message);
    expect(started.channel).toBe('APP_BRIDGE');
    expect(startMockCall(lead)).toMatchObject({ channel: 'OFFICE' });
    // O'z raqamini qayta saqlash — band emas.
    expect(setMockOperatorPhone('U-0003', 'EXTENSION', '1003', 'U-0001')).toMatchObject({ value: '1003' });
  });
});
