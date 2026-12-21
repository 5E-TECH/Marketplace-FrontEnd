import { describe, expect, it } from 'vitest';
import type { OperatorPeriodStats } from '../model/operatorProfileTypes';
import { dayRows, daysOff, isSparse, median, percentOf, periodRange, rangeLabel, refusalRate, teamComparison, teamFromStatsRows, todayFromStatsRow, weekdayOf } from './profileView';

const day = (date: string, workday = true) => ({ date, workday, attempts: 1, confirmed: 1, valid: 1, firstCallMedianMinutes: 4, received: 0, refused: 0 });

/** FE-21 operator profili: rad foizi, davr va jadval qatorlari (nazoratchi-operator-profili). */
describe('profileView', () => {
  it('foiz: maxraj 0 yoki noma’lum — null («—»)', () => {
    expect(percentOf(9, 22)).toBe(41);
    expect(percentOf(0, 0)).toBeNull();
    expect(percentOf(null, 10)).toBeNull();
  });

  it('rad foizi — faqat yakunlanganlardan: olmadi / (oldi + olmadi)', () => {
    expect(refusalRate({ received: 18, refused: 7 })).toBe(28);
    expect(refusalRate({ received: 11, refused: 8 })).toBe(42);
    expect(refusalRate({ received: 0, refused: 0 })).toBeNull();
    expect(refusalRate(null)).toBeNull();
  });

  it('jamoa bilan taqqoslash: faqat «yuqori / yuqori emas»', () => {
    expect(teamComparison(42, 30)).toBe('above');
    expect(teamComparison(30, 30)).toBe('notAbove');
    expect(teamComparison(null, 30)).toBeNull();
    expect(teamComparison(28, null)).toBeNull();
  });

  it('davr: oxirgi 7 kun bugun bilan, oldingi 7 kun undan oldin; yorliq yil almashuvida to‘liq', () => {
    expect(periodRange('last7', '2027-01-14')).toEqual({ from: '2027-01-08', to: '2027-01-14' });
    expect(periodRange('prev7', '2027-01-14')).toEqual({ from: '2027-01-01', to: '2027-01-07' });
    expect(rangeLabel('2027-01-08', '2027-01-14')).toBe('08.01–14.01.2027');
    expect(rangeLabel('2026-12-29', '2027-01-04')).toBe('29.12.2026–04.01.2027');
    expect(weekdayOf('2027-01-14')).toBe(4);
  });

  it('jadval: davrning har kuni yangisi tepada, berilmagan kun — null; dam olish kunlari', () => {
    const stats: OperatorPeriodStats = {
      from: '2027-01-08',
      to: '2027-01-14',
      days: [day('2027-01-14'), day('2027-01-10', false), day('2027-01-08')],
      total: { attempts: 3, confirmed: 3, valid: 3, firstCallMedianMinutes: 4, received: 0, refused: 0, open: 3 },
      team: null,
    };
    const rows = dayRows(stats, { from: '2027-01-08', to: '2027-01-14' });
    expect(rows.map((row) => row.date)).toEqual(['2027-01-14', '2027-01-13', '2027-01-12', '2027-01-11', '2027-01-10', '2027-01-09', '2027-01-08']);
    expect(rows[1].day).toBeNull();
    expect(daysOff(stats)).toEqual(['2027-01-10']);
    expect(dayRows(null, { from: '2027-01-13', to: '2027-01-14' })).toEqual([{ date: '2027-01-14', day: null }, { date: '2027-01-13', day: null }]);
  });

  it('zaxira: /supervisor/metrics operator qatoridan «Bugun» va jamoa', () => {
    const rows = [
      { operatorId: 'U-0003', attempts: 38, confirmed: 9, valid: 22, approveRate: 41, firstCallMedianMinutes: 4, answered: 25 },
      { operatorId: 'U-1062', attempts: 31, confirmed: 8, valid: 17, approveRate: 47, firstCallMedianMinutes: 6 },
      { operatorId: 'U-1058', attempts: 0, confirmed: 0, valid: 0, approveRate: null, firstCallMedianMinutes: null },
    ];
    expect(todayFromStatsRow(rows[0])).toEqual({ attempts: 38, answered: 25, confirmed: 9, valid: 22, firstCallMedianMinutes: 4, upsellRate: null, bonusAmount: null });
    expect(todayFromStatsRow(rows[1])?.answered).toBeNull();
    expect(todayFromStatsRow(undefined)).toBeNull();
    expect(teamFromStatsRows(rows)).toEqual({ confirmed: 17, valid: 39, firstCallMedianMinutes: 5 });
    expect(teamFromStatsRows([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([])).toBeNull();
  });

  it('«Ma’lumot kam»: kirmagan yoki hamma joyda nol; noma’lum qiymatdan xulosa qilinmaydi', () => {
    expect(isSparse({ neverLoggedIn: true, todayAttempts: null, periodAttempts: null, callsTotal: null })).toBe(true);
    expect(isSparse({ neverLoggedIn: false, todayAttempts: 0, periodAttempts: 0, callsTotal: 0 })).toBe(true);
    expect(isSparse({ neverLoggedIn: false, todayAttempts: 0, periodAttempts: null, callsTotal: 0 })).toBe(false);
    expect(isSparse({ neverLoggedIn: false, todayAttempts: 0, periodAttempts: 12, callsTotal: 0 })).toBe(false);
  });
});
