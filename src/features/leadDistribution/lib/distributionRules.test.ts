import { describe, expect, it } from 'vitest';
import { SELECTED_MAX } from '../model/distributionTypes';
import { DEFAULT_SUMMARY, distributionBody, draftProblem, fallsBackToQueue, namesLine, sameDraft, summaryOf, unavailableOperators, waitingMinutes } from './distributionRules';

const op = (id: string, availability: 'ACTIVE' | 'LEFT_MARKET' = 'ACTIVE') => ({ id, name: `Operator ${id}`, rating: null, confirmRate: null, availability });

describe('lid taqsimoti qoidalari (FE-56)', () => {
  it('mezon 3: rejimsiz sahifa (server `distribution` bermasa ham) — umumiy navbat', () => {
    expect(summaryOf({ id: '1' })).toEqual(DEFAULT_SUMMARY);
    expect(summaryOf({ distribution: null })).toEqual(DEFAULT_SUMMARY);
    expect(summaryOf({ distribution: { mode: 'NOMA’LUM' } })).toEqual(DEFAULT_SUMMARY);
    expect(summaryOf({ distribution: { mode: 'SELECTED', operatorCount: 2, operatorNames: ['Sardor Aliyev', 'Dildora Yusupova'], unavailable: 1 } }))
      .toEqual({ mode: 'SELECTED', operatorCount: 2, operatorNames: ['Sardor Aliyev', 'Dildora Yusupova'], unavailable: 1 });
  });

  it('saqlab bo‘lmaydigan tanlov: operatorsiz tanlangan / o‘z operatori, chegaradan ko‘p', () => {
    expect(draftProblem({ mode: 'ALL', operatorIds: [] })).toBeNull();
    expect(draftProblem({ mode: 'SELECTED', operatorIds: [] })).toBe('NO_OPERATOR');
    expect(draftProblem({ mode: 'OWN', operatorIds: [] })).toBe('NO_OPERATOR');
    expect(draftProblem({ mode: 'SELECTED', operatorIds: Array.from({ length: SELECTED_MAX + 1 }, (_, index) => String(index)) })).toBe('TOO_MANY');
    expect(draftProblem({ mode: 'SELECTED', operatorIds: ['a', 'b'] })).toBeNull();
  });

  it('tana: umumiy navbatda operatorlar bo‘sh, takrorlar olib tashlanadi; tartib farqi — o‘zgarish emas', () => {
    expect(distributionBody({ mode: 'ALL', operatorIds: ['a'] })).toEqual({ mode: 'ALL', operatorIds: [] });
    expect(distributionBody({ mode: 'SELECTED', operatorIds: ['a', 'b', 'a'] })).toEqual({ mode: 'SELECTED', operatorIds: ['a', 'b'] });
    expect(sameDraft({ mode: 'SELECTED', operatorIds: ['a', 'b'] }, { mode: 'SELECTED', operatorIds: ['b', 'a'] })).toBe(true);
    expect(sameDraft({ mode: 'ALL', operatorIds: ['a'] }, { mode: 'ALL', operatorIds: [] })).toBe(true);
    expect(sameDraft({ mode: 'SELECTED', operatorIds: ['a'] }, { mode: 'OWN', operatorIds: ['a'] })).toBe(false);
  });

  it('TC2: bozordan chiqqan operator ajratiladi; hammasi chiqsa — lid umumiy navbatga tushadi', () => {
    const operators = [op('a'), op('b', 'LEFT_MARKET')];
    expect(unavailableOperators(operators).map((item) => item.id)).toEqual(['b']);
    expect(fallsBackToQueue('SELECTED', operators)).toBe(false);
    expect(fallsBackToQueue('SELECTED', [op('b', 'LEFT_MARKET')])).toBe(true);
    expect(fallsBackToQueue('ALL', [])).toBe(false);
  });

  it('ismlar qatori va kutish daqiqasi', () => {
    expect(namesLine(['Sardor Aliyev', 'Dildora Yusupova', 'Nigora Rasulova'])).toBe('Sardor A., Dildora Y. +1');
    expect(namesLine(['Aziz Rahmonov'])).toBe('Aziz R.');
    expect(waitingMinutes(null, 0)).toBeNull();
    expect(waitingMinutes('2027-01-14T09:00:00.000Z', Date.parse('2027-01-14T09:37:30.000Z'))).toBe(37);
  });
});
