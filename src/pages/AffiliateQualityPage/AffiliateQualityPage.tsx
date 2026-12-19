import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useSellerFeeHoldsQuery, useSellerMeasuresQuery, useSellerQualityQuery } from '../../features/sellerQuality/api/sellerQualityApi';
import { bannerState, currentStage, DEFAULT_THRESHOLDS, ladderDone, rowQuality } from '../../features/sellerQuality/lib/sellerQualityLogic';
import type { SellerMeasure } from '../../features/sellerQuality/model/sellerQualityTypes';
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
 * sessiyadan oladi. Choralar, ushlab turilgan haq va tekshiruv natijasi — taklif endpointlari
 * (docs/api-taklif/fe-46-sifat-choralar.md); kelmasa — ochiq matn, sifat jadvali BE-28 statistikasidan.
 * `?measure=<id>` — chora oynasi ochiq (bildirishnomadan kelganda ham, «Tafsilot» bosilganda ham).
 */
export default function AffiliateQualityPage() {
  const { t } = useTranslation();
  const now = useNow();
  const phone = useShellLayout() === 'phone';
  const [params, setParams] = useSearchParams();
  const measures = useSellerMeasuresQuery();
  const holds = useSellerFeeHoldsQuery();
  const quality = useSellerQualityQuery(now);

  const measuresPage = measures.data?.available ? measures.data.data : null;
  const items = useMemo(() => measuresPage?.items ?? [], [measuresPage]);
  const holdsData = holds.data?.available ? holds.data.data : undefined;
  const thresholds = quality.data?.quality.thresholds ?? DEFAULT_THRESHOLDS;
  const holdDays = holdsData?.maxDays ?? thresholds.feeHoldMaxDays;
  const limits = useMemo(() => ({ ...thresholds, feeHoldMaxDays: holdDays }), [thresholds, holdDays]);
  const stage = measuresPage ? currentStage(measuresPage) : 0;

  const view = useMemo(() => {
    if (!measuresPage) return null;
    const rows = quality.data?.quality.items ?? [];
    const cancelled = holdsData?.items.filter((hold) => hold.status === 'CANCELLED' && hold.decidedVia === 'BLOCK_AFFILIATE' && hold.amount !== null) ?? [];
    return bannerView(t, bannerState(measuresPage.items), {
      items: measuresPage.items,
      thresholds: limits,
      stillBelow: (streamId) => {
        const row = rows.find((item) => item.streamId === streamId);
        return Boolean(row && rowQuality(row, limits).state === 'below');
      },
      cancelledAmount: cancelled.length ? cancelled.reduce((sum, hold) => sum + (hold.amount ?? 0), 0) : null,
    });
  }, [measuresPage, quality.data, holdsData, t, limits]);

  // Ochiq chora — URL da (`?measure=<id>`): bildirishnoma havolasi shu oynani ochadi.
  const linked = params.get('measure');
  const shown = linked ? items.find((item) => item.id === linked) ?? null : null;
  const select = (measure: SellerMeasure | null) => {
    const next = new URLSearchParams(params);
    if (measure) next.set('measure', measure.id);
    else next.delete('measure');
    setParams(next, { replace: true });
  };

  const measuresMissing = measures.data?.available === false;
  return (
    <div className={styles.page} data-layout={phone ? 'phone' : undefined} data-testid="sq-page">
      <StatusBanner
        phone={phone}
        loading={measures.isPending}
        error={measures.isError && !measures.data}
        onRetry={() => void measures.refetch()}
        missing={measuresMissing}
        view={view}
        stage={stage}
        done={ladderDone(stage, items)}
        holdDays={holdDays}
        onDetails={() => select(view?.measure ?? null)}
      />
      <div className={styles.body}>
        <div className={styles.main}>
          {/* Bloklangan (3-qadam): sahifalar to'xtatilgan — dizayn holatida sifat jadvali yo'q. */}
          {stage === 3 ? null : <QualityCard
            phone={phone}
            loading={quality.isPending}
            error={quality.isError}
            onRetry={() => void quality.refetch()}
            data={quality.data}
            now={now}
          />}
          <MeasuresCard
            phone={phone}
            loading={measures.isPending}
            error={measures.isError && !measures.data}
            onRetry={() => void measures.refetch()}
            missing={measuresMissing}
            items={items}
            holdDays={holdDays}
            onOpen={select}
          />
        </div>
        <div className={styles.aside}>
          <FeeCard
            loading={holds.isPending}
            error={holds.isError}
            onRetry={() => void holds.refetch()}
            missing={holds.data?.available === false}
            data={holdsData}
          />
          <RulesCard thresholds={limits} />
        </div>
      </div>
      <MeasureDialog measure={shown} thresholds={limits} phone={phone} onClose={() => select(null)} />
    </div>
  );
}
