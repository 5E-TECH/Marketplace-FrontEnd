import { useMemo } from 'react';
import { useSellerMeasuresQuery, useSellerOverviewQuery, useSellerQualitySummaryQuery } from '../../features/sellerQuality/api/sellerQualityApi';
import { thresholdsOf } from '../../features/sellerQuality/lib/sellerQualityLogic';
import { QualityTabs } from '../../features/sellerQuality/ui/QualityTabs';
import { useSellerRatingQuery } from '../../features/sellerRating/api/ratingApi';
import { currentSanction, effectOf, heroState, ratingRulesOf } from '../../features/sellerRating/lib/ratingRules';
import { useShellLayout } from '../../layouts/AppShell/useShellLayout';
import { tashkentDate } from '../../shared/lib/tashkentTime';
import { useNow } from '../../shared/lib/useNow';
import { EffectCard } from './components/EffectCard';
import { RatingHero } from './components/RatingHero';
import { RatingHistory } from './components/RatingHistory';
import { RatingRulesCard } from './components/RatingRulesCard';
import styles from './AffiliateRatingPage.module.css';

/**
 * Sotuvchi «Sifat va choralar · Reyting» (FE-58, SOT-8; sotuvchi-reyting №88 — taxta chizilmagan, «Sifat va choralar»
 * №87 va «Statistika» naqshida). Reyting har kuni bir marta hisoblanadi (taklif API, `GET /affiliate/quality/rating`);
 * ta'sir (ogohlantirish, ushlangan haq, to'xtatilgan sahifa) — mavjud BE-66 choralaridan, jonli qator — BE-65
 * `GET /affiliate/quality`. Server reyting bermasa (404) — ochiq matn, soxta raqam yo'q; ta'sir baribir ko'rinadi.
 */
export default function AffiliateRatingPage() {
  const now = useNow();
  const phone = useShellLayout() === 'phone';
  const ratingQuery = useSellerRatingQuery();
  const overviewQuery = useSellerOverviewQuery();
  const measuresQuery = useSellerMeasuresQuery();
  const summaryQuery = useSellerQualitySummaryQuery();

  const rating = ratingQuery.data?.available ? ratingQuery.data.data : null;
  const overview = overviewQuery.data?.available ? overviewQuery.data.data : null;
  const measures = measuresQuery.data?.available ? measuresQuery.data.data.items : null;
  const thresholds = thresholdsOf(overview?.rules);
  const rules = ratingRulesOf(rating, overview?.rules);
  const known = Boolean(overview || measures);
  const effect = useMemo(() => effectOf(overview, measures, now, thresholds.feeHoldMaxDays), [overview, measures, now, thresholds.feeHoldMaxDays]);
  const day = rating?.latest ?? null;
  const sanction = currentSanction(known ? effect : null, day);
  const state = heroState(ratingQuery.data, ratingQuery.isError && !ratingQuery.data, sanction);
  const retryRating = () => void ratingQuery.refetch();
  const retryEffect = () => {
    void overviewQuery.refetch();
    void measuresQuery.refetch();
  };

  return (
    <div className={styles.page} data-layout={phone ? 'phone' : undefined} data-testid="rating-page">
      <QualityTabs current="rating" />
      <RatingHero
        state={state}
        day={day}
        rules={rules}
        effect={effect}
        nextCalcAt={rating?.nextCalcAt ?? null}
        holdDays={thresholds.feeHoldMaxDays}
        live={summaryQuery.data?.available ? summaryQuery.data.data : null}
        onRetry={retryRating}
      />
      <div className={styles.body}>
        <div className={styles.main}>
          <RatingHistory
            phone={phone}
            loading={ratingQuery.isPending}
            error={ratingQuery.isError && !ratingQuery.data}
            onRetry={retryRating}
            missing={ratingQuery.data?.available === false}
            days={rating?.days ?? []}
            rules={rules}
            today={tashkentDate(now)}
          />
        </div>
        <div className={styles.aside}>
          <EffectCard
            loading={overviewQuery.isPending || measuresQuery.isPending}
            error={!known && ((overviewQuery.isError && !overviewQuery.data) || (measuresQuery.isError && !measuresQuery.data))}
            onRetry={retryEffect}
            missing={overviewQuery.data?.available === false && measuresQuery.data?.available === false}
            effect={effect}
          />
          <RatingRulesCard rules={rules} holdDays={thresholds.feeHoldMaxDays} />
        </div>
      </div>
    </div>
  );
}
