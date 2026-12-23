import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useRepeatShareStatsQuery } from '../../features/repeatPurchase/api/repeatPurchaseApi';
import { sharePeriodOf, sharePeriodRange, type SharePeriod } from '../../features/repeatPurchase/lib/repeatPurchaseRules';
import { BalanceTabs } from '../../features/repeatPurchase/ui/BalanceTabs';
import { useShellLayout } from '../../layouts/AppShell/useShellLayout';
import { ShareHero } from './components/ShareHero';
import { ShareRecords } from './components/ShareRecords';
import { ShareRules } from './components/ShareRules';
import styles from './AffiliateRepeatSharePage.module.css';

/**
 * Sotuvchi «Balans · Takroriy xarid» (FE-83, SAYT-5; sotuvchi-takroriy-ulush №94 — taxta chizilmagan, karkas-E: «Balans»
 * ichidagi tab). Jami ko'rsatkichlar — real `GET /affiliate/stats/repeat-share` (BE-110: sotuvchi ID si tokendan, faqat o'z
 * ulushi); ulush foizi — shu javobning `lastSharePercent` i, sahifa foizni o'zi yozmaydi. Har buyurtma ro'yxati — taklif
 * yo'li: server bermasa (404) — ochiq matn, soxta qator yo'q. Davr — `?davr=` (yetkazilgan kun, Toshkent).
 */
export default function AffiliateRepeatSharePage() {
  const phone = useShellLayout() === 'phone';
  const [params, setParams] = useSearchParams();
  const period = sharePeriodOf(params.get('davr'));
  const [now] = useState(() => Date.now());
  const range = sharePeriodRange(period, now);
  const stats = useRepeatShareStatsQuery(range);
  const [page, setPage] = useState(1);

  const setPeriod = (next: SharePeriod) => {
    setPage(1);
    setParams((current) => {
      const copy = new URLSearchParams(current);
      if (next === 'all') copy.delete('davr');
      else copy.set('davr', next);
      return copy;
    }, { replace: true });
  };

  const percent = stats.data?.lastSharePercent ?? null;

  return (
    <div className={styles.page} data-layout={phone ? 'phone' : undefined} data-testid="repeat-share-page">
      <BalanceTabs current="repeat" />
      <ShareHero
        period={period}
        range={range}
        onPeriod={setPeriod}
        stats={stats.data ?? null}
        loading={stats.isPending}
        error={stats.isError && !stats.data}
        onRetry={() => void stats.refetch()}
      />
      <div className={styles.body}>
        <div className={styles.main}>
          <ShareRecords phone={phone} range={range} page={page} onPage={setPage} />
        </div>
        <div className={styles.aside}>
          <ShareRules percent={percent} />
        </div>
      </div>
    </div>
  );
}
