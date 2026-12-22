import { ListChecks, UserCheck, Users, type LucideIcon } from 'lucide-react';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { namesLine, summaryOf } from '../lib/distributionRules';
import type { DistributionMode, DistributionOperator, MarketOperator, OperatorAvailability } from '../model/distributionTypes';

/** Lid taqsimoti ko'rinishi uchun umumiy belgilar, kalitlar va matn yordamchilari (FE-56). */
export const MODE_ICONS: Record<DistributionMode, LucideIcon> = { ALL: Users, SELECTED: ListChecks, OWN: UserCheck };

export const modeKey = (mode: DistributionMode) => `ld.mode.${mode}` as TranslationKey;
export const availabilityKey = (availability: OperatorAvailability) => `ld.availability.${availability}` as TranslationKey;

/** «SA» — ism va familiya bosh harflari (FE-57 avatar kabi). */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).map((part) => part.charAt(0).toLocaleUpperCase()).join('') || '?';
}

export const asDistributionOperator = (item: MarketOperator): DistributionOperator => ({
  id: item.id, name: item.name, rating: item.rating, confirmRate: item.confirmRate, availability: 'ACTIVE',
});

/** Reyting (0–100) va tasdiq %: baho hali yo'q — «Baho yo‘q». */
export function useStatText() {
  const { t } = useTranslation();
  return {
    rating: (value: number | null) => (value === null ? t('ld.noRating') : t('ld.ratingValue', { value })),
    percent: (value: number | null) => (value === null ? '—' : t('ld.percent', { value })),
  };
}

/**
 * Sahifalar ro'yxatidagi qisqa matn (mezon 1): «Umumiy navbat», «Tanlangan: Sardor A., Dildora Y.», «O‘z operatori: …»
 * va lid ololmaydiganlar soni. Server `distribution` bermasa — umumiy navbat (mezon 3: lid shu yerga tushadi).
 */
export function useDistributionText() {
  const { t } = useTranslation();
  return (stream: object) => {
    const summary = summaryOf(stream);
    const text = summary.mode === 'ALL' ? t('ld.mode.ALL') : t(`ld.summary.${summary.mode}` as TranslationKey, { names: namesLine(summary.operatorNames) || String(summary.operatorCount) });
    return { summary, text, full: summary.unavailable > 0 ? `${text} · ${t('ld.summary.unavailable', { count: summary.unavailable })}` : text };
  };
}
