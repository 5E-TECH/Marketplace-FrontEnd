import type { FieldError } from '../../../features/adminAcademy/lib/adminAcademyRules';
import type { useTranslation } from '../../../shared/i18n/useTranslation';

type Translate = ReturnType<typeof useTranslation>['t'];

/** Forma xatosi matni: majburiy, uzun (chegara bilan) yoki maydonga xos «noto'g'ri». */
export function fieldErrorText(error: FieldError | undefined, t: Translate, max?: number, invalid?: string): string | null {
  if (!error) return null;
  if (error === 'required') return t('aac.form.required');
  if (error === 'tooLong') return t('aac.form.tooLong', { max: max ?? 0 });
  return invalid ?? t('aac.form.invalid');
}
