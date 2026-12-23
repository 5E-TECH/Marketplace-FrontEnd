import type { FieldError } from '../../../features/siteContent/lib/siteContentRules';
import type { TranslationKey } from '../../../shared/i18n/translations';
import type { useTranslation } from '../../../shared/i18n/useTranslation';

type Translate = ReturnType<typeof useTranslation>['t'];

/** Maydon xatosi matni: majburiy, uzun, noto‘g‘ri, davr tartibi va TZ 7–8 taqiqlari (topilgan bo‘lak bilan). */
export function fieldErrorText(error: FieldError | undefined, t: Translate, max?: number, invalid?: TranslationKey): string | null {
  if (!error) return null;
  if (error.code === 'required') return t('stc.form.required');
  if (error.code === 'tooLong') return t('stc.form.tooLong', { max: max ?? 0 });
  if (error.code === 'beforeStart') return t('stc.form.beforeStart');
  if (error.code === 'forbidden') return t(error.kind === 'DISCOUNT' ? 'stc.form.forbiddenDiscount' : 'stc.form.forbiddenUrgency', { match: error.match });
  return t(invalid ?? 'stc.form.invalid');
}
