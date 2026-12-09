import { describe, expect, it } from 'vitest';
import type { QueueLead, QueueOperator } from '../model/supervisorTypes';
import {
  bookedOperators,
  bookedUntilOf,
  filterQueueView,
  isFreeOperator,
  isOverdueCallback,
  isRedNew,
  oldestNewLead,
  operatorCounts,
  returnsToQueueAt,
  splitQueue,
  waitingMinutes,
} from './queueView';

const NOW = Date.parse('2027-01-14T09:37:42.000Z'); // 14:37:42 Toshkent
const MIN = 60_000;
const at = (minutes: number) => new Date(NOW + minutes * MIN).toISOString();

const lead = (patch: Partial<QueueLead>): QueueLead => ({
  id: 'L-1', createdAt: at(-5), status: 'NEW', customerName: 'Mohira', regionName: null, productId: '502', productName: 'Oshxona tarozisi',
  attemptsCount: 0, operatorId: null, operatorName: null, callbackAt: null, queuePosition: null, statusAt: null, ...patch,
});

const operator = (patch: Partial<QueueOperator>): QueueOperator => ({
  operatorId: 'U-1', name: 'Dilnoza R.', state: 'ONLINE', since: null, activeBookings: 0, maxBookings: 5, scheduledCalls: 0, activity: null, ...patch,
});

describe('navbat kesimlari (nazoratchi-navbat)', () => {
  const items = [
    lead({ id: 'L-1277', createdAt: at(-39.6), queuePosition: 3 }),
    lead({ id: 'L-1255', status: 'CALLBACK', operatorId: 'U-1066', callbackAt: at(-16.5), queuePosition: 1 }),
    lead({ id: 'L-1271', status: 'CALLBACK', callbackAt: at(-1.2), queuePosition: 2 }),
    lead({ id: 'L-1256', status: 'BOOKED', operatorId: 'U-1061', statusAt: at(-9.7) }),
    lead({ id: 'L-1267', status: 'BOOKED', operatorId: 'U-1060', statusAt: at(-0.7), bookedUntil: at(9.3) }),
    lead({ id: 'L-1239', status: 'CALLBACK', operatorId: 'U-1058', callbackAt: at(-7.7), productId: '501' }),
    lead({ id: 'L-1238', status: 'CALLBACK', operatorId: 'U-1059', callbackAt: at(2.3) }),
    // Avtomatik qayta urinish, vaqti kelmagan — hech bir tabda yo'q.
    lead({ id: 'L-1290', status: 'CALLBACK', callbackAt: at(40) }),
  ];

  it('navbatda — o‘rni bo‘yicha; bronda — muddati yaqini tepada; rejalashtirilgan — vaqt bo‘yicha', () => {
    const view = splitQueue(items);
    expect(view.queue.map((item) => item.id)).toEqual(['L-1255', 'L-1271', 'L-1277']);
    expect(view.booked.map((item) => item.id)).toEqual(['L-1256', 'L-1267']);
    expect(view.scheduled.map((item) => item.id)).toEqual(['L-1239', 'L-1238']);
    expect(bookedOperators(view.booked)).toBe(2);
  });

  it('bron muddati: taklif `bookedUntil`, aks holda bron vaqti + 10 daqiqa', () => {
    expect(bookedUntilOf(items[3])).toBe(NOW + 0.3 * MIN);
    expect(bookedUntilOf(items[4])).toBe(NOW + 9.3 * MIN);
  });

  it('kutish: qayta qo‘ng‘iroqda — uning vaqtidan, yangida — arizadan; qizil — 10 daqiqadan', () => {
    expect(waitingMinutes(items[0], NOW)).toBe(39);
    expect(waitingMinutes(items[1], NOW)).toBe(16);
    expect(isRedNew(items[0], NOW)).toBe(true);
    expect(isRedNew(lead({ createdAt: at(-7.3) }), NOW)).toBe(false);
    expect(isOverdueCallback(items[5], NOW)).toBe(true);
    expect(isOverdueCallback(items[2], NOW)).toBe(false);
    expect(returnsToQueueAt(items[5])).toBe(NOW + 7.3 * MIN);
  });

  it('mahsulot filtri uchala tabga; eng eski yangi lid', () => {
    const view = filterQueueView(splitQueue(items), '501');
    expect([view.queue.length, view.booked.length, view.scheduled.length]).toEqual([0, 0, 1]);
    expect(oldestNewLead(splitQueue(items).queue)?.id).toBe('L-1277');
    expect(oldestNewLead([])).toBeNull();
  });

  it('rejalashtirilgan — berilgan Toshkent kunidagilari (zaxira yo‘li)', () => {
    const view = splitQueue([...items, lead({ id: 'L-1300', status: 'CALLBACK', operatorId: 'U-1', callbackAt: '2027-01-15T05:00:00.000Z' })], '2027-01-14');
    expect(view.scheduled.map((item) => item.id)).toEqual(['L-1239', 'L-1238']);
  });
});

describe('operatorlar', () => {
  it('bo‘sh operator: onlayn, suhbatda emas, bronlari chegarada emas', () => {
    expect(isFreeOperator(operator({}))).toBe(true);
    expect(isFreeOperator(operator({ activity: { kind: 'IDLE', leadId: null, since: null } }))).toBe(true);
    expect(isFreeOperator(operator({ activity: { kind: 'IN_CALL', leadId: 'L-1', since: null } }))).toBe(false);
    expect(isFreeOperator(operator({ activeBookings: 5 }))).toBe(false);
    expect(isFreeOperator(operator({ state: 'BREAK' }))).toBe(false);
    expect(operatorCounts([operator({}), operator({ state: 'BREAK' }), operator({ state: 'OFFLINE' }), operator({ activity: { kind: 'WRAP_UP', leadId: 'L-2', since: null } })]))
      .toEqual({ online: 2, onBreak: 1, offline: 1, free: 1 });
  });
});
