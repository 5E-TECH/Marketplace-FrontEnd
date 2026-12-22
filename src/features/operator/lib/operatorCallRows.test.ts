import { describe, expect, it } from 'vitest';
import type { OperatorCallRow } from '../model/operatorCallsTypes';
import type { OperatorAttemptItem } from '../model/operatorTypes';
import { callAnswerOf, enrichCalls, resultDetailOf, systemDetected } from './operatorCallRows';

const T0 = Date.parse('2027-01-14T09:21:00Z');
const at = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString();

const call = (patch: Partial<OperatorCallRow> = {}): OperatorCallRow => ({
  id: '501', leadId: '1262', operatorId: '3', operatorName: 'Dilnoza R.', customerName: 'Murod', channel: 'OFFICE',
  status: 'ENDED', requestedAt: at(0), answeredAt: at(0.2), endedAt: at(3.4), durationSeconds: 192, endReason: 'ANSWERED',
  suggestedOutcome: null, recording: 'READY', attemptId: '9001', retention: { keepUntil: null, dispute: null, copy: null }, ...patch,
});

const attempt = (patch: Partial<OperatorAttemptItem> = {}): OperatorAttemptItem => ({
  at: at(4), leadId: '1262', customerName: 'Murod', productName: 'Simsiz quloqchinlar', outcome: 'CONFIRMED', comment: null,
  rejectReason: null, nextAttemptAt: null, durationSeconds: 192,
  call: { id: '501', startedAt: at(0), answered: true, durationSeconds: 192, recording: 'READY' }, ...patch,
});

describe('Mening qo‘ng‘iroqlarim — qator (operator-qongiroqlarim)', () => {
  it('taklif maydonlari kelmasa — urinishdan to‘ldiriladi (call.id bo‘yicha)', () => {
    const [row, other] = enrichCalls(
      [call(), call({ id: '502', productName: 'Elektr choynak', outcome: 'REJECTED' })],
      [attempt(), attempt({ call: { id: '502', startedAt: at(0), answered: true, durationSeconds: 52, recording: 'READY' }, outcome: 'INVALID', productName: 'Boshqa' })],
    );
    expect(row.productName).toBe('Simsiz quloqchinlar');
    expect(row.outcome).toBe('CONFIRMED');
    // Qo'ng'iroqdagi qiymat ustun.
    expect(other.productName).toBe('Elektr choynak');
    expect(other.outcome).toBe('REJECTED');
    expect(enrichCalls([call()], undefined)[0].productName).toBeUndefined();
  });

  it('bir urinishga bog‘langan ikkinchi qo‘ng‘iroq — urinishda ko‘ringan qo‘ng‘iroqning attemptId si orqali to‘ldiriladi', () => {
    // Real backend: bir bronda 2 ta qo'ng'iroq, natija bitta (INVALID) — ikkalasida `attemptId`, urinishda faqat oxirgisi.
    const [shown, earlier, other] = enrichCalls(
      [call({ id: '35', attemptId: '9005' }), call({ id: '34', attemptId: '9005' }), call({ id: '33', attemptId: '9006' })],
      [attempt({ outcome: 'INVALID', productName: 'Simsiz quloqchin', call: { id: '35', startedAt: at(0), answered: true, durationSeconds: 8, recording: 'READY' } })],
    );
    expect(shown.outcome).toBe('INVALID');
    expect(earlier.outcome).toBe('INVALID');
    expect(earlier.productName).toBe('Simsiz quloqchin');
    // Boshqa urinish (ko'ringan qo'ng'irog'i ro'yxatda yo'q) — natija o'ylab topilmaydi.
    expect(other.outcome).toBeUndefined();
  });

  it('Javob: javob berdi; javob bermadi, band, o‘chiq — TEL-4 tizim aniqlagan', () => {
    expect(callAnswerOf(call())).toBe('ANSWERED');
    const missed = call({ answeredAt: null, endReason: 'NO_ANSWER', suggestedOutcome: 'NO_ANSWER', recording: 'NONE', durationSeconds: null });
    expect(callAnswerOf(missed)).toBe('NO_ANSWER');
    expect(systemDetected(missed)).toBe(true);
    expect(callAnswerOf(call({ answeredAt: null, endReason: 'UNREACHABLE' }))).toBe('PHONE_OFF');
    expect(callAnswerOf(call({ answeredAt: null, endReason: 'BUSY' }))).toBe('BUSY');
    expect(callAnswerOf(call({ answeredAt: null, endReason: null, outcome: 'PHONE_OFF' }))).toBe('PHONE_OFF');
    expect(callAnswerOf(call({ answeredAt: null, endReason: 'CANCELLED' }))).toBe('FAILED');
    expect(systemDetected(call())).toBe(false);
  });

  it('Natija izohi: buyurtma, rad sababi, keyinroq, keyingi urinish, nizoli', () => {
    expect(resultDetailOf(call({ outcome: 'CONFIRMED' }), null)).toEqual({ kind: 'ORDER' });
    expect(resultDetailOf(call({ outcome: 'REJECTED', rejectReason: 'NOT_NEEDED' }), null)).toEqual({ kind: 'REJECTED', reason: 'NOT_NEEDED' });
    expect(resultDetailOf(call({ outcome: 'CALL_LATER', nextAttemptAt: at(60) }), null)).toEqual({ kind: 'LATER', outcome: 'CALL_LATER', at: Date.parse(at(60)) });
    expect(resultDetailOf(call({ outcome: null, suggestedOutcome: 'NO_ANSWER', nextAttemptAt: at(15) }), null)).toEqual({ kind: 'NEXT', at: Date.parse(at(15)) });
    expect(resultDetailOf(call({ outcome: 'INVALID' }), null)).toEqual({ kind: 'OUTCOME', outcome: 'INVALID' });
    const until = Date.parse('2028-01-14T09:21:00Z');
    const dispute = { reason: 'ORDER_DISPUTE' as const, note: null, at: at(10), until: '2028-01-14T09:21:00Z' };
    expect(resultDetailOf(call({ outcome: 'CONFIRMED', retention: { keepUntil: dispute.until, dispute, copy: 'STORED' } }), until)).toEqual({ kind: 'DISPUTED', until });
    // Natija hali kiritilmagan (yozuv tayyorlanmoqda) — izoh yo'q.
    expect(resultDetailOf(call({ outcome: null }), null)).toBeNull();
  });
});
