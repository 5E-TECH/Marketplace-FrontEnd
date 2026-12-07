import { describe, expect, it } from 'vitest';
import type { AdminLeadCard, AdminLeadsPage } from '../model/adminLeadTypes';
import { shortLeadCardNames, shortLeadPageNames } from './leadPeople';

describe('lid: operator va sotuvchi ismi qisqa (dizayn «Dilnoza R.»)', () => {
  it('ro‘yxat va tekshiruv banneri; mijoz ismi o‘zgarmaydi', () => {
    const page = {
      items: [{ id: '1', customerName: 'Rustam Karimov', affiliateName: 'Jasur Toshmatov', operatorName: 'Dilnoza Rahimova' }, { id: '2', customerName: 'Aziza', affiliateName: null, operatorName: null }],
      review: { count: 3, streamCode: 'k7m2qa', affiliateName: 'Jasur Toshmatov', from: 't', to: 't' },
    } as unknown as AdminLeadsPage;
    const short = shortLeadPageNames(page);
    expect(short.items.map((item) => [item.customerName, item.affiliateName, item.operatorName])).toEqual([['Rustam Karimov', 'Jasur T.', 'Dilnoza R.'], ['Aziza', null, null]]);
    expect(short.review?.affiliateName).toBe('Jasur T.');
  });

  it('karta: operator, urinishlar, tarix, yopgan va qayta ochgan; «Tizim» o‘zgarmaydi', () => {
    const card = {
      id: '1', customerName: 'Rustam Karimov',
      history: [{ at: 't', fromStatus: null, toStatus: 'NEW', actor: 'Tizim', note: null }, { at: 't', fromStatus: 'NEW', toStatus: 'BOOKED', actor: 'Dilnoza Rahimova', note: null }],
      attempts: [{ at: 't', operatorName: 'Dilnoza Rahimova', outcome: 'NO_ANSWER', comment: null }],
      operator: { id: 'U-3', name: 'Dilnoza Rahimova', state: 'ONLINE', since: null, inCall: false },
      stream: { code: 'k7m2qa', affiliateName: 'Jasur Toshmatov' },
      reopened: { at: 't', by: 'Akbar Toshev', reason: 'r' },
      closedBy: { name: 'Shohruh Mirzayev', at: 't' },
      affiliateName: 'Jasur Toshmatov',
    } as unknown as AdminLeadCard;
    const short = shortLeadCardNames(card);
    expect(short.customerName).toBe('Rustam Karimov');
    expect(short.history.map((entry) => entry.actor)).toEqual(['Tizim', 'Dilnoza R.']);
    expect(short.attempts[0].operatorName).toBe('Dilnoza R.');
    expect(short.operator?.name).toBe('Dilnoza R.');
    expect(short.stream?.affiliateName).toBe('Jasur T.');
    expect(short.reopened?.by).toBe('Akbar T.');
    expect(short.closedBy?.name).toBe('Shohruh M.');
    expect(short.affiliateName).toBe('Jasur T.');
  });
});
