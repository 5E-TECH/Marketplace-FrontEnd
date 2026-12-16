import type { TranslationKey } from '../../../shared/i18n/translations';
import type { useTranslation } from '../../../shared/i18n/useTranslation';

type Translate = ReturnType<typeof useTranslation>['t'];

/** «payshanba» — Toshkent sanasining hafta kuni. */
export function weekdayOf(t: Translate, iso: string): string {
  const day = new Date(`${iso}T12:00:00+05:00`).getUTCDay();
  return t(`frc.weekday.${String(day)}` as TranslationKey);
}
