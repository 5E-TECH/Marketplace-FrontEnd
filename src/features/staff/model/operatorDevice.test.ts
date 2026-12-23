import { describe, expect, it } from 'vitest';
import { parseOperatorDevice, unbindReasonValid } from './operatorDevice';

/** FE-69 (taklif BE-94 `GET /admin/operators/devices`, `DELETE …/device`). */
describe('operatorDevice', () => {
  it('server qatori: operator ID si son yoki matn; sana yaroqsiz — null; operatorsiz — tashlanadi', () => {
    expect(parseOperatorDevice({ operatorId: 62, client: 'APP', model: 'Samsung Galaxy A54', os: 'Android', boundAt: '2026-12-14T09:12:00.000Z', lastSeenAt: 'kecha' }))
      .toEqual({ operatorId: '62', client: 'APP', model: 'Samsung Galaxy A54', browser: null, os: 'Android', boundAt: '2026-12-14T09:12:00.000Z', lastSeenAt: null });
    expect(parseOperatorDevice({ client: 'WEB' })).toBeNull();
    expect(parseOperatorDevice('62')).toBeNull();
  });

  it('sabab: bo‘shliqlarsiz 3–500 belgi', () => {
    expect(unbindReasonValid('  ab  ')).toBe(false);
    expect(unbindReasonValid('Telefoni almashdi')).toBe(true);
    expect(unbindReasonValid('x'.repeat(500))).toBe(true);
    expect(unbindReasonValid('x'.repeat(501))).toBe(false);
  });
});
