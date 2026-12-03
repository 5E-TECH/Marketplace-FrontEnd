import { describe, expect, it } from 'vitest';
import { attemptLogFrom } from './adminLeadsApi';

describe('attemptLogFrom (BE-42 `attempts[]` → karta urinishlari)', () => {
  it('qo‘ng‘iroqdan davomiylik, yozuv holati va ID; qo‘ng‘iroqsiz urinish — yozuv yo‘q', () => {
    const log = attemptLogFrom([
      { at: '2026-12-02T17:20:21.257Z', operatorName: 'Dilnoza Rahimova', outcome: 'CONFIRMED', comment: 'tasdiq', call: { id: '1', startedAt: '2026-12-02T17:19:58.000Z', answered: true, durationSeconds: 16, recording: 'READY' } },
      { at: '2026-12-02T16:00:00.000Z', operatorName: 'Dilnoza Rahimova', outcome: 'NO_ANSWER', comment: null, call: { id: '2', startedAt: '2026-12-02T15:59:40.000Z', answered: false, durationSeconds: null, recording: 'PENDING' } },
      { at: '2026-12-01T16:40:41.836Z', operatorName: 'Dilnoza Rahimova', outcome: 'REJECTED', comment: 'qimmat', call: null },
    ]);
    expect(log[0]).toMatchObject({ outcome: 'CONFIRMED', durationSeconds: 16, recording: 'READY', callId: '1', comment: 'tasdiq' });
    expect(log[1]).toMatchObject({ recording: 'AFTER_CALL', callId: '2', durationSeconds: null });
    expect(log[2]).toMatchObject({ recording: null, callId: null, comment: 'qimmat' });
  });
});
