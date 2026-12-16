import { describe, expect, it } from 'vitest';
import { parseSessions } from './authApi';

const NOW = Date.parse('2026-12-16T12:00:00Z');

describe('parseSessions — faqat faol sessiyalar (audit N5)', () => {
  it('bekor qilingan, muddati o‘tgan va active=false qatorlar ko‘rsatilmaydi', () => {
    const rows = parseSessions({
      data: [
        { id: 'a', createdAt: '2026-12-15T08:00:00Z', expiresAt: '2026-12-20T08:00:00Z', current: false, active: true },
        { id: 'b', createdAt: '2026-12-16T09:00:00Z', expiresAt: '2026-12-20T08:00:00Z', current: false, active: false },
        { id: 'c', createdAt: '2026-12-10T09:00:00Z', expiresAt: '2026-12-11T09:00:00Z', current: false, active: true },
        { id: 'd', createdAt: '2026-12-16T10:00:00Z', revokedAt: '2026-12-16T11:00:00Z' },
        { id: 'e', createdAt: '2026-12-16T11:00:00Z', expiresAt: '2026-12-20T08:00:00Z', active: true },
      ],
    }, NOW);
    expect(rows.map((row) => row.id)).toEqual(['e', 'a']);
    expect(rows.every((row) => !row.current)).toBe(true);
    expect(rows[0]).toMatchObject({ userAgent: null, ipAddress: null, lastUsedAt: null });
  });

  it('backend joriy sessiyani bildirsa — u birinchi', () => {
    const rows = parseSessions([
      { id: 'x', createdAt: '2026-12-16T11:00:00Z', active: true },
      { id: 'y', createdAt: '2026-12-01T11:00:00Z', active: true, current: true, userAgent: 'Chrome · Linux' },
    ], NOW);
    expect(rows.map((row) => row.id)).toEqual(['y', 'x']);
    expect(rows[0].current).toBe(true);
  });

  it('ro‘yxat bo‘lmasa — format xatosi', () => {
    expect(() => parseSessions({ data: { foo: 1 } }, NOW)).toThrow();
  });
});
