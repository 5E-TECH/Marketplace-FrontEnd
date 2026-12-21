import type { RegistryCsvLabels } from '../../../features/financeTax/lib/taxRegistry';
import type { MonthKey } from '../../../features/financeTax/model/taxTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import type { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMoneyNbsp } from '../../../shared/ui/MoneyText/formatMoney';

type Translate = ReturnType<typeof useTranslation>['t'];

/** Reestr fayli nomi boshi: `soliq-reestri_01.12-31.12.2026.csv` (til bo'yicha o'zgarmaydi). */
export const REGISTRY_FILE_PREFIX = 'soliq-reestri';

/** «50 000» (bo'linmas bo'shliq bilan). */
export const money = (value: number) => formatMoneyNbsp(value);

/** «2026-12» → «Dekabr 2026». */
export function monthLabel(month: MonthKey, t: Translate): string {
  const [year, index] = month.split('-').map(Number);
  return `${t(`calendar.month.${index - 1}` as TranslationKey)} ${year}`;
}

/** «2026-12-10T18:47:42Z» → «10.12» (Toshkent kuni). */
export function shortDay(iso: string): string {
  const day = new Date(Date.parse(iso) + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return `${day.slice(8, 10)}.${day.slice(5, 7)}`;
}

export function registryCsvLabels(t: Translate): RegistryCsvLabels {
  return {
    index: t('tax.csv.index'),
    seller: t('tax.csv.seller'),
    sellerId: t('tax.csv.sellerId'),
    pinfl: t('tax.csv.pinfl'),
    payouts: t('tax.csv.payouts'),
    gross: t('tax.csv.gross'),
    tax: t('tax.csv.tax'),
    net: t('tax.csv.net'),
    firstPaid: t('tax.csv.firstPaid'),
    lastPaid: t('tax.csv.lastPaid'),
    total: t('tax.csv.total'),
    filePrefix: REGISTRY_FILE_PREFIX,
    unknown: (id) => t('tax.unknown', { id }),
  };
}
