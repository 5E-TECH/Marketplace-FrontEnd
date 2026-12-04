import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import type { StockTotals } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import styles from '../WholesalerHomePage.module.css';

interface StockCardProps {
  /** `null` — yuklanmoqda (sarlavhalar darhol, qiymat o'rnida skelet). */
  totals: StockTotals | null;
  asOf: string | null;
  /** Sotilgan tovar summasi — bazaviy narx × sotilgan dona (mahsulotlar yuklanmasa `null`). */
  soldAmount: number | null;
  /** «Omborga kelmoqda» izohi: kelayotgan postavka raqamlari. */
  incomingNumbers: readonly string[];
}

/**
 * «Tovar holati» (optovik-bosh, OPT-3): omborda → mijozga yo'lda → sotilgan; pastda omborga kelmoqda, qaytgan, brak.
 * Raqamlar `GET /wholesaler/dashboard` dan — ombor va moliya hisobi bilan bir xil (BE-30 TC2).
 */
export function StockCard({ totals, asOf, soldAmount, incomingNumbers }: StockCardProps) {
  const { t } = useTranslation();
  const loading = totals === null;
  const value = (count: number | undefined, size: 'value' | 'small' = 'value') =>
    loading || count === undefined ? <span className={styles.bone} data-size={size} aria-hidden /> : <strong>{formatMoney(count)}</strong>;
  const sub = (text: ReactNode) => (loading ? <span className={styles.bone} data-size="line" aria-hidden /> : text);

  return (
    <section className={cabinet.card} aria-labelledby="wc-home-stock" aria-busy={loading || undefined}>
      <div className={cabinet.cardHead} data-align="baseline">
        <div className={cabinet.cardTitle}>
          <h2 id="wc-home-stock">{t('wc.home.stock.title')}</h2>
        </div>
        <span className={cabinet.cardSub}>
          {loading ? (
            <span className={styles.spinnerLabel}><span className={styles.spinner} aria-hidden />{t('wc.panel.loading')}</span>
          ) : asOf ? t('wc.home.stock.sub', { time: asOf }) : null}
        </span>
      </div>

      <ul className={styles.stats}>
        <li className={styles.stat}>
          <span className={styles.statLabel}>{t('wc.home.stock.onHand')}</span>
          <span className={styles.statValue}>{value(totals?.onHand)}{loading ? null : <span className={styles.unit}>{t('wc.panel.pcs')}</span>}</span>
          <span className={styles.statSub}>
            {sub(totals && totals.onHand > 0 ? t('wc.home.stock.onHandSub', { available: formatMoney(totals.available), reserved: formatMoney(totals.reserved) }) : t('wc.home.stock.onHandEmpty'))}
          </span>
        </li>
        <li className={styles.arrow} aria-hidden><ChevronRight /></li>
        <li className={styles.stat}>
          <span className={styles.statLabel}>{t('wc.home.stock.outForDelivery')}</span>
          <span className={styles.statValue}>{value(totals?.outForDelivery)}{loading ? null : <span className={styles.unit}>{t('wc.panel.pcs')}</span>}</span>
          <span className={styles.statSub}>{sub(totals && totals.outForDelivery > 0 ? t('wc.home.stock.outForDeliverySub') : t('wc.panel.dash'))}</span>
        </li>
        <li className={styles.arrow} aria-hidden><ChevronRight /></li>
        <li className={styles.stat} data-accent>
          <span className={styles.statLabel}>{t('wc.home.stock.sold')}</span>
          <span className={styles.statValue}>{value(totals?.sold)}{loading ? null : <span className={styles.unit}>{t('wc.panel.pcs')}</span>}</span>
          <span className={styles.statSub}>
            {sub(
              totals && totals.sold > 0
                ? soldAmount !== null
                  ? t('wc.home.stock.soldSub', { amount: formatMoney(soldAmount) })
                  : t('wc.panel.dash')
                : t('wc.home.stock.soldEmpty'),
            )}
          </span>
        </li>
      </ul>

      <ul className={styles.secondary}>
        <li>
          <span className={styles.secondaryHead}>
            <span>{t('wc.home.stock.inTransit')}</span>
            {value(totals?.inTransit, 'small')}
            <span>{t('wc.panel.pcs')}</span>
          </span>
          <span className={styles.statSub}>
            {sub(
              totals && totals.inTransit > 0 && incomingNumbers.length
                ? t('wc.home.stock.inTransitSub', { count: incomingNumbers.length, numbers: incomingNumbers.join(', ') })
                : totals && totals.inTransit > 0
                  ? t('wc.panel.dash')
                  : t('wc.home.stock.inTransitEmpty'),
            )}
          </span>
        </li>
        <li>
          <span className={styles.secondaryHead}>
            <span>{t('wc.home.stock.returned')}</span>
            {value(totals?.returned, 'small')}
            <span>{t('wc.panel.pcs')}</span>
          </span>
          <span className={styles.statSub}>{sub(totals && totals.returned > 0 ? t('wc.home.stock.returnedSub') : t('wc.panel.dash'))}</span>
        </li>
        <li>
          <span className={styles.secondaryHead}>
            <span>{t('wc.home.stock.defective')}</span>
            {value(totals?.defective, 'small')}
            <span>{t('wc.panel.pcs')}</span>
          </span>
          <span className={styles.statSub}>{sub(totals && totals.defective > 0 ? t('wc.home.stock.defectiveSub') : t('wc.panel.dash'))}</span>
        </li>
      </ul>
      <p className={cabinet.note}>{t('wc.home.stock.note')}</p>
    </section>
  );
}
