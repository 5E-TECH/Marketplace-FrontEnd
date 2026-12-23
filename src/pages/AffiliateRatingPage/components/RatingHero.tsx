import { Activity, Clock } from 'lucide-react';
import { isLow, type HeroState, type RatingEffect } from '../../../features/sellerRating/lib/ratingRules';
import type { RatingDay, RatingRules, SellerQuality } from '../../../features/sellerRating/model/ratingTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDate } from '../../../shared/lib/tashkentTime';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { dayText, heroView, limitText, momentText, pctText } from '../model/ratingText';
import q from '../../AffiliateQualityPage/AffiliateQualityPage.module.css';
import styles from '../AffiliateRatingPage.module.css';
import { CardSkeleton, RatingError } from './RatingStates';

interface RatingHeroProps {
  state: HeroState;
  day: RatingDay | null;
  rules: RatingRules;
  effect: RatingEffect;
  nextCalcAt: string | null;
  holdDays: number;
  /** Jonli ko'rsatkich (`GET /affiliate/quality`: hozirgacha oxirgi N kun) — reyting kunidan keyingi lidlar ham kiradi. */
  live: SellerQuality | null;
  onRetry: () => void;
}

/** Ko'rsatkich kartasi: qiymat va chegara; chegaradan past — qizil. */
function Kpi({ id, label, value, sub, low }: { id: string; label: string; value: string; sub: string; low?: boolean }) {
  return (
    <li className={styles.kpi} data-low={low || undefined} data-testid={`rating-kpi-${id}`}>
      <span className={styles.kpiLabel}>{label}</span>
      <span className={styles.kpiValue}>{value}</span>
      <span className={styles.kpiSub}>{sub}</span>
    </li>
  );
}

/**
 * Yuqori karta (sotuvchi-reyting №88 holatlari): reyting holati, sababi va muddati; oxirgi hisoblangan kunning to'rt
 * ko'rsatkichi (o'sha kun chegaralari bilan); pastda — hozirgi (jonli) ko'rsatkich va keyingi hisob vaqti.
 */
export function RatingHero({ state, day, rules, effect, nextCalcAt, holdDays, live, onRetry }: RatingHeroProps) {
  const { t } = useTranslation();
  if (state === 'loading' || state === 'error') {
    return (
      <section className={`${q.card} ${q.banner}`} aria-label={t('srt.hero.label')} data-testid="rating-hero" data-state={state}>
        {state === 'error' ? <RatingError onRetry={onRetry} testId="rating-hero-error" /> : <CardSkeleton widths={[60, 92, 74]} />}
      </section>
    );
  }
  const view = heroView(t, state, { day, rules, effect, nextCalcAt, holdDays });
  const Icon = view.icon;
  const dayRules = day?.rules ?? rules;
  const saleSub = !day ? '' : day.saleRate === null ? t('srt.kpi.saleNone') : limitText(t, dayRules.salePercent);
  const liveText = live
    ? t('srt.live', {
        days: live.rules.windowDays,
        leads: formatMoney(live.leads),
        valid: pctText(live.validRate),
        confirm: pctText(live.confirmRate),
      })
    : null;

  return (
    <section className={`${q.card} ${q.banner}`} aria-label={t('srt.hero.label')} data-testid="rating-hero" data-state={state} data-tone={view.tone}>
      <div className={q.bannerHead}>
        <div className={q.bannerMain}>
          <span className={q.toneIcon} data-tone={view.tone} aria-hidden><Icon /></span>
          <div className={q.bannerText}>
            <h2 data-testid="rating-hero-title">{view.title}</h2>
            <p data-testid="rating-hero-text">{view.text}</p>
          </div>
        </div>
        {day ? (
          <div className={styles.meta} data-testid="rating-date">
            <span>{t('srt.hero.day')} <strong>{dayText(day.day)}</strong></span>
            <span>{t('srt.hero.period', { from: dayText(tashkentDate(Date.parse(day.from))), to: dayText(day.day) })}</span>
            <span>{t('srt.hero.computed', { time: momentText(day.computedAt) })}</span>
          </div>
        ) : null}
      </div>
      {day ? (
        <ul className={styles.kpis} aria-label={t('srt.kpi.label')}>
          <Kpi id="leads" label={t('srt.kpi.leads')} value={formatMoney(day.leads)} sub={t('srt.kpi.leadsMin', { min: dayRules.minLeads })} />
          <Kpi id="valid" label={t('srt.metric.valid')} value={pctText(day.validRate)} sub={limitText(t, dayRules.validPercent)} low={isLow(day, 'valid')} />
          <Kpi id="confirm" label={t('srt.metric.confirm')} value={pctText(day.confirmRate)} sub={limitText(t, dayRules.confirmPercent)} low={isLow(day, 'confirm')} />
          <Kpi id="sale" label={t('srt.metric.sale')} value={pctText(day.saleRate)} sub={saleSub} low={isLow(day, 'sale')} />
        </ul>
      ) : null}
      {liveText || nextCalcAt ? (
        <div className={styles.foot}>
          {liveText ? <span className={styles.footItem} data-testid="rating-live"><Activity aria-hidden />{liveText}</span> : null}
          {nextCalcAt ? <span className={styles.footItem} data-testid="rating-next"><Clock aria-hidden />{t('srt.hero.next')} <strong>{momentText(nextCalcAt)}</strong></span> : null}
        </div>
      ) : null}
    </section>
  );
}
