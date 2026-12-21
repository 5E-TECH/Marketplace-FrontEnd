import { describe, expect, it } from 'vitest';
import type { OperatorStatsRow } from '../../../features/staff/model/operatorTypes';
import type { TeamMember } from '../../../features/staff/model/teamTypes';
import type { QueueOperator } from '../../../features/supervisor/model/supervisorTypes';
import { activityGroup, buildNowRows, median, nowCounts, percent, teamTotals } from './nowRows';

const NOW = Date.parse('2027-01-14T09:37:00Z'); // 14:37 Toshkent
const op = (id: string, state: QueueOperator['state'], extra: Partial<QueueOperator> = {}): QueueOperator => ({
  operatorId: id, name: id, state, since: null, activeBookings: 0, maxBookings: 5, scheduledCalls: 0, activity: null, ...extra,
});
const stat = (id: string, attempts: number, confirmed: number, valid: number, firstCall: number | null): OperatorStatsRow => ({
  operatorId: id, attempts, confirmed, valid, approveRate: null, firstCallMedianMinutes: firstCall,
});
const member = (id: string, extra: { isBlocked?: boolean; isActive?: boolean } = {}) => ({
  user: { id, role: 'OPERATOR_LEAD', name: `Ism ${id}`, firstName: 'Ism', lastName: id, isBlocked: extra.isBlocked ?? false, isActive: extra.isActive ?? true, lastLoginAt: '2027-01-14T04:00:00Z' },
  softphone: null, inactive: null, request: null,
}) as unknown as TeamMember;

describe('nazoratchi «Hozir» qatorlari', () => {
  it('tartib: onlayn, tanaffus, bugun chiqqan oflayn, bugun kirmagan; jamoa bloklanganini chiqarib tashlaydi', () => {
    const operators = [
      op('A', 'OFFLINE', { since: '2027-01-13T15:00:00Z' }),
      op('B', 'BREAK', { since: '2027-01-14T09:15:00Z' }),
      op('C', 'OFFLINE', { since: '2027-01-14T09:20:00Z' }),
      op('D', 'ONLINE'),
      op('E', 'ONLINE'),
    ];
    const { rows, blocked } = buildNowRows(operators, [member('A'), member('B'), member('C'), member('D'), member('E', { isBlocked: true }), member('F')], null, NOW);
    expect(rows.map((row) => row.id)).toEqual(['D', 'B', 'C', 'A', 'F']);
    expect(blocked).toEqual(['Ism E.']);
    expect(rows.find((row) => row.id === 'F')?.operator.state).toBe('OFFLINE');
  });

  it('jamoa bo‘lmasa — hamma operator; sonlar va guruhlar', () => {
    const operators = [
      op('A', 'ONLINE', { activity: { kind: 'IN_CALL', leadId: 'L-1', since: null }, activeBookings: 1 }),
      op('B', 'ONLINE', { activity: { kind: 'RINGING', leadId: 'L-2', since: null } }),
      op('C', 'ONLINE'),
      op('D', 'BREAK'),
    ];
    const { rows } = buildNowRows(operators, null, null, NOW);
    expect(nowCounts(rows)).toEqual({ total: 4, online: 3, onBreak: 1, offline: 0, free: 1, busy: 2 });
    expect(rows.map((row) => activityGroup(row.operator))).toEqual(['talking', 'dialing', 'waiting', null]);
  });

  it('jamoa jami: yig‘indi, foiz va medianalar medianasi', () => {
    const operators = [op('A', 'ONLINE', { activeBookings: 2, scheduledCalls: 3 }), op('B', 'OFFLINE', { activeBookings: 1, scheduledCalls: 1 }), op('C', 'ONLINE')];
    const { rows } = buildNowRows(operators, null, [stat('A', 38, 9, 22, 4), stat('B', 30, 7, 15, 6)], NOW);
    const totals = teamTotals(rows);
    expect(totals).toMatchObject({ bookings: 2, scheduled: 4, attempts: 68, confirmed: 16, valid: 37, firstCallMedian: 5, sold: null });
    expect(percent(totals.confirmed, totals.valid)).toBe(43);
    expect(percent(1, 0)).toBeNull();
    // Backend bilan bir xil yaxlitlash: 29 / 200 — 15 (suzuvchi `29 / 200 * 100` — 14).
    expect(percent(29, 200)).toBe(15);
    expect(median([5, 1, 9])).toBe(5);
    expect(median([])).toBeNull();
  });

  it('QA 12-21: qatori yo‘q operator (backend davrda ishlamaganga qator bermaydi) — «—»; jami faqat kelgan qatorlardan', () => {
    const operators = [op('A', 'ONLINE'), op('C', 'ONLINE')];
    const loaded = buildNowRows(operators, null, [stat('A', 38, 9, 22, 4)], NOW).rows;
    expect(loaded.find((row) => row.id === 'C')?.stats).toBeNull();
    expect(teamTotals(loaded)).toMatchObject({ attempts: 38, confirmed: 9, valid: 22, firstCallMedian: 4 });
    expect(buildNowRows(operators, null, null, NOW).rows.every((row) => row.stats === null)).toBe(true);
  });
});
