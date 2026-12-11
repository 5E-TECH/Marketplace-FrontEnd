import { describe, expect, it } from 'vitest';
import { MAX_PERIOD_DAYS, calendarDays, isIsoDay, periodLength, periodSearch, presetRange, rangeText, rangeTextSpaced, readPeriod, writePeriod } from './period';

/** FE-22: davr (admin-panel «Oynalar») — Toshkent sanasi, ikkala uchi kiradi, ≤ 366 kun (BE-46). */
const TODAY = '2027-01-14';

describe('presetRange', () => {
  it('tayyor davrlar bugundan hisoblanadi', () => {
    expect(presetRange('today', TODAY)).toEqual({ from: TODAY, to: TODAY });
    expect(presetRange('yesterday', TODAY)).toEqual({ from: '2027-01-13', to: '2027-01-13' });
    expect(presetRange('last7', TODAY)).toEqual({ from: '2027-01-08', to: TODAY });
    expect(presetRange('last30', TODAY)).toEqual({ from: '2026-12-16', to: TODAY });
    expect(presetRange('thisMonth', TODAY)).toEqual({ from: '2027-01-01', to: TODAY });
  });

  it('7 kun — ikkala uchi bilan 7 kun', () => {
    const { from, to } = presetRange('last7', TODAY);
    expect(periodLength(from, to)).toBe(7);
  });
});

describe('readPeriod / writePeriod', () => {
  it('URL dagi «Boshqa davr» o‘qiladi', () => {
    const period = readPeriod(new URLSearchParams('davr=custom&dan=2027-01-02&gacha=2027-01-05'), TODAY, 'last7');
    expect(period).toEqual({ kind: 'custom', from: '2027-01-02', to: '2027-01-05' });
  });

  it('noto‘g‘ri, kelajak yoki 366 kundan uzun davr — sukut davri', () => {
    expect(readPeriod(new URLSearchParams('davr=custom&dan=2027-01-05&gacha=2027-01-02'), TODAY, 'today').kind).toBe('today');
    expect(readPeriod(new URLSearchParams('davr=custom&dan=2027-01-10&gacha=2027-01-15'), TODAY, 'today').kind).toBe('today');
    expect(readPeriod(new URLSearchParams('davr=custom&dan=2026-01-01&gacha=2027-01-14'), TODAY, 'last7').kind).toBe('last7');
    expect(readPeriod(new URLSearchParams('davr=custom&dan=2027-02-30&gacha=2027-03-01'), TODAY, 'last7').kind).toBe('last7');
    expect(readPeriod(new URLSearchParams('davr=nimadir'), TODAY, 'last30')).toEqual({ kind: 'last30', from: '2026-12-16', to: TODAY });
  });

  it('366 kun — chegarada ruxsat', () => {
    const from = '2026-01-14';
    expect(periodLength(from, TODAY)).toBe(MAX_PERIOD_DAYS);
    expect(readPeriod(new URLSearchParams(`davr=custom&dan=${from}&gacha=${TODAY}`), TODAY, 'today').kind).toBe('custom');
  });

  it('yozishda boshqa parametrlar saqlanadi, tayyor davrda sanalar olib tashlanadi', () => {
    const custom = writePeriod(new URLSearchParams('tab=report'), { kind: 'custom', from: '2027-01-02', to: '2027-01-05' });
    expect(custom.toString()).toBe('tab=report&davr=custom&dan=2027-01-02&gacha=2027-01-05');
    expect(writePeriod(custom, { kind: 'today', from: TODAY, to: TODAY }).toString()).toBe('tab=report&davr=today');
    expect(periodSearch({ kind: 'last7', from: '2027-01-08', to: TODAY })).toBe('?davr=last7');
  });
});

describe('sana matni', () => {
  it('bir kun, bir yil va yillar oralig‘i', () => {
    expect(rangeText(TODAY, TODAY)).toBe('14.01.2027');
    expect(rangeText('2027-01-08', TODAY)).toBe('08.01–14.01.2027');
    expect(rangeText('2026-12-28', '2027-01-03')).toBe('28.12.2026–03.01.2027');
    expect(rangeTextSpaced('2027-01-08', TODAY)).toBe('08.01 – 14.01.2027');
  });

  it('isIsoDay — faqat haqiqiy sana', () => {
    expect(isIsoDay('2027-01-14')).toBe(true);
    expect(isIsoDay('2027-02-29')).toBe(false);
    expect(isIsoDay('14.01.2027')).toBe(false);
    expect(isIsoDay(null)).toBe(false);
  });
});

describe('calendarDays', () => {
  it('hafta dushanbadan, oldingi va keyingi oy kunlari bilan to‘liq haftalar', () => {
    const days = calendarDays(2027, 0);
    expect(days).toHaveLength(35);
    expect(days[0]).toEqual({ iso: '2026-12-28', inMonth: false });
    expect(days.find((day) => day.iso === '2027-01-01')).toEqual({ iso: '2027-01-01', inMonth: true });
    expect(days.at(-1)).toEqual({ iso: '2027-01-31', inMonth: true });
    expect(calendarDays(2027, 1)).toHaveLength(28);
  });
});
