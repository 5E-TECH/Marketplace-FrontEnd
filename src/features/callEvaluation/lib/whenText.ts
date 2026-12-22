import type { useTranslation } from '../../../shared/i18n/useTranslation';
import { addDays, tashkentClock, tashkentDate, tashkentDateTime } from '../../../shared/lib/tashkentTime';

type Translate = ReturnType<typeof useTranslation>['t'];

/** «bugun 14:05», «kecha 18:20», boshqa kun — «14.12.2026, 11:30» (Toshkent). */
export function whenText(t: Translate, value: string, now: number): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) return '—';
  const day = tashkentDate(at);
  const today = tashkentDate(now);
  if (day === today) return t('cev.when.today', { time: tashkentClock(at) });
  if (day === addDays(today, -1)) return t('cev.when.yesterday', { time: tashkentClock(at) });
  return tashkentDateTime(at);
}
