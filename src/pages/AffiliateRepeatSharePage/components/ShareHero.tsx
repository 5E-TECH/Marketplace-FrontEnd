import { CalendarRange, Percent, Repeat2, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import { SHARE_PERIODS, type SharePeriod } from '../../../features/repeatPurchase/lib/repeatPurchaseRules';
import { percentNumber } from '../../../features/repeatPurchase/lib/repeatText';
import type { RepeatSharePeriod, RepeatShareStats } from '../../../features/repeatPurchase/model/repeatPurchaseTypes';
import { Segmented } from '../../../features/repeatPurchase/ui/Segmented';
import { isoDay, money } from '../../../features/sellerFinance/lib/financeFormat';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { CardSkeleton } from '../../AffiliateQualityPage/components/CardStates';
import { RatingError } from '../../AffiliateRatingPage/components/RatingStates';
import q from '../../AffiliateQualityPage/AffiliateQualityPage.module.css';
import styles from '../AffiliateRepeatSharePage.module.css';

interface ShareHeroProps {
  period: SharePeriod;
  range: RepeatSharePeriod;
  onPeriod: (period: SharePeriod) => void;
  stats: RepeatShareStats | null;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
}

type Tone = 'available' | 'reversed';

function Kpi({ id, label, value, sub, tone }: { id: string; label: string; value: string; sub: string; tone?: Tone }) {
  return (
    <li className={styles.kpi} data-tone={tone} data-testid={`repeat-kpi-${id}`}>
      <span className={styles.kpiLabel}>{label}</span>
      <span className={styles.kpiValue} data-testid={`repeat-kpi-${id}-value`}>{value}</span>
      <span className={styles.kpiSub}>{sub}</span>
    </li>
  );
}

/**
 * Yuqori karta: nima uchun ulush yoziladi, davr tanlovi, server jami ko'rsatkichlari (buyurtmalar, jami, ushlab
 * turilgan, mavjud, qaytarilgan — `RepeatShareStatsDto` ning o'zi, qayta hisoblanmaydi) va oxirgi ulush foizi.
 */
export function ShareHero({ period, range, onPeriod, stats, loading, error, onRetry }: ShareHeroProps) {
  const { t, language } = useTranslation();
  const sum = (value: number) => t('sfin.money', { amount: money(value) });
  const rangeText = range.from && range.to ? t('rp.share.range', { from: isoDay(range.from), to: isoDay(range.to) }) : t('rp.share.rangeAll');

  let body;
  if (loading && !stats) body = <CardSkeleton widths={[92, 70, 84]} />;
  else if (error || !stats) body = <RatingError onRetry={onRetry} testId="repeat-share-error" text={t('rp.share.errorText')} />;
  else {
    body = (
      <>
        {stats.orders === 0 ? (
          <div className={styles.empty} data-testid="repeat-share-empty">
            <Repeat2 aria-hidden />
            <div>
              {period === 'all' ? (
                <>
                  <p>{t('rp.share.emptyTitle')}</p>
                  <p>{t('rp.share.emptyText')}</p>
                </>
              ) : <p>{t('rp.share.emptyPeriod')}</p>}
            </div>
          </div>
        ) : null}
        <ul className={styles.kpis} aria-label={t('rp.kpi.label')}>
          <Kpi id="orders" label={t('rp.kpi.orders')} value={formatMoney(stats.orders)} sub={t('rp.kpi.ordersSub')} />
          <Kpi id="total" label={t('rp.kpi.total')} value={sum(stats.total)} sub={t('rp.kpi.totalSub')} />
          <Kpi id="hold" label={t('rp.kpi.hold')} value={sum(stats.hold)} sub={t('rp.kpi.holdSub')} />
          <Kpi id="available" label={t('rp.kpi.available')} value={sum(stats.available)} sub={t('rp.kpi.availableSub')} tone="available" />
          <Kpi id="reversed" label={t('rp.kpi.reversed')} value={sum(stats.reversed)} sub={t('rp.kpi.reversedSub')} tone="reversed" />
        </ul>
        <div className={styles.foot}>
          <span className={styles.footItem} data-testid="repeat-share-percent">
            <Percent aria-hidden />
            {stats.lastSharePercent !== null ? t('rp.share.percent', { percent: percentNumber(stats.lastSharePercent, language) }) : t('rp.share.percentNone')}
          </span>
          <span className={styles.footItem}><CalendarRange aria-hidden />{rangeText}</span>
          <Link className={q.headLink} to="/affiliate/balance" data-testid="repeat-share-balance-link"><Wallet aria-hidden />{t('rp.share.balanceLink')}</Link>
        </div>
      </>
    );
  }

  return (
    <section className={`${q.card} ${q.banner}`} aria-label={t('rp.share.label')} data-testid="repeat-share-hero" data-state={loading && !stats ? 'loading' : error ? 'error' : 'ready'}>
      <div className={q.bannerHead}>
        <div className={q.bannerMain}>
          <span className={q.toneIcon} data-tone="success" aria-hidden><Repeat2 /></span>
          <div className={q.bannerText}>
            <h2>{t('rp.share.title')}</h2>
            <p>{t('rp.share.text')}</p>
          </div>
        </div>
        <div className={styles.controls}>
          <Segmented
            label={t('rp.share.period')}
            value={period}
            onChange={onPeriod}
            options={SHARE_PERIODS.map((value) => ({ value, label: t(`rp.period.${value}`) }))}
            testId="repeat-share-period"
          />
        </div>
      </div>
      {body}
    </section>
  );
}
