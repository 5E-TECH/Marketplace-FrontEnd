import { tashkentClock, tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { durationParts } from './withdrawalMath';

/**
 * Moliya ekranlari formati (komponentlar-E §21): summa «692 500», manfiy — U+2212, ishorali «+65 000»;
 * sana va soat — Toshkent vaqti («14.01.2027», «14:37»).
 */

/** «692 500»; manfiy — «−65 000». */
export const money = (value: number) => (value < 0 ? `−${formatMoney(-value)}` : formatMoney(value));

/** Yozuv summasi: «+65 000», «−260 000». */
export const signedMoney = (value: number) => (value < 0 ? `−${formatMoney(-value)}` : `+${formatMoney(value)}`);

/** «5 mln» — ikki tasdiq chegarasi (5 000 000); butun million bo'lmasa — oddiy summa. */
export const limitLabel = (value: number) => (value >= 1_000_000 && value % 1_000_000 === 0 ? `${value / 1_000_000} mln` : formatMoney(value));

export const dayOf = (iso: string) => tashkentDay(iso);
export const clockOf = (iso: string) => tashkentClock(Date.parse(iso));
export const dayTimeOf = (value: string | number) => tashkentDateTime(value);

/** `YYYY-MM-DD` → «15.01.2027». */
export const isoDay = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}.${day.slice(0, 4)}`;

type Translate = (key: 'sfin.dur.hm' | 'sfin.dur.h' | 'sfin.dur.m', params: Record<string, string | number>) => string;

/** «5 soat 7 daqiqa», «35 daqiqa», «20 soat». */
export function durationText(t: Translate, fromMs: number, toMs: number): string {
  const { hours, minutes } = durationParts(fromMs, toMs);
  if (hours && minutes) return t('sfin.dur.hm', { h: hours, m: minutes });
  if (hours) return t('sfin.dur.h', { h: hours });
  return t('sfin.dur.m', { m: minutes });
}
