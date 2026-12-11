import type { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDay } from '../../../shared/lib/tashkentTime';
import { splitDuration } from './withdrawalView';

type Translate = ReturnType<typeof useTranslation>['t'];

/** «19 soat 3 daqiqa», «35 daqiqa», «2 soat». */
export function duration(ms: number, t: Translate): string {
  const { hours, minutes } = splitDuration(ms);
  if (!hours) return t('mwd.dur.m', { m: minutes });
  return minutes ? t('mwd.dur.hm', { h: hours, m: minutes }) : t('mwd.dur.h', { h: hours });
}

/** «14.01, 13:52» — so'rov vaqti ro'yxatda (bugun ham sana bilan, dizayn bo'yicha). */
export function dayClock(value: string | number): string {
  const time = typeof value === 'string' ? Date.parse(value) : value;
  if (Number.isNaN(time)) return '—';
  return `${tashkentDay(time).slice(0, 5)}, ${tashkentClock(time)}`;
}

/** «14.01.2027, 09:40». */
export function fullDayClock(value: string | number): string {
  const time = typeof value === 'string' ? Date.parse(value) : value;
  if (Number.isNaN(time)) return '—';
  return `${tashkentDay(time)}, ${tashkentClock(time)}`;
}

/** Rad sababining birinchi gapi — ro'yxat qatori uchun («JShShIR tasdiqlanmagan»). */
export function firstSentence(text: string | null | undefined): string {
  const value = (text ?? '').trim();
  const end = value.search(/[.!?](\s|$)/);
  return end > 0 ? value.slice(0, end) : value;
}
