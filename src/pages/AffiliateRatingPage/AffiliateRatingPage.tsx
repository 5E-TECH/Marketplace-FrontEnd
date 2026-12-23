import { useMemo } from 'react';
import { useSellerMeasuresQuery, useSellerOverviewQuery } from '../../features/sellerQuality/api/sellerQualityApi';
import { thresholdsOf } from '../../features/sellerQuality/lib/sellerQualityLogic';
import { QualityTabs } from '../../features/sellerQuality/ui/QualityTabs';
import { useSellerRatingQuery } from '../../features/sellerRating/api/ratingApi';
import { currentSanction, effectOf, heroState, nextCalcAt, ratingRulesOf } from '../../features/sellerRating/lib/ratingRules';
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
 * №87 va «Statistika» naqshida). Manba — `GET /affiliate/quality` (BE-83: `rating` — kechagi kunlik reyting,
 * `ratingHistory` — 30 kun; jonli ko'rsatkich — shu javobning o'zi); ta'sir (ogohlantirish, ushlangan haq, to'xtatilgan
 * sahifa) — BE-66 choralari. Server reyting bermasa (404 yoki eski javob) — ochiq matn, soxta raqam yo'q.
 */
export default function AffiliateRatingPage() {
  const now = useNow();
  const phone = useShellLayout() === 'phone';
  const ratingQuery = useSellerRatingQuery();
  const overviewQuery = useSellerOverviewQuery();
  const measuresQuery = useSellerMeasuresQuery();

  const rating = ratingQuery.data?.available ? ratingQuery.data.data : null;
  const quality = rating?.quality ?? null;
  const overview = overviewQuery.data?.available ? overviewQuery.data.data : null;
  const measures = measuresQuery.data?.available ? measuresQuery.data.data.items : null;
  const thresholds = thresholdsOf(overview?.rules);
  const rules = ratingRulesOf(rating, overview?.rules);
  const known = Boolean(overview || measures);
  const effect = useMemo(() => effectOf(overview, measures, now, thresholds.feeHoldMaxDays), [overview, measures, now, thresholds.feeHoldMaxDays]);
  const day = quality?.rating ?? null;
  const sanction = currentSanction(known ? effect : null, quality?.sanction?.kind ?? null);
  const state = heroState(ratingQuery.data, ratingQuery.isError && !ratingQuery.data, sanction);
  const missing = state === 'missing';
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
        nextCalcAt={missing ? null : nextCalcAt(now)}
        holdDays={thresholds.feeHoldMaxDays}
        live={quality}
        onRetry={retryRating}
      />
      <div className={styles.body}>
        <div className={styles.main}>
          <RatingHistory
            phone={phone}
            loading={ratingQuery.isPending}
            error={ratingQuery.isError && !ratingQuery.data}
            onRetry={retryRating}
            missing={missing}
            days={quality?.ratingHistory ?? []}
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
