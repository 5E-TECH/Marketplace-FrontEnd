import { Activity, Clock } from 'lucide-react';
import { isLow, type HeroState, type RatingEffect } from '../../../features/sellerRating/lib/ratingRules';
import type { RatingDay, RatingRules } from '../../../features/sellerRating/model/ratingTypes';
import type { SellerQualitySummary } from '../../../features/sellerQuality/model/sellerQualityTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { dayText, heroView, momentText, pctText } from '../model/ratingText';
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
  /** Jonli ko'rsatkich (BE-65 `GET /affiliate/quality`) — reyting kunidan keyingi lidlar ham kiradi. */
  live: SellerQualitySummary | null;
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
 * ko'rsatkichi; pastda — hozirgi (jonli) ko'rsatkich va keyingi hisob vaqti.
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
  const finished = day ? day.delivered + day.refused : 0;
  const liveText = live
    ? t('srt.live', {
        days: live.rules.windowDays,
        leads: formatMoney(live.leads),
        valid: pctText(live.validRate),
        confirm: pctText(live.confirmRate),
      })
    : null;
  const next = state === 'missing' ? null : nextCalcAt;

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
            <span>{t('srt.hero.day')} <strong>{dayText(day.date)}</strong></span>
            <span>{t('srt.hero.period', { from: dayText(day.from), to: dayText(day.date) })}</span>
            <span>{t('srt.hero.computed', { time: momentText(day.computedAt) })}</span>
          </div>
        ) : null}
      </div>
      {day ? (
        <ul className={styles.kpis} aria-label={t('srt.kpi.label')}>
          <Kpi id="leads" label={t('srt.kpi.leads')} value={formatMoney(day.leads)} sub={t('srt.kpi.leadsMin', { min: dayRules.minLeads })} />
          <Kpi id="valid" label={t('srt.metric.valid')} value={pctText(day.validRate)} sub={t('srt.kpi.limit', { limit: dayRules.validPercent })} low={isLow(day, 'valid')} />
          <Kpi id="confirm" label={t('srt.metric.confirm')} value={pctText(day.confirmRate)} sub={t('srt.kpi.limit', { limit: dayRules.confirmPercent })} low={isLow(day, 'confirm')} />
          <Kpi
            id="sale"
            label={t('srt.metric.sale')}
            value={pctText(day.saleRate)}
            sub={day.saleRate === null ? t('srt.kpi.saleFew', { count: finished, min: dayRules.minSaleOrders }) : t('srt.kpi.limit', { limit: dayRules.salePercent })}
            low={isLow(day, 'sale')}
          />
        </ul>
      ) : null}
      {liveText || next ? (
        <div className={styles.foot}>
          {liveText ? <span className={styles.footItem} data-testid="rating-live"><Activity aria-hidden />{liveText}</span> : null}
          {next ? <span className={styles.footItem} data-testid="rating-next"><Clock aria-hidden />{t('srt.hero.next')} <strong>{momentText(next)}</strong></span> : null}
        </div>
      ) : null}
    </section>
  );
}
