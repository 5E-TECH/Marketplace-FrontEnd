import { describe, expect, it } from 'vitest';
import type { Language } from '../../features/preferences/model/preferencesSlice';
import { translate } from '../i18n/useTranslation';
import { formatMinutes, isLongMinutes } from './duration';

const format = (language: Language, minutes: number | null | undefined) =>
  formatMinutes((key, params) => translate(language, key, params), minutes);

describe('formatMinutes — umumiy davomiylik (audit N9)', () => {
  it('daqiqa, soat va kun', () => {
    expect(format('uz', 12)).toBe('12 daq');
    expect(format('uz', 312)).toBe('5 soat 12 daq');
    expect(format('uz', 300)).toBe('5 soat');
    expect(format('uz', 1440)).toBe('1 kun');
    // Auditdagi «21398 daq» — 14 kun 20 soat (kundan oshsa daqiqa tashlanadi).
    expect(format('uz', 21398)).toBe('14 kun 20 soat');
  });

  it('kasr yaxlitlanmaydi, pastga tushiriladi; manfiy va bo‘sh — 0 daq', () => {
    expect(format('uz', 12.9)).toBe('12 daq');
    expect(format('uz', -5)).toBe('0 daq');
    expect(format('uz', null)).toBe('0 daq');
    expect(format('uz', Number.NaN)).toBe('0 daq');
  });

  it('rus va ingliz tillari', () => {
    expect(format('ru', 21398)).toBe('14 дн 20 ч');
    expect(format('ru', 312)).toBe('5 ч 12 мин');
    expect(format('en', 21398)).toBe('14 d 20 h');
    expect(format('en', 12)).toBe('12 min');
  });

  it('isLongMinutes: bir soatdan boshlab — birliksiz matn', () => {
    expect(isLongMinutes(59)).toBe(false);
    expect(isLongMinutes(60)).toBe(true);
    expect(isLongMinutes(null)).toBe(false);
  });
});
