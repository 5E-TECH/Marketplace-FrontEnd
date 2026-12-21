import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDate } from '../../../shared/lib/tashkentTime';
import { ddmmyyyy, isSingleDay, periodLength, rangeText, readPeriod, writePeriod, type Period, type PeriodPreset } from './period';

// Bugungi sana (Toshkent) har 30 soniyada tekshiriladi: yarim tunda «Bugun» o'zi keyingi kunga o'tadi.
function subscribeDay(listener: () => void) {
  const timer = window.setInterval(listener, 30_000);
  return () => window.clearInterval(timer);
}
const today = () => tashkentDate();

export function useTashkentToday(): string {
  return useSyncExternalStore(subscribeDay, today, today);
}

/** Sahifa davri URL da (`?davr=…`): orqaga qaytilsa va KPI havolasidan kelinsa saqlanadi; `maxDays` — server chegarasi. */
export function usePeriod(fallback: PeriodPreset, maxDays?: number): { period: Period; today: string; setPeriod: (next: Period) => void } {
  const [params, setParams] = useSearchParams();
  const day = useTashkentToday();
  const key = params.toString();
  const period = useMemo(() => readPeriod(new URLSearchParams(key), day, fallback, maxDays), [key, day, fallback, maxDays]);
  const setPeriod = useCallback(
    (next: Period) => setParams(writePeriod(new URLSearchParams(window.location.search), next), { replace: true }),
    [setParams],
  );
  return { period, today: day, setPeriod };
}

/** «7 kun», «bugun», «13.01.2027» — blok osti matnlari uchun qisqa davr. */
export function usePeriodShort(period: Period, today: string): string {
  const { t } = useTranslation();
  if (isSingleDay(period)) return period.to === today ? t('rep.period.today') : ddmmyyyy(period.to);
  return t('rep.period.days', { days: periodLength(period.from, period.to) });
}

/** Pill ichidagi matn: «Bugun (14.01.2027)», «Oxirgi 7 kun (08.01–14.01.2027)», «Boshqa davr (…)». */
export function usePeriodLabel(period: Period): string {
  const { t } = useTranslation();
  return t('dsh.period.value', { name: t(`dsh.period.${period.kind}` as TranslationKey), range: rangeText(period.from, period.to) });
}
