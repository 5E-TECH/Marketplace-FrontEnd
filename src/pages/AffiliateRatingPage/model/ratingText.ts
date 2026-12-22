import { Ban, CircleCheck, CircleDashed, Info, Lock, ShieldAlert, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { HeroState, RatingEffect, RatingMetric } from '../../../features/sellerRating/lib/ratingRules';
import { RATING_CALC_TIME, RATING_METRICS, isLow, metricOf, thresholdOf } from '../../../features/sellerRating/lib/ratingRules';
import type { RatingDay, RatingRules } from '../../../features/sellerRating/model/ratingTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { formatCsvDate } from '../../../shared/lib/csv';
import { tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';

/** Matnlar (sotuvchi-reyting №88 holatlari: hisoblanmagan; me'yorda; past — ogohlantirish; past — haq ushlanadi). */
export type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;
export type Tone = 'warning' | 'danger' | 'success' | 'neutral';

export const METRIC_LABEL: Record<RatingMetric, TranslationKey> = { valid: 'srt.metric.valid', confirm: 'srt.metric.confirm', sale: 'srt.metric.sale' };

export const pctText = (value: number | null) => (value === null ? '—' : `${String(value)}%`);
/** «21.12.2026» — reyting kuni (Toshkent sanasi). */
export const dayText = (date: string) => formatCsvDate(date);
/** «22.12.2026, 00:42». */
export const momentText = (iso: string) => tashkentDateTime(iso);
/** «chegara 60%»; sotilish chegarasi sozlanmagan — «chegara yo‘q». */
export const limitText = (t: Translate, limit: number | null) => (limit === null ? t('srt.kpi.noLimit') : t('srt.kpi.limit', { limit }));

/** «yaroqli lid 55% (chegara 60%), tasdiq 21% (chegara 25%)» — qaysi ko'rsatkich chegaradan past (o'sha kun chegarasi). */
export function lowMetricsText(t: Translate, day: RatingDay): string {
  return RATING_METRICS.filter((metric) => isLow(day, metric))
    .map((metric) => t('srt.lowMetric', { metric: t(METRIC_LABEL[metric]).toLocaleLowerCase(), value: pctText(metricOf(day, metric)), limit: limitText(t, thresholdOf(day.rules, metric)) }))
    .join(', ');
}

export interface HeroView {
  tone: Tone;
  icon: LucideIcon;
  title: string;
  text: string;
}

interface HeroContext {
  day: RatingDay | null;
  rules: RatingRules;
  effect: RatingEffect;
  nextCalcAt: string | null;
  holdDays: number;
}

const capital = (text: string) => (text ? text[0].toLocaleUpperCase() + text.slice(1) : text);

/** Banner: holat ikonkasi, sarlavha va izoh (sabab va muddat bilan). */
export function heroView(t: Translate, state: HeroState, context: HeroContext): HeroView {
  const { day, rules, effect } = context;
  const low = day ? capital(lowMetricsText(t, day)) : '';
  switch (state) {
    case 'missing':
      return { tone: 'neutral', icon: Info, title: t('srt.hero.missing.title'), text: t('srt.hero.missing.text') };
    case 'notComputed':
      return {
        tone: 'neutral',
        icon: CircleDashed,
        title: t('srt.hero.notComputed.title'),
        text: t('srt.hero.notComputed.text', { time: RATING_CALC_TIME, days: rules.windowDays, next: context.nextCalcAt ? momentText(context.nextCalcAt) : '—' }),
      };
    case 'notRated':
      return {
        tone: 'neutral',
        icon: CircleDashed,
        title: t('srt.hero.notRated.title'),
        text: t('srt.hero.notRated.text', { days: day?.rules.windowDays ?? rules.windowDays, leads: day?.leads ?? 0, min: day?.rules.minLeads ?? rules.minLeads }),
      };
    case 'ok':
      return { tone: 'success', icon: CircleCheck, title: t('srt.hero.ok.title'), text: t('srt.hero.ok.text') };
    case 'lowWarning':
      return {
        tone: 'warning',
        icon: ShieldAlert,
        title: t('srt.hero.lowWarning.title'),
        text: [
          t('srt.hero.lowBelow', { metrics: low }),
          effect.warning ? t('srt.hero.lowWarning.until', { date: tashkentDay(effect.warning.until) }) : null,
          t('srt.hero.lowWarning.next'),
        ].filter(Boolean).join(' '),
      };
    case 'lowHold':
      return {
        tone: 'warning',
        icon: Lock,
        title: t('srt.hero.lowHold.title'),
        text: [
          t('srt.hero.lowBelow', { metrics: low }),
          effect.hold
            ? t('srt.hero.lowHold.held', { count: effect.hold.count, amount: formatMoney(effect.hold.amount), date: tashkentDay(effect.hold.until) })
            : null,
          t('srt.hero.lowHold.next'),
        ].filter(Boolean).join(' '),
      };
    case 'blocked':
      return { tone: 'danger', icon: Ban, title: t('srt.hero.blocked.title'), text: t('srt.hero.blocked.text') };
    default:
      return { tone: 'danger', icon: TriangleAlert, title: t('srt.hero.low.title'), text: `${t('srt.hero.lowBelow', { metrics: low })} ${t('srt.hero.low.next')}` };
  }
}
