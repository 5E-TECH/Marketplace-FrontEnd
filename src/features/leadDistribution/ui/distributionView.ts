import { ListChecks, UserCheck, Users, type LucideIcon } from 'lucide-react';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { namesLine, type DistributionSummary } from '../lib/distributionRules';
import type { DistributionMode } from '../model/distributionTypes';

/** Lid taqsimoti ko'rinishi uchun umumiy belgilar, kalitlar va matn yordamchilari (FE-56). */
export const MODE_ICONS: Record<DistributionMode, LucideIcon> = { ALL: Users, SELECTED: ListChecks, OWN: UserCheck };

export const modeKey = (mode: DistributionMode) => `ld.mode.${mode}` as TranslationKey;

/** «SA» — ism va familiya bosh harflari (FE-57 avatar kabi). */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).map((part) => part.charAt(0).toLocaleUpperCase()).join('') || '?';
}

/**
 * Sahifalar ro'yxatidagi qisqa matn (mezon 1): «Umumiy navbat», «Tanlangan: Ulugbek K., Anvar O.», «O‘z operatorlarim: …»
 * yoki o'chiq OWN — «… umumiy navbat»; lid ololmaydiganlar soni alohida (TC2).
 */
export function useSummaryText() {
  const { t } = useTranslation();
  return (summary: DistributionSummary) => {
    const names = namesLine(summary.names);
    const text = summary.mode === 'ALL'
      ? t('ld.mode.ALL')
      : summary.mode === 'OWN' && summary.ownOff
        ? t('ld.summary.OWNoff')
        : names
          ? t(`ld.summary.${summary.mode}` as TranslationKey, { names })
          : t(modeKey(summary.mode));
    return { text, full: summary.inactive > 0 ? `${text} · ${t('ld.summary.unavailable', { count: summary.inactive })}` : text };
  };
}
