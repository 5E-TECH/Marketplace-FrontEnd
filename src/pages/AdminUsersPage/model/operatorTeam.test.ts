import { describe, expect, it } from 'vitest';
import type { OperatorPhone } from '../../../features/staff/model/operatorPhone';
import type { OperatorLive, OperatorStatsRow } from '../../../features/staff/model/operatorTypes';
import type { UserAccount } from '../../../features/staff/model/staffTypes';
import { bookingsValue, buildRows, matchesRow, parseTeamFilters, sortRows, teamSummary, type TeamFilters } from './operatorTeam';

/** FE-15 «Operatorlar jamoasi»: qatorlar (jonli holat + telefon (FE-105) + ko'rsatkich), filtrlar, jamoa yig'indisi. */
const user = (id: string, name: string, patch: Partial<UserAccount> = {}): UserAccount => ({
  id, code: id, name, firstName: name.split(' ')[0] ?? '', lastName: name.split(' ')[1] ?? '', phone: '+998901112233', role: 'OPERATOR_LEAD', roleRaw: 'OPERATOR_LEAD',
  isActive: true, isBlocked: false, totpEnabledAt: null, createdAt: '2026-11-01T08:00:00.000Z', ...patch,
});
const live = (operatorId: string, state: OperatorLive['state'], patch: Partial<OperatorLive> = {}): OperatorLive => ({
  operatorId, name: operatorId, state, since: null, activeBookings: 1, maxBookings: 5, scheduledCalls: 2, activity: null, ...patch,
});
const phone = (operatorId: string, kind: OperatorPhone['kind'] = 'EXTENSION'): OperatorPhone => ({
  operatorId, kind, value: kind === 'MOBILE' ? '+998901112233' : operatorId.slice(2), updatedBy: 'U-0007', updatedAt: '2026-12-01T08:00:00.000Z',
});
const stats = (operatorId: string, attempts: number, confirmed: number, valid: number, median: number | null): OperatorStatsRow => ({
  operatorId, attempts, confirmed, valid, approveRate: Math.round((confirmed / valid) * 100), firstCallMedianMinutes: median,
});

const users = [user('U-1', 'Zarina H'), user('U-2', 'Ali V'), user('U-3', 'Kamron D', { isBlocked: true }), user('U-4', 'Lola A')];
const rows = buildRows(users, [live('U-1', 'ONLINE'), live('U-2', 'BREAK', { scheduledCalls: 0 }), live('U-3', 'ONLINE')], new Map([['U-1', phone('U-1', 'MOBILE')], ['U-2', phone('U-2')], ['U-3', phone('U-3')], ['U-4', null]]), [stats('U-1', 30, 7, 15, 5), stats('U-2', 20, 5, 12, 7), stats('U-4', 10, 1, 3, null)]);

describe('operatorlar jadvali', () => {
  it('blok jonli holatdan ustun; ro‘yxatda yo‘q — oflayn; telefon biriktirilmagan — null, hali kelmagan — undefined', () => {
    expect(rows.map((row) => row.presence)).toEqual(['ONLINE', 'BREAK', 'BLOCKED', 'OFFLINE']);
    expect(rows[3].phone).toBeNull();
    expect(buildRows(users, [], undefined, undefined)[0]).toMatchObject({ phone: undefined, stats: undefined });
    expect(bookingsValue(rows[0])).toBe('1/5 · +2');
    expect(bookingsValue(rows[1])).toBe('1/5');
    expect(bookingsValue(rows[2])).toBe('—');
    // QA 12-21: ko'rsatkichlar kelgan, lekin operator qatori yo'q (backend davrda ishlamaganga qator bermaydi) —
    // dizayndagi «bugun kirmagan» kabi «—».
    expect(rows[2].stats).toBeNull();
  });

  it('filtrlar URL dan; holat, telefon turi / biriktirilmagan va qidiruv; «Bugun» — urinishlar bo‘yicha', () => {
    const filters = parseTeamFilters(new URLSearchParams('state=BLOCKED&phone=MOBILE&period=week&sort=attempts&q=ali'));
    expect(filters).toEqual({ search: 'ali', presence: 'BLOCKED', phone: 'MOBILE', period: 'week', sort: 'attempts' });
    const none = parseTeamFilters(new URLSearchParams('state=x&phone=SIP'));
    expect(none).toMatchObject({ presence: '', phone: '' });
    const ids = (filter: TeamFilters['phone']) => rows.filter((row) => matchesRow(row, { ...none, phone: filter })).map((row) => row.user.id);
    expect(ids('MOBILE')).toEqual(['U-1']);
    expect(ids('EXTENSION')).toEqual(['U-2', 'U-3']);
    expect(ids('NONE')).toEqual(['U-4']);
    // Telefoni hali kelmagan qator hech qaysi telefon filtriga tushmaydi.
    expect(buildRows(users, [], undefined, undefined).filter((row) => matchesRow(row, { ...none, phone: 'NONE' }))).toEqual([]);
    expect(rows.filter((row) => matchesRow(row, { ...none, search: 'lola' })).map((row) => row.user.id)).toEqual(['U-4']);
    expect(sortRows(rows, 'name').map((row) => row.user.name)).toEqual(['Ali V', 'Kamron D', 'Lola A', 'Zarina H']);
    expect(sortRows(rows, 'attempts').map((row) => row.user.id)).toEqual(['U-1', 'U-2', 'U-4', 'U-3']);
  });

  it('jamoa yig‘indisi: holatlar, tasdiq foizi (tasdiqlangan / yaroqli), mediana, bronlar, telefonlar (ofis / masofadan — bloklanganlarsiz)', () => {
    const summary = teamSummary(rows);
    expect(summary.counts).toEqual({ ONLINE: 1, BREAK: 1, OFFLINE: 1, BLOCKED: 1 });
    expect(summary).toMatchObject({ attempts: 60, confirmed: 13, valid: 30, rate: 43, median: 6, bookings: 2, scheduled: 2, assigned: 3, office: 1, remote: 1, hasPhones: true });
    expect(teamSummary(buildRows(users, [], undefined, undefined))).toMatchObject({ assigned: 0, hasPhones: false });
  });
});
