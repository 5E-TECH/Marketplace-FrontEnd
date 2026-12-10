import { AxiosError, AxiosHeaders } from 'axios';
import { describe, expect, it } from 'vitest';
import type { QueueOperator, RedList, RedListItem } from '../model/supervisorTypes';
import { diffRedList, inRedTab, redProducts, sortRedItems, transferErrorKind, transferTargets } from './redList';

const operator = (id: string, name: string, state: QueueOperator['state'], activeBookings: number, kind: NonNullable<QueueOperator['activity']>['kind'] | null = null): QueueOperator => ({
  operatorId: id, name, state, since: null, activeBookings, maxBookings: 5, scheduledCalls: 0,
  activity: kind ? { kind, leadId: null, since: null } : null,
});

const item = (leadId: string, reason: RedListItem['reason'], waitingMinutes: number, extra: Partial<RedListItem> = {}): RedListItem => ({
  leadId, customerName: 'Mijoz', productId: 'P1', productName: 'Oshxona tarozisi', reason, status: reason === 'NEW_WAITING' ? 'NEW' : 'CALLBACK',
  since: new Date(Date.UTC(2027, 0, 14, 9, 0) - waitingMinutes * 60_000).toISOString(), waitingMinutes, operatorId: null, operatorState: null,
  queuePosition: 1, returnsToQueueAt: null, attempts: 0, ...extra,
});

const list = (items: RedListItem[], generatedAt = '2027-01-14T09:38:00.000Z'): RedList => ({
  generatedAt, queueSize: 14, newWaiting: items.filter((row) => row.reason === 'NEW_WAITING').length,
  callbackOverdue: items.filter((row) => row.reason === 'CALLBACK_OVERDUE').length, items,
});

const apiError = (status: number, errorCode?: string) => {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError('xato', 'ERR_BAD_REQUEST', config, null, { status, statusText: '', headers: {}, config, data: { statusCode: status, message: 'xato', errorCode } });
};

describe('qizil ro‘yxat', () => {
  it('tablar sababga ko‘ra ajratadi, mahsulotlar nom bo‘yicha', () => {
    const rows = [item('L-1', 'NEW_WAITING', 30), item('L-2', 'CALLBACK_OVERDUE', 16, { productId: 'P2', productName: 'Elektr choynak' })];
    expect(rows.filter((row) => inRedTab(row, 'new')).map((row) => row.leadId)).toEqual(['L-1']);
    expect(rows.filter((row) => inRedTab(row, 'overdue')).map((row) => row.leadId)).toEqual(['L-2']);
    expect(rows.filter((row) => inRedTab(row, 'all'))).toHaveLength(2);
    expect(redProducts(rows).map((row) => row.name)).toEqual(['Elektr choynak', 'Oshxona tarozisi']);
    expect(sortRedItems([rows[1], rows[0]]).map((row) => row.leadId)).toEqual(['L-1', 'L-2']);
  });

  it('o‘tkazish: faqat onlayn, bronlari kami va bo‘shrog‘i tepada; lid egasi chiqmaydi', () => {
    const operators = [
      operator('U-3', 'Dilnoza R.', 'ONLINE', 1, 'IN_CALL'),
      operator('U-6', 'Feruza Y.', 'BREAK', 0),
      operator('U-9', 'Shohruh M.', 'ONLINE', 2, 'IN_CALL'),
      operator('U-1', 'Umida S.', 'ONLINE', 1, 'WRAP_UP'),
      operator('U-4', 'Lola A.', 'OFFLINE', 0),
    ];
    const targets = transferTargets(operators, [{ operatorId: null }]);
    expect(targets.online.map((row) => row.name)).toEqual(['Umida S.', 'Dilnoza R.', 'Shohruh M.']);
    expect(targets.onBreak).toEqual(['Feruza Y.']);
    expect(targets.offline).toEqual(['Lola A.']);
    expect(transferTargets(operators, [{ operatorId: 'U-1' }]).online.map((row) => row.name)).toEqual(['Dilnoza R.', 'Shohruh M.']);
  });

  it('xato turi: 409 kodlari, 404 — o‘tkazilmaydi, aloqa — tarmoq', () => {
    expect(transferErrorKind(apiError(409, 'OPERATOR_ON_BREAK'))).toBe('OPERATOR_ON_BREAK');
    expect(transferErrorKind(apiError(409, 'BOOKING_LIMIT_REACHED'))).toBe('BOOKING_LIMIT_REACHED');
    expect(transferErrorKind(apiError(404, 'NOT_FOUND'))).toBe('LEAD_NOT_TRANSFERABLE');
    expect(transferErrorKind(apiError(503))).toBe('NETWORK');
    expect(transferErrorKind(new AxiosError('Network Error', 'ERR_NETWORK'))).toBe('NETWORK');
    expect(transferErrorKind(apiError(400, 'VALIDATION_ERROR'))).toBe('OTHER');
  });

  it('daqiqalik o‘zgarish: chiqqan lid va qolganlarining kutishi; o‘zi o‘tkazgani hisobga olinmaydi', () => {
    const prev = list([item('L-1277', 'NEW_WAITING', 39), item('L-1255', 'CALLBACK_OVERDUE', 16), item('L-1282', 'NEW_WAITING', 12)]);
    const next = list([item('L-1277', 'NEW_WAITING', 40), item('L-1282', 'NEW_WAITING', 13)], '2027-01-14T09:39:00.000Z');
    const change = diffRedList(prev, next);
    expect(change?.removed.map((row) => row.leadId)).toEqual(['L-1255']);
    expect(change?.added).toEqual([]);
    expect(change?.minutes).toBe(1);
    expect(change?.at).toBe(Date.parse('2027-01-14T09:39:00.000Z'));
    expect(diffRedList(prev, next, new Set(['L-1255']))).toBeNull();
    expect(diffRedList(prev, prev)).toBeNull();
  });
});
