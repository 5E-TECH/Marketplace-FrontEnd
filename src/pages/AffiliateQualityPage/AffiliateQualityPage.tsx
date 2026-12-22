import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useSellerMeasuresQuery, useSellerOverviewQuery, useStreamExtrasQuery } from '../../features/sellerQuality/api/sellerQualityApi';
import { bannerState, currentStage, ladderDone, measureViews, thresholdsOf, type MeasureView } from '../../features/sellerQuality/lib/sellerQualityLogic';
import { QualityTabs } from '../../features/sellerQuality/ui/QualityTabs';
import { useShellLayout } from '../../layouts/AppShell/useShellLayout';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { useNow } from '../../shared/lib/useNow';
import { FeeCard } from './components/FeeCard';
import { MeasureDialog } from './components/MeasureDialog';
import { MeasuresCard } from './components/MeasuresCard';
import { QualityCard } from './components/QualityCard';
import { RulesCard } from './components/RulesCard';
import { StatusBanner } from './components/StatusBanner';
import { bannerView } from './model/qualityText';
import styles from './AffiliateQualityPage.module.css';

/**
 * Sotuvchi «Sifat va choralar» (FE-46, M1; sotuvchi-sifat-choralar №87). Faqat o'z choralari — server sotuvchini
 * tokendan oladi. Manba — BE-66: `GET /affiliate/measures` (tarix) va `GET /affiliate/measures/overview` (joriy jazo,
 * ushlangan haq, sahifalar sifati, qoidalar); mahsulot nomi va sotilish — `/affiliate/streams`, BE-28 statistikasi.
 * Eski backendda (404) — ochiq matn, soxta qator yo'q. `?measure=<id>` — chora oynasi ochiq («Tafsilot»).
 * Yuqorida «Choralar · Reyting» yorliqlari (FE-58: reyting — shu bo'lim ichidagi tab).
 */
export default function AffiliateQualityPage() {
  const { t } = useTranslation();
  const now = useNow();
  const phone = useShellLayout() === 'phone';
  const [params, setParams] = useSearchParams();
  const measures = useSellerMeasuresQuery();
  const overviewQuery = useSellerOverviewQuery();

  const overview = overviewQuery.data?.available ? overviewQuery.data.data : null;
  const measuresPage = measures.data?.available ? measures.data.data : null;
  const thresholds = useMemo(() => thresholdsOf(overview?.rules), [overview]);
  const extras = useStreamExtrasQuery(thresholds.windowDays, now, Boolean(overview?.streams.length));
  const items = useMemo<MeasureView[]>(() => (measuresPage ? measureViews(measuresPage.items, overview, now) : []), [measuresPage, overview, now]);
  const stage = measuresPage ? currentStage(items, overview) : 0;

  const view = useMemo(() => {
    if (!measuresPage) return null;
    return bannerView(t, bannerState(items), {
      items,
      thresholds,
      streamOf: (streamId) => overview?.streams.find((stream) => stream.streamId === streamId) ?? null,
    });
  }, [measuresPage, items, overview, thresholds, t]);

  // Ochiq chora — URL da (`?measure=<id>`).
  const linked = params.get('measure');
  const shown = linked ? items.find((item) => item.id === linked) ?? null : null;
  const select = (measure: MeasureView | null) => {
    const next = new URLSearchParams(params);
    if (measure) next.set('measure', measure.id);
    else next.delete('measure');
    setParams(next, { replace: true });
  };
  const shownStream = shown ? overview?.streams.find((stream) => stream.streamId === shown.streamId) ?? null : null;
  const productName = shownStream ? extras.data?.streams[shownStream.streamId]?.productName ?? null : null;

  const measuresMissing = measures.data?.available === false;
  return (
    <div className={styles.page} data-layout={phone ? 'phone' : undefined} data-testid="sq-page">
      <QualityTabs current="measures" />
      <StatusBanner
        phone={phone}
        loading={measures.isPending}
        error={measures.isError && !measures.data}
        onRetry={() => void measures.refetch()}
        missing={measuresMissing}
        view={view}
        stage={stage}
        done={ladderDone(stage, items)}
        holdDays={thresholds.feeHoldMaxDays}
        onDetails={() => select(view?.measure ?? null)}
      />
      <div className={styles.body}>
        <div className={styles.main}>
          {/* Bloklangan (3-qadam): sahifalar to'xtatilgan — dizayn holatida sifat jadvali yo'q. */}
          {stage === 3 ? null : <QualityCard
            phone={phone}
            loading={overviewQuery.isPending}
            error={overviewQuery.isError && !overviewQuery.data}
            onRetry={() => void overviewQuery.refetch()}
            missing={overviewQuery.data?.available === false}
            overview={overview}
            extras={extras.data}
            now={now}
          />}
          <MeasuresCard
            phone={phone}
            loading={measures.isPending}
            error={measures.isError && !measures.data}
            onRetry={() => void measures.refetch()}
            missing={measuresMissing}
            items={items}
            total={measuresPage?.total ?? 0}
            holdDays={thresholds.feeHoldMaxDays}
            onOpen={select}
          />
        </div>
        <div className={styles.aside}>
          <FeeCard
            loading={overviewQuery.isPending || measures.isPending}
            error={overviewQuery.isError && !overviewQuery.data}
            onRetry={() => void overviewQuery.refetch()}
            missing={overviewQuery.data?.available === false}
            held={overview?.heldFees}
            items={items}
            holdDays={thresholds.feeHoldMaxDays}
          />
          <RulesCard thresholds={thresholds} />
        </div>
      </div>
      <MeasureDialog measure={shown} thresholds={thresholds} phone={phone} stream={shownStream} productName={productName} onClose={() => select(null)} />
    </div>
  );
}
