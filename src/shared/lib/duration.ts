import type { TranslationKey } from '../i18n/translations';

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

const HOUR = 60;
const DAY = 24 * HOUR;

/**
 * Kutish va davom etish vaqti daqiqadan — bitta umumiy ko'rinish: «12 daq», «5 soat 12 daq», «14 kun 20 soat»
 * (audit N9: «21398 daq» o'rniga). Bir kundan oshsa daqiqa tashlanadi. Manfiy yoki noto'g'ri qiymat — «0 daq».
 */
export function formatMinutes(t: Translate, minutes: number | null | undefined): string {
  const total = typeof minutes === 'number' && Number.isFinite(minutes) ? Math.max(0, Math.floor(minutes)) : 0;
  const days = Math.floor(total / DAY);
  const hours = Math.floor((total % DAY) / HOUR);
  const rest = total % HOUR;
  if (days) return hours ? t('dur.dh', { d: days, h: hours }) : t('dur.d', { d: days });
  if (hours) return rest ? t('dur.hm', { h: hours, m: rest }) : t('dur.h', { h: hours });
  return t('dur.m', { m: rest });
}

/**
 * Bir soat va undan ko'p — «son + daq» ko'rinishi (KPI kartasi, katta raqam) o'rniga `formatMinutes` matni
 * birliksiz chiqadi: «300 daq» emas, «5 soat».
 */
export function isLongMinutes(minutes: number | null | undefined): minutes is number {
  return typeof minutes === 'number' && minutes >= HOUR;
}
