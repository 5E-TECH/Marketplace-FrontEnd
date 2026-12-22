import { describe, expect, it } from 'vitest';
import { SELECTED_MAX, type StreamDistribution } from '../model/distributionTypes';
import {
  activeIdsOf,
  allInactive,
  DEFAULT_SUMMARY,
  distributionBody,
  draftProblem,
  inactiveOperators,
  namesLine,
  operatorName,
  sameDraft,
  summaryOf,
  waitingMinutes,
} from './distributionRules';

const op = (id: string, name: string | null = `Operator ${id}`, own = false) => ({ id, name, own });
const stream = (mode: StreamDistribution['mode'], operators = [op('9'), op('10')], ownModeEnabled = false): StreamDistribution => ({
  streamId: '2', mode, operators: mode === 'SELECTED' ? operators : [], fallbackMinutes: 10, ownModeEnabled,
});

describe('lid taqsimoti qoidalari (FE-56, BE-82)', () => {
  it('mezon 3: server taqsimotni bermasa yoki ALL — umumiy navbat', () => {
    expect(summaryOf(null, null)).toEqual(DEFAULT_SUMMARY);
    expect(summaryOf(stream('ALL'), [op('9')])).toEqual(DEFAULT_SUMMARY);
  });

  it('mezon 1: SELECTED ismlari va lid ololmaydiganlar soni; OWN o‘chiq yoki o‘z operatorisiz — amalda umumiy navbat', () => {
    expect(summaryOf(stream('SELECTED'), [op('9')])).toEqual({ mode: 'SELECTED', names: ['Operator 9', 'Operator 10'], inactive: 1, ownOff: false });
    expect(summaryOf(stream('SELECTED'), null).inactive).toBe(0);
    expect(summaryOf(stream('OWN', [], false), [op('5', 'Javohir Karimov', true)])).toEqual({ mode: 'OWN', names: ['Javohir Karimov'], inactive: 0, ownOff: true });
    expect(summaryOf(stream('OWN', [], true), [op('5', 'Javohir Karimov', true)]).ownOff).toBe(false);
    expect(summaryOf(stream('OWN', [], true), [op('9')]).ownOff).toBe(true);
  });

  it('saqlab bo‘lmaydigan tanlov: operatorsiz, 20 dan ko‘p, faol bo‘lmagan operator bilan', () => {
    const active = activeIdsOf([op('a'), op('b')]);
    expect(draftProblem({ mode: 'ALL', selected: [] }, active)).toBeNull();
    expect(draftProblem({ mode: 'OWN', selected: [] }, active)).toBeNull();
    expect(draftProblem({ mode: 'SELECTED', selected: [] }, active)).toBe('NO_OPERATOR');
    expect(draftProblem({ mode: 'SELECTED', selected: Array.from({ length: SELECTED_MAX + 1 }, (_, index) => op(String(index))) }, null)).toBe('TOO_MANY');
    expect(draftProblem({ mode: 'SELECTED', selected: [op('a'), op('c')] }, active)).toBe('INACTIVE');
    expect(draftProblem({ mode: 'SELECTED', selected: [op('a'), op('b')] }, active)).toBeNull();
  });

  it('tana: `operatorIds` faqat SELECTED da, takrorsiz; tartib farqi — o‘zgarish emas', () => {
    expect(distributionBody({ mode: 'ALL', selected: [op('a')] })).toEqual({ mode: 'ALL' });
    expect(distributionBody({ mode: 'OWN', selected: [op('a')] })).toEqual({ mode: 'OWN' });
    expect(distributionBody({ mode: 'SELECTED', selected: [op('a'), op('b'), op('a')] })).toEqual({ mode: 'SELECTED', operatorIds: ['a', 'b'] });
    expect(sameDraft({ mode: 'SELECTED', selected: [op('a'), op('b')] }, { mode: 'SELECTED', selected: [op('b'), op('a')] })).toBe(true);
    expect(sameDraft({ mode: 'ALL', selected: [op('a')] }, { mode: 'ALL', selected: [] })).toBe(true);
    expect(sameDraft({ mode: 'SELECTED', selected: [op('a')] }, { mode: 'OWN', selected: [] })).toBe(false);
  });

  it('TC2: faol ro‘yxatda yo‘q tanlangan operator ajratiladi; ro‘yxat yuklanmagan bo‘lsa — ogohlantirish yo‘q', () => {
    const active = activeIdsOf([op('a')]);
    expect(inactiveOperators([op('a'), op('b')], active).map((item) => item.id)).toEqual(['b']);
    expect(inactiveOperators([op('b')], null)).toEqual([]);
    expect(allInactive([op('a'), op('b')], active)).toBe(false);
    expect(allInactive([op('b')], active)).toBe(true);
  });

  it('ism (server bermasa — ID), ismlar qatori va kutish daqiqasi', () => {
    expect(operatorName(op('41', null))).toBe('ID 41');
    expect(namesLine(['Ulugbek Karimov', 'Anvar Olimov', 'Dilnoza Rahimova'])).toBe('Ulugbek K., Anvar O. +1');
    expect(waitingMinutes(null, 0)).toBeNull();
    expect(waitingMinutes('2027-01-14T09:00:00.000Z', Date.parse('2027-01-14T09:37:30.000Z'))).toBe(37);
  });
});
