import type { MonthKey } from '../../../features/financeBonus/model/bonusTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import type { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMoneyNbsp } from '../../../shared/ui/MoneyText/formatMoney';

type Translate = ReturnType<typeof useTranslation>['t'];

const MINUS = '\u2212';

/** «20 000», manfiy — «−10 000» (bo'linmas bo'shliq bilan). */
export const money = (value: number) => (value < 0 ? `${MINUS}${formatMoneyNbsp(Math.abs(value))}` : formatMoneyNbsp(value));

/** Bekor qilingan summa ustuni: «−10 000», 0 bo'lsa «0». */
export const minusMoney = (value: number) => (value > 0 ? `${MINUS}${formatMoneyNbsp(value)}` : '0');

/** «2026-12» → «Dekabr 2026». */
export function monthLabel(month: MonthKey, t: Translate): string {
  const [year, index] = month.split('-').map(Number);
  return `${t(`calendar.month.${index - 1}` as TranslationKey)} ${year}`;
}
